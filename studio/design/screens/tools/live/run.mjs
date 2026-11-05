// Drives live.html: send a change and watch it land (Cinder's perch and mood at each moment, and whether it covers any glyph),
// then compare, undo, versions + restore, the page picker by keyboard, device toggles, Follow Studio off, stop.
// node live-tests2/run.mjs [w] [h] [theme] [view] [fold]
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const [w = 1440, h = 900, theme = 'dark', view = 'simple', fold = ''] = process.argv.slice(2);
const out = 'shot/live-run', tag = `${w}-${theme}-${view}${fold ? '-fold' : ''}`; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +w, height: +h } });
await ctx.addInitScript(([t, v, f]) => { localStorage.clear(); localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); if (f) localStorage.setItem('studio-screens-pane-chat', '{"fold":"a"}'); }, [theme, view, fold]);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto('file://' + path.resolve('screens/live.html'), { waitUntil: 'networkidle' }); await p.waitForTimeout(900);
const shot = async n => p.screenshot({ path: `${out}/${tag}-${n}.png` });
const cover = () => p.evaluate(() => {
  const c = window.__live.cinder(); if (!c) return 'no cinder'; const s = c.state(); if (s.mode !== 'rest' || !s.shown) return null;
  const hit = document.querySelector('.k-cinder-live__hit').getBoundingClientRect(), box = { l: hit.left + 2, t: hit.top + 2, r: hit.right - 2, b: hit.bottom - 1 };
  const skip = el => el.closest('.k-cinder-layer, .s-review, .k-sr') || getComputedStyle(el).visibility === 'hidden';
  const hits = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const rg = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!/\S/.test(n.data) || !n.parentElement || skip(n.parentElement)) continue;
    let hidden = false; for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || +cs.opacity === 0) { hidden = true; break; } } if (hidden) continue;
    let cl = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 };
    for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = e.getBoundingClientRect(); cl = { l: Math.max(cl.l, q.left), t: Math.max(cl.t, q.top), r: Math.min(cl.r, q.right), b: Math.min(cl.b, q.bottom) }; } }
    rg.selectNodeContents(n);
    for (const q0 of rg.getClientRects()) { const q = { left: Math.max(q0.left, cl.l), right: Math.min(q0.right, cl.r), top: Math.max(q0.top, cl.t), bottom: Math.min(q0.bottom, cl.b) };
      if (q.right - q.left > 0 && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 1 && Math.min(box.b, q.bottom - 2) - Math.max(box.t, q.top + 2) > 1) hits.push(n.data.trim().slice(0, 30)); }
  }
  return hits.length ? hits : null;
});
const st = () => p.evaluate(() => { const c = window.__live.cinder(), s = c ? c.state() : {}; const pe = s.perch;
  return { frame: document.querySelector('.s-live-frame').dataset.state, cards: [...document.querySelectorAll('.k-change')].map(c => c.dataset.n + ':' + c.dataset.state + (c.dataset.latest === 'true' ? '*' : '')).join(' '),
    page: document.querySelector('.k-deviceframe__page-name').textContent, cinder: s.mood + '@' + (pe ? (pe.className.split(' ')[0]) : '-') + (s.shown ? '' : '(hidden)') + ' ' + s.mode }; });
const seen = new Set(); let samples = 0;
const watch = async (ms) => { for (let t = 0; t < ms; t += 120) { const r = await cover(); samples++; if (r && r !== 'no cinder') { const k = JSON.stringify(r); if (!seen.has(k)) { seen.add(k); await shot('cover-' + seen.size); console.log('COVER', r, await st()); } } await p.waitForTimeout(120); } };
console.log('load', await st()); await shot('0-load'); await watch(1500);
// send from another page, so Follow brings the preview back to Today
await p.click('.k-deviceframe__page'); await p.waitForTimeout(250); await shot('1-menu');
await p.click('.k-menu__item[data-page="patients"]'); await p.waitForTimeout(300);
await p.fill('.k-composer__input', 'Put a Book appointment button at the top of Today');
await p.focus('.k-composer__input'); await p.keyboard.press('Enter');
const marks = [[400, '2-sent'], [1000, '3-thinking'], [2200, '4-reading'], [3400, '5-editing'], [5200, '6-shown'], [7200, '7-checking'], [8800, '8-landing'], [10500, '9-landed'], [12500, '10-home']]; let last = 0;
for (const [ms, n] of marks) { await watch(ms - last); last = ms; await shot(n); console.log(n, await st()); }
// open the latest turn's disclosure: the why and the steps
await p.click('.s-thread > .s-live-turn:last-child .k-msg__done'); await p.waitForTimeout(400); await shot('11-thought');
await p.click('.s-thread > .s-live-turn:last-child .k-msg__done'); await p.waitForTimeout(300);
await p.click('.s-thread > .s-live-turn:last-child .k-change__compare'); await p.waitForTimeout(400); await shot('12-compare'); console.log('compare', await st());
await p.keyboard.press('Escape'); await p.waitForTimeout(200);
await p.click('.s-thread > .s-live-turn:last-child .k-change__undo'); await p.waitForTimeout(400); await shot('13-undoing'); await watch(1400); await shot('14-undone'); console.log('undone', await st());
// versions, restore
await p.click('[data-ver-trigger]'); await p.waitForTimeout(400); await shot('15-versions');
const rows = await p.locator('.k-versions__restore').count(); console.log('restorable rows', rows);
if (rows) { await p.locator('.k-versions__row:has(.k-versions__restore)').first().hover(); await p.waitForTimeout(250); await p.locator('.k-versions__restore').first().click(); await p.waitForTimeout(400); await shot('16-dialog'); await p.click('[data-act="dlg-ok"]'); await watch(1500); await shot('17-restored'); console.log('restored', await st()); }
// keyboard: picker
await p.focus('.k-deviceframe__page'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await shot('18-picker-kb');
await p.keyboard.press('Enter'); await p.waitForTimeout(300); console.log('picked by keys', await st());
// device sizes by arrows
await p.focus('.s-live-frame [data-dev="desktop"]'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200); await shot('19-tablet'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200); await shot('20-phone');
console.log('device', await p.evaluate(() => document.querySelector('.s-live-frame').dataset.device));
await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(100);
// Follow off, then a change on Today while looking at Invoices: Cinder works on the card
await p.click('.k-deviceframe__switch'); await p.click('.k-deviceframe__page'); await p.click('.k-menu__item[data-page="invoices"]'); await p.waitForTimeout(300);
await p.fill('.k-composer__input', 'Show the next free slot on Today'); await p.keyboard.press('Enter');
for (const [ms, n] of [[2600, '21-nofollow'], [5200, '22-nofollow-mid']]) { await watch(ms - (n === '21-nofollow' ? 0 : 2600)); await shot(n); console.log(n, await st()); }
await p.keyboard.press('Escape'); await watch(1500); await shot('23-stopped'); console.log('stopped', await st());
console.log('glyph samples', samples, seen.size ? 'COVERED ' + seen.size : 'never covered');
console.log('errors', JSON.stringify(errs)); await b.close();
