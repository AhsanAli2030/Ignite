import { test as base, expect, type Page, type Request, type Response } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export { expect };

const API_ORIGIN = 'http://127.0.0.1:3299'; // NEXT_PUBLIC_API_URL in playwright.config.ts: nothing listens there
const OUT = path.join(import.meta.dirname, 'out');
const SCREENS = path.join(import.meta.dirname, '..', '..', 'design', 'screens');

/** The shape lib/stores/auth.store.ts persists (zustand persist: partialize + version 0). */
const AUTH_STORAGE = {
  state: {
    user: { id: 'e2e-admin', email: 'admin@codecraft.dev', firstName: 'Admin', lastName: 'User', fullName: 'Admin User', roles: ['ADMIN'] },
    isAuthenticated: true,
  },
  version: 0,
};

/** What a page of the harness keeps in localStorage to be signed in (a page the fixtures do not make, from a browser of its own, sets it the same way). */
export const SIGNED_IN = JSON.stringify(AUTH_STORAGE);

export type ArtifactOptions = {
  theme?: 'dark' | 'light';
  /** Simple or Technical, as the artifact's top bar toggle. */
  view?: 'simple' | 'technical';
  /** Screen state some artifacts read from the URL hash, e.g. 'ready' for interview-v2.html#ready. */
  hash?: string;
  /** Screen state some artifacts read from the query, e.g. 'at=0' for building.html?at=0 (a frozen moment of the build). */
  query?: string;
  /** File name under out/ (without .artifact.png) when one screen is shot more than once; defaults to the screen's name. */
  as?: string;
  /** Done on the screen before the shot (open a menu, scroll to a part). */
  act?: (screen: Page) => Promise<void>;
};

/** The mock API's writes (POST, PATCH, DELETE) each page has sent and not yet had an answer to. */
const writing = new WeakMap<Page, Set<Request>>();

/**
 * Waits until every write the page sent to the mock API has been answered. A test that clicks and checks only that the request
 * was *sent* ends with the server still working on it (a route compiled for the first time takes seconds), and the work lands in
 * the next test's state. Call it first in an `afterEach` that leaves the page. Streams are not writes.
 */
export async function drained(page: Page, timeout = 15_000) {
  await expect.poll(() => writing.get(page)?.size ?? 0, { message: 'writes to the mock API still unanswered', timeout }).toBe(0);
}

/**
 * Does `act` (a click that POSTs) and waits for the mock's answer to that POST. A route the dev server compiles on its first use in
 * a run (Stop's `cancel`, when no test before has used it) can take longer than an assertion's five seconds, and the page shows
 * nothing of the change until the route has answered: a test that only waits for the request to be sent fails when it runs alone.
 */
export async function answered(page: Page, route: RegExp, act: () => Promise<unknown>) {
  let cancel!: (why: Error) => void;
  const reply = new Promise<Response>((resolve, reject) => {
    const hear = (r: Response) => {
      if (r.request().method() === 'POST' && route.test(new URL(r.url()).pathname)) { stop(); resolve(r); }
    };
    const closed = () => cancel(new Error(`the page closed before ${route} was answered`));
    const timer = setTimeout(() => cancel(new Error(`${route} was not answered in 60 s`)), 60_000);
    const stop = () => { clearTimeout(timer); page.off('response', hear); page.off('close', closed); };
    cancel = (why) => { stop(); reject(why); };
    page.on('response', hear);
    page.on('close', closed);
  });
  reply.catch(() => {});   // a rejection while `act` is still running (the timer, a closed page) is raised where `reply` is awaited, never as an unhandled one
  try {
    await act();
  } catch (e) {
    cancel(e as Error);   // an `act` that fails ends the wait with it: no listener and no timer outlive the test, and the failure is the test's alone
    throw e;
  }
  expect((await reply).ok(), `${route} answered`).toBe(true);
}

