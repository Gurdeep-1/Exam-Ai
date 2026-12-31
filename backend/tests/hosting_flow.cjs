const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { QA_ORIGIN: origin, QA_API: api, QA_PASSWORD: password } = process.env;
for (const url of [origin,api]) assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.notEqual(origin, api);
(async () => {
  const { verifyDeployment } = await import('../../scripts/deployment.mjs');
  const options = await verifyDeployment(api, origin);
  assert.deepEqual(options, {email: false, sms: false});
  await assert.rejects(verifyDeployment(api, 'https://wrong.example.org'), /CLIENT_URL/);
  console.log('Deployment checker verified the API and detected a mismatched frontend origin.');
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
      // Second page load must keep its original route through a real cold start.
      await new Promise(resolve => setTimeout(resolve, probes === 3 ? 6100 : 2000));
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
    await page.clock.install();
    const redirects = [];
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) redirects.push(new URL(frame.url()).pathname);
    });
    await page.goto(origin + '/admin/exams', {waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Create Exam'}).click();
    assert.equal(probes, 3);
    assert(!redirects.includes('/login'), 'Cold-start reload incorrectly redirected to login');
    assert.equal(new URL(page.url()).pathname, '/admin/exams');
    await page.getByLabel('Selected students',{exact:true}).check();
    await page.getByText('No matching students').waitFor();
    // Accelerate the scheduled refresh only in this isolated browser. The
    // first attempt loses connectivity, then the API becomes available again.
    const refresh = api + '/api/auth/refresh';
    await page.route(refresh, route => route.abort('internetdisconnected'), {times: 1});
    const failed = page.waitForEvent('requestfailed', r => r.url() === refresh);
    await page.clock.fastForward(11 * 60_000);
    await failed;
    await page.getByText('No matching students').waitFor();
    const recovered = page.waitForResponse(r => r.url() === refresh && r.status() === 200);
    await page.clock.fastForward(31_000);
    await recovered;
    assert(!redirects.includes('/login'));
    assert.equal(logins, 1);
    await page.route(refresh, route => route.abort('internetdisconnected'), {times: 1});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('button', {name:'Retry connection'}).click();
    await page.getByRole('button', {name:'Create Exam'}).waitFor();
    assert.equal(new URL(page.url()).pathname, '/admin/exams');
    assert(!redirects.includes('/login'));
    assert.equal(logins, 1);
    console.log('Slow reload preserved the route and session refresh recovered from a network outage.');
    assert.deepEqual(failures, []);
    console.log('Split origins passed: delayed startup, one login, authenticated WebSocket, deep link and roster.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.message.slice(0,500));process.exitCode=1;});
