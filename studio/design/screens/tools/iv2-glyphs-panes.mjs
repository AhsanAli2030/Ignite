// Cinder must never cover a glyph. Drives the whole interview and, every 120ms while Cinder rests, compares its body (the hit box)
// with the client rects of every visible text node. node ivtools/iv2-glyphs.mjs   (run from the scratchpad)
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const out = 'shot/iv2-glyphs-panes'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); let fails = 0; const errs = [];
const CASES = [
  { name: '1440', w: 1440, h: 900 }, { name: '1280', w: 1280, h: 800, theme: 'light', view: 'technical' },
  { name: '1100', w: 1100, h: 760 }, { name: '940', w: 940, h: 760 },
  { name: '1440-convo-folded', w: 1440, h: 900, panes: { chat: { fold: 'a' } } },
  { name: '1440-map-folded', w: 1440, h: 900, panes: { iv2: { fold: 'b' } } },
  { name: '1440-brief-folded', w: 1440, h: 900, panes: { iv2: { fold: 'a' } } },
  { name: '1440-convo-map-folded', w: 1440, h: 900, panes: { chat: { fold: 'a' }, iv2: { fold: 'b' } } },
  { name: '1440-wide-brief', w: 1440, h: 900, panes: { chat: { w: 340 }, iv2: { w: 640 } } },
  { name: '390-brief', w: 390, h: 844, phone: 'brief' }, { name: '390-map', w: 390, h: 844, phone: 'map' },
];
for (const c of CASES) {
  const ctx = await b.newContext({ viewport: { width: c.w, height: c.h }, ...(c.w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript(([t, v, panes]) => { localStorage.clear(); localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); for (const k in panes) localStorage.setItem('studio-screens-pane-' + k, JSON.stringify(panes[k])); }, [c.theme || 'dark', c.view || 'simple', c.panes || {}]);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(c.name + ' ' + e.message));
  await p.goto('file://' + path.resolve('screens/interview-v2.html'), { waitUntil: 'load' }); await p.waitForTimeout(400);
  if (c.phone) { await p.locator('[data-tab-btn="panel"]').click(); await p.locator(`[data-iv2-tab="${c.phone}"]`).click(); }
  await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  const seen = new Map(); let rests = 0, shot = 0;
  const sample = async () => {
    const r = await p.evaluate(() => {
      const s = window.__iv2.cinder.state(); if (s.mode !== 'rest' || !s.shown) return null;
      const hit = document.querySelector('.k-cinder-live__hit').getBoundingClientRect(), box = { l: hit.left + 2, t: hit.top + 2, r: hit.right - 2, b: hit.bottom - 1 };
      const skip = (el) => el.closest('.k-cinder-layer, .s-review, .k-sr') || getComputedStyle(el).visibility === 'hidden' || +getComputedStyle(el).opacity === 0;
      const hits = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const rg = document.createRange();
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!/\S/.test(n.data) || !n.parentElement || skip(n.parentElement)) continue;
        let el = n.parentElement, hidden = false; for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || +cs.opacity === 0) { hidden = true; break; } } if (hidden) continue;
        let cl = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 };   // what the ancestors clip away is not on screen
        for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = e.getBoundingClientRect(); cl = { l: Math.max(cl.l, q.left), t: Math.max(cl.t, q.top), r: Math.min(cl.r, q.right), b: Math.min(cl.b, q.bottom) }; } }
        rg.selectNodeContents(n);
        for (const q0 of rg.getClientRects()) { const q = { left: Math.max(q0.left, cl.l), right: Math.min(q0.right, cl.r), top: Math.max(q0.top, cl.t), bottom: Math.min(q0.bottom, cl.b) };
          if (q.right - q.left > 0 && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 1 && Math.min(box.b, q.bottom - 2) - Math.max(box.t, q.top + 2) > 1) hits.push(n.data.trim().slice(0, 40)); }
      }
      const pe = s.perch; return { hits, perch: pe ? (pe.dataset.node || pe.dataset.badge || pe.className.split(' ').slice(-1)[0]) : '' };
    });
    if (!r) return; rests++;
    for (const t of r.hits) { const k = r.perch + ' | ' + t; if (!seen.has(k)) { seen.set(k, 1); if (shot++ < 3) await p.screenshot({ path: `${out}/${c.name}-${shot}.png` }); } }
  };
  const run = async (ms) => { for (let t = 0; t < ms; t += 120) { await sample(); await p.waitForTimeout(120); } };
  await run(3500);
  for (const k of ['1', '2', '3']) { await p.keyboard.press(k); await run(6500); }
  await run(2000);
  await p.screenshot({ path: `${out}/${c.name}-end.png` });
  if (seen.size) { fails++; console.log('FAIL', c.name, 'rests', rests, [...seen.keys()]); } else console.log('PASS', c.name, 'rests sampled', rests);
  await ctx.close();
}
console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors', fails ? fails + ' cases fail' : 'all clear'); await b.close();
