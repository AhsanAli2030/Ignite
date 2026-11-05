// Home's interactions, scripted: node hometools/interact.mjs   (run from the scratchpad)
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const OUT = 'shot/home-interact'; fs.mkdirSync(OUT, { recursive: true });
const url = (f) => 'file://' + path.resolve('screens', f);
const b = await chromium.launch(); let fails = 0; const errs = [];
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
async function page(f, o = {}) {
  const ctx = await b.newContext({ viewport: { width: o.w || 1440, height: o.h || 900 } });
  await ctx.addInitScript(([t, v]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); }, [o.theme || 'dark', o.view || 'simple']);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(f + ': ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(f + ' console: ' + m.text()));
  await p.goto(url(f), { waitUntil: 'networkidle' }); await p.waitForTimeout(o.wait ?? 400);
  return p;
}
const perch = (p) => p.evaluate(() => { const s = Kiln.cinder.live().state(); return { perch: s.perch ? (s.perch.closest('.k-composer') ? 'composer' : s.perch.closest('.k-ptile') ? 'tile:' + s.perch.closest('.k-ptile').querySelector('.k-ptile__name').textContent : s.perch.className) : null, mood: s.mood, mode: s.mode }; });

/* ---------- home.html ---------- */
let p = await page('home.html');
ok(await p.evaluate(() => document.activeElement.matches('.k-composer__input')), 'composer is focused on load');
await p.waitForTimeout(2600);
let c = await perch(p); ok(c.perch === 'tile:Harbour Clinics' && c.mood === 'working', 'Cinder works on the building tile: ' + JSON.stringify(c));
ok(await p.locator('.k-ptile[data-state="building"]').count() === 1, 'one tile has heat');
ok(await p.locator('.k-ptile__glow').count() === 1, 'one glow on the page');
await p.screenshot({ path: `${OUT}/home-load.png` });

await p.locator('.s-home-new .k-composer__input').pressSequentially('A rota for a dental practice', { delay: 20 });
ok(!(await p.locator('.s-home-new .k-send').isDisabled()), 'Start enables with text');
await p.waitForTimeout(1600);
c = await perch(p); ok(c.perch === 'composer', 'Cinder comes to the composer while typing: ' + JSON.stringify(c));
await p.screenshot({ path: `${OUT}/home-typing.png` });
await p.locator('.s-home-new .k-composer__input').fill('');
await p.locator('.s-home-new .k-composer__input').dispatchEvent('input');
await p.mouse.click(1300, 820);   // leave the composer
await p.waitForTimeout(4200);
c = await perch(p); ok(c.perch === 'tile:Harbour Clinics', 'Cinder goes back to work once the composer is left empty: ' + JSON.stringify(c));
ok(await p.locator('.s-home-new .k-send').isDisabled(), 'Start disables when empty');

/* kind toggle */
await p.locator('.s-home-new [data-kind="site"]').click();
ok(await p.locator('.s-home-new [data-kind="site"]').getAttribute('aria-pressed') === 'true', 'Website toggles on');
ok(!(await p.locator('.k-hstart__depth').isVisible()), 'depth hidden in Simple');

/* archived */
const more = p.locator('.k-plist__more');
ok(await p.locator('#s-home-archived').isHidden(), 'archived rows hidden at first');
await more.click(); ok(await p.locator('#s-home-archived').isVisible() && await more.getAttribute('aria-expanded') === 'true', 'Archived opens the rows');
await p.screenshot({ path: `${OUT}/home-archived.png`, fullPage: false });
await more.click(); ok(await p.locator('#s-home-archived').isHidden(), 'Archived closes the rows');

/* hover a tile: next action brightens */
await p.locator('.k-ptile', { hasText: 'Marrow' }).hover(); await p.waitForTimeout(300);
await p.screenshot({ path: `${OUT}/home-hover.png`, clip: { x: 840, y: 240, width: 560, height: 300 } });

