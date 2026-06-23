import { Router } from 'express';
import { param, body, query } from 'express-validator';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  getUsers, getUser, updateUser, deleteUser, getUserStats,
} from '../controllers/userController.js';

const router = Router();
router.use(authenticate);

// GET /api/users          — admin: list all users
router.get('/',
  authorize('admin', 'superadmin'),
  [
    query('role').optional().isIn(['student','admin','superadmin']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('search').optional().trim().isLength({ max: 100 }),
  ],
  validate,
  getUsers
);

// GET /api/users/stats
router.get('/stats', authorize('admin', 'superadmin'), getUserStats);

// GET /api/users/:id
router.get('/:id', param('id').isMongoId(), validate, getUser);

// PUT /api/users/:id
router.put('/:id',
  authorize('admin', 'superadmin'),
  param('id').isMongoId(),
  [
    body('name').optional().trim().isLength({ min: 2 }),
    body('isActive').optional().isBoolean(),
    body('institution').optional().trim(),
  ],
  validate,
  updateUser
);

// DELETE /api/users/:id
router.delete('/:id',
  authorize('superadmin'),
  param('id').isMongoId(),
  validate,
  deleteUser
);

export default router;
