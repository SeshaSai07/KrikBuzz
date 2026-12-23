import { computeScoreboard, formatOvers, getActiveCycleBalls } from './scoreboard.js';

export const REFUSAL_MESSAGE = 'I cannot answer that from the available match data.';

/**
 * Pure deterministic match statistics aggregator used to ground "Ask the Match"
 * BEFORE any LLM call so statistics are never hallucinated.
 */
export function buildMatchStats(balls = [], match = null) {
  const activeBalls = getActiveCycleBalls(Array.isArray(balls) ? balls : []);
  const latestBall = activeBalls.length > 0 ? activeBalls[activeBalls.length - 1] : null;
  const currentInnings =
    latestBall?.innings === 2 || latestBall?.innings === 1
      ? latestBall.innings
      : match?.currentInnings === 2
        ? 2
        : 1;

  const scoreboard = computeScoreboard(activeBalls, currentInnings);
  const innings1 = computeScoreboard(activeBalls, 1);
  const innings2 = computeScoreboard(activeBalls, 2);

  const battersMap = new Map();
  const bowlersMap = new Map();
  const wicketsList = [];
  let fours = 0;
  let sixes = 0;

  for (const ball of activeBalls) {
    const innings = ball.innings === 2 ? 2 : 1;
    const batRuns = Number(ball.runs ?? 0);
    const extras = Number(ball.extras ?? 0);
    const totalRuns =
      typeof ball.totalRuns === 'number' ? ball.totalRuns : batRuns + extras;
    const isLegal = ball.isLegal === true;
    const isWicket = ball.isWicket === true;

    if (batRuns === 4) fours += 1;
    if (batRuns === 6) sixes += 1;

    if (ball.batsman) {
      const batKey = `${innings}:${ball.batsman}`;
      let entry = battersMap.get(batKey);
      if (!entry) {
        entry = { batsman: ball.batsman, innings, runs: 0, balls: 0, fours: 0, sixes: 0 };
        battersMap.set(batKey, entry);
      }
      entry.runs += batRuns;
      if (isLegal) entry.balls += 1;
      if (batRuns === 4) entry.fours += 1;
      if (batRuns === 6) entry.sixes += 1;
    }

    if (ball.bowler) {
      const bowlKey = `${innings}:${ball.bowler}`;
      let entry = bowlersMap.get(bowlKey);
      if (!entry) {
        entry = { bowler: ball.bowler, innings, wickets: 0, runsConceded: 0, legalBalls: 0 };
        bowlersMap.set(bowlKey, entry);
      }
      entry.runsConceded += totalRuns;
      if (isLegal) entry.legalBalls += 1;
      if (isWicket && ball.wicketType !== 'run out') {
        entry.wickets += 1;
      }
    }

    if (isWicket) {
      wicketsList.push({
        seq: ball.seq,
        innings,
        over: ball.over,
        ballInOver: ball.ballInOver,
        batsman: ball.batsman,
        bowler: ball.bowler,
        wicketType: ball.wicketType || 'out',
      });
    }
  }

  const battingTotals = [...battersMap.values()]
    .map((b) => ({
      ...b,
      strikeRate: b.balls === 0 ? 0 : Number(((b.runs * 100) / b.balls).toFixed(2)),
    }))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);

  const bowlingTotals = [...bowlersMap.values()]
    .map((b) => ({
      ...b,
      overs: formatOvers(b.legalBalls),
      economy: b.legalBalls === 0 ? 0 : Number(((b.runsConceded * 6) / b.legalBalls).toFixed(2)),
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runsConceded - b.runsConceded);

  const recentBalls = activeBalls.slice(-6).map((b) => ({
    seq: b.seq,
    innings: b.innings,
    over: b.over,
    ballInOver: b.ballInOver,
    isLegal: b.isLegal,
    runs: b.runs,
    extras: b.extras,
    totalRuns: typeof b.totalRuns === 'number' ? b.totalRuns : Number(b.runs ?? 0) + Number(b.extras ?? 0),
    isWicket: Boolean(b.isWicket),
    wicketType: b.wicketType ?? null,
    batsman: b.batsman,
    bowler: b.bowler,
  }));

  return {
    matchId: match?.matchId ?? latestBall?.matchId ?? 'demo',
    title: match?.title ?? 'Live Match',
    teamA: match?.teamA ?? 'Team A',
    teamB: match?.teamB ?? 'Team B',
    status: match?.status ?? 'live',
    totalDeliveries: activeBalls.length,
    currentInnings,
    scoreboard,
    inningsBreakdown: {
      innings1,
      innings2,
    },
    topScorer: battingTotals[0] ?? null,
    topBowler: bowlingTotals.find((b) => b.wickets > 0) ?? bowlingTotals[0] ?? null,
    battingTotals: battingTotals.slice(0, 10),
    bowlingTotals: bowlingTotals.slice(0, 10),
    wicketsList: wicketsList.slice(-10),
    recentBalls,
    boundaries: { fours, sixes },
  };
}

const UNANSWERABLE_PATTERNS = [
  /\bwho will win\b/i,
  /\bwill\s+\w+\s+win\b/i,
  /\bpredict(ion)?\b/i,
  /\bfuture\b/i,
  /\bnext over\b/i,
  /\bweather\b/i,
  /\brain\b/i,
  /\bstadium\b/i,
  /\bvenue\b/i,
  /\bpitch\b/i,
  /\bumpire\b/i,
  /\bcrowd\b/i,
  /\btoss\b/i,
  /\battendance\b/i,
  /\bticket\b/i,
  /\bworld cup\b/i,
  /\bipl\b/i,
  /\bcareer\b/i,
  /\bbirthday\b/i,
  /\bnet worth\b/i,
  /\bcoach\b/i,
  /\bpresident\b/i,
  /\bprime minister\b/i,
];

/**
 * Guards against future-prediction, off-topic, or unstored trivia questions
 * so neither Gemini nor fallback logic ever hallucinates outside stored facts.
 */
export function isUnanswerableQuestion(question) {
  const normalized = String(question || '').trim();
  if (!normalized) return true;
  return UNANSWERABLE_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Deterministic grounded fallback for common match questions when Gemini is unavailable,
 * rate-limited (429), or timed out. Returns REFUSAL_MESSAGE for anything outside stored stats.
 */
export function answerQuestionDeterministically(question, stats) {
  if (isUnanswerableQuestion(question) || !stats) {
    return REFUSAL_MESSAGE;
  }

  const q = String(question).toLowerCase();
  const sb = stats.scoreboard;

  if (stats.totalDeliveries === 0) {
    if (/\b(score|runs|wickets|overs|run rate|top scorer|bowler|batsman|batter)\b/i.test(q)) {
      return `No deliveries have been bowled yet (${sb.runs}/${sb.wickets} in ${sb.overs} overs).`;
    }
    return REFUSAL_MESSAGE;
  }

  if (/\b(top scorer|highest scorer|most runs|leading run|best bat)\b/i.test(q)) {
    const top = stats.topScorer;
    if (!top) return REFUSAL_MESSAGE;
    return `${top.batsman} is the top scorer with ${top.runs} runs off ${top.balls} balls (SR ${top.strikeRate}).`;
  }

  if (/\b(top bowler|highest wicket|most wickets|leading wicket|best bowl)\b/i.test(q)) {
    const top = stats.topBowler;
    if (!top) return REFUSAL_MESSAGE;
    return `${top.bowler} leads the bowling with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runsConceded} runs in ${top.overs} overs (Econ ${top.economy}).`;
  }

  if (/\b(run rate|rr|scoring rate)\b/i.test(q)) {
    return `Current run rate in innings ${sb.innings} is ${sb.runRate} (${sb.runs}/${sb.wickets} in ${sb.overs} overs).`;
  }

  if (/\b(last wicket|recent wicket|who got out|wicket(s)? fallen)\b/i.test(q)) {
    if (stats.wicketsList.length === 0) {
      return `No wickets have fallen yet in the current match (${sb.runs}/${sb.wickets} in ${sb.overs} overs).`;
    }
    const last = stats.wicketsList[stats.wicketsList.length - 1];
    return `${sb.wickets} wicket${sb.wickets === 1 ? '' : 's'} down in innings ${sb.innings}. Most recent: ${last.batsman} (${last.wicketType}) off ${last.bowler}.`;
  }

  if (/\b(boundar|four|six)\b/i.test(q)) {
    return `There have been ${stats.boundaries.fours} four${stats.boundaries.fours === 1 ? '' : 's'} and ${stats.boundaries.sixes} six${stats.boundaries.sixes === 1 ? '' : 'es'} so far.`;
  }

  if (/\b(recent|last 6|last six|last ball|latest ball)\b/i.test(q)) {
    const summary = stats.recentBalls
      .map((b) => (b.isWicket ? 'W' : b.isLegal ? String(b.totalRuns) : `${b.totalRuns}*`))
      .join(', ');
    return `Last ${stats.recentBalls.length} deliveries: ${summary}. Current score: ${sb.runs}/${sb.wickets} (${sb.overs} overs).`;
  }

  if (/\b(current score|score|runs|overs|how many wickets|wickets|innings|status)\b/i.test(q)) {
    return `Current score (innings ${sb.innings}): ${sb.runs}/${sb.wickets} in ${sb.overs} overs (run rate ${sb.runRate}).`;
  }

  return REFUSAL_MESSAGE;
}
