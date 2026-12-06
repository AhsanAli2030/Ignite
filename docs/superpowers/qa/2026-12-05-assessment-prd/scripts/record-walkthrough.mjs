// Records one continuous walkthrough video of Opsgrade (a fresh, incognito-like browser context), signing in as each role in turn.
import { chromium } from '/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/studio/web/e2e/node_modules/playwright-core/index.mjs';
import { readFileSync } from 'node:fs';
const BASE = 'http://localhost:5686', API = 'http://localhost:5687/apis/v1', OUT = '/private/tmp/claude-501/s/060892213490/scratchpad/prd/video/';
const users = JSON.parse(readFileSync('/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/specs/opsgrade/seed/users.json', 'utf8')).users;
const pw = (email) => users.find((u) => u.email === email).password;
const content = JSON.parse(readFileSync('/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/docs/superpowers/qa/2026-12-05-assessment-prd/content-quizzes.json', 'utf8')).quizzes;
const { made } = JSON.parse(readFileSync('made.json', 'utf8'));
const idOf = (t) => made.find((m) => m.title === t).id;

const browser = await chromium.launch({ channel: 'chrome', headless: process.env.HEADED !== '1', args: ['--incognito'] });
// a helper context, not recorded: looks up ids through the admin's API
const helper = await browser.newContext(); const hp = await helper.newPage();
await hp.goto(BASE + '/sign-in'); await hp.fill('input[type=email]', 'janetachterberg@opsgrade.dev'); await hp.fill('input[type=password]', pw('janetachterberg@opsgrade.dev')); await hp.click('button[type=submit]'); await hp.waitForURL((u) => !u.pathname.startsWith('/sign-in'));
const hapi = (p) => hp.evaluate(async ([A, p]) => (await fetch(A + p, { credentials: 'include' })).json(), [API, p]);
const learners = (await hapi('/opsgrade/learner-profiles?limit=50')).data;
const cloud = (await hapi('/opsgrade/pathways?limit=10')).data.find((p) => p.slug === 'cloud-operations-foundations').id;
const grants = []; for (let pg = 1; pg < 10; pg++) { const r = await hapi(`/opsgrade/access-grants?limit=50&page=${pg}`); grants.push(...r.data); if (grants.length >= r.total || !r.data.length) break; }
const activeOf = new Set(grants.filter((g) => g.state === 'ACTIVE').map((g) => g.learnerId));
let fresh = learners.filter((l) => !l.accessActive && !activeOf.has(l.id) && l.pathwayId === cloud && users.some((u) => u.email === l.email));
if (!fresh.length) {
  // set-up, not recorded: one learner on the cloud pathway (in a cohort) is given a clean slate, so the video starts from "no access"
  const pickL = learners.find((l) => !l.accessActive && l.pathwayId === cloud && l.cohortId && users.some((u) => u.email === l.email)) ?? learners.find((l) => l.pathwayId === cloud && l.cohortId && users.some((u) => u.email === l.email) && l.email !== 'alinavarga@opsgrade.dev');
  for (const g of grants.filter((g) => g.learnerId === pickL.id && g.state === 'ACTIVE')) await hp.evaluate(async ([A, id]) => (await fetch(A + `/opsgrade/access-grants/${id}/transition/revoke`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note: 'Reset for the walkthrough video' }) })).status, [API, g.id]);
  fresh = [pickL];
}
console.log('candidates', fresh.map((l) => l.displayName + (l.cohortId ? '' : ' (no cohort)')).join(', '));
const buyer = fresh.find((l) => l.cohortId) ?? fresh[0];
const coh = (await hapi('/opsgrade/cohorts?limit=10')).data.find((c) => c.id === buyer.cohortId);
const instructor = (await hapi('/opsgrade/instructor-profiles?limit=50')).data.find((i) => i.id === coh?.instructorId);
console.log('buyer', buyer.displayName, buyer.email, '| cohort', coh?.name, '| instructor', instructor?.displayName, instructor?.email);

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: OUT, size: { width: 1440, height: 900 } } });
await ctx.addInitScript(() => {
  const draw = () => {
    if (!document.body) return requestAnimationFrame(draw);
    let c = document.getElementById('qa-cap');
    if (!c) { c = document.createElement('div'); c.id = 'qa-cap'; c.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:760px;padding:10px 16px;border-radius:12px;background:rgba(15,23,42,.92);color:#fff;font:500 15px/1.35 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);pointer-events:none'; document.body.appendChild(c); }
    const v = JSON.parse(localStorage.getItem('qa-cap') || 'null');
    c.innerHTML = v ? `<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#5eead4">${v.who}</div><div>${v.text}</div>` : ''; c.style.display = v ? 'block' : 'none';
    let d = document.getElementById('qa-dot');
    if (!d) { d = document.createElement('div'); d.id = 'qa-dot'; d.style.cssText = 'position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(239,68,68,.35);border:2px solid #ef4444;z-index:2147483647;pointer-events:none;left:-50px;top:-50px;transition:transform .12s'; document.body.appendChild(d);
      addEventListener('mousemove', (e) => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; }, true);
      addEventListener('mousedown', () => { d.style.transform = 'scale(.6)'; }, true); addEventListener('mouseup', () => { d.style.transform = 'scale(1)'; }, true); }
  };
  addEventListener('DOMContentLoaded', draw); window.__qaDraw = draw;
});
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const log = [];
const wait = (ms) => page.waitForTimeout(ms);
const cap = async (who, text) => { await page.evaluate(([w, t]) => { localStorage.setItem('qa-cap', JSON.stringify({ who: w, text: t })); window.__qaDraw?.(); }, [who, text]).catch(() => {}); };
async function card(title, lines, ms = 3200) {
  await page.evaluate(([t, l]) => { const o = document.createElement('div'); o.id = 'qa-card'; o.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:linear-gradient(135deg,#0b1730,#12305a);color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 120px;font-family:system-ui,sans-serif'; o.innerHTML = `<div style="font-size:54px;font-weight:700;margin-bottom:22px">${t}</div>` + l.map((x) => `<div style="font-size:24px;opacity:.85;margin:6px 0">${x}</div>`).join(''); document.body.appendChild(o); }, [title, lines]).catch(() => {});
  await wait(ms); await page.evaluate(() => document.getElementById('qa-card')?.remove()).catch(() => {});
}
async function go(path, ms = 1800) { await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 90000 }); await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {}); await wait(ms); }
async function scroll(px = 2400, steps = 8) { for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, px / steps); await wait(380); } await wait(500); }
async function top() { await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await wait(700); }
async function step(name, fn) { try { await fn(); log.push('ok   ' + name); } catch (e) { log.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 160)); console.log('FAIL', name, e.message.split('\n')[0].slice(0, 160)); } }
const btn = (text) => page.locator('main button, main a', { hasText: text }).first();
async function click(loc) { await loc.scrollIntoViewIfNeeded(); await loc.hover(); await wait(350); await loc.click(); }
async function pick(label, text) { await click(page.locator('button[role=combobox]', { hasText: label }).first()); await wait(400); await page.keyboard.type(text, { delay: 60 }); await wait(900); await click(page.getByRole('option').first()); await wait(500); }
async function signIn(email, who) {
  await go('/sign-in', 900); await cap(who, `Signing in as ${email}`);
  await page.click('input[type=email]'); await page.keyboard.type(email, { delay: 35 }); await page.click('input[type=password]'); await page.keyboard.type(pw(email), { delay: 60 });
  await wait(400); await click(page.locator('button[type=submit]')); await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'), { timeout: 60000 }); await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {}); await wait(1800);
}
async function signOut(who) {
  await cap(who, 'Signing out');
  try { await click(page.locator('header button', { hasText: 'Account' }).first()); await wait(700); await click(page.getByText(/^Sign out$/).first()); await page.waitForURL(/sign-in|\/$/, { timeout: 15000 }); }
  catch { await ctx.clearCookies(); await go('/sign-in', 500); }
  await wait(1200);
}

