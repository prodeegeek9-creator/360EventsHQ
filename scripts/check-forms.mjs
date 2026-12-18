#!/usr/bin/env node
// Fills in and sends the free-trial form (get-started.html) in Chromium, and
// fails unless it behaves:
//   - the request matches what the Supabase table accepts (supabase/migrations)
//   - success, refusals and network failures each show the right message, and a
//     failure offers to send the details by email instead, so no request is lost
//   - the spam trap, double clicks and the required fields
//   - with no Supabase project set, the visitor's email app is used
//
//   npm run check:forms              (CHROMIUM_PATH=/path/to/chrome to use another browser)
//
// Supabase is replaced by canned answers: this never writes to the real
// database or touches the network. Pages are served with the CSP from
// _headers, so a missing connect-src entry fails here too.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT, CSP, serveSite } from './site-server.mjs';

// The project the page is built for; until one is set, a stand-in (allowed by
// a test copy of the CSP) checks the same code.
const form = readFileSync(join(ROOT, 'get-started.html'), 'utf8').match(/<form [^>]*data-form="signup"[^>]*>/)[0];
const attr = (name) => (form.match(new RegExp(`${name}="([^"]*)"`)) || [])[1] || '';
const CONNECTED = Boolean(attr('data-supabase-url'));
const URL_ = attr('data-supabase-url') || 'https://stand-in-project.supabase.co';
const KEY = attr('data-supabase-key') || 'sb_publishable_stand-in';
const ENDPOINT = `${URL_}/rest/v1/signups`;
const csp = CONNECTED ? CSP : CSP.replace(/connect-src ([^;]*)/, `connect-src $1 ${URL_}`);

const { origin, close } = await serveSite({ csp });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const failures = [];
let passed = 0;

