// node plantools/crop.mjs <file.html> x y w h [out] [--theme] : screenshot a clip of a screen at 1440x900 (device scale 2 for detail)
import { chromium } from '../shot/node_modules/playwright/index.mjs';
import path from 'node:path';
const a = process.argv.slice(2); const [file, x, y, w, h, out = 'shot/plan-new/crop.png'] = a.filter(s => !s.startsWith('--'));
const opt = Object.fromEntries(a.filter(s => s.startsWith('--')).map(s => s.slice(2).split('=')));
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: +(opt.w || 1440), height: +(opt.h || 900) }, deviceScaleFactor: 2 });
await ctx.addInitScript(([t, v]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); }, [opt.theme || 'dark', opt.view || 'simple']);
const p = await ctx.newPage(); await p.goto('file://' + path.resolve('screens', file), { waitUntil: 'networkidle' }); await p.waitForTimeout(+(opt.wait || 1500));
await p.screenshot({ path: out, clip: { x: +x, y: +y, width: +w, height: +h } }); await b.close();
