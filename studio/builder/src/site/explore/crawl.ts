/**
 * Visiting a site: finding its pages, then reading each with real Chrome through the guard. Two tabs, polite limits.
 * It never follows a link by clicking, types or submits: the only clicks open a closed panel, to read what's inside. A site that blocks automated visits stops the run: nothing here tries to get past it.
 */
import { gunzipSync } from 'node:zlib';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page, type Response } from 'playwright-core';
import { CHROME } from '../../shoot.ts';
import { log } from '../../events.ts';
import { extractPage, settlePage, type PageData } from './extract.ts';
import { safeFetch, type Guard } from './guard.ts';

const ANALYTICS = /(^|\.)(google-analytics\.com|googletagmanager\.com|doubleclick\.net|facebook\.net|hotjar\.com|segment\.(io|com)|mixpanel\.com|clarity\.ms|sentry\.io|intercom\.io|fullstory\.com|tiktok\.com|bat\.bing\.com|linkedin\.com\/px)$/;
export const blockedHost = (h: string) => ANALYTICS.test(h);

export class StopRun extends Error {
  constructor(readonly reason: 'unreachable' | 'blocked' | 'login' | 'empty', message: string) { super(message); }
}

export const STOP_WORDS = {
  unreachable: 'Studio couldn’t reach this address. Check it and try again, or use the interview instead.',
  blocked: 'This site blocks automated visits, so Studio can’t read it. Try another address, or use the interview instead.',
  login: 'This site asks visitors to sign in before it shows anything, so there’s nothing for Studio to read. Try its public address, or use the interview instead.',
  empty: 'There’s almost nothing on this page for Studio to read. Try another address, or use the interview instead.',
  cost: 'This site is too big to read within the budget at this depth, and nothing was saved. Start a new project at a lower depth, or use the interview instead.',
} as const;

const race = <T>(p: Promise<T>, ms: number, what: string) => new Promise<T>((res, rej) => {
  const t = setTimeout(() => rej(new Error(`${what} timed out`)), ms);
  p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
});

export async function launchCrawl(guard: Guard, job: string): Promise<{ browser: Browser; ctx: BrowserContext; phone: BrowserContext }> {
  const browser = await chromium.launch({
    executablePath: CHROME, headless: true, chromiumSandbox: true, proxy: { server: guard.url },
    args: [`--studio-job=${job}`, '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-pings', '--disable-domain-reliability'],
  });
  const harden = async (c: BrowserContext) => {
    // WebRTC would reach this machine's network without going through the guard
    await c.addInitScript(() => { for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) { try { delete (window as unknown as Record<string, unknown>)[k]; } catch { /* gone */ } } });
    return c;
  };
  const opts = { serviceWorkers: 'block' as const, acceptDownloads: false, deviceScaleFactor: 1 };
  const ctx = await harden(await browser.newContext({ ...opts, viewport: { width: 1280, height: 800 } }));
  const phone = await harden(await browser.newContext({ ...opts, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
  return { browser, ctx, phone };
}

/** A tab of ours. A page that opens another window doesn't get to keep it. */
export const openTab = async (c: BrowserContext) => {
  const page = await c.newPage();
  page.on('popup', (p) => void p.close().catch(() => undefined));
  page.setDefaultTimeout(30_000);
  return page;
};

/* ---------- robots.txt: only the rules for everyone ---------- */

export type Robots = { allowed: (path: string) => boolean; sitemaps: string[] };

export function parseRobots(text: string): Robots {
  const dis: RegExp[] = [];
  const allow: RegExp[] = [];
  const sitemaps: string[] = [];
  let forAll = false;
  let inGroup = false;
  const rule = (p: string) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);
  for (const raw of text.split(/\r?\n/).slice(0, 5000)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'sitemap') { if (sitemaps.length < 5) sitemaps.push(v); continue; }
    if (k === 'user-agent') { if (inGroup) { forAll = false; inGroup = false; } if (v === '*') forAll = true; continue; }
    inGroup = true;
    if (!forAll || !v) continue;
    if (k === 'disallow') dis.push(rule(v));
    if (k === 'allow') allow.push(rule(v));
  }
  return { sitemaps, allowed: (p) => allow.some((r) => r.test(p)) || !dis.some((r) => r.test(p)) };
}

