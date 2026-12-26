import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { createLiveUpdatesRouter } from './routes/liveUpdates.js';

function normalizeOrigin(origin) {
  return String(origin || '').trim().replace(/\/+$/, '').toLowerCase();
}

function buildCorsOptions(corsOrigins) {
  const allowed = Array.isArray(corsOrigins)
    ? corsOrigins.map(normalizeOrigin).filter(Boolean)
    : String(corsOrigins || 'http://localhost:5173')
        .split(',')
        .map(normalizeOrigin)
        .filter(Boolean);

  const allowAll = allowed.includes('*');
  const allowedSet = new Set(allowed);

  return {
    origin(origin, callback) {
      // Allow non-browser requests (curl, UptimeRobot, automated API clients).
      if (!origin || allowAll || allowedSet.has(normalizeOrigin(origin))) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: !allowAll,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Retry-After'],
    optionsSuccessStatus: 204,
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
  askRepo,
  chatRateLimiter,
  aiService,
  onChatMessage,
  liveUpdatesStore,
  onLiveUpdate,
  summaryService = null,
  simulator = null,
  logger = console,
} = {}) {
  const effectiveJwtSecret = jwtSecret || process.env.JWT_SECRET?.trim();
  if (!effectiveJwtSecret) {
    throw new Error('createApp requires jwtSecret (or JWT_SECRET in the environment).');
  }

  const app = express();
  const corsOptions = buildCorsOptions(corsOrigins);

  app.disable('x-powered-by');
  app.use(
    helmet({
      frameguard: false,
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(express.json({ limit: '1mb' }));

  const requireAuth = createRequireAuth(effectiveJwtSecret);

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  const clientIndexHtml = path.join(clientDistDir, 'index.html');
  const hasClientBuild = fs.existsSync(clientIndexHtml);

  if (!hasClientBuild) {
    app.get('/', (_req, res) => {
      res.status(200).json({
        service: 'Krikbuzz Live API',
        status: 'ok',
        websocket: '/ws?matchId=demo&since=0',
        endpoints: [
          'GET /api/health',
          'POST /api/auth/signup',
          'POST /api/auth/login',
          'GET /api/matches',
          'GET /api/matches/:id/balls?since=<seq>',
          'POST /api/matches/:id/simulate',
          'POST /api/matches/:id/predictions',
          'GET /api/matches/:id/leaderboard',
          'POST /api/matches/:id/chat',
          'POST /api/matches/:id/ask',
          'GET /api/matches/:id/summary',
        ],
      });
    });
  }

  // Day 1, Day 2, Day 3 & Day 5 REST API contract routes
  app.use('/api/health', createHealthRouter());
  app.use('/api/auth', createAuthRouter({ jwtSecret: effectiveJwtSecret, jwtExpiresIn, userRepo }));
  app.use('/api/matches', createMatchesRouter({ requireAuth, matchRepo, simulator, summaryService }));
  app.use(
    '/api/matches',
    createPredictionsRouter({ requireAuth, matchRepo, predictionRepo, scoringService })
  );
  app.use(
    '/api/matches',
    createChatRouter({ requireAuth, chatRateLimiter, aiService, chatRepo, onChatMessage })
  );
  app.use(
    '/api/matches',
    createAskRouter({ matchRepo, askRepo, aiService, jwtSecret: effectiveJwtSecret, logger })
  );
  app.use(
    '/api/matches',
    createLiveUpdatesRouter({ matchRepo, aiService, liveUpdatesStore, onLiveUpdate })
  );

  if (hasClientBuild) {
    app.use(express.static(clientDistDir));
    app.get(/^\/(?!api(?:\/|$)|ws(?:\/|$)).*/, (_req, res) => {
      res.sendFile(clientIndexHtml);
    });
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler({ isProduction, logger }));

  return app;
}