/* every tile opens the right workspace */
const WANT = { 'Harbour Clinics': 'building.html', 'Northfield School of Architecture': 'interview-v2.html', 'Marrow & Grain': 'site-plan.html', 'Northwind Kitchen': 'needs-help.html', 'Atelier Tejo': 'live.html', 'Tidemark': 'live.html' };
await p.close();
for (const [name, want] of Object.entries(WANT)) {
  p = await page('home.html', { wait: 600 });
  await p.locator('.k-ptile', { has: p.locator('.k-ptile__name', { hasText: name }) }).click();
  await p.waitForURL('**/' + want, { timeout: 4000 }).catch(() => {});
  ok(p.url().endsWith(want), `${name} opens ${want} (got ${p.url().split('/').pop()})`);
  await p.close();
}
/* Start: ↵ opens the interview */
p = await page('home.html', { wait: 600 });
await p.locator('.s-home-new .k-composer__input').fill('A rota for a dental practice with three dentists');
await p.locator('.s-home-new .k-composer__input').press('Enter');
await p.waitForTimeout(300); c = await perch(p); ok(c.mood === 'working', 'Cinder gets to work on Start: ' + JSON.stringify(c));
await p.waitForURL('**/interview-v2.html', { timeout: 4000 }).catch(() => {});
ok(p.url().endsWith('interview-v2.html'), 'Start opens interview-v2.html');
await p.close();

/* Technical */
p = await page('home.html', { view: 'technical', wait: 1200 });
ok(await p.locator('.k-hstart__depth').isVisible(), 'depth shows in Technical');
ok(await p.locator('.k-ptile__tech').first().isVisible(), 'slugs show in Technical');
ok(await p.locator('.k-status[data-status="BUILDING"]').getAttribute('data-tip') === 'BUILDING', 'raw status tooltip in Technical');
await p.close();
/* switching views live */
p = await page('home.html', { wait: 800 });
await p.locator('.s-home-head [data-detail="technical"]').click(); await p.waitForTimeout(200);
ok(await p.locator('.k-ptile__tech').first().isVisible(), 'Technical switch shows slugs at once');
await p.close();

/* keyboard: Tab from the composer reaches the tiles in order */
p = await page('home.html', { wait: 600 });
const seen = [];
for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); seen.push(await p.evaluate(() => { const a = document.activeElement; return a.classList.contains('k-ptile') ? a.querySelector('.k-ptile__name').textContent : a.getAttribute('aria-label') || a.textContent.trim().slice(0, 20); })); }
ok(seen.includes('Harbour Clinics') && seen.includes('Tidemark'), 'tab order: ' + seen.join(' | '));
await p.close();

/* ---------- home-first.html ---------- */
p = await page('home-first.html', { wait: 1200 });
c = await perch(p); ok(c.perch === 'composer' && c.mood === 'idle', 'first visit: Cinder sits on the composer, idle: ' + JSON.stringify(c));
await p.locator('.k-hstart__ideas .k-ptile', { hasText: 'Bakery website' }).click();
const v = await p.evaluate(() => ({ text: document.querySelector('.k-composer__input').value, kind: document.querySelector('[data-kind][aria-pressed="true"]').getAttribute('data-kind'), dis: document.querySelector('.k-send').disabled, focus: document.activeElement.className }));
ok(v.text.startsWith('A website for a neighbourhood bakery') && v.kind === 'site' && !v.dis && /composer__input/.test(v.focus), 'an idea fills the composer, sets Website, enables Start: ' + JSON.stringify(v));
await p.screenshot({ path: `${OUT}/first-idea.png` });
await p.locator('.k-send').click();
await p.waitForTimeout(300); c = await perch(p); ok(c.mood === 'working', 'first visit: Cinder gets to work on Start');
await p.waitForURL('**/interview-v2.html', { timeout: 4000 }).catch(() => {});
ok(p.url().endsWith('interview-v2.html'), 'first visit: Start opens interview-v2.html');
await p.close();

console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no page errors', fails ? fails + ' FAILED' : 'all passed'); await b.close();
