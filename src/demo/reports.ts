import type { Exam, ExamAttempt, ExamStats } from '../types';
import { demo, review } from './data';

export function graded(a: ExamAttempt) {
  return a.status === 'submitted' || a.status === 'auto_submitted';
}

export function average(rows: ExamAttempt[]) {
  return rows.length ? Math.round(rows.reduce((sum, r) => sum + (r.percentage ?? 0), 0) / rows.length * 100) / 100 : 0;
}

export function roster(exam: Exam) {
  return demo.students.filter(s => exam.allowedStudents.length ? exam.allowedStudents.includes(s.id) : s.isActive);
}

export function attendance(exam: Exam) {
  const rows = demo.attempts.filter(a => a.examId === exam.id);
  const included = new Set([...roster(exam).map(s => s.id), ...rows.map(a => a.studentId)]);
  return demo.students.filter(s => included.has(s.id)).map(s => {
    const attempt = rows.find(a => a.studentId === s.id);
    return { ...s, active: s.isActive, status: attempt?.status ?? 'absent',
      startedAt: attempt?.startedAt, submittedAt: attempt?.submittedAt };
  });
}

export function results(exam: Exam) {
  return demo.attempts.filter(a => a.examId === exam.id && (graded(a) || a.status === 'disqualified'))
    .sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1))
    .map((a, i) => ({ ...a, student: demo.students.find(s => s.id === a.studentId), rank: graded(a) ? i + 1 : null }));
}

export function stats(exam: Exam): ExamStats {
  const all = results(exam);
  const rows = all.filter(graded);
  const count = rows.length;
  const percent = (n: number) => count ? Math.round(n * 100 / count) : 0;
  const passed = rows.filter(r => r.passed).length;
  const breakdown = rows.map(r => review(exam, r));
  return {
    totalStudents: all.length, attempted: count, disqualified: all.length - count,
    passed, failed: count - passed, passRate: percent(passed), avgPercentage: Math.round(average(rows)),
    avgScore: count ? rows.reduce((sum, r) => sum + (r.score ?? 0), 0) / count : 0,
    highestScore: rows[0]?.percentage ?? 0, lowestScore: rows[count - 1]?.percentage ?? 0,
    flaggedStudents: all.filter(r => r.flags.length).length,
    distribution: ['0–40%', '41–59%', '60–69%', '70–79%', '80–89%', '90–100%'].map((range, i) => {
      const n = rows.filter(r => {
        const pct = r.percentage ?? 0;
        return (pct <= 40 ? 0 : pct < 60 ? 1 : Math.min(5, Math.floor(pct / 10) - 4)) === i;
      }).length;
      return { range, label: range, count: n, percentage: percent(n) };
    }),
    questionAnalysis: exam.questions.map((q, i) => {
      const correctCount = breakdown.filter(row => row[i].isCorrect).length;
      const skippedCount = breakdown.filter(row => !row[i].selectedOption).length;
      return { questionId: q.id, questionText: q.text, difficulty: q.difficulty, correctCount,
        incorrectCount: count - correctCount - skippedCount, skippedCount, accuracy: percent(correctCount) };
    }),
  };
}
