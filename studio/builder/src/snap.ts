/**
 * Screenshots of a running app, through the system Chrome (playwright-core, no browser download).
 *
 * One page, for the project list's thumbnail (after a preview starts):
 *   bun studio/builder/src/snap.ts --url http://localhost:5110 --out studio-data/thumbs/x.png
 *
 * A tour, for the Build page once a build's app answers — several pages, each seen as the person who
 * would open it (signed in through the app's own API with that role's demo account):
 *   bun studio/builder/src/snap.ts --tour <tour.json>
 *   tour.json: { web, api, outDir, pages: [{ id, path, login?: { email, password } }] }
 * prints one JSON line per picture: { id, file }.
 */
import { mkdirSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';

const CHROME = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

type Tour = { web: string; api: string; outDir: string; pages: { id: string; path: string; login?: { email: string; password: string } }[] };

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

/**
 * Signs in through the app's own API from inside the browser (the page's fetch), so Chrome keeps the
 * session cookies itself; they are per host, so the web on its own port sees them.
 */
async function signIn(ctx: BrowserContext, t: Tour, login: { email: string; password: string }): Promise<boolean> {
  const page = await ctx.newPage();
  try {
    await page.goto(t.web, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    const status = await page.evaluate(async ({ api, body }) => {
      const r = await fetch(`${api}/apis/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'include' });
      return r.status;
    }, { api: t.api, body: login });
    return status >= 200 && status < 300;
  } catch {
    return false;
  } finally {
    await page.close();
  }
}

const newContext = (b: Browser) => b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });

async function tour(file: string) {
  const t = JSON.parse(readFileSync(file, 'utf8')) as Tour;
  const b = await chromium.launch({ executablePath: CHROME, headless: true });
  const contexts = new Map<string, BrowserContext>(); // one session per person
  try {
    for (const p of t.pages) {
      const who = p.login?.email ?? '';
      let ctx = contexts.get(who);
      if (!ctx) {
        ctx = await newContext(b);
        if (p.login && !(await signIn(ctx, t, p.login))) { process.stderr.write(`sign-in as ${who} failed\n`); continue; }
        contexts.set(who, ctx);
      }
      const out = path.join(t.outDir, `${p.id}.png`);
      try {
        await shoot(ctx, `${t.web}${p.path}`, out);
        console.log(JSON.stringify({ id: p.id, file: out }));
      } catch (e) {
        process.stderr.write(`${p.id}: ${(e as Error).message}\n`);
      }
    }
  } finally {
    await b.close();
  }
}

async function one(url: string, out: string) {
  const b = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    await shoot(await newContext(b), url, out);
    console.log(JSON.stringify({ ok: true, out }));
  } finally {
    await b.close();
  }
}

const tourFile = arg('tour');
const url = arg('url');
const out = arg('out');
if (tourFile) await tour(tourFile);
else if (url && out) await one(url, out);
else {
  console.error('usage: snap.ts --url <url> --out <file.png> | --tour <tour.json>');
  process.exit(2);
}
