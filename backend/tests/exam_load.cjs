// Only run against the disposable loopback server created by exam_load.py.
const { io } = require('socket.io-client');
const http = require('node:http');
const axios = require('axios');
const clients = new Map();
const client = axios.create();
let httpRetries = 0, socketRetries = 0;
const assert = require('node:assert/strict');
const [, , origin, students, questions, mode, batch] = process.argv;
const loginBatch = Number(batch);
assert(Number.isInteger(loginBatch) && loginBatch > 0 && loginBatch <= 100);
const count = Number(students);
const size = Number(questions);
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const password = process.env.EXAM_TEST_PASSWORD;
assert(password && count > 0 && count <= 1000 && size > 0 && size <= 100);

const sockets = [];
const timings = new Map();
const failures = [];
let done = false;
let heartbeat;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function api(phase, path, token, method = 'GET', data) {
  const start = performance.now();
  // Each simulated browser keeps its own HTTP connection open for the sitting.
  if (token && !clients.has(token)) clients.set(token, new http.Agent({keepAlive: true, maxSockets: 2}));
  const response = await client.request({
    baseURL: origin + '/api', url: path, method, data, maxRedirects: 0, proxy: false, timeout: 15000,
    httpAgent: clients.get(token), validateStatus: () => true,
    headers: token ? {Authorization: 'Bearer ' + token} : {},
  });
  const json = response.data;
  assert(response.status < 400 && json.success, phase + ' HTTP ' + response.status + ' ' + json.message);
  if (!timings.has(phase)) timings.set(phase, []);
  timings.get(phase).push(performance.now() - start);
  return json.data;
}

async function wave(group, fn) {
  const results = await Promise.allSettled(group.map(fn));
  const errors = results.filter(r => r.status === 'rejected');
  if (errors.length) {
    console.error('Failure types:', [...new Set(errors.map(r => r.reason.cause?.code || r.reason.message))]);
    throw Error(errors.length + ' failed. First error: ' + errors[0].reason);
  }
}

// Allow connection establishment to ramp up without staggering starts or answers.
async function arrivals(group, fn) {
  if (mode === 'cold') return wave(group, fn);
  return wave(group, async (student, i) => {
    await sleep(Math.floor(i / 20) * 30);
    return fn(student);
  });
}

async function until(label, predicate) {
  const deadline = Date.now() + 15000;
  while (!predicate()) {
    if (Date.now() > deadline) throw Error('Timeout waiting for ' + label);
    await sleep(25);
  }
}

async function connect(token) {
  const socket = io(origin, { transports: ['websocket'], auth: {token}, reconnectionAttempts: 2, reconnectionDelay: 1000, timeout: 15000 });
  sockets.push(socket);
  socket.on('disconnect', reason => { if (!done) failures.push(reason); });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.io.on('reconnect_attempt', () => socketRetries++);
    socket.io.once('reconnect_failed', () => reject(Error('Socket retries exhausted')));
    socket.on('connect_error', error => { if (!socket.active) reject(error); });
  });
  return socket;
}

