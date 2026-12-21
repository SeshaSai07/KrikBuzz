/**
 * Server-side role guard middleware.
 * Accepts either requireRole('admin'), requireRole('fan', 'admin'), or requireRole(['admin']).
 */
export function requireRole(...roles) {
  const allowedRoles = roles.flat().filter((role) => typeof role === 'string' && role.length > 0);
  if (allowedRoles.length === 0) {
    throw new Error('requireRole requires at least one allowed role.');
  }

  const allowedSet = new Set(allowedRoles);

  return function roleGuard(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedSet.has(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    return next();
  };
}
