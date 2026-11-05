// Film the planning run: node plantools/run.mjs [--w=1440 --h=900 --theme=dark --view=simple --at=1,3,6,10,16] (from the scratchpad)
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const w = +(args.w || 1440), h = +(args.h || 900), out = 'shot/plan-run'; fs.mkdirSync(out, { recursive: true });
const at = String(args.at || '0.4,1.6,3,5,8,11,13.5,17').split(',').map(Number);
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: w, height: h } });
await ctx.addInitScript(([t, v, fold]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); localStorage.removeItem('studio-screens-pane-chat'); if (fold) localStorage.setItem('studio-screens-pane-chat', '{"fold":"a"}'); }, [args.theme || 'dark', args.view || 'simple', !!args.fold]);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const t0 = Date.now(); await p.goto('file://' + path.resolve('screens', args.file || 'planning.html'), { waitUntil: 'load' });
for (const t of at) { const wait = t * 1000 - (Date.now() - t0); if (wait > 0) await p.waitForTimeout(wait); await p.screenshot({ path: `${out}/${w}-${args.theme || 'dark'}-${args.view || 'simple'}-t${t}.png` }); }
console.log(errs); const st = await p.evaluate(() => window.__plan && ({ head: document.querySelector('.s-plan-state').dataset.state, card: !!document.querySelector('.k-approval[data-state="waiting"][data-kind="plan"]'), states: window.__plan.map.states() }));
console.log(JSON.stringify(st), errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors'); await b.close();
