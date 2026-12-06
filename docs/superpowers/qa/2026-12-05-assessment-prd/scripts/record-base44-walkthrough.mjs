// Records a captioned walkthrough of the Base44 app OpsPath, signed in as the person's own account (staff · administrator) from the saved profile.
import { chromium } from '/Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter/studio/web/e2e/node_modules/playwright-core/index.mjs';
const APP = 'https://cloud-ops-quest.base44.app', OUT = '/private/tmp/claude-501/s/060892213490/scratchpad/b44v/video/';
const ctx = await chromium.launchPersistentContext('/private/tmp/claude-501/s/060892213490/scratchpad/b44v/profile', {
  channel: 'chrome', headless: process.env.HEADED !== '1', viewport: { width: 1440, height: 900 }, recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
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
const page = ctx.pages()[0] ?? await ctx.newPage();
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

/** Answers whatever item is on screen, by its kind; returns the kind. */
async function answer(n, opts = {}) {
  const radios = page.getByRole('radio'), boxes = page.getByRole('checkbox'), combos = page.locator('main button[role=combobox]'), moves = page.getByRole('button', { name: /^Move ".*" up$/ });
  const t = await mainText();
  if (await boxes.count()) { await click(boxes.nth(0)); await wait(500); await click(boxes.nth(1)); return 'multiple answers'; }
  if (await radios.count()) {
    if (opts.eliminate) { await cap(opts.who, 'Strike out a choice you have ruled out (R6.4)'); await click(page.getByRole('button', { name: /^Eliminate option/ }).nth(2)); await wait(1200); }
    await click(radios.nth(n % 2)); return 'single answer';
  }
  if (await combos.count()) { const k = await combos.count(); for (let i = 0; i < k; i++) { await click(combos.nth(i)); await wait(600); await click(page.getByRole('option').first()); await wait(500); } return 'multi-part response'; }
  if (await moves.count()) { for (let i = 0; i < 3; i++) { await click(moves.last()); await wait(500); } return 'sequence ordering'; }
  const num = page.locator('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=search]):visible').first();
  if (await num.count()) { const v = /\$0\.12 per hour/.test(t) ? '876' : /450 requests per second/.test(t) ? '15' : '10'; await num.click(); await page.keyboard.type(v, { delay: 120 }); return 'numeric entry'; }
  return 'unknown';
}

const W = 'Visitor';
await go('/', 400); await page.evaluate(() => { localStorage.removeItem('qa-cap'); window.__qaDraw?.(); });
await card('OpsPath (made with Base44): a full walkthrough', ['The same Technical Skills Assessment PRD, built by Base44', 'Signed in with one account: staff · administrator (who can also practise as a learner)', 'Captions name the PRD requirement shown at each step'], 5500);

await step('landing', async () => { await go('/', 800); await cap(W, 'Public home: what OpsPath is, server-side scoring, 8 domains, keyboard accessible (PRD §1–3)'); await wait(2500); await scroll(3600, 12); await top(); });
await step('pathways', async () => { await go('/pathways', 800); await cap(W, 'Pathways: Cloud Operations live, Cybersecurity in preparation; domains with blueprint weights (R1.2, R3.1, R3.4)'); await wait(2500); await scroll(1800, 6); });

const L = 'As a learner · your account';
await card('1 · Practising', ['Dashboard, guided practice with feedback after each item, every item format', 'PRD §5 configuration · §6 attempt workspace · §7 formats · §8 scoring'], 3800);
await step('dashboard', async () => { await go('/dashboard', 800); await cap(L, 'Learner dashboard: score against a 70% target, trend, recent attempts, assigned work, where to focus (R9.2, R9.4)'); await wait(2500); await scroll(2200, 8); await top(); });
await step('practice setup', async () => {
  await go('/practice', 800); await cap(L, 'Build a practice set: domain, difficulty, item pool (unseen, incorrect, bookmarked), length (R5.5, R5.6)'); await wait(1800);
  await click(page.locator('button[role=combobox]').nth(2)); await wait(1200); await page.keyboard.press('Escape'); await wait(500);
  await click(page.locator('button[role=combobox]').nth(3)); await wait(800); const five = page.getByRole('option', { name: /^5 items$/ }); if (await five.count()) await click(five); else await page.keyboard.press('Escape'); await wait(800);
  await click(B(/Start practice/i)); await page.waitForURL(/\/attempt\//, { timeout: 30000 }); await page.waitForLoadState('networkidle').catch(() => {}); await wait(2000);
});
await step('practice items', async () => {
  for (let i = 0; i < 5; i++) { try {
    const kind = await answer(i, { eliminate: i === 0, who: L }).catch(() => 'unknown');
    await cap(L, `Item ${i + 1}: ${kind}, with its evidence block; answers are saved as you go (R6.7, R7.x)`); await wait(1200);
    if (i === 1) { await cap(L, 'Bookmark the item (R6.1)'); await click(B('Bookmark')); await wait(1300); }
    if (i === 2) { await cap(L, 'A private note, saved with the attempt and visible to an assigned instructor (R6.2, R6.6)'); await click(B('Note')); await wait(800); const ta = page.locator('textarea').first(); if (await ta.count()) { await ta.click(); await page.keyboard.type('Recheck the headroom formula.', { delay: 35 }); await wait(600); const sv = page.getByRole('button', { name: /^Save/ }).first(); if (await sv.count()) await click(sv); } await wait(1200); }
    if (i === 3) {
      await cap(L, 'Report an issue with the item: it goes to the staff feedback queue (R6.5, R15.1)'); await click(B('Report issue')); await wait(900);
      const dlg = page.locator('[role=dialog]').last();
      const reason = dlg.locator('button[role=combobox]').first(); if (await reason.count()) { await click(reason); await wait(600); const amb = page.getByRole('option', { name: /Ambiguous/i }); if (await amb.count()) await click(amb); await wait(500); }
      await dlg.locator('textarea').first().click(); await page.keyboard.type('Two of the options look equally valid.', { delay: 30 }); await wait(500);
      await click(dlg.getByRole('button', { name: /Send report/i })); await wait(2200);
      const x = dlg.getByRole('button', { name: /close/i }).first(); if (await x.count()) await x.click().catch(() => {}); else await page.keyboard.press('Escape');
      await page.locator('[role=dialog]').first().waitFor({ state: 'hidden', timeout: 5000 }).catch(async () => { await page.keyboard.press('Escape'); });
      await wait(800);
    }
    await cap(L, 'Check answer: guided practice gives feedback after each item, scored on the server (R5.1, R8.7)'); if (await B('Check answer').isEnabled()) { await click(B('Check answer')); await wait(3000); } else console.log('item', i + 1, 'not answered:', kind);
    } catch (e) { console.log('item', i + 1, e.message.split('\n')[0].slice(0, 120)); }
    if (i < 4) { await click(B(/^Next$/)); await wait(1800); }
  }
});
await step('practice submit + review', async () => {
  await cap(L, 'Submit the set'); await click(B(/^Submit$/)); await wait(1200);
  const confirm = page.locator('[role=alertdialog] button, [role=dialog] button', { hasText: /submit/i }).last(); if (await confirm.count()) await click(confirm);
  await page.waitForLoadState('networkidle').catch(() => {}); await wait(3000);
  await cap(L, 'Review: points per item, the correct response and the explanation, by domain and reasoning skill (R6.10, R9.1, R9.2)'); await wait(2500); await scroll(3000, 10); await top();
});

await card('2 · A timed simulation', ['Versions and scoring frozen at the start, feedback only after submission', 'PRD §5 simulation · §6 timer and navigation'], 3500);
await step('simulation', async () => {
  await go('/simulation', 800); await cap(L, 'Simulation: 20 items across the blueprint, 30 minutes, feedback withheld, versions frozen (R5.2, R5.8)'); await wait(3000); await scroll(1200, 4);
  await click(B(/Begin simulation/i)); await wait(1500); const sn = page.getByRole('button', { name: /Start now/i }); if (await sn.count()) { await cap(L, 'Confirm: the clock starts at once'); await wait(1200); await click(sn); } await page.waitForURL(/\/attempt\//, { timeout: 30000 }); await page.waitForLoadState('networkidle').catch(() => {}); await wait(2500);
  await cap(L, 'The clock runs; no "Check answer" here, only answers and navigation (R5.9, R6.9)'); await wait(2000);
  for (let i = 0; i < 3; i++) { await answer(i + 1).catch(() => {}); await wait(1000); await click(B(/^Next$/)); await wait(1500); }
  await cap(L, 'The item navigator shows what is answered; jump to any item'); const nav = page.getByRole('button', { name: /^Item 7,/ }); if (await nav.count()) { await click(nav); await wait(1500); }
  await cap(L, 'Submit early: unanswered items score zero'); await click(B(/^Submit$/)); await wait(1200);
  const confirm = page.locator('[role=alertdialog] button, [role=dialog] button', { hasText: /submit/i }).last(); if (await confirm.count()) await click(confirm);
  await page.waitForLoadState('networkidle').catch(() => {}); await wait(3500);
  await cap(L, 'Simulation result, reviewable exactly as sat (R6.11, R9.6)'); await scroll(2500, 8); await top();
});
await step('dashboard after', async () => { await go('/dashboard', 800); await cap(L, 'The dashboard now counts the submitted attempts, with the score trend and weakest domains'); await wait(2500); await scroll(1800, 6); });

const S = 'Staff · administrator';
await card('3 · Staff workspace', ['Item library and authoring, people and access, cohorts and assignments, feedback triage', 'PRD §12 instructors · §13 authoring · §14 administration · §15 quality'], 3800);
await step('staff overview', async () => { await go('/staff', 800); await cap(S, 'Overview: submissions, average score, enrolled learners, open feedback, weakest domains (R12.5, R15.4)'); await wait(2500); await scroll(1800, 6); await top(); });
await step('item library', async () => { await go('/staff/items', 1000); await cap(S, 'Item library: 18 items in many formats, each with a version, status and pool (R7, R13.8, R11.1)'); await wait(2500); await scroll(2000, 7); });
await step('item editor', async () => { await go('/staff/items', 800); await click(page.locator('a[href^="/staff/items/"]', { hasText: /Order the failover runbook/ }).first()); await page.waitForLoadState('networkidle').catch(() => {}); await wait(1800); await cap(S, 'Editing a published item: published versions are frozen for attempts already taken (R13.9, R8.9)'); await wait(2500); await scroll(3000, 10); });
await step('new item', async () => { await go('/staff/items/new', 1000); await cap(S, 'Author a new item: classification, format, linked scenario, evidence, answer key and scoring policy (R13.1, R13.6)'); await wait(2500);
  const fmt = page.locator('button[role=combobox]').filter({ hasText: /Single answer/ }).first(); if (await fmt.count()) { await click(fmt); await wait(1800); await page.keyboard.press('Escape'); }
  await scroll(3200, 11); });
await step('people & access', async () => { await go('/staff/people', 1000); await cap(S, 'People & access: grant a plan or indefinite access, create cohorts, enrol learners, entitlements, plans (R4.8, R14.2, R14.4, R14.5)'); await wait(2500); await scroll(2600, 9); });
await step('cohort', async () => { await go('/staff', 800); await click(page.locator('a[href^="/staff/cohorts/"]').first()); await page.waitForLoadState('networkidle').catch(() => {}); await wait(1800); await cap(S, 'A cohort: its learners and averages, assignments with due dates, and a form to create one (R12.3, R12.4)'); await wait(2500); await scroll(2200, 8); });
await step('feedback queue', async () => { await go('/staff/feedback', 1000); await cap(S, 'Feedback triage: the issue reported during practice is here; flagging never changes an answer key automatically (R15.1, R15.3)'); await wait(3500); await scroll(1200, 4); });

await card('What this video showed', ['Public pages → dashboard → guided practice (5 formats, eliminate, bookmark, note, report, feedback) →', 'timed simulation → staff: item library, versioned editor, new item, people & access, cohorts, feedback queue', 'Not shown: separate learner-only and instructor-only accounts (one sign-in was used), payments'], 7000);
const vid = page.video(); await ctx.close();
console.log(log.join('\n')); console.log('VIDEO', await vid.path());