// ───────── 0. title
await go('/', 300);
await card('Opsgrade — a full walkthrough', ['Generated by Code Craft Studio from the Technical Skills Assessment PRD', 'Fresh private (incognito) browser · four roles: learner, instructor, content admin, platform admin', 'Real practice content · scoring on the server · every figure a practice estimate'], 5000);

// ───────── 1. public visitor
const V = 'Visitor · not signed in';
await step('public home', async () => { await go('/', 800); await cap(V, 'Public home page: what Opsgrade is, photography, and the practice-only notice (PRD §1, R1.3)'); await wait(2500); await scroll(2600, 10); await top(); });
await step('pathway page', async () => { await go('/pathways/cloud-operations-foundations', 800); await cap(V, 'A public page for the Cloud Operations Foundations pathway and its domains (PRD §3)'); await wait(2200); await scroll(1800, 6); });
await step('pricing', async () => { await go('/pricing', 800); await cap(V, 'Plans: price, length, renewal discount, whether diagnostics are included (PRD §4, §14)'); await wait(3500); await scroll(900, 4); });
await step('join page', async () => { await go('/join', 800); await cap(V, 'Sign-up: learners and instructors register themselves with email and password (R4.1)'); await wait(3000); });

// ───────── 2. learner without access: buy a plan, take a quiz, review, bookmark, note, report
const B = `Learner · ${buyer.displayName}`;
await card('1 · A learner with no access', [`${buyer.displayName} signs in, buys a plan with a demo card, and takes a timed quiz`, 'PRD §4 access and payments · §5–6 taking an assessment · §9 feedback'], 3800);
await step('buyer sign in', () => signIn(buyer.email, B));
await step('buyer access page', async () => { await go('/learn/access', 800); await cap(B, 'My access: nothing active, so quizzes cannot be started yet (R4.4)'); await wait(3000); });
await step('buy a plan', async () => {
  await go('/learn/plans', 800); await cap(B, 'Plans on sale. Every payment here is a demo card payment, no real money (R4.5, R4.10)'); await wait(2600);
  await click(btn('Buy this plan')); await page.waitForLoadState('networkidle').catch(() => {}); await wait(1500);
  await cap(B, 'Demo checkout: only the last 4 digits of a test card are kept (R17.4)');
  await page.locator('input[name=cardLast4]').click(); await page.keyboard.type('4242', { delay: 120 }); await wait(700);
  await click(page.locator('main button[type=submit]').first()); await wait(3000);
  await cap(B, 'Paid: access is active at once, with an end date from the plan’s length (R4.11)'); await wait(2500);
});
await step('access now active', async () => { await go('/learn/access', 800); await cap(B, 'My access now shows the active period that the payment created'); await wait(3000); });
const qT = 'Designing for failover'; const q = content.find((x) => x.title === qT);
await step('quiz list + filter', async () => { await go('/learn/quizzes', 800); await cap(B, 'Published quizzes of my own pathway, by domain; filter by mode and difficulty, or search (R5.6)'); await wait(2500); await scroll(1400, 5); await top(); });
await step('take quiz', async () => {
  await go('/learn/quizzes/' + idOf(qT), 1000); await cap(B, `“${qT}”: Reliability · Simulation · Hard. Media, timer and one question per step (R5.9, R7.12)`); await wait(2500);
  await scroll(600, 3);
  await click(page.getByRole('button', { name: 'Start' })); await cap(B, 'The countdown starts; the right answers are not in the page (R11.5)'); await wait(1500);
  for (const [i, qu] of q.questions.entries()) {
    const ans = i === 2 ? true : qu.answer; // one deliberate mistake on question 3
    await cap(B, `Question ${i + 1} of ${q.questions.length}: ${qu.kind === 'choices' ? 'multiple answers' : qu.kind === 'yesNo' ? 'yes / no' : qu.kind === 'number' ? 'a number' : 'one answer'}`);
    if (qu.kind === 'choice') await click(page.getByLabel(ans, { exact: true }));
    else if (qu.kind === 'choices') for (const a of ans) await click(page.getByLabel(a, { exact: true }));
    else if (qu.kind === 'number') { const inp = page.locator('main input[type=number], main input[inputmode=decimal], main input[inputmode=numeric]').first(); await inp.click(); await page.keyboard.type(String(ans), { delay: 120 }); }
    else if (qu.kind === 'yesNo') await click(page.getByLabel(ans ? 'Yes' : 'No', { exact: true }));
    await wait(1100);
    const last = i === q.questions.length - 1;
    await click(page.getByRole('button', { name: last ? /send|submit|finish/i : 'Next' }).last()); await wait(900);
  }
  await cap(B, 'Scored by the server the moment it is sent; question 3 was answered wrong on purpose, so it is not 10 of 10 (R8.1, R8.7)'); await wait(4000);
});
await step('attempt result', async () => {
  await go('/learn/attempts', 800); await cap(B, 'Attempt history'); await wait(1800);
  await click(page.locator('main a[href^="/learn/attempts/"]').first()); await page.waitForLoadState('networkidle').catch(() => {}); await wait(1500);
  await cap(B, 'Result: points, my answers, the explanation and resources, labelled a practice estimate (R6.10, R9.6)'); await wait(2500); await scroll(1600, 6); await wait(1500);
});
await step('bookmark + note + report', async () => {
  await go('/learn/quizzes/' + idOf(qT), 1000);
  await cap(B, 'Bookmark the quiz (R6.1)'); await click(btn('Bookmark')); await wait(1800);
  await cap(B, 'A private note on the quiz; the learner’s instructor can read it (R6.2, R6.6)'); await click(btn('Add a note')); await wait(800);
  await page.locator('[role=dialog] textarea').click(); await page.keyboard.type('Revisit RPO vs RTO before the next simulation.', { delay: 35 }); await wait(500);
  await click(page.locator('[role=dialog] button', { hasText: 'Add a note' }).last()); await wait(1800);
  await cap(B, 'Report a problem with a question: it goes to the content team’s triage board (R6.5, R15.1)'); await click(btn('Report a problem')); await wait(800);
  await page.locator('[role=dialog] input').first().click(); await page.keyboard.type('Question 4', { delay: 50 });
  await page.locator('[role=dialog] textarea').first().click(); await page.keyboard.type('Choice B could also stop traffic if the threshold is low. Please clarify.', { delay: 25 }); await wait(500);
  await click(page.locator('[role=dialog] button[type=submit], [role=dialog] button', { hasText: /report/i }).last()); await wait(2000);
});
await step('buyer sign out', () => signOut(B));

