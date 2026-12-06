// Records a captioned walkthrough of the Base44 app SkillCheck (Bolt): every flow it has, including the save defect.
import { chromium } from '/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/studio/web/e2e/node_modules/playwright-core/index.mjs';
const APP = 'https://application-developm-t3sf.bolt.host', OUT = '/private/tmp/claude-501/s/060892213490/scratchpad/boltv/video/';
const ctx = await chromium.launchPersistentContext('/private/tmp/claude-501/s/060892213490/scratchpad/boltv/profile', {
  channel: 'chrome', headless: false, viewport: { width: 1440, height: 900 }, recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
  ignoreDefaultArgs: ['--enable-automation'], args: ['--disable-blink-features=AutomationControlled'],
});
await ctx.addInitScript(() => {
  const draw = () => {
    if (!document.body) return requestAnimationFrame(draw);
    let c = document.getElementById('qa-cap');
    if (!c) { c = document.createElement('div'); c.id = 'qa-cap'; c.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:780px;padding:10px 16px;border-radius:12px;background:rgba(15,23,42,.92);color:#fff;font:500 15px/1.35 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);pointer-events:none'; document.body.appendChild(c); }
    const v = JSON.parse(localStorage.getItem('qa-cap') || 'null');
    c.innerHTML = v ? `<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#5eead4">${v.who}</div><div>${v.text}</div>` : ''; c.style.display = v ? 'block' : 'none';
    let d = document.getElementById('qa-dot');
    if (!d) { d = document.createElement('div'); d.id = 'qa-dot'; d.style.cssText = 'position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(239,68,68,.35);border:2px solid #ef4444;z-index:2147483647;pointer-events:none;left:-50px;top:-50px;transition:transform .12s'; document.body.appendChild(d);
      addEventListener('mousemove', (e) => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; }, true);
      addEventListener('mousedown', () => { d.style.transform = 'scale(.6)'; }, true); addEventListener('mouseup', () => { d.style.transform = 'scale(1)'; }, true); }
  };
  addEventListener('DOMContentLoaded', draw); window.__qaDraw = draw;
});
const page = ctx.pages()[0] ?? await ctx.newPage(); const T0 = Date.now();
page.setDefaultTimeout(20000);
const log = [];
const wait = (ms) => page.waitForTimeout(ms);
const cap = async (who, text) => { await page.evaluate(([w, t]) => { localStorage.setItem('qa-cap', JSON.stringify({ who: w, text: t })); window.__qaDraw?.(); }, [who, text]).catch(() => {}); };
async function card(title, lines, ms = 3500) {
  await page.evaluate(([t, l]) => { const o = document.createElement('div'); o.id = 'qa-card'; o.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:linear-gradient(135deg,#0b1730,#12305a);color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 120px;font-family:system-ui,sans-serif'; o.innerHTML = `<div style="font-size:54px;font-weight:700;margin-bottom:22px">${t}</div>` + l.map((x) => `<div style="font-size:24px;opacity:.85;margin:6px 0">${x}</div>`).join(''); document.body.appendChild(o); }, [title, lines]).catch(() => {});
  await wait(ms); await page.evaluate(() => document.getElementById('qa-card')?.remove()).catch(() => {});
}
async function go(path, ms = 2200) { await page.goto(APP + path, { waitUntil: 'domcontentloaded', timeout: 90000 }); await page.waitForLoadState('networkidle', { timeout: 25000 }).catch(() => {}); await wait(ms); }
async function scroll(px = 2400, steps = 8) { for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, px / steps); await wait(380); } await wait(500); }
async function top() { await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await wait(700); }
async function step(name, fn) { try { await fn(); log.push('ok   ' + name); } catch (e) { log.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 160)); console.log('FAIL', name, e.message.split('\n')[0].slice(0, 160)); } }
async function click(loc) { await loc.scrollIntoViewIfNeeded(); await loc.hover(); await wait(350); await loc.click(); }
const B = (name) => page.getByRole('button', { name }).first();
const mainText = () => page.evaluate(() => (document.querySelector('main') || document.body).innerText);
const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.type() + ': ' + d.message()); d.accept(); });
const db = []; page.on('response', (r) => { const u = r.url(); if (u.includes('supabase.co') && r.request().method() !== 'GET') db.push(r.request().method() + ' ' + new URL(u).pathname + ' ' + r.status()); });
async function type(loc, text) { await click(loc); await loc.fill(''); await loc.pressSequentially(text, { delay: 22 }); }
const U = 'Author · no sign-in';

// Off camera: remove the earlier test assessment so the app starts empty.
await page.goto(APP + '/', { waitUntil: 'networkidle', timeout: 90000 });
while (await page.getByText('Explore test').count()) { await page.getByRole('button', { name: 'Delete' }).first().click(); await wait(2000); }
await page.evaluate(() => localStorage.removeItem('qa-cap'));
await go('/', 600);
console.log('TRIM', ((Date.now() - T0) / 1000).toFixed(1));
await card('SkillCheck: built with Bolt', ['application-developm-t3sf.bolt.host', 'A walkthrough of every flow the app has, against the Technical Skills Assessment PRD', 'No sign-in, one kind of user, single-answer questions'], 5000);

