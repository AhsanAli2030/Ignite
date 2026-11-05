import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => { localStorage.clear(); });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + path.resolve('screens/live.html'), { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
const m = p.locator('.s-thread > .s-live-turn .s-live-ref').first(); const bb = await m.boundingBox();
await m.hover(); await p.waitForTimeout(700);
await p.screenshot({ path: 'shot/live-zoom/mention-hover.png', clip: { x: bb.x - 180, y: bb.y - 30, width: 420, height: 80 } });
console.log(await p.evaluate(() => { const r = document.querySelector('.s-thread > .s-live-turn .s-live-ref'), t = r.previousSibling; const rg = document.createRange(); rg.selectNodeContents(r.parentNode); return JSON.stringify({ ref: r.getBoundingClientRect().toJSON(), lines: rg.getClientRects().length, fw: getComputedStyle(r).fontWeight, fs: getComputedStyle(r).fontSize, color: getComputedStyle(r).color }); }));
await m.click(); await p.waitForTimeout(300);
await p.click('.k-deviceframe__page'); await p.click('.k-menu__item[data-page="clinics"]'); await p.waitForTimeout(300);
await m.click(); await p.waitForTimeout(300);
console.log('after mention click page =', await p.textContent('.k-deviceframe__page-name'));
// keyboard to the mention
await m.focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab'); await p.waitForTimeout(700);
await p.screenshot({ path: 'shot/live-zoom/mention-focus.png', clip: { x: bb.x - 180, y: bb.y - 30, width: 420, height: 80 } });
console.log('errors', JSON.stringify(errs)); await b.close();
