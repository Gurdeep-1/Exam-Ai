import { Router } from 'express';
import { param, body } from 'express-validator';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  getActiveSessions, getFlags, resolveFlag,
  warnStudent, terminateStudent,
} from '../controllers/proctorController.js';

const router = Router();
router.use(authenticate, authorize('admin', 'superadmin'));

// GET  /api/proctor/exam/:examId/sessions  — all active student sessions
router.get('/exam/:examId/sessions',
  param('examId').isMongoId(), validate,
  getActiveSessions
);

// GET  /api/proctor/exam/:examId/flags     — all flags for an exam
router.get('/exam/:examId/flags',
  param('examId').isMongoId(), validate,
  getFlags
);

// PATCH /api/proctor/flags/:flagId/resolve
router.patch('/flags/:flagId/resolve',
  param('flagId').isMongoId(), validate,
  resolveFlag
);

// POST /api/proctor/warn
router.post('/warn',
  [
    body('studentId').isMongoId().withMessage('Valid student ID required'),
    body('examId').isMongoId().withMessage('Valid exam ID required'),
    body('message').optional().trim().isLength({ max: 500 }),
  ],
  validate,
  warnStudent
);

// POST /api/proctor/terminate
router.post('/terminate',
  [
    body('studentId').isMongoId(),
    body('examId').isMongoId(),
    body('reason').optional().trim().isLength({ max: 500 }),
  ],
  validate,
  terminateStudent
);

export default router;
