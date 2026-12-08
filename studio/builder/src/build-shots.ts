/**
 * The pages of an app while it is built, photographed as they really are (the Build page shows each ready page as the
 * real thing, not a sketch). One browser is kept open for the whole build; a page is photographed signed out when
 * anyone may open it, else signed in through the app's API as a demo user whose role may (cookies on localhost ignore
 * ports, so the API's cookies work on the web's port). A page with a [param] has no one address: it stays a sketch. A
 * picture that fails is logged and left out; it never fails a build.
 *
 * Files: <jobDir>/shots/page-<pageId>.png, served by GET /studio/jobs/:id/shots/:file.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext } from 'playwright-core';
import type { SeedUser } from './context.ts';
import { emit, log } from './events.ts';
import { launch, newContext, shoot, signInCookies } from './shoot.ts';

export type PageShot = { id: string; title: string; path: string; surface: string; roles?: string };
type Opts = {
  job: string;
  dir: string;
  webPort: number;
  apiPort: number;
  users: SeedUser[];
  /** The roles that may open a page: [] when anyone may (signed out). */
  rolesFor: (p: PageShot) => string[];
  /** Every planned page's address: a link to one of them is never taken for a record's ([id]) address. */
  paths?: string[];
  /** The links earlier pictures showed, by who was signed in (linksSeen of the build's own PageShots). */
  links?: Record<string, string[]>;
  /** How long a picture waits for a page's spinners (SPINNERS_MS while the pages are written; the late pictures, with the app compiled and nothing else to wait for, longer). */
  spinnersMs?: number;
};

/** How a picture went: taken; the page still showed the placeholder; its address waits for a link ([id]); failed. */
export type ShotResult = 'ok' | 'stale' | 'later' | 'failed';

/** Pictures taken at once (each its own browser tab), while the pages are written and after the launch. */
export const SHOTS_AT_ONCE = 3;

/**
 * The longest a picture waits for a page's spinners to go: a page is pictured the moment it is ready, and one still loading
 * after this is pictured as it is (quiet's 12 s held three pictures back behind one slow page).
 */
const SPINNERS_MS = 6_000;

/**
 * Which of the pages ready to be photographed (`ripe`: page id → when the running app got its version) goes next. The routine
 * pages built from the plan (`recipe`) are ready from the first second, so they are the backlog the app's first answer finds:
 * one tab takes it, in order, from the start (`backlogTaken`: a picture of it is being taken now). The other tabs take the pages
 * never pictured, the newest ready first: the page that has just become ready is the one being watched, and the backlog can be
 * half the app (13 of 26 pages, measured), so taken before them it held every written page back. A tab with no such page helps
 * with the backlog; last come the pages whose picture is only out of date (a header that changed under them), newest first.
 */
export function nextShot<T extends { at: number }>(ripe: [string, T][], recipe: (id: string) => boolean, pictured: (id: string) => boolean, backlogTaken = false): [string, T] | undefined {
  const newest = (xs: [string, T][]) => xs.reduce<[string, T] | undefined>((best, x) => (!best || x[1].at > best[1].at ? x : best), undefined);
  const backlog = ripe.filter(([id]) => !pictured(id) && recipe(id));
  const fresh = ripe.filter(([id]) => !pictured(id) && !recipe(id));
  if (backlog.length && (!backlogTaken || !fresh.length)) return backlog[0];
  return newest(fresh) ?? newest(ripe);
}

export class PageShots {
  private browser: Promise<Browser> | null = null;
  private contexts = new Map<string, Promise<BrowserContext>>();
  private closed = false;
  private count = 0;
  /** The same-site addresses each person's pictures linked to (by who was signed in): where a record page can be opened. */
  private links = new Map<string, Set<string>>();

  constructor(private readonly o: Opts) {
    for (const [who, hrefs] of Object.entries(o.links ?? {})) this.links.set(who, new Set(hrefs));
  }

  /** The links the pictures so far showed, by who was signed in (handed to the pictures taken after the launch). */
  linksSeen(): Record<string, string[]> {
    return Object.fromEntries([...this.links].map(([who, hrefs]) => [who, [...hrefs]]));
  }

  /** Can this page be photographed at its own address (it has no [param])? */
  static can(p: { path: string }): boolean {
    return !p.path.includes('[');
  }

