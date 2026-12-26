import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { computeScoreboard, getActiveCycleBalls } from './scoreboard.js';

const DEFAULT_INTERVAL_MS = 2500;

const TEAM_ROSTERS = Object.freeze({
  IND: ['R. Sharma', 'V. Kohli', 'S. Gill', 'S. Yadav', 'H. Pandya', 'J. Bumrah', 'M. Siraj', 'A. Patel'],
  AUS: ['T. Head', 'D. Warner', 'M. Marsh', 'S. Smith', 'G. Maxwell', 'M. Starc', 'P. Cummins', 'A. Zampa'],
});

const WICKET_TYPES = Object.freeze(['caught', 'bowled', 'lbw', 'run out']);

const DEFAULT_OUTCOMES = Object.freeze([
  { weight: 28, runs: 0, extras: 0, isLegal: true, isWicket: false },
  { weight: 30, runs: 1, extras: 0, isLegal: true, isWicket: false },
  { weight: 10, runs: 2, extras: 0, isLegal: true, isWicket: false },
  { weight: 2, runs: 3, extras: 0, isLegal: true, isWicket: false },
  { weight: 12, runs: 4, extras: 0, isLegal: true, isWicket: false },
  { weight: 5, runs: 6, extras: 0, isLegal: true, isWicket: false },
  { weight: 5, runs: 0, extras: 1, isLegal: false, isWicket: false, extraLabel: 'Wide' },
  { weight: 3, runs: 0, extras: 1, isLegal: false, isWicket: false, extraLabel: 'No ball' },
  { weight: 5, runs: 0, extras: 0, isLegal: true, isWicket: true },
]);

function pickOutcome(rng = Math.random) {
  const totalWeight = DEFAULT_OUTCOMES.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * totalWeight;
  for (const outcome of DEFAULT_OUTCOMES) {
    roll -= outcome.weight;
    if (roll <= 0) {
      return outcome;
    }
  }
  return DEFAULT_OUTCOMES[0];
}

function getRoster(teamCode, fallbackPrefix) {
  const key = String(teamCode || '').trim().toUpperCase();
  return (
    TEAM_ROSTERS[key] ?? [
      `${fallbackPrefix} Batter 1`,
      `${fallbackPrefix} Batter 2`,
      `${fallbackPrefix} Batter 3`,
      `${fallbackPrefix} Batter 4`,
      `${fallbackPrefix} Bowler 1`,
      `${fallbackPrefix} Bowler 2`,
    ]
  );
}

function buildCommentary({ batsman, bowler, runs, extras, isLegal, isWicket, wicketType, extraLabel }) {
  if (isWicket) {
    const label = extraLabel ? ` (${extraLabel})` : '';
    return `WICKET${label}! ${batsman} is out (${wicketType}) off ${bowler}.`;
  }
  if (!isLegal) {
    return `${extraLabel || 'Extra'} from ${bowler} (+${extras}).`;
  }
  if (runs === 6) return `SIX! ${batsman} launches ${bowler} over the ropes.`;
  if (runs === 4) return `FOUR! ${batsman} pierces the gap off ${bowler}.`;
  if (runs === 0) return `Dot ball. ${bowler} keeps ${batsman} quiet.`;
  return `${runs} run${runs > 1 ? 's' : ''} taken by ${batsman} off ${bowler}.`;
}

/**
 * Derives the next delivery context (innings, over, ballInOver, striker, bowler)
 * purely from persisted Ball history so restarts never drift.
 */
