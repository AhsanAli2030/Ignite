// Cinder must never cover a glyph on Home. Every 120ms while Cinder rests, compare its body with every visible text node.
// node hometools/glyphs.mjs   (run from the scratchpad; adapted from ivtools/iv2-glyphs.mjs)
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const out = 'shot/home-glyphs'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); let fails = 0; const errs = [];
const CASES = [
  { f: 'home.html', name: 'home-1440', w: 1440, h: 900 }, { f: 'home.html', name: 'home-1280', w: 1280, h: 800, theme: 'light', view: 'technical' },
  { f: 'home.html', name: 'home-1100', w: 1100, h: 760 }, { f: 'home.html', name: 'home-820', w: 820, h: 900 }, { f: 'home.html', name: 'home-390', w: 390, h: 844 },
  { f: 'home-first.html', name: 'first-1440', w: 1440, h: 900 }, { f: 'home-first.html', name: 'first-1100', w: 1100, h: 760, view: 'technical' }, { f: 'home-first.html', name: 'first-390', w: 390, h: 844 },
];
for (const c of CASES) {
  const ctx = await b.newContext({ viewport: { width: c.w, height: c.h }, ...(c.w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript(([t, v]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); }, [c.theme || 'dark', c.view || 'simple']);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(c.name + ' ' + e.message));
  await p.goto('file://' + path.resolve('screens', c.f), { waitUntil: 'load' }); await p.waitForTimeout(300);
  const seen = new Map(); let rests = 0, shot = 0;
  const sample = async () => {
    const r = await p.evaluate(() => {
      const s = Kiln.cinder.live().state(); if (s.mode !== 'rest' || !s.shown) return null;
      const hit = document.querySelector('.k-cinder-live__hit').getBoundingClientRect(), box = { l: hit.left + 2, t: hit.top + 2, r: hit.right - 2, b: hit.bottom - 1 };
      const skip = (el) => el.closest('.k-cinder-layer, .s-review, .k-sr, .k-ptile__mini') || getComputedStyle(el).visibility === 'hidden' || +getComputedStyle(el).opacity === 0;
      const hits = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const rg = document.createRange();
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!/\S/.test(n.data) || !n.parentElement || skip(n.parentElement)) continue;
        let el = n.parentElement, hidden = false; for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || +cs.opacity === 0) { hidden = true; break; } } if (hidden) continue;
        let cl = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 };
        for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = e.getBoundingClientRect(); cl = { l: Math.max(cl.l, q.left), t: Math.max(cl.t, q.top), r: Math.min(cl.r, q.right), b: Math.min(cl.b, q.bottom) }; } }
        rg.selectNodeContents(n);
        for (const q0 of rg.getClientRects()) { const q = { left: Math.max(q0.left, cl.l), right: Math.min(q0.right, cl.r), top: Math.max(q0.top, cl.t), bottom: Math.min(q0.bottom, cl.b) };
          if (q.right - q.left > 0 && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 1 && Math.min(box.b, q.bottom - 2) - Math.max(box.t, q.top + 2) > 1) hits.push(n.data.trim().slice(0, 40)); }
      }
      /* controls too: Cinder never sits on a button */
      document.querySelectorAll('button, a, textarea').forEach((el) => { if (el.closest('.k-cinder-layer, .s-review') || el.closest('.k-ptile') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return; const q = el.getBoundingClientRect(); if (q.width && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 2 && Math.min(box.b, q.bottom) - Math.max(box.t, q.top) > 2 && !el.matches('textarea')) hits.push('control: ' + (el.getAttribute('aria-label') || el.textContent.trim().slice(0, 20))); });
      const pe = s.perch; return { hits, perch: pe ? (pe.closest('.k-composer') ? 'composer' : 'tile') : '' };
    });
    if (!r) return; rests++;
    for (const t of r.hits) { const k = r.perch + ' | ' + t; if (!seen.has(k)) { seen.set(k, 1); if (shot++ < 3) await p.screenshot({ path: `${out}/${c.name}-${shot}.png` }); } }
  };
  const run = async (ms) => { for (let t = 0; t < ms; t += 120) { await sample(); await p.waitForTimeout(120); } };
  await run(3500);
  const ta = p.locator('.k-composer__input');
  if (c.f === 'home-first.html') { await p.locator('.k-hstart__ideas .k-ptile').first().click(); await run(2500); await ta.fill(''); }
  await ta.pressSequentially('Rotas for a dental practice with three dentists and a hygienist', { delay: 25 }); await run(3000);
  await ta.fill(''); await ta.dispatchEvent('input'); await p.evaluate(() => document.activeElement.blur()); await run(5000);
  await p.screenshot({ path: `${out}/${c.name}-end.png` });
  if (seen.size) { fails++; console.log('FAIL', c.name, 'rests', rests, [...seen.keys()]); } else console.log('PASS', c.name, 'rests sampled', rests);
  await ctx.close();
}
console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors', fails ? fails + ' cases fail' : 'all clear'); await b.close();
