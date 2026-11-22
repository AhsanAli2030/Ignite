/**
 * An app's pages as a reader sees them, measured with no model: the website track's rendered checks (site/quality.ts) and
 * its pixel measures (site/kit-fit.ts) over the running app, signed in as someone who may open each page, on desktop and
 * phone. Pages with a [param] are reached by following the links other pages show, so only records that really exist
 * are measured. Generated apps carry no section markers: each top-level part of a page is tagged while it is measured.
 *
 *   bun studio/builder/src/app-quality.ts --self-test                     planted faults and a clean page
 *   bun studio/builder/src/app-quality.ts --app <slug> --web <port> --api <port> [--only a,b] [--shots dir]     a running app; changes nothing
 */
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { specOnDisk, type SeedUser } from './context.ts';
import { log } from './events.ts';
import { launch, newContext, quiet, signInCookies } from './shoot.ts';
import { markDecoration } from './site/inspector.ts';
import { Pixels, measureSection } from './site/kit-fit.ts';
import { qualityOn, readQuality, sentence } from './site/quality.ts';

export { qualityOn };

export type QualityPage = { id: string; title: string; path: string; surface: string; roles?: string };
/** `kit`: it is inside this kit element, so a writer can't change it: it is reported, for the kit to be fixed. */
export type AppFinding = { page: string; surface: string; where: 'page' | 'chrome'; rule: string; what: string; kit?: string };
export type AppMeasure = { findings: AppFinding[]; visited: string[]; failed: { page: string; why: string }[]; skipped: string[] };

type Opts = {
  webPort: number;
  apiPort: number;
  users: SeedUser[];
  pages: QualityPage[];
  /** The roles that may open a page: [] when anyone may. */
  rolesFor: (p: QualityPage) => string[];
  /** Only these pages; the rest are still visited if their links are needed. */
  only?: Set<string>;
  /** Give up after this long: what is measured so far stands. */
  limitMs?: number;
  /** Which pages are also measured on a phone (default: all). */
  phoneFor?: (p: QualityPage) => boolean;
  /** The role to sign in as for a page when several may open it: the one whose menu is longest (its header is the hardest to fit). */
  prefer?: (p: QualityPage) => string | undefined;
  /** A picture of every page, desktop and phone, in this folder: for a person checking what was found. */
  shots?: string;
  /** CSS laid over every page while measuring: to try a fix to the kit without generating anything. */
  css?: string;
};

const TABS = 4;
const LIMIT = 300_000;
/** One page's visit (desktop and phone, loading and reading): longer than this and it is reported, not waited for. */
const VISIT_MS = 120_000;
/** What one page gives a fixer at most. */
const MAX_PER_PAGE = 14;
const NO_DEV = 'nextjs-portal { display: none !important; }';
const HIDE_CHROME = '[data-fit-chrome] { position: static !important; visibility: hidden !important; }';
const WANTED = new Set(['contrast', 'overlap', 'clipped']);
/** A page gives a fixer only so much: what breaks the page comes before what could be better. */
const ORDER = ['nav-fit', 'overlap', 'clipped', 'squeezed', 'mid-word', 'contrast', 'screen-edge', 'cramped', 'nested-frame'];
const worst = (rule: string) => { const i = ORDER.indexOf(rule); return i < 0 ? ORDER.length : i; };

/** Marks the page's header, side bar and footer, and each top-level part of `main`. Runs in the page. */
export function tagSections(): { chrome: string[]; main: string[] } {
  const main = document.querySelector('main');
  const chrome: string[] = [];
  const parts: string[] = [];
  const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  // a full-screen photo or veil fixed behind the page is what the words stand on, not a part of the page
  const behind = (el: Element) => { const r = el.getBoundingClientRect(); return getComputedStyle(el).position === 'fixed' && r.width >= innerWidth - 1 && r.height >= innerHeight - 1 && !el.textContent?.trim(); };
  const within = (el: Element) => [...el.children].filter((c) => !behind(c));
  for (const el of document.querySelectorAll('header, aside, footer')) {
    if (main?.contains(el) || el.parentElement?.closest('header, aside, footer') || !shown(el)) continue;
    const id = `chrome-${chrome.length}`;
    el.setAttribute('data-section', id);
    el.setAttribute('data-fit-chrome', '');
    chrome.push(id);
  }
  let box: Element | null = main;
  while (box && within(box).length === 1) box = within(box)[0];
  const kids = box ? within(box).filter(shown) : [];
  for (const el of kids.length ? kids : box ? [box] : []) {
    const id = `part-${parts.length}`;
    el.setAttribute('data-section', id);
    parts.push(id);
  }
  return { chrome, main: parts };
}

