import mongoose from 'mongoose';

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_RETRY_DELAY_MS = 2000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Connects to MongoDB via Mongoose with basic retry logic and explicit logging
 * so connection failures never fail silently.
 */
export async function connectDB(mongoUri, options = {}) {
  const {
    maxRetries = DEFAULT_MAX_RETRIES,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    allowOffline = false,
    logger = console,
  } = options;

  mongoose.set('strictQuery', true);
  mongoose.set('bufferCommands', false);

  if (!mongoUri || !mongoUri.trim()) {
    if (allowOffline) {
      logger.warn('[db] MONGO_URI not configured — using in-memory store');
      return null;
    }
    throw new Error('connectDB requires a non-empty mongoUri.');
  }

  let lastError;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 10000,
      });
      logger.log(`[db] Connected to MongoDB (db: ${mongoose.connection.name})`);
      return mongoose.connection;
    } catch (error) {
      lastError = error;
      logger.error(
        `[db] Connection attempt ${attempt}/${maxRetries} failed: ${error.message}`
      );
      if (attempt < maxRetries) {
        await sleep(retryDelayMs);
      }
    }
  }

  if (allowOffline) {
    logger.warn('[db] MongoDB not connected — falling back to in-memory store');
    return null;
  }

  throw lastError;
}

export async function disconnectDB(logger = console) {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.log('[db] Disconnected from MongoDB');
  }
}
