import { Router } from 'express';
import { body }   from 'express-validator';
import { authenticate } from '../middleware/auth.js';
import { validate }     from '../middleware/validate.js';
import {
  login, logout, refresh,
  register, getMe, changePassword,
} from '../controllers/authController.js';

const router = Router();

// POST /api/auth/login
// Accept either an email or a roll number in the `email` field for demo users.
router.post('/login',
  [
    body('email').notEmpty().trim().withMessage('Email or roll number required'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 chars'),
    body('role').isIn(['admin','student','superadmin']).withMessage('Invalid role'),
  ],
  validate,
  login
);

// POST /api/auth/register  (admin-only in production)
router.post('/register',
  [
    body('name').trim().isLength({ min: 2 }).withMessage('Name must be at least 2 chars'),
    body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
    body('password').isStrongPassword({ minLength: 8, minNumbers: 1 }).withMessage('Weak password'),
    body('role').isIn(['admin','student']).withMessage('Invalid role'),
    body('rollNumber').optional().trim(),
  ],
  validate,
  register
);

// POST /api/auth/refresh
router.post('/refresh', refresh);

// POST /api/auth/logout
router.post('/logout', authenticate, logout);

// GET /api/auth/me
router.get('/me', authenticate, getMe);

// PATCH /api/auth/change-password
router.patch('/change-password',
  authenticate,
  [
    body('currentPassword').notEmpty().withMessage('Current password required'),
    body('newPassword').isStrongPassword({ minLength: 8, minNumbers: 1 }).withMessage('Weak password'),
  ],
  validate,
  changePassword
);

export default router;