// Opens the form with a canned Supabase. answer(): { status } | 'abort'.
async function openForm(query = '', { answer = () => ({ status: 201 }), delay = 0 } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const sent = [];
  const problems = [];
  await context.route('**/*', async (route) => {
    const req = route.request();
    if (req.url().startsWith(origin)) return route.continue();
    if (req.url() !== ENDPOINT) { problems.push(`request to another site: ${req.url()}`); return route.abort(); }
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer', 'Access-Control-Allow-Methods': 'POST' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    sent.push({ method: req.method(), headers: req.headers(), body: req.postData() });
    if (delay) await new Promise((ok) => setTimeout(ok, delay));
    const a = answer(sent.length);
    if (a === 'abort') return route.abort('connectionfailed');
    return route.fulfill({ status: a.status, headers: cors, body: a.body || '' });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => problems.push(`JS error: ${e.message}`));
  page.on('console', (m) => {
    // Chromium logs every failed request; the refusals below are deliberate.
    if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push(`console error: ${m.text()}`);
  });
  await page.goto(`${origin}/get-started.html${query}`, { waitUntil: 'load' });
  if (!CONNECTED) {
    await page.evaluate(([u, k]) => {
      const f = document.querySelector('form[data-form="signup"]');
      f.setAttribute('data-supabase-url', u);
      f.setAttribute('data-supabase-key', k);
    }, [URL_, KEY]);
  }
  return { context, page, sent, problems };
}

async function fillRequired(page, { name = 'Ada Obi', email = 'ada@example.com', role = 'planner' } = {}) {
  await page.fill('#gs-name', name);
  await page.fill('#gs-email', email);
  if (role) await page.selectOption('#gs-role', role);
}

const status = (page) => page.locator('[data-form-status]');

async function test(label, fn) {
  let ctx;
  try {
    ctx = await fn();
    if (ctx && ctx.problems.length) throw new Error(ctx.problems.join('; '));
    passed++;
  } catch (e) {
    failures.push(`${label}\n    ${e.message.split('\n')[0]}`);
  } finally {
    if (ctx) await ctx.context.close();
  }
}

function equal(actual, expected, what) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`);
}

await test('sends the request the signups table expects', async () => {
  const ctx = await openForm('?plan=professional&billing=annual&interest=mobile&role=vendor');
  const { page, sent } = ctx;
  await fillRequired(page, { name: '  Ada  Obi ', email: 'Ada@Example.com', role: null });
  await page.fill('#gs-business', ' Obi Events ');
  await page.fill('#gs-city', 'Lagos');
  await page.fill('#gs-message', 'Weddings, about 40 a year.');
  await page.check('input[name="updates"]');
  await page.click('form[data-form="signup"] button[type="submit"]');
  await page.waitForSelector('.form-status.is-success');
  equal(sent.length, 1, 'requests sent');
  const { method, headers, body } = sent[0];
  equal(method, 'POST', 'method');
  equal(headers.apikey, KEY, 'apikey header');
  equal(headers['content-type'], 'application/json', 'Content-Type header');
  equal(headers.prefer, 'return=minimal', 'Prefer header (the table cannot be read back)');
  equal(headers.authorization, KEY.startsWith('eyJ') ? `Bearer ${KEY}` : undefined, 'Authorization header');
  equal(JSON.parse(body), {
    full_name: 'Ada  Obi', email: 'Ada@Example.com', phone: null, role: 'vendor', business: 'Obi Events', city: 'Lagos',
    message: 'Weddings, about 40 a year.', plan: 'professional', billing: 'annual', interest: 'mobile', wants_updates: true,
  }, 'request body');
  const text = await status(page).innerText();
  if (!text.includes('Thanks, Ada!') || !text.includes('Ada@Example.com')) throw new Error(`success message: ${text}`);
  if (await page.isVisible('form[data-form="signup"]')) throw new Error('the form should be hidden after success');
  if (!(await status(page).evaluate((el) => el === document.activeElement))) throw new Error('focus should move to the message');
  return ctx;
});

await test('ignores made-up plan values in the link', async () => {
  const ctx = await openForm('?plan=gold&billing=weekly&interest=%3Cscript%3E&role=admin');
  await fillRequired(ctx.page, { role: 'host' });
  await ctx.page.click('form[data-form="signup"] button[type="submit"]');
  await ctx.page.waitForSelector('.form-status.is-success');
  const body = JSON.parse(ctx.sent[0].body);
  equal([body.role, body.plan, body.billing, body.interest, body.wants_updates], ['host', null, null, null, false], 'role, plan, billing, interest, wants_updates');
  return ctx;
});

for (const [label, answer] of [['a server error', { status: 500 }], ['the rate limit (429)', { status: 429 }], ['a dropped connection', 'abort']]) {
  await test(`after ${label}, offers the email fallback and keeps the details`, async () => {
    const ctx = await openForm('?plan=starter', { answer: () => answer });
    const { page } = ctx;
    await fillRequired(page);
    await page.click('form[data-form="signup"] button[type="submit"]');
    await page.waitForSelector('.form-status.is-error');
    const href = await page.getAttribute('.form-status.is-error a', 'href');
    const mail = decodeURIComponent(href || '');
    if (!mail.startsWith('mailto:hello@360eventshq.com?subject=New 360EventsHQ free trial request') || !mail.includes('Full name: Ada Obi') || !mail.includes('Email: ada@example.com')) {
      throw new Error(`email fallback link: ${href}`);
    }
    if (!(await page.isVisible('form[data-form="signup"]'))) throw new Error('the form should stay visible');
    equal(await page.inputValue('#gs-name'), 'Ada Obi', 'name kept');
    const button = page.locator('form[data-form="signup"] button[type="submit"]');
    if (await button.isDisabled() || !(await button.innerText()).includes('Request my free trial')) throw new Error('the button should be usable again');
    return ctx;
  });
}

await test('sends once, however fast the clicks', async () => {
  const ctx = await openForm('', { delay: 400 });
  const { page, sent } = ctx;
  await fillRequired(page);
  const button = page.locator('form[data-form="signup"] button[type="submit"]');
  await button.click();
  await page.press('#gs-email', 'Enter').catch(() => {});
  if (!(await button.isDisabled()) || (await button.innerText()) !== 'Sending…') throw new Error('the button should say Sending… and be disabled');
  await page.waitForSelector('.form-status.is-success');
  equal(sent.length, 1, 'requests sent');
  return ctx;
});

await test('the spam trap sends nothing', async () => {
  const ctx = await openForm();
  await fillRequired(ctx.page);
  await ctx.page.evaluate(() => { document.querySelector('.hp input').value = 'https://spam.example'; });
  await ctx.page.click('form[data-form="signup"] button[type="submit"]');
  await ctx.page.waitForSelector('.form-status.is-success');
  equal(ctx.sent.length, 0, 'requests sent');
  return ctx;
});

await test('checks the required fields before sending', async () => {
  const ctx = await openForm();
  const { page, sent } = ctx;
  await page.fill('#gs-name', '   ');
  await page.click('form[data-form="signup"] button[type="submit"]');
  const invalid = await page.$$eval('[aria-invalid="true"]', (els) => els.map((el) => el.id));
  equal(invalid, ['gs-name', 'gs-email', 'gs-role'], 'fields flagged');
  equal(await page.evaluate(() => document.activeElement.id), 'gs-name', 'focused field');
  await fillRequired(page, { email: 'ada@localhost' });
  await page.click('form[data-form="signup"] button[type="submit"]');
  const message = await page.textContent('#gs-email-error');
  equal(message, 'Please enter a valid email address, like name@example.com.', 'email message');
  equal(sent.length, 0, 'requests sent');
  return ctx;
});

await test('with no Supabase project set, opens the visitor’s email app', async () => {
  const ctx = await openForm('?plan=enterprise');
  const { page, sent } = ctx;
  await page.evaluate(() => document.querySelector('form[data-form="signup"]').setAttribute('data-supabase-url', ''));
  await fillRequired(page);
  await page.click('form[data-form="signup"] button[type="submit"]');
  await page.waitForSelector('.form-status.is-success');
  const text = await status(page).innerText();
  if (!text.startsWith('Almost done, Ada!')) throw new Error(`message: ${text}`);
  const href = decodeURIComponent(await page.getAttribute('.form-status a', 'href'));
  if (!href.includes('Plan: enterprise')) throw new Error(`email link: ${href}`);
  equal(sent.length, 0, 'requests sent');
  ctx.problems = ctx.problems.filter((p) => !p.includes('mailto:'));
  return ctx;
});

await browser.close();
await close();

const where = CONNECTED ? URL_ : 'a stand-in project (SUPABASE_URL is not set yet)';
if (failures.length) {
  console.error(`\n${failures.length} of ${passed + failures.length} sign-up form checks failed (Supabase: ${where}):\n\n${failures.join('\n\n')}`);
  process.exit(1);
}
console.log(`All ${passed} sign-up form checks passed (Supabase: ${where}).`);