async function fetchText(guard: Guard, url: string, maxBytes: number): Promise<string | null> {
  const r = await safeFetch(guard, url, { maxBytes, timeoutMs: 8000 });
  if (!r.ok) return null;
  try {
    if (r.encoding === 'gzip' || url.endsWith('.gz') || r.type === 'application/gzip') return gunzipSync(r.bytes, { maxOutputLength: 20 * 1024 * 1024 }).toString('utf8');
    return r.encoding && r.encoding !== 'identity' ? null : r.bytes.toString('utf8');
  } catch {
    return null;
  }
}

export async function readRobots(guard: Guard, origin: string): Promise<Robots> {
  const text = await fetchText(guard, `${origin}/robots.txt`, 512 * 1024);
  return parseRobots(text ?? '');
}

export async function readSitemap(guard: Guard, origin: string, robots: Robots): Promise<string[]> {
  const out: string[] = [];
  const queue = robots.sitemaps.length ? [...robots.sitemaps] : [`${origin}/sitemap.xml`];
  for (let files = 0; queue.length && files < 5 && out.length < 2000; files++) {
    const url = queue.shift()!;
    if (!url.startsWith(origin)) continue;
    const text = await fetchText(guard, url, 5 * 1024 * 1024);
    if (!text) continue;
    const locs = [...text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    if (/<sitemapindex/i.test(text)) queue.push(...locs.slice(0, 10));
    else out.push(...locs);
  }
  return out;
}

/* ---------- which pages to read ---------- */

const NOT_A_PAGE = /\.(pdf|jpe?g|png|gif|webp|avif|svg|zip|docx?|xlsx?|pptx?|mp4|mp3|mov|xml|json|rss|txt|ics)$/i;
const PRIVATE_PATH = /^\/(login|log-in|signin|sign-in|signup|sign-up|register|account|accounts|my-account|cart|basket|checkout|admin|wp-admin|wp-login|auth|user|users|profile|dashboard|password)(\/|$|\.)/i;

/** More alike pages under one address than this, and they are sampled. */
const LONG_RUN = 6;
const LEGAL = /(privacy|terms|cookie|legal|disclaimer|accessibility|gdpr|sitemap)/i;

export type Plan = { pages: { url: string; path: string }[]; skipped: { path: string; url: string; note: string }[] };

/** Nav and footer first, then the sitemap; at most two samples of anything that repeats, like blog posts. */
export function choosePages(home: PageData, homeUrl: URL, sitemap: string[], robots: Robots, limit: number): Plan {
  const seen = new Set<string>([homeUrl.pathname.replace(/\/+$/, '') || '/']);
  const plan: Plan = { pages: [], skipped: [] };
  const found: { url: string; path: string; group: string; nested: boolean }[] = [];
  for (const href of [...home.nav.map((l) => l.href), ...home.links.map((l) => l.href), ...sitemap]) {
    let u: URL;
    try { u = new URL(href, homeUrl); } catch { continue; }
    if (u.origin !== homeUrl.origin) continue;
    const p = u.pathname.replace(/\/+$/, '') || '/';
    if (seen.has(p) || NOT_A_PAGE.test(p)) continue;
    seen.add(p);
    const clean = `${u.origin}${p}`;
    if (PRIVATE_PATH.test(p)) { plan.skipped.push({ path: p, url: clean, note: 'It asks visitors to sign in' }); continue; }
    if (!robots.allowed(p)) { if (plan.skipped.length < 20) plan.skipped.push({ path: p, url: clean, note: 'The site asks crawlers not to visit it' }); continue; }
    const segments = p.split('/').filter(Boolean);
    found.push({ url: clean, path: p, group: segments.length >= 2 ? `/${segments[0]}` : p, nested: segments.length >= 2 });
  }
  // the pages that say something come before the legal ones, which are the first to go at this depth's limit
  found.sort((a, b) => Number(LEGAL.test(a.path)) - Number(LEGAL.test(b.path)));
  // a long run of alike pages, like blog posts, is sampled; a small section like /programs/* is read in full
  const sizes = new Map<string, number>();
  for (const f of found) if (f.nested) sizes.set(f.group, (sizes.get(f.group) ?? 0) + 1);
  const sampled = new Map<string, number>();
  for (const f of found) {
    if (plan.pages.length >= limit - 1) break;
    const big = f.nested && (sizes.get(f.group) ?? 0) > LONG_RUN;
    if (big && (sampled.get(f.group) ?? 0) >= 2) continue;
    if (big) sampled.set(f.group, (sampled.get(f.group) ?? 0) + 1);
    plan.pages.push({ url: f.url, path: f.path });
  }
  for (const [group, n] of sampled) if (plan.skipped.length < 20) plan.skipped.push({ path: group, url: `${homeUrl.origin}${group}`, note: `Read ${n} of its ${sizes.get(group)} pages` });
  const left = found.filter((f) => !plan.pages.some((p) => p.path === f.path) && !((sizes.get(f.group) ?? 0) > LONG_RUN && f.nested));
  for (const f of left.slice(0, 8)) plan.skipped.push({ path: f.path, url: f.url, note: 'Past this depth’s limit of pages' });
  return plan;
}

/* ---------- reading one page ---------- */

export type Visited = { data: PageData; response: Response | null; finalUrl: string };

export async function readPage(page: Page, url: string): Promise<Visited> {
  const response = await page.goto(url, { waitUntil: 'load', timeout: 30_000 }).catch((e: Error) => { if (/timeout/i.test(e.message)) return null; throw e; });
  await race(page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => undefined), 5000, 'settling').catch(() => undefined);
  await race(page.evaluate(settlePage), 12_000, 'scrolling').catch(() => undefined);
  await page.waitForTimeout(500);
  const data = await race(page.evaluate(extractPage), 15_000, 'reading');
  return { data, response, finalUrl: page.url() };
}

