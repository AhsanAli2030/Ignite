/**
 * A change's pictures, before and after (the Preview's Compare): one browser kept open for the whole change.
 * A page is photographed from the running app before the change first reaches it, and again once the change is
 * generated. Signed out when anyone may open the page; else signed in through the app's API as a demo user
 * whose role may (cookies on localhost ignore ports, so the API's cookies work on the web's port). Pages with a
 * [param] are skipped; at most MAX pages. A picture that fails is logged and left out: it never fails a change.
 *
 * Files: <jobDir>/shots/{before,after}-<pageId>.png, served by GET /studio/jobs/:id/shots/:file.
 */
import path from 'node:path';
import type { Browser, BrowserContext } from 'playwright-core';
import type { SeedUser } from './context.ts';
import { emit, log } from './events.ts';
import { launch, newContext, shoot } from './shoot.ts';

const MAX = 4;

export type ShotPage = { id: string; title: string; path: string; surface: string; roles?: string };
type Opts = {
  job: string;
  dir: string;
  webPort: number;
  apiPort: number;
  users: SeedUser[];
  /** The roles that may open a page: [] when anyone may (signed out). */
  rolesFor: (p: ShotPage) => string[];
};

export class ChangeShots {
  private browser: Promise<Browser> | null = null;
  private contexts = new Map<string, Promise<BrowserContext>>();
  /** The pages photographed before, and whether that worked. */
  private taken = new Map<string, { page: ShotPage; done: Promise<boolean> }>();
  private closed = false;

  constructor(private readonly o: Opts) {}

  /** May this page still get a before-picture? */
  wants(p: ShotPage): boolean {
    return !this.closed && !this.taken.has(p.id) && this.taken.size < MAX && !p.path.includes('[');
  }

  /** Starts the picture of a page as it is now (the app before the change reaches it). */
  before(p: ShotPage) {
    if (!this.wants(p)) return;
    this.taken.set(p.id, { page: p, done: this.take(p, 'before') });
  }

  /** Every before-picture in flight, done (at most `ms`): an update of the app must not overtake one. */
  async settled(ms = 25_000) {
    const all = Promise.all([...this.taken.values()].map((t) => t.done));
    await Promise.race([all, new Promise((r) => setTimeout(r, ms))]);
  }

  /** The same pages after the change, as they are now (`now`: the page as the app has it, or null if it went). */
  async after(now: (id: string) => ShotPage | null, ms = 60_000) {
    if (this.closed || !this.taken.size) return;
    const work = (async () => {
      for (const t of this.taken.values()) {
        if (!(await t.done)) continue;
        const p = now(t.page.id);
        if (p && !p.path.includes('[')) await this.take(p, 'after');
      }
    })();
    await Promise.race([work, new Promise((r) => setTimeout(r, ms))]);
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const b = this.browser;
    this.browser = null;
    if (b) await b.then((x) => x.close()).catch(() => undefined);
  }

  private async take(p: ShotPage, when: 'before' | 'after'): Promise<boolean> {
    try {
      const ctx = await this.context(p);
      if (!ctx) return false;
      const file = `${when}-${p.id}.png`;
      await shoot(ctx, `http://localhost:${this.o.webPort}${p.path}`, path.join(this.o.dir, 'shots', file), { settle: 'spinners', full: true });
      if (this.closed && when === 'before') return false;
      emit({ type: 'change.shot', page: p.id, title: p.title, path: p.path, when, url: `/studio/jobs/${this.o.job}/shots/${file}` });
      return true;
    } catch (e) {
      log(`shot ${when} ${p.id}: ${(e as Error).message.split('\n')[0].slice(0, 200)}`);
      return false;
    }
  }

  /** A browser context signed in as someone who may open the page (one per person), or signed out. */
  private context(p: ShotPage): Promise<BrowserContext | null> {
    const roles = this.o.rolesFor(p);
    const user = roles.length ? this.o.users.find((u) => roles.includes(u.role)) : null;
    if (roles.length && !user) {
      log(`shot ${p.id}: no demo user may open it (${roles.join('|')})`);
      return Promise.resolve(null);
    }
    const key = user?.email ?? '(signed out)';
    let ctx = this.contexts.get(key);
    if (!ctx) {
      ctx = (async () => {
        if (this.closed) throw new Error('closed');
        this.browser ??= launch();
        const c = await newContext(await this.browser);
        if (user) await c.addCookies(await this.signIn(user));
        return c;
      })();
      // a sign-in that failed is tried again for the next page
      ctx.catch(() => this.contexts.delete(key));
      this.contexts.set(key, ctx);
    }
    return ctx;
  }

  /** The session cookies of a demo user, from the app's API (never Playwright's request API: it breaks under bun). */
  private async signIn(u: SeedUser) {
    const r = await fetch(`http://localhost:${this.o.apiPort}/apis/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: u.email, password: u.password }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`signing in as ${u.email}: ${r.status}`);
    const cookies = r.headers.getSetCookie().map(cookieOf).filter((c): c is NonNullable<ReturnType<typeof cookieOf>> => !!c);
    if (!cookies.length) throw new Error(`signing in as ${u.email}: no session cookie`);
    return cookies;
  }
}

/** A Set-Cookie header as Playwright takes it, on localhost (any port). */
function cookieOf(header: string) {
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
    domain: 'localhost',
    path: attr('path') || '/',
    httpOnly: has('httponly'),
    secure: has('secure'),
    sameSite: (same === 'strict' ? 'Strict' : same === 'none' ? 'None' : 'Lax') as 'Strict' | 'Lax' | 'None',
    ...(Number.isFinite(maxAge) && maxAge > 0 ? { expires: Math.floor(Date.now() / 1000) + maxAge } : {}),
  };
}
