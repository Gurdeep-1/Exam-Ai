import Attempt    from '../models/Attempt.js';
import { AppError } from '../middleware/errorHandler.js';
import { getIO }    from '../utils/io.js';
import { logger }   from '../utils/logger.js';

export async function getActiveSessions(req, res, next) {
  try {
    const sessions = await Attempt.find({ examId: req.params.examId, status: 'in_progress' })
      .populate('studentId', 'name email rollNumber')
      .select('studentId startedAt timeRemaining flags');
    res.json({ success: true, data: sessions });
  } catch (err) { next(err); }
}

export async function getFlags(req, res, next) {
  try {
    const attempts = await Attempt.find({ examId: req.params.examId, 'flags.0': { $exists: true } })
      .populate('studentId', 'name email')
      .select('studentId flags');

    const flags = [];
    attempts.forEach(a => {
      a.flags.forEach(f => flags.push({ ...f.toObject(), studentId: a.studentId }));
    });
    flags.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    res.json({ success: true, data: flags });
  } catch (err) { next(err); }
}

export async function resolveFlag(req, res, next) {
  try {
    const attempt = await Attempt.findOne({ 'flags._id': req.params.flagId });
    if (!attempt) throw new AppError('Flag not found', 404, 'NOT_FOUND');
    const flag = attempt.flags.id(req.params.flagId);
    if (flag) { flag.resolved = true; await attempt.save(); }
    res.json({ success: true, message: 'Flag resolved' });
  } catch (err) { next(err); }
}

export async function warnStudent(req, res, next) {
  try {
    const { studentId, examId, message } = req.body;
    getIO().to(`student:${studentId}`).emit('proctor:warning', {
      message: message || 'Warning: Suspicious activity detected.',
      severity: 'high',
      timestamp: new Date(),
    });
    logger.warn(`Admin warned student ${studentId} in exam ${examId}: ${message}`);
    res.json({ success: true, message: 'Warning sent' });
  } catch (err) { next(err); }
}

export async function terminateStudent(req, res, next) {
  try {
    const { studentId, examId, reason } = req.body;

    // Mark attempt as disqualified
    await Attempt.findOneAndUpdate(
      { examId, studentId: studentId },
      { status: 'disqualified', submittedAt: new Date() }
    );

    getIO().to(`student:${studentId}`).emit('exam:terminated', {
      reason: reason || 'Your exam has been terminated by the administrator.',
      timestamp: new Date(),
    });

    logger.warn(`Admin terminated exam for student ${studentId} in ${examId}. Reason: ${reason}`);
    res.json({ success: true, message: 'Exam terminated' });
  } catch (err) { next(err); }
}