await step('home', async () => { await cap(U, 'Home: no sign-in, no roles, no pathways; one list of assessments (PRD §4 accounts and roles: missing)'); await wait(3500); });
await step('empty save', async () => { await click(B(/New assessment/)); await wait(1200); await cap(U, 'New assessment: title, role / skill, time limit, description. Save with nothing filled in:'); await wait(2500); await click(B(/^Save$/)); await wait(2200); await cap(U, 'Saving an empty form: ' + ((await mainText()).match(/required|please|enter|must/i) ? 'the form asks for the missing fields' : 'nothing visible happens')); await wait(2500); });
await step('fill assessment', async () => {
  await cap(U, 'Author an assessment for the Cloud Operations pathway');
  await type(page.locator('#a-title'), 'Cloud Operations Foundations: practice set 1');
  await type(page.locator('#a-role'), 'Cloud Operations Engineer');
  await click(page.locator('#a-time')); await page.locator('#a-time').fill('20'); await wait(400);
  await type(page.locator('#a-desc'), 'Practice only: incident triage, resilience and access control. Not an official exam.');
  await wait(800);
});
const QS = [
  ['After a deploy, p95 latency doubled while CPU stays at 30%. What do you check first?', ['Scale the instances up', 'The new version’s change diff and error rate', 'Restart the database', 'Silence the latency alert'], 1],
  ['Which design limits the blast radius when one availability zone fails?', ['One large instance with backups', 'Instances spread across zones behind a load balancer', 'A bigger disk in the same zone', 'A nightly restart'], 1],
  ['A service role has s3:* on every bucket. What is the best next step?', ['Scope it to the buckets and actions the service needs', 'Leave it, it works', 'Share the role with other services', 'Rotate the console password'], 0],
  ['Throwaway question to show removing one', ['a', 'b', 'c', 'd'], 0],
];
await step('add questions', async () => {
  await cap(U, 'Questions: one kind only, a single correct answer out of four choices (PRD §7 lists 15+ formats)');
  for (const [qi, [q, ch, ok]] of QS.entries()) {
    await click(B(/Add question/)); await wait(700);
    const qText = page.getByPlaceholder('Question text').nth(qi); await type(qText, q);
    for (let i = 0; i < 4; i++) { const c = page.getByPlaceholder('Choice ' + 'ABCD'[i]).nth(qi); await c.fill(ch[i]); await wait(120); }
    await click(page.locator(`input[type=radio][name=correct-${qi}]`).nth(ok)); await wait(500);
  }
});
await step('reorder and remove', async () => {
  await cap(U, 'Reorder questions with move up / move down, and remove one');
  await click(page.getByRole('button', { name: 'Move up' }).nth(2)); await wait(1500);
  await click(page.getByRole('button', { name: 'Move down' }).nth(1)); await wait(1500);
  await click(page.getByRole('button', { name: 'Remove question' }).nth(3)); await wait(1500);
  await top(); await scroll(1400, 5);
});
await step('save', async () => { await top(); await cap(U, 'Save: the app writes the assessment, then the three questions'); await wait(1500); await click(B(/^Save$/)); await wait(3000);
  await cap(U, 'Back on the list: the card shows the time limit but no question count'); await wait(3500); });
await step('take', async () => { await click(B('Take')); await wait(1800); await cap(U, 'Take: "0 multiple-choice questions" and "No questions yet": the questions just saved are gone'); await wait(2500);
  await type(page.locator('#candidate-name'), 'Jordan Rivera'); await wait(1200);
  await cap(U, 'Defect: Save inserts each new question and then deletes it in the same save, so no assessment can ever be taken'); await wait(4500);
  await click(B(/^Cancel$/)); await wait(1500); });
await step('edit', async () => { await click(B('Edit')); await wait(1800); await cap(U, 'Edit shows the same: the assessment kept its title, role and time limit, but has no questions'); await wait(3500); await scroll(800, 3);
  await cap(U, 'Saving again repeats it: add a question, Save, and it is deleted again'); await click(B(/Add question/)); await wait(600);
  await type(page.getByPlaceholder('Question text').first(), QS[0][0]); for (let i = 0; i < 4; i++) await page.getByPlaceholder('Choice ' + 'ABCD'[i]).first().fill(QS[0][1][i]);
  await click(page.locator('input[type=radio][name=correct-0]').nth(1)); await wait(800); await top(); await click(B(/^Save$/)); await wait(3000);
  await click(B('Take')); await wait(1800); await cap(U, 'Still "No questions yet"'); await wait(3000); await click(B(/^Cancel$/)); await wait(1200); });
await step('results', async () => { await click(B('Results')); await wait(2000); await cap(U, 'Results: completed attempts, average and best score; empty, because no attempt is possible'); await wait(4000); await click(B(/^Back$/)); await wait(1200); });
await step('delete', async () => { await cap(U, 'Delete asks for confirmation in a browser dialog (accepted here, not drawn in the video)'); await wait(2500); await click(B('Delete')); await page.waitForLoadState('networkidle').catch(() => {}); await wait(2500);
  await cap(U, 'Deleted: the app is back to empty'); await wait(3000); });

await page.evaluate(() => localStorage.removeItem('qa-cap')); await page.evaluate(() => window.__qaDraw?.());
await card('What this video showed', ['Create, edit, reorder and remove questions, save, take, results, delete: every screen the app has',
  'Defect: saving deletes the questions it just inserted, so no assessment can be taken or scored',
  'Not in the app: sign-in and roles, pathways and domains, plans and access, question formats beyond single answer,', 'review and explanations, progress, instructors, cohorts, authoring workflow, reports'], 9000);
const vid = page.video(); await ctx.close();
console.log(log.join('\n')); console.log('dialogs', dialogs); console.log('db writes', db); console.log('VIDEO', await vid.path());
