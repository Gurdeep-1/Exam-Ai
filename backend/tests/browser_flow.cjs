const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const origin = process.env.QA_ORIGIN,
    exam = process.env.QA_EXAM;
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    const errors = [];
    const home = await browser.newPage();
    const scripts = [];
    home.on('response', response => {
      if (response.request().resourceType() === 'script') scripts.push(response);
    });
    await home.goto(origin);
    await home.getByRole('heading', { level: 1 }).first().waitFor();
    assert(scripts.length > 0);
    for (const response of scripts) {
      assert.match(response.headers()['cache-control'] || '', /immutable/);
      assert.doesNotMatch(response.url(), /\/(tf-|faceModel-|BarChart-|ExamPage-|socketService-)/);
    }
    await home.close();
    console.log('Home page script loading and caching passed.');
    async function login(role) {
      const page = await browser.newPage();
      page.setDefaultTimeout(9000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' });
      if (role === 'admin') await page.getByRole('button', { name: 'Administrator', exact: true }).click();
      await page.locator('input[name=email]').fill(role + '@example.org');
      await page.locator('input[name=password]').fill(process.env.QA_PASSWORD);
      await page.getByRole('button', { name: 'Sign In' }).click();
      await page.waitForURL('**/' + role);
      return page;
    }
    const admin = await login('admin');
    const desktop = admin.viewportSize();
    const openMenu = admin.getByRole('button', { name: 'Open navigation' });
    const drawer = admin.getByRole('dialog', { name: 'Admin navigation' });
    async function checkPhoneLayout(title) {
      await admin.getByRole('heading', { name: title, exact: true }).first().waitFor();
      await admin.evaluate(() => document.fonts.ready);
      const overflow = await admin.evaluate(() => {
        const elements = document.querySelectorAll('header, main, .card, table, .modal-actions');
        return [document.documentElement, ...elements]
          .filter(el => el.scrollWidth > el.clientWidth + 1)
          .map(el => el.tagName + '.' + el.className);
      });
      assert.deepEqual(overflow, [], 'Overflow on ' + title + ': ' + overflow.join(', '));
    }
    await admin.setViewportSize({ width: 320, height: 700 });
    await openMenu.click();
    await drawer.waitFor();
    await admin.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    for (const title of ['Dashboard', 'Students', 'Live Proctoring', 'Results', 'Settings', 'Exams']) {
      await openMenu.click();
      await drawer.getByRole('link', { name: title, exact: true }).click();
      await drawer.waitFor({ state: 'hidden' });
      await checkPhoneLayout(title);
    }
    await admin.getByRole('button', { name: 'Create Exam' }).click();
    await admin.getByRole('button', { name: 'Add Question' }).click();
    await admin.getByPlaceholder('Type your question here...').fill('Phone layout test');
    await admin.getByLabel('Selected students', {exact:true}).check();
    assert(await admin.getByRole('button',{name:'Save Draft'}).isDisabled());
    await admin.getByLabel('Search students').fill('student@example.org');
    await admin.getByRole('checkbox',{name:/Browser Student/}).check();
    await checkPhoneLayout('Exams');
    await admin.getByRole('button', { name: 'Cancel', exact: true }).click();
    await admin.setViewportSize(desktop);
    await admin.getByRole('button', { name: 'Collapse navigation' }).click();
    await admin.getByRole('button', { name: 'Expand navigation' }).click();
    console.log('Phone navigation, all admin pages, exam editor and desktop sidebar passed.');
    for (const [path, title] of [
      ['exams', 'Exams'],
      ['students', 'Students'],
      ['settings', 'Settings'],
      ['results', 'Results'],
      ['proctor', 'Live Proctoring'],
    ]) {
      await admin.goto(origin + '/admin/' + path, { waitUntil: 'domcontentloaded' });
      await admin.getByRole('heading', { name: title, exact: true }).first().waitFor();
    }
    await admin.goto(origin + '/admin/settings', { waitUntil: 'domcontentloaded' });
    await admin.getByLabel('Institution Name').fill('ExamAI Test Academy');
    const logo = await admin.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'blue';
      ctx.fillRect(0, 0, 32, 32);
      return canvas.toDataURL().split(',')[1];
    });
    await admin.getByLabel('Dashboard logo').setInputFiles({
      name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64'),
    });
    await admin.getByAltText('Logo preview').waitFor();
    await admin.getByRole('button', { name: 'Save Changes' }).click();
    await admin.getByText('Settings saved successfully').waitFor();
    await admin.goto(origin + '/admin/students', { waitUntil: 'domcontentloaded' });
    await admin.getByRole('button', {name:'Import students'}).click();
    await admin.getByLabel('Student file').setInputFiles({
      name:'students.csv', mimeType:'text/csv',
      buffer:Buffer.from('name,email,password,department,className\nStudent One,one@example.org,TestPass123,Math,A\nStudent Two,two@example.org,TestPass456,Math,B'),
    });
    await admin.getByRole('button', {name:'Preview import'}).click();
    await admin.getByRole('button', {name:'Import 2 students'}).click();
    await admin.getByText('Student Two', {exact:true}).first().waitFor();
    await admin.getByText('Browser Student', { exact: true }).click();
    await admin.getByRole('button', { name: 'Deactivate Account' }).click();
    await admin.getByRole('button', { name: 'Activate Account', exact: true }).click();
    await admin.getByText('Student activated').waitFor();
    await admin.goto(origin + '/admin/proctor', { waitUntil: 'domcontentloaded' });
    await admin.locator('select').selectOption(exam);
    await admin.goto(origin + '/admin/exams', { waitUntil: 'domcontentloaded' });
    await admin.getByRole('button', { name: 'Create Exam' }).click();
    for (const [field, value] of [
      ['Exam Title', 'Future retry test'],
      ['Subject', 'Math'],
      ['Grade / Class', '12'],
      ['Scheduled At', '2099-03-15T14:30'],
    ]) {
      await admin.getByText(field, { exact: true }).locator('..').locator('input').fill(value);
    }
    await admin.getByRole('button', { name: 'Publish Exam', exact: true }).click();
    await admin.getByText('Add at least one question before publishing').waitFor();
    await admin.getByLabel('Selected students',{exact:true}).check();
    assert(await admin.getByRole('button',{name:'Publish Exam'}).isDisabled());
    await admin.getByRole('checkbox',{name:/Browser Student/}).check();
    await admin.getByRole('button', { name: 'Add Question' }).click();
    await admin.getByPlaceholder('Type your question here...').fill('Which is first?');
    for (const option of 'ABCD') await admin.getByPlaceholder('Option ' + option).fill(option);
    await admin.getByLabel('Difficulty for question 1').selectOption('hard');
    await admin.getByLabel('Shuffle questions').check();
    await admin.getByLabel(/Flag for review after/).fill('4');
    await admin.getByLabel(/Require manual review/).uncheck();
    await admin.getByLabel(/Automatically disqualify after/).fill('6');
    await admin.getByLabel(/Require manual review/).check();
    await admin.getByRole('button',{name:'Save to bank'}).click();
    await admin.getByText('Question saved to bank').waitFor();
    await admin.getByRole('button', { name: 'Publish Exam', exact: true }).click();
    await admin.getByText('Exam published successfully').waitFor();
    await admin.reload({ waitUntil: 'domcontentloaded' });
    await admin.getByRole('row').filter({ hasText: 'Future retry test' }).first().waitFor();
    assert.equal(await admin.getByRole('row').filter({ hasText: 'Future retry test' }).count(), 1);
    await admin.getByRole('row').filter({hasText:'Future retry test'}).getByRole('button',{name:'Edit'}).click();
    assert(await admin.getByRole('checkbox',{name:/Browser Student/}).isChecked());
    assert.equal(await admin.getByLabel(/Flag for review after/).inputValue(), '4');
    assert(await admin.getByLabel(/Require manual review/).isChecked());
    await admin.getByRole('button',{name:'Cancel',exact:true}).click();
    await admin.getByRole('row').filter({hasText:'Future retry test'}).getByRole('button',{name:'Duplicate'}).click();
    await admin.getByText('Create New Exam', { exact:true }).waitFor();
    assert.equal(await admin.getByText('Exam Title', {exact:true}).locator('..').locator('input').inputValue(), 'Copy of Future retry test');
    assert(await admin.getByLabel('Shuffle questions').isChecked());
    assert.equal(await admin.getByLabel('Difficulty for question 1').inputValue(), 'hard');
    await admin.getByText('Question bank', { exact:true }).click();
    await admin.getByRole('button', {name:'Use question'}).click();
    await admin.getByLabel('Difficulty for question 2').waitFor();
    await admin.getByRole('button',{name:'Cancel',exact:true}).click();
    console.log('Restricted roster persisted after publication and reload.');
    await admin.goto(origin + '/admin/proctor?examId=' + exam, { waitUntil: 'domcontentloaded' });
    const student = await login('student');
    const fitsPhone = async () => assert(await student.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await student.setViewportSize({ width: 320, height: 710 });
    await student.getByText(/^Starts in /).waitFor();
    const brand = student.getByRole('button', { name: 'Student dashboard', exact: true });
    await brand.locator('img').waitFor();
    assert.equal(await brand.textContent(), 'ExamAI Test Academy');
    await student.getByRole('button', { name: 'Switch to dark mode' }).click();
    await student.reload({ waitUntil: 'domcontentloaded' });
    await student.getByRole('button', { name: 'Switch to light mode' }).waitFor();
    await fitsPhone();
    await student.setViewportSize(desktop);
    await student.getByRole('heading', { name: 'Future retry test' }).waitFor();
    assert.equal(await student.locator('#available-exams').getByText('Future retry test').count(), 0);
    for (const [title, n] of [
      ['Practice test', 5],
      ['Daily challenge', 3],
    ]) {
      await student.getByRole('button', { name: new RegExp(title, 'i') }).click();
      for (let i = 0; i < n; i++) await student.locator('fieldset').nth(i).getByRole('radio').first().check();
      await student.getByRole('button', { name: 'Check answers' }).click();
      await student.getByRole('status').filter({ hasText: 'correct' }).waitFor();
      if (n === 3) {
        await student.reload({ waitUntil: 'domcontentloaded' });
        await student.getByText(/1 day streak/).waitFor();
        assert.equal(await student.getByRole('button', { name: 'Check answers' }).count(), 0);
      }
      await student.getByRole('link', { name: 'Dashboard', exact: true }).click();
    }
    console.log('Publish retry, upcoming exam, practice and saved daily challenge passed.');
    await student.reload({ waitUntil: 'domcontentloaded' });
    await student.getByRole('button', { name: 'My profile' }).click();
    await student.getByText('student@example.org', { exact: true }).waitFor();
    await student.getByRole('button', { name: 'Close', exact: true }).click();
    await student
      .getByRole('heading', { name: 'Browser verification', exact: true })
      .locator('..')
      .getByRole('button', { name: /Start exam/i })
      .click();
    await student.getByRole('checkbox').check();
    await student.getByRole('button', { name: 'Start Exam' }).click();
    await student.getByText('Two plus two?', { exact: true }).waitFor();
    assert.equal(await student.evaluate(() => document.featurePolicy.allowsFeature('display-capture')), false);
    await student.emulateMedia({ media: 'print' });
    assert.equal(await student.getByText('Two plus two?', { exact: true }).isVisible(), false);
    await student.emulateMedia({ media: 'screen' });
    const resume = student.url();
    await admin.getByText('1 students active').waitFor();
    await student.getByText('Connected', { exact: true }).waitFor();
    await student.setViewportSize({ width: 320, height: 710 });
    await student.getByRole('button', { name: 'Mark for review' }).click();
    await student.getByRole('button', { name: 'Question 1, unanswered, marked for review' }).waitFor();
    await student.getByText('All changes saved').waitFor();
    await fitsPhone();
    await student.context().setOffline(true);
    await student.getByText('Offline', { exact: true }).waitFor();
    await student.getByRole('button', { name: /Four/ }).click();
    await student.getByText(/An answer could not be saved/).waitFor();
    await student.getByText('Changes pending').waitFor();
    await student.context().setOffline(false);
    await student.getByText('All changes saved').waitFor();
    await student.setViewportSize(desktop);
    await student.getByText('Clear answer').waitFor();
    await student.getByText('100% Score', { exact: true }).waitFor();
    await student.reload({ waitUntil: 'domcontentloaded' });
    await student.getByText('Clear answer').waitFor();
    await student.getByText('100% Score', { exact: true }).waitFor();
    await student.getByText('✓ Focused', { exact: true }).waitFor();
    await student.getByRole('button', { name: 'Question 1, answered, marked for review' }).waitFor();
    await student.getByRole('button', { name: 'Marked for review', exact: true }).click();
    await student.getByText('All changes saved').waitFor();
    await student.getByRole('button', { name: 'Switch to light mode' }).click();
    const second = await login('student');
    await second.goto(resume, { waitUntil: 'domcontentloaded' });
    await second.getByText('Clear answer').waitFor();
    await second.getByRole('button', { name: 'Mark for review', exact: true }).waitFor();
    await second.waitForTimeout(5500);
    await second.close();
    await admin.waitForTimeout(600);
    await admin.getByText('1 students active').waitFor();
    await admin.getByText('Browser Student', { exact: true }).first().click();
    await admin.getByRole('button', { name: 'Send Warning' }).click();
    await student.getByText('Please keep your face centered and remain on the exam tab.').waitFor();
    await student.getByRole('button', { name: 'Submit Exam', exact: true }).click();
    await student.getByRole('button', { name: 'Submit Now' }).click();
    await student.waitForURL('**/result/*');
    await student.getByText('100%', { exact: true }).first().waitFor();
    await student.getByText('100% Integrity', { exact: true }).waitFor();
    await admin.getByText(/Exam submitted · Exam/).waitFor();
    await student.setViewportSize({ width: 320, height: 710 });
    await fitsPhone();
    const certificateDownload = student.waitForEvent('download');
    await student.getByRole('button', { name: 'Download certificate (PDF)' }).click();
    const certificate = await certificateDownload;
    const pdf = require('node:fs').readFileSync(await certificate.path());
    assert.equal(pdf.subarray(0, 8).toString(), '%PDF-1.4');
    assert(pdf.subarray(-12).toString().includes('%%EOF'));
    if (process.env.QA_CERTIFICATE) await certificate.saveAs(process.env.QA_CERTIFICATE);
    await student.getByRole('button', { name: 'Student Portal' }).click();
    await student.getByText('Math · 1 exam').waitFor();
    await fitsPhone();
    await student.getByRole('button', { name: 'Browser verification, 100%, view result' }).click();
    await student.waitForURL('**/result/*');
    await student.setViewportSize(desktop);
    console.log('Dashboard notification and print restrictions passed.');
    await student.goto(resume, { waitUntil: 'domcontentloaded' });
    await student.waitForURL('**/result/*');
    await admin.goto(origin + '/admin/results?examId=' + exam, { waitUntil: 'domcontentloaded' });
    await admin.getByText('Browser Student', { exact: true }).waitFor();
    const download = admin.waitForEvent('download');
    await admin.getByRole('button', { name: 'Export CSV' }).click();
    const csv = require('node:fs').readFileSync(await (await download).path(), 'utf8');
    assert(csv.includes('Browser Student') && csv.includes('100%'));
    const attendance = admin.waitForEvent('download');
    await admin.getByRole('button', {name:'Attendance CSV'}).click();
    const report = require('node:fs').readFileSync(await (await attendance).path(), 'utf8');
    assert(report.includes('Browser Student') && report.includes('not_started') && report.includes('Student Two'));
    await admin.goto(origin + '/admin/proctor?examId=' + process.env.QA_MEDIA, {
      waitUntil: 'domcontentloaded',
    });
    await student.context().grantPermissions(['camera', 'microphone'], { origin });
    student.on('requestfailed', (req) => {
      if (req.url().includes('tfhub') || req.url().includes('kaggle') || req.url().includes('model.json'))
        console.log('Model request failed', new URL(req.url()).hostname, req.failure()?.errorText);
    });
    await student.goto(origin + '/instructions?examId=' + process.env.QA_MEDIA, { waitUntil: 'domcontentloaded' });
    const preflight = student.getByText('Microphone', {exact: true}).locator('..');
    await preflight.getByText('Ready').waitFor();
    await student.evaluate(() => {
      const microphone = document.querySelector('video').srcObject.getAudioTracks()[0];
      microphone.stop();
      microphone.dispatchEvent(new Event('ended'));
    });
    await preflight.getByText('Failed').waitFor();
    assert.equal(await student.getByRole('button', {name:'Start Exam'}).isDisabled(), true);
    console.log('Preflight device loss passed.');
    await student.goto(origin + '/exam/' + process.env.QA_MEDIA, { waitUntil: 'domcontentloaded' });
    await student.getByText('Media test?', { exact: true }).waitFor();
    const audioCheck = student.getByText('Audio Stream', { exact: true }).locator('..');
    await audioCheck.getByText(/Normal|Spike/).waitFor();
    await student.evaluate(() => { document.querySelector('video').srcObject.getAudioTracks()[0].enabled = false; });
    await audioCheck.getByText('Unavailable').waitFor();
    await student.evaluate(() => { document.querySelector('video').srcObject.getAudioTracks()[0].enabled = true; });
    await audioCheck.getByText(/Normal|Spike/).waitFor();
    console.log('Microphone loss and recovery passed.');
    await admin.getByText('Browser Student', { exact: true }).first().click();
    await admin.getByText('No camera preview shared').waitFor();
    await student.getByRole('button', { name: 'Share camera', exact: true }).click();
    const live = admin.getByRole('img', { name: 'Live camera preview' });
    await live.waitFor();
    await live.evaluate((image) => image.decode());
    const firstFrame = await live.getAttribute('src');
    await admin.waitForFunction(
      (initial) => {
        const image = document.querySelector('img[alt="Live camera preview"]');
        return image && image.src !== initial;
      },
      firstFrame,
      { timeout: 6000 },
    );
    await student.getByRole('button', { name: 'Stop sharing' }).click();
    await admin.getByText('No camera preview shared').waitFor();
    await admin.getByRole('button', { name: 'Close', exact: true }).last().click();
    console.log('Opt-in preview, frame updates and stop sharing passed.');
    const faceCheck = student.getByText('Face Visibility', {exact:true}).locator('..');
    await student.evaluate(() => { document.querySelector('video').srcObject.getVideoTracks()[0].enabled = false; });
    await faceCheck.getByText('Unavailable').waitFor({timeout: 35000});
    await student.evaluate(() => { document.querySelector('video').srcObject.getVideoTracks()[0].enabled = true; });
    await student.getByText(/No face detected!/, { exact: false }).waitFor({ timeout: 35000 });
    console.log('Simulated camera/microphone acquisition and no-face detection passed.');
    await admin.getByRole('button', { name: 'Resolve', exact: true }).first().click();
    await admin.getByText('Resolved', { exact: true }).first().waitFor();
    await admin.goto(origin + '/admin/exams', { waitUntil: 'domcontentloaded' });
    await admin
      .getByRole('row')
      .filter({ hasText: 'Media verification' })
      .getByRole('button', { name: 'End', exact: true })
      .click();
    await student.waitForURL('**/result/*', { timeout: 16000 });
    await student.getByText('Exam Evaluation Complete').waitFor();
    await admin.goto(origin + '/admin/proctor?examId=' + process.env.QA_DENIED, {
      waitUntil: 'domcontentloaded',
    });
    await student.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Mock denied devices', 'NotAllowedError');
      };
    });
    await student.goto(origin + '/exam/' + process.env.QA_DENIED, { waitUntil: 'domcontentloaded' });
    await student.getByText('Camera unavailable', { exact: true }).waitFor();
    await student.getByText('Unavailable', { exact: true }).nth(2).waitFor();
    await admin.getByText('Browser Student', { exact: true }).first().click();
    await admin.getByText('unavailable', { exact: true }).nth(2).waitFor();
    await admin.getByRole('button', { name: 'Terminate', exact: true }).click();
    const confirm = admin.getByRole('button', {name:'Confirm disqualification'});
    assert(await confirm.isDisabled());
    await admin.getByLabel('Disqualification reason').fill('Synthetic test device failure reviewed.');
    await confirm.click();
    await student.getByText(/Exam Terminated:/).waitFor();
    await student.waitForURL('**/result/*');
    await student.getByText('Attempt disqualified').waitFor();
    assert.equal(await student.getByRole('button', { name: 'Download certificate (PDF)' }).count(), 0);
    console.log('Device denial, student and proctor status and manual termination passed.');
    await admin.goto(origin + '/admin/students', { waitUntil: 'domcontentloaded' });
    const row = admin.getByRole('row').filter({ hasText: 'Browser Student' });
    const status = row.locator('[data-label="Account"]');
    const flags = row.locator('[data-label="Integrity"]').getByText(/^\d+ flags?$/);
    await flags.waitFor();
    const originalFlags = await flags.innerText();
    await status.getByText('Active', { exact: true }).click();
    await admin.getByRole('button', { name: 'Deactivate Account', exact: true }).click();
    await status.getByText('Inactive', { exact: true }).waitFor();
    assert.equal(await flags.innerText(), originalFlags);
    await admin.getByRole('button', { name: 'Activate Account', exact: true }).click();
    await status.getByText('Active', { exact: true }).waitFor();
    assert.equal(await flags.innerText(), originalFlags);
    console.log('Account status is independent of integrity history.');
    console.log(
      'Settings save, account activation, profile restore, offline retry, CSV, live flag resolution and admin close passed.',
    );
    assert.deepEqual(errors, []);
    console.log(
      'Admin routes, student login, preflight, start, answer, reload, live presence, warning, submission, score and completed-attempt navigation passed.',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
