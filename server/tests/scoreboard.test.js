import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScoreboard,
  formatOvers,
  getActiveCycleBalls,
} from '../src/services/scoreboard.js';

function makeBall(overrides = {}) {
  const runs = overrides.runs ?? 0;
  const extras = overrides.extras ?? 0;
  return {
    matchId: 'demo',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    isLegal: true,
    runs,
    extras,
    totalRuns: overrides.totalRuns ?? runs + extras,
    isWicket: false,
    wicketType: null,
    batsman: 'R. Sharma',
    bowler: 'M. Starc',
    ...overrides,
  };
}

test('computeScoreboard returns zeroed scoreboard with no NaN/Infinity on empty innings', () => {
  const board = computeScoreboard([], 1);
  assert.deepEqual(board, {
    innings: 1,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    currentOver: 0,
    ballInOver: 0,
    lastSeq: 0,
  });
  assert.equal(Number.isFinite(board.runRate), true);
});

test('6 legal balls roll overs to "1.0" (never "0.6") and compute exact run rate', () => {
  const balls = [
    makeBall({ seq: 1, runs: 0 }),
    makeBall({ seq: 2, runs: 1 }),
    makeBall({ seq: 3, runs: 4 }),
    makeBall({ seq: 4, runs: 0 }),
    makeBall({ seq: 5, runs: 6 }),
    makeBall({ seq: 6, runs: 1 }),
  ];
  const board = computeScoreboard(balls, 1);
  assert.equal(board.runs, 12);
  assert.equal(board.legalBalls, 6);
  assert.equal(board.overs, '1.0');
  assert.equal(board.currentOver, 1);
  assert.equal(board.ballInOver, 0);
  assert.equal(board.runRate, 12);
  assert.equal(board.lastSeq, 6);
});

test('wides and no-balls add to runs without advancing legalBalls or overs', () => {
  const balls = [
    makeBall({ seq: 1, runs: 1 }),
    makeBall({ seq: 2, isLegal: false, runs: 0, extras: 1, ballInOver: null }), // wide
    makeBall({ seq: 3, isLegal: false, runs: 4, extras: 1, ballInOver: null }), // no-ball + 4
    makeBall({ seq: 4, runs: 2 }),
  ];
  const board = computeScoreboard(balls, 1);
  assert.equal(board.runs, 9); // 1 + 1 + 5 + 2
  assert.equal(board.legalBalls, 2);
  assert.equal(board.overs, '0.2');
  assert.equal(board.runRate, 27); // (9 * 6) / 2
});

test('x.5 -> (x+1).0 rollover handles illegal deliveries between legal balls accurately', () => {
  const balls = [
    makeBall({ seq: 1, runs: 1 }),
    makeBall({ seq: 2, runs: 1 }),
    makeBall({ seq: 3, runs: 1 }),
    makeBall({ seq: 4, runs: 1 }),
    makeBall({ seq: 5, runs: 1 }),
    makeBall({ seq: 6, isLegal: false, runs: 0, extras: 1, ballInOver: null }), // wide at 0.5
  ];

  const beforeRollover = computeScoreboard(balls, 1);
  assert.equal(beforeRollover.overs, '0.5');
  assert.equal(beforeRollover.runs, 6);
  assert.equal(beforeRollover.runRate, 7.2);

  balls.push(makeBall({ seq: 7, runs: 2 }));
  const afterRollover = computeScoreboard(balls, 1);
  assert.equal(afterRollover.overs, '1.0');
  assert.equal(afterRollover.runs, 8);
  assert.equal(afterRollover.legalBalls, 6);
  assert.equal(afterRollover.runRate, 8);
});

test('run-out on an illegal delivery increments wickets without adding a legal ball, and wickets cap at 10', () => {
  const balls = [
    makeBall({ seq: 1, isLegal: false, extras: 1, isWicket: true, wicketType: 'run out', ballInOver: null }),
  ];
  const afterOne = computeScoreboard(balls, 1);
  assert.equal(afterOne.wickets, 1);
  assert.equal(afterOne.legalBalls, 0);
  assert.equal(afterOne.overs, '0.0');
  assert.equal(afterOne.runRate, 0);

  // Add 12 more wickets to confirm cap at 10.
  for (let i = 2; i <= 13; i += 1) {
    balls.push(makeBall({ seq: i, isWicket: true, wicketType: 'bowled' }));
  }
  const capped = computeScoreboard(balls, 1);
  assert.equal(capped.wickets, 10);
});

test('computeScoreboard filters by innings and falls back to runs + extras when totalRuns missing', () => {
  const balls = [
    makeBall({ seq: 1, innings: 1, runs: 4, extras: 0, totalRuns: undefined }),
    makeBall({ seq: 2, innings: 2, runs: 2, extras: 1, totalRuns: undefined }),
    makeBall({ seq: 3, innings: 2, runs: 6, extras: 0 }),
  ];
  const inn1 = computeScoreboard(balls, 1);
  assert.equal(inn1.runs, 4);
  assert.equal(inn1.legalBalls, 1);

  const inn2 = computeScoreboard(balls, 2);
  assert.equal(inn2.runs, 9);
  assert.equal(inn2.legalBalls, 2);
  assert.equal(inn2.overs, '0.2');
});

test('getActiveCycleBalls resets cleanly when demo loops from innings 2 back to innings 1', () => {
  const balls = [
    makeBall({ seq: 1, innings: 1, runs: 6 }),
    makeBall({ seq: 2, innings: 2, runs: 4 }),
    makeBall({ seq: 3, innings: 1, runs: 1 }), // new demo cycle with monotonic seq
  ];
  const cycle = getActiveCycleBalls(balls);
  assert.deepEqual(cycle.map((b) => b.seq), [3]);

  const board = computeScoreboard(balls, 1);
  assert.equal(board.runs, 1);
  assert.equal(board.legalBalls, 1);
  assert.equal(board.lastSeq, 3);
  assert.equal(formatOvers(11), '1.5');
  assert.equal(formatOvers(12), '2.0');
});