// ───────── 3. experienced learner
const L = 'Learner · Alina Varga';
await card('2 · An experienced learner', ['Alina’s dashboard, history, assignments, search and dark mode', 'PRD §9 progress and feedback · §12 assignments'], 3500);
await step('alina sign in', () => signIn('alinavarga@opsgrade.dev', L));
await step('dashboard', async () => { await cap(L, 'Progress: open assignments, attempts, average score, trend, breakdown by domain and reasoning skill (R9.2, R9.4)'); await wait(2500); await scroll(2600, 10); await top(); });
await step('assignments', async () => { await go('/learn/assignments', 800); await cap(L, 'Quizzes my instructor assigned, with due dates; I mark one done after taking it (R12.4)'); await wait(2500); const d = btn('Mark done'); if (await d.count()) { await click(d); await wait(2000); } });
await step('history + bookmarks + notes', async () => { await go('/learn/attempts', 800); await cap(L, 'Every attempt with its score'); await wait(2200); await go('/learn/bookmarks', 800); await cap(L, 'Bookmarked quizzes (R6.1, R9.3)'); await wait(2200); await go('/learn/notes', 800); await cap(L, 'My private notes (R6.2)'); await wait(2200); });
await step('command palette', async () => { await go('/learn/quizzes', 800); await cap(L, 'Search from anywhere with Ctrl+K'); await click(page.locator('main button', { hasText: /Search/ }).first()); await wait(800); await page.keyboard.type('latency', { delay: 90 }); await wait(2500); await page.keyboard.press('Escape'); await wait(600); });
await step('dark mode', async () => { await go('/learn', 800); await cap(L, 'Light and dark themes'); await click(page.locator('header button[aria-label="Toggle theme"]').first()); await wait(2500); await scroll(1200, 4); await click(page.locator('header button[aria-label="Toggle theme"]').first()); await wait(1200); });
await step('alina sign out', () => signOut(L));

