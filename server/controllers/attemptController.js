import mongoose from 'mongoose';
import Attempt    from '../models/Attempt.js';
import Exam        from '../models/Exam.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger }   from '../utils/logger.js';
import { getIO }    from '../utils/io.js';

// POST /api/attempts — student starts exam
export async function startAttempt(req, res, next) {
  try {
    const { examId } = req.body;
    const studentId  = req.user.id;

    // Check exam exists and is live
    const exam = await Exam.findById(examId);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');
    if (exam.status !== 'live') throw new AppError('Exam is not currently live', 400, 'EXAM_NOT_LIVE');

    // Prevent duplicate attempts (skip strict ID filtering for demo non-ObjectId ids)
    if (mongoose.isValidObjectId(studentId)) {
      const existing = await Attempt.findOne({ examId, studentId: mongoose.Types.ObjectId(studentId) });
      if (existing) {
        if (existing.status === 'in_progress') return res.json({ success: true, data: existing });
        throw new AppError('You have already submitted this exam', 400, 'ALREADY_SUBMITTED');
      }
    }

    const attempt = await Attempt.create({
      examId,
      studentId: mongoose.isValidObjectId(studentId) ? mongoose.Types.ObjectId(studentId) : studentId,
      timeRemaining: exam.duration * 60,
      ipAddress:   req.ip,
      browserInfo: req.headers['user-agent'],
    });

    logger.info(`Attempt started: Student ${req.user.email} → Exam ${exam.title}`);
    res.status(201).json({ success: true, data: attempt });
  } catch (err) { next(err); }
}

// PATCH /api/attempts/:id/answer — save a single answer
export async function saveAnswer(req, res, next) {
  try {
    const { questionId, selectedOptionId, markedForReview, timeSpent } = req.body;
    let attempt = null;
    if (mongoose.isValidObjectId(req.user.id)) {
      attempt = await Attempt.findOne({ _id: req.params.id, studentId: mongoose.Types.ObjectId(req.user.id) });
    } else {
      attempt = await Attempt.findById(req.params.id);
    }

    if (!attempt) throw new AppError('Attempt not found', 404, 'NOT_FOUND');
    if (attempt.status !== 'in_progress') throw new AppError('Exam already submitted', 400, 'ALREADY_SUBMITTED');

    const existing = attempt.answers.find(a => String(a.questionId) === questionId);
    if (existing) {
      existing.selectedOptionId = selectedOptionId ?? null;
      if (markedForReview !== undefined) existing.markedForReview = markedForReview;
      if (timeSpent !== undefined) existing.timeSpent = timeSpent;
    } else {
      attempt.answers.push({ questionId, selectedOptionId: selectedOptionId ?? null, markedForReview: false, timeSpent: timeSpent ?? 0 });
    }

    await attempt.save();
    res.json({ success: true, data: { questionId, saved: true } });
  } catch (err) { next(err); }
}

// POST /api/attempts/:id/submit — final submission
export async function submitAttempt(req, res, next) {
  try {
    let attempt = null;
    if (mongoose.isValidObjectId(req.user.id)) {
      attempt = await Attempt.findOne({ _id: req.params.id, studentId: mongoose.Types.ObjectId(req.user.id) });
    } else {
      attempt = await Attempt.findById(req.params.id);
    }
    if (!attempt) throw new AppError('Attempt not found', 404, 'NOT_FOUND');
    if (attempt.status !== 'in_progress') throw new AppError('Already submitted', 400, 'ALREADY_SUBMITTED');

    const exam = await Exam.findById(attempt.examId);
    if (!exam) throw new AppError('Exam not found', 404, 'NOT_FOUND');

    await attempt.computeGrade(exam);
    await attempt.save();

    logger.info(`Exam submitted: ${req.user.email} → ${exam.title} — ${attempt.score}/${exam.totalMarks} (${attempt.percentage}%)`);

    // Notify admins via socket
    getIO().to(`admin:${attempt.examId}`).emit('exam:student_submit', {
      studentId: req.user.id,
      name:      req.user.name,
      examId:    attempt.examId,
      attemptId: attempt._id,
      score:     attempt.score,
      percentage: attempt.percentage,
      grade:     attempt.grade,
    });

    res.json({ success: true, data: attempt });
  } catch (err) { next(err); }
}

// GET /api/attempts/:id
export async function getAttempt(req, res, next) {
  try {
    const attempt = await Attempt.findById(req.params.id).populate('examId').populate('studentId', 'name email rollNumber');
    if (!attempt) throw new AppError('Attempt not found', 404, 'NOT_FOUND');
    // Students can only see their own
    if (req.user.role === 'student' && String(attempt.studentId._id) !== req.user.id) {
      throw new AppError('Access denied', 403, 'FORBIDDEN');
    }
    res.json({ success: true, data: attempt });
  } catch (err) { next(err); }
}

// GET /api/attempts/me — student's own attempts
export async function getMyAttempts(req, res, next) {
  try {
    if (mongoose.isValidObjectId(req.user.id)) {
      const attempts = await Attempt.find({ studentId: mongoose.Types.ObjectId(req.user.id) })
        .populate('examId', 'title subject grade duration')
        .sort({ createdAt: -1 });
      return res.json({ success: true, data: attempts });
    }

    // Demo mode: fall back to filtering in-memory when IDs are non-ObjectId strings
    const all = await Attempt.find().populate('examId', 'title subject grade duration').sort({ createdAt: -1 });
    const filtered = all.filter(a => String(a.studentId) === req.user.id);
    res.json({ success: true, data: filtered });
  } catch (err) { next(err); }
}

// GET /api/attempts/exam/:examId — admin: all attempts for exam
export async function getExamAttempts(req, res, next) {
  try {
    const attempts = await Attempt.find({ examId: req.params.examId })
      .populate('studentId', 'name email rollNumber')
      .sort({ score: -1 });
    res.json({ success: true, data: attempts });
  } catch (err) { next(err); }
}
