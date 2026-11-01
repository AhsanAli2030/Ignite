/**
 * A screenshot of a running app's first page, through the system Chrome (playwright-core, no browser
 * download): the project's thumbnail, and the picture on the Build page once a build is ready.
 *
 *   bun studio/builder/src/snap.ts --url http://localhost:5110 --out studio-data/thumbs/x.png
 */
import { mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';

const CHROME = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function shoot(ctx: BrowserContext, url: string, out: string) {
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45_000 }).catch(() => page.waitForLoadState('load', { timeout: 15_000 }));
    // fonts, images and entrance animations settle after network idle
    await page.waitForTimeout(1200);
    mkdirSync(path.dirname(out), { recursive: true });
    // written beside the target, then renamed, so the API never serves half a PNG
    const tmp = `${out}.tmp.png`;
    await page.screenshot({ path: tmp, type: 'png' });
    renameSync(tmp, out);
  } finally {
    await page.close();
  }
}

const newContext = (b: Browser) => b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });

async function one(url: string, out: string) {
  const b = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    await shoot(await newContext(b), url, out);
    console.log(JSON.stringify({ ok: true, out }));
  } finally {
    await b.close();
  }
}

const url = arg('url');
const out = arg('out');
if (url && out) await one(url, out);
else {
  console.error('usage: snap.ts --url <url> --out <file.png>');
  process.exit(2);
}
