import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load repo-root .env first, then allow server/.env to fill in anything unset.
const rootEnvPath = path.resolve(__dirname, '../../../.env');
const serverEnvPath = path.resolve(__dirname, '../../.env');
dotenv.config({ path: rootEnvPath });
dotenv.config({ path: serverEnvPath });

function parseOrigins(rawOrigins) {
  if (!rawOrigins || !rawOrigins.trim()) {
    return ['http://localhost:5173'];
  }
  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Loads and validates environment configuration.
 * Fails fast with clear messages when required variables are missing.
 */
export function loadEnv({ requireDb = true } = {}) {
  const missing = [];
  if (requireDb && !process.env.MONGO_URI?.trim()) {
    missing.push('MONGO_URI');
  }
  if (!process.env.JWT_SECRET?.trim()) {
    missing.push('JWT_SECRET');
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy .env.example to .env and configure these values before starting the server.'
    );
  }

  const parsedPort = Number.parseInt(process.env.PORT ?? '5000', 10);
  if (!Number.isInteger(parsedPort) || parsedPort <= 0 || parsedPort > 65535) {
    throw new Error(`Invalid PORT value "${process.env.PORT}". Expected an integer between 1 and 65535.`);
  }

  const parsedInterval = Number.parseInt(process.env.SIMULATOR_INTERVAL_MS ?? '2500', 10);
  if (!Number.isInteger(parsedInterval) || parsedInterval < 200 || parsedInterval > 60000) {
    throw new Error(
      `Invalid SIMULATOR_INTERVAL_MS value "${process.env.SIMULATOR_INTERVAL_MS}". Expected an integer between 200 and 60000.`
    );
  }

  const rawAutostart = process.env.DEMO_MATCH_AUTOSTART?.trim().toLowerCase();
  const demoMatchAutostart = rawAutostart !== 'false' && rawAutostart !== '0';

  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  // Prefer CORS_ORIGIN (spec requirement) and fall back to CLIENT_ORIGIN alias.
  const rawCors = process.env.CORS_ORIGIN ?? process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

  return Object.freeze({
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: parsedPort,
    mongoUri: process.env.MONGO_URI?.trim() || '',
    jwtSecret: process.env.JWT_SECRET.trim(),
    jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || '7d',
    corsOrigins: parseOrigins(rawCors),
    simulatorIntervalMs: parsedInterval,
    demoMatchAutostart,
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    redisUrl: process.env.REDIS_URL?.trim() || '',
  });
}
