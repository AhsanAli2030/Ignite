/**
 * App crawl — every generated page, as anonymous and as every demo account,
 * against the RUNNING app. Reports what a person would trip over:
 *   - console errors and uncaught page exceptions
 *   - API calls answering 5xx (error) or an unexpected 4xx (warning)
 *   - pages still spinning after the load budget ("loads forever")
 *   - "You don't have access" / error panels on a page the role may open
 *   - NaN, Invalid Date, [object Object], undefined in visible text
 *   - gates: a role outside a surface must be sent away, not shown its content
 *
 *   bun test/app/crawl.ts <app> [--web=URL] [--api=URL] [--as=email|anonymous] [--only=page-id,…] [--login=email:password …]
 *                             [--shots] [--mobile] [--dark]
 *
 * --mobile crawls at phone size (390×844, touch); --dark in dark mode.
 * playwright-core is loaded from EDGE_PLAYWRIGHT (installed outside the repo)
 * and drives the system Chrome. Screenshots: test/app/.out/<app>/shots[-mobile][-dark]/.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadApp, rolesOf, type AppModel } from '../../src/app/model';
import { CHROME, PLAYWRIGHT } from '../edge/lib/env';
import { BAD_TEXT, CONSOLE_NOISE, watchAssets } from './page-text';

type Level = 'error' | 'warn';
interface Issue {
  who: string;
  page: string;
  level: Level;
  what: string;
}
type Call = (method: string, url: string, body?: unknown) => Promise<{ status: number; body: any }>;
interface Account {
  label: string;
  email?: string;
  password?: string;
  role?: string;
}

const args = process.argv.slice(2);
const app = args.find((a) => !a.startsWith('--'));
if (!app) {
  console.error('usage: bun test/app/crawl.ts <app> [--web=URL] [--api=URL] [--as=email] [--only=ids] [--shots]');
  process.exit(2);
}
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const loaded = loadApp(app);
if (!loaded.model) {
  console.error(loaded.diagnostics.format());
  process.exit(1);
}
const model: AppModel = loaded.model;
const WEB = flag('web') ?? `http://localhost:${model.webPort}`;
const API = `${flag('api') ?? `http://localhost:${model.apiPort}`}/apis/v1`;
const ONLY = flag('only')?.split(',');
const MOBILE = args.includes('--mobile');
const DARK = args.includes('--dark');
const SHOTS = args.includes('--shots') ? join(import.meta.dir, '.out', app, `shots${MOBILE ? '-mobile' : ''}${DARK ? '-dark' : ''}`) : undefined;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const fe = model.frontend;
const pages = fe.pages.filter((p) => !ONLY || ONLY.includes(p.id));
// Demo accounts from the manifest, plus any `--login=email:password` (e.g. for a spec without demo accounts).
const extra = args.filter((a) => a.startsWith('--login=')).map((a) => a.slice(8).split(':'));
const accounts: Account[] = [
  { label: 'anonymous' },
  ...(fe.auth.demoAccounts ?? []).map((a) => ({ label: a.label, email: a.email, password: a.password })),
  ...extra.map(([email, password]) => ({ label: email, email, password })),
];
const asFilter = flag('as');
const issues: Issue[] = [];
let visits = 0;

/** Can `role` (undefined = anonymous) open this page per the manifest? */
function allowed(page: (typeof pages)[number], role: string | undefined): boolean {
  const surface = fe.surfaces[page.surface];
  const surfaceRoles = rolesOf(model, surface.access);
  if (surfaceRoles.length && (!role || !surfaceRoles.includes(role))) return false;
  const pageRoles = rolesOf(model, page.roles);
  return !pageRoles.length || (!!role && pageRoles.includes(role));
}

async function main() {
  const { chromium } = await import(PLAYWRIGHT);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    // Accounts run side by side (one browser context each); pages within an account run in order.
    await Promise.all(accounts.filter((a) => !asFilter || asFilter === (a.email ?? 'anonymous')).map((acct) => crawlAs(browser, acct)));
  } finally {
    await browser.close();
  }
}

