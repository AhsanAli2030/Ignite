/**
 * Screenshots of a running app through the system Chrome (playwright-core, no browser download): the project's
 * thumbnail (snap.ts) and a change's pictures before and after (change-shots.ts, from pages-run).
 */
import { mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

export const CHROME = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const launch = () => chromium.launch({ executablePath: CHROME, headless: true });

export const newContext = (b: Browser) => b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });

/**
 * One page, written to `out`. `settle`: `idle` waits for the network to go quiet (a page seen signed out);
 * `spinners` waits for the page to load and its spinners to go — a signed-in page is never network-idle (the
 * notification bell polls). A page that can't be reached throws.
 */
/** The tallest a whole-page picture gets (a change's before and after: what changed may be far down the page). */
const FULL_MAX = 4000;

export async function shoot(ctx: BrowserContext, url: string, out: string, opts: { settle?: 'idle' | 'spinners'; full?: boolean } = {}) {
  const page = await ctx.newPage();
  try {
    if (opts.settle === 'spinners') {
      await page.goto(url, { waitUntil: 'load', timeout: 30_000 }).catch((e: Error) => {
        if (!/timeout/i.test(e.message)) throw e;
      });
      await quiet(page);
    } else {
      await page.goto(url, { waitUntil: 'networkidle', timeout: 45_000 }).catch(() => page.waitForLoadState('load', { timeout: 15_000 }));
    }
    if (opts.full) {
      // down the page and back: lazy images load and scroll-in sections appear before the picture
      await page.evaluate(async (max) => {
        const step = Math.max(400, window.innerHeight - 100);
        for (let y = 0; y < Math.min(document.documentElement.scrollHeight, max); y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 90));
        }
        window.scrollTo(0, 0);
      }, FULL_MAX).catch(() => {});
    }
    // fonts, images and entrance animations settle after network idle
    await page.waitForTimeout(1200);
    mkdirSync(path.dirname(out), { recursive: true });
    // written beside the target, then renamed, so the API never serves half a PNG
    const tmp = `${out}.tmp.png`;
    if (opts.full) {
      const height = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 800);
      await page.screenshot({ path: tmp, type: 'png', fullPage: true, clip: { x: 0, y: 0, width: 1280, height: Math.min(height, FULL_MAX) } });
    } else {
      await page.screenshot({ path: tmp, type: 'png' });
    }
    renameSync(tmp, out);
  } finally {
    await page.close();
  }
}

/** Until no spinner has shown for about 750 ms (at most 12 s). */
async function quiet(p: Page) {
  await p.waitForTimeout(400); // the first client-side queries start
  const until = Date.now() + 12_000;
  let still = 0;
  while (Date.now() < until && still < 3) {
    still = (await p.locator('.animate-spin').count().catch(() => 0)) === 0 ? still + 1 : 0;
    await p.waitForTimeout(250);
  }
}
