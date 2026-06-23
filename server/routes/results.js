import { Router } from 'express';
import { param }  from 'express-validator';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  getExamResults, getStudentResult, getClassStats,
} from '../controllers/resultController.js';

const router = Router();
router.use(authenticate);

// GET /api/results/exam/:examId       — admin: all results for exam
router.get('/exam/:examId',
  authorize('admin', 'superadmin'),
  param('examId').isMongoId(), validate,
  getExamResults
);

// GET /api/results/exam/:examId/stats — admin: aggregate stats
router.get('/exam/:examId/stats',
  authorize('admin', 'superadmin'),
  param('examId').isMongoId(), validate,
  getClassStats
);

// GET /api/results/attempt/:attemptId — student or admin: single result
router.get('/attempt/:attemptId',
  param('attemptId').isMongoId(), validate,
  getStudentResult
);

export default router;
