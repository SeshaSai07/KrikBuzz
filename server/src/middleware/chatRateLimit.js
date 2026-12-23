/**
 * Sliding-window rate limiter for realtime fan chat.
 * Defaults to 5 messages per 10,000 ms per user (and match), returning HTTP 429 + Retry-After.
 * In-memory Map keeps single-node free hosting simple; interface is ready for Redis on Day 5.
 */
export function createChatRateLimiter({
  maxMessages = 5,
  windowMs = 10000,
  now = () => Date.now(),
} = {}) {
  /** @type {Map<string, number[]>} */
  const buckets = new Map();

  function pruneStaleKeys(cutoff) {
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else if (fresh.length !== timestamps.length) {
        buckets.set(key, fresh);
      }
    }
  }

  function middleware(req, res, next) {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const currentTime = now();
    const cutoff = currentTime - windowMs;
    const key = `${userId}:${req.params?.id || 'global'}`;

    // Opportunistic sweep bounds memory growth across many transient users.
    if (buckets.size > 500) {
      pruneStaleKeys(cutoff);
    }

    const recent = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= maxMessages) {
      const oldestInWindow = recent[0];
      const retryAfterMs = Math.max(1, oldestInWindow + windowMs - currentTime);
      const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));

      buckets.set(key, recent);
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: `Rate limit exceeded: max ${maxMessages} messages per ${Math.round(windowMs / 1000)} seconds`,
      });
    }

    recent.push(currentTime);
    buckets.set(key, recent);
    return next();
  }

  middleware.reset = () => buckets.clear();
  return middleware;
}
