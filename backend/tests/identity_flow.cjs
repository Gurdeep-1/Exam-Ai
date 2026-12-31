const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { QA_ORIGIN: origin, QA_PASSWORD: password, QA_INBOX: inbox } = process.env;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const mail = (channel, to, action) => {
  const entry = fs.readdirSync(inbox).filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(fs.readFileSync(path.join(inbox, f), 'utf8')))
    .find(e => e.channel === channel && e.to === to && e.message.includes(action));
  assert(entry, 'Missing simulated ' + action);
  return {code: entry.message.match(/[0-9]{6}/)[0], link: entry.message.match(/http:\/\/\S+/)?.[0]};
};
(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:true,args:[
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
  ]});
  try {
    const errors = [];
    async function open(url = origin + '/login') {
      const p = await browser.newPage({viewport:{width:360,height:810}});
      p.setDefaultTimeout(8000);
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(url, {waitUntil:'domcontentloaded'});
      return p;
    }
    const press = (p, name) => p.getByRole('button',{name,exact:true}).click();
    const fits = async p => assert(await p.evaluate(()=> document.documentElement.scrollWidth <= innerWidth + 1));
    const email = 'member@example.org', phone = '+15550101033';
    for (const [method, contact] of [['email',email],['sms',phone]]) {
      const page = await open();
      await press(page,'Create student account');
      if (method === 'sms') await press(page,'Phone');
      await page.getByLabel('Full name').fill('QA Student');
      await page.getByLabel('Roll number').fill('QA-' + method);
      await page.getByLabel('Institution').fill('QA College');
      await page.locator('input[name=email]').fill(contact);
      await page.locator('input[name=password]').fill(password);
      await fits(page);
      await press(page,'Send code');
      await page.getByLabel('Verification code').fill(await getCode(page,method,contact,'registration'));
      assert(await page.getByRole('button',{name:/Resend in/}).isDisabled());
      await press(page,'Verify and create account');
      await page.waitForURL('**/student');
      await press(page,'Sign out');
      await page.waitForURL('**/login');
      await press(page,'Use a one-time code');
      if(method==='sms') await press(page,'Phone');
      await page.locator('input[name=email]').fill(contact);
      await press(page,'Send code');
      await page.getByLabel('Verification code').fill(await getCode(page,method,contact,'sign-in'));
      await press(page,'Verify and sign in');
      await page.waitForURL('**/student');
      await press(page,'Sign out');
      await press(page,'Forgot password?');
      if(method==='sms') await press(page,'Phone');
      await page.locator('input[name=email]').fill(contact);
      await press(page,'Send code');
      await page.getByLabel('Verification code').fill(await getCode(page,method,contact,'password reset'));
      await page.locator('input[name=password]').fill(password+'2');
      await press(page,'Reset password');
      await page.getByText(/Password updated/).waitFor();
      await page.locator('input[name=password]').fill(password+'2');
      await press(page,'Sign In →');
      await page.waitForURL('**/student');
      await page.close();
      console.log(method, 'student registration, resend countdown, passwordless sign-in and recovery passed');
    }
    async function getCode(p, method, contact, purpose) {
      await p.getByLabel('Verification code').waitFor();
      return mail(method, contact, purpose).code;
    }
    const admin = await open();
    await press(admin,'Administrator');
    await admin.locator('input[name=email]').fill('admin@example.org');
    await admin.locator('input[name=password]').fill(password);
    await press(admin,'Sign In →');
    await admin.waitForURL('**/admin');
    await admin.goto(origin + '/admin/settings');
    await admin.getByRole('button',{name:'Claim superadmin access'}).waitFor();
    assert(await admin.getByRole('button',{name:'Change my email'}).isDisabled());
    await press(admin,'Claim superadmin access');
    await admin.getByLabel('Current password').fill(password);
    await press(admin,'Confirm owner access');
    await press(admin,'Invite administrator');
    await admin.getByLabel('Administrator email').fill('invited@example.org');
    await admin.getByLabel('Current password').fill(password);
    await press(admin,'Send invitation');
    await admin.getByText(/Invitation sent/).waitFor();
    const invite = mail('email','invited@example.org','invitation');
    assert(invite.link.startsWith(origin+'/login?invite='));
    const staff = await open(invite.link);
    await staff.getByLabel('Full name').fill('Invited Admin');
    await staff.locator('input[name=password]').fill(password);
    await staff.getByLabel('Verification code').fill(invite.code);
    await press(staff,'Verify and create account');
    await staff.waitForURL('**/admin');
    await staff.goto(origin+'/admin/settings');
    await press(staff,'Change my email');
    await staff.getByLabel('New sign-in email').fill('updated@example.org');
    await staff.getByLabel('Current password').fill(password);
    await press(staff,'Send verification code');
    await staff.getByLabel('Code from new email').waitFor();
    await staff.getByLabel('Code from new email').fill(mail('email','updated@example.org','email change').code);
    await press(staff,'Verify new email');
    await staff.getByText(/administrator account has been updated/).waitFor();
    await admin.reload();
    await admin.getByRole('checkbox',{name:/updated@example.org/}).check();
    await press(admin,'Save recipients');
    await admin.getByText('Alert recipients saved.').waitFor();
    await admin.reload();
    assert(await admin.getByRole('checkbox',{name:/updated@example.org/}).isChecked());
    await press(admin,'Set up authenticator');
    await admin.getByLabel('Current password').fill(password);
    await press(admin,'Start setup');
    await admin.getByAltText('Authenticator setup QR code').evaluate(img => img.decode());
    await fits(admin);
    assert.deepEqual(errors, []);
    console.log('Owner upgrade, staff invitation, email change, saved recipients, QR code and mobile layout passed.');
  } finally {
    await browser.close();
  }
})().catch(err=>{console.error(err.message.slice(0,480));process.exitCode=1;});
