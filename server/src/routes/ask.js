import { Router } from 'express';
import { z } from 'zod';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { buildMatchStats } from '../services/matchStats.js';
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

export function createAskRouter({
  matchRepo = createDefaultMatchReader(),
  aiService = createAiService(),
}) {
  const router = Router();

  // Public or Bearer: computes grounded stats in JS first before asking Gemini (or deterministic fallback).
  router.post('/:id/ask', async (req, res, next) => {
    try {
      const { question } = askBodySchema.parse(req.body);
      const matchId = req.params.id;

      const [match, balls] = await Promise.all([
        typeof matchRepo.findMatchById === 'function' ? matchRepo.findMatchById(matchId) : null,
        matchRepo.findBallsSince(matchId, 0),
      ]);

      const stats = buildMatchStats(balls, match);
      const answer = await aiService.askMatch(question, stats);

      return res.status(200).json({ answer });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
