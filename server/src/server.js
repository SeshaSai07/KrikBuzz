import http from 'node:http';
import { loadEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';

async function bootstrap() {
  const env = loadEnv({ requireDb: true });
  await connectDB(env.mongoUri);

  const app = createApp({
    jwtSecret: env.jwtSecret,
    jwtExpiresIn: env.jwtExpiresIn,
    corsOrigins: env.corsOrigins,
    isProduction: env.isProduction,
  });

  // Using an explicit HTTP server so Day 2 can attach the native `ws` hub at /ws
  // and start the demo match simulator loop on the same port.
  const server = http.createServer(app);

  server.listen(env.port, () => {
    console.log(`[server] Krikbuzz Live API listening on http://localhost:${env.port}`);
    console.log(`[server] CORS allowed origins: ${env.corsOrigins.join(', ')}`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] Received ${signal}. Shutting down gracefully...`);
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
