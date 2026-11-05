// Thumbnails for the index: node screens/tools/thumbs.mjs  (run from the scratchpad folder)
import { chromium } from '../../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const ONLY = process.argv.slice(2);
const SHOTS = [['interview-v2', '#ready'], ['interview-a', ''], ['interview-b', ''], ['interview-c', ''], ['cinder-live', ''], ['home-first', ''], ['home', ''], ['signin', ''], ['interview', ''], ['brief-ready', ''], ['planning', '', 5200], ['plan-ready', ''], ['site-plan', ''],
  ['building', '?at=70'], ['first-build', '?at=end'], ['live', ''], ['needs-help', ''], ['asleep', ''], ['technical-plan', ''], ['technical-build', '?at=60'], ['settings', ''], ['mobile', '']];
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 0.5 });
await ctx.addInitScript(() => { localStorage.setItem('studio-screens-theme', 'dark'); localStorage.setItem('studio-screens-view', 'simple'); localStorage.removeItem('studio-screens-swapped'); localStorage.removeItem('studio-screens-pane-chat'); localStorage.removeItem('studio-screens-pane-iv2'); });
const errs = [];
for (const [name, q, wait] of SHOTS) {
  if (ONLY.length && !ONLY.includes(name)) continue;
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message));
  await p.goto('file://' + path.resolve('screens', name + '.html') + q, { waitUntil: 'networkidle' }); await p.waitForTimeout(wait || 1800);
  await p.addStyleTag({ content: '.s-review{display:none!important}.s-app{bottom:0!important}' });
  await p.screenshot({ path: `screens/thumbs/${name}.png` }); await p.close();
}
console.log('errors', JSON.stringify(errs)); await b.close();
