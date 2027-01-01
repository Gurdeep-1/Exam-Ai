import type { Exam, ExamAttempt, Question, User } from '../types';
import type { PlatformSettingsData } from '../services/settingsService';
import type { UserWithStats } from '../services/userService';

export const admin: User = {
  id: 'demo-admin', role: 'admin', name: 'Asha Rao', email: 'asha@example.test', createdAt: new Date(),
};

function question(id: string, text: string, choices: string[], correct: number, explanation: string): Question {
  return {
    id, text, marks: 2, difficulty: 'easy', explanation,
    options: choices.map((text, i) => ({ id: id + '-' + i, text, isCorrect: i === correct })),
  };
}

const computing = [
  question('stack', 'Which data structure follows last in, first out (LIFO)?',
    ['Queue', 'Stack', 'Graph', 'Tree'], 1, 'A stack removes the most recently added item first.'),
  question('sql', 'Which SQL clause filters rows before grouping?',
    ['ORDER BY', 'HAVING', 'WHERE', 'LIMIT'], 2, 'WHERE filters individual rows. HAVING filters groups.'),
  question('http', 'Which HTTP status code means “Not Found”?',
    ['200', '301', '403', '404'], 3, '404 indicates that the server could not find the requested resource.'),
];
const reasoning = [
  question('sequence', 'What comes next in 3, 6, 12, 24, …?', ['30', '36', '42', '48'], 3, 'Double the previous number.'),
  question('percent', 'What is 15% of 200?', ['15', '30', '45', '60'], 1, 'Multiply 200 by 0.15.'),
  question('speed', 'A train travels 90 km in 1.5 hours. What is its average speed in km/h?', ['60', '75', '90', '135'], 0, 'Divide 90 by 1.5.'),
  question('mean', 'Find the mean of 4, 6 and 14.', ['6', '7', '8', '12'], 2, 'Divide the sum, 24, by three.'),
  question('ratio', 'Split 40 in the ratio 3 to 5. What is the smaller share?', ['8', '15', '20', '25'], 1, 'Three of eight equal parts make 15.'),
];

export const demoPolicy = {
  faceDetection: false, eyeTracking: false, tabSwitchDetection: false, audioMonitoring: false,
  copyPasteBlocking: false, screenshotBlock: false, autoDisqualifyOnFlags: 0, allowedFaces: 1,
};

export function review(exam: Exam, attempt: ExamAttempt) {
  return exam.questions.map(question => {
    const selected = attempt.answers.find(a => a.questionId === question.id)?.selectedOptionId;
    const selectedOption = question.options.find(o => o.id === selected) ?? null;
    const correctOption = question.options.find(o => o.isCorrect);
    const isCorrect = !!selectedOption?.isCorrect;
    return { question, options: question.options, selectedOption, correctOption, isCorrect, marksAwarded: isCorrect ? question.marks : 0 };
  });
}

export function grade(exam: Exam, attempt: ExamAttempt, submittedAt = new Date()) {
  const score = review(exam, attempt).reduce((sum, q) => sum + q.marksAwarded, 0);
  const pct = Math.round(score * 10000 / exam.totalMarks) / 100;
  Object.assign(attempt, {
    status: 'submitted', submittedAt, score, percentage: pct, passed: pct >= exam.passingMarks,
    grade: pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : 'F',
  });
}

export function newAttempt(exam: Exam, studentId: string, startedAt = new Date()): ExamAttempt {
  return {
    id: 'demo-' + crypto.randomUUID(), examId: exam.id, studentId, startedAt,
    status: 'in_progress', timeRemaining: exam.duration * 60, answers: [], flags: [],
  };
}

