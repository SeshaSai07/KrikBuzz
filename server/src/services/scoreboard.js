/**
 * Pure, deterministic cricket scoreboard calculator.
 * Never mutates input arrays and performs zero database calls.
 */

export function formatOvers(legalBalls) {
  const safeLegal = Math.max(0, Math.floor(Number(legalBalls) || 0));
  const completedOvers = Math.floor(safeLegal / 6);
  const ballsInCurrentOver = safeLegal % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

/**
 * When the always-live "demo" match loops from innings 2 back to innings 1
 * (while keeping seq strictly monotonic), return only balls from the latest
 * match cycle so the live scoreboard starts cleanly at 0/0 (0.0).
 * For normal matches with no 2 -> 1 transition, all balls are returned.
 */
export function getActiveCycleBalls(balls = []) {
  if (!Array.isArray(balls) || balls.length === 0) {
    return [];
  }

  let cycleStart = 0;
  for (let i = 1; i < balls.length; i += 1) {
    const prevInnings = balls[i - 1]?.innings ?? 1;
    const currInnings = balls[i]?.innings ?? 1;
    if (prevInnings === 2 && currInnings === 1) {
      cycleStart = i;
    }
  }

  return cycleStart === 0 ? balls : balls.slice(cycleStart);
}

/**
 * Computes deterministic scoreboard metrics for a single innings from ordered Ball records.
 *
 * Rules:
 * - runs: sum of totalRuns (fallback: runs + extras) across ALL deliveries (including wides/no-balls)
 * - wickets: count of isWicket === true, capped at 10 (includes run-outs on illegal deliveries)
 * - legalBalls: count of isLegal === true ONLY
 * - overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}` (6 legal balls = "1.0", never "0.6")
 * - runRate: 0 when legalBalls === 0; otherwise Number(((runs * 6) / legalBalls).toFixed(2))
 */
export function computeScoreboard(balls = [], innings = 1) {
  const targetInnings = Number(innings) === 2 ? 2 : 1;
  const activeBalls = getActiveCycleBalls(Array.isArray(balls) ? balls : []);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let lastSeq = 0;

  for (const ball of activeBalls) {
    const ballInnings = ball?.innings ?? 1;
    if (ballInnings !== targetInnings) {
      continue;
    }

    const ballTotal =
      typeof ball.totalRuns === 'number'
        ? ball.totalRuns
        : Number(ball.runs ?? 0) + Number(ball.extras ?? 0);
    runs += Number.isFinite(ballTotal) ? ballTotal : 0;

    if (ball.isWicket === true) {
      wickets += 1;
    }

    if (ball.isLegal === true) {
      legalBalls += 1;
    }

    const seq = Number(ball.seq);
    if (Number.isInteger(seq) && seq > lastSeq) {
      lastSeq = seq;
    }
  }

  const cappedWickets = Math.min(10, wickets);
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInOver = legalBalls % 6;
  const overs = `${completedOvers}.${ballsInOver}`;
  const runRate = legalBalls === 0 ? 0 : Number(((runs * 6) / legalBalls).toFixed(2));

  return {
    innings: targetInnings,
    runs,
    wickets: cappedWickets,
    legalBalls,
    overs,
    runRate,
    currentOver: completedOvers,
    ballInOver: ballsInOver,
    lastSeq,
  };
}
