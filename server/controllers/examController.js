import mongoose from 'mongoose';
import Exam      from '../models/Exam.js';
import Attempt   from '../models/Attempt.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger }   from '../utils/logger.js';
import {
  createDemoExam,
  deleteDemoExam,
  getDemoExamById,
  getDemoExamCollection,
  getDemoExamStats,
  publishDemoExam,
  toStudentView,
  updateDemoExam,
  addDemoQuestion,
  updateDemoQuestion,
  deleteDemoQuestion,
} from '../utils/demoExamStore.js';

const isMongoReady = () => mongoose.connection.readyState === 1;

// GET /api/exams
export async function getExams(req, res, next) {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 20);

    if (!isMongoReady()) {
      let exams = getDemoExamCollection();

      if (req.user.role === 'student') {
        exams = exams.filter(exam => ['scheduled', 'live'].includes(exam.status));
      } else if (status) {
        exams = exams.filter(exam => exam.status === status);
      }

      const total = exams.length;
      const paged = exams.slice((pageNum - 1) * limitNum, pageNum * limitNum);

      return res.json({
        success: true,
        data: {
          data: paged,
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.max(1, Math.ceil(total / limitNum)),
        },
      });
    }

    const filter = {};

    if (req.user.role === 'student') {
      if (mongoose.isValidObjectId(req.user.id)) {
        filter.allowedStudents = req.user.id;
      }
      filter.status = { $in: ['scheduled', 'live'] };
    } else if (status) {
      filter.status = status;
    }

    const [exams, total] = await Promise.all([
      Exam.find(filter)
        .select('-questions.options.isCorrect')
        .sort({ scheduledAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .populate('createdBy', 'name email'),
      Exam.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: {
        data: exams,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) { next(err); }
}

// GET /api/exams/stats
export async function getExamStats(req, res, next) {
  try {
    if (!isMongoReady()) {
      return res.json({ success: true, data: getDemoExamStats() });
    }

    const [active, total, students] = await Promise.all([
      Exam.countDocuments({ status: 'live' }),
      Exam.countDocuments(),
      Attempt.countDocuments({ status: 'in_progress' }),
    ]);
    res.json({ success: true, data: { activeExams: active, totalExams: total, studentsOnline: students } });
  } catch (err) { next(err); }
}

// GET /api/exams/:id
export async function getExam(req, res, next) {
  try {
    if (!isMongoReady()) {
      const exam = getDemoExamById(req.params.id);
      if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');

      if (req.user.role === 'student') {
        const allowed = exam.allowedStudents || [];
        const hasOpenEnrollment = allowed.length === 0;
        const isEnrolled = allowed.some(a => String(a) === String(req.user.id));
        if (!hasOpenEnrollment && !isEnrolled) {
          throw new AppError('You are not enrolled in this exam', 403, 'FORBIDDEN');
        }
      }

      return res.json({ success: true, data: exam });
    }

    const exam = await Exam.findById(req.params.id).populate('createdBy', 'name email');
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');

    if (req.user.role === 'student') {
      const allowed = exam.allowedStudents || [];
      const hasOpenEnrollment = allowed.length === 0;
      const isEnrolled = allowed.some(a => String(a) === String(req.user.id));
      if (!hasOpenEnrollment && !isEnrolled) {
        throw new AppError('You are not enrolled in this exam', 403, 'FORBIDDEN');
      }
    }

    res.json({ success: true, data: exam });
  } catch (err) { next(err); }
}

// GET /api/exams/:id/student — strips correct answers
export async function getExamForStudent(req, res, next) {
  try {
    if (!isMongoReady()) {
      const exam = getDemoExamById(req.params.id);
      if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
      if (exam.status !== 'live' && exam.status !== 'scheduled') {
        throw new AppError('This exam is not currently available', 403, 'EXAM_NOT_AVAILABLE');
      }
      return res.json({ success: true, data: toStudentView(exam) });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    if (exam.status !== 'live' && exam.status !== 'scheduled') {
      throw new AppError('This exam is not currently available', 403, 'EXAM_NOT_AVAILABLE');
    }
    res.json({ success: true, data: exam.toStudentView() });
  } catch (err) { next(err); }
}

// POST /api/exams
export async function createExam(req, res, next) {
  try {
    if (!isMongoReady()) {
      const exam = createDemoExam({ ...req.body, createdBy: req.user.id });
      logger.info(`Exam created (demo): "${exam.title}" by ${req.user.email}`);
      return res.status(201).json({ success: true, data: exam });
    }

    const exam = await Exam.create({ ...req.body, createdBy: req.user.id });
    logger.info(`Exam created: "${exam.title}" by ${req.user.email}`);
    res.status(201).json({ success: true, data: exam });
  } catch (err) { next(err); }
}

// PUT /api/exams/:id
export async function updateExam(req, res, next) {
  try {
    if (!isMongoReady()) {
      const exam = updateDemoExam(req.params.id, req.body);
      if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
      if (exam.status === 'live' || exam.status === 'ended') {
        throw new AppError('Cannot edit a live or ended exam', 400, 'EXAM_LOCKED');
      }
      return res.json({ success: true, data: exam });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    if (exam.status === 'live' || exam.status === 'ended') {
      throw new AppError('Cannot edit a live or ended exam', 400, 'EXAM_LOCKED');
    }
    Object.assign(exam, req.body);
    await exam.save();
    res.json({ success: true, data: exam });
  } catch (err) { next(err); }
}

// PATCH /api/exams/:id/publish
export async function publishExam(req, res, next) {
  try {
    if (!isMongoReady()) {
      const exam = publishDemoExam(req.params.id);
      if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
      if (!exam.questions?.length) throw new AppError('Add at least one question before publishing', 400, 'NO_QUESTIONS');
      logger.info(`Exam published (demo): "${exam.title}"`);
      return res.json({ success: true, data: exam });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    if (exam.questions.length === 0) throw new AppError('Add at least one question before publishing', 400, 'NO_QUESTIONS');
    exam.status = 'scheduled';
    await exam.save();
    logger.info(`Exam published: "${exam.title}"`);
    res.json({ success: true, data: exam });
  } catch (err) { next(err); }
}

// DELETE /api/exams/:id
export async function deleteExam(req, res, next) {
  try {
    if (!isMongoReady()) {
      const deleted = deleteDemoExam(req.params.id);
      if (!deleted) throw new AppError('Exam not found', 404, 'NOT_FOUND');
      logger.info(`Exam deleted (demo): "${deleted.title}"`);
      return res.json({ success: true, message: 'Exam deleted' });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    if (exam.status === 'live') throw new AppError('Cannot delete a live exam', 400, 'EXAM_LIVE');
    await exam.deleteOne();
    logger.info(`Exam deleted: "${exam.title}"`);
    res.json({ success: true, message: 'Exam deleted' });
  } catch (err) { next(err); }
}

// POST /api/exams/:id/questions
export async function addQuestion(req, res, next) {
  try {
    if (!isMongoReady()) {
      const exam = addDemoQuestion(req.params.id, req.body);
      if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
      const added = exam.questions[exam.questions.length - 1];
      return res.status(201).json({ success: true, data: added });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    exam.questions.push(req.body);
    await exam.save();
    const added = exam.questions[exam.questions.length - 1];
    res.status(201).json({ success: true, data: added });
  } catch (err) { next(err); }
}

// PUT /api/exams/:id/questions/:qid
export async function updateQuestion(req, res, next) {
  try {
    if (!isMongoReady()) {
      const question = updateDemoQuestion(req.params.id, req.params.qid, req.body);
      if (!question) throw new AppError('Question not found', 404, 'NOT_FOUND');
      return res.json({ success: true, data: question });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    const q = exam.questions.id(req.params.qid);
    if (!q) throw new AppError('Question not found', 404, 'NOT_FOUND');
    Object.assign(q, req.body);
    await exam.save();
    res.json({ success: true, data: q });
  } catch (err) { next(err); }
}

// DELETE /api/exams/:id/questions/:qid
export async function deleteQuestion(req, res, next) {
  try {
    if (!isMongoReady()) {
      const exam = deleteDemoQuestion(req.params.id, req.params.qid);
      if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
      return res.json({ success: true, message: 'Question deleted' });
    }

    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    exam.questions.pull({ _id: req.params.qid });
    await exam.save();
    res.json({ success: true, message: 'Question deleted' });
  } catch (err) { next(err); }
}
