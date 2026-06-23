import { logger } from '../utils/logger.js';

export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', errors = null) {
    super(message);
    this.statusCode  = statusCode;
    this.code        = code;
    this.errors      = errors;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const isDev      = process.env.NODE_ENV === 'development';

  // Log all errors
  if (statusCode >= 500) {
    logger.error(`[${req.id}] ${err.message}`, { stack: err.stack, url: req.url, method: req.method });
  } else {
    logger.warn(`[${req.id}] ${statusCode} ${err.message}`);
  }

  res.status(statusCode).json({
    success: false,
    message: err.isOperational ? err.message : 'An unexpected error occurred',
    code:    err.code || 'INTERNAL_ERROR',
    ...(err.errors   && { errors: err.errors }),
    ...(isDev        && { stack: err.stack }),
  });
}

export function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.url}`, 404, 'NOT_FOUND'));
}
