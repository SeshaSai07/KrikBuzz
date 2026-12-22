import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInMemoryMatchRepo,
  createInMemoryUserRepo,
  startTestServer,
} from './helpers.js';

const sampleMatches = [
  {
    matchId: 'demo',
    title: 'India vs Australia — Demo T20',
    teamA: 'IND',
    teamB: 'AUS',
    status: 'live',
    currentInnings: 1,
    currentOver: 0,
    lastSeq: 3,
    oversLimit: 20,
  },
];

// Intentionally unsorted to verify ascending seq sort in route.
const sampleBalls = [
  {
    matchId: 'demo',
    seq: 3,
    innings: 1,
    over: 0,
    ballInOver: 3,
    isLegal: true,
    runs: 4,
    extras: 0,
    totalRuns: 4,
    isWicket: false,
    wicketType: null,
    batsman: 'R. Sharma',
    bowler: 'M. Starc',
    commentary: 'Crisp drive through covers.',
    timestamp: '2026-12-21T00:00:10.000Z',
  },
  {
    matchId: 'demo',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    isLegal: true,
    runs: 0,
    extras: 0,
    totalRuns: 0,
    isWicket: false,
    wicketType: null,
    batsman: 'R. Sharma',
    bowler: 'M. Starc',
    commentary: 'Solid block.',
    timestamp: '2026-12-21T00:00:02.000Z',
  },
  {
    matchId: 'demo',
    seq: 2,
    innings: 1,
    over: 0,
    ballInOver: 2,
    isLegal: true,
    runs: 1,
    extras: 0,
    totalRuns: 1,
    isWicket: false,
    wicketType: null,
    batsman: 'R. Sharma',
    bowler: 'M. Starc',
    commentary: 'Tapped to mid-on.',
    timestamp: '2026-12-21T00:00:06.000Z',
  },
  {
    matchId: 'other-match',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    isLegal: true,
    runs: 6,
    extras: 0,
    totalRuns: 6,
    isWicket: false,
    wicketType: null,
    batsman: 'V. Kohli',
    bowler: 'P. Cummins',
    commentary: 'Huge six.',
    timestamp: '2026-12-21T00:00:04.000Z',
  },
];

test('GET /api/health returns exact { status: "ok" } contract and security headers', async (t) => {
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo(),
  });
  t.after(() => srv.close());

  const res = await fetch(`${srv.baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { status: 'ok' });
  // Helmet header check & disabled X-Powered-By
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('GET /api/matches returns { matches: [...] } including always-live "demo" match with computed scoreboard', async (t) => {
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo({ matches: sampleMatches, balls: sampleBalls }),
  });
  t.after(() => srv.close());

  const res = await fetch(`${srv.baseUrl}/api/matches`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.matches));
  assert.equal(body.matches.length, 1);
  assert.equal(body.matches[0].id, 'demo');
  assert.equal(body.matches[0].matchId, 'demo');
  assert.equal(body.matches[0].status, 'live');
  assert.equal(body.matches[0].scoreboard.runs, 5); // 0 + 1 + 4
  assert.equal(body.matches[0].scoreboard.legalBalls, 3);
  assert.equal(body.matches[0].scoreboard.overs, '0.3');
  assert.equal(body.matches[0].scoreboard.runRate, 10);
});

test('GET /api/matches/:id/balls returns ordered balls strictly greater than since (default 0)', async (t) => {
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo({ matches: sampleMatches, balls: sampleBalls }),
  });
  t.after(() => srv.close());

  // Default since=0
  const allRes = await fetch(`${srv.baseUrl}/api/matches/demo/balls`);
  assert.equal(allRes.status, 200);
  const allBody = await allRes.json();
  assert.deepEqual(
    allBody.balls.map((b) => b.seq),
    [1, 2, 3]
  );

  // Incremental replay since=1
  const incRes = await fetch(`${srv.baseUrl}/api/matches/demo/balls?since=1`);
  assert.equal(incRes.status, 200);
  const incBody = await incRes.json();
  assert.deepEqual(
    incBody.balls.map((b) => b.seq),
    [2, 3]
  );

  // Invalid since value rejected cleanly
  const badRes = await fetch(`${srv.baseUrl}/api/matches/demo/balls?since=-5`);
  assert.equal(badRes.status, 400);

  // Overflowing integer rejected cleanly
  const overflowRes = await fetch(
    `${srv.baseUrl}/api/matches/demo/balls?since=99999999999999999999999`
  );
  assert.equal(overflowRes.status, 400);
});

test('GET /api/matches uses latest active ball innings even if match.currentInnings lags behind', async (t) => {
  const laggingMatch = [
    {
      ...sampleMatches[0],
      currentInnings: 1, // intentionally stale while innings 2 ball is already committed
    },
  ];
  const ballsWithInnings2 = [
    { ...sampleBalls[1], seq: 1, innings: 1, runs: 6, totalRuns: 6 },
    { ...sampleBalls[2], seq: 2, innings: 2, runs: 4, totalRuns: 4 },
  ];
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo({ matches: laggingMatch, balls: ballsWithInnings2 }),
  });
  t.after(() => srv.close());

  const res = await fetch(`${srv.baseUrl}/api/matches`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.matches[0].currentInnings, 2);
  assert.equal(body.matches[0].scoreboard.innings, 2);
  assert.equal(body.matches[0].scoreboard.runs, 4);
  assert.equal(body.matches[0].scoreboard.overs, '0.1');
});

test('CORS allows configured origin and omits header for disallowed origin', async (t) => {
  const srv = await startTestServer({
    corsOrigins: ['https://krikbuzz.example.com'],
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo(),
  });
  t.after(() => srv.close());

  const allowedRes = await fetch(`${srv.baseUrl}/api/health`, {
    headers: { Origin: 'https://krikbuzz.example.com' },
  });
  assert.equal(
    allowedRes.headers.get('access-control-allow-origin'),
    'https://krikbuzz.example.com'
  );

  const blockedRes = await fetch(`${srv.baseUrl}/api/health`, {
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
});

test('production error handler hides stack traces and unknown routes return 404', async (t) => {
  const srv = await startTestServer({
    isProduction: true,
    userRepo: createInMemoryUserRepo(),
    matchRepo: {
      async listMatches() {
        throw new Error('Sensitive DB internal error');
      },
      async findBallsSince() {
        return [];
      },
    },
  });
  t.after(() => srv.close());

  const notFound = await fetch(`${srv.baseUrl}/api/does-not-exist`);
  assert.equal(notFound.status, 404);

  const errRes = await fetch(`${srv.baseUrl}/api/matches`);
  assert.equal(errRes.status, 500);
  const errBody = await errRes.json();
  assert.equal(errBody.error, 'Internal server error');
  assert.equal('stack' in errBody, false);
});
