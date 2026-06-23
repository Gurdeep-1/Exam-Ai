import { validationResult } from 'express-validator';
import { AppError }         from './errorHandler.js';

export function validate(req, _res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = {};
    errors.array().forEach(e => {
      if (!formatted[e.path]) formatted[e.path] = [];
      formatted[e.path].push(e.msg);
    });
    throw new AppError('Validation failed', 422, 'VALIDATION_ERROR', formatted);
  }
  next();
}
