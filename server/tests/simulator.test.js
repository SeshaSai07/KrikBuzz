import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulator } from '../src/services/simulator.js';
import {
  createInMemoryMatchRepo,
  createInMemoryUserRepo,
  createSeededUsers,
  startTestServer,
} from './helpers.js';

function createInMemorySimulatorStore(initialMatches = []) {
  const matches = new Map(initialMatches.map((m) => [m.matchId, { ...m }]));
  const balls = [];

  return {
    matches,
    balls,
    async allocateNextSeq(matchId) {
      const match = matches.get(matchId);
      if (!match) return null;
      match.lastSeq = Number(match.lastSeq ?? 0) + 1;
      return { ...match };
    },
    async findBallsByMatch(matchId) {
      return balls
        .filter((b) => b.matchId === matchId)
        .sort((a, b) => a.seq - b.seq)
        .map((b) => ({ ...b }));
    },
    async insertBall(ballDoc) {
      if (balls.some((b) => b.matchId === ballDoc.matchId && b.seq === ballDoc.seq)) {
        const err = new Error('Duplicate { matchId, seq }');
        err.code = 11000;
        throw err;
      }
      const saved = { ...ballDoc };
      balls.push(saved);
      return saved;
    },
    async updateMatchProgress(matchId, { status, currentInnings, currentOver }) {
      const match = matches.get(matchId);
      if (match) {
        match.status = status;
        match.currentInnings = currentInnings;
        match.currentOver = currentOver;
      }
    },
  };
}

test('simulator.step atomically increments seq, computes scoreboard, and broadcasts immediately', async () => {
  const store = createInMemorySimulatorStore([
    { matchId: 'demo', teamA: 'IND', teamB: 'AUS', status: 'live', currentInnings: 1, currentOver: 0, lastSeq: 0, oversLimit: 20 },
  ]);
  const emitted = [];
  const outcomes = [
    { runs: 4, extras: 0, isLegal: true, isWicket: false },
    { runs: 0, extras: 1, isLegal: false, isWicket: false, extraLabel: 'Wide' },
    { runs: 6, extras: 0, isLegal: true, isWicket: false },
  ];
  let idx = 0;

  const simulator = createSimulator({
    store,
    onBall: (_matchId, payload) => emitted.push(payload),
    outcomePicker: () => outcomes[idx++ % outcomes.length],
    rng: () => 0.1,
    logger: { error() {}, log() {} },
  });

  const r1 = await simulator.step('demo');
  const r2 = await simulator.step('demo');
  const r3 = await simulator.step('demo');

  assert.deepEqual([r1.seq, r2.seq, r3.seq], [1, 2, 3]);
  assert.equal(r3.scoreboard.runs, 11); // 4 + 1(wide) + 6
  assert.equal(r3.scoreboard.legalBalls, 2);
  assert.equal(r3.scoreboard.overs, '0.2');
  assert.equal(emitted.length, 3);
  assert.ok(emitted.every((e) => e.type === 'ball'));
  assert.deepEqual(emitted.map((e) => e.seq), [1, 2, 3]);
});

test('simulator rolls demo match innings 1 -> innings 2 -> fresh innings 1 while keeping seq monotonic', async () => {
  // 1 over per innings to test rollover quickly.
  const store = createInMemorySimulatorStore([
    { matchId: 'demo', teamA: 'IND', teamB: 'AUS', status: 'live', currentInnings: 1, currentOver: 0, lastSeq: 0, oversLimit: 1 },
  ]);
  const simulator = createSimulator({
    store,
    outcomePicker: () => ({ runs: 1, extras: 0, isLegal: true, isWicket: false }),
    logger: { error() {}, log() {} },
  });

  const results = [];
  for (let i = 0; i < 14; i += 1) {
    results.push(await simulator.step('demo'));
  }

  assert.deepEqual(
    results.map((r) => r.seq),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
  );
  assert.equal(results[5].ball.innings, 1);
  assert.equal(results[5].scoreboard.overs, '1.0');
  assert.equal(results[6].ball.innings, 2);
  assert.equal(results[6].scoreboard.overs, '0.1');
  // Ball 13 loops back into a fresh innings 1 cycle with seq=13!
  assert.equal(results[12].ball.innings, 1);
  assert.equal(results[12].scoreboard.runs, 1);
  assert.equal(results[12].scoreboard.overs, '0.1');
});

test('simulator does not broadcast on duplicate key error and survives transient errors in loop', async () => {
  const store = createInMemorySimulatorStore([
    { matchId: 'demo', teamA: 'IND', teamB: 'AUS', status: 'live', currentInnings: 1, currentOver: 0, lastSeq: 0, oversLimit: 20 },
  ]);
  const emitted = [];
  let failOnce = true;

  const flakyStore = {
    ...store,
    async insertBall(ballDoc) {
      if (failOnce) {
        failOnce = false;
        const dup = new Error('E11000 duplicate key');
        dup.code = 11000;
        throw dup;
      }
      return store.insertBall(ballDoc);
    },
  };

  const simulator = createSimulator({
    store: flakyStore,
    onBall: (_matchId, payload) => emitted.push(payload),
    outcomePicker: () => ({ runs: 1, extras: 0, isLegal: true, isWicket: false }),
    logger: { error() {}, log() {} },
  });

  simulator.start('demo', 200);
  await new Promise((r) => setTimeout(r, 550));
  simulator.stopAll();

  assert.ok(emitted.length >= 1, 'Loop should recover after transient duplicate key error');
  assert.ok(emitted.every((m) => m.seq >= 2), 'Failed seq=1 must never be emitted');
});

test('POST /api/matches/:id/simulate supports admin step/start/stop/status while keeping 401/403 intact', async (t) => {
  const store = createInMemorySimulatorStore([
    { matchId: 'demo', title: 'Demo', teamA: 'IND', teamB: 'AUS', status: 'live', currentInnings: 1, currentOver: 0, lastSeq: 0, oversLimit: 20 },
  ]);
  const simulator = createSimulator({
    store,
    outcomePicker: () => ({ runs: 4, extras: 0, isLegal: true, isWicket: false }),
    logger: { error() {}, log() {} },
  });
  t.after(() => simulator.stopAll());

  const seeded = await createSeededUsers();
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(seeded),
    matchRepo: createInMemoryMatchRepo({
      matches: [...store.matches.values()],
      balls: store.balls,
    }),
    simulator,
  });
  t.after(() => srv.close());

  const adminToken = (
    await (
      await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@krikbuzz.test', password: 'AdminSecret!1' }),
      })
    ).json()
  ).token;

  const fanToken = (
    await (
      await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'fan@krikbuzz.test', password: 'FanSecret!1' }),
      })
    ).json()
  ).token;

  assert.equal(
    (await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, { method: 'POST' })).status,
    401
  );
  assert.equal(
    (
      await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
      })
    ).status,
    403
  );

  const stepRes = await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(stepRes.status, 200);
  const stepBody = await stepRes.json();
  assert.equal(stepBody.status, 'stepped');
  assert.equal(stepBody.seq, 1);
  assert.equal(stepBody.scoreboard.runs, 4);
  assert.equal(stepBody.requestedBy.role, 'admin');

  const statusRes = await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'status' }),
  });
  assert.equal(statusRes.status, 200);
  assert.equal((await statusRes.json()).simulator.running, false);

  const badActionRes = await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'explode' }),
  });
  assert.equal(badActionRes.status, 400);
});
