import crypto from 'node:crypto';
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

const DEFAULT_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://krik-buzz-sigma.vercel.app',
];

function parseOrigins(...rawOriginLists) {
  const merged = rawOriginLists
    .filter((value) => typeof value === 'string' && value.trim())
    .flatMap((value) => value.split(','))
    .map((origin) => origin.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);

  if (merged.length === 0) {
    return [...DEFAULT_CORS_ORIGINS];
  }
  return [...new Set(merged)];
}

/**
 * Loads and validates environment configuration.
 * Fails fast with clear messages when required variables are missing.
 */
export function loadEnv({ requireDb = true, allowMissingSecrets = false } = {}) {
  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  const isProduction = nodeEnv === 'production';

  const mongoUri = (process.env.MONGO_URI || process.env.MONGODB_URI || '').trim();
  const missing = [];
  if (requireDb && !mongoUri) {
    missing.push('MONGO_URI');
  }
  if (!process.env.JWT_SECRET?.trim() && (!allowMissingSecrets || isProduction)) {
    missing.push('JWT_SECRET');
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy .env.example to .env and configure these values before starting the server.'
    );
  }

  let jwtSecret = process.env.JWT_SECRET?.trim() || '';
  if (!jwtSecret) {
    jwtSecret = crypto.randomBytes(32).toString('hex');
    console.warn(
      '[env] JWT_SECRET not set — generated an ephemeral runtime secret for non-production mode.'
    );
  }

  const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);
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

  return Object.freeze({
    nodeEnv,
    isProduction,
    port: parsedPort,
    mongoUri,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || '7d',
    corsOrigins: parseOrigins(process.env.CORS_ORIGIN, process.env.CLIENT_ORIGIN),
    simulatorIntervalMs: parsedInterval,
    demoMatchAutostart,
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-helium',
    redisUrl: process.env.REDIS_URL?.trim() || '',
    instanceId: process.env.INSTANCE_ID?.trim() || '',
  });
}
