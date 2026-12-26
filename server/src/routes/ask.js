import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { AskQuery } from '../models/AskQuery.js';
import { REFUSAL_MESSAGE, buildMatchStats } from '../services/matchStats.js';
import { createAiService } from '../services/aiService.js';

const askBodySchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Question is required')
    .max(400, 'Question must be 400 characters or fewer'),
});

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

export function createMongooseAskRepo(AskQueryModel = AskQuery) {
  return {
    async createAskQuery({ matchId, userId = null, question, answer, isRefusal = false }) {
      const conn = AskQueryModel?.db;
      if (conn && conn.readyState !== 1) {
        return null;
      }
      const created = await AskQueryModel.create({
        matchId,
        userId: userId ? String(userId) : null,
        question,
        answer,
        isRefusal: Boolean(isRefusal),
      });
      return typeof created.toJSON === 'function' ? created.toJSON() : created;
    },
  };
}

function extractOptionalUserId(req, jwtSecret) {
  if (!jwtSecret) return null;
  const authHeader = req.headers?.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    return payload?.sub ? String(payload.sub) : null;
  } catch {
    return null;
  }
}

export function createAskRouter({
  matchRepo = createDefaultMatchReader(),
  askRepo = createMongooseAskRepo(),
  aiService = createAiService(),
  jwtSecret = '',
  logger = console,
}) {
  const router = Router();

  // Public or Bearer: computes grounded stats in JS first, persists Q&A safely, and returns { answer }.
  router.post('/:id/ask', async (req, res, next) => {
    try {
      const { question } = askBodySchema.parse(req.body);
      const matchId = req.params.id;
      const userId = extractOptionalUserId(req, jwtSecret);

      const [match, balls] = await Promise.all([
        typeof matchRepo.findMatchById === 'function' ? matchRepo.findMatchById(matchId) : null,
        matchRepo.findBallsSince(matchId, 0),
      ]);

      const stats = buildMatchStats(balls, match);
      const answer = await aiService.askMatch(question, stats);
      const isRefusal = String(answer || '').startsWith(REFUSAL_MESSAGE);

      if (askRepo && typeof askRepo.createAskQuery === 'function') {
        try {
          await askRepo.createAskQuery({
            matchId,
            userId,
            question,
            answer,
            isRefusal,
          });
        } catch (persistErr) {
          logger.warn(
            `[ask] Failed to persist AskQuery for "${matchId}": ${persistErr?.message || persistErr}`
          );
        }
      }

      return res.status(200).json({ answer });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
