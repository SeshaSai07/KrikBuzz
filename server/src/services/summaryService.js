import { InningsSummary } from '../models/InningsSummary.js';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { computeScoreboard, formatOvers, getActiveCycleBalls } from './scoreboard.js';

/**
 * Pure deterministic single-innings aggregator computed strictly from stored Ball documents.
 */
export function buildInningsStats(balls = [], match = null, targetInnings = 1) {
  const innings = Number(targetInnings) === 2 ? 2 : 1;
  const activeBalls = getActiveCycleBalls(Array.isArray(balls) ? balls : []);
  const inningsBalls = activeBalls.filter((b) => (b.innings === 2 ? 2 : 1) === innings);
  const scoreboard = computeScoreboard(activeBalls, innings);

  const battersMap = new Map();
  const bowlersMap = new Map();
  let fours = 0;
  let sixes = 0;
  let extras = 0;
  const dismissals = [];

  for (const ball of inningsBalls) {
    const batRuns = Number(ball.runs ?? 0);
    const ballExtras = Number(ball.extras ?? 0);
    const totalRuns =
      typeof ball.totalRuns === 'number' ? ball.totalRuns : batRuns + ballExtras;
    const isLegal = ball.isLegal === true;
    const isWicket = ball.isWicket === true;

    extras += ballExtras;
    if (batRuns === 4) fours += 1;
    if (batRuns === 6) sixes += 1;

    if (ball.batsman) {
      let entry = battersMap.get(ball.batsman);
      if (!entry) {
        entry = { batsman: ball.batsman, runs: 0, balls: 0, fours: 0, sixes: 0 };
        battersMap.set(ball.batsman, entry);
      }
      entry.runs += batRuns;
      if (isLegal) entry.balls += 1;
      if (batRuns === 4) entry.fours += 1;
      if (batRuns === 6) entry.sixes += 1;
    }

    if (ball.bowler) {
      let entry = bowlersMap.get(ball.bowler);
      if (!entry) {
        entry = { bowler: ball.bowler, wickets: 0, runsConceded: 0, legalBalls: 0 };
        bowlersMap.set(ball.bowler, entry);
      }
      entry.runsConceded += totalRuns;
      if (isLegal) entry.legalBalls += 1;
      if (isWicket && ball.wicketType !== 'run out') {
        entry.wickets += 1;
      }
    }

    if (isWicket) {
      dismissals.push({
        batsman: ball.batsman || 'Batter',
        bowler: ball.bowler || 'Bowler',
        wicketType: ball.wicketType || 'out',
        over: ball.over,
        ballInOver: ball.ballInOver,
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

  const teamA = match?.teamA || 'Team A';
  const teamB = match?.teamB || 'Team B';

  return {
    matchId: match?.matchId ?? inningsBalls[0]?.matchId ?? 'demo',
    title: match?.title ?? `${teamA} vs ${teamB}`,
    battingTeam: innings === 1 ? teamA : teamB,
    bowlingTeam: innings === 1 ? teamB : teamA,
    innings,
    scoreboard,
    scoreSnapshot: `${scoreboard.runs}/${scoreboard.wickets} (${scoreboard.overs})`,
    boundaries: { fours, sixes },
    extras,
    totalDeliveries: inningsBalls.length,
    topScorer: battingTotals[0] ?? null,
    topBowler: bowlingTotals.find((b) => b.wickets > 0) ?? bowlingTotals[0] ?? null,
    wicketsCount: scoreboard.wickets,
    dismissals: dismissals.slice(-5),
  };
}

/**
 * Guaranteed deterministic innings summary + exactly 3 grounded highlights.
 */
export function buildFallbackInningsSummary(stats, innings = 1) {
  const inn = Number(innings) === 2 ? 2 : 1;
  const sb = stats?.scoreboard ?? { runs: 0, wickets: 0, overs: '0.0', runRate: 0 };
  const battingTeam = stats?.battingTeam || `Team ${inn}`;
  const fours = Number(stats?.boundaries?.fours ?? 0);
  const sixes = Number(stats?.boundaries?.sixes ?? 0);
  const extras = Number(stats?.extras ?? 0);

  const summary =
    `${battingTeam} finished innings ${inn} on ${sb.runs}/${sb.wickets} in ${sb.overs} overs ` +
    `(run rate ${sb.runRate}), hitting ${fours} four${fours === 1 ? '' : 's'} and ` +
    `${sixes} six${sixes === 1 ? '' : 'es'}.`;

  const topBat = stats?.topScorer;
  const h1 = topBat
    ? `Top scorer: ${topBat.batsman} made ${topBat.runs} runs off ${topBat.balls} balls (SR ${topBat.strikeRate}).`
    : `Total score: ${sb.runs}/${sb.wickets} recorded across ${sb.overs} overs.`;

  const topBowl = stats?.topBowler;
  const h2 = topBowl
    ? `Leading bowler: ${topBowl.bowler} took ${topBowl.wickets} wicket${topBowl.wickets === 1 ? '' : 's'} for ${topBowl.runsConceded} runs (${topBowl.overs} ov, Econ ${topBowl.economy}).`
    : `Wickets fallen: ${sb.wickets} wicket${sb.wickets === 1 ? '' : 's'} lost in innings ${inn}.`;

  const h3 =
    `Boundary & extras tally: ${fours} four${fours === 1 ? '' : 's'}, ` +
    `${sixes} six${sixes === 1 ? '' : 'es'}, and ${extras} extra run${extras === 1 ? '' : 's'}.`;

  return {
    innings: inn,
    summary,
    highlights: [h1, h2, h3],
    source: 'fallback',
  };
}

export function normalizeThreeHighlights(rawHighlights, fallbackHighlights) {
  const cleaned = Array.isArray(rawHighlights)
    ? rawHighlights.map((item) => String(item ?? '').trim()).filter(Boolean)
    : [];

  const result = cleaned.slice(0, 3);
  const fallbackPool = Array.isArray(fallbackHighlights) ? fallbackHighlights : [];
  let idx = 0;
  while (result.length < 3) {
    result.push(fallbackPool[idx] || `Innings highlight ${result.length + 1} recorded.`);
    idx += 1;
  }
  return result;
}

export function formatSummaryResponse(doc) {
  const plain = typeof doc?.toJSON === 'function' ? doc.toJSON() : { ...doc };
  return {
    innings: Number(plain.innings) === 2 ? 2 : 1,
    summary: String(plain.summary || ''),
    highlights: Array.isArray(plain.highlights) ? plain.highlights.slice(0, 3) : [],
    scoreSnapshot: String(plain.scoreSnapshot || ''),
    source: plain.source || 'fallback',
    createdAt:
      plain.createdAt instanceof Date
        ? plain.createdAt.toISOString()
        : String(plain.createdAt || new Date().toISOString()),
  };
}

export function createMongooseSummaryRepo(SummaryModel = InningsSummary) {
  return {
    async findByMatch(matchId) {
      return SummaryModel.find({ matchId }).sort({ innings: 1 }).lean();
    },
    async findByMatchAndInnings(matchId, innings) {
      return SummaryModel.findOne({ matchId, innings }).lean();
    },
    async saveSummary(doc) {
      const created = await SummaryModel.create(doc);
      return typeof created.toJSON === 'function' ? created.toJSON() : created;
    },
  };
}

function createDefaultMatchReader() {
  return {
    async findMatchById(matchId) {
      return Match.findOne({ matchId }).lean();
    },
    async findBallsSince(matchId, since = 0) {
      return Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).lean();
    },
  };
}

/**
 * G2 Innings Summary Service.
 * - Generates concise grounded summary + exactly 3 highlights asynchronously once per matchId+innings.
 * - Uses compound unique index + in-flight Set so concurrent triggers stay idempotent.
 * - Never throws unhandled errors into the live ball delivery loop.
 */
export function createSummaryService({
  summaryRepo = createMongooseSummaryRepo(),
  matchRepo = createDefaultMatchReader(),
  aiService = null,
  onSummaryCreated = null,
  logger = console,
} = {}) {
  const inFlightPromises = new Map();

  async function ensureInningsSummary(matchId, innings, { balls = null, match = null } = {}) {
    const inn = Number(innings) === 2 ? 2 : 1;
    const key = `${matchId}:${inn}`;

    const existing = await summaryRepo.findByMatchAndInnings(matchId, inn);
    if (existing) {
      return formatSummaryResponse(existing);
    }

    if (inFlightPromises.has(key)) {
      return inFlightPromises.get(key);
    }

    const work = (async () => {
      const [resolvedMatch, resolvedBalls] = await Promise.all([
        match ?? (typeof matchRepo.findMatchById === 'function' ? matchRepo.findMatchById(matchId) : null),
        balls ?? matchRepo.findBallsSince(matchId, 0),
      ]);

      const stats = buildInningsStats(resolvedBalls, resolvedMatch, inn);
      const fallback = buildFallbackInningsSummary(stats, inn);

      let generated = fallback;
      if (aiService && typeof aiService.generateInningsSummary === 'function') {
        try {
          const candidate = await aiService.generateInningsSummary(stats, inn);
          if (candidate && typeof candidate.summary === 'string' && candidate.summary.trim()) {
            generated = {
              innings: inn,
              summary: candidate.summary.trim(),
              highlights: normalizeThreeHighlights(candidate.highlights, fallback.highlights),
              source: candidate.source || 'gemini',
            };
          }
        } catch (err) {
          logger.warn(
            `[summary] AI summary failed for "${matchId}" inn=${inn} — using deterministic fallback: ${err?.message || err}`
          );
          generated = fallback;
        }
      }

      const record = {
        matchId,
        innings: inn,
        summary: generated.summary,
        highlights: normalizeThreeHighlights(generated.highlights, fallback.highlights),
        scoreSnapshot: stats.scoreSnapshot,
        source: generated.source,
        stats: {
          runs: stats.scoreboard.runs,
          wickets: stats.scoreboard.wickets,
          overs: stats.scoreboard.overs,
          runRate: stats.scoreboard.runRate,
          boundaries: stats.boundaries,
          extras: stats.extras,
          topScorer: stats.topScorer,
          topBowler: stats.topBowler,
        },
        createdAt: new Date(),
      };

      let saved;
      try {
        saved = await summaryRepo.saveSummary(record);
      } catch (err) {
        if (err?.code === 11000) {
          const raced = await summaryRepo.findByMatchAndInnings(matchId, inn);
          return raced ? formatSummaryResponse(raced) : null;
        }
        throw err;
      }

      const formatted = formatSummaryResponse(saved);
      if (typeof onSummaryCreated === 'function') {
        try {
          onSummaryCreated(matchId, formatted);
        } catch (err) {
          logger.warn(`[summary] Broadcast callback failed for "${matchId}": ${err?.message || err}`);
        }
      }

      return formatted;
    })();

    inFlightPromises.set(key, work);
    try {
      return await work;
    } finally {
      inFlightPromises.delete(key);
    }
  }

  async function getSummaries(matchId) {
    const rows = await summaryRepo.findByMatch(matchId);
    return rows.map(formatSummaryResponse);
  }

  return {
    ensureInningsSummary,
    getSummaries,
  };
}