// ───────── 4. instructor
const I = `Instructor · ${instructor?.displayName ?? 'Rafael Delacroix'}`;
const iEmail = instructor && users.some((u) => u.email === instructor.email) ? instructor.email : 'rafaeldelacroix@opsgrade.dev';
await card('3 · An instructor', [`Sees only the learners of their own cohort (${coh?.name ?? ''})`, 'Reviews attempts and notes read-only, assigns quizzes, grants access', 'PRD §12 instructor workspace'], 3800);
await step('instructor sign in', () => signIn(iEmail, I));
await step('teach home', async () => { await cap(I, 'Who needs a nudge: open assignments and learners of my cohorts only (R12.1)'); await wait(2500); await scroll(1800, 6); await top(); });
await step('cohort + assign', async () => {
  await go('/teach/cohorts', 800); await cap(I, 'My cohorts: one, not the other instructors’ (R12.1)'); await wait(2200);
  await click(page.locator('main a[href^="/teach/cohorts/"]').first()); await page.waitForLoadState('networkidle').catch(() => {}); await wait(1500);
  await cap(I, 'Cohort: learner comparison and assignments (R12.5)'); await wait(2000); await scroll(1600, 6); await top();
  await cap(I, 'Assign a quiz to the whole cohort with a due date (R12.3, R12.4)'); await click(page.locator('main button', { hasText: 'Assign a quiz' }).first()); await wait(900);
  await pick('Choose quiz', 'Cutting idle cost');
  const due = new Date(Date.now() + 7 * 864e5); const v = due.toISOString().slice(0, 16);
  await page.locator('[role=dialog] input[type=datetime-local]').fill(v); await wait(500);
  await page.locator('[role=dialog] textarea').click(); await page.keyboard.type('Finish before Friday’s session.', { delay: 35 });
  await click(page.locator('[role=dialog] button[type=submit]')); await wait(2500);
});
await step('learner review', async () => {
  await go('/teach/learners', 800); await cap(I, 'Learners of my cohort only, searchable and exportable as CSV (R12.1, R15.5)'); await wait(2500);
  await go('/teach/learners/' + buyer.id, 1500);
  await cap(I, `${buyer.displayName}: access, attempts, notes and assignments, read-only (R12.2, R12.6)`); await wait(2000); await scroll(2200, 8);
});
await step('notes + attempts', async () => { await go('/teach/notes', 800); await cap(I, 'Learners’ notes, read-only: the note written a minute ago is here (R6.6)'); await wait(2500); await go('/teach/attempts', 800); await cap(I, 'Attempts of my cohort’s learners, with scores (R12.2)'); await wait(2500); });
await step('instructor sign out', () => signOut(I));