export function wall(v: Visited): 'blocked' | 'login' | 'empty' | null {
  const status = v.response?.status() ?? 200;
  const headers = v.response?.headers() ?? {};
  // a captcha on a form is normal; a captcha with nothing else on the page is a wall
  if (headers['cf-mitigated'] || (v.data.captcha && v.data.words < 150)) return 'blocked';
  if ([401, 403, 407, 429, 503].includes(status)) return 'blocked';
  if (status === 404 || status >= 500) return 'empty';
  let p = '/';
  try { p = new URL(v.finalUrl).pathname; } catch { /* keep */ }
  if ((PRIVATE_PATH.test(p) || v.data.password) && v.data.words < 150) return 'login';
  if (v.data.words < 40 && !v.data.images.length) return 'empty';
  return null;
}

/** A jpeg of what shows first, written whole or not at all: `shots/page-<id>.jpg`. */
export async function saveCard(page: Page, dir: string, id: string) {
  const file = path.join(dir, 'shots', `page-${id}.jpg`);
  mkdirSync(path.dirname(file), { recursive: true });
  const bytes = await race(page.screenshot({ type: 'jpeg', quality: 72 }), 20_000, 'the picture');
  writeFileSync(`${file}.tmp`, bytes);
  renameSync(`${file}.tmp`, file);
  return `page-${id}.jpg`;
}

/** Pictures of the page for the models: one tall page shrunk to fit would be unreadable, so it goes in slices. */
export async function saveSlices(page: Page, dir: string, id: string, count: number, width: number, tag = 's') {
  mkdirSync(path.join(dir, 'slices'), { recursive: true });
  const height = await page.evaluate(() => Math.min(document.documentElement.scrollHeight, 60_000)).catch(() => 800);
  const out: string[] = [];
  for (let n = 0; n < count; n++) {
    const y = n * 1600;
    const h = Math.min(1600, height - y);
    if (h < 200) break;
    try {
      const bytes = await race(page.screenshot({ type: 'jpeg', quality: 75, fullPage: true, clip: { x: 0, y, width, height: h } }), 25_000, 'a slice');
      const name = `${id}-${tag}${n}.jpg`;
      writeFileSync(path.join(dir, 'slices', name), bytes);
      out.push(name);
    } catch (e) {
      log(`slice ${id}/${n}: ${(e as Error).message}`);
      break;
    }
  }
  return out;
}
