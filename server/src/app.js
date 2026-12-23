import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createRequireAuth } from './middleware/auth.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';

function buildCorsOptions(corsOrigins) {
  const allowed = Array.isArray(corsOrigins)
    ? corsOrigins
    : String(corsOrigins || 'http://localhost:5173')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

  const allowAll = allowed.includes('*');
  const allowedSet = new Set(allowed);

  return {
    origin(origin, callback) {
      // Allow non-browser requests (curl, UptimeRobot, automated API clients).
      if (!origin || allowAll || allowedSet.has(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: !allowAll,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  };
}

/**
 * Express app factory.
 * Accepts optional repository/config overrides so tests can run cleanly
 * without requiring a live MongoDB server.
 */
export function createApp({
  jwtSecret,
  jwtExpiresIn = '7d',
  corsOrigins = ['http://localhost:5173'],
  isProduction = process.env.NODE_ENV === 'production',
  userRepo,
  matchRepo,
  predictionRepo,
  scoringService,
  chatRepo,
  chatRateLimiter,
  aiService,
  onChatMessage,
  simulator = null,
  logger = console,
} = {}) {
  const effectiveJwtSecret = jwtSecret || process.env.JWT_SECRET?.trim();
  if (!effectiveJwtSecret) {
    throw new Error('createApp requires jwtSecret (or JWT_SECRET in the environment).');
  }

  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors(buildCorsOptions(corsOrigins)));
  app.use(express.json({ limit: '1mb' }));

  const requireAuth = createRequireAuth(effectiveJwtSecret);

  // Day 1, Day 2 & Day 3 REST API contract routes
  app.use('/api/health', createHealthRouter());
  app.use('/api/auth', createAuthRouter({ jwtSecret: effectiveJwtSecret, jwtExpiresIn, userRepo }));
  app.use('/api/matches', createMatchesRouter({ requireAuth, matchRepo, simulator }));
  app.use(
    '/api/matches',
    createPredictionsRouter({ requireAuth, matchRepo, predictionRepo, scoringService })
  );
  app.use(
    '/api/matches',
    createChatRouter({ requireAuth, chatRateLimiter, aiService, chatRepo, onChatMessage })
  );
  app.use('/api/matches', createAskRouter({ matchRepo, aiService }));

  app.use(notFoundHandler);
  app.use(createErrorHandler({ isProduction, logger }));

  return app;
}
