// Every plan screen at 1440, 1280, 1100 (dark, light, Technical), the conversation folded, and phones. node plantools/sweep.mjs [filter]
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const out = 'shot/plan-sweep'; fs.mkdirSync(out, { recursive: true });
const FILES = ['planning.html', 'plan-ready.html', 'technical-plan.html', 'site-plan.html'], only = process.argv[2];
const SIZES = [[1440, 900], [1280, 800], [1100, 760]], errs = [];
const b = await chromium.launch();
async function shot(file, w, h, theme, view, extra = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript(([t, v, fold]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); localStorage.removeItem('studio-screens-pane-chat'); localStorage.removeItem('studio-screens-pane-tplan'); if (fold) localStorage.setItem('studio-screens-pane-chat', '{"fold":"a"}'); }, [theme, view, !!extra.fold]);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(file + ' ' + w + ' ' + e.message)); p.on('console', m => m.type() === 'error' && errs.push(file + ' ' + m.text()));
  await p.goto('file://' + path.resolve('screens', file), { waitUntil: 'networkidle' });
  await p.waitForTimeout(file === 'planning.html' ? (extra.at || 16000) : 1800);
  if (extra.panel) { await p.click('[data-tab-btn="panel"]'); await p.waitForTimeout(500); }
  const name = `${path.basename(file, '.html')}-${w}-${theme}-${view}${extra.fold ? '-fold' : ''}${extra.panel ? '-panel' : ''}${extra.at ? '-t' + extra.at : ''}.png`;
  await p.screenshot({ path: `${out}/${name}` }); await ctx.close();
}
const jobs = [];
for (const f of FILES) {
  if (only && !f.includes(only)) continue;
  for (const [w, h] of SIZES) jobs.push([f, w, h, 'dark', f === 'technical-plan.html' ? 'technical' : 'simple']);
  jobs.push([f, 1440, 900, 'light', f === 'technical-plan.html' ? 'technical' : 'simple']);
  if (f !== 'technical-plan.html') jobs.push([f, 1440, 900, 'dark', 'technical']);
  jobs.push([f, 1440, 900, 'dark', f === 'technical-plan.html' ? 'technical' : 'simple', { fold: true }]);
  jobs.push([f, 390, 844, 'dark', 'simple']); jobs.push([f, 390, 844, 'dark', 'simple', { panel: true }]);
}
if (!only || only === 'planning') { jobs.push(['planning.html', 1100, 760, 'dark', 'simple', { at: 5000 }]); jobs.push(['planning.html', 1440, 900, 'light', 'simple', { at: 7000 }]); }
for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(j => shot(...j)));
console.log(jobs.length, 'shots', errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors'); await b.close();
