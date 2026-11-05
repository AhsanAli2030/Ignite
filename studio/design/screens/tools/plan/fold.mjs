// node plantools/fold.mjs <file.html> [w h theme view] : the conversation folded into its rail
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const [file, w = 1440, h = 900, theme = 'dark', view = 'simple', wait = 2000] = process.argv.slice(2);
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +w, height: +h } });
await ctx.addInitScript(([t, v]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); localStorage.setItem('studio-screens-pane-chat', '{"fold":"a"}'); }, [theme, view]);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('file://' + path.resolve('screens', file), { waitUntil: 'networkidle' }); await p.waitForTimeout(+wait);
const out = `shot/plan-new/${path.basename(file, '.html')}-${w}-fold-${theme}-${view}.png`; await p.screenshot({ path: out }); console.log(out, errs); await b.close();
