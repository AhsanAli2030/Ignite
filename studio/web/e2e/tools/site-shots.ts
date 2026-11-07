/**
 * Regenerates the mock's committed screenshots of its websites (src/lib/mock/studio/site/shots/<slug>.webp): what the real API
 * serves for a live site's tile is the crawl's PNG of its home page, and the mock serves one taken the same way. Each is the
 * page the Preview shows (`renderSitePage` through the mock's site-preview route) at the crawl's 1280×800, kept at half size
 * (640×400, WebP) so the files stay small; the heroes' Unsplash photos and Google Fonts are fetched while it runs.
 *
 * Run the mock, then this (from studio/web/e2e):
 *   NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:3299 ../node_modules/.bin/next dev --port 3220   (in studio/web)
 *   bun tools/site-shots.ts            (BASE_URL=http://localhost:3220 by default)
 * Every site with a plan and a look is put Live first (`_scenario`), so run it against a mock you are about to restart.
 * A site whose plan or look changes in the mock (a plan edit, Try another look) is no longer the one in its file: the route then
 * draws its stand-in sketch of the new state instead.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SITES } from '../../src/lib/mock/studio/site/fixtures';

const BASE = process.env.BASE_URL ?? 'http://localhost:3220';
const OUT = path.join(import.meta.dirname, '..', '..', 'src', 'lib', 'mock', 'studio', 'site', 'shots');

const up = await fetch(`${BASE}/api/mock/studio/projects`).then((r) => r.ok, () => false);
if (!up) throw new Error(`The mock is not answering at ${BASE}: start it first (see the top of this file)`);

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 0.5, reducedMotion: 'reduce', colorScheme: 'light' });
  const page = await context.newPage();
  const encoder = await context.newPage();   // turns a PNG into a WebP with the browser's own encoder: no image library to install
  for (const f of SITES.filter((x) => x.plan && x.look)) {
    const put = await fetch(`${BASE}/api/mock/studio/_scenario`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: f.slug, status: 'LIVE' }) });
    if (!put.ok) throw new Error(`${f.slug}: ${put.status} ${await put.text()}`);
    await page.goto(`${BASE}/api/mock/studio/site-preview/${f.slug}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const png = await page.screenshot({ type: 'png' });
    const webp = await encoder.evaluate(async (b64) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      return canvas.toDataURL('image/webp', 0.82).split(',')[1];
    }, png.toString('base64'));
    const file = path.join(OUT, `${f.slug}.webp`);
    writeFileSync(file, Buffer.from(webp, 'base64'));
    console.log(`${f.slug}: ${Buffer.from(webp, 'base64').length} bytes`);
  }
} finally {
  await browser.close();
}
