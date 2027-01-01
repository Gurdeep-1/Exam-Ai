import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import type { Answer, Exam, Question } from '../types';
import { admin, demo, demoPolicy, grade, newAttempt, practice, review, saveDemo } from './data';
import { attendance, average, graded, results, roster, stats } from './reports';

function find<T extends { id: string }>(items: T[], id: string): T {
  const item = items.find(entry => entry.id === id);
  if (!item) throw new Error('Sample unavailable. Return to the dashboard or reset the demo.');
  return item;
}

function page<T>(items: T[], { limit = 50, page = 1 } = {}) {
  return { data: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit, totalPages: Math.ceil(items.length / limit) };
}

function withIds(question: Question): Question {
  return { ...question, id: crypto.randomUUID(), options: question.options.map(o => ({ ...o, id: crypto.randomUUID() })) };
}

function saveExam(input: Exam, current?: Exam) {
  if (current && current.status !== 'draft' && current.status !== 'scheduled') throw new Error('Duplicate this exam to make changes.');
  if (!input.title.trim() || !input.subject.trim() || !input.duration || !input.scheduledAt) {
    throw new Error('Enter a title, subject, duration and start time.');
  }
  const questions = input.questions.map(withIds);
  const exam: Exam = {
    ...input, questions, id: current?.id ?? crypto.randomUUID(), status: current?.status ?? 'draft',
    createdBy: admin.id, createdAt: current?.createdAt ?? new Date(), updatedAt: new Date(),
    totalMarks: questions.reduce((sum, q) => sum + q.marks, 0),
    proctorSettings: { ...demoPolicy, ...input.proctorSettings },
  };
  if (current) Object.assign(current, exam);
  else demo.exams.unshift(exam);
  return exam;
}

function publish(exam: Exam) {
  if (!exam.questions.length || exam.questions.some(q => !q.text.trim() || q.options.some(o => !o.text.trim()))) {
    throw new Error('Complete at least one question and fill in every option.');
  }
  exam.status = new Date(exam.scheduledAt).getTime() <= Date.now() ? 'live' : 'scheduled';
  return exam;
}

