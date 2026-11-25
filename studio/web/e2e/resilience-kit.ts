import type { APIRequestContext, Locator, Page, Request, Route } from '@playwright/test';
import { createRequire } from 'node:module';
import { expect } from './fixtures';

/** What resilience.spec.ts and the views' specs share: the screens, a request made to fail in each way the matrix names, and axe. */
export const MOCK = '/api/mock/studio';
export const API = 'http://127.0.0.1:3299/apis/v1';   // NEXT_PUBLIC_API_URL in playwright.config.ts: nothing listens there, a test answers
const CORS = { 'access-control-allow-origin': `http://localhost:${process.env.E2E_PORT ?? '3220'}`, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };

/** Puts a project in a status (the mock's `_scenario`): its whole interview done, its plan edited once at most. */
export async function scenario(request: APIRequestContext, slug: string, status: string, more: object = {}) {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug, status, finished: true, onePlan: true, ...more } })).ok()).toBe(true);
}

/** A screen of the app: where it is, how it is made ready (a project in a status), and what shows when it has loaded. */
export type Screen = {
  id: string;
  path: string;
  /** The project in its status, or none (Home, Settings). */
  project?: { slug: string; status: string; more?: object };
  /** The part of the screen that is there only once it has loaded. */
  loaded: (page: Page) => Locator;
  /** What a sentence about a read that failed starts with, on this screen once the frame is up ("The brief"). */
  thing: string;
  /** Whether the screen is a project's workspace (the frame reads the project first). */
  workspace: boolean;
};
const app = (page: Page) => page.frameLocator('.s-live-frame iframe');
export const SCREENS: Screen[] = [
  { id: 'home', path: '/', loaded: (p) => p.locator('.k-plist'), thing: 'Your projects', workspace: false },
  // an app's brief is a drawer over its film, closed until asked for: the screen is opened with it open (`sheet=brief`), so its sentences can be read and written
  { id: 'brief', path: '/p/harbour?view=brief&sheet=brief', project: { slug: 'harbour', status: 'DRAFTING' }, loaded: (p) => p.locator('.s-brief-doc [data-line="roles"]'), thing: 'The brief', workspace: true },
  { id: 'plan', path: '/p/harbour?view=plan', project: { slug: 'harbour', status: 'SPEC_READY' }, loaded: (p) => p.locator('.s-build-map .s-bc .react-flow__viewport'), thing: 'The build', workspace: true },   // an old link to the Plan view: an old plan waiting, on Build (an app's: its canvas)
  { id: 'build', path: '/p/harbour?view=build', project: { slug: 'harbour', status: 'BUILDING' }, loaded: (p) => p.locator('.s-build-map .s-bc .react-flow__viewport'), thing: 'The build', workspace: true },
  { id: 'app', path: '/p/harbour?view=app', project: { slug: 'harbour', status: 'LIVE' }, loaded: (p) => app(p).getByRole('main'), thing: 'The changes', workspace: true },
  { id: 'settings', path: '/settings', loaded: (p) => p.getByRole('switch', { name: 'Check the look after each build' }), thing: 'Settings', workspace: false },
  { id: 'site-brief', path: '/p/marrowgrain?view=brief', project: { slug: 'marrowgrain', status: 'DRAFTING' }, loaded: (p) => p.locator('.s-brief-doc [data-line]').first(), thing: 'The brief', workspace: true },
  { id: 'site-plan', path: '/p/marrowgrain?view=plan', project: { slug: 'marrowgrain', status: 'SPEC_READY' }, loaded: (p) => p.locator('.s-build-map .s-fm-board'), thing: 'The build', workspace: true },
  { id: 'site-build', path: '/p/lumenweddings?view=build', project: { slug: 'lumenweddings', status: 'BUILDING' }, loaded: (p) => p.locator('.s-build-map .s-fm-board'), thing: 'The build', workspace: true },
  { id: 'site', path: '/p/ateliertejo?view=app', project: { slug: 'ateliertejo', status: 'LIVE' }, loaded: (p) => app(p).getByRole('main'), thing: 'The changes', workspace: true },
];