function deriveNextDeliveryState(match, existingBalls) {
  const oversLimit = Number(match.oversLimit ?? 20);
  const maxLegalBalls = oversLimit * 6;
  const activeBalls = getActiveCycleBalls(existingBalls);

  if (activeBalls.length === 0) {
    return { innings: 1, legalBallsInInnings: 0, wicketsInInnings: 0, isNewCycle: false };
  }

  const lastBall = activeBalls[activeBalls.length - 1];
  const lastInnings = lastBall.innings === 2 ? 2 : 1;
  const board = computeScoreboard(activeBalls, lastInnings);
  const inningsEnded = board.wickets >= 10 || board.legalBalls >= maxLegalBalls;

  if (!inningsEnded) {
    return {
      innings: lastInnings,
      legalBallsInInnings: board.legalBalls,
      wicketsInInnings: board.wickets,
      isNewCycle: false,
    };
  }

  if (lastInnings === 1) {
    return { innings: 2, legalBallsInInnings: 0, wicketsInInnings: 0, isNewCycle: false };
  }

  // Innings 2 ended: loop seamlessly back to innings 1 with monotonically increasing seq.
  return { innings: 1, legalBallsInInnings: 0, wicketsInInnings: 0, isNewCycle: true };
}

function generateDelivery({ match, seq, state, outcomePicker = pickOutcome, rng = Math.random }) {
  const outcome = outcomePicker(rng);
  const isLegal = outcome.isLegal !== false;
  const runs = Math.max(0, Number(outcome.runs ?? 0));
  const extras = Math.max(0, Number(outcome.extras ?? 0));
  const totalRuns = runs + extras;
  const isWicket = Boolean(outcome.isWicket);
  const wicketType = isWicket
    ? outcome.wicketType ??
      (isLegal ? WICKET_TYPES[Math.floor(rng() * WICKET_TYPES.length)] : 'run out')
    : null;

  // Zero-based over and 1-based legal ball index (null for wides/no-balls).
  const over = Math.floor(state.legalBallsInInnings / 6);
  const ballInOver = isLegal ? (state.legalBallsInInnings % 6) + 1 : null;

  const battingTeam = state.innings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = state.innings === 1 ? match.teamB : match.teamA;
  const batters = getRoster(battingTeam, battingTeam || 'Bat');
  const bowlers = getRoster(bowlingTeam, bowlingTeam || 'Bowl');

  const batsman = batters[state.wicketsInInnings % batters.length];
  const bowler = bowlers[(over + 4) % bowlers.length];

  const commentary = buildCommentary({
    batsman,
    bowler,
    runs,
    extras,
    isLegal,
    isWicket,
    wicketType,
    extraLabel: outcome.extraLabel,
  });

  return {
    matchId: match.matchId,
    seq,
    innings: state.innings,
    over,
    ballInOver,
    isLegal,
    runs,
    extras,
    totalRuns,
    isWicket,
    wicketType,
    batsman,
    bowler,
    commentary,
    timestamp: new Date(),
  };
}

/**
 * Default Mongoose store backing atomic seq allocation and Ball persistence.
 */
export function createMongooseSimulatorStore(MatchModel = Match, BallModel = Ball) {
  return {
    async allocateNextSeq(matchId) {
      // Atomic per-match monotonic sequence increment at the MongoDB document level.
      return MatchModel.findOneAndUpdate(
        { matchId },
        { $inc: { lastSeq: 1 } },
        { returnDocument: 'after' }
      ).lean();
    },
    async findBallsByMatch(matchId) {
      return BallModel.find({ matchId }).sort({ seq: 1 }).lean();
    },
    async insertBall(ballDoc) {
      const created = await BallModel.create(ballDoc);
      return typeof created.toJSON === 'function' ? created.toJSON() : created;
    },
    async updateMatchProgress(matchId, { status, currentInnings, currentOver }) {
      await MatchModel.updateOne(
        { matchId },
        { $set: { status, currentInnings, currentOver } }
      ).exec();
    },
    async updateBallCommentary(matchId, seq, commentary) {
      await BallModel.updateOne(
        { matchId, seq },
        { $set: { commentary } }
      ).exec();
    },
  };
}

