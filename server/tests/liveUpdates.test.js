import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiService } from '../src/services/aiService.js';
import { createLiveUpdatesStore } from '../src/routes/liveUpdates.js';
import {
  createInMemoryMatchRepo,
  createInMemoryUserRepo,
  startTestServer,
} from './helpers.js';

const sampleMatch = {
  matchId: 'demo',
  title: 'India vs Australia — Demo T20',
  teamA: 'IND',
  teamB: 'AUS',
  status: 'live',
  currentInnings: 1,
  currentOver: 1,
  lastSeq: 3,
  oversLimit: 20,
};

const sampleBalls = [
  {
    matchId: 'demo', seq: 1, innings: 1, over: 0, ballInOver: 1, isLegal: true,
    runs: 4, extras: 0, totalRuns: 4, isWicket: false, wicketType: null,
    batsman: 'R. Sharma', bowler: 'M. Starc',
  },
  {
    matchId: 'demo', seq: 2, innings: 1, over: 0, ballInOver: 2, isLegal: true,
    runs: 6, extras: 0, totalRuns: 6, isWicket: false, wicketType: null,
    batsman: 'V. Kohli', bowler: 'M. Starc',
  },
  {
    matchId: 'demo', seq: 3, innings: 1, over: 0, ballInOver: 3, isLegal: true,
    runs: 0, extras: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled',
    batsman: 'R. Sharma', bowler: 'P. Cummins',
  },
];

test('POST /api/matches/:id/live-updates returns 503 when GEMINI_API_KEY is missing', async (t) => {
  const aiService = createAiService({ apiKey: '', logger: { error() {}, log() {} } });
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo({ matches: [sampleMatch], balls: sampleBalls }),
    aiService,
  });
  t.after(() => srv.close());

  const getRes = await fetch(`${srv.baseUrl}/api/matches/demo/live-updates`);
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.geminiConfigured, false);
  assert.deepEqual(getBody.updates, []);

  const postRes = await fetch(`${srv.baseUrl}/api/matches/demo/live-updates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(postRes.status, 503);
  const postBody = await postRes.json();
  assert.equal(postBody.code, 'GEMINI_KEY_MISSING');
  assert.match(postBody.error, /Settings > Secrets/);
});

test('POST /api/matches/:id/live-updates calls Interactions API with store:false, caches, and broadcasts', async (t) => {
  const receivedRequests = [];
  const broadcasted = [];
  const fakeClient = {
    interactions: {
      async create(req) {
        receivedRequests.push(req);
        return {
          output_text: JSON.stringify({
            headline: 'Cummins strikes after boundary burst',
            momentumTag: 'Early Strike',
            summary: 'India are 10/1 after 0.3 overs following back-to-back boundaries and R. Sharma bowled.',
            keyHighlights: ['R. Sharma hit 4 then fell bowled', 'V. Kohli smashed a six', 'Run rate sits at 20.0'],
            tacticalNote: 'P. Cummins pulled momentum back immediately with the breakthrough.',
          }),
        };
      },
    },
  };

  const aiService = createAiService({
    apiKey: '',
    aiClient: fakeClient,
    model: 'gemini-helium',
    logger: { error() {}, log() {} },
  });
  const liveUpdatesStore = createLiveUpdatesStore();

  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo({ matches: [sampleMatch], balls: sampleBalls }),
    aiService,
    liveUpdatesStore,
    onLiveUpdate: (matchId, update) => broadcasted.push({ matchId, update }),
  });
  t.after(() => srv.close());

  const postRes = await fetch(`${srv.baseUrl}/api/matches/demo/live-updates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(postRes.status, 200);
  const body = await postRes.json();
  assert.equal(body.geminiConfigured, true);
  assert.equal(body.update.headline, 'Cummins strikes after boundary burst');
  assert.equal(body.update.scoreSnapshot, '10/1 (0.3)');
  assert.equal(receivedRequests.length, 1);
  assert.equal(receivedRequests[0].model, 'gemini-helium');
  assert.equal(receivedRequests[0].store, false);
  assert.equal(receivedRequests[0].response_format?.mime_type, 'application/json');
  assert.equal(broadcasted.length, 1);
  assert.equal(broadcasted[0].matchId, 'demo');

  const getRes = await fetch(`${srv.baseUrl}/api/matches/demo/live-updates`);
  const getBody = await getRes.json();
  assert.equal(getBody.updates.length, 1);
  assert.equal(getBody.updates[0].id, body.update.id);

  // Cooldown guard prevents rapid duplicate calls
  const rapidRes = await fetch(`${srv.baseUrl}/api/matches/demo/live-updates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(rapidRes.status, 429);
});
