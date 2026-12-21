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
    logger = console,
  } = options;

  if (!mongoUri || !mongoUri.trim()) {
    throw new Error('connectDB requires a non-empty mongoUri.');
  }

  mongoose.set('strictQuery', true);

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

  throw lastError;
}

export async function disconnectDB(logger = console) {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.log('[db] Disconnected from MongoDB');
  }
}
