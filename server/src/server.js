import http from 'node:http';
import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { createWsHub } from './services/wsHub.js';
import { createSimulator } from './services/simulator.js';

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

  // Wire simulator fan-out through wsHub.publishBall (G1 Redis Pub/Sub readiness hook).
  const simulator = createSimulator({
    defaultIntervalMs: env.simulatorIntervalMs,
    onBall: (matchId, payload) => wsHub.publishBall(matchId, payload),
    logger: console,
  });

  appRef = createApp({
    jwtSecret: env.jwtSecret,
    jwtExpiresIn: env.jwtExpiresIn,
    corsOrigins: env.corsOrigins,
    isProduction: env.isProduction,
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
