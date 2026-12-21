import { Router } from 'express';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { requireRole } from '../middleware/roles.js';

function formatMatch(match) {
  const plain = typeof match.toJSON === 'function' ? match.toJSON() : { ...match };
  const matchId = plain.matchId ?? plain.id;

  return {
    id: matchId,
    matchId,
    title: plain.title,
    teamA: plain.teamA,
    teamB: plain.teamB,
    status: plain.status,
    currentInnings: plain.currentInnings,
    currentOver: plain.currentOver,
    lastSeq: plain.lastSeq,
    oversLimit: plain.oversLimit,
    // Day 1 scoreboard summary stub; Day 2 will compute live totals from Ball records.
    scoreboard: plain.scoreboard ?? {
      runs: 0,
      wickets: 0,
      overs: `${plain.currentOver ?? 0}.0`,
      runRate: 0,
    },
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
  return Number.parseInt(str, 10);
}

/**
 * Default Mongoose-backed match/ball repository. Tests may inject an in-memory implementation.
 */
export function createMongooseMatchRepo(MatchModel = Match, BallModel = Ball) {
  return {
    async listMatches() {
      return MatchModel.find({}).sort({ createdAt: 1 }).exec();
    },
    async findBallsSince(matchId, since) {
      return BallModel.find({ matchId, seq: { $gt: since } })
        .sort({ seq: 1 })
        .exec();
    },
  };
}

export function createMatchesRouter({
  requireAuth,
  matchRepo = createMongooseMatchRepo(),
}) {
  const router = Router();

  // Public: returns all matches including the always-live "demo" match.
  router.get('/', async (_req, res, next) => {
    try {
      const matches = await matchRepo.listMatches();
      return res.status(200).json({ matches: matches.map(formatMatch) });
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

  // Admin-only trigger (401 unauthenticated, 403 fan). Day 1 stub; Day 2 wires simulator loop + /ws.
  router.post('/:id/simulate', requireAuth, requireRole('admin'), (req, res) => {
    return res.status(200).json({
      status: 'stub',
      matchId: req.params.id,
      message: 'Admin simulate route verified (Day 1 stub). Ball simulator loop and /ws fan-out are deferred to Day 2.',
      requestedBy: {
        id: req.user.id,
        role: req.user.role,
      },
    });
  });

  return router;
}
