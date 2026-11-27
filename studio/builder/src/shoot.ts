/**
 * Screenshots of a running app through the system Chrome (playwright-core, no browser download): the project's
 * thumbnail (snap.ts) and a change's pictures before and after (change-shots.ts, from pages-run).
 */
import { mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

export const CHROME = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const launch = () => chromium.launch({ executablePath: CHROME, headless: true });

export type ContextOpts = {
  /** The window's size (default 1280×800). */
  viewport?: { width: number; height: number };
  /** A phone: touch, mobile viewport meta. */
  mobile?: boolean;
  /** Dark colour scheme (the app's own toggle is set separately, in localStorage). */
  dark?: boolean;
  reducedMotion?: 'reduce' | 'no-preference';
};

export const newContext = (b: Browser, o: ContextOpts = {}) =>
  b.newContext({
    viewport: o.viewport ?? { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: o.dark ? 'dark' : 'light',
    ...(o.mobile ? { isMobile: true, hasTouch: true } : {}),
    ...(o.reducedMotion ? { reducedMotion: o.reducedMotion } : {}),
  });

export type SignInUser = { email: string; password: string };

/**
 * The session cookies of a demo user, from the app's API (`apiBase` e.g. http://localhost:5151), for
 * `context.addCookies`. Never Playwright's request API: it breaks under bun. Cookies on localhost ignore ports, so
 * the API's cookies work on the web's port; `host` names the web's host when it isn't localhost.
 */
export async function signInCookies(apiBase: string, u: SignInUser, host = 'localhost') {
  const r = await fetch(`${apiBase.replace(/\/+$/, '')}/apis/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: u.email, password: u.password }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`signing in as ${u.email}: ${r.status}`);
  const cookies = r.headers
    .getSetCookie()
    .map((h) => cookieOf(h, host))
    .filter((c): c is NonNullable<ReturnType<typeof cookieOf>> => !!c);
  if (!cookies.length) throw new Error(`signing in as ${u.email}: no session cookie`);
  return cookies;
}

/** A Set-Cookie header as Playwright takes it, on `host` (any port). */
function cookieOf(header: string, host: string) {
  const [pair, ...attrs] = header.split(';');
  const eq = pair.indexOf('=');
  if (eq <= 0) return null;
  const attr = (k: string) => attrs.map((a) => a.trim()).find((a) => a.toLowerCase().startsWith(`${k}=`))?.slice(k.length + 1);
  const has = (k: string) => attrs.some((a) => a.trim().toLowerCase() === k);
  const same = attr('samesite')?.toLowerCase();
  const maxAge = Number(attr('max-age'));
  return {
    name: pair.slice(0, eq).trim(),
    value: pair.slice(eq + 1).trim(),
    domain: host,
    path: attr('path') || '/',
    httpOnly: has('httponly'),
    secure: has('secure'),
    sameSite: (same === 'strict' ? 'Strict' : same === 'none' ? 'None' : 'Lax') as 'Strict' | 'Lax' | 'None',
    ...(Number.isFinite(maxAge) && maxAge > 0 ? { expires: Math.floor(Date.now() / 1000) + maxAge } : {}),
  };
}

/**
 * One page, written to `out`. `settle`: `idle` waits for the network to go quiet (a page seen signed out);
 * `spinners` waits for the page to load and its spinners to go — a signed-in page is never network-idle (the
 * notification bell polls). A page that can't be reached throws.
 */
/** The tallest a whole-page picture gets (a change's before and after: what changed may be far down the page). */
const FULL_MAX = 4000;

/** The longest one picture takes; a page that holds it longer is given up on. */
const SHOT_MAX = 90_000;

type ShotOpts = { settle?: 'idle' | 'spinners'; full?: boolean; links?: boolean; stale?: string; spinnersMs?: number; busy?: boolean };

/**
 * `links`: the same-site addresses the page links to (pathnames, no query), returned. `stale`: a text that means the page
 * isn't the one wanted yet (a placeholder): when it shows, nothing is written and `stale` comes back true. `spinnersMs`: the
 * longest `spinners` waits for them to go (quiet's default otherwise). `busy`: a page that, after that wait, still shows only a
 * spinner (an app compiling the page or answering its first requests under a build's load) is not pictured either: `loading`
 * comes back true and nothing is written. A blank page with a spinner in it is not the page (2026-11-27: every picture of 11
 * builds in a row was one, taken after the 6 s wait, and the Build's page cards showed them).
 */
export async function shoot(ctx: BrowserContext, url: string, out: string, opts: ShotOpts = {}): Promise<{ links: string[]; stale: boolean; loading?: boolean }> {
  const page = await ctx.newPage();
  // A page whose renderer died answers some calls (a locator's count) with nothing at all: no value, no error. So the
  // picture ends by itself when the page crashes, and after SHOT_MAX whatever else holds it.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const dead = new Promise<never>((_, no) => {
    page.once('crash', () => no(new Error('the page crashed')));
    timer = setTimeout(() => no(new Error(`no picture after ${SHOT_MAX / 1000} s`)), SHOT_MAX);
  });
  const taken = picture(page, url, out, opts);
  taken.catch(() => undefined); // given up on, it still throws once its page is closed
  try {
    return await Promise.race([taken, dead]);
  } finally {
    clearTimeout(timer);
    // a hung renderer can leave close() waiting forever (a campaign's driver sat 25 min on one, 2026-11-27): 5 s, then go on without it
    await Promise.race([page.close().catch(() => undefined), new Promise((r) => setTimeout(r, 5000))]);
  }
}

async function picture(page: Page, url: string, out: string, opts: ShotOpts): Promise<{ links: string[]; stale: boolean; loading?: boolean }> {
  if (opts.settle === 'spinners') {
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 }).catch((e: Error) => {
      if (!/timeout/i.test(e.message)) throw e;
    });
    await quiet(page, opts.spinnersMs);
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
  if (opts.stale && (await page.getByText(opts.stale).count().catch(() => 0)) > 0) return { links: [], stale: true };
  if (opts.busy && (await stillLoading(page))) return { links: [], stale: false, loading: true };
  const origin = new URL(url).origin;
  const links = opts.links
    ? [...new Set(((await page.$$eval('a[href]', (as) => as.map((a) => (a as HTMLAnchorElement).href)).catch(() => [])) as string[]).flatMap((h) => {
        try {
          const u = new URL(h);
          return u.origin === origin ? [u.pathname] : [];
        } catch {
          return [];
        }
      }))]
    : [];
  // the dev server's own badge (the black N in a corner) isn't part of the page
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => undefined);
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
  return { links, stale: false };
}

/** The page shows a spinner and next to nothing else (fewer than 40 characters of text): it is still loading, not drawn. */
async function stillLoading(p: Page): Promise<boolean> {
  return p.evaluate(() => {
    const spinning = [...document.querySelectorAll('.animate-spin, [role="progressbar"], [aria-busy="true"]')].some((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    return spinning && (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim().length < 40;
  }).catch(() => false);
}

/** Until no spinner has shown for about 750 ms (at most `maxMs`: 12 s unless the caller says). */
export async function quiet(p: Page, maxMs = 12_000) {
  await p.waitForTimeout(400); // the first client-side queries start
  const until = Date.now() + maxMs;
  let still = 0;
  while (Date.now() < until && still < 3) {
    still = (await p.locator('.animate-spin').count().catch(() => 0)) === 0 ? still + 1 : 0;
    await p.waitForTimeout(250);
  }
}
