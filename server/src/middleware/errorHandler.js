import { ZodError } from 'zod';

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Route not found' });
}

/**
 * Creates the global Express error handler.
 * Never leaks stack traces or raw internals in production.
 */
export function createErrorHandler({ isProduction = false, logger = console } = {}) {
  return function errorHandler(err, _req, res, next) {
    if (res.headersSent) {
      return next(err);
    }

    if (err instanceof ZodError) {
      return res.status(400).json({
        error: 'Validation failed',
        details: err.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    // Malformed JSON body emitted by express.json()
    if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }

    // MongoDB unique index violation (e.g. duplicate email, matchId, seq, or prediction)
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Resource already exists' });
    }

    // Mongoose schema validation / ObjectId cast errors
    if (err?.name === 'ValidationError' || err?.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid request data' });
    }

    // Graceful offline database handling when MongoDB is unreachable.
    if (
      err?.name === 'MongooseError' ||
      err?.name === 'MongoNetworkError' ||
      String(err?.message || '').includes('buffering timed out')
    ) {
      logger.warn('[db] Database offline — returning fallback response');
      if (res.req?.method === 'GET') {
        const reqPath = res.req?.path || '';
        return res.json(reqPath.endsWith('s') || reqPath.endsWith('s/') ? [] : {});
      }
      return res.status(503).json({ error: 'Service temporarily unavailable (database offline)' });
    }

    const explicitStatus = err?.statusCode ?? err?.status;
    const statusCode =
      Number.isInteger(explicitStatus) && explicitStatus >= 400 && explicitStatus < 600
        ? explicitStatus
        : 500;

    if (statusCode >= 500) {
      logger.error('[error]', err?.stack || err?.message || err);
    }

    const body = {
      error:
        statusCode >= 500 && isProduction
          ? 'Internal server error'
          : err?.message || 'Internal server error',
    };

    if (!isProduction && statusCode >= 500 && err?.stack) {
      body.stack = err.stack;
    }

    return res.status(statusCode).json(body);
  };
}