/** A bar pinned inside the page lies across other things only in a full-length picture: it is measured where it stands in the page. */
function unpin() {
  for (const el of document.querySelectorAll<HTMLElement>('main *')) {
    const at = getComputedStyle(el).position;
    if (at !== 'fixed' && at !== 'sticky') continue;
    // a full-screen layer behind the page stays: unpinned it would have no height, and the words are measured against it
    const r = el.getBoundingClientRect();
    if (at === 'fixed' && r.width >= innerWidth - 1 && r.height >= innerHeight - 1 && !el.textContent?.trim()) continue;
    el.style.setProperty('position', 'static', 'important');
  }
}

/** Down the page and back, so lazy pictures load and scroll-in parts appear. Runs in the page. */
async function scrollThrough() {
  const step = Math.max(300, innerHeight * 0.7);
  for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
    window.scrollTo(0, y);
    await new Promise((r) => setTimeout(r, 90));
  }
  window.scrollTo(0, 0);
}

/**
 * Does the header keep its links on one line, inside its own box? A row that wraps inside a fixed-height bar spills out of it,
 * and the part above the page's top can't be seen at all. Runs in the page.
 */
export function navFit(): string[] {
  const out: string[] = [];
  for (const h of document.querySelectorAll('[data-fit-chrome]')) {
    if (h.tagName === 'ASIDE') continue;
    const box = h.getBoundingClientRect();
    for (const ul of h.querySelectorAll('nav ul')) {
      if (getComputedStyle(ul).display !== 'flex') continue;
      const links = [...ul.querySelectorAll<HTMLElement>('a')].filter((a) => a.getBoundingClientRect().width > 0 && getComputedStyle(a).visibility !== 'hidden' && !a.closest('li.invisible'));
      if (links.length < 2) continue;
      const rows = new Set(links.map((a) => Math.round(a.getBoundingClientRect().top / 6)));
      if (rows.size > 1) out.push(`the header's ${links.length} links wrap onto ${rows.size} lines: a header row is one line (or a side menu)`);
      const cut = links.filter((a) => { const r = a.getBoundingClientRect(); return r.top < -1 || r.top < box.top - 1 || r.bottom > box.bottom + 1; });
      if (cut.length) out.push(`${cut.length} of the header's links are cut off or lie outside it, "${cut[0].textContent?.trim().slice(0, 24)}" among them`);
    }
  }
  return out;
}

/** What one open page shows, in the words a fixer can act on. */
export async function readPage(tab: Page, pixels: Pixels, phone: boolean): Promise<{ where: 'page' | 'chrome'; rule: string; what: string; kit?: string }[]> {
  await tab.evaluate(scrollThrough);
  await tab.addStyleTag({ content: NO_DEV }).catch(() => undefined);
  await tab.waitForTimeout(300);
  const tags = await tab.evaluate(tagSections);
  await tab.evaluate(markDecoration);
  const chrome = new Set(tags.chrome);
  const out: { where: 'page' | 'chrome'; rule: string; what: string; kit?: string }[] = [];
  const suffix = phone ? ' (on a 390 px phone)' : '';
  for (const what of await tab.evaluate(navFit)) out.push({ where: 'chrome', rule: 'nav-fit', what: `${what}.${suffix}` });
  for (const f of await tab.evaluate(readQuality, { phone, skip: [], app: true })) {
    out.push({ where: chrome.has(f.section) ? 'chrome' : 'page', rule: f.rule, what: `${sentence(f).replace(/^in section \S+: /, '')}${suffix}`, ...(f.kit ? { kit: f.kit } : {}) });
  }
  const measure = async (ids: string[], where: 'page' | 'chrome') => {
    for (const id of ids) {
      // a part with no size can't be photographed: waiting for one costs half a minute and says nothing
      const at = await tab.locator(`[data-section="${id}"]`).first().boundingBox({ timeout: 1000 }).catch(() => null);
      if (!at || at.width < 1 || at.height < 1) continue;
      const { misfits } = await measureSection(tab, pixels, id, true).catch((e: Error) => { log(`measuring ${tab.url()}: ${e.message.split('\n')[0]}`); return { misfits: [] }; });
      for (const m of misfits) if (WANTED.has(m.check)) out.push({ where, rule: m.check, what: `${m.what}.${suffix}` });
    }
  };
  // the header and side bar first, as they stand; then they are hidden, so a sticky bar can't lie across the page's own pictures
  await measure(tags.chrome, 'chrome');
  await tab.addStyleTag({ content: HIDE_CHROME }).catch(() => undefined);
  await tab.evaluate(unpin);
  await measure(tags.main, 'page');
  return out;
}

