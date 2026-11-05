// site-plan: hover a form, a change in words, try another look, approve. node plantools/site.mjs
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const out = 'shot/plan-int'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('studio-screens-theme', 'dark'); localStorage.setItem('studio-screens-view', 'simple'); localStorage.removeItem('studio-screens-pane-chat'); });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto('file://' + path.resolve('screens/site-plan.html'), { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
await p.hover('[data-rec="wholesale"]'); await p.waitForTimeout(300);
console.log('hover form →', await p.evaluate(() => [...document.querySelectorAll('.s-fm .is-lit')].map(e => e.dataset.key).join(' ')));
await p.screenshot({ path: `${out}/site-hover.png` });
await p.fill('.k-composer__input', 'On Wholesale, the reasons: we train every barista, we lend grinders, we deliver by bike'); await p.keyboard.press('Enter'); await p.mouse.move(5, 5);
await p.waitForTimeout(700); await p.screenshot({ path: `${out}/site-change-firing.png` }); await p.waitForTimeout(2600);
console.log('after change →', await p.evaluate(() => ({ flag: !!document.querySelector('.s-fm-sec__flag'), card: !!document.querySelector('.k-approval[data-state="waiting"]'), v: window.__plan.S.version })));
await p.click('.k-approval[data-state="waiting"] [data-act="look"]'); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/site-look-firing.png` }); await p.waitForTimeout(2600);
await p.screenshot({ path: `${out}/site-look-done.png` });
await p.keyboard.press('Control+Enter'); await p.waitForTimeout(1400);
console.log('approved →', await p.evaluate(() => document.querySelector('.k-approval[data-kind="plan"]:last-of-type, .k-approval[data-kind="plan"]') && [...document.querySelectorAll('.k-approval[data-kind="plan"]')].pop().dataset.state));
console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors'); await b.close();
