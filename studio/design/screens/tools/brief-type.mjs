// Close-up of the brief's type: node shot/brief-type.mjs <tag> [theme] [view]
import { chromium } from './node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const tag = process.argv[2] || 'now', theme = process.argv[3] || 'dark', view = process.argv[4] || 'simple', OUT = 'shot/brief-type'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
await ctx.addInitScript(([t, v]) => { localStorage.clear(); localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); localStorage.setItem('studio-screens-pane-iv2', JSON.stringify({ w: 520 })); }, [theme, view]);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + path.resolve('screens/interview-v2.html')); await p.waitForTimeout(900);
await p.keyboard.press('1'); await p.waitForTimeout(1500);
// a sentence with a clash note, and the caret in another
const own = await p.evaluate(() => document.querySelector('[data-group="how"] .k-briefadd').click());
await p.keyboard.type('Physios can see two patients at once in group sessions.'); await p.keyboard.press('Escape'); await p.waitForTimeout(700);
await p.click('[data-line="twice"] .k-briefpiece__text'); await p.keyboard.press('End');
await p.hover('[data-line="roles"] .k-mention[data-ref="role:physio"]'); await p.waitForTimeout(1600);
const box = await p.$eval('.s-iv2-brief', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 860) }; });
await p.screenshot({ path: `${OUT}/${tag}-${theme}-${view}.png`, clip: box });
// the @ menu
await p.keyboard.type(' @'); await p.waitForTimeout(100);
const m = await p.$eval('.k-mentionmenu', e => { const r = e.getBoundingClientRect(); return { x: r.x - 220, y: r.y - 80, width: r.width + 260, height: r.height + 100 }; });
await p.screenshot({ path: `${OUT}/${tag}-${theme}-${view}-menu.png`, clip: m });
console.log(tag, theme, view, errs.length ? errs : 'ok'); await b.close();