// ───────── 5. content admin
const C = 'Content admin · Shirin Nwosu';
await card('4 · A content admin', ['Triage of problem reports, the quiz builder, publishing, imports', 'PRD §13 authoring and publication · §15 quality'], 3500);
await step('content sign in', () => signIn('shirinnwosu@opsgrade.dev', C));
await step('triage', async () => {
  await go('/studio', 800); await cap(C, 'Problem reports on a kanban board: New → In review → Fixed or Rejected (R15.1)'); await wait(2500);
  const r = (await hapi('/opsgrade/problem-reports?limit=50')).data.find((x) => /Choice B could also/.test(x.details));
  if (r) { await go('/studio/reports/' + r.id, 800); await cap(C, 'The learner’s report, with the quiz and question it is about'); await wait(2200);
    await click(btn('Start review')); await wait(1500); await cap(C, 'Fixing it needs a reviewer note; the learner is told (R15.1)');
    await click(btn('Mark fixed')); await wait(800); await page.locator('[role=dialog] textarea').first().click(); await page.keyboard.type('Clarified the threshold in choice B.', { delay: 35 });
    await click(page.locator('[role=dialog] button[type=submit], [role=dialog] button', { hasText: /mark fixed|confirm|save/i }).last()); await wait(2200); }
});
await step('quiz library', async () => { await go('/studio/quizzes', 800); await cap(C, 'Every quiz, by state: Draft, Published, Retired (R13.8)'); await wait(2500); });
await step('quiz builder', async () => {
  await go('/studio/quizzes/' + idOf('Triage a P1 outage'), 1000); await cap(C, 'A published quiz: its details, and Retire'); await wait(2000); await scroll(900, 3);
  await cap(C, 'The quiz builder: question kinds, answers, points, and the answer key (R13.1, R8.5)'); await wait(2500); await scroll(1200, 4);
  const pv = btn('Preview'); if (await pv.count()) { await cap(C, 'Preview it as a learner would see it'); await click(pv); await wait(3000); await page.keyboard.press('Escape'); await wait(800); }
  await scroll(1500, 5); await cap(C, 'Rich explanation and learning resources (R13.4)'); await wait(2000);
});
await step('new quiz form', async () => { await go('/studio/quizzes/new', 1000); await cap(C, 'A new quiz starts as a draft: pathway, domain, mode, difficulty, reasoning skill, time limit, media (R3.3, R13.3)'); await wait(2500); await scroll(1800, 6); });
await step('import', async () => { await go('/studio/domains/import', 1000); await cap(C, 'Spreadsheet import (CSV or Excel) with a dry run that lists bad rows (R13.7)'); await wait(3500); });
await step('content sign out', () => signOut(C));