type Job = { page: QualityPage; url: string; who: SeedUser | null };

/** `p`, or `fallback` once `ms` have passed: a wait on the browser that can't hold a build for ever. */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<T>((r) => { timer = setTimeout(() => r(fallback), ms); })]).finally(() => clearTimeout(timer));
}

/**
 * Every page that can be reached, on desktop and phone. A page that won't load is reported, never thrown, and the whole
 * reading ends by its deadline whatever the browser does: under load a headless Chrome has gone away mid-read, and a
 * build waited on it until Studio's watchdog gave the build up.
 */
export async function measureApp(o: Opts): Promise<AppMeasure> {
  const until = Date.now() + (o.limitMs ?? LIMIT);
  const base = `http://localhost:${o.webPort}`;
  const browser = await within<Browser | null>(launch().catch(() => null), 90_000, null);
  if (!browser) return { findings: [], visited: [], failed: [{ page: '(browser)', why: 'the browser did not start' }], skipped: o.pages.map((p) => p.id) };
  const contexts = new Map<string, Promise<{ ctx: BrowserContext; pixels: Pixels }>>();
  const contextFor = (who: SeedUser | null, phone: boolean) => {
    const key = `${who?.email ?? '(signed out)'}:${phone}`;
    let c = contexts.get(key);
    if (!c) {
      c = (async () => {
        const ctx = await newContext(browser, { mobile: phone, viewport: phone ? { width: 390, height: 844 } : undefined, reducedMotion: 'reduce' });
        if (who) await ctx.addCookies(await signInCookies(`http://localhost:${o.apiPort}`, who));
        return { ctx, pixels: new Pixels(ctx) };
      })();
      contexts.set(key, c);
    }
    return c;
  };
  const withParam = o.pages.filter((p) => p.path.includes('[')).map((p) => ({ p, re: new RegExp(`^${p.path.replace(/[.*+?^${}()|\\]/g, '\\$&').replace(/\\?\[[^/]+\]/g, '[^/]+')}/?$`) }));
  const fixedPaths = new Set(o.pages.filter((p) => !p.path.includes('[')).map((p) => p.path));
  const claimed = new Set<string>();
  const whoFor = (p: QualityPage): SeedUser | null | undefined => {
    const roles = o.rolesFor(p);
    if (!roles.length) return null;
    const want = o.prefer?.(p);
    return (want && roles.includes(want) ? o.users.find((u) => u.role === want) : undefined) ?? o.users.find((u) => roles.includes(u.role));
  };
  const queue: Job[] = [];
  const skipped: string[] = [];
  for (const p of o.pages) {
    if (p.path.includes('[')) continue;
    const who = whoFor(p);
    if (who === undefined) skipped.push(p.id);
    else queue.push({ page: p, url: base + p.path, who });
  }

  const found = new Map<string, AppFinding>();
  const failed: { page: string; why: string }[] = [];
  const visited: string[] = [];

  const visit = async (job: Job) => {
    const measure = !o.only || o.only.has(job.page.id);
    let links: string[] = [];
    for (const phone of [false, true]) {
      if (phone && (!measure || (o.phoneFor && !o.phoneFor(job.page)))) break;
      const { ctx, pixels } = await contextFor(job.who, phone);
      const tab = await ctx.newPage();
      const errors: string[] = [];
      tab.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
      try {
        const res = await tab.goto(job.url, { waitUntil: 'load', timeout: 60_000 });
        if (!res || res.status() >= 400) { failed.push({ page: job.page.id, why: `it answered ${res?.status() ?? 'nothing'}` }); return; }
        await quiet(tab);
        if (o.css) { await tab.addStyleTag({ content: o.css }); await tab.waitForTimeout(150); }
        if (!phone) links = await tab.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => (a as HTMLAnchorElement).pathname));
        if (measure) {
          if (o.shots) await tab.screenshot({ path: path.join(o.shots, `${job.page.id}-${phone ? 'phone' : 'desktop'}.png`), fullPage: true }).catch(() => undefined);
          for (const f of await readPage(tab, pixels, phone)) {
            const item: AppFinding = { page: job.page.id, surface: job.page.surface, ...f };
            found.set(`${f.where === 'chrome' ? job.page.surface : job.page.id}:${f.where}:${f.what.replace(/ \(on a 390 px phone\)$/, '')}`, item);
          }
        }
        if (errors.length) failed.push({ page: job.page.id, why: errors[0] });
      } catch (e) {
        failed.push({ page: job.page.id, why: (e as Error).message.split('\n')[0].slice(0, 200) });
      } finally {
        await tab.close().catch(() => undefined);
      }
    }
    if (measure && !visited.includes(job.page.id)) visited.push(job.page.id);
    // a record page, reached the way a person reaches it: from a link this person can see
    for (const href of links) {
      if (fixedPaths.has(href)) continue;
      for (const { p, re } of withParam) {
        if (claimed.has(p.id) || !re.test(href)) continue;
        const roles = o.rolesFor(p);
        if (roles.length && (!job.who || !roles.includes(job.who.role))) continue;
        claimed.add(p.id);
        queue.push({ page: p, url: base + href, who: job.who });
      }
    }
  };

  try {
    let active = 0;
    const reading = new Promise<void>((done) => {
      const next = () => {
        if ((!queue.length && !active) || Date.now() > until) { if (!active) done(); return; }
        while (active < TABS && queue.length && Date.now() <= until) {
          const job = queue.shift()!;
          active++;
          // a page that never settles (a script in it, or the picture reader, waiting forever) is given up on, never
          // waited for: the budget above only stops new visits, so one hung visit held the whole build
          let timer: ReturnType<typeof setTimeout> | undefined;
          const giveUp = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`it didn't settle in ${VISIT_MS / 1000} s`)), VISIT_MS); });
          void Promise.race([visit(job), giveUp])
            .catch((e: Error) => { failed.push({ page: job.page.id, why: e.message.split('\n')[0].slice(0, 200) }); })
            .finally(() => { clearTimeout(timer); active--; next(); });
        }
      };
      next();
    });
    // every visit gives up by VISIT_MS, so this is only for a browser that stops answering altogether
    await within(reading, (o.limitMs ?? LIMIT) + VISIT_MS + 15_000, undefined);
  } finally {
    await within(browser.close().catch(() => undefined), 15_000, undefined);
  }
  const unreached = withParam.filter(({ p }) => !claimed.has(p.id)).map(({ p }) => p.id);
  const perPage = new Map<string, number>();
  const findings = [...found.values()].sort((a, b) => worst(a.rule) - worst(b.rule)).filter((f) => {
    const n = (perPage.get(f.page) ?? 0) + 1;
    perPage.set(f.page, n);
    return n <= MAX_PER_PAGE;
  });
  return { findings, visited, failed, skipped: [...skipped, ...unreached, ...queue.map((j) => j.page.id)] };
}

