import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiService, formatFallbackCommentary } from '../src/services/aiService.js';
import {
  REFUSAL_MESSAGE,
  answerQuestionDeterministically,
  buildMatchStats,
} from '../src/services/matchStats.js';
import { createSimulator } from '../src/services/simulator.js';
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
  lastSeq: 4,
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
    matchId: 'demo', seq: 3, innings: 1, over: 0, ballInOver: null, isLegal: false,
    runs: 0, extras: 1, totalRuns: 1, isWicket: false, wicketType: null,
    batsman: 'V. Kohli', bowler: 'M. Starc',
  },
  {
    matchId: 'demo', seq: 4, innings: 1, over: 0, ballInOver: 3, isLegal: true,
    runs: 0, extras: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled',
    batsman: 'R. Sharma', bowler: 'P. Cummins',
  },
];

test('generateBallCommentary falls back deterministically on 429, missing key, and timeout', async () => {
  const ball = sampleBalls[1];

  const missingKeyAi = createAiService({ apiKey: '', logger: { error() {}, log() {} } });
  const fallbackNoKey = await missingKeyAi.generateBallCommentary(ball);
  assert.equal(fallbackNoKey, formatFallbackCommentary(ball));

  const rateLimitedAi = createAiService({
    apiKey: 'mock-key',
    fetchImpl: async () => ({ ok: false, status: 429 }),
    logger: { error() {}, log() {} },
  });
  const fallback429 = await rateLimitedAi.generateBallCommentary(ball);
  assert.equal(fallback429, formatFallbackCommentary(ball));

  const timeoutAi = createAiService({
    apiKey: 'mock-key',
    commentaryTimeoutMs: 25,
    fetchImpl: async (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
    logger: { error() {}, log() {} },
  });
  const fallbackTimeout = await timeoutAi.generateBallCommentary(ball);
  assert.equal(fallbackTimeout, formatFallbackCommentary(ball));
  assert.ok(fallbackTimeout.split(' ').length <= 22);
});

test('async commentary never blocks live ball fan-out in simulator', async () => {
  const events = [];
  const matches = new Map([[sampleMatch.matchId, { ...sampleMatch, lastSeq: 0 }]]);
  const balls = [];
  const aiService = createAiService({
    apiKey: 'mock-key',
    commentaryTimeoutMs: 500,
    fetchImpl: async () => {
      await new Promise((r) => setTimeout(r, 150));
      return {
        ok: true,
        async json() {
          return {
            candidates: [{ content: { parts: [{ text: 'Four off the bat by R. Sharma off M. Starc.' }] } }],
          };
        },
      };
    },
    logger: { error() {}, log() {} },
  });

  const simulator = createSimulator({
    store: {
      async allocateNextSeq(matchId) {
        const m = matches.get(matchId);
        m.lastSeq += 1;
        return { ...m };
      },
      async findBallsByMatch() {
        return balls.map((b) => ({ ...b }));
      },
      async insertBall(doc) {
        balls.push({ ...doc });
        return { ...doc };
      },
      async updateMatchProgress() {},
    },
    outcomePicker: () => ({ runs: 4, extras: 0, isLegal: true, isWicket: false }),
    onBall: (_matchId, payload) => events.push({ kind: 'ball', seq: payload.seq, t: Date.now() }),
    onCommentaryRequest: async (_matchId, savedBall) => {
      const text = await aiService.generateBallCommentary(savedBall);
      events.push({ kind: 'commentary', seq: savedBall.seq, text, t: Date.now() });
    },
    logger: { error() {}, log() {} },
  });

  const startedAt = Date.now();
  await simulator.step('demo');
  const stepElapsedMs = Date.now() - startedAt;

  // Ball emit must finish immediately without waiting for the 150ms Gemini call.
  assert.ok(stepElapsedMs < 100, `Expected non-blocking step < 100ms, got ${stepElapsedMs}ms`);
  assert.equal(events[0].kind, 'ball');

  await new Promise((r) => setTimeout(r, 220));
  assert.equal(events[1].kind, 'commentary');
  assert.equal(events[1].text, 'Four off the bat by R. Sharma off M. Starc.');
});

test('buildMatchStats and POST /api/matches/:id/ask ground answers and refuse unstored/future questions', async (t) => {
  const stats = buildMatchStats(sampleBalls, sampleMatch);
  assert.equal(stats.topScorer.batsman, 'V. Kohli');
  assert.equal(stats.topScorer.runs, 6);
  assert.equal(stats.topBowler.bowler, 'P. Cummins');
  assert.equal(stats.topBowler.wickets, 1);
  assert.equal(stats.scoreboard.runs, 11);
  assert.equal(stats.scoreboard.wickets, 1);
  assert.equal(stats.scoreboard.overs, '0.3');
  assert.deepEqual(stats.boundaries, { fours: 1, sixes: 1 });

  // Deterministic fallback answers accurately without LLM
  assert.match(answerQuestionDeterministically('Who is the top scorer?', stats), /V\. Kohli.*6 runs/);
  assert.match(answerQuestionDeterministically('Who is the top bowler?', stats), /P\. Cummins.*1 wicket/);
  assert.match(answerQuestionDeterministically('What is the current score?', stats), /11\/1.*0\.3/);

  // Track whether Gemini was called for unanswerable questions (MUST NOT be called).
  let geminiCalls = 0;
  let capturedPrompt = '';
  const aiService = createAiService({
    apiKey: 'mock-key',
    fetchImpl: async (_url, init) => {
      geminiCalls += 1;
      capturedPrompt = JSON.parse(init.body).contents[0].parts[0].text;
      return { ok: false, status: 429 }; // verify graceful deterministic fallback on 429
    },
    logger: { error() {}, log() {} },
  });

  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo({ matches: [sampleMatch], balls: sampleBalls }),
    aiService,
  });
  t.after(() => srv.close());

  // Future prediction → refused BEFORE calling Gemini
  const futureRes = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Who will win this match?' }),
  });
  assert.equal(futureRes.status, 200);
  assert.equal((await futureRes.json()).answer, REFUSAL_MESSAGE);
  assert.equal(geminiCalls, 0);

  // Off-match / unstored trivia → refused BEFORE calling Gemini
  const weatherRes = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'What is the weather at the stadium?' }),
  });
  assert.equal(weatherRes.status, 200);
  assert.equal((await weatherRes.json()).answer, REFUSAL_MESSAGE);
  assert.equal(geminiCalls, 0);

  // Grounded question → sends MATCH_DATA JSON to Gemini, falls back deterministically on 429
  const topRes = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Who is the top scorer so far?' }),
  });
  assert.equal(topRes.status, 200);
  const topBody = await topRes.json();
  assert.equal(geminiCalls, 1);
  assert.ok(capturedPrompt.includes('MATCH_DATA:'));
  assert.ok(capturedPrompt.includes('V. Kohli'));
  assert.match(topBody.answer, /V\. Kohli.*6 runs/);

  // Empty question → 400
  const emptyRes = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: '   ' }),
  });
  assert.equal(emptyRes.status, 400);
});