export async function prepare(request: APIRequestContext, s: Screen) {
  if (s.project) await scenario(request, s.project.slug, s.project.status, s.project.more);
}
export async function openScreen(page: Page, request: APIRequestContext, s: Screen) {
  await prepare(request, s);
  const seen = watch(page);
  await page.goto(s.path);
  // a map is drawn by a layout run in the page (elk): on a machine that is busy with another run it takes longer than a default expectation
  try {
    await expect(s.loaded(page).first()).toBeVisible({ timeout: 15_000 });
  } catch (e) {
    throw new Error(`${s.id} (${s.path}) had not loaded in 15 s.\n${await seen()}\n${(e as Error).message}`);   // what the page was doing, so a screen that never loads says why
  }
  await page.evaluate(() => document.fonts.ready);
}

/** What a page asked of the mock API and how it went, and what it said in its console, for the message of a screen that did not load. */
function watch(page: Page) {
  const asked = new Map<Request, { at: number; how: string }>(), said: string[] = [], t0 = Date.now();
  page.on('request', (r) => { if (r.url().includes(MOCK)) asked.set(r, { at: Date.now() - t0, how: 'pending' }); });
  page.on('response', (r) => { const a = asked.get(r.request()); if (a) a.how = String(r.status()); });
  page.on('requestfailed', (r) => { const a = asked.get(r); if (a) a.how = `failed: ${r.failure()?.errorText}`; });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') said.push(`${m.type()}: ${m.text().slice(0, 160)}`); });
  page.on('pageerror', (e) => said.push(`pageerror: ${e.message.slice(0, 160)}`));
  return async () => {
    const reads = [...asked].map(([r, a]) => `  +${a.at}ms ${r.method()} ${new URL(r.url()).pathname.replace(MOCK, '')} ${a.how}`);
    const now = await page.evaluate(() => ({ url: location.href, panel: (document.querySelector('.s-panel')?.textContent ?? '').trim().slice(0, 200), notices: [...document.querySelectorAll('.k-notice')].map((n) => n.textContent?.trim()), views: [...document.querySelectorAll('[aria-label="View"] [aria-pressed="true"]')].map((b) => b.textContent) })).catch(() => null);
    return `page: ${JSON.stringify(now)}\nconsole: ${JSON.stringify(said)}\nmock reads:\n${reads.join('\n')}`;
  };
}

/* ---------- requests made to fail ---------- */

export type Failure = 'down' | '500' | '403' | '404' | '409' | '422' | '401' | 'malformed' | 'html';
const REPLY: Record<Exclude<Failure, 'down' | 'malformed' | 'html'>, { message: string }> = {
  '500': { message: 'P2002 raw database words' },
  '403': { message: 'Forbidden resource' },
  '404': { message: 'Not Found' },
  '409': { message: 'Something changed while you were working.' },
  '422': { message: 'That doesn’t fit the plan.' },
  '401': { message: 'Unauthorized' },
};
/** Answers a request the way a failing server would. */
export function fail(route: Route, how: Failure) {
  if (how === 'down') return route.abort('connectionrefused');
  if (how === 'malformed') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"nope":' });
  if (how === 'html') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Bad gateway</body></html>' });
  return route.fulfill({ status: Number(how), json: REPLY[how] });
}
/** Every request to the mock API fails (`methods`: only these, the others go on to the mock). */
export async function failEverything(page: Page, how: Failure, methods?: string[]) {
  await page.route(`**${MOCK}/**`, (r) => (!methods || methods.includes(r.request().method()) ? fail(r, how) : r.fallback()));
}
/** The requests of one path (a regular expression on the URL) fail; `methods` as above. */
export async function failPath(page: Page, path: RegExp, how: Failure, methods?: string[]) {
  await page.route((u) => u.pathname.startsWith(MOCK) && path.test(u.pathname), (r) => (!methods || methods.includes(r.request().method()) ? fail(r, how) : r.fallback()));
}
/** Every read of the mock API takes this long. */
export async function slowEverything(page: Page, ms: number) {
  await page.route(`**${MOCK}/**`, async (r) => {
    if (r.request().method() === 'GET' && !/\/(events|app-preview|site-preview|app-shot|site-shot)/.test(r.request().url())) await new Promise((done) => setTimeout(done, ms));
    await r.fallback();
  });
}
/** The sign-in API (`/auth/*`), answered by the test: `answer(path)` is its reply (undefined: nothing is listening). */
export async function authApi(page: Page, answer: (path: string, body: { email?: string; password?: string } | undefined) => { status: number; json?: unknown } | undefined) {
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const reply = answer(new URL(req.url()).pathname.replace('/apis/v1', ''), req.method() === 'POST' ? (req.postDataJSON() ?? undefined) : undefined);
    if (!reply) return route.abort('failed');
    return route.fulfill({ status: reply.status, headers: CORS, json: reply.json });
  });
}
export const USER = { id: 'u1', email: 'admin@studio.dev', firstName: 'Iris', lastName: 'Vance', fullName: 'Iris Vance', roles: ['ADMIN'] };

