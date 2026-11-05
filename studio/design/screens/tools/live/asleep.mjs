// asleep.html: Cinder asleep on the sleeping preview at first paint (no hop), Wake it, the app comes back, Cinder goes home.
// Then: asleep again (reload), send a message: it wakes first, then the change runs. node live-tests2/asleep.mjs [w] [h] [theme] [view] [fold]
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const [w = 1440, h = 900, theme = 'dark', view = 'simple', fold = ''] = process.argv.slice(2);
const out = 'shot/live-asleep', tag = `${w}-${theme}-${view}${fold ? '-fold' : ''}`; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +w, height: +h } });
await ctx.addInitScript(([t, v, f]) => { localStorage.clear(); localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); if (f) localStorage.setItem('studio-screens-pane-chat', '{"fold":"a"}'); }, [theme, view, fold]);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const st = () => p.evaluate(() => { const c = window.__live.cinder(), s = c ? c.state() : {}; const pe = s.perch;
  return { frame: document.querySelector('.s-live-frame').dataset.state, cinder: s.mood + '@' + (pe ? pe.className.split(' ')[0] : '-') + (s.shown ? '' : '(hidden)') + ' ' + s.mode + ' ' + s.x + ',' + s.y, busy: document.querySelector('[data-act="wake"]')?.getAttribute('aria-busy') }; });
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
await p.goto('file://' + path.resolve('screens/asleep.html'), { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(30); console.log('first paint', await st());
await p.waitForTimeout(1500); console.log('settled', await st(), 'covers', JSON.stringify(await cover())); await p.screenshot({ path: `${out}/${tag}-0.png` });
await p.click('[data-act="wake"]');
for (const [ms, n] of [[150, '1-pressed'], [700, '2-waking'], [1600, '3-answering'], [2000, '4-hop'], [3200, '5-home']]) { await p.waitForTimeout(ms - (globalThis.l || 0)); globalThis.l = ms; await p.screenshot({ path: `${out}/${tag}-${n}.png` }); console.log(n, await st(), 'covers', JSON.stringify(await cover())); }
await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(800); globalThis.l = 0;
await p.fill('.k-composer__input', 'Put a Book appointment button at the top of Today'); await p.keyboard.press('Enter');
for (const [ms, n] of [[800, '6-send-waking'], [2400, '7-woke-running'], [6000, '8-running']]) { await p.waitForTimeout(ms - (globalThis.l || 0)); globalThis.l = ms; await p.screenshot({ path: `${out}/${tag}-${n}.png` }); console.log(n, await st()); }
console.log('errors', JSON.stringify(errs)); await b.close();
