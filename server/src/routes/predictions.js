import { Router } from 'express';
import { z } from 'zod';
import { Prediction } from '../models/Prediction.js';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { computeScoreboard, getActiveCycleBalls } from '../services/scoreboard.js';
import {
  BUCKETS,
  createScoringService,
  isOverLocked,
} from '../services/scoring.js';

const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().min(0, 'over must be a non-negative integer'),
  bucket: z.enum(BUCKETS),
});

export function createMongoosePredictionRepo(PredictionModel = Prediction) {
  return {
    async createPrediction({ matchId, userId, innings, over, bucket }) {
      const created = await PredictionModel.create({
        matchId,
        userId,
        innings,
        over,
        bucket,
        pointsAwarded: null,
        scoredAt: null,
      });
      return typeof created.toJSON === 'function' ? created.toJSON() : created;
    },
  };
}

function createDefaultMatchReader() {
  return {
    async findMatchById(matchId) {
      return Match.findOne({ matchId }).lean();
    },
    async findBallsSince(matchId, since) {
      return Ball.find({ matchId, seq: { $gt: since } })
        .sort({ seq: 1 })
        .lean();
    },
  };
}

export function createPredictionsRouter({
  requireAuth,
  matchRepo = createDefaultMatchReader(),
  predictionRepo = createMongoosePredictionRepo(),
  scoringService = createScoringService(),
}) {
  const router = Router();

  // Bearer (fan/admin): submit one prediction per fan per (matchId, innings, over) before the over starts.
  router.post('/:id/predictions', requireAuth, async (req, res, next) => {
    try {
      const { innings, over, bucket } = predictionSchema.parse(req.body);
      const matchId = req.params.id;

      const match =
        typeof matchRepo.findMatchById === 'function'
          ? await matchRepo.findMatchById(matchId)
          : null;

      if (match?.oversLimit && over >= Number(match.oversLimit)) {
        return res.status(400).json({
          error: `over must be less than match oversLimit (${match.oversLimit})`,
        });
      }

      const allBalls = await matchRepo.findBallsSince(matchId, 0);
      const activeBalls = getActiveCycleBalls(allBalls);
      const latestBall = activeBalls.length > 0 ? activeBalls[activeBalls.length - 1] : null;
      const currentInnings =
        latestBall?.innings === 2 || latestBall?.innings === 1
          ? latestBall.innings
          : match?.currentInnings === 2
            ? 2
            : 1;

      const scoreboard = computeScoreboard(activeBalls, currentInnings);
      // Even a wide/no-ball starts the over and locks predictions immediately.
      const hasOverStarted = activeBalls.some(
        (ball) => (ball.innings ?? 1) === innings && ball.over === over
      );

      if (
        isOverLocked({
          targetInnings: innings,
          targetOver: over,
          currentInnings,
          currentOver: scoreboard.currentOver,
          hasOverStarted,
        })
      ) {
        return res.status(409).json({ error: 'Predictions are locked for this over' });
      }

      try {
        const prediction = await predictionRepo.createPrediction({
          matchId,
          userId: req.user.id,
          innings,
          over,
          bucket,
        });
        return res.status(201).json({ prediction });
      } catch (err) {
        if (err?.code === 11000) {
          return res.status(409).json({ error: 'Already predicted for this over' });
        }
        throw err;
      }
    } catch (error) {
      return next(error);
    }
  });

  // Public: ranked prediction leaderboard for a match.
  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const leaderboard = await scoringService.getLeaderboard(req.params.id);
      return res.status(200).json({ leaderboard });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
