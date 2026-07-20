import crypto from 'crypto';
import { getDemoExamById } from './demoExamStore.js';

const DEMO_ATTEMPTS = [];

function calcGrade(pct) {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  return 'F';
}

function cloneAttempt(attempt) {
  return {
    ...attempt,
    answers: attempt.answers.map((a) => ({ ...a })),
    flags:   attempt.flags.map((f) => ({ ...f })),
    startedAt:   attempt.startedAt ? new Date(attempt.startedAt) : new Date(),
    submittedAt: attempt.submittedAt ? new Date(attempt.submittedAt) : undefined,
    createdAt:   attempt.createdAt ? new Date(attempt.createdAt) : new Date(),
    updatedAt:   attempt.updatedAt ? new Date(attempt.updatedAt) : new Date(),
  };
}

export function findDemoAttempt(examId, studentId) {
  const attempt = DEMO_ATTEMPTS.find((a) => a.examId === examId && a.studentId === studentId);
  return attempt ? cloneAttempt(attempt) : null;
}

export function getDemoAttemptById(id) {
  const attempt = DEMO_ATTEMPTS.find((a) => a.id === id);
  return attempt ? cloneAttempt(attempt) : null;
}

export function getDemoAttemptsByStudent(studentId) {
  return DEMO_ATTEMPTS
    .filter((a) => a.studentId === studentId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(cloneAttempt);
}

export function getDemoAttemptsByExam(examId) {
  return DEMO_ATTEMPTS
    .filter((a) => a.examId === examId)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .map(cloneAttempt);
}

export function createDemoAttempt({ examId, studentId, timeRemaining, ipAddress, browserInfo }) {
  const now = new Date();
  const attempt = {
    id: crypto.randomUUID(),
    examId,
    studentId,
    status: 'in_progress',
    answers: [],
    startedAt: now,
    submittedAt: undefined,
    timeRemaining,
    flags: [],
    score: undefined,
    percentage: undefined,
    grade: undefined,
    passed: undefined,
    ipAddress,
    browserInfo,
    createdAt: now,
    updatedAt: now,
  };
  DEMO_ATTEMPTS.push(attempt);
  return cloneAttempt(attempt);
}

export function saveDemoAnswer(id, { questionId, selectedOptionId, markedForReview, timeSpent }) {
  const attempt = DEMO_ATTEMPTS.find((a) => a.id === id);
  if (!attempt) return null;

  const existing = attempt.answers.find((a) => a.questionId === questionId);
  if (existing) {
    existing.selectedOptionId = selectedOptionId ?? null;
    if (markedForReview !== undefined) existing.markedForReview = markedForReview;
    if (timeSpent !== undefined) existing.timeSpent = timeSpent;
  } else {
    attempt.answers.push({
      questionId,
      selectedOptionId: selectedOptionId ?? null,
      markedForReview: Boolean(markedForReview),
      timeSpent: timeSpent ?? 0,
    });
  }
  attempt.updatedAt = new Date();
  return cloneAttempt(attempt);
}

export function submitDemoAttempt(id) {
  const attempt = DEMO_ATTEMPTS.find((a) => a.id === id);
  if (!attempt) return null;

  const exam = getDemoExamById(attempt.examId);
  if (exam) {
    let score = 0;
    const totalMarks = exam.questions.reduce((sum, q) => sum + (q.marks || 4), 0);
    attempt.answers.forEach((answer) => {
      const question = exam.questions.find((q) => q.id === answer.questionId);
      if (!question || !answer.selectedOptionId) return;
      const correct = question.options.find((o) => o.isCorrect);
      if (correct && correct.id === answer.selectedOptionId) score += question.marks;
    });
    attempt.score      = score;
    attempt.percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
    attempt.passed     = attempt.percentage >= exam.passingMarks;
    attempt.grade      = calcGrade(attempt.percentage);
  }
  attempt.submittedAt = new Date();
  attempt.status = 'submitted';
  attempt.updatedAt = new Date();
  return cloneAttempt(attempt);
}

/** Attaches a populated-style exam summary, mirroring Mongoose's .populate('examId', '...'). */
export function withExamSummary(attempt) {
  const exam = getDemoExamById(attempt.examId);
  return {
    ...attempt,
    examId: exam
      ? { id: exam.id, title: exam.title, subject: exam.subject, grade: exam.grade, duration: exam.duration }
      : attempt.examId,
  };
}
