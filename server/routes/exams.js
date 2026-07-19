import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate }                from '../middleware/validate.js';
import {
  getExams, getExam, createExam, updateExam,
  deleteExam, publishExam, getExamForStudent,
  addQuestion, updateQuestion, deleteQuestion,
  getExamStats,
} from '../controllers/examController.js';

const router = Router();
router.use(authenticate);

// GET  /api/exams             — admin: all exams; student: assigned exams
router.get('/', getExams);

// GET  /api/exams/stats       — admin dashboard stats
router.get('/stats', authorize('admin','superadmin'), getExamStats);

// GET  /api/exams/:id/student — exam without answers (for students)
router.get('/:id/student',
  param('id').notEmpty().withMessage('Exam ID required'),
  validate,
  getExamForStudent
);

// GET  /api/exams/:id         — full exam (admin with answers)
router.get('/:id',
  param('id').notEmpty().withMessage('Exam ID required'),
  validate,
  getExam
);

// POST /api/exams             — admin only
router.post('/',
  authorize('admin','superadmin'),
  [
    body('title').trim().isLength({ min: 3 }).withMessage('Title too short'),
    body('subject').trim().notEmpty().withMessage('Subject required'),
    body('grade').trim().notEmpty().withMessage('Grade required'),
    body('duration').isInt({ min: 5, max: 480 }).withMessage('Duration must be 5–480 minutes'),
    body('scheduledAt').isISO8601().withMessage('Valid date required'),
    body('passingMarks').isInt({ min: 0 }).withMessage('Passing marks must be >= 0'),
  ],
  validate,
  createExam
);

// PUT /api/exams/:id
router.put('/:id',
  authorize('admin','superadmin'),
  param('id').notEmpty().withMessage('Exam ID required'), validate,
  updateExam
);

// PATCH /api/exams/:id/publish
router.patch('/:id/publish',
  authorize('admin','superadmin'),
  param('id').notEmpty().withMessage('Exam ID required'), validate,
  publishExam
);

// DELETE /api/exams/:id
router.delete('/:id',
  authorize('admin','superadmin'),
  param('id').notEmpty().withMessage('Exam ID required'), validate,
  deleteExam
);

// Questions
router.post('/:id/questions',   authorize('admin','superadmin'), addQuestion);
router.put('/:id/questions/:qid', authorize('admin','superadmin'), updateQuestion);
router.delete('/:id/questions/:qid', authorize('admin','superadmin'), deleteQuestion);

export default router;