/* ---------- looking ---------- */

/** What the console says that is not the failure the test itself made: a failed load is the browser's report of the request the test failed. */
export function errorsApartFromTheFailure(errors: string[]) {
  return errors.filter((e) => !/Failed to load resource/.test(e));
}

/** The boxes of the things that must not move while a screen loads. */
export async function boxes(page: Page, selectors: string[]) {
  return Promise.all(selectors.map(async (s) => {
    const b = await page.locator(s).first().boundingBox();
    return b && { s, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
  }));
}

/** Nothing that ends is mid-way: no transition or animation is running but the ones that run for ever. */
const still = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length), { timeout: 15_000 }).toBe(0);

/**
 * axe's serious and critical violations on the page as it is: the rule and the first places it found it. Two passes, so that nothing that a screen reader
 * reads is left out of any rule: every rule except contrast over the whole page with no exclusions, then contrast over the whole page except what is
 * `aria-hidden` (the pictures of a project's pages, the dashed "not made yet" parts: drawn in the colours of the app being made or dim on purpose, and
 * hidden from assistive technology; contrast is asked of what is read).
 */
export async function axeViolations(page: Page, include?: string): Promise<string[]> {
  // nothing is mid-fade: a card rising in or a label cross-fading has colours that are not the ones it settles on
  await still(page);
  const require = createRequire(import.meta.url);
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const read = () => page.evaluate(async (scope) => {
    type Result = { violations: { id: string; impact: string; nodes: { target: string[]; any: { message: string }[] }[] }[] };
    const axe = (window as unknown as { axe: { run: (ctx: unknown, o: unknown) => Promise<Result> } }).axe;
    const every = await axe.run(scope ? { include: [[scope]] } : document, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } });
    const contrast = await axe.run({ ...(scope ? { include: [[scope]] } : {}), exclude: [['[aria-hidden="true"]']] }, { resultTypes: ['violations'], runOnly: ['color-contrast'] });
    return [...every.violations, ...contrast.violations]
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id} (${v.impact}) ×${v.nodes.length}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`);
  }, include);
  // what is found is the page's when it is there with the page still: a part that arrives while axe reads (a plan's pages, drawn when its events are in) is read half-way in
  let found = await read();
  for (let i = 0; found.length && i < 2; i++) { await page.waitForTimeout(400); await still(page); found = await read(); }
  return found;
}

/** Every button on the page whose middle is covered by something that is not it (a notice over a control, an overlay over a bar): none, ever, in any state. */
export async function covered(page: Page): Promise<string[]> {
  await still(page);   // a notice that is unfolding is clipped by its own slot until it is open: what is at its button's place until then is under it, not over it
  return page.evaluate(() => {
    const out: string[] = [];
    for (const b of document.querySelectorAll<HTMLElement>('button, [role="button"], a[href], [role="switch"], input, textarea')) {
      const r = b.getBoundingClientRect();
      if (!r.width || !r.height || b.closest('[inert], [hidden]') || getComputedStyle(b).visibility === 'hidden') continue;
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;   // scrolled out of the window
      const at = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1));
      if (at && at !== b && !b.contains(at) && !at.contains(b)) out.push(`${b.getAttribute('aria-label') || b.textContent?.trim().slice(0, 30) || b.tagName} is under ${(at as HTMLElement).className || at.tagName}`);
    }
    return out;
  });
}
