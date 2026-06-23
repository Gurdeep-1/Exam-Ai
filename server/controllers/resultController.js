import Attempt    from '../models/Attempt.js';
import Exam        from '../models/Exam.js';
import { AppError } from '../middleware/errorHandler.js';

export async function getExamResults(req, res, next) {
  try {
    const attempts = await Attempt.find({ examId: req.params.examId, status: { $in: ['submitted','auto_submitted'] } })
      .populate('studentId', 'name email rollNumber')
      .sort({ score: -1 });

    // Add rank
    const ranked = attempts.map((a, i) => ({ ...a.toJSON(), rank: i + 1 }));
    res.json({ success: true, data: ranked });
  } catch (err) { next(err); }
}

export async function getStudentResult(req, res, next) {
  try {
    const attempt = await Attempt.findById(req.params.attemptId)
      .populate('examId')
      .populate('studentId', 'name email rollNumber');

    if (!attempt) throw new AppError('Result not found', 404, 'NOT_FOUND');

    if (req.user.role === 'student' && String(attempt.studentId._id) !== req.user.id) {
      throw new AppError('Access denied', 403, 'FORBIDDEN');
    }

    // Build question results
    const exam = attempt.examId;
    const questionResults = exam.questions.map(q => {
      const answer  = attempt.answers.find(a => String(a.questionId) === String(q._id));
      const correct = q.options.find(o => o.isCorrect);
      const chosen  = answer?.selectedOptionId ? q.options.find(o => String(o._id) === String(answer.selectedOptionId)) : null;
      return {
        question: { id: q._id, text: q.text, marks: q.marks },
        options: q.options,
        selectedOption: chosen ? { id: chosen._id, text: chosen.text } : null,
        correctOption:  { id: correct._id, text: correct.text },
        isCorrect: chosen && String(chosen._id) === String(correct._id),
        marksAwarded: chosen && String(chosen._id) === String(correct._id) ? q.marks : 0,
      };
    });

    res.json({ success: true, data: { attempt, questionResults } });
  } catch (err) { next(err); }
}

export async function getClassStats(req, res, next) {
  try {
    const attempts = await Attempt.find({
      examId: req.params.examId,
      status: { $in: ['submitted','auto_submitted'] },
    });

    if (!attempts.length) return res.json({ success: true, data: null });

    const scores = attempts.map(a => a.percentage ?? 0);
    const passed = attempts.filter(a => a.passed).length;

    const distribution = [
      { range: '0–40%',   label: 'Fail', count: scores.filter(s => s <= 40).length },
      { range: '41–59%',  label: 'D',    count: scores.filter(s => s > 40 && s <= 59).length },
      { range: '60–69%',  label: 'C',    count: scores.filter(s => s >= 60 && s <= 69).length },
      { range: '70–79%',  label: 'B',    count: scores.filter(s => s >= 70 && s <= 79).length },
      { range: '80–89%',  label: 'A',    count: scores.filter(s => s >= 80 && s <= 89).length },
      { range: '90–100%', label: 'A+',   count: scores.filter(s => s >= 90).length },
    ];

    res.json({
      success: true,
      data: {
        totalStudents:  attempts.length,
        attempted:      attempts.length,
        passed,
        failed:         attempts.length - passed,
        avgPercentage:  Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
        highestScore:   Math.max(...scores),
        lowestScore:    Math.min(...scores),
        passRate:       Math.round((passed / attempts.length) * 100),
        flaggedStudents: attempts.filter(a => a.flags.length > 0).length,
        distribution,
      },
    });
  } catch (err) { next(err); }
}
