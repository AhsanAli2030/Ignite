import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => { localStorage.setItem('studio-screens-theme', 'dark'); localStorage.setItem('studio-screens-view', 'simple'); });
const p = await ctx.newPage(); await p.goto('file://' + path.resolve('screens/plan-ready.html'), { waitUntil: 'networkidle' });
for (const t of [200, 1000, 2500]) { await p.waitForTimeout(t); console.log(t, await p.evaluate(() => { const r = document.querySelector('[data-node="signin"]').getBoundingClientRect(); const g = window.__plan.map.grid; return [r.y, g.HH, g.top, document.querySelector('.s-fm-lane__name').getBoundingClientRect().y]; })); }
await b.close();
