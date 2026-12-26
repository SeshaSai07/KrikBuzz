import { Router } from 'express';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { requireRole } from '../middleware/roles.js';
import { computeScoreboard, getActiveCycleBalls } from '../services/scoreboard.js';

function formatMatch(match, scoreboard) {
  const plain = typeof match.toJSON === 'function' ? match.toJSON() : { ...match };
  const matchId = plain.matchId ?? plain.id;
  const computed = scoreboard ?? plain.scoreboard ?? computeScoreboard([], plain.currentInnings ?? 1);

  return {
    id: matchId,
    matchId,
    title: plain.title,
    teamA: plain.teamA,
    teamB: plain.teamB,
    status: plain.status,
    currentInnings: computed.innings ?? plain.currentInnings,
    currentOver: computed.currentOver ?? plain.currentOver,
    lastSeq: Math.max(Number(plain.lastSeq ?? 0), Number(computed.lastSeq ?? 0)),
    oversLimit: plain.oversLimit,
    scoreboard: computed,
  };
}

function formatBall(ball) {
  const plain = typeof ball.toJSON === 'function' ? ball.toJSON() : { ...ball };
  delete plain._id;
  delete plain.__v;
  return plain;
}

function parseSinceParam(rawSince) {
  if (rawSince === undefined || rawSince === '') {
    return 0;
  }
  const str = String(rawSince).trim();
  if (!/^\d+$/.test(str)) {
    return null;
  }
  const parsed = Number.parseInt(str, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Default Mongoose-backed match/ball repository. Tests may inject an in-memory implementation.
 */
export function createMongooseMatchRepo(MatchModel = Match, BallModel = Ball) {
  return {
    async listMatches() {
      return MatchModel.find({}).sort({ createdAt: 1 }).exec();
    },
    async findMatchById(matchId) {
      return MatchModel.findOne({ matchId }).lean();
    },
    async findBallsSince(matchId, since) {
      return BallModel.find({ matchId, seq: { $gt: since } })
        .sort({ seq: 1 })
        .exec();
    },
  };
}

const VALID_SIMULATE_ACTIONS = new Set(['step', 'start', 'stop', 'status', 'complete_innings']);

export function createMatchesRouter({
  requireAuth,
  matchRepo = createMongooseMatchRepo(),
  simulator = null,
  summaryService = null,
}) {
  const router = Router();

  // Public: returns all matches including the always-live "demo" match and computed scoreboard snapshot.
  router.get('/', async (_req, res, next) => {
    try {
      const matches = await matchRepo.listMatches();
      const enriched = await Promise.all(
        matches.map(async (match) => {
          const matchId = match.matchId ?? match.id;
          const balls = await matchRepo.findBallsSince(matchId, 0);
          const activeBalls = getActiveCycleBalls(balls);
          // Prefer latest persisted ball's innings to stay accurate during brief Match.updateOne windows.
          const latestInnings =
            activeBalls.length > 0 ? activeBalls[activeBalls.length - 1]?.innings : undefined;
          const innings = latestInnings === 2 || latestInnings === 1
            ? latestInnings
            : match.currentInnings === 2 ? 2 : 1;
          const scoreboard = computeScoreboard(balls, innings);
          return formatMatch(match, scoreboard);
        })
      );
      return res.status(200).json({ matches: enriched });
    } catch (error) {
      return next(error);
    }
  });

  // Public: ordered ball replay where seq > since (default since=0).
  router.get('/:id/balls', async (req, res, next) => {
    try {
      const since = parseSinceParam(req.query.since);
      if (since === null) {
        return res.status(400).json({ error: 'Query parameter "since" must be a non-negative integer' });
      }

      const balls = await matchRepo.findBallsSince(req.params.id, since);
      return res.status(200).json({ balls: balls.map(formatBall) });
    } catch (error) {
      return next(error);
    }
  });

  // Public G2 endpoint: returns { summaries: [...] } (empty array before first innings ends; 404 only if match missing).
  router.get('/:id/summary', async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match =
        typeof matchRepo.findMatchById === 'function'
          ? await matchRepo.findMatchById(matchId)
          : null;
      if (!match) {
        return res.status(404).json({ error: `Match "${matchId}" not found` });
      }
      if (!summaryService || typeof summaryService.getSummaries !== 'function') {
        return res.status(200).json({ summaries: [] });
      }
      const summaries = await summaryService.getSummaries(matchId);
      return res.status(200).json({ summaries });
    } catch (error) {
      return next(error);
    }
  });

  // Admin-only trigger (401 unauthenticated, 403 fan).
  // Supports optional { action: "step" | "start" | "stop" | "status" | "complete_innings", intervalMs }.
  router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res, next) => {
    const matchId = req.params.id;
    const requestedBy = { id: req.user.id, role: req.user.role };
    const rawAction = req.body?.action;
    const action = rawAction === undefined ? 'step' : String(rawAction).trim().toLowerCase();

    if (!VALID_SIMULATE_ACTIONS.has(action)) {
      return res.status(400).json({
        error:
          'Invalid simulate action. Expected one of: step, start, stop, status, complete_innings',
      });
    }

    if (!simulator) {
      return res.status(200).json({
        status: 'stub',
        matchId,
        message: 'Admin simulate route verified (no simulator instance attached).',
        requestedBy,
      });
    }

    try {
      if (action === 'start') {
        const status = simulator.start(matchId, req.body?.intervalMs);
        return res.status(200).json({ status: 'started', matchId, simulator: status, requestedBy });
      }

      if (action === 'stop') {
        const status = simulator.stop(matchId);
        return res.status(200).json({ status: 'stopped', matchId, simulator: status, requestedBy });
      }

      if (action === 'status') {
        const status = simulator.getStatus(matchId);
        return res.status(200).json({ status: 'ok', matchId, simulator: status, requestedBy });
      }

      if (action === 'complete_innings' && typeof simulator.completeInnings === 'function') {
        const result = await simulator.completeInnings(matchId);
        let summaries = [];
        if (summaryService && typeof summaryService.ensureInningsSummary === 'function') {
          await summaryService.ensureInningsSummary(matchId, result.innings);
          summaries = await summaryService.getSummaries(matchId);
        }
        return res.status(200).json({
          status: 'innings_completed',
          matchId,
          ...result,
          summaries,
          requestedBy,
        });
      }

      const result = await simulator.step(matchId);
      return res.status(200).json({
        status: 'stepped',
        matchId,
        seq: result.seq,
        ball: result.ball,
        scoreboard: result.scoreboard,
        simulator: simulator.getStatus(matchId),
        requestedBy,
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
