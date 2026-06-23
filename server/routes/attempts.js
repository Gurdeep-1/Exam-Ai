import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, authorize, ownResourceOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  startAttempt, saveAnswer, submitAttempt,
  getAttempt, getMyAttempts, getExamAttempts,
} from '../controllers/attemptController.js';

const router = Router();
router.use(authenticate);

// POST /api/attempts              — student starts exam
router.post('/',
  authorize('student'),
  [body('examId').isMongoId().withMessage('Valid exam ID required')],
  validate,
  startAttempt
);

// GET /api/attempts/me            — student's own attempts
router.get('/me', authorize('student'), getMyAttempts);

// GET /api/attempts/exam/:examId  — admin: all attempts for an exam
router.get('/exam/:examId',
  authorize('admin','superadmin'),
  param('examId').isMongoId(), validate,
  getExamAttempts
);

// GET /api/attempts/:id           — get specific attempt
router.get('/:id',
  param('id').isMongoId(), validate,
  getAttempt
);

// PATCH /api/attempts/:id/answer  — save a single answer
router.patch('/:id/answer',
  authorize('student'),
  [
    param('id').isMongoId(),
    body('questionId').isMongoId().withMessage('Valid question ID required'),
    body('selectedOptionId').optional({ nullable: true }).isMongoId(),
    body('markedForReview').optional().isBoolean(),
    body('timeSpent').optional().isInt({ min: 0 }),
  ],
  validate,
  saveAnswer
);

// POST /api/attempts/:id/submit   — final submission
router.post('/:id/submit',
  authorize('student'),
  param('id').isMongoId(), validate,
  submitAttempt
);

export default router;
