import { chromium } from './node_modules/playwright/index.mjs';
import path from 'node:path'; import fs from 'node:fs';
const OUT = 'shot/mention-var'; fs.mkdirSync(OUT, { recursive: true });
const V = {
  A: '.k-mention{font-weight:600;color:var(--ink)}',
  B: '[data-theme=dark] .k-mention{font-weight:600;color:#f6dcb6} [data-theme=light] .k-mention{font-weight:600;color:#8a4316}',
  C: '[data-theme=dark] .k-mention{font-weight:600;color:#c3d0f5} [data-theme=light] .k-mention{font-weight:600;color:#2c4796}',
};
const b = await chromium.launch();
for (const theme of ['dark', 'light']) for (const k of Object.keys(V)) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(([t]) => { localStorage.clear(); localStorage.setItem('studio-screens-theme', t); localStorage.setItem('studio-screens-pane-iv2', JSON.stringify({ w: 470 })); }, [theme]);
  const p = await ctx.newPage(); await p.goto('file://' + path.resolve('screens/interview-v2.html')); await p.waitForTimeout(700);
  await p.addStyleTag({ content: V[k] }); await p.waitForTimeout(2200);
  const box = await p.$eval('.s-iv2-doc', e => { const r = e.getBoundingClientRect(); return { x: r.x - 8, y: r.y + 150, width: r.width + 16, height: 400 }; });
  await p.screenshot({ path: `${OUT}/${theme}-${k}.png`, clip: box }); await ctx.close();
}
await b.close(); console.log('ok');