  /**
   * Where to photograph a page: its own address, or for a page with a [param] the first address the same person's
   * pictures linked to that fits its pattern (a list's row links to its record) and isn't another planned page.
   */
  private address(p: PageShot, who: string): string | null {
    if (PageShots.can(p)) return p.path;
    const fits = new RegExp(`^${p.path.split('/').map((seg) => (/^\[.+\]$/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|\\]/g, '\\$&'))).join('/')}$`);
    const planned = new Set(this.o.paths ?? []);
    return [...(this.links.get(who) ?? [])].find((h) => fits.test(h) && !planned.has(h)) ?? null;
  }

  /**
   * The page as the running app shows it now; the Build page gets the picture and the address it was taken at. A page
   * still showing `stale` (the placeholder of a page being written) gives no picture.
   */
  async take(p: PageShot, opts: { stale?: string } = {}): Promise<ShotResult> {
    if (this.closed) return 'failed';
    try {
      const who = this.who(p);
      if (who === null) return 'failed';
      const at = this.address(p, who);
      if (!at) return 'later';
      const t0 = Date.now();
      const ctx = await this.context(p);
      if (!ctx || this.closed) return 'failed';
      const t1 = Date.now();
      const file = `page-${p.id}.png`;
      const r = await shoot(ctx, `http://localhost:${this.o.webPort}${at}`, path.join(this.o.dir, 'shots', file), { settle: 'spinners', spinnersMs: this.o.spinnersMs ?? SPINNERS_MS, links: true, stale: opts.stale, busy: true });
      if (this.closed) return 'failed';
      // how long it took (and the sign-in, when it was this person's first): what the next picture waits behind
      log(`shot ${p.id}: ${r.stale ? 'still the placeholder' : r.loading ? 'still loading (a spinner and nothing else): no picture' : 'taken'} in ${((Date.now() - t0) / 1000).toFixed(1)} s${t1 - t0 >= 300 ? ` (${((t1 - t0) / 1000).toFixed(1)} s of it signing in)` : ''}`);
      if (r.stale) return 'stale';
      // (a page still loading is a picture that didn't come: tried again, SHOT_TRIES times a version, then left to the late pictures)
      if (r.loading) return 'failed';
      const seen = this.links.get(who) ?? new Set<string>();
      for (const h of r.links) seen.add(h);
      this.links.set(who, seen);
      // a new address each time: a page photographed again is not served from the browser's cache; `as`: who it was taken as
      // (the Build page opens the live page signed in as the same person)
      emit({ type: 'build.shot', page: p.id, title: p.title, path: at, as: who, url: `/studio/jobs/${this.o.job}/shots/${file}?v=${Date.now()}-${++this.count}` });
      return 'ok';
    } catch (e) {
      log(`shot ${p.id}: ${(e as Error).message.split('\n')[0].slice(0, 200)}`);
      return 'failed';
    }
  }

  /** Who photographs a page: a demo user whose role may open it (their email), '' signed out, null when nobody may. */
  private who(p: PageShot): string | null {
    const roles = this.o.rolesFor(p);
    if (!roles.length) return '';
    return this.o.users.find((u) => roles.includes(u.role))?.email ?? null;
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const b = this.browser;
    this.browser = null;
    if (b) await b.then((x) => x.close()).catch(() => undefined);
  }

  /**
   * The browser opened, and everyone these pages are photographed as signed in, before the first picture is asked for: the
   * app is idle then (a following build calls it when it takes in the Spec's data, the app already running), where the
   * first pictures' own sign-ins met an API that had just restarted (16–19 s for three, measured). The sessions outlive the
   * API's restarts: its refresh tokens are kept in its database and its access tokens signed with the same secret. A sign-in
   * that fails is made again by the first picture that needs it.
   */
  prepare(pages: PageShot[]): void {
    if (this.closed) return;
    const people = new Map<string, SeedUser | null>();
    for (const p of pages) {
      const roles = this.o.rolesFor(p);
      const user = roles.length ? this.o.users.find((u) => roles.includes(u.role)) : null;
      if (user !== undefined) people.set(user?.email ?? '(signed out)', user);
    }
    for (const user of people.values()) void this.contextOf(user).catch(() => undefined);
  }