async function crawlAs(browser: any, acct: Account) {
  const ctx = await browser.newContext({
    viewport: MOBILE ? { width: 390, height: 844 } : { width: 1360, height: 900 },
    ...(MOBILE ? { isMobile: true, hasTouch: true } : {}),
    colorScheme: DARK ? 'dark' : 'light',
    timezoneId: 'America/New_York',
  });
  if (DARK) {
    // As if the visitor picked dark with the toggle: next-themes' choice, plus the marker that
    // stops AppBoot from re-applying the manifest's default mode (runtime/web/boot.tsx).
    await ctx.addInitScript(
      ([key, mode]: [string, string]) => {
        localStorage.setItem('theme', 'dark');
        if (mode) localStorage.setItem(key, mode);
      },
      [`appkit-mode-${model.name}`, fe.theme?.mode ?? ''],
    );
  }
  const who = acct.email ?? 'anonymous';
  // API calls go through the page's own fetch (cookies land in the browser context,
  // exactly as for a person); playwright's request API mis-parses cookies under bun.
  const helper = await ctx.newPage();
  await helper.goto(`${WEB}${fe.pages.find((p) => p.id === fe.auth.signInPage)?.path ?? '/'}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const call: Call = (method, url, body) =>
    helper.evaluate(
      async ([m, u, b]: [string, string, unknown]) => {
        const r = await fetch(u, { method: m, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : undefined, body: b ? JSON.stringify(b) : undefined });
        let j: any = null;
        try {
          j = await r.json();
        } catch {
          /* empty body */
        }
        return { status: r.status, body: j };
      },
      [method, url, body],
    );
  if (acct.email) {
    const r = await call('POST', `${API}/auth/login`, { email: acct.email, password: acct.password });
    if (r.status >= 300) {
      issues.push({ who, page: '(login)', level: 'error', what: `login failed: ${r.status}` });
      await ctx.close();
      return;
    }
    acct.role = (await call('GET', `${API}/auth/me`)).body?.user?.roles?.[0];
  }
  const t0 = Date.now();
  let n = 0;
  for (const page of pages) {
    if (!allowed(page, acct.role)) continue;
    const url = await resolveUrl(call, page);
    if (!url) {
      issues.push({ who, page: page.id, level: 'warn', what: 'no sample record for its route params — skipped' });
      continue;
    }
    await visit(ctx, who, page.id, url);
    n++;
  }
  // Gates: one page per surface this account may NOT open.
  for (const [id, surface] of Object.entries(fe.surfaces)) {
    const home = fe.pages.find((p) => p.id === surface.home);
    if (!home || allowed(home, acct.role) || home.path.includes('[')) continue;
    await gate(ctx, who, home.id, `${WEB}${home.path}`, id);
  }
  console.log(`  ${who.padEnd(28)} ${String(n).padStart(2)} pages  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await ctx.close();
}

/** Fill `[param]` segments from a real record the account can read. */
async function resolveUrl(call: Call, page: (typeof pages)[number]): Promise<string | undefined> {
  let path = page.path;
  for (const m of page.path.matchAll(/\[(\w+)\]/g)) {
    const param = m[1];
    const bind = Object.values(page.load ?? {}).find((l: any) => l.by && Object.values(l.by).includes(`$param.${param}`)) as any;
    if (!bind?.entity) return undefined;
    const key = Object.entries(bind.by).find(([, v]) => v === `$param.${param}`)![0];
    const e = model.entity.get(bind.entity)!;
    const url = bind.source === 'public' ? `${API}/${model.name}/shop/${e.path}?limit=1` : `${API}/${model.name}/${e.path}?limit=1`;
    const r = await call('GET', url);
    if (r.status >= 300) return undefined;
    const row = r.body?.data?.[0];
    if (row?.[key] == null) return undefined;
    path = path.replace(`[${param}]`, encodeURIComponent(String(row[key])));
  }
  return `${WEB}${path}`;
}

/**
 * Wait until the page has rendered and no spinner is left. Not "networkidle":
 * the notification bell polls, so a signed-in page is never network-idle.
 */
async function settle(p: any): Promise<boolean> {
  await p.waitForLoadState('load', { timeout: 60_000 }).catch(() => undefined);
  await p.waitForTimeout(400); // let the first client-side queries start
  const deadline = Date.now() + 12_000;
  let quiet = 0;
  while (Date.now() < deadline) {
    quiet = (await p.locator('.animate-spin').count()) === 0 ? quiet + 1 : 0;
    if (quiet >= 3) return true; // spinner-free for ~750ms
    await p.waitForTimeout(250);
  }
  return false;
}

async function visit(ctx: any, who: string, id: string, url: string) {
  visits++;
  const p = await ctx.newPage();
  const add = (level: Level, what: string) => issues.push({ who, page: id, level, what });
  p.on('console', (m: any) => {
    if (m.type() !== 'error') return;
    const text: string = m.text();
    // The browser also logs every failed fetch; those are reported from `response` below.
    if (CONSOLE_NOISE.test(text)) return;
    add('error', `console: ${text.slice(0, 300)}`);
  });
  p.on('pageerror', (e: Error) => add('error', `exception: ${e.message.slice(0, 300)}`));
  watchAssets(p, WEB, API, (what) => add('error', `asset: ${what}`));
  p.on('response', (r: any) => {
    const u: string = r.url();
    if (!u.startsWith(API)) return;
    const s: number = r.status();
    const path = u.slice(API.length).split('?')[0];
    if (s >= 500) add('error', `${r.request().method()} ${path} → ${s}`);
    else if (s >= 400 && !(who === 'anonymous' && /^\/auth\/(me|refresh)$/.test(path))) add('warn', `${r.request().method()} ${path} → ${s}`);
  });
  try {
    const res = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    if (res && res.status() >= 400) add('error', `page answered ${res.status()}`);
    if (!(await settle(p))) add('error', 'still loading after 12s');
    const final = p.url();
    if (final.split('?')[0] !== url.split('?')[0]) add('warn', `redirected to ${final.replace(WEB, '')}`);
    const text: string = await p.locator('body').innerText();
    for (const [re, name] of BAD_TEXT) {
      const hit = re.exec(text);
      if (hit) add('error', `shows "${name}" … ${text.slice(Math.max(0, hit.index - 60), hit.index + 40).replace(/\s+/g, ' ')}`);
    }
    // QueryState marks its failure panels (runtime/web/ui.tsx).
    for (const [state, level, what] of [
      ['denied', 'error', 'a block says "You don\'t have access to this"'],
      ['error', 'error', 'a block failed to load'],
      ['not-found', 'warn', 'a block says "Not found."'],
    ] as const) {
      const texts: string[] = await p.locator(`[data-query="${state}"]`).allInnerTexts().catch(() => []);
      for (const t of texts) add(level, `${what}${state === 'error' ? `: ${t.trim().slice(0, 160)}` : ''}`);
    }
    if (SHOTS) await shoot(p, join(SHOTS, `${who.replace(/[^a-z0-9]+/gi, '_')}__${id}.png`));
  } catch (err) {
    add('error', `navigation failed: ${(err as Error).message.split('\n')[0]}`);
  } finally {
    await p.close();
  }
}

/**
 * Whole-page screenshot. Shells that scroll an inner pane (the console) and lazy images below the
 * fold defeat `fullPage`, so the viewport first grows to the tallest scrolling content and the
 * shot waits for every image to arrive (and fade in).
 */
async function shoot(p: any, path: string) {
  const { width, height } = p.viewportSize();
  const tall: number = await p.evaluate(() => {
    let h = document.documentElement.scrollHeight;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('main, main *, body > div *'))) {
      if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
        h = Math.max(h, el.getBoundingClientRect().top + window.scrollY + el.scrollHeight + 64);
      }
    }
    return Math.ceil(h);
  });
  if (tall > height) {
    await p.setViewportSize({ width, height: Math.min(tall, 12_000) });
    await p.waitForTimeout(250);
  }
  await p
    .waitForFunction(() => Array.from(document.images).every((i) => i.complete), null, { timeout: 10_000 })
    .catch(() => undefined);
  await p.waitForTimeout(450); // image fade-in
  await p.screenshot({ path, fullPage: true });
  if (tall > height) await p.setViewportSize({ width, height });
}

