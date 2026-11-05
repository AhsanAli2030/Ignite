// Interactions on plan-ready: hover lighting (records ↔ screens), a change request, try another look, approve. node plantools/interact.mjs [theme]
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const theme = process.argv[2] || 'dark', out = 'shot/plan-int'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript((t) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', 'simple'); localStorage.removeItem('studio-screens-pane-chat'); }, theme);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto('file://' + path.resolve('screens/plan-ready.html'), { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
const lit = () => p.evaluate(() => [...document.querySelectorAll('.s-fm .is-lit')].map(e => e.dataset.key || e.dataset.edge).join(' '));
await p.hover('[data-rec="patients"]'); await p.waitForTimeout(300); console.log('hover rec:patients →', await lit()); await p.screenshot({ path: `${out}/${theme}-hover-rec.png` });
await p.hover('[data-node="today"] [data-sec="p"]'); await p.waitForTimeout(300); console.log('hover today/p →', await lit()); await p.screenshot({ path: `${out}/${theme}-hover-sec.png` });
await p.hover('[data-node="book"] .s-fm-node__head'); await p.waitForTimeout(300); console.log('hover node:book →', await lit());
await p.mouse.move(200, 200); await p.waitForTimeout(200); console.log('leave →', JSON.stringify(await lit()));
await p.keyboard.press('Tab'); for (let i = 0; i < 40 && !(await p.evaluate(() => !!document.activeElement.closest('.s-fm'))); i++) await p.keyboard.press('Tab');
console.log('keyboard focus →', await p.evaluate(() => document.activeElement.dataset.key), '| lit:', await lit());
// a change in words
await p.fill('.k-composer__input', 'Add an emergency contact for each patient'); await p.keyboard.press('Enter');
await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${theme}-change-firing.png` });
console.log('firing →', JSON.stringify(await p.evaluate(() => ({ st: window.__plan.map.states(), hot: [...document.querySelectorAll('.s-fm [data-state="hot"]')].length }))));
await p.waitForTimeout(3600); await p.screenshot({ path: `${out}/${theme}-change-done.png` });
console.log('after →', JSON.stringify(await p.evaluate(() => ({ card: !!document.querySelector('.k-approval[data-state="waiting"]'), v: window.__plan.S.version, details: window.__plan.S.tally.details, head: document.querySelector('.s-plan-state').dataset.state }))));
// try another look
await p.click('.k-approval[data-state="waiting"] [data-act="look"]'); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/${theme}-look-firing.png` });
await p.waitForTimeout(3200); await p.screenshot({ path: `${out}/${theme}-look-done.png` });
// approve
await p.keyboard.press('Control+Enter'); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${theme}-approving.png` });
await p.waitForURL(/building\.html/, { timeout: 4000 }).then(() => console.log('approved →', p.url().split('/').pop())).catch(() => console.log('NO NAVIGATION', p.url()));
console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors'); await b.close();
