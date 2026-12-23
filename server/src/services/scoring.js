import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { getActiveCycleBalls } from './scoreboard.js';

export const BUCKETS = Object.freeze(['0-5', '6-10', '11+']);

const BUCKET_INDEX = Object.freeze({
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
});

/**
 * Maps total runs scored in an over (including wides/no-balls/extras) to its bucket.
 */
export function getBucketForRuns(runs) {
  const safeRuns = Number(runs ?? 0);
  if (safeRuns <= 5) return '0-5';
  if (safeRuns <= 10) return '6-10';
  return '11+';
}

/**
 * Exact bucket match = 10 pts, adjacent bucket = 3 pts, miss = 0 pts.
 */
export function calculatePoints(predictedBucket, actualBucket) {
  const predIdx = BUCKET_INDEX[predictedBucket];
  const actualIdx = BUCKET_INDEX[actualBucket];
  if (predIdx === undefined || actualIdx === undefined) {
    return 0;
  }
  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Predictions lock the moment the target over starts (even on an illegal first delivery).
 */
export function isOverLocked({
  targetInnings,
  targetOver,
  currentInnings,
  currentOver,
  hasOverStarted = false,
}) {
  if (targetInnings < currentInnings) {
    return true;
  }
  if (targetInnings === currentInnings && targetOver < currentOver) {
    return true;
  }
  if (targetInnings === currentInnings && targetOver === currentOver && hasOverStarted) {
    return true;
  }
  return false;
}

function defaultScoringDeps() {
  return {
    async findBallsByMatch(matchId) {
      return Ball.find({ matchId }).sort({ seq: 1 }).lean();
    },
    async scoreUnscoredPredictions({ matchId, innings, over, actualBucket, scoredAt }) {
      let updatedCount = 0;
      for (const bucket of BUCKETS) {
        const pointsAwarded = calculatePoints(bucket, actualBucket);
        // Filtering pointsAwarded: null guarantees idempotency across retries/re-scoring.
        const result = await Prediction.updateMany(
          { matchId, innings, over, bucket, pointsAwarded: null },
          { $set: { pointsAwarded, scoredAt } }
        ).exec();
        updatedCount += Number(result.modifiedCount ?? 0);
      }
      return updatedCount;
    },
    async aggregateLeaderboard(matchId) {
      const rows = await Prediction.aggregate([
        { $match: { matchId, pointsAwarded: { $ne: null } } },
        {
          $group: {
            _id: '$userId',
            points: { $sum: '$pointsAwarded' },
            correctCount: {
              $sum: { $cond: [{ $eq: ['$pointsAwarded', 10] }, 1, 0] },
            },
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            userId: { $toString: '$_id' },
            name: { $ifNull: ['$user.name', 'Fan'] },
            points: 1,
            correctCount: 1,
          },
        },
        { $sort: { points: -1, correctCount: -1, name: 1 } },
      ]).exec();
      return rows;
    },
  };
}

/**
 * Injectable scoring service factory (used by tests and server wiring).
 */
export function createScoringService(deps = {}) {
  const store = { ...defaultScoringDeps(), ...deps };

  async function scoreCompletedOver(matchId, innings, over) {
    const allBalls = await store.findBallsByMatch(matchId);
    const activeBalls = getActiveCycleBalls(allBalls);

    let actualRuns = 0;
    for (const ball of activeBalls) {
      if ((ball.innings ?? 1) === innings && ball.over === over) {
        const ballTotal =
          typeof ball.totalRuns === 'number'
            ? ball.totalRuns
            : Number(ball.runs ?? 0) + Number(ball.extras ?? 0);
        actualRuns += Number.isFinite(ballTotal) ? ballTotal : 0;
      }
    }

    const actualBucket = getBucketForRuns(actualRuns);
    const scoredAt = new Date();
    const updatedCount = await store.scoreUnscoredPredictions({
      matchId,
      innings,
      over,
      actualBucket,
      scoredAt,
    });

    return { updatedCount, actualRuns, actualBucket };
  }

  async function getLeaderboard(matchId) {
    return store.aggregateLeaderboard(matchId);
  }

  return {
    scoreCompletedOver,
    getLeaderboard,
  };
}

const defaultService = createScoringService();

export async function scoreCompletedOver(matchId, innings, over) {
  return defaultService.scoreCompletedOver(matchId, innings, over);
}

export async function getLeaderboard(matchId) {
  return defaultService.getLeaderboard(matchId);
}