function seed() {
  const minutes = (n: number) => new Date(Date.now() + n * 60000);
  const students: UserWithStats[] = ['Riya Shah', 'Dev Singh', 'Maya Sharma', 'Aarav Jain', 'Sara Roy', 'Kabir Das'].map((name, i) => ({
    id: 'demo-student-' + i, role: 'student', name, email: name.split(' ')[0].toLowerCase() + '@example.test',
    rollNumber: 'CS-10' + i, department: 'Computer Science', semester: '4', className: i < 3 ? 'A' : 'B',
    createdAt: minutes(-60000), isActive: true,
  }));
  function paper(id: string, title: string, subject: string, status: Exam['status'], offset: number, questions: Question[]): Exam {
    return {
      id, title, subject, grade: 'Year 2', duration: 10, scheduledAt: minutes(offset), status,
      createdAt: minutes(-50000), updatedAt: minutes(offset), createdBy: admin.id,
      questions, totalMarks: questions.length * 2, passingMarks: 50, allowedStudents: [], proctorSettings: demoPolicy,
    };
  }
  const live = paper('quick', 'Computer Science Quick Quiz', 'Computer Science', 'live', -2, computing);
  const previous = paper('math', 'Quantitative Aptitude', 'Mathematics', 'ended', -1440, reasoning);
  const exams = [
    live, previous,
    paper('logic', 'Logical Reasoning', 'Reasoning', 'scheduled', 1440, reasoning.slice(0, 3)),
    paper('draft', 'Web Fundamentals', 'Web Development', 'draft', 2880, computing.slice(2)),
  ];
  const attempts = students.map((s, i) => {
    const attempt = newAttempt(previous, s.id, previous.scheduledAt);
    attempt.answers = reasoning.map((q, j) => ({
      questionId: q.id, selectedOptionId: q.options.find(o => o.isCorrect === (j < [4, 3, 5, 4, 2, 3][i]))!.id,
      markedForReview: false, timeSpent: 60,
    }));
    grade(previous, attempt, minutes(-1435));
    return attempt;
  });
  for (const student of students.slice(1, 4)) {
    const attempt = newAttempt(live, student.id, live.scheduledAt);
    if (student === students[1]) attempt.flags.push({
      id: 'sample-flag', examId: live.id, studentId: student.id, attemptId: attempt.id, timestamp: minutes(-1),
      type: 'tab_switch', severity: 'medium', description: 'Student switched tabs', resolved: false,
    });
    attempts.push(attempt);
  }
  const settings: PlatformSettingsData = {
    institutionName: 'ExamAI', defaultPassingMarks: 50, maxExamDuration: 180,
    proctor: { faceDetection: false, eyeTracking: false, tabSwitch: false, audioMonitoring: false,
      copyPaste: false, autoDisqualify: false, screenshotBlock: false },
    notifications: { emailOnFlag: false, emailOnSubmit: false, smsAlerts: false, dashboardPush: false },
    delivery: { email: false, sms: false },
  };
  return {
    students, exams, attempts, settings,
    bank: [...computing, ...reasoning].map(question => ({
      id: question.id, question, subject: computing.includes(question) ? live.subject : previous.subject,
    })),
    daily: null as null | { date: string; answers: number[] },
  };
}

const key = 'examai_demo_v1';
function restore(): ReturnType<typeof seed> {
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) {
      const data = JSON.parse(saved);
      if (data.students?.length && data.exams && data.attempts && data.settings && data.bank) return data;
    }
  } catch { /* Private browsing may block storage. */ }
  return seed();
}

export let demo = restore();
export function saveDemo() {
  try { sessionStorage.setItem(key, JSON.stringify(demo)); } catch { /* Keep working in memory. */ }
}
export function resetDemo() {
  demo = seed();
  saveDemo();
}
export function practice(daily: boolean, answers?: number[]) {
  const date = new Date().toISOString().slice(0, 10);
  const items = daily ? reasoning.slice(0, 3) : reasoning;
  if (daily && demo.daily?.date === date) answers = demo.daily.answers;
  if (daily && answers) demo.daily = { date, answers };
  const questions = items.map(q => ({
    prompt: q.text, choices: q.options.map(o => o.text),
    correct: answers && q.options.findIndex(o => o.isCorrect), explanation: answers && q.explanation,
  }));
  return {
    id: daily ? 'daily' : 'practice', date, streak: daily && answers ? 1 : 0, questions, answers: answers ?? null,
    score: answers ? questions.filter((q, i) => q.correct === answers[i]).length : null,
  };
}