export const test = base.extend<{
  /** false: no persisted user, for the sign-in screen. */
  signedIn: boolean;
  /** Which body the page's character has: 'cinder' keeps the creature off every page (what the specs measuring Cinder need), 'gather' lets it take over. */
  body: 'cinder' | 'gather';
  artifact: (name: string, options?: ArtifactOptions) => Promise<string>;
}>({
  signedIn: [true, { option: true }],
  body: ['cinder', { option: true }],

  // The server closes a connection that has been idle for five seconds, and a request a test sends on it just then fails with ECONNRESET before the server has read it:
  // a test's request is sent again when that happens (Playwright retries that error and no other). A call that gives its own `maxRetries` keeps it.
  request: async ({ request }, provide) => {
    for (const m of ['get', 'post', 'patch', 'delete'] as const) {
      const send = request[m].bind(request);
      request[m] = (url, options) => send(url, { maxRetries: 3, ...options });
    }
    await provide(request);
  },

  page: async ({ page, signedIn, body }, provide) => {
    if (signedIn) await page.addInitScript((value) => localStorage.setItem('auth-storage', value), SIGNED_IN);
    // hooks/use-cinder.ts BODY_KEY
    await page.addInitScript((b) => { if (b === 'cinder') localStorage.setItem('studio-body', 'cinder'); else localStorage.removeItem('studio-body'); }, body);
    const open = new Set<Request>();
    writing.set(page, open);
    page.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes('/api/mock/')) open.add(r); });
    page.on('requestfinished', (r) => open.delete(r));
    page.on('requestfailed', (r) => open.delete(r));
    await provide(page);
  },

  // Renders studio/design/screens/<name>.html at the page's viewport and writes out/<as ?? name>.artifact.png.
  artifact: async ({ browser, page }, provide) => {
    await provide(async (name, { theme = 'dark', view = 'simple', hash = '', query = '', as = name, act } = {}) => {
      const context = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
      try {
        const shell = await context.newPage();
        // design/screens/shell.js reads these two keys on load.
        await shell.addInitScript(([t, v]) => {
          localStorage.setItem('studio-screens-theme', t);
          localStorage.setItem('studio-screens-view', v);
        }, [theme, view]);
        await shell.goto(pathToFileURL(path.join(SCREENS, `${name}.html`)).href + (query ? `?${query}` : '') + (hash ? `#${hash}` : ''));
        await shell.evaluate(() => document.fonts.ready);
        if (act) await act(shell);
        mkdirSync(OUT, { recursive: true });
        const file = path.join(OUT, `${as}.artifact.png`);
        await shell.screenshot({ path: file });
        return file;
      } finally {
        await context.close();
      }
    });
  },
});

/**
 * Console errors and uncaught exceptions of the page from now on. The harness's API is unreachable on purpose
 * (playwright.config.ts) and Chromium reports every refused connection to it as a console error
 * ("Failed to load resource: net::ERR_CONNECTION_REFUSED"), so failed loads of that origin are not counted.
 */
export function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  // nor is a load the network failed (no name, no route: "net::ERR_…") from a host that is not this machine: a project's own font, asked of the internet. The page is drawn without it,
  // and the failure is the network's (a file of the page's own that fails, or an outside one that answers 404, is still counted)
  const outside = (m: { text(): string; location(): { url: string } }) => /net::ERR_/.test(m.text()) && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(m.location().url);
  page.on('console', (m) => m.type() === 'error' && !m.location().url.startsWith(API_ORIGIN) && !outside(m) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Writes out/<name>.png of the page as it is. */
export async function shot(page: Page, name: string): Promise<string> {
  mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

/**
 * A server that streams an interview turn the way the API does and holds it open: the `before` frames at once, then, when `release()` is called, the
 * `after` frames (or, with `drop`, the socket is cut) and the end. What `route.fulfill` cannot do. Send the page's POST to `url` with `route.continue({ url })`;
 * `bodies` is what was posted to it, in order. `send(frames)` says more while the stream is held open.
 */
export async function held(before: object[], after: object[] = [], opts: { drop?: boolean } = {}) {
  let release!: () => void;
  const released = new Promise<void>((done) => { release = done; });
  const bodies: Record<string, unknown>[] = [];
  let open: http.ServerResponse | undefined;
  const frames = (list: object[]) => list.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('');
  const server = http.createServer((req, res) => {
    const cors = { 'access-control-allow-origin': req.headers.origin ?? '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' };
    if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      bodies.push(JSON.parse(body || '{}'));
      res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
      open = res;
      res.write(frames(before));
      void released.then(() => { if (opts.drop) return void res.destroy(); res.write(frames(after)); res.end(); });
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/turn`, bodies, release, send: (list: object[]) => void open?.write(frames(list)), close: () => new Promise<void>((done) => { release(); server.closeAllConnections(); server.close(() => done()); }) };
}

/**
 * Puts the caret at the end of what has the focus (a sentence written in place, an input), as a person who clicks in to add to it. A key chord for it is not the
 * same on every platform's Chromium (⌘/Ctrl+End moves nothing in a contenteditable on macOS), so the selection is set directly.
 */
export async function caretToEnd(page: Page) {
  await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) { el.setSelectionRange(el.value.length, el.value.length); return; }
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const s = getSelection()!;
    s.removeAllRanges();
    s.addRange(r);
  });
}
