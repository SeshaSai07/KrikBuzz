import http from 'node:http';
import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { Ball } from './models/Ball.js';
import { createWsHub } from './services/wsHub.js';
import { createSimulator } from './services/simulator.js';
import { createScoringService } from './services/scoring.js';
import { createAiService } from './services/aiService.js';
import { createChatRateLimiter } from './middleware/chatRateLimit.js';

async function bootstrap() {
  const env = loadEnv({ requireDb: true });
  await connectDB(env.mongoUri);

  // Create HTTP server first so wsHub can attach upgrade handling on /ws.
  let appRef;
  const server = http.createServer((req, res) => appRef(req, res));

  const wsHub = createWsHub(server, {
    heartbeatMs: 30000,
    logger: console,
  });

  const scoringService = createScoringService();
  const aiService = createAiService({
    apiKey: env.geminiApiKey,
    model: env.geminiModel,
    logger: console,
  });
  const chatRateLimiter = createChatRateLimiter({
    maxMessages: 5,
    windowMs: 10000,
  });

  // Wire simulator fan-out through wsHub.publishBall (G1 Redis Pub/Sub readiness hook).
  // Over scoring & AI commentary run asynchronously AFTER ball fan-out so latency stays < 1s.
  const simulator = createSimulator({
    defaultIntervalMs: env.simulatorIntervalMs,
    onBall: (matchId, payload) => wsHub.publishBall(matchId, payload),
    onOverComplete: async (matchId, innings, over) => {
      const result = await scoringService.scoreCompletedOver(matchId, innings, over);
      if (result.updatedCount > 0) {
        const leaderboard = await scoringService.getLeaderboard(matchId);
        wsHub.broadcastLeaderboard(matchId, leaderboard);
      }
    },
    onCommentaryRequest: async (matchId, savedBall) => {
      const commentary = await aiService.generateBallCommentary(savedBall);
      if (commentary && commentary !== savedBall.commentary) {
        await Ball.updateOne({ matchId, seq: savedBall.seq }, { $set: { commentary } }).exec();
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
    scoringService,
    chatRateLimiter,
    aiService,
    onChatMessage: (matchId, message) => wsHub.broadcastChat(matchId, message),
    simulator,
  });

  server.listen(env.port, () => {
    console.log(`[server] Krikbuzz Live API listening on http://localhost:${env.port}`);
    console.log(`[server] WebSocket replay hub listening at ws://localhost:${env.port}/ws`);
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
