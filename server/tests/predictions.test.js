import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUCKETS,
  calculatePoints,
  createScoringService,
  getBucketForRuns,
  isOverLocked,
} from '../src/services/scoring.js';
import { createSimulator } from '../src/services/simulator.js';
import {
  createInMemoryMatchRepo,
  createInMemoryUserRepo,
  createSeededUsers,
  startTestServer,
} from './helpers.js';

function createInMemoryPredictionStore() {
  const rows = [];
  const names = new Map([
    ['fan-user-1', 'Demo Fan'],
    ['fan-user-2', 'Priya'],
    ['fan-user-3', 'Aarav'],
  ]);

  return {
    rows,
    repo: {
      async createPrediction({ matchId, userId, innings, over, bucket }) {
        const dup = rows.some(
          (r) =>
            r.matchId === matchId &&
            r.userId === userId &&
            r.innings === innings &&
            r.over === over
        );
        if (dup) {
          const err = new Error('Duplicate prediction');
          err.code = 11000;
          throw err;
        }
        const record = {
          id: `pred-${rows.length + 1}`,
          matchId,
          userId,
          innings,
          over,
          bucket,
          pointsAwarded: null,
          scoredAt: null,
        };
        rows.push(record);
        return { ...record };
      },
    },
    scoringDeps: {
      async scoreUnscoredPredictions({ matchId, innings, over, actualBucket, scoredAt }) {
        let updatedCount = 0;
        for (const r of rows) {
          if (
            r.matchId === matchId &&
            r.innings === innings &&
            r.over === over &&
            r.pointsAwarded === null
          ) {
            r.pointsAwarded = calculatePoints(r.bucket, actualBucket);
            r.scoredAt = scoredAt;
            updatedCount += 1;
          }
        }
        return updatedCount;
      },
      async aggregateLeaderboard(matchId) {
        const byUser = new Map();
        for (const r of rows) {
          if (r.matchId !== matchId || r.pointsAwarded === null) continue;
          const entry = byUser.get(r.userId) ?? {
            userId: r.userId,
            name: names.get(r.userId) ?? 'Fan',
            points: 0,
            correctCount: 0,
          };
          entry.points += r.pointsAwarded;
          if (r.pointsAwarded === 10) entry.correctCount += 1;
          byUser.set(r.userId, entry);
        }
        return [...byUser.values()].sort(
          (a, b) => b.points - a.points || b.correctCount - a.correctCount || a.name.localeCompare(b.name)
        );
      },
    },
  };
}

test('bucket mapping, 10/3/0 points formula, and over-start locking rules', () => {
  assert.deepEqual(BUCKETS, ['0-5', '6-10', '11+']);
  assert.equal(getBucketForRuns(0), '0-5');
  assert.equal(getBucketForRuns(5), '0-5');
  assert.equal(getBucketForRuns(6), '6-10');
  assert.equal(getBucketForRuns(10), '6-10');
  assert.equal(getBucketForRuns(11), '11+');
  assert.equal(getBucketForRuns(24), '11+');

  assert.equal(calculatePoints('0-5', '0-5'), 10);
  assert.equal(calculatePoints('6-10', '6-10'), 10);
  assert.equal(calculatePoints('0-5', '6-10'), 3);
  assert.equal(calculatePoints('6-10', '11+'), 3);
  assert.equal(calculatePoints('0-5', '11+'), 0);
  assert.equal(calculatePoints('11+', '0-5'), 0);

  // Locking checks
  assert.equal(isOverLocked({ targetInnings: 1, targetOver: 5, currentInnings: 2, currentOver: 0, hasOverStarted: false }), true);
  assert.equal(isOverLocked({ targetInnings: 1, targetOver: 0, currentInnings: 1, currentOver: 1, hasOverStarted: false }), true);
  assert.equal(isOverLocked({ targetInnings: 1, targetOver: 1, currentInnings: 1, currentOver: 1, hasOverStarted: true }), true);
  assert.equal(isOverLocked({ targetInnings: 1, targetOver: 0, currentInnings: 1, currentOver: 0, hasOverStarted: false }), false);
  assert.equal(isOverLocked({ targetInnings: 1, targetOver: 2, currentInnings: 1, currentOver: 1, hasOverStarted: false }), false);
});