async function run() {
  const { installExamTransport } = await import('../../src/services/examTransport.js');
  installExamTransport(client, () => httpRetries++);
  const login = (role, email) => api('Login', '/auth/login', null, 'POST', { role, email, password });
  const {token: admin} = await login('admin', 'admin@example.org');
  const exam = await api('Create', '/exams', admin, 'POST', {
    shuffleQuestions: true, shuffleOptions: true,
    title: 'Concurrent exam test', subject: 'Arithmetic', grade: '12',
    duration: 60, passingMarks: 50, scheduledAt: new Date().toISOString(),
    questions: Array.from({length: size}, (_, i) => ({
      text: 'Choose ' + i, marks: 1,
      options: Array.from({length: 4}, (_, j) => ({text: String(i + j), isCorrect: j === 0})),
    })),
  });
  const examId = exam.id;
  await api('Open', '/exams/' + examId + '/status', admin, 'PATCH', {status: 'live'});
  const group = Array.from({length: count}, (_, index) => ({index, expected: index % (size + 1)}));
  console.log('Preparing %d authenticated students for %d synchronized questions', count, size);
  // Stage CPU-heavy logins before everyone starts at the same time.
  console.log('Concurrent sign-ins per batch: %d', loginBatch);
  for (let i = 0; i < count; i += loginBatch) {
    await wave(group.slice(i, i + loginBatch), async s => {
      const auth = await login('student', 'student-' + (s.index + 1) + '@example.org');
      s.token = auth.token;
      s.id = auth.user.id;
    });
  }
  const proctor = await connect(admin);
  const joins = new Set(), updates = new Set(), completions = new Set();
  proctor.on('proctor:student_join', e => joins.add(e.studentId));
  proctor.on('proctor:update', e => updates.add(e.studentId));
  proctor.on('exam:student_submit', e => completions.add(e.attemptId));
  proctor.emit('proctor:join', {examId});
  const started = performance.now();
  await arrivals(group, async s => {
    const data = await api('Exam view', '/exams/' + examId + '/student', s.token);
    assert.equal(data.questions.length, size);
    s.order = data.questions.map(q => [q.id, ...q.options.map(o => o.id)]);
    assert(!('isCorrect' in data.questions[0].options[0]));
  });
  await wave(group, async s => {
    const a = await api('Start', '/attempts', s.token, 'POST', {examId});
    assert.equal(a.studentId, s.id);
    s.attemptId = a.id;
  });
  assert.equal(new Set(group.map(s => s.attemptId)).size, count);
  await arrivals(group, async s => {
    s.socket = await connect(s.token);
    s.socket.emit('exam:join', {examId, attemptId: s.attemptId});
  });
  await until('proctor joins', () => joins.size === count);
  const beat = () => group.forEach(s => s.socket.emit('proctor:heartbeat', {
    attemptId: s.attemptId,
    status: {faceDetected: 'ok', eyeContact: 'ok', audioNormal: 'ok', tabFocus: 'ok', flagCount: 0, integrityScore: 100},
  }));
  beat();
  heartbeat = setInterval(beat, 5000);
  await until('heartbeats', () => updates.size === count);
  console.log('Proctor received all %d joins and heartbeats', count);
  const sessions = await api('Sessions', '/proctor/exam/' + examId + '/sessions', admin);
  assert.equal(sessions.length, count);
  assert(sessions.every(a => a.student.id === a.studentId && a.student.name));
  const choice = (s, i) => exam.questions[i].options[i < s.expected ? 0 : 1].id;
  for (let i = 0; i < size; i++) {
    await wave(group, s => api('Save', '/attempts/' + s.attemptId + '/answer', s.token, 'PATCH', {
      questionId: exam.questions[i].id, selectedOptionId: choice(s, i), markedForReview: i % 2 === 0,
    }));
  }
  await wave(group, async s => {
    const a = await api('Resume', '/attempts', s.token, 'POST', {examId});
    assert.equal(a.id, s.attemptId);
    assert.equal(a.answers.length, size);
    a.answers.forEach((answer, i) => {
      assert.equal(answer.questionId, exam.questions[i].id);
      assert.equal(answer.selectedOptionId, choice(s, i));
      assert.equal(answer.markedForReview, i % 2 === 0);
    });
  });
  await wave(group, async s => {
    const result = await api('Submit', '/attempts/' + s.attemptId + '/submit', s.token, 'POST');
    assert.equal(result.status, 'submitted');
    assert.equal(result.score, s.expected);
    assert.equal(result.passed, s.expected * 2 >= size);
  });
  clearInterval(heartbeat);
  await until('submission notifications', () => completions.size === count);
  await wave(group, async s => {
    const detail = await api('Result', '/results/attempt/' + s.attemptId, s.token);
    assert.deepEqual(detail.questionResults.map(q => [q.question.id, ...q.options.map(o => o.id)]), s.order);
    assert.equal(detail.attempt.score, s.expected);
    assert.equal(detail.questionResults.filter(q => q.isCorrect).length, s.expected);
  });
  const ranked = await api('Rankings', '/results/exam/' + examId, admin);
  const stats = await api('Statistics', '/results/exam/' + examId + '/stats', admin);
  assert.equal(ranked.length, count);
  ranked.forEach((r, i) => {
    assert.equal(r.rank, i + 1);
    if (i > 0) assert(ranked[i - 1].score >= r.score);
  });
  const byId = new Map(ranked.map(r => [r.studentId, r]));
  for (const s of group) {
    const r = byId.get(s.id);
    assert.equal(r.score, s.expected);
    assert.equal(r.student.name, 'Student ' + (s.index + 1));
    assert(completions.has(s.attemptId) && joins.has(s.id) && updates.has(s.id));
  }
  assert.equal(stats.questionAnalysis.length, size);
  stats.questionAnalysis.forEach((q, i) => {
    const correct = group.filter(s => i < s.expected).length;
    assert.equal(q.correctCount, correct);
    assert.equal(q.incorrectCount, count - correct);
    assert.equal(q.skippedCount, 0);
  });
  const attendance = await api('Attendance', '/academics/attendance/' + examId, admin);
  assert.equal(attendance.length, count);
  assert(attendance.every(entry => entry.status === 'submitted'));
  assert.equal(stats.attempted, count);
  assert.equal(stats.passed, group.filter(s => s.expected * 2 >= size).length);
  assert.equal(failures.length, 0, 'Unexpected socket disconnects: ' + failures.length);
  console.log('PASS: %d students, %d saved answers, %d grades verified in %ds after login',
    count, count * size, ranked.length, ((performance.now() - started) / 1000).toFixed(2));
}

run().catch(error => {console.error(error.message); process.exitCode = 1;}).finally(() => {
  done = true;
  console.log('Retries: HTTP %d, WebSocket %d', httpRetries, socketRetries);
  clearInterval(heartbeat);
  sockets.forEach(socket => socket.disconnect());
  clients.forEach(client => client.destroy());
  for (const [phase, values] of timings) {
    values.sort((a, b) => a - b);
    const percentile = p => Math.ceil(values[Math.ceil(values.length * p) - 1]);
    console.log('%s: n=%d p50=%d p95=%d max=%d ms', phase, values.length, percentile(.5), percentile(.95), percentile(1));
  }
});