  /** A browser context signed in as someone who may open the page (one per person), or signed out. */
  private context(p: PageShot): Promise<BrowserContext | null> {
    const roles = this.o.rolesFor(p);
    const user = roles.length ? this.o.users.find((u) => roles.includes(u.role)) : null;
    if (roles.length && !user) {
      log(`shot ${p.id}: no demo user may open it (${roles.join('|')})`);
      return Promise.resolve(null);
    }
    return this.contextOf(user ?? null);
  }

  /** The browser context of one person (signed in through the app's API), or signed out: made once, kept for every picture. */
  private contextOf(user: SeedUser | null): Promise<BrowserContext> {
    const key = user?.email ?? '(signed out)';
    let ctx = this.contexts.get(key);
    if (!ctx) {
      ctx = (async () => {
        if (this.closed) throw new Error('closed');
        this.browser ??= launch();
        const c = await newContext(await this.browser);
        // the dev server's live reload left unconnected (its socket answered here, silently): every round of a build rewrites the app's spec
        // (app-gen/spec.ts), and the dev server reloads every open page for it, the page being photographed among them (a build's first three
        // pictures took 78 s each, reloaded by every round that landed while they were taken, measured 2026-11-26). A picture shows the page as it
        // loaded; a newer version of it is owed a picture of its own.
        // (not in a build sandbox: with its Chromium a page whose socket is silenced never comes to life, and every signed-in
        // picture was a spinner, measured 2026-12-08)
        if (!process.env.STUDIO_IN_SANDBOX) await c.routeWebSocket(/\/_next\/webpack-hmr/, () => undefined).catch(() => undefined);
        if (user) await c.addCookies(await signInCookies(`http://localhost:${this.o.apiPort}`, user));
        return c;
      })();
      // a sign-in that failed is tried again for the next page
      ctx.catch(() => this.contexts.delete(key));
      this.contexts.set(key, ctx);
    }
    return ctx;
  }
}

/**
 * The pages the build launched before it photographed them (it never waits on pictures): written by the build into
 * <jobDir>/shots-owed.json, taken by the worker after `done` (`bun build-shots.ts --owed <file>`), each still told as a
 * build.shot. `may`: the roles that may open the page, as the build resolved them.
 */
export const OWED_FILE = 'shots-owed.json';
export type OwedShots = Omit<Opts, 'rolesFor'> & { pages: (PageShot & { may: string[] })[] };

/** The owed pictures, SHOTS_AT_ONCE at a time; a page whose address waits for a link ([id]) is tried once more after the rest. */
/**
 * The pictures owed at the launch, taken after `done` (nothing waits on them). A page still loading when its turn comes (its route compiling for the
 * first time: over 20 s on a loaded machine, measured 2026-11-27, when 28 of 29 late pictures came back as spinners) is tried again in a later round,
 * by when the dev server has compiled it; three rounds within the budget.
 */
export async function takeOwed(o: OwedShots, budgetMs = 300_000): Promise<{ taken: number; left: number }> {
  const may = new Map(o.pages.map((p) => [p.id, p.may]));
  // (after the launch the app is compiled and nothing else is being pictured: a page's spinners are waited for longer)
  const shots = new PageShots({ ...o, rolesFor: (p) => may.get(p.id) ?? [], spinnersMs: 20_000 });
  const end = Date.now() + budgetMs;
  let queue = [...o.pages];
  let taken = 0;
  for (let round = 0; round < 3 && queue.length; round++) {
    const later: typeof queue = [];
    await Promise.all(
      Array.from({ length: SHOTS_AT_ONCE }, async () => {
        for (let p = queue.shift(); p && Date.now() < end; p = queue.shift()) {
          const r = await shots.take(p);
          if (r === 'ok') taken++;
          // (a page that waits for a link, or was still loading: the next round, when more is known and compiled)
          else if (r === 'later' || r === 'failed') later.push(p);
        }
      }),
    );
    queue = later;
  }
  await shots.close();
  return { taken, left: o.pages.length - taken };
}

if (import.meta.main) {
  const i = process.argv.indexOf('--owed');
  const file = i > 0 ? process.argv[i + 1] : '';
  const t0 = Date.now();
  try {
    const r = await takeOwed(JSON.parse(readFileSync(file, 'utf8')) as OwedShots);
    log(`late shots: ${r.taken} taken, ${r.left} left, in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    process.exit(0);
  } catch (e) {
    log(`late shots: ${(e as Error).message}`);
    process.exit(1);
  }
}
