import mongoose from 'mongoose';
import Exam      from '../models/Exam.js';
import Attempt   from '../models/Attempt.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger }   from '../utils/logger.js';

// GET /api/exams
export async function getExams(req, res, next) {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (req.user.role === 'student') {
      // In production `allowedStudents` contains ObjectId refs.
      // For the demo user store IDs are simple strings (e.g. 'student-1'),
      // which would cause Mongoose to throw when casting to ObjectId.
      // If the student id is a valid ObjectId, filter by it; otherwise
      // fall back to returning all scheduled/live exams for demo users.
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
        .skip((page - 1) * limit)
        .limit(parseInt(limit))
        .populate('createdBy', 'name email'),
      Exam.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: {
        data: exams,
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) { next(err); }
}

// GET /api/exams/stats
export async function getExamStats(req, res, next) {
  try {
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
    const exam = await Exam.findById(req.params.id).populate('createdBy', 'name email');
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');

    // Students only get their assigned exams
    if (req.user.role === 'student') {
      const allowed = exam.allowedStudents || [];
      const hasOpenEnrollment = allowed.length === 0;
      const isValidId = mongoose.isValidObjectId(req.user.id);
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
    const exam = await Exam.create({ ...req.body, createdBy: req.user.id });
    logger.info(`Exam created: "${exam.title}" by ${req.user.email}`);
    res.status(201).json({ success: true, data: exam });
  } catch (err) { next(err); }
}

// PUT /api/exams/:id
export async function updateExam(req, res, next) {
  try {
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
    const exam = await Exam.findById(req.params.id);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    exam.questions.pull({ _id: req.params.qid });
    await exam.save();
    res.json({ success: true, message: 'Question deleted' });
  } catch (err) { next(err); }
}
