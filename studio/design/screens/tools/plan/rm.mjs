// reduced motion: each screen loads, plans and changes without errors. node plantools/rm.mjs
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const b = await chromium.launch(); const errs = [];
for (const f of ['planning.html', 'plan-ready.html', 'technical-plan.html', 'site-plan.html']) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(f + ' ' + e.message));
  await p.goto('file://' + path.resolve('screens', f), { waitUntil: 'load' }); await p.waitForTimeout(f === 'planning.html' ? 15500 : 1200);
  if (f !== 'planning.html') { await p.fill('.k-composer__input', 'Add the insurer to invoices'); await p.keyboard.press('Enter'); await p.waitForTimeout(3500); }
  console.log(f, await p.evaluate(() => [document.querySelector('.s-plan-state').dataset.state, !!document.querySelector('.k-approval[data-state="waiting"]')]));
  await p.screenshot({ path: `shot/plan-int/rm-${f.replace('.html', '')}.png` }); await ctx.close();
}
console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors'); await b.close();
