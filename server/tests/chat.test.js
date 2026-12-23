import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { createWsHub } from '../src/services/wsHub.js';
import { createChatRateLimiter } from '../src/middleware/chatRateLimit.js';
import { createAiService } from '../src/services/aiService.js';
import {
  TEST_JWT_SECRET,
  createInMemoryMatchRepo,
  createInMemoryUserRepo,
  createSeededUsers,
} from './helpers.js';

function createInMemoryChatRepo() {
  const messages = [];
  return {
    messages,
    async createMessage({ matchId, userId, userName, text }) {
      const record = {
        id: `msg-${messages.length + 1}`,
        matchId,
        userId,
        userName,
        text,
        createdAt: new Date().toISOString(),
      };
      messages.push(record);
      return record;
    },
  };
}

async function loginAsFan(baseUrl) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'fan@krikbuzz.test', password: 'FanSecret!1' }),
  });
  return (await res.json()).token;
}

test('POST /api/matches/:id/chat enforces 401 unauth, 400 validation, 429 rate limit (5/10s), and Retry-After', async (t) => {
  let fakeNow = 1000000;
  const chatRepo = createInMemoryChatRepo();
  const seeded = await createSeededUsers();
  const limiter = createChatRateLimiter({
    maxMessages: 5,
    windowMs: 10000,
    now: () => fakeNow,
  });
  const aiService = createAiService({ apiKey: '', logger: { error() {}, log() {} } });

  const app = createApp({
    jwtSecret: TEST_JWT_SECRET,
    userRepo: createInMemoryUserRepo(seeded),
    matchRepo: createInMemoryMatchRepo(),
    chatRepo,
    chatRateLimiter: limiter,
    aiService,
    logger: { error() {}, log() {} },
  });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((r) => server.close(r)));

  // Unauthenticated → 401
  assert.equal(
    (
      await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Hello' }),
      })
    ).status,
    401
  );

  const token = await loginAsFan(baseUrl);
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // Empty text → 400 (does NOT consume rate limit)
  assert.equal(
    (
      await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: '   ' }),
      })
    ).status,
    400
  );

  // Over 280 chars → 400
  assert.equal(
    (
      await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: 'a'.repeat(281) }),
      })
    ).status,
    400
  );

  // First 5 messages in 10s succeed (201)
  for (let i = 1; i <= 5; i += 1) {
    const res = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: `Great shot #${i}!` }),
    });
    assert.equal(res.status, 201);
  }

  // 6th message within 10s → 429 with Retry-After header
  const blocked = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text: 'One too many' }),
  });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  assert.equal(chatRepo.messages.length, 5);

  // Advance clock past 10s sliding window → allowed again!
  fakeNow += 10001;
  const afterWindow = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text: 'Back after cooldown!' }),
  });
  assert.equal(afterWindow.status, 201);
  assert.equal(chatRepo.messages.length, 6);
});

test('POST /api/matches/:id/chat blocks abusive text with 422 (no DB insert, no WS broadcast) and broadcasts clean messages', async (t) => {
  const chatRepo = createInMemoryChatRepo();
  const seeded = await createSeededUsers();
  let appRef;
  const server = http.createServer((req, res) => appRef(req, res));
  const wsHub = createWsHub(server, {
    heartbeatMs: 60000,
    findBallsSince: async () => [],
    logger: { error() {}, log() {} },
  });

  // Mock Gemini moderation blocking a subtle harassment phrase not in blocklist.
  const aiService = createAiService({
    apiKey: 'mock-key',
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      const userPrompt = body.contents[0].parts[0].text;
      const isHarassment = userPrompt.toLowerCase().includes('loser trash');
      return {
        ok: true,
        async json() {
          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify(
                        isHarassment
                          ? { allowed: false, reason: 'Harassment detected' }
                          : { allowed: true, reason: 'approved' }
                      ),
                    },
                  ],
                },
              },
            ],
          };
        },
      };
    },
    logger: { error() {}, log() {} },
  });

  appRef = createApp({
    jwtSecret: TEST_JWT_SECRET,
    userRepo: createInMemoryUserRepo(seeded),
    matchRepo: createInMemoryMatchRepo(),
    chatRepo,
    aiService,
    onChatMessage: (matchId, message) => wsHub.broadcastChat(matchId, message),
    logger: { error() {}, log() {} },
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await wsHub.close();
    await new Promise((r) => server.close(r));
  });

  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
  const wsFrames = [];
  ws.on('message', (data) => wsFrames.push(JSON.parse(data.toString())));
  await new Promise((r) => ws.once('open', r));

  const token = await loginAsFan(baseUrl);
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // 1. Blocklist catch → 422
  const blocklistRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text: 'You absolute asshole' }),
  });
  assert.equal(blocklistRes.status, 422);

  // 2. Gemini moderation catch → 422
  const aiBlockRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text: 'You are loser trash' }),
  });
  assert.equal(aiBlockRes.status, 422);
  assert.equal((await aiBlockRes.json()).reason, 'Harassment detected');

  // Neither abusive message should be persisted or broadcast.
  assert.equal(chatRepo.messages.length, 0);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(wsFrames.length, 0);

  // 3. Clean message → 201 + DB persist + WS broadcast { type: "chat", message }
  const cleanRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text: 'What a cover drive from Kohli!' }),
  });
  assert.equal(cleanRes.status, 201);
  assert.equal(chatRepo.messages.length, 1);

  const deadline = Date.now() + 1000;
  while (wsFrames.length < 1 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(wsFrames.length, 1);
  assert.equal(wsFrames[0].type, 'chat');
  assert.equal(wsFrames[0].matchId, 'demo');
  assert.equal(wsFrames[0].message.text, 'What a cover drive from Kohli!');

  ws.close();
  await new Promise((r) => ws.once('close', r));
});