test('POST /api/matches/:id/predictions enforces auth, bucket validation, over-start locking, and duplicate 409', async (t) => {
  const predStore = createInMemoryPredictionStore();
  const balls = [
    { matchId: 'demo', seq: 1, innings: 1, over: 0, ballInOver: 1, isLegal: true, runs: 2, extras: 0, totalRuns: 2, isWicket: false },
  ];
  const matches = [
    { matchId: 'demo', title: 'Demo', teamA: 'IND', teamB: 'AUS', status: 'live', currentInnings: 1, currentOver: 0, lastSeq: 1, oversLimit: 20 },
  ];
  const scoringService = createScoringService({
    ...predStore.scoringDeps,
    findBallsByMatch: async () => balls,
  });

  const seeded = await createSeededUsers();
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(seeded),
    matchRepo: createInMemoryMatchRepo({ matches, balls }),
    predictionRepo: predStore.repo,
    scoringService,
  });
  t.after(() => srv.close());

  // Unauthenticated → 401
  assert.equal(
    (
      await fetch(`${srv.baseUrl}/api/matches/demo/predictions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
      })
    ).status,
    401
  );

  const fanToken = (
    await (
      await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'fan@krikbuzz.test', password: 'FanSecret!1' }),
      })
    ).json()
  ).token;

  const headers = {
    Authorization: `Bearer ${fanToken}`,
    'Content-Type': 'application/json',
  };

  // Invalid bucket → 400
  assert.equal(
    (
      await fetch(`${srv.baseUrl}/api/matches/demo/predictions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ innings: 1, over: 1, bucket: '100+' }),
      })
    ).status,
    400
  );

  // Over 0 has started (seq=1 bowled) → locked 409
  const lockedRes = await fetch(`${srv.baseUrl}/api/matches/demo/predictions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ innings: 1, over: 0, bucket: '0-5' }),
  });
  assert.equal(lockedRes.status, 409);

  // Over 1 has NOT started → 201
  const okRes = await fetch(`${srv.baseUrl}/api/matches/demo/predictions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
  });
  assert.equal(okRes.status, 201);
  const okBody = await okRes.json();
  assert.equal(okBody.prediction.bucket, '6-10');
  assert.equal(okBody.prediction.pointsAwarded, null);

  // Duplicate prediction for same (matchId, userId, innings, over) → 409
  const dupRes = await fetch(`${srv.baseUrl}/api/matches/demo/predictions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ innings: 1, over: 1, bucket: '11+' }),
  });
  assert.equal(dupRes.status, 409);
});

test('scoreCompletedOver is idempotent, includes extras, and leaderboard sorts by points desc then correctCount desc', async (t) => {
  const predStore = createInMemoryPredictionStore();
  // Over 0 totals 8 runs (includes a wide) -> actual bucket "6-10"
  const balls = [
    { matchId: 'demo', seq: 1, innings: 1, over: 0, ballInOver: 1, isLegal: true, runs: 1, extras: 0, totalRuns: 1 },
    { matchId: 'demo', seq: 2, innings: 1, over: 0, ballInOver: null, isLegal: false, runs: 0, extras: 1, totalRuns: 1 },
    { matchId: 'demo', seq: 3, innings: 1, over: 0, ballInOver: 2, isLegal: true, runs: 2, extras: 0, totalRuns: 2 },
    { matchId: 'demo', seq: 4, innings: 1, over: 0, ballInOver: 3, isLegal: true, runs: 4, extras: 0, totalRuns: 4 },
    { matchId: 'demo', seq: 5, innings: 1, over: 0, ballInOver: 4, isLegal: true, runs: 0, extras: 0, totalRuns: 0 },
    { matchId: 'demo', seq: 6, innings: 1, over: 0, ballInOver: 5, isLegal: true, runs: 0, extras: 0, totalRuns: 0 },
    { matchId: 'demo', seq: 7, innings: 1, over: 0, ballInOver: 6, isLegal: true, runs: 0, extras: 0, totalRuns: 0 },
  ];

  // fan-user-1 predicts exact ("6-10" -> 10 pts, 1 correct)
  // fan-user-2 predicts adjacent ("11+" -> 3 pts, 0 correct)
  // fan-user-3 predicts exact? No, adjacent ("0-5" -> 3 pts)
  await predStore.repo.createPrediction({ matchId: 'demo', userId: 'fan-user-1', innings: 1, over: 0, bucket: '6-10' });
  await predStore.repo.createPrediction({ matchId: 'demo', userId: 'fan-user-2', innings: 1, over: 0, bucket: '11+' });
  await predStore.repo.createPrediction({ matchId: 'demo', userId: 'fan-user-3', innings: 1, over: 0, bucket: '0-5' });

  const scoringService = createScoringService({
    ...predStore.scoringDeps,
    findBallsByMatch: async () => balls,
  });

  const first = await scoringService.scoreCompletedOver('demo', 1, 0);
  assert.deepEqual(first, { updatedCount: 3, actualRuns: 8, actualBucket: '6-10' });

  // Second call MUST be idempotent (0 updates, no double points).
  const second = await scoringService.scoreCompletedOver('demo', 1, 0);
  assert.equal(second.updatedCount, 0);

  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(),
    matchRepo: createInMemoryMatchRepo({ balls }),
    scoringService,
  });
  t.after(() => srv.close());

  const lbRes = await fetch(`${srv.baseUrl}/api/matches/demo/leaderboard`);
  assert.equal(lbRes.status, 200);
  const { leaderboard } = await lbRes.json();
  assert.equal(leaderboard.length, 3);
  assert.deepEqual(leaderboard[0], { userId: 'fan-user-1', name: 'Demo Fan', points: 10, correctCount: 1 });
  assert.equal(leaderboard[1].points, 3);
  assert.equal(leaderboard[2].points, 3);
});

test('simulator triggers onOverComplete only on the 6th legal ball (ignoring wides)', async () => {
  const matches = new Map([
    ['demo', { matchId: 'demo', teamA: 'IND', teamB: 'AUS', status: 'live', currentInnings: 1, currentOver: 0, lastSeq: 0, oversLimit: 20 }],
  ]);
  const balls = [];
  const scoredOvers = [];
  const outcomes = [
    { runs: 1, extras: 0, isLegal: true, isWicket: false },
    { runs: 0, extras: 1, isLegal: false, isWicket: false, extraLabel: 'Wide' }, // illegal
    { runs: 1, extras: 0, isLegal: true, isWicket: false },
    { runs: 1, extras: 0, isLegal: true, isWicket: false },
    { runs: 1, extras: 0, isLegal: true, isWicket: false },
    { runs: 1, extras: 0, isLegal: true, isWicket: false },
    { runs: 1, extras: 0, isLegal: true, isWicket: false }, // 6th legal ball completes over 0
  ];
  let idx = 0;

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
    outcomePicker: () => outcomes[idx++],
    onOverComplete: async (matchId, innings, over) => {
      scoredOvers.push({ matchId, innings, over, seq: balls.length });
    },
    logger: { error() {}, log() {} },
  });

  for (let i = 0; i < 7; i += 1) {
    await simulator.step('demo');
  }
  await new Promise((r) => setTimeout(r, 20));

  assert.deepEqual(scoredOvers, [{ matchId: 'demo', innings: 1, over: 0, seq: 7 }]);
});
