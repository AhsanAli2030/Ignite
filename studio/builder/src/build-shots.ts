/**
 * The pages of an app while it is built, photographed as they really are (the Build page shows each ready page as the
 * real thing, not a sketch). One browser is kept open for the whole build; a page is photographed signed out when
 * anyone may open it, else signed in through the app's API as a demo user whose role may (cookies on localhost ignore
 * ports, so the API's cookies work on the web's port). A page with a [param] has no one address: it stays a sketch. A
 * picture that fails is logged and left out; it never fails a build.
 *
 * Files: <jobDir>/shots/page-<pageId>.png, served by GET /studio/jobs/:id/shots/:file.
 */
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
};

export class PageShots {
  private browser: Promise<Browser> | null = null;
  private contexts = new Map<string, Promise<BrowserContext>>();
  private closed = false;
  private count = 0;

  constructor(private readonly o: Opts) {}

  /** Can this page be photographed (it has one address)? */
  static can(p: { path: string }): boolean {
    return !p.path.includes('[');
  }

  /** The page as the running app shows it now; the Build page gets the picture's address. */
  async take(p: PageShot): Promise<boolean> {
    if (this.closed || !PageShots.can(p)) return false;
    try {
      const ctx = await this.context(p);
      if (!ctx || this.closed) return false;
      const file = `page-${p.id}.png`;
      await shoot(ctx, `http://localhost:${this.o.webPort}${p.path}`, path.join(this.o.dir, 'shots', file), { settle: 'spinners' });
      if (this.closed) return false;
      // a new address each time: a page photographed again is not served from the browser's cache
      emit({ type: 'build.shot', page: p.id, title: p.title, url: `/studio/jobs/${this.o.job}/shots/${file}?v=${Date.now()}-${++this.count}` });
      return true;
    } catch (e) {
      log(`shot ${p.id}: ${(e as Error).message.split('\n')[0].slice(0, 200)}`);
      return false;
    }
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    const b = this.browser;
    this.browser = null;
    if (b) await b.then((x) => x.close()).catch(() => undefined);
  }

  /** A browser context signed in as someone who may open the page (one per person), or signed out. */
  private context(p: PageShot): Promise<BrowserContext | null> {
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
