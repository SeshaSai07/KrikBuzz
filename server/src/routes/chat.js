import { Router } from 'express';
import { z } from 'zod';
import { ChatMessage } from '../models/ChatMessage.js';
import { createChatRateLimiter } from '../middleware/chatRateLimit.js';
import { createAiService } from '../services/aiService.js';

const chatBodySchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Chat message cannot be empty')
    .max(280, 'Chat message must be 280 characters or fewer'),
});

export function createMongooseChatRepo(ChatMessageModel = ChatMessage) {
  return {
    async createMessage({ matchId, userId, userName, text }) {
      const created = await ChatMessageModel.create({
        matchId,
        userId,
        userName,
        text,
      });
      return typeof created.toJSON === 'function' ? created.toJSON() : created;
    },
  };
}

function validateChatText(req, res, next) {
  const parsed = chatBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Validation failed',
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  req.validatedChatText = parsed.data.text;
  return next();
}

export function createChatRouter({
  requireAuth,
  chatRateLimiter = createChatRateLimiter({ maxMessages: 5, windowMs: 10000 }),
  aiService = createAiService(),
  chatRepo = createMongooseChatRepo(),
  onChatMessage = () => {},
}) {
  const router = Router();

  // Four-stage gate: Auth (401) -> Validate text (400) -> Rate Limit (429) -> AI Moderation (422) -> Persist & Broadcast.
  router.post('/:id/chat', requireAuth, validateChatText, chatRateLimiter, async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const text = req.validatedChatText;

      const verdict = await aiService.moderateChat(text);
      if (!verdict?.allowed) {
        // Never persist or broadcast abusive/toxic messages.
        return res.status(422).json({
          error: 'Message rejected by moderation',
          reason: verdict?.reason || 'Message violates community guidelines',
        });
      }

      const saved = await chatRepo.createMessage({
        matchId,
        userId: req.user.id,
        userName: req.user.name,
        text,
      });

      const message = {
        id: String(saved.id ?? saved._id),
        matchId: saved.matchId ?? matchId,
        userId: String(saved.userId ?? req.user.id),
        userName: saved.userName ?? req.user.name,
        text: saved.text ?? text,
        createdAt: saved.createdAt ?? new Date().toISOString(),
      };

      onChatMessage(matchId, message);
      return res.status(201).json({ message });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
