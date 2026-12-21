import jwt from 'jsonwebtoken';

const ALLOWED_ROLES = new Set(['fan', 'admin']);

function extractBearerToken(authHeader) {
  if (typeof authHeader !== 'string') {
    return null;
  }
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

/**
 * Builds the Bearer JWT authentication middleware bound to a validated secret.
 * Attaches req.user = { id, email, name, role } or responds with 401.
 */
export function createRequireAuth(jwtSecret) {
  if (!jwtSecret || typeof jwtSecret !== 'string') {
    throw new Error('createRequireAuth requires a non-empty jwtSecret.');
  }

  return function requireAuth(req, res, next) {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    try {
      // Pin HS256 to prevent algorithm-confusion attacks (e.g. alg: "none").
      const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      const id = payload.sub || payload.id;

      if (!id || !payload.email || !payload.name || !ALLOWED_ROLES.has(payload.role)) {
        return res.status(401).json({ error: 'Invalid authentication token' });
      }

      req.user = {
        id: String(id),
        email: String(payload.email),
        name: String(payload.name),
        role: String(payload.role),
      };
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
  };
}

/**
 * Convenience middleware reading JWT_SECRET from process.env at request time.
 */
export function requireAuth(req, res, next) {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    return res.status(500).json({ error: 'Authentication service is not configured' });
  }
  return createRequireAuth(secret)(req, res, next);
}
