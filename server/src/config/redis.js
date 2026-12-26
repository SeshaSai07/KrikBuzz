import crypto from 'node:crypto';
import Redis from 'ioredis';

const CHANNEL_PREFIX = 'krikbuzz:ws:';

export function resolveInstanceId(rawId = process.env.INSTANCE_ID) {
  const cleaned = String(rawId || '').trim();
  return cleaned || crypto.randomUUID();
}

export function matchChannel(matchId) {
  return `${CHANNEL_PREFIX}${matchId || 'demo'}`;
}

function parseChannelMatchId(channel) {
  if (!String(channel || '').startsWith(CHANNEL_PREFIX)) {
    return null;
  }
  return String(channel).slice(CHANNEL_PREFIX.length);
}

function createNoopAdapter(instanceId) {
  return {
    enabled: false,
    instanceId,
    setMessageHandler: () => {},
    subscribeMatch: async () => false,
    unsubscribeMatch: async () => false,
    publishEvent: async () => false,
    close: async () => {},
  };
}

/**
 * Optional Redis Pub/Sub adapter (G1) using `ioredis`.
 * - When `REDIS_URL` is unset or unreachable, logs a clear warning and degrades cleanly
 *   to local in-memory room fan-out so single-instance deployments never crash.
 * - Attaches `originInstanceId` to every published envelope so receiving nodes skip
 *   duplicate local re-emission.
 */
export async function createRedisAdapter({
  redisUrl = '',
  instanceId = resolveInstanceId(),
  connectTimeoutMs = 2500,
  RedisClient = Redis,
  logger = console,
} = {}) {
  const normalizedUrl = String(redisUrl || '').trim();
  if (!normalizedUrl) {
    logger.warn(
      `[redis] REDIS_URL not set — running single-instance in-memory WS hub (instanceId=${instanceId}).`
    );
    return createNoopAdapter(instanceId);
  }

  let messageHandler = null;
  let closed = false;
  let active = false;
  const subscribedChannels = new Set();

  const clientOptions = {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: connectTimeoutMs,
    enableReadyCheck: false,
    retryStrategy: (attempt) => (attempt > 5 ? null : Math.min(attempt * 500, 3000)),
  };

  const pub = new RedisClient(normalizedUrl, clientOptions);
  const sub = new RedisClient(normalizedUrl, clientOptions);

  const attachSafeErrorLog = (client, label) => {
    client.on('error', (err) => {
      if (!closed) {
        logger.warn(`[redis:${label}] Connection issue: ${err?.message || err}`);
      }
    });
  };
  attachSafeErrorLog(pub, 'pub');
  attachSafeErrorLog(sub, 'sub');

  sub.on('message', (channel, rawMessage) => {
    if (!messageHandler || closed) return;
    const matchId = parseChannelMatchId(channel);
    if (!matchId) return;

    let envelope;
    try {
      envelope = JSON.parse(rawMessage);
    } catch {
      logger.warn(`[redis] Dropping malformed pub/sub payload on channel "${channel}"`);
      return;
    }

    if (!envelope || typeof envelope !== 'object' || !envelope.event) {
      return;
    }

    // Never re-emit events originally published by this process.
    if (envelope.originInstanceId === instanceId) {
      return;
    }

    messageHandler(matchId, envelope);
  });

  async function safeCloseClients() {
    const cleanup = async (client) => {
      try {
        if (client.status === 'ready' || client.status === 'connect') {
          await client.quit();
        } else {
          client.disconnect();
        }
      } catch {
        try {
          client.disconnect();
        } catch {
          // Ignore disconnect errors on shutdown
        }
      }
    };
    await Promise.allSettled([cleanup(sub), cleanup(pub)]);
  }

  let timeoutId;
  try {
    const connectPromise = Promise.all([pub.connect(), sub.connect()]);
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error(`Redis connection timed out after ${connectTimeoutMs}ms`)),
        connectTimeoutMs
      );
      if (typeof timeoutId.unref === 'function') timeoutId.unref();
    });
    await Promise.race([connectPromise, timeoutPromise]);
    active = true;
    logger.log(`[redis] Pub/Sub adapter connected (instanceId=${instanceId}).`);
  } catch (err) {
    logger.warn(
      `[redis] Unable to reach REDIS_URL (${err?.message || err}) — falling back to local in-memory WS hub.`
    );
    closed = true;
    await safeCloseClients();
    return createNoopAdapter(instanceId);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  async function subscribeMatch(matchId) {
    if (!active || closed) return false;
    const channel = matchChannel(matchId);
    if (subscribedChannels.has(channel)) return true;
    subscribedChannels.add(channel);
    try {
      await sub.subscribe(channel);
      return true;
    } catch (err) {
      subscribedChannels.delete(channel);
      logger.warn(`[redis] Subscribe failed for "${channel}": ${err?.message || err}`);
      return false;
    }
  }

  async function unsubscribeMatch(matchId) {
    if (!active || closed) return false;
    const channel = matchChannel(matchId);
    if (!subscribedChannels.has(channel)) return false;
    subscribedChannels.delete(channel);
    try {
      await sub.unsubscribe(channel);
      return true;
    } catch (err) {
      logger.warn(`[redis] Unsubscribe failed for "${channel}": ${err?.message || err}`);
      return false;
    }
  }

  async function publishEvent(matchId, eventPayload) {
    if (!active || closed || !eventPayload || typeof eventPayload !== 'object') {
      return false;
    }
    const channel = matchChannel(matchId);
    const envelope = {
      originInstanceId: instanceId,
      matchId,
      event: eventPayload,
      publishedAt: Date.now(),
    };
    try {
      await pub.publish(channel, JSON.stringify(envelope));
      return true;
    } catch (err) {
      logger.warn(`[redis] Publish failed for "${channel}": ${err?.message || err}`);
      return false;
    }
  }

  async function close() {
    if (closed) return;
    closed = true;
    active = false;
    if (subscribedChannels.size > 0) {
      try {
        await sub.unsubscribe(...subscribedChannels);
      } catch {
        // Ignore unsubscribe failures during shutdown
      }
      subscribedChannels.clear();
    }
    await safeCloseClients();
    logger.log(`[redis] Pub/Sub adapter closed cleanly (instanceId=${instanceId}).`);
  }

  return {
    get enabled() {
      return active && !closed;
    },
    instanceId,
    setMessageHandler: (handler) => {
      messageHandler = typeof handler === 'function' ? handler : null;
    },
    subscribeMatch,
    unsubscribeMatch,
    publishEvent,
    close,
  };
}