export function createSimulator({
  store = createMongooseSimulatorStore(),
  onBall = () => {},
  onOverComplete = null,
  onInningsComplete = null,
  onCommentaryRequest = null,
  defaultIntervalMs = DEFAULT_INTERVAL_MS,
  outcomePicker = pickOutcome,
  rng = Math.random,
  logger = console,
} = {}) {
  /** @type {Map<string, { timer: NodeJS.Timeout | null, running: boolean, intervalMs: number, inFlight: boolean, lastError: string | null }>} */
  const loops = new Map();

  function getOrCreateLoop(matchId) {
    let loop = loops.get(matchId);
    if (!loop) {
      loop = {
        timer: null,
        running: false,
        intervalMs: defaultIntervalMs,
        inFlight: false,
        lastError: null,
      };
      loops.set(matchId, loop);
    }
    return loop;
  }

  async function step(matchId = 'demo') {
    const loop = getOrCreateLoop(matchId);

    // Wait briefly or refuse overlapping step calls on the same match to keep ordering tight.
    if (loop.inFlight) {
      const busyError = new Error(`Simulation step already in progress for match "${matchId}"`);
      busyError.statusCode = 409;
      throw busyError;
    }

    loop.inFlight = true;
    try {
      const updatedMatch = await store.allocateNextSeq(matchId);
      if (!updatedMatch) {
        const notFound = new Error(`Match "${matchId}" not found`);
        notFound.statusCode = 404;
        throw notFound;
      }

      const seq = Number(updatedMatch.lastSeq);
      const existingBalls = await store.findBallsByMatch(matchId);
      const nextState = deriveNextDeliveryState(updatedMatch, existingBalls);

      const ballDoc = generateDelivery({
        match: updatedMatch,
        seq,
        state: nextState,
        outcomePicker,
        rng,
      });

      const savedBall = await store.insertBall(ballDoc);

      // Compute scoreboard deterministically from persisted history + newly committed ball.
      const combinedBalls = nextState.isNewCycle ? [savedBall] : [...existingBalls, savedBall];
      const scoreboard = computeScoreboard(combinedBalls, savedBall.innings);

      await store.updateMatchProgress(matchId, {
        status: 'live',
        currentInnings: savedBall.innings,
        currentOver: scoreboard.currentOver,
      });

      const wirePayload = {
        type: 'ball',
        seq: savedBall.seq,
        matchId,
        ...savedBall,
        ball: savedBall,
        scoreboard,
        isReplay: false,
      };

      // Sub-second fan-out: never await external network/LLM calls before emitting.
      onBall(matchId, wirePayload);

      // Trigger idempotent over scoring asynchronously on the 6th legal delivery of an over.
      const completedOver =
        savedBall.isLegal === true && scoreboard.ballInOver === 0 && scoreboard.legalBalls > 0;
      if (completedOver && typeof onOverComplete === 'function') {
        void Promise.resolve(onOverComplete(matchId, savedBall.innings, savedBall.over)).catch(
          (err) => {
            logger.error(
              `[simulator] Over scoring hook failed for "${matchId}" (${savedBall.innings}.${savedBall.over}): ${err.message}`
            );
          }
        );
      }

      // Trigger idempotent G2 innings summary asynchronously when the innings completes.
      const oversLimit = Number(updatedMatch.oversLimit ?? 20);
      const maxLegalBalls = oversLimit * 6;
      const inningsEnded =
        scoreboard.wickets >= 10 || scoreboard.legalBalls >= maxLegalBalls;
      if (inningsEnded && typeof onInningsComplete === 'function') {
        void Promise.resolve(
          onInningsComplete(matchId, savedBall.innings, {
            balls: combinedBalls,
            match: updatedMatch,
            scoreboard,
          })
        ).catch((err) => {
          logger.error(
            `[simulator] Innings summary hook failed for "${matchId}" inn=${savedBall.innings}: ${err.message}`
          );
        });
      }

      // Fire-and-forget AI commentary generation strictly AFTER ball fan-out.
      if (typeof onCommentaryRequest === 'function') {
        void Promise.resolve(onCommentaryRequest(matchId, savedBall)).catch((err) => {
          logger.error(
            `[simulator] Async commentary hook failed for "${matchId}" seq=${savedBall.seq}: ${err.message}`
          );
        });
      }

      loop.lastError = null;
      return { ball: savedBall, scoreboard, seq: savedBall.seq, inningsEnded };
    } catch (error) {
      loop.lastError = error.message;
      // Duplicate seq write is rejected by Mongo's unique index; never broadcast a duplicate.
      if (error?.code === 11000) {
        logger.error(`[simulator] Duplicate seq rejected by unique index for match "${matchId}"`);
      }
      throw error;
    } finally {
      loop.inFlight = false;
    }
  }

  function scheduleNextTick(matchId) {
    const loop = loops.get(matchId);
    if (!loop || !loop.running) return;

    loop.timer = setTimeout(async () => {
      try {
        await step(matchId);
      } catch (error) {
        // Keep the simulator loop and HTTP/WS server alive across transient DB errors.
        logger.error(`[simulator] Tick failed for "${matchId}": ${error.message}`);
      } finally {
        scheduleNextTick(matchId);
      }
    }, loop.intervalMs);

    if (typeof loop.timer.unref === 'function') {
      loop.timer.unref();
    }
  }

  function start(matchId = 'demo', intervalMs = defaultIntervalMs) {
    const safeInterval = Number.parseInt(String(intervalMs ?? defaultIntervalMs), 10);
    const effectiveInterval =
      Number.isInteger(safeInterval) && safeInterval >= 200 ? safeInterval : defaultIntervalMs;

    const loop = getOrCreateLoop(matchId);
    loop.intervalMs = effectiveInterval;

    if (loop.running) {
      return getStatus(matchId);
    }

    loop.running = true;
    scheduleNextTick(matchId);
    logger.log(`[simulator] Started continuous loop for "${matchId}" every ${effectiveInterval}ms`);
    return getStatus(matchId);
  }

  function stop(matchId = 'demo') {
    const loop = loops.get(matchId);
    if (!loop) {
      return getStatus(matchId);
    }
    loop.running = false;
    if (loop.timer) {
      clearTimeout(loop.timer);
      loop.timer = null;
    }
    logger.log(`[simulator] Stopped loop for "${matchId}"`);
    return getStatus(matchId);
  }

  function stopAll() {
    for (const matchId of loops.keys()) {
      stop(matchId);
    }
  }

  function isRunning(matchId = 'demo') {
    return Boolean(loops.get(matchId)?.running);
  }

  function getStatus(matchId = 'demo') {
    const loop = loops.get(matchId);
    return {
      running: Boolean(loop?.running),
      intervalMs: loop?.intervalMs ?? defaultIntervalMs,
      inFlight: Boolean(loop?.inFlight),
      lastError: loop?.lastError ?? null,
    };
  }

  /**
   * Admin/test helper: deterministically advances the current innings until it completes
   * (10 wickets or oversLimit reached) so G2 innings summaries can be tested cleanly.
   */
  async function completeInnings(matchId = 'demo') {
    const maxSafetySteps = 200;
    let lastResult = null;
    let steps = 0;

    for (let i = 0; i < maxSafetySteps; i += 1) {
      const result = await step(matchId);
      lastResult = result;
      steps += 1;
      if (result.inningsEnded) {
        return {
          innings: result.ball.innings,
          seq: result.seq,
          scoreboard: result.scoreboard,
          steps,
        };
      }
    }

    return {
      innings: lastResult?.ball?.innings ?? 1,
      seq: lastResult?.seq ?? 0,
      scoreboard: lastResult?.scoreboard ?? null,
      steps,
    };
  }

  return {
    step,
    completeInnings,
    start,
    stop,
    stopAll,
    isRunning,
    getStatus,
  };
}

export { deriveNextDeliveryState, generateDelivery, pickOutcome };
