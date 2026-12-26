import http from 'node:http';
import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createRedisAdapter, resolveInstanceId } from './config/redis.js';
import { createApp } from './app.js';
import { Ball } from './models/Ball.js';
import { createWsHub } from './services/wsHub.js';
import { createSimulator } from './services/simulator.js';
import { createScoringService } from './services/scoring.js';
import { createAiService } from './services/aiService.js';
import { createSummaryService } from './services/summaryService.js';
import { createChatRateLimiter } from './middleware/chatRateLimit.js';
import { createInMemoryStore } from './services/inMemoryStore.js';
import { createLiveUpdatesStore } from './routes/liveUpdates.js';
import { buildMatchStats } from './services/matchStats.js';

async function bootstrap() {
  const env = loadEnv({ requireDb: false, allowMissingSecrets: true });
  const dbConnection = await connectDB(env.mongoUri, {
    allowOffline: true,
    maxRetries: env.isProduction ? 3 : 1,
  });
  if (env.isProduction && !dbConnection) {
    console.error(
      '[server] CRITICAL: MongoDB is NOT connected in production — using temporary in-memory store! ' +
        'Signups, predictions, chat, and Ask history will NOT be saved to Atlas. ' +
        'Verify MONGO_URI is set in Render Environment and Atlas Network Access allows 0.0.0.0/0.'
    );
  }
  const memoryStore = dbConnection
    ? null
    : await createInMemoryStore({ isProduction: env.isProduction });

  const instanceId = resolveInstanceId(env.instanceId);
  const redisAdapter = await createRedisAdapter({
    redisUrl: env.redisUrl,
    instanceId,
    logger: console,
  });

  // Create HTTP server first so wsHub can attach upgrade handling on /ws.
  let appRef;
  const server = http.createServer((req, res) => appRef(req, res));

  const wsHub = createWsHub(server, {
    heartbeatMs: 30000,
    redisAdapter,
    instanceId,
    ...(memoryStore ? { findBallsSince: memoryStore.findBallsSince } : {}),
    logger: console,
  });

  const scoringService = memoryStore
    ? createScoringService(memoryStore.scoringDeps)
    : createScoringService();
  const aiService = createAiService({
    apiKey: env.geminiApiKey,
    model: env.geminiModel,
    logger: console,
  });
  const summaryService = createSummaryService({
    ...(memoryStore
      ? {
          summaryRepo: memoryStore.summaryRepo,
          matchRepo: memoryStore.matchRepo,
        }
      : {}),
    aiService,
    onSummaryCreated: (matchId, summaryDoc) => {
      wsHub.broadcastSummary(matchId, summaryDoc);
    },
    logger: console,
  });
  const chatRateLimiter = createChatRateLimiter({
    maxMessages: 5,
    windowMs: 10000,
  });
  const liveUpdatesStore = createLiveUpdatesStore();
  const AUTO_UPDATE_COOLDOWN_MS = 12000;

  async function maybeGenerateAutoLiveUpdate(matchId, trigger) {
    if (!aiService.isConfigured) return;
    if (liveUpdatesStore.isInFlight(matchId)) return;
    if (Date.now() - liveUpdatesStore.getLastGeneratedAt(matchId) < AUTO_UPDATE_COOLDOWN_MS) {
      return;
    }

    liveUpdatesStore.setInFlight(matchId, true);
    try {
      const [match, balls] = await Promise.all([
        memoryStore ? memoryStore.matchRepo.findMatchById(matchId) : null,
        memoryStore
          ? memoryStore.findBallsSince(matchId, 0)
          : Ball.find({ matchId, seq: { $gt: 0 } }).sort({ seq: 1 }).lean(),
      ]);
      const stats = buildMatchStats(balls, match);
      const update = await aiService.generateLiveMatchUpdate(stats, { trigger });
      liveUpdatesStore.add(matchId, update);
      wsHub.broadcastLiveUpdate(matchId, update);
    } catch (err) {
      console.error(`[liveUpdates] Auto update failed for "${matchId}": ${err.message}`);
    } finally {
      liveUpdatesStore.setInFlight(matchId, false);
    }
  }

  // Wire simulator fan-out through wsHub.publishBall (G1 Redis Pub/Sub readiness hook).
  // Over scoring, AI commentary, and Gemini live updates run asynchronously AFTER ball fan-out.
  const simulator = createSimulator({
    ...(memoryStore ? { store: memoryStore.simulatorStore } : {}),
    defaultIntervalMs: env.simulatorIntervalMs,
    onBall: (matchId, payload) => {
      wsHub.publishBall(matchId, payload);
      const ball = payload?.ball;
      if (ball?.isWicket) {
        void maybeGenerateAutoLiveUpdate(matchId, 'wicket');
      } else if (ball?.runs === 6) {
        void maybeGenerateAutoLiveUpdate(matchId, 'six');
      }
    },
    onOverComplete: async (matchId, innings, over) => {
      const result = await scoringService.scoreCompletedOver(matchId, innings, over);
      if (result.updatedCount > 0) {
        const leaderboard = await scoringService.getLeaderboard(matchId);
        wsHub.broadcastLeaderboard(matchId, leaderboard);
      }
      void maybeGenerateAutoLiveUpdate(matchId, 'over_complete');
    },
    onInningsComplete: async (matchId, innings, context) => {
      await summaryService.ensureInningsSummary(matchId, innings, context);
    },
    onCommentaryRequest: async (matchId, savedBall) => {
      const commentary = await aiService.generateBallCommentary(savedBall);
      if (commentary && commentary !== savedBall.commentary) {
        if (memoryStore) {
          await memoryStore.updateBallCommentary(matchId, savedBall.seq, commentary);
        } else {
          await Ball.updateOne({ matchId, seq: savedBall.seq }, { $set: { commentary } }).exec();
        }
        wsHub.broadcastCommentary(matchId, savedBall.seq, commentary);
      }
    },
    logger: console,
  });

  appRef = createApp({
    jwtSecret: env.jwtSecret,
    jwtExpiresIn: env.jwtExpiresIn,
    corsOrigins: env.corsOrigins,
    isProduction: env.isProduction,
    ...(memoryStore
      ? {
          userRepo: memoryStore.userRepo,
          matchRepo: memoryStore.matchRepo,
          predictionRepo: memoryStore.predictionRepo,
          chatRepo: memoryStore.chatRepo,
          askRepo: memoryStore.askRepo,
        }
      : {}),
    scoringService,
    chatRateLimiter,
    aiService,
    onChatMessage: (matchId, message) => wsHub.broadcastChat(matchId, message),
    liveUpdatesStore,
    onLiveUpdate: (matchId, update) => wsHub.broadcastLiveUpdate(matchId, update),
    summaryService,
    simulator,
  });

  server.listen(env.port, '0.0.0.0', () => {
    console.log(
      `[server] Krikbuzz Live API listening on http://0.0.0.0:${env.port} (db: ${
        dbConnection ? `mongodb/${dbConnection.name}` : 'in-memory'
      }, redis: ${wsHub.redisEnabled ? 'connected' : 'in-memory'}, instanceId: ${instanceId})`
    );
    console.log(`[server] WebSocket replay hub listening at ws://0.0.0.0:${env.port}/ws`);
    console.log(`[server] CORS allowed origins: ${env.corsOrigins.join(', ')}`);

    if (env.demoMatchAutostart) {
      simulator.start('demo', env.simulatorIntervalMs);
    }
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] Received ${signal}. Shutting down gracefully...`);
    simulator.stopAll();
    try {
      await wsHub.close();
    } catch (err) {
      console.error('[server] Error closing WebSocket hub:', err.message);
    }

    server.close(async () => {
      try {
        await disconnectDB();
      } catch (err) {
        console.error('[server] Error disconnecting DB:', err.message);
      }
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  console.error('[server] Fatal startup error:', error.message);
  process.exit(1);
});
