import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createInMemoryStore } from '../src/services/inMemoryStore.js';
import { createSimulator } from '../src/services/simulator.js';
import { createSummaryService, buildInningsStats } from '../src/services/summaryService.js';
import { createAiService } from '../src/services/aiService.js';

const JWT_SECRET = 'g2-test-secret-key-at-least-32-chars!!';

function makeToken(role = 'admin') {
  return jwt.sign({ sub: `user-${role}`, email: `${role}@test.local`, name: role, role }, JWT_SECRET, {
    algorithm: 'HS256',
  });
}

async function listenApp(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

test('G2: GET /api/matches/:id/summary returns empty array before innings ends and 404 for unknown match', async () => {
  const mem = await createInMemoryStore();
  const summaryService = createSummaryService({
    summaryRepo: mem.summaryRepo,
    matchRepo: mem.matchRepo,
    aiService: createAiService({ apiKey: '' }),
  });
  const app = createApp({
    jwtSecret: JWT_SECRET,
    matchRepo: mem.matchRepo,
    userRepo: mem.userRepo,
    summaryService,
  });

  const { server, baseUrl } = await listenApp(app);
  try {
    const okRes = await fetch(`${baseUrl}/api/matches/demo/summary`);
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), { summaries: [] });

    const missingRes = await fetch(`${baseUrl}/api/matches/unknown-match/summary`);
    assert.equal(missingRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('G2: summaryService generates idempotent deterministic fallback with exactly 3 grounded highlights when Gemini unavailable', async () => {
  const mem = await createInMemoryStore();
  const emitted = [];
  const summaryService = createSummaryService({
    summaryRepo: mem.summaryRepo,
    matchRepo: mem.matchRepo,
    aiService: createAiService({ apiKey: '' }),
    onSummaryCreated: (matchId, doc) => emitted.push({ matchId, doc }),
  });

  const sampleBalls = [
    { matchId: 'demo', seq: 1, innings: 1, over: 0, ballInOver: 1, isLegal: true, runs: 4, extras: 0, totalRuns: 4, isWicket: false, batsman: 'V. Kohli', bowler: 'M. Starc' },
    { matchId: 'demo', seq: 2, innings: 1, over: 0, ballInOver: 2, isLegal: true, runs: 6, extras: 0, totalRuns: 6, isWicket: false, batsman: 'V. Kohli', bowler: 'M. Starc' },
    { matchId: 'demo', seq: 3, innings: 1, over: 0, ballInOver: 3, isLegal: false, runs: 0, extras: 1, totalRuns: 1, isWicket: false, batsman: 'V. Kohli', bowler: 'M. Starc' },
    { matchId: 'demo', seq: 4, innings: 1, over: 0, ballInOver: 3, isLegal: true, runs: 0, extras: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled', batsman: 'V. Kohli', bowler: 'M. Starc' },
  ];

  const stats = buildInningsStats(sampleBalls, { matchId: 'demo', teamA: 'IND', teamB: 'AUS' }, 1);
  assert.equal(stats.scoreboard.runs, 11);
  assert.equal(stats.scoreboard.wickets, 1);
  assert.equal(stats.boundaries.fours, 1);
  assert.equal(stats.boundaries.sixes, 1);
  assert.equal(stats.extras, 1);
  assert.equal(stats.topScorer.batsman, 'V. Kohli');
  assert.equal(stats.topScorer.runs, 10);
  assert.equal(stats.topBowler.bowler, 'M. Starc');
  assert.equal(stats.topBowler.wickets, 1);

  const first = await summaryService.ensureInningsSummary('demo', 1, {
    balls: sampleBalls,
    match: { matchId: 'demo', teamA: 'IND', teamB: 'AUS' },
  });
  const second = await summaryService.ensureInningsSummary('demo', 1, {
    balls: sampleBalls,
    match: { matchId: 'demo', teamA: 'IND', teamB: 'AUS' },
  });

  assert.equal(first.innings, 1);
  assert.equal(first.source, 'fallback');
  assert.equal(first.highlights.length, 3);
  assert.match(first.summary, /IND finished innings 1 on 11\/1/);
  assert.equal(first.scoreSnapshot, '11/1 (0.3)');
  assert.equal(emitted.length, 1, 'summary must be broadcast only once');
  assert.equal(second.summary, first.summary);

  const list = await summaryService.getSummaries('demo');
  assert.equal(list.length, 1);
});

test('G2: admin complete_innings falls back cleanly on Gemini 429 and exposes summary via REST', async () => {
  const mem = await createInMemoryStore();
  // Shorten oversLimit to 1 over so test runs instantaneously and authentically.
  const demo = await mem.matchRepo.findMatchById('demo');
  assert.ok(demo);
  const shortMatch = { ...demo, oversLimit: 1 };
  const shortMatchRepo = {
    ...mem.matchRepo,
    findMatchById: async (id) => (id === 'demo' ? shortMatch : null),
  };
  const shortSimStore = {
    ...mem.simulatorStore,
    allocateNextSeq: async (id) => {
      const m = await mem.simulatorStore.allocateNextSeq(id);
      return m ? { ...m, oversLimit: 1 } : null;
    },
  };

  // Mock Gemini returning HTTP 429 rate limit
  const rateLimitedAi = createAiService({
    apiKey: 'fake-test-key',
    fetchImpl: async () => ({ ok: false, status: 429 }),
    logger: { error: () => {}, warn: () => {}, log: () => {} },
  });

  const broadcasts = [];
  const summaryService = createSummaryService({
    summaryRepo: mem.summaryRepo,
    matchRepo: shortMatchRepo,
    aiService: rateLimitedAi,
    onSummaryCreated: (matchId, doc) => broadcasts.push({ type: 'summary', matchId, ...doc }),
  });

  const simulator = createSimulator({
    store: shortSimStore,
    outcomePicker: () => ({ runs: 2, extras: 0, isLegal: true, isWicket: false }),
    onInningsComplete: async (matchId, innings, ctx) => {
      await summaryService.ensureInningsSummary(matchId, innings, ctx);
    },
    logger: { error: () => {}, warn: () => {}, log: () => {} },
  });

  const app = createApp({
    jwtSecret: JWT_SECRET,
    matchRepo: shortMatchRepo,
    userRepo: mem.userRepo,
    simulator,
    summaryService,
  });

  const { server, baseUrl } = await listenApp(app);
  try {
    // Non-admin cannot invoke complete_innings
    const fanRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${makeToken('fan')}`,
      },
      body: JSON.stringify({ action: 'complete_innings' }),
    });
    assert.equal(fanRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${makeToken('admin')}`,
      },
      body: JSON.stringify({ action: 'complete_innings' }),
    });
    assert.equal(adminRes.status, 200);
    const body = await adminRes.json();
    assert.equal(body.status, 'innings_completed');
    assert.equal(body.innings, 1);
    assert.equal(body.summaries.length, 1);
    assert.equal(body.summaries[0].highlights.length, 3);
    assert.equal(body.summaries[0].source, 'fallback');
    assert.equal(broadcasts.length, 1);
    assert.equal(broadcasts[0].type, 'summary');

    const getRes = await fetch(`${baseUrl}/api/matches/demo/summary`);
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.summaries.length, 1);
    assert.deepEqual(Object.keys(getBody.summaries[0]).sort(), [
      'createdAt',
      'highlights',
      'innings',
      'scoreSnapshot',
      'source',
      'summary',
    ]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('G2: aiService.generateInningsSummary uses Gemini JSON and pads to exactly 3 highlights', async () => {
  const ai = createAiService({
    apiKey: 'fake-key',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: 'IND posted 12/0 in 1.0 over with crisp hitting.',
                    highlights: ['Two boundaries in the over.'],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }),
  });

  const res = await ai.generateInningsSummary(
    {
      battingTeam: 'IND',
      scoreboard: { runs: 12, wickets: 0, overs: '1.0', runRate: 12 },
      boundaries: { fours: 2, sixes: 0 },
      extras: 0,
    },
    1
  );
  assert.equal(res.source, 'gemini');
  assert.equal(res.highlights.length, 3);
  assert.equal(res.highlights[0], 'Two boundaries in the over.');
});