/* ---------- proof ---------- */

const SHELL = (head: string, body: string) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:16px/1.6 Arial,sans-serif;background:#fff;color:#111}</style><header style="padding:12px 24px">${head}</header><main><div><section style="padding:24px"><h1 style="font-size:32px;line-height:1.2">A page</h1><p style="max-width:60ch">Words that are perfectly easy to read and sit in a sensible column.</p></section>${body}</div></main>`;

async function selfTest() {
  const browser = await launch();
  const ctx = await newContext(browser, { reducedMotion: 'reduce' });
  const pixels = new Pixels(ctx);
  const cases: { name: string; rule: string | null; where?: string; html: string }[] = [
    { name: 'a clean page', rule: null, html: SHELL('<a href="#h" style="display:inline-block;padding:12px 16px">Home</a>', '') },
    { name: 'a name on its own colour in the header', rule: 'contrast', where: 'chrome', html: SHELL('<span style="display:inline-block;background:#1f4a14;color:#1a3a10;padding:8px 16px;border-radius:99px">FELIPE</span>', '') },
    { name: 'a hero squeezed to one word a line', rule: 'squeezed', where: 'page', html: SHELL('', '<section style="padding:24px"><h2 style="width:90px;font-size:24px;line-height:1.3">Five chairs and your name on one</h2></section>') },
    { name: 'words lying on words', rule: 'overlap', where: 'page', html: SHELL('', '<section style="padding:24px;position:relative;height:120px"><p style="position:absolute;top:24px;left:24px;margin:0;font-size:20px">Open Tuesday to Saturday</p><p style="position:absolute;top:26px;left:30px;margin:0;font-size:20px">Five chairs in one room</p></section>') },
    { name: 'a frame inside a frame', rule: 'nested-frame', where: 'page', html: SHELL('', '<section style="padding:12px;border:1px solid #ccc"><div style="border:1px solid #ccc;padding:16px;height:160px;line-height:1.6">Revenue by week</div></section>') },
    { name: 'a veil fixed behind the whole page', rule: null, html: SHELL('', '<div style="position:fixed;inset:0;z-index:-1;background:linear-gradient(#f4f4f4,#fff)"></div>') },
  ];
  let bad = 0;
  for (const c of cases) {
    const tab = await ctx.newPage();
    await tab.setContent(c.html);
    const started = Date.now();
    const found = await readPage(tab, pixels, false);
    const seconds = (Date.now() - started) / 1000;
    await tab.close();
    const hit = c.rule ? found.filter((f) => f.rule === c.rule && (!c.where || f.where === c.where)) : found;
    // a part waited on for half a minute is as wrong as a part misread
    const ok = (c.rule ? hit.length > 0 : hit.length === 0) && seconds < 20;
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${c.name}${ok ? '' : `: ${seconds.toFixed(0)} s, found ${JSON.stringify(found).slice(0, 300)}`}`);
  }
  await browser.close();
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
}

/** What it finds on a running app, by rule. Nothing changes. */
async function onApp(slug: string, webPort: number, apiPort: number, only?: Set<string>, shots?: string, css?: string) {
  const root = process.cwd();
  const spec = specOnDisk(root, slug);
  if (!spec.manifest) throw new Error(`No manifest for ${slug}: run from the repo root (${path.join(root, 'specs', slug)})`);
  const m = spec.manifest;
  const pages = (m.frontend.pages as QualityPage[]).map((p) => ({ id: p.id, title: String(p.title ?? p.id), path: p.path, surface: p.surface, ...(p.roles ? { roles: p.roles } : {}) }));
  const groups = (m.backend?.groups ?? {}) as Record<string, string>;
  const expand = (expr: string | undefined, depth = 0): string[] => (!expr || expr === 'public' || depth > 4 ? [] : expr.split('|').map((s) => s.trim()).filter(Boolean).flatMap((r) => (r.startsWith('@') ? expand(groups[r.slice(1)], depth + 1) : [r])));
  const rolesFor = (p: QualityPage) => {
    const area = expand((m.frontend.surfaces?.[p.surface] as { access?: string } | undefined)?.access);
    const own = expand(p.roles);
    return area.length && own.length ? area.filter((r) => own.includes(r)) : area.length ? area : own;
  };
  if (shots) mkdirSync(shots, { recursive: true });
  const r = await measureApp({ webPort, apiPort, users: spec.users, pages, rolesFor, only, shots, css: css ? readFileSync(css, 'utf8') : undefined });
  const count = new Map<string, number>();
  for (const f of r.findings) count.set(f.rule, (count.get(f.rule) ?? 0) + 1);
  console.log(`${slug}: ${r.findings.length} on ${r.visited.length} pages. ${[...count].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  for (const f of r.findings) console.log(`  [${f.rule}]${f.kit ? ` <${f.kit}>` : ''} ${f.where === 'chrome' ? `(chrome ${f.surface})` : f.page}: ${f.what}`);
  if (r.failed.length) console.log(`failed: ${r.failed.map((x) => `${x.page} (${x.why})`).join('; ')}`);
  if (r.skipped.length) console.log(`not reached: ${r.skipped.join(', ')}`);
  process.exit(0);
}

if (import.meta.main) {
  const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : undefined; };
  if (process.argv.includes('--self-test')) await selfTest();
  else if (arg('app')) await onApp(arg('app')!, Number(arg('web')), Number(arg('api')), arg('only') ? new Set(arg('only')!.split(',')) : undefined, arg('shots'), arg('css'));
  else console.error('--self-test, or --app <slug> --web <port> --api <port> [--only a,b] [--shots dir]');
}
