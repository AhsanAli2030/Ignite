// Cinder must never cover a glyph: every 120ms while it rests, compare its body with the client rects of every visible text node.
// node plantools/glyphs.mjs   (from the scratchpad). Cases: the planning run at three sizes, a change on plan-ready, technical-plan.
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const out = 'shot/plan-glyphs'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); let fails = 0; const errs = [];
const CASES = [
  { name: 'planning-1440', file: 'planning.html', w: 1440, h: 900, ms: 16000 },
  { name: 'planning-1280-light', file: 'planning.html', w: 1280, h: 800, theme: 'light', ms: 16000 },
  { name: 'planning-1100-tech', file: 'planning.html', w: 1100, h: 760, view: 'technical', ms: 17000 },
  { name: 'planning-fold', file: 'planning.html', w: 1440, h: 900, fold: true, ms: 16000 },
  { name: 'ready-change', file: 'plan-ready.html', w: 1440, h: 900, change: 'Show what we have taken today on Today', ms: 6000 },
  { name: 'technical-change', file: 'technical-plan.html', w: 1440, h: 900, view: 'technical', change: 'Add the insurer to invoices', ms: 6000 },
];
const only = process.argv[2];
for (const c of CASES) {
  if (only && !c.name.includes(only)) continue;
  const ctx = await b.newContext({ viewport: { width: c.w, height: c.h } });
  await ctx.addInitScript(([t, v, f]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); localStorage.removeItem('studio-screens-pane-chat'); localStorage.removeItem('studio-screens-pane-tplan'); if (f) localStorage.setItem('studio-screens-pane-chat', '{"fold":"a"}'); }, [c.theme || 'dark', c.view || 'simple', !!c.fold]);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(c.name + ' ' + e.message));
  await p.goto('file://' + path.resolve('screens', c.file), { waitUntil: 'load' });
  if (c.change) { await p.waitForTimeout(1200); await p.fill('.k-composer__input', c.change); await p.keyboard.press('Enter'); await p.mouse.move(5, 5); }
  const seen = new Map(); let rests = 0, shot = 0;
  const sample = async () => {
    const r = await p.evaluate(() => {
      const s = window.__plan.cinder.state(); if (s.mode !== 'rest' || !s.shown) return null;
      const hit = document.querySelector('.k-cinder-live__hit').getBoundingClientRect(), box = { l: hit.left + 2, t: hit.top + 2, r: hit.right - 2, b: hit.bottom - 1 };
      const skip = (el) => el.closest('.k-cinder-layer, .s-review, .k-sr') || getComputedStyle(el).visibility === 'hidden';
      const hits = []; const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const rg = document.createRange();
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!/\S/.test(n.data) || !n.parentElement || skip(n.parentElement)) continue;
        let el = n.parentElement, hidden = false; for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || +cs.opacity < 0.05) { hidden = true; break; } } if (hidden) continue;
        let cl = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 };
        for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = e.getBoundingClientRect(); cl = { l: Math.max(cl.l, q.left), t: Math.max(cl.t, q.top), r: Math.min(cl.r, q.right), b: Math.min(cl.b, q.bottom) }; } }
        rg.selectNodeContents(n);
        for (const q0 of rg.getClientRects()) { const q = { left: Math.max(q0.left, cl.l), right: Math.min(q0.right, cl.r), top: Math.max(q0.top, cl.t), bottom: Math.min(q0.bottom, cl.b) };
          if (q.right - q.left > 0 && Math.min(box.r, q.right) - Math.max(box.l, q.left) > 1 && Math.min(box.b, q.bottom - 2) - Math.max(box.t, q.top + 2) > 1) hits.push(n.data.trim().slice(0, 40)); }
      }
      const pe = s.perch; return { hits, perch: pe ? (pe.dataset.key || pe.className.split(' ').slice(-1)[0]) : '' };
    });
    if (!r) return; rests++;
    for (const t of r.hits) { const k = r.perch + ' | ' + t; if (!seen.has(k)) { seen.set(k, 1); if (shot++ < 3) await p.screenshot({ path: `${out}/${c.name}-${shot}.png` }); } }
  };
  for (let t = 0; t < c.ms; t += 120) { await sample(); await p.waitForTimeout(120); }
  await p.screenshot({ path: `${out}/${c.name}-end.png` });
  if (seen.size) { fails++; console.log('FAIL', c.name, 'rests', rests, [...seen.keys()]); } else console.log('PASS', c.name, 'rests sampled', rests);
  await ctx.close();
}
console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors', fails ? fails + ' cases fail' : 'all clear'); await b.close();