async function gate(ctx: any, who: string, id: string, url: string, surface: string) {
  const p = await ctx.newPage();
  try {
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await settle(p);
    // the gate sends them away once the session is known: under load that takes a few seconds (QA 2026-11-28: a false error)
    const here = url.replace(WEB, '').split('?')[0];
    await p.waitForURL((u: URL) => u.pathname !== here, { timeout: 8_000 }).catch(() => {});
    const final = p.url().replace(WEB, '');
    const stayed = final.split('?')[0] === here;
    const text: string = await p.locator('body').innerText();
    // the gate's own waiting state: a spinner and nothing of the surface
    const nothing = (await p.locator('main, [data-frame]').count()) === 0 && text.trim().length < 40;
    // Staying is fine only if the page shows a sign-in prompt / no-access note instead of content.
    if (stayed && !nothing && !/sign in|log in|don.t have access|not allowed/i.test(text)) {
      issues.push({ who, page: id, level: 'error', what: `gate: ${surface} surface rendered for a role outside it` });
    }
  } catch (err) {
    issues.push({ who, page: id, level: 'warn', what: `gate check failed: ${(err as Error).message.split('\n')[0]}` });
  } finally {
    await p.close();
  }
}

const started = Date.now();
await main();
const errors = issues.filter((i) => i.level === 'error');
const warns = issues.filter((i) => i.level === 'warn');
for (const i of [...errors, ...warns]) console.log(`  ${i.level === 'error' ? '✗' : '!'} ${i.who.padEnd(26)} ${i.page.padEnd(22)} ${i.what}`);
console.log(`\n${errors.length ? '✗' : '✓'} crawl ${app}: ${visits} page visits, ${errors.length} error(s), ${warns.length} warning(s) in ${((Date.now() - started) / 1000).toFixed(0)}s`);
process.exit(errors.length ? 1 : 0);
