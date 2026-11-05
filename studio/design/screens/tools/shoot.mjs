// Render a screen: node screens/tools/shoot.mjs <file.html> [--w=1440] [--h=900] [--theme=dark|light] [--view=simple|technical] [--out=shot/screens] [--wait=1200] [--full]
// Prints any page errors. Run from the scratchpad folder.
import { chromium } from '../../shot/node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const args = Object.fromEntries(process.argv.slice(3).map(a => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const file = process.argv[2], w = +(args.w || 1440), h = +(args.h || 900), out = args.out || 'shot/screens';
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
await ctx.addInitScript(([t, v]) => { localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-view', v); }, [args.theme || 'dark', args.view || 'simple']);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto('file://' + path.resolve('screens', file), { waitUntil: 'networkidle' }); await p.waitForTimeout(+(args.wait || 1200));
const name = `${path.basename(file, '.html')}-${w}-${args.theme || 'dark'}-${args.view || 'simple'}.png`;
await p.screenshot({ path: path.join(out, name), fullPage: !!args.full });
console.log(name, errs.length ? JSON.stringify(errs) : 'ok'); await b.close();
