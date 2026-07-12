import crypto from 'crypto';

const DEMO_EXAMS = [
  {
    id: 'demo-exam-1',
    title: 'Physics Midterm',
    subject: 'Physics',
    grade: 'Grade 12',
    duration: 60,
    totalMarks: 100,
    passingMarks: 40,
    scheduledAt: new Date('2026-06-06T14:00:00.000Z'),
    endsAt: new Date('2026-06-06T15:00:00.000Z'),
    status: 'live',
    questions: [
      {
        id: 'q1',
        text: "What is Newton's Second Law?",
        options: [
          { id: 'q1-o1', text: 'F=ma', isCorrect: true },
          { id: 'q1-o2', text: 'E=mc²', isCorrect: false },
          { id: 'q1-o3', text: 'v=u+at', isCorrect: false },
          { id: 'q1-o4', text: 'P=mv', isCorrect: false },
        ],
        marks: 4,
        difficulty: 'medium',
      },
      {
        id: 'q2',
        text: 'Which is a vector quantity?',
        options: [
          { id: 'q2-o1', text: 'Temperature', isCorrect: false },
          { id: 'q2-o2', text: 'Velocity', isCorrect: true },
          { id: 'q2-o3', text: 'Mass', isCorrect: false },
          { id: 'q2-o4', text: 'Time', isCorrect: false },
        ],
        marks: 4,
        difficulty: 'easy',
      },
    ],
    allowedStudents: [],
    createdBy: 'admin-1',
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    updatedAt: new Date('2026-06-01T00:00:00.000Z'),
  },
  {
    id: 'demo-exam-2',
    title: 'Mathematics Quiz',
    subject: 'Mathematics',
    grade: 'Grade 11',
    duration: 45,
    totalMarks: 80,
    passingMarks: 35,
    scheduledAt: new Date('2026-06-06T12:00:00.000Z'),
    endsAt: new Date('2026-06-06T12:45:00.000Z'),
    status: 'scheduled',
    questions: [
      {
        id: 'q3',
        text: 'What is 2 + 2?',
        options: [
          { id: 'q3-o1', text: '3', isCorrect: false },
          { id: 'q3-o2', text: '4', isCorrect: true },
          { id: 'q3-o3', text: '5', isCorrect: false },
          { id: 'q3-o4', text: '22', isCorrect: false },
        ],
        marks: 4,
        difficulty: 'easy',
      },
    ],
    allowedStudents: [],
    createdBy: 'admin-1',
    createdAt: new Date('2026-06-02T00:00:00.000Z'),
    updatedAt: new Date('2026-06-02T00:00:00.000Z'),
  },
];

function cloneExam(exam) {
  return {
    ...exam,
    scheduledAt: exam.scheduledAt ? new Date(exam.scheduledAt) : new Date(),
    endsAt: exam.endsAt ? new Date(exam.endsAt) : undefined,
    createdAt: exam.createdAt ? new Date(exam.createdAt) : new Date(),
    updatedAt: exam.updatedAt ? new Date(exam.updatedAt) : new Date(),
    questions: (exam.questions || []).map((question) => ({
      ...question,
      options: (question.options || []).map((option) => ({ ...option })),
    })),
  };
}

function cloneAll() {
  return DEMO_EXAMS.map((exam) => cloneExam(exam));
}

export function getDemoExamCollection() {
  return cloneAll();
}

export function getDemoExamById(id) {
  const exam = DEMO_EXAMS.find((item) => item.id === id);
  return exam ? cloneExam(exam) : null;
}

export function createDemoExam(payload) {
  const now = new Date();
  const exam = {
    id: crypto.randomUUID(),
    title: payload.title || 'Untitled Demo Exam',
    subject: payload.subject || 'General',
    grade: payload.grade || 'Demo',
    duration: Number(payload.duration || 30),
    totalMarks: Number(payload.totalMarks || 0),
    passingMarks: Number(payload.passingMarks || 0),
    scheduledAt: payload.scheduledAt ? new Date(payload.scheduledAt) : now,
    endsAt: payload.endsAt ? new Date(payload.endsAt) : undefined,
    status: payload.status || 'draft',
    questions: Array.isArray(payload.questions) ? payload.questions : [],
    allowedStudents: Array.isArray(payload.allowedStudents) ? payload.allowedStudents : [],
    createdBy: payload.createdBy || 'admin-1',
    createdAt: now,
    updatedAt: now,
  };

  DEMO_EXAMS.push(exam);
  return cloneExam(exam);
}

export function updateDemoExam(id, payload) {
  const exam = DEMO_EXAMS.find((item) => item.id === id);
  if (!exam) return null;

  Object.assign(exam, payload, { updatedAt: new Date() });
  if (payload.questions) {
    exam.totalMarks = exam.questions.reduce((sum, question) => sum + (question.marks || 4), 0);
  }
  return cloneExam(exam);
}

export function publishDemoExam(id) {
  const exam = DEMO_EXAMS.find((item) => item.id === id);
  if (!exam) return null;
  exam.status = 'scheduled';
  exam.updatedAt = new Date();
  return cloneExam(exam);
}

export function deleteDemoExam(id) {
  const index = DEMO_EXAMS.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const [removed] = DEMO_EXAMS.splice(index, 1);
  return cloneExam(removed);
}

export function addDemoQuestion(id, question) {
  const exam = DEMO_EXAMS.find((item) => item.id === id);
  if (!exam) return null;

  const nextQuestion = {
    id: question.id || crypto.randomUUID(),
    text: question.text || '',
    options: (question.options || []).map((option, idx) => ({
      id: option.id || `${question.id || 'q'}-${idx}`,
      text: option.text || '',
      isCorrect: Boolean(option.isCorrect),
    })),
    marks: Number(question.marks || 4),
    difficulty: question.difficulty || 'medium',
  };

  exam.questions.push(nextQuestion);
  exam.totalMarks = exam.questions.reduce((sum, item) => sum + (item.marks || 4), 0);
  exam.updatedAt = new Date();
  return cloneExam(exam);
}

export function updateDemoQuestion(examId, questionId, payload) {
  const exam = DEMO_EXAMS.find((item) => item.id === examId);
  if (!exam) return null;
  const question = exam.questions.find((item) => item.id === questionId);
  if (!question) return null;

  Object.assign(question, payload, { updatedAt: new Date() });
  exam.totalMarks = exam.questions.reduce((sum, item) => sum + (item.marks || 4), 0);
  exam.updatedAt = new Date();
  return question;
}

export function deleteDemoQuestion(examId, questionId) {
  const exam = DEMO_EXAMS.find((item) => item.id === examId);
  if (!exam) return null;

  exam.questions = exam.questions.filter((item) => item.id !== questionId);
  exam.totalMarks = exam.questions.reduce((sum, item) => sum + (item.marks || 4), 0);
  exam.updatedAt = new Date();
  return cloneExam(exam);
}

export function getDemoExamStats() {
  const activeExams = DEMO_EXAMS.filter((exam) => exam.status === 'live').length;
  return {
    activeExams,
    totalExams: DEMO_EXAMS.length,
    studentsOnline: 0,
  };
}

export function toStudentView(exam) {
  const clone = cloneExam(exam);
  clone.questions = clone.questions.map((question) => ({
    ...question,
    options: question.options.map((option) => ({ _id: option.id, text: option.text })),
  }));
  return clone;
}