// ───────── 6. platform admin
const A = 'Platform admin · Janet Achterberg';
await card('5 · The platform admin', ['Accounts, access, plans, cohorts, reports and the audit log', 'PRD §4 entitlements · §14 users, plans and cohorts · §15 reporting · §17 audit'], 3800);
await step('admin sign in', () => signIn('janetachterberg@opsgrade.dev', A));
await step('admin home', async () => { await cap(A, 'Who loses access next, and the platform’s figures (R15.4)'); await wait(2500); await scroll(2200, 8); await top(); });
await step('people', async () => { await go('/admin/people', 800); await cap(A, 'Every account; invite content admins (R14.1)'); await wait(2200); const s = page.locator('main input[type=search], main input[placeholder*="Search"]').first(); await s.click(); await page.keyboard.type(buyer.displayName.split(' ')[0], { delay: 80 }); await wait(2200); });
await step('learners + export', async () => { await go('/admin/learners', 800); await cap(A, 'All learners with pathway, cohort and access; filter and export as CSV (R14.1, R15.5)'); await wait(3000); });
await step('grant access', async () => {
  await go('/admin/access/grant', 900); await cap(A, 'Grant access by hand, with or without a plan; empty length = no end date (R4.8, R4.12)');
  const target = learners.find((l) => !l.accessActive && l.id !== buyer.id && l.pathwayId === cloud) ?? learners.find((l) => l.id !== buyer.id);
  await pick('Choose learner', target.displayName); await page.locator('textarea[name=reason]').click(); await page.keyboard.type('Scholarship: open-ended access.', { delay: 35 }); await wait(600);
  await click(page.locator('main button[type=submit]')); await wait(2500);
});
await step('access + extend', async () => {
  await go('/admin/access', 900); await cap(A, 'Every access period; extend, reactivate or revoke from the record (R14.2)'); await wait(2500);
  const g = (await hapi('/opsgrade/access-grants?limit=50')).data.find((x) => x.learnerId === buyer.id && x.state === 'ACTIVE');
  await go('/admin/access/' + g.id, 1500); await cap(A, `${buyer.displayName}’s new access period: its moves (Extend, Revoke) and its history`); await wait(2500);
  const ex = page.locator('main button', { hasText: 'Extend' }).first(); if (await ex.count()) { await click(ex); await wait(900); await cap(A, 'Extend: a new total length, recorded in the access history'); const n = page.locator('[role=dialog] input[type=number]').first(); if (await n.count()) { await n.click(); await page.keyboard.type('30', { delay: 120 }); } await wait(800); await click(page.locator('[role=dialog] button[type=submit], [role=dialog] button', { hasText: /extend/i }).last()); await wait(2500); }
  await scroll(1200, 4);
});
await step('plans + cohorts', async () => { await go('/admin/plans', 800); await cap(A, 'Plans: price, length, renewal discount, diagnostics (R14.4)'); await wait(2500); await go('/admin/cohorts', 800); await cap(A, 'Cohorts with their instructor and learners (R14.5)'); await wait(2500); });
await step('payments', async () => { await go('/admin/payments', 800); await cap(A, 'Demo payments, kept apart from scoring (R15.6)'); await wait(2500); });
await step('audit', async () => { await go('/admin/audit-log', 1000); await cap(A, 'Audit log: who changed what, when, before and after, including the grant made a moment ago (R17.2)'); await wait(3000); await scroll(1500, 5); });
await step('admin sign out', () => signOut(A));

await card('What this video showed', ['Visitor → learner (pay, take, score, review, bookmark, note, report) → instructor (review, assign) →', 'content admin (triage, builder, import) → platform admin (access, plans, cohorts, payments, audit)', 'Not in today’s Studio: grid, matching, drag-and-drop, hotspot items; partial credit; adaptive tests; real payment provider'], 6500);
const vid = page.video(); await ctx.close(); await helper.close(); await browser.close();
console.log(log.join('\n')); console.log('VIDEO', await vid.path());
