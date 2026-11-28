/**
 * The running site, looked at by Studio (no model). One browser, at most four tabs at once, for two jobs: a quick look
 * at one section the moment it lands, so its own writer hears about a problem in the same tool call; and the final
 * visit to every page on desktop and phone (and dark, when the look has it), which takes the Build page's pictures.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import type { PlanPage, SiteForm, SiteFormField } from 'studio-shared';
import { log } from '../events.ts';
import { launch } from '../shoot.ts';
import { NO_CHROME, Pixels, measureSection, type Misfit } from './kit-fit.ts';
import { readQuality, sentence, siteQualityMode, UNREADABLE } from './quality.ts';

/** `quality`: what a reader would notice. It gets one polish round, and never fails a build or leaves a gap. */
export type Issue = { level: 'error' | 'warn' | 'quality'; page: string; what: string; rule?: string };
export type Mode = 'desktop' | 'mobile' | 'dark';

const MAX_TABS = 4;
/** A section's quick look gives up rather than hold its writer: the final visit still sees the page. */
const QUICK_LIMIT = 25_000;
/** How long the pixel checks of one page may take before they are given up: the build doesn't wait on polish. */
const LEGIBILITY_LIMIT = 90_000;
/** What one page's polish fixer is given at most. */
const MAX_QUALITY = 14;
const NOISE = [/favicon/i, /Download the React DevTools/i, /\[HMR\]/, /\[Fast Refresh\]/, /webpack-hmr|turbopack-hmr/i, /Failed to load resource/i, /google\.com\/maps|maps\.g(oogle|static)/i];
const VIEW: Record<Mode, { width: number; height: number }> = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 }, dark: { width: 1280, height: 800 } };

/** What a section may hold on purpose and isn't read for legibility. Runs in the page. */
export function markDecoration() {
  const faint = (el: Element) => { let o = 1; for (let a: Element | null = el; a; a = a.parentElement) o *= parseFloat(getComputedStyle(a).opacity || '1'); return o < 0.5; };
  // words drawn for the eye under a name for the ear are words a visitor reads: SplitText names its heading with aria-label and hides its visible words
  // from the ear (aria-hidden), so skipping everything aria-hidden left every animated hero headline unread (2026-11-27: a farm's pale words on a bright
  // sky passed every check)
  const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase();
  const drawnWords = (el: Element) => { const label = squash(el.parentElement?.getAttribute('aria-label')); return !!label && squash(el.textContent) === label; };
  for (const el of document.querySelectorAll<HTMLElement>('[data-section], [data-section] *')) {
    if ((el.getAttribute('aria-hidden') === 'true' && !drawnWords(el)) || faint(el)) el.setAttribute('data-fit-skip', '');
    // a frame pinned to the screen lands across other things only in a full-length picture
    const at = getComputedStyle(el).position;
    if ((at === 'fixed' || at === 'sticky') && !(el.textContent ?? '').trim()) el.style.visibility = 'hidden';
  }
}

export class Inspector {
  private browser: Browser | null = null;
  private contexts: Partial<Record<Mode, BrowserContext>> = {};
  private starting: Promise<boolean> | null = null;
  private up = false;
  private free = MAX_TABS;
  private waiting: (() => void)[] = [];

  constructor(readonly base: string) {}

  private start(): Promise<boolean> {
    this.starting ??= (async () => {
      try {
        this.browser = await launch();
        for (const m of ['desktop', 'mobile', 'dark'] as const) {
          this.contexts[m] = await this.browser.newContext({ viewport: VIEW[m], deviceScaleFactor: 1, colorScheme: m === 'dark' ? 'dark' : 'light', isMobile: m === 'mobile', hasTouch: m === 'mobile' });
        }
        return true;
      } catch (e) {
        log(`no browser: ${(e as Error).message}`);
        return false;
      }
    })();
    return this.starting;
  }

  /** Opens the browser early, so the first look doesn't wait for it. */
  warm() {
    void this.start();
  }

