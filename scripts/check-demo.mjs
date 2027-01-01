// Exercise the built SPA with no server, credentials or external network access.
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
page.setDefaultTimeout(6000);
const origin = 'https://examai.test';
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('websocket', socket => errors.push(socket.url()));
await page.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
  if (url.origin === origin) {
    if (/^\/assets\/[\w.-]+$/.test(url.pathname)) return route.fulfill({ path: 'dist/client' + url.pathname });
    if (route.request().isNavigationRequest()) return route.fulfill({ path: 'dist/client/index.html' });
  }
  errors.push(url.pathname);
  return route.abort();
});
await page.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = () => {
    sessionStorage.setItem('unexpectedMedia', 'true');
    throw new Error('Unexpected device request');
  };
  if (location.pathname === '/demo' && !sessionStorage.getItem('examai_demo_v1')) {
    sessionStorage.setItem('examai_user', '{"id":"existing-user"}');
    sessionStorage.setItem('examai_refresh', 'existing-refresh');
  }
});
const button = name => page.getByRole('button', { name, exact: true });
const link = name => page.getByRole('link', { name, exact: true });
const visible = text => page.getByText(text, { exact: true }).first().waitFor();
try {
  async function capture(name) {
    if (!process.argv.includes('--screenshots')) return;
    await mkdir('docs/screenshots', { recursive: true });
    await page.screenshot({ path: 'docs/screenshots/' + name + '.png', animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1360, height: 880 });
  await page.goto(origin);
  await visible('Interactive preview');
  await capture('home');
  await button('A Stack').click();
  await visible('Try again. Think of a line at a ticket counter.');
  await button('B Queue').click();
  await visible('Correct! A queue follows first in, first out.');
  await button('Retry').click();
  await button('Switch to dark mode').click();
  await link('Explore architecture').click();
  await visible('How ExamAI works');
  await button('Switch to light mode').click();
  await button('Review a flag').click();
  await visible('Socket.IO · proctor:flag');
  await capture('architecture');
  await button('Grade an exam').click();
  await visible('POST /api/attempts/{id}/submit');
  await button('Save an answer').click();
  await visible('PATCH /api/attempts/{id}/answer');
  await link('Try live demo').click();
  await link('Watch a proctoring simulation').click();
  await button('Pause').click();
  await button('Next alert').click();
  await visible('Face missing from frame');
  await button('Play alerts').click();
  await visible('Sudden background noise');
  await button('Next alert').click();
  await visible('Second face detected');
  await capture('proctor');
  await page.reload();
  await visible('Second face detected');
  await button('Reset').click();
  await page.getByText('Try as Student').click();
  await visible('Computer Science Quick Quiz');
  await capture('student');
  await button('Try the 3-question quiz').click();
  await page.getByRole('checkbox').check();
  await button('Start Exam').click();
  await page.getByText('Stack', { exact: true }).click();
  await visible('All changes saved');
  await page.reload();
  await page.getByRole('button', { name: /Stack/, pressed: true }).waitFor();
  await button('Next').click();
  await page.getByText('WHERE', { exact: true }).click();
  await button('Next').click();
  await page.getByText('403', { exact: true }).click();
  await button('Submit Exam').click();
  await button('Submit Now').click();
  await visible('67%');
  const certificate = page.waitForEvent('download');
  await button('Download certificate (PDF)').click();
  assert.match((await certificate).suggestedFilename(), /\.pdf$/);
  await link('View in Admin Results').click();
  await visible('Riya Shah');
  await visible('67%');
  await link('Live Proctoring').click();
  await visible('3 students active');
  await visible('Student switched tabs');
  await button('Resolve').click();
  await visible('Resolved');
  await link('Students').click();
  await visible('CS-100');
  await link('Settings').click();
  await visible('AI Proctoring');
  await link('Exams').click();
  await visible('Web Fundamentals');
  await button('Publish').click();
  await visible('Exam published');
  await link('Switch to Student').click();
  await visible('Web Fundamentals');
  await button('Reset').click();
  await page.getByText('Try as Admin').click();
  await visible('Active Exams');
  await link('Exams').click();
  await button('Publish').waitFor();
  assert.deepEqual(await page.evaluate(() => [sessionStorage.examai_refresh, sessionStorage.examai_user]),
    ['existing-refresh', '{"id":"existing-user"}']);
  // Leave the demo before testing the normal site without a stored login.
  await page.evaluate(() => {
    sessionStorage.removeItem('examai_refresh');
    sessionStorage.removeItem('examai_user');
  });
  await page.setViewportSize({ width: 375, height: 812 });
  for (const [route, label] of [['/', 'Interactive preview'], ['/architecture', 'How ExamAI works'], ['/demo/admin/proctor', 'Play alerts']]) {
    await page.goto(origin + route);
    await visible(label);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile overflow at ' + route);
  }
  for (const route of ['/demo', '/demo/student', '/demo/admin']) {
    await page.goto(origin + route);
    await visible(route === '/demo' ? 'Try as Admin' : route === '/demo/student' ? 'Computer Science Quick Quiz' : 'Active Exams');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile overflow at ' + route);
  }
  await page.goto(origin + '/demo/student/daily');
  for (const [i, answer] of ['48', '30', '60'].entries()) {
    await page.getByRole('group', { name: 'Question ' + (i + 1) }).getByRole('radio', { name: answer, exact: true }).check();
  }
  await button('Check answers').click();
  await visible('3 of 3 correct');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('unexpectedMedia')), null);

  // A demo in tab storage must never open protected routes outside /demo.
  await page.route('**/api/health', route => route.fulfill({ json: { database: 'connected' } }));
  await page.route('**/api/auth/options', route => route.fulfill({ json: { data: { email: true } } }));
  for (const route of ['/admin', '/student']) {
    await page.goto(origin + route);
    await page.waitForURL(origin + '/login');
    await visible('Welcome back');
  }
  await button('Create student account').click();
  await button('Send code').waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(origin);
  await button('Admin Login').click();
  await page.getByRole('button', { name: 'Administrator', pressed: true }).waitFor();
  await page.goto(origin);
  await button('Student Portal').click();
  await page.getByRole('button', { name: 'Student', exact: true, pressed: true }).waitFor();
  await page.goto(origin);
  await button('Create student account').click();
  await button('Send code').waitFor();
  assert.deepEqual(errors, []);
  console.log('Demo passed: homepage, theme, architecture, alert playback, quiz, reload, grading, admin reports, proctoring, publishing, reset, mobile and session isolation.');
} catch (error) {
  console.error(errors, page.url(), (await page.locator('body').innerText()).slice(0, 1100));
  throw error;
} finally {
  await browser.close();
}
