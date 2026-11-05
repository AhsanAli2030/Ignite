import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const [file, w = 1440, h = 900, ...sels] = process.argv.slice(2);
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +w, height: +h } });
const p = await ctx.newPage(); await p.goto('file://' + path.resolve('screens', file), { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
console.log(await p.evaluate((sels) => sels.map(s => [...document.querySelectorAll(s)].slice(0, 6).map(e => { const r = e.getBoundingClientRect(); return s + ' ' + Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); }).join('\n')).join('\n'), sels));
await b.close();