function route({ method, url = '', data, params = {} }: InternalAxiosRequestConfig) {
  const body = typeof data === 'string' ? JSON.parse(data) : data;
  const [, resource, id, action, sub] = url.split('/');
  const { exams, attempts, students, settings } = demo;
  const student = students[0];
  const active = attempts.filter(a => a.status === 'in_progress');
  const search = (text: string) => text.toLowerCase().includes((params.search ?? '').trim().toLowerCase());

  for (const exam of exams) {
    if (exam.status === 'scheduled' && +new Date(exam.scheduledAt) <= Date.now()) exam.status = 'live';
  }

  if (url === '/study/status') return { configured: false };
  if (url === '/settings/branding') return { institutionName: settings.institutionName, institutionLogo: settings.institutionLogo };
  if (url === '/settings') {
    if (method === 'put') Object.assign(settings, body);
    return settings;
  }
  if (url === '/users/roster') return students.filter(s => s.isActive).map(s => ({ ...s, contact: s.email }));
  if (url === '/users') return page(students.filter(s =>
    search([s.name, s.email, s.rollNumber, s.department, s.className, s.semester].join(' '))
  ).map(s => {
    const history = attempts.filter(a => a.studentId === s.id);
    const completed = history.filter(graded);
    const flagCount = history.flatMap(a => a.flags).length;
    return { ...s, stats: { examsTaken: completed.length, avgPercentage: average(completed), flagCount,
      integrityScore: Math.max(0, 100 - flagCount * 10) } };
  }), params);
  if (resource === 'users' && method === 'put') {
    if (id === student.id && body.isActive === false) throw new Error('Keep the demo student active to try the quiz.');
    return Object.assign(find(students, id), body);
  }
  if (url === '/academics/questions') {
    if (method === 'post') {
      const item = { id: crypto.randomUUID(), subject: body.subject, question: withIds(body) };
      demo.bank.unshift(item);
      return item;
    }
    return demo.bank.filter(q => (!params.difficulty || params.difficulty === q.question.difficulty)
      && search(q.subject + ' ' + q.question.text)).slice(params.offset ?? 0, (params.offset ?? 0) + 31);
  }
  if (id === 'attendance' && resource === 'academics') return attendance(find(exams, action));

  if (url === '/exams/stats') {
    const last = attempts.filter(graded).sort((a,b) => +new Date(b.submittedAt!) - +new Date(a.submittedAt!))[0];
    return { activeExams: exams.filter(e => e.status === 'live').length, totalExams: exams.length,
      studentsOnline: active.length, latestGraded: exams.find(e => e.id === last?.examId) ?? null };
  }
  if (url === '/exams') {
    if (method === 'post') return saveExam(body);
    const staff = window.location.pathname.startsWith('/demo/admin');
    return page(exams.filter(e => staff || (e.status !== 'draft' && roster(e).includes(student))).map(e => ({
      ...e, studentCount: roster(e).length, attemptedCount: attempts.filter(a => a.examId === e.id).length,
    })), params);
  }
  if (resource === 'exams') {
    const exam = find(exams, id);
    if (method === 'put') return saveExam(body, exam);
    if (method === 'delete') {
      demo.exams = exams.filter(e => e !== exam);
      demo.attempts = attempts.filter(a => a.examId !== id);
      return null;
    }
    if (action === 'publish') return publish(exam);
    if (action === 'status') {
      exam.status = body.status;
      if (exam.status === 'live') exam.scheduledAt = new Date();
      if (exam.status === 'ended') active.filter(a => a.examId === id).forEach(a => grade(exam, a));
    }
    if (action === 'student') return { ...exam, proctorSettings: demoPolicy };
    return exam;
  }
  if (resource === 'attempts') {
    const mine = attempts.filter(a => a.studentId === student.id);
    if (id === 'me') return mine.map(a => ({ ...a, examId: find(exams, a.examId) }));
    if (!id && method === 'post') {
      const exam = find(exams, body.examId);
      const existing = mine.find(a => a.examId === exam.id);
      if (existing) return existing;
      if (!roster(exam).includes(student) || !['live','scheduled'].includes(exam.status) || +new Date(exam.scheduledAt) > Date.now()) {
        throw new Error('This sample exam is unavailable.');
      }
      const attempt = newAttempt(exam, student.id);
      attempts.push(attempt);
      return attempt;
    }
    const attempt = find(mine, id);
    if (attempt.status === 'in_progress') {
      if (action === 'answer') {
        const answer: Answer = body;
        attempt.answers = [...attempt.answers.filter(a => a.questionId !== answer.questionId), answer];
      }
      if (action === 'submit') grade(find(exams, attempt.examId), attempt);
    }
    return attempt;
  }
  if (resource === 'results' && id === 'attempt') {
    const attempt = find(attempts, action);
    const exam = find(exams, attempt.examId);
    return { attempt, exam, questionResults: review(exam, attempt) };
  }
  if (resource === 'results' && id === 'exam') {
    const exam = find(exams, action);
    return sub === 'stats' ? stats(exam) : results(exam);
  }
  if (resource === 'practice') return practice(id === 'daily' || action === 'daily', body?.answers);
  if (resource === 'proctor') {
    if (id === 'exam' && sub === 'flags') return attempts.filter(a => action === 'all' || action === a.examId)
      .flatMap(a => a.flags.map(f => ({ ...f, studentName: find(students, a.studentId).name })));
    if (id === 'flags' && sub === 'resolve') {
      find(attempts.flatMap(a => a.flags), action).resolved = true;
      return null;
    }
    if (id === 'warn') return null;
    if (id === 'terminate') {
      const session = active.find(a => a.studentId === body.studentId && a.examId === body.examId);
      if (session) {
        session.status = 'disqualified';
        session.submittedAt = new Date();
        window.dispatchEvent(new Event('examai:demo-sessions'));
      }
      return null;
    }
  }
  throw new Error('This action is unavailable in the demo.');
}

// Match the API envelope and JSON serialization. Never fall back to HTTP.
export const demoAdapter: AxiosAdapter = async config => {
  const data = route(config);
  if (config.method !== 'get') saveDemo();
  return { config, status: 200, statusText: 'OK', headers: {}, data: JSON.stringify({ success: true, data }) };
};
