import { Router } from 'express';
import { Match } from '../models/Match.js';
import { Ball } from '../models/Ball.js';
import { buildMatchStats } from '../services/matchStats.js';
import { createAiService } from '../services/aiService.js';

const MAX_CACHED_UPDATES = 12;
const MANUAL_COOLDOWN_MS = 3500;

export function createLiveUpdatesStore() {
  const byMatch = new Map();
  const lastGeneratedAt = new Map();
  const inFlight = new Map();

  function list(matchId) {
    return [...(byMatch.get(matchId) || [])];
  }

  function add(matchId, update) {
    const existing = byMatch.get(matchId) || [];
    const next = [update, ...existing.filter((u) => u.id !== update.id)].slice(0, MAX_CACHED_UPDATES);
    byMatch.set(matchId, next);
    lastGeneratedAt.set(matchId, Date.now());
    return next;
  }

  function getLastGeneratedAt(matchId) {
    return lastGeneratedAt.get(matchId) || 0;
  }

  function isInFlight(matchId) {
    return Boolean(inFlight.get(matchId));
  }

  function setInFlight(matchId, active) {
    if (active) {
      inFlight.set(matchId, true);
    } else {
      inFlight.delete(matchId);
    }
  }

  return { list, add, getLastGeneratedAt, isInFlight, setInFlight };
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

export function createLiveUpdatesRouter({
  matchRepo = createDefaultMatchReader(),
  aiService = createAiService(),
  liveUpdatesStore = createLiveUpdatesStore(),
  onLiveUpdate = null,
}) {
  const router = Router();

  // Public: returns recent Gemini-generated live match updates + configuration flag.
  router.get('/:id/live-updates', (req, res) => {
    const matchId = req.params.id;
    return res.status(200).json({
      matchId,
      model: aiService.model || 'gemini-helium',
      geminiConfigured: Boolean(aiService.isConfigured),
      updates: liveUpdatesStore.list(matchId),
    });
  });

  // Public: generates a fresh Gemini live briefing grounded strictly in current match data.
  router.post('/:id/live-updates', async (req, res, next) => {
    const matchId = req.params.id;
    if (!aiService.isConfigured) {
      return res.status(503).json({
        code: 'GEMINI_KEY_MISSING',
        error:
          'Gemini API key is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to generate live AI match updates.',
        geminiConfigured: false,
      });
    }

    const elapsed = Date.now() - liveUpdatesStore.getLastGeneratedAt(matchId);
    if (liveUpdatesStore.isInFlight(matchId)) {
      return res.status(429).json({
        error: 'A live Gemini update is already being generated. Please wait a second.',
      });
    }
    if (elapsed < MANUAL_COOLDOWN_MS && req.body?.force !== true) {
      const retryAfterSec = Math.max(1, Math.ceil((MANUAL_COOLDOWN_MS - elapsed) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Please wait ${retryAfterSec}s before requesting another live update.`,
        retryAfter: retryAfterSec,
      });
    }

    liveUpdatesStore.setInFlight(matchId, true);
    try {
      const [match, balls] = await Promise.all([
        typeof matchRepo.findMatchById === 'function' ? matchRepo.findMatchById(matchId) : null,
        matchRepo.findBallsSince(matchId, 0),
      ]);

      const stats = buildMatchStats(balls, match);
      const recentChat = Array.isArray(req.body?.recentChat) ? req.body.recentChat.slice(-5) : [];
      const update = await aiService.generateLiveMatchUpdate(stats, {
        trigger: 'manual',
        recentChat,
      });

      const updates = liveUpdatesStore.add(matchId, update);
      if (typeof onLiveUpdate === 'function') {
        onLiveUpdate(matchId, update);
      }

      return res.status(200).json({
        matchId,
        model: aiService.model || 'gemini-helium',
        geminiConfigured: true,
        update,
        updates,
      });
    } catch (error) {
      if (error?.statusCode) {
        return res.status(error.statusCode).json({
          code: error.code || 'GEMINI_ERROR',
          error: error.message,
          geminiConfigured: error.code !== 'GEMINI_KEY_MISSING',
        });
      }
      return next(error);
    } finally {
      liveUpdatesStore.setInFlight(matchId, false);
    }
  });

  return router;
}
