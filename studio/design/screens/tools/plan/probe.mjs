import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const [file, w = 1440, h = 900] = process.argv.slice(2);
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +w, height: +h } });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + path.resolve('screens', file || 'plan-ready.html'), { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
console.log(JSON.stringify(await p.evaluate(() => { const g = window.__plan.map.grid; return { HH: g.HH, NW: g.NW, NH: g.NH, G: g.G, CW: g.CW, z: g.z, y0: g.y0, top: g.top, orient: window.__plan.map.orient(), density: document.querySelector('.s-fm-board').dataset.density,
  names: [...document.querySelectorAll('.s-fm-lane__name')].map(n => [n.textContent, n.offsetWidth, n.offsetHeight]) }; })), errs);
await b.close();
