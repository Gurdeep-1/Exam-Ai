const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { QA_ORIGIN: origin, QA_API: api, QA_PASSWORD: password } = process.env;
for (const url of [origin,api]) assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.notEqual(origin, api);
(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true,
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    let probes = 0, logins = 0;
    const failures = [];
    page.on('pageerror', e => failures.push(e.message));
    page.on('request', r => {
      if (r.url() === api + '/api/auth/login' && r.method() === 'POST') logins++;
    });
    await page.route(api + '/api/health', async route => {
      if (++probes === 1) return route.fulfill({status:503, body:'starting'});
      await new Promise(resolve => setTimeout(resolve, 2000));
      await route.continue();
    });
    const connected = page.waitForEvent('websocket', ws => ws.url().startsWith(api.replace('http:', 'ws:') + '/socket.io/'))
      .then(ws => ws.waitForEvent('framereceived', frame => String(frame.payload).startsWith('40')));
    await page.goto(origin + '/login', {waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Administrator'}).click();
    await page.locator('[name=email]').fill('admin@example.org');
    await page.locator('[name=password]').fill(password);
    await page.getByRole('button',{name:'Sign In'}).click();
    await page.getByText(/Connecting to ExamAI/).waitFor();
    await page.waitForURL('**/admin');
    await connected;
    assert.equal(logins, 1);
    assert.equal(probes, 2);
    await page.goto(origin + '/admin/exams', {waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Create Exam'}).click();
    await page.getByLabel('Selected students',{exact:true}).check();
    await page.getByText('No matching students').waitFor();
    assert.deepEqual(failures, []);
    console.log('Split origins passed: delayed startup, one login, authenticated WebSocket, deep link and roster.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.message.slice(0,500));process.exitCode=1;});
