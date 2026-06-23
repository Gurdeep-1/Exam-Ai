// ═══════════════════════════════════════════════════════════
//  Auth Middleware — JWT + Role-Based Access Control
// ═══════════════════════════════════════════════════════════
import jwt from 'jsonwebtoken';
import { AppError } from './errorHandler.js';

/**
 * Verify JWT and attach decoded user to req.user
 */
export function authenticate(req, res, next) {
  try {
    const authHeader = req.headers['authorization'];
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('No token provided', 401, 'NO_TOKEN');
    }

    const token = authHeader.slice(7);
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new AppError('JWT secret not configured', 500, 'CONFIG_ERROR');

    const decoded = jwt.verify(token, secret);
    req.user = decoded;
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    if (err.name === 'TokenExpiredError')  return next(new AppError('Token expired', 401, 'TOKEN_EXPIRED'));
    if (err.name === 'JsonWebTokenError')  return next(new AppError('Invalid token', 401, 'INVALID_TOKEN'));
    next(new AppError('Authentication failed', 401, 'AUTH_FAILED'));
  }
}

/**
 * Require specific roles — use after authenticate()
 * Usage: authorize('admin') or authorize(['admin','superadmin'])
 */
export function authorize(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user) return next(new AppError('Not authenticated', 401, 'NOT_AUTHENTICATED'));
    if (!allowed.includes(req.user.role)) {
      return next(new AppError(
        `Access denied. Required role: ${allowed.join(' or ')}`,
        403, 'FORBIDDEN'
      ));
    }
    next();
  };
}

/**
 * Optionally authenticate — attaches user if token present, does NOT block if absent
 */
export function optionalAuth(req, _res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) return next();
  try {
    const token   = authHeader.slice(7);
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch { /* ignore */ }
  next();
}

/**
 * Ensure a student can only access their OWN resources
 */
export function ownResourceOnly(req, res, next) {
  const paramId = req.params.studentId || req.params.userId;
  if (req.user.role === 'admin' || req.user.role === 'superadmin') return next();
  if (paramId && paramId !== req.user.id) {
    return next(new AppError('Access denied to this resource', 403, 'FORBIDDEN'));
  }
  next();
}