  /** The site answers, within `ms`. */
  async siteUp(ms: number): Promise<boolean> {
    if (this.up) return true;
    const until = Date.now() + ms;
    while (Date.now() < until) {
      try {
        await fetch(this.base, { signal: AbortSignal.timeout(4000), redirect: 'manual' });
        this.up = true;
        return true;
      } catch {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    return false;
  }

  private async tab<T>(mode: Mode, use: (page: Page) => Promise<T>): Promise<T> {
    // a retry with every part already written reaches its first look before the browser warmed up in the background
    if (!(await this.start()) || !this.contexts[mode]) throw new Error('The browser for the page checks could not start');
    if (this.free === 0) await new Promise<void>((r) => this.waiting.push(r));
    else this.free--;
    const page = await this.contexts[mode]!.newPage();
    try {
      return await use(page);
    } finally {
      await page.close().catch(() => undefined);
      const next = this.waiting.shift();
      if (next) next();
      else this.free++;
    }
  }

  /**
   * One landed section (or 'header' / 'footer') on desktop and phone: what is wrong with it, as sentences its writer
   * can act on. `names`: its file and component, which errors must mention to be its own. Empty when the site isn't up
   * yet or the look ran out of time: never a reason to hold a writer.
   */
  async section(pagePath: string, target: string, names: string[]): Promise<string[]> {
    if (!(await this.start()) || !(await this.siteUp(20_000))) return [];
    const look = async (mode: 'desktop' | 'mobile') => {
      const limit = new Promise<string[]>((r) => setTimeout(() => r([]), QUICK_LIMIT));
      const found = await Promise.race([limit, this.tab(mode, (page) => this.quick(page, pagePath, target, names)).catch(() => [] as string[])]);
      return found.map((w) => `${w}${mode === 'mobile' ? ' (on a 390 px phone)' : ''}`);
    };
    const [desktop, mobile] = await Promise.all([look('desktop'), look('mobile')]);
    return [...new Set([...desktop, ...mobile])].slice(0, 6);
  }

  private async quick(page: Page, pagePath: string, target: string, names: string[]): Promise<string[]> {
    return (await this.quickMany(page, pagePath, [{ target, names }])).get(target) ?? [];
  }

  /**
   * Several landed parts of one page, in one load of it: each one's problems by its target. An error is a part's when it names its file or component;
   * a page that fails to render is each part's whose name its overlay has.
   */
  private async quickMany(page: Page, pagePath: string, targets: { target: string; names: string[] }[]): Promise<Map<string, string[]>> {
    const out = new Map(targets.map((x) => [x.target, new Set<string>()]));
    const mineOf = (t: string) => targets.filter((x) => x.names.some((n) => t.includes(n)));
    page.on('pageerror', (e) => { for (const x of mineOf(`${e.message}\n${e.stack ?? ''}`)) out.get(x.target)!.add(`It throws in the browser: ${e.message.slice(0, 300)}`); });
    page.on('console', (m) => { if (m.type() === 'error' && !NOISE.some((r) => r.test(m.text()))) for (const x of mineOf(m.text())) out.get(x.target)!.add(`The browser console says: ${m.text().slice(0, 300)}`); });
    const done = () => new Map([...out].map(([k, v]) => [k, [...v]]));
    const res = await page.goto(this.base + pagePath, { waitUntil: 'load', timeout: QUICK_LIMIT - 2000 });
    const overlay = async () => page.evaluate(() => document.querySelector('nextjs-portal')?.shadowRoot?.textContent?.slice(0, 1200) ?? '');
    if (!res || res.status() >= 500) {
      const t = await overlay();
      for (const x of mineOf(t)) out.get(x.target)!.add(`The page fails to render: ${t.slice(0, 400)}`);
      return done();
    }
    for (const { target } of targets) {
      for (const w of await this.look(page, target, overlay, (t) => targets.find((x) => x.target === target)!.names.some((n) => t.includes(n)))) out.get(target)!.add(w);
    }
    return done();
  }

  /** One part as the page shows it now: what is wrong with it, in sentences its writer can act on. */
  private async look(page: Page, target: string, overlay: () => Promise<string>, mine: (t: string) => boolean): Promise<string[]> {
    const out = new Set<string>();
    const found = await page.evaluate(async (want: string) => {
      const pick = (): Element | null => {
        if (want === 'header') return document.querySelector('header');
        if (want === 'footer') return [...document.querySelectorAll('footer')].pop() ?? null;
        return document.querySelector(`[data-section="${want}"]`);
      };
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      await wait(250);
      const root = pick();
      if (!root) return { missing: true, wide: [] as string[], broken: [] as string[] };
      ((root.firstElementChild ?? root) as HTMLElement).scrollIntoView({ block: 'center' });
      // pictures in view get a moment to arrive; one that is slow isn't judged here
      const inView = (i: HTMLImageElement) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
      for (let t = 0; t < 1500; t += 150) {
        await wait(150);
        if ([...root.querySelectorAll('img')].filter(inView).every((i) => i.complete)) break;
      }
      const vw = document.documentElement.clientWidth;
      const wide = [...root.querySelectorAll<HTMLElement>('*')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('[data-marquee],[aria-roledescription="carousel"]'); })
        .filter((el) => { let a = el.parentElement; while (a && a !== document.body) { const o = getComputedStyle(a).overflowX; if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return false; a = a.parentElement; } return true; })
        .slice(0, 3).map((el) => `<${el.tagName.toLowerCase()} class="${typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 5).join(' ') : ''}">`);
      const broken = [...root.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).map((i) => decodeURIComponent(i.currentSrc || i.src).slice(0, 160)).slice(0, 3);
      return { missing: false, wide, broken };
    }, target);
    if (found.missing) {
      const t = await overlay();
      if (mine(t)) out.add(`The page shows an error: ${t.slice(0, 400)}`);
      return [...out];
    }
    if (found.wide.length) out.add(`It is wider than the screen, so the page scrolls sideways: ${found.wide.join(', ')}`);
    for (const b of found.broken) out.add(`A picture shows nothing: ${b}. Use another one you are sure of, or remove it.`);
    return [...out];
  }

  /**
   * The parts of one page that landed since its last look, on desktop and phone, one load each: their problems by target (the phone's said so). With `shot`,
   * the page's first screen on desktop is photographed after (the Build page's picture of a page that is written). Nothing when the site isn't up in `wait`.
   */
  async sections(pagePath: string, targets: { target: string; names: string[] }[], o: { shot?: string; wait?: number } = {}): Promise<{ issues: Map<string, string[]>; shot: boolean } | null> {
    if (!(await this.start()) || !(await this.siteUp(o.wait ?? 240_000))) return null;
    const look = async (mode: 'desktop' | 'mobile') => {
      const limit = new Promise<Map<string, string[]>>((r) => setTimeout(() => r(new Map()), QUICK_LIMIT * 2));
      return Promise.race([limit, this.tab(mode, async (page) => {
        const found = await this.quickMany(page, pagePath, targets);
        if (mode === 'desktop' && o.shot) {
          await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
          await page.waitForTimeout(300);
          await page.screenshot({ path: o.shot }).catch(() => undefined);
        }
        return found;
      }).catch(() => new Map<string, string[]>())]);
    };
    const [desktop, mobile] = await Promise.all([look('desktop'), look('mobile')]);
    const issues = new Map(targets.map(({ target }) => [target, [...new Set([...(desktop.get(target) ?? []), ...(mobile.get(target) ?? []).map((w) => `${w} (on a 390 px phone)`)])].slice(0, 6)]));
    return { issues, shot: !!o.shot && existsSync(o.shot) };
  }

  /**
   * Ready-made sections as they stand on this site, in its own colours and type, on desktop and phone: what kit-fit proves of
   * every look in general, proved of this one. Motion off, so each is seen as it finally rests. Misfits by section id.
   * `writtenSections`: the sections writers wrote, read for legibility only.
   */
  async fit(pagePath: string, ids: string[], writtenSections = false): Promise<Map<string, Misfit[]>> {
    const found = new Map<string, Misfit[]>(ids.map((id) => [id, []]));
    if (!(await this.start()) || !this.browser || !(await this.siteUp(120_000))) return found;
    for (const mode of ['desktop', 'mobile'] as const) {
      const context = await this.browser.newContext({ viewport: VIEW[mode], deviceScaleFactor: 1, isMobile: mode === 'mobile', hasTouch: mode === 'mobile', reducedMotion: 'reduce', colorScheme: 'light' });
      const pixels = new Pixels(context);
      try {
        const page = await context.newPage();
        await page.goto(this.base + pagePath, { waitUntil: 'load', timeout: 120_000 });
        await page.addStyleTag({ content: NO_CHROME });
        // a dev server hydrates seconds after `load`: what enters the screen before that never plays its entrance
        await page.waitForSelector('html[data-hydrated]', { timeout: 60_000 }).catch(() => undefined);
        await page.evaluate(async () => {
          const step = Math.max(300, innerHeight * 0.7);
          for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(800);
        // a writer's section may hold decoration on purpose, and faint words are decoration or an entrance caught halfway
        if (writtenSections) await page.evaluate(markDecoration);
        for (const id of ids) {
          const { misfits, missing } = await measureSection(page, pixels, id);
          if (missing) log(`fit ${pagePath}: ${id} wasn't on the page to measure (${mode})`);
          found.get(id)!.push(...misfits.map((m) => ({ ...m, what: `${m.what}${mode === 'mobile' ? ' (on a phone)' : ''}` })));
        }
      } catch (e) {
        // a look that couldn't finish isn't a misfit: the final visit still sees the page
        log(`fit ${pagePath}: ${(e as Error).message.split('\n')[0]}`);
      } finally {
        await context.close().catch(() => undefined);
      }
    }
    return found;
  }

  /**
   * A ready-made section with what lies above and below it, as a person scrolling past would see it, marked so a reader knows
   * which one is meant. Empty when it can't be taken.
   */
  async sectionInContext(pagePath: string, ids: string[]): Promise<Map<string, Buffer>> {
    const shots = new Map<string, Buffer>();
    if (!(await this.start()) || !this.browser) return shots;
    const context = await this.browser.newContext({ viewport: VIEW.desktop, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'light' });
    try {
      const page = await context.newPage();
      await page.goto(this.base + pagePath, { waitUntil: 'load', timeout: 120_000 });
      await page.addStyleTag({ content: NO_CHROME });
      await page.waitForSelector('html[data-hydrated]', { timeout: 60_000 }).catch(() => undefined);
      await page.evaluate(async () => {
        const step = Math.max(300, innerHeight * 0.7);
        for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(800);
      for (const id of ids) {
        const box = await page.evaluate((want) => {
          const all = [...document.querySelectorAll('[data-section]')];
          const at = all.findIndex((e) => e.getAttribute('data-section') === want);
          const rect = (e: Element | undefined) => { const r = e?.firstElementChild?.getBoundingClientRect(); return r ? { top: r.top + scrollY, bottom: r.bottom + scrollY } : null; };
          const me = rect(all[at]);
          if (!me) return null;
          all[at].firstElementChild?.setAttribute('style', `${all[at].firstElementChild?.getAttribute('style') ?? ''};outline:3px dashed #ff00d4;outline-offset:-3px`);
          const room = 420;
          const above = rect(all[at - 1]);
          const below = rect(all[at + 1]);
          return { y: Math.max(0, above ? Math.max(above.top, me.top - room) : me.top), bottom: below ? Math.min(below.bottom, me.bottom + room) : me.bottom, width: document.documentElement.clientWidth };
        }, id);
        if (!box) continue;
        const clip = { x: 0, y: box.y, width: box.width, height: Math.min(3200, box.bottom - box.y) };
        shots.set(id, await page.screenshot({ fullPage: true, clip }));
        await page.evaluate((want) => {
          const el = document.querySelector(`[data-section="${want}"]`)?.firstElementChild;
          el?.setAttribute('style', (el.getAttribute('style') ?? '').replace(/;?outline:3px dashed #ff00d4;outline-offset:-3px/, ''));
        }, id);
      }
    } catch (e) {
      log(`pictures of ${pagePath}: ${(e as Error).message.split('\n')[0]}`);
    } finally {
      await context.close().catch(() => undefined);
    }
    return shots;
  }

  /**
   * Words that can't be read against what is behind them, words lying on words, words cut off: what kit-fit measures on a
   * ready-made section, measured on the sections writers wrote. Empty if it can't finish in time: polish never holds a build.
   */
  async legibility(p: PlanPage): Promise<Issue[]> {
    const ids = p.sections.filter((s) => !s.block).map((s) => s.id);
    const mode = siteQualityMode();
    if (mode === 'off' || !ids.length) return [];
    // in `legible` only words that clearly can't be read are a fault (a fixer); the rest is noted, never a round of its own
    const level = (unreadable: boolean): Issue['level'] => (mode === 'full' ? 'quality' : unreadable ? 'error' : 'warn');
    const limit = new Promise<Map<string, Misfit[]>>((r) => setTimeout(() => r(new Map()), LEGIBILITY_LIMIT));
    const found = await Promise.race([limit, this.fit(p.path, ids, true).catch(() => new Map<string, Misfit[]>())]);
    const issues: Issue[] = [];
    for (const [id, misfits] of found) {
      // a heading drawn word by word (SplitText) is measured word by word: one line for its words, or a single heading fills the fixer's list
      const faint = new Map<string, { words: string[]; worst: number; need: string; where: string }>();
      for (const m of misfits) {
        if (m.check !== 'contrast' && m.check !== 'overlap' && m.check !== 'clipped') continue;
        const w = m.check === 'contrast' ? /^"(.+?)" is ([\d.]+):1 against what is behind it, and needs ([\d.]+):1(.*)$/.exec(m.what) : null;
        if (!w) { issues.push({ level: level(false), page: p.path, rule: m.check, what: `in section ${id}: ${m.what}.` }); continue; }
        const g = faint.get(`${w[3]}|${w[4]}`) ?? { words: [], worst: Infinity, need: w[3], where: w[4] };
        if (!g.words.includes(w[1])) g.words.push(w[1]);
        g.worst = Math.min(g.worst, Number(w[2]));
        faint.set(`${w[3]}|${w[4]}`, g);
      }
      for (const g of faint.values()) {
        const said = g.words.length > 1 ? `the words "${g.words.join(' / ').slice(0, 110)}" are, at worst, ${g.worst.toFixed(2)}:1 against what is behind them, and need` : `"${g.words[0]}" is ${g.worst.toFixed(2)}:1 against what is behind it, and needs`;
        issues.push({ level: level(g.worst / Number(g.need) < UNREADABLE), page: p.path, rule: 'contrast', what: `in section ${id}: ${said} ${g.need}:1${g.where}.` });
      }
    }
    return [...new Map(issues.map((i) => [i.what, i])).values()].slice(0, MAX_QUALITY);
  }

  /** The full visit to one page in one mode: a slow scroll down, everything that went wrong, and a picture. */
  visit(p: PlanPage, mode: Mode, shot: string | null): Promise<Issue[]> {
    return this.tab(mode, (page) => this.tour(page, p, mode, shot));
  }

  private async tour(page: Page, p: PlanPage, mode: Mode, shot: string | null): Promise<Issue[]> {
    const issues: Issue[] = [];
    const say = (level: Issue['level'], what: string) => issues.push({ level, page: p.path, what: mode === 'desktop' ? what : `${what} (${mode})` });
    const seen = new Set<string>();
    const once = (level: Issue['level'], what: string) => { if (!seen.has(what)) { seen.add(what); say(level, what); } };
    page.on('pageerror', (e) => once('error', `Page error: ${e.message.slice(0, 300)}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (!NOISE.some((r) => r.test(t))) once('error', `Console error: ${t.slice(0, 300)}`);
    });
    page.on('response', (r) => {
      if (r.request().resourceType() === 'image' && r.status() >= 400) once('error', `A picture is missing (${r.status()}): ${r.url().slice(0, 160)}. Use another one, or remove it.`);
    });
    page.on('requestfailed', (r) => {
      if (r.resourceType() === 'image' && !/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) once('warn', `A picture didn't load: ${r.url().slice(0, 160)}`);
    });
    try {
      const res = await page.goto(this.base + p.path, { waitUntil: 'load', timeout: 120_000 });
      if (!res || res.status() >= 400) { say('error', `The page answered ${res?.status() ?? 'nothing'}`); return issues; }
      // a slow scroll to the bottom and back: lazy pictures load, reveals play, sticky parts run
      await page.evaluate(async () => {
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        const step = Math.max(300, window.innerHeight * 0.7);
        for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await wait(160); }
        window.scrollTo(0, document.documentElement.scrollHeight);
        await wait(700);
      });
      const found = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const wide = [...document.querySelectorAll<HTMLElement>('body *')]
          .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('[data-marquee],[aria-roledescription="carousel"]'); })
          .filter((el) => { let a = el.parentElement; while (a && a !== document.body) { const o = getComputedStyle(a).overflowX; if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return false; a = a.parentElement; } return true; })
          .slice(0, 3).map((el) => `${el.closest('[data-section]') ? `[in section ${el.closest('[data-section]')!.getAttribute('data-section')}] ` : ''}${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.split(/\s+/).slice(0, 3).join('.')}` : ''}`);
        const hidden = [...document.querySelectorAll<HTMLElement>('[data-reveal]')].filter((el) => getComputedStyle(el).opacity === '0' && el.getBoundingClientRect().height > 0).length;
        const brokenImgs = [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src).slice(0, 3);
        // a word drawn on two lines: words of five letters or more, in the page's visible text (a heading too big for its column breaks inside a word,
        // as "apartme|nts" and "Hussai|n" did on 2026-11-27); not addresses or links, not words hyphenated on purpose, not text hidden for screen readers
        const broken: string[] = [];
        const range = document.createRange();
        const walk = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n && broken.length < 3; n = walk.nextNode()) {
          const text = n.textContent ?? '', el = n.parentElement;
          if (!el || text.trim().length < 5 || /@|:\/\/|www\./.test(text) || el.closest('a[href^="mailto:"], a[href^="tel:"], [data-marquee], script, style, code, pre')) continue;
          const box = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (box.width <= 2 || box.height <= 2 || cs.visibility === 'hidden' || cs.hyphens === 'auto') continue;
          for (const m of text.matchAll(/\p{L}{5,}/gu)) {
            range.setStart(n, m.index!); range.setEnd(n, m.index! + m[0].length);
            const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0).map((r) => Math.round(r.top / 4)));
            if (lines.size < 2) continue;
            // not where a visitor sees it: off the screen, or in a box of a pixel or two that clips it (a form's honeypot, text for screen readers)
            let hidden = box.right < 0 || box.left > vw;
            for (let a: HTMLElement | null = el; a && !hidden && a !== document.body; a = a.parentElement) {
              const r = a.getBoundingClientRect(), o = getComputedStyle(a);
              hidden = (r.width <= 2 || r.height <= 2) && (o.overflow !== 'visible' || o.clip !== 'auto' || o.clipPath !== 'none');
            }
            if (hidden) break;
            const at = el.closest('[data-section]')?.getAttribute('data-section');
            broken.push(`"${m[0]}"${at ? ` in section ${at}` : ''}`);
            break;
          }
        }
        return {
          broken,
          overflow: document.documentElement.scrollWidth > vw + 1, wide,
          h1: document.querySelectorAll('h1').length,
          hidden, brokenImgs,
          words: (document.querySelector('main')?.textContent ?? '').trim().split(/\s+/).length,
          overlay: !!document.querySelector('nextjs-portal')?.shadowRoot?.querySelector('[data-nextjs-dialog], [data-nextjs-error-overlay-nav]'),
        };
      });
      if (found.overlay) say('error', 'The page shows Next.js\'s error overlay');
      if (found.overflow) say('error', `The page scrolls sideways${found.wide.length ? `: ${found.wide.join(', ')} ${found.wide.length === 1 ? 'is' : 'are'} wider than the screen` : ''}`);
      if (found.h1 !== 1 && mode === 'desktop') say('error', found.h1 ? `${found.h1} <h1> headings: a page has exactly one` : 'The page has no <h1>');
      if (found.hidden && mode === 'desktop') say('warn', `${found.hidden} part${found.hidden === 1 ? '' : 's'} of the page never appeared after scrolling`);
      for (const b of found.brokenImgs) say('warn', `A picture shows nothing: ${b.slice(0, 160)}`);
      if (found.words < 3) say('error', 'The page is empty');
      if (found.broken.length && mode === 'desktop') say('error', `A word breaks across two lines: ${found.broken.join(', ')}. Give it room (a smaller size or a wider column); a word is never broken inside`);
      if (siteQualityMode() === 'full' && mode !== 'dark') {
        const skip = p.sections.filter((s) => s.block).map((s) => s.id);
        const findings = await page.evaluate(readQuality, { phone: mode === 'mobile', skip }).catch((e: Error) => { log(`quality ${p.path}: ${e.message.split('\n')[0]}`); return []; });
        for (const f of findings.slice(0, MAX_QUALITY)) issues.push({ level: 'quality', page: p.path, rule: f.rule, what: `${sentence(f)}${mode === 'mobile' ? ' (on a 390 px phone)' : ''}` });
      }
      if (shot) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(1400);
        await page.screenshot({ path: shot });
      }
    } catch (e) {
      say('error', `The page didn't finish loading: ${(e as Error).message.split('\n')[0].slice(0, 200)}`);
    }
    return issues;
  }

  /** Closes the browser, waiting at most `limit` ms (a close has hung for minutes after a build: the process ends anyway). */
  async close(limit = 3000) {
    const t0 = Date.now();
    const closed = this.browser?.close().catch(() => undefined) ?? Promise.resolve();
    const inTime = await Promise.race([closed.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), limit))]);
    if (!inTime) log(`the browser didn't close in ${limit} ms: left to the process's end`);
    else if (Date.now() - t0 > 1000) log(`the browser took ${Date.now() - t0} ms to close`);
  }
}

/** A plausible answer for a field: sample values only, clearly a test. */
function sample(f: SiteFormField): string {
  switch (f.type) {
    case 'email': return 'studio.test@example.com';
    case 'phone': return '+351 210 000 000';
    case 'number': return '2';
    case 'date': return new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    case 'select': return f.options?.[0] ?? 'A';
    case 'checkbox': return 'true';
    case 'longText': return 'A test message from Studio, checking that this form sends.';
    default: return 'Studio test';
  }
}

/** One send at a time: each counts the messages that arrived since it started, and removes them (two at once took each other's). */
let sending: Promise<unknown> = Promise.resolve();

/** Sends a form once with sample answers. The test message is removed: the Inbox is for visitors. */
export function sendForm(base: string, dir: string, f: SiteForm, page: string): Promise<Issue[]> {
  const mine = sending.then(() => sendOnce(base, dir, f, page));
  sending = mine.catch(() => undefined);
  return mine;
}

async function sendOnce(base: string, dir: string, f: SiteForm, page: string): Promise<Issue[]> {
  const box = path.join(dir, '.outbox');
  const list = () => (existsSync(box) ? readdirSync(box) : []);
  const before = new Set(list());
  const fail = (what: string): Issue[] => [{ level: 'error', page, what: `The form "${f.title}": ${what}` }];
  try {
    const res = await fetch(`${base}/api/forms/${f.key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.fromEntries(f.fields.map((x) => [x.key, sample(x)]))) });
    if (res.status !== 201) return fail(`sending it answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const added = list().filter((n) => !before.has(n));
    if (!added.length) return fail('it said sent, but no message arrived');
    for (const n of added) rmSync(path.join(box, n), { force: true });
    return [];
  } catch (e) {
    return fail(`sending it failed: ${(e as Error).message.slice(0, 200)}`);
  }
}
