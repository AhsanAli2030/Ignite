import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright';
const K = 'kiln3', C = `${K}/project/components`;
const tok = fs.readFileSync(`${K}/tokens.css`, 'utf8'), css = [fs.readFileSync(`${C}/bundle.css`, 'utf8'), ...fs.readdirSync(`${K}/parts`).filter(f => f.endsWith('.css')).sort().map(f => fs.readFileSync(`${K}/parts/${f}`, 'utf8'))].join('\n'), js = fs.readFileSync(`${C}/bundle.js`, 'utf8');
const only = process.argv.slice(2).filter(a => !a.startsWith('--')); const OUTDIR = (process.argv.find(a => a.startsWith('--out=')) || '').slice(6);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 });
const OUT = OUTDIR || 'shot/k3'; fs.mkdirSync(OUT, { recursive: true });
for (const comp of fs.readdirSync(C).filter(d => fs.existsSync(`${C}/${d}/preview.html`))) {
  if (only.length && !only.includes(comp)) continue;
  const prev = fs.readFileSync(`${C}/${comp}/preview.html`, 'utf8');
  const w = +(prev.match(/width=(\d+)/)?.[1] || 1100);
  await p.setViewportSize({ width: w, height: 800 });
  const html = `<!DOCTYPE html><html data-theme="dark"><head><meta charset="utf-8"><style>${tok}</style><style>${css}</style><script>${js}</script></head><body style="margin:0;background:var(--canvas)">${prev.replace(/^<!--.*?-->\n/, '')}</body></html>`;
  const f = path.resolve(`${OUT}/${comp}.html`); fs.writeFileSync(f, html);
  const errs = []; p.removeAllListeners('pageerror'); p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + f, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${comp}.png`, fullPage: true });
  console.log(comp, errs.length ? errs : 'ok');
}
await b.close();
