const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { QA_ORIGIN: origin, QA_PASSWORD: password, QA_ID: attempt } = process.env;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    async function login(role) {
      const page = await browser.newPage();
      page.setDefaultTimeout(12000);
      await page.goto(origin + '/login', {waitUntil:'domcontentloaded'});
      if (role === 'admin') await page.getByRole('button',{name:'Administrator'}).click();
      await page.locator('[name=email]').fill(role+'@example.org');
      await page.locator('[name=password]').fill(password);
      await page.getByRole('button',{name:'Sign In'}).click();
      await page.waitForURL('**/'+role);
      return page;
    }
    async function generate(page, button) {
      const response = page.waitForResponse(r => r.url().includes('/api/study/') && r.request().method()==='POST', {timeout:170000});
      await page.getByRole('button',{name:button, exact:true}).click();
      const result = await response;
      if (!result.ok()) throw new Error(button+' '+(await result.json()).message);
    }
    const pdf = await browser.newPage();
    await pdf.setContent('<p>A triangle has three sides. A square has four equal sides and four right angles. A pentagon has five sides. A hexagon has six sides.</p>');
    const buffer = await pdf.pdf();
    await pdf.close();
    const admin = await login('admin');
    await admin.goto(origin + '/admin/exams',{waitUntil:'domcontentloaded'});
    await admin.getByRole('button',{name:'Create Exam'}).click();
    await admin.getByText('Generate questions from a PDF').click();
    await admin.getByLabel('Study PDF').setInputFiles({name:'lesson.pdf',mimeType:'application/pdf',buffer});
    await generate(admin,'Generate 3 questions');
    const add = admin.getByRole('button',{name:'Add to exam'});
    await add.first().waitFor();
    assert.equal(await add.count(),3);
    await add.first().click();
    assert(await admin.getByPlaceholder('Type your question here...').inputValue());
    console.log('PDF to three reviewable questions and insertion passed.');
    const student = await login('student');
    await generate(student,'AI performance report');
    await student.getByText(/AI study notes/).waitFor();
    await student.goto(origin+'/result/'+attempt,{waitUntil:'domcontentloaded'});
    await generate(student,'Explain with AI tutor');
    await student.getByText(/AI study notes/).waitFor();
    console.log('Performance report and tutor for an incorrect answer passed.');
    await student.getByRole('button',{name:'Student Portal'}).click();
    await generate(student,'Smart practice');
    for(let i=0;i<3;i++) await student.locator('fieldset').nth(i).getByRole('radio').first().check();
    await student.getByRole('button',{name:'Check answers'}).click();
    await student.getByRole('status').filter({hasText:'of 3 correct'}).waitFor();
    console.log('Personalized practice and grading passed.');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode=1; });
