import type { APIRequestContext, Page, Route } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * Settings (src/components/studio/settings, spec §11.2) and Sign in (src/app/(auth)) as settings.html and signin.html draw
 * them, with every state they can be in: slow, failing, refused, offline, odd payloads. The mock API is the harness's; a test that
 * needs a failure routes the one request. Tests that change the mock's settings put them back in afterEach.
 */
const MOCK = '/api/mock/studio';
const API = 'http://127.0.0.1:3299/apis/v1';   // NEXT_PUBLIC_API_URL in playwright.config.ts: nothing listens there, a test answers
const H = 3_600_000;

/** What the mock starts with (store.ts seed). */
const SETTINGS = { apiKeyPresent: true, auth: 'subscription', limits: { turns: 120, costUsd: 12, minutes: 45, gateRounds: 3 }, concurrency: 2, review: false, interview: { model: 'claude-sonnet-5-5', effort: 'medium', env: { model: 'claude-sonnet-5-5', effort: 'medium' }, models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'], set: { model: false, effort: false } }, image: { tag: 'codecraft-builder:7f3c2e1', builtAt: '' } };
const reset = async (request: APIRequestContext) => {
  expect((await request.patch(`${MOCK}/admin/settings`, { data: { limits: SETTINGS.limits, concurrency: 2, review: false, interview: { model: null, effort: null } } })).ok()).toBe(true);
  // the previews as the mock seeds them (settings.html): Tidemark running, Atelier Tejo idle; both up
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'tidemark', idle: false } })).ok()).toBe(true);
  // the site as the seed has it (an earlier spec may have left it building or stopped: it would have no preview to list), then idle
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'ateliertejo', status: 'LIVE', finished: true } })).ok()).toBe(true);
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'ateliertejo', idle: true } })).ok()).toBe(true);
};
const settings = async (request: APIRequestContext) => (await request.get(`${MOCK}/admin/settings`)).json();

/** The two previews settings.html draws: Tidemark running 25 h, Atelier Tejo idle for 23 h 40 m. */
const previews = () => [
  { id: 'ctr_tidemark', projectSlug: 'tidemark', projectName: 'Tidemark', webPort: 4700, apiPort: 4701, startedAt: new Date(Date.now() - 25 * H).toISOString(), state: 'running' },
  { id: 'ctr_atelier', projectSlug: 'atelier-tejo', projectName: 'Atelier Tejo', webPort: 5200, apiPort: 5201, startedAt: new Date(Date.now() - (23 * H + 40 * 60_000)).toISOString(), state: 'idle' },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Method = 'GET' | 'PATCH' | 'POST';
/** Answers one mock API request in the test's own way (the others go on to the mock). */
const intercept = (page: Page, path: string, method: Method, reply: (r: Route) => Promise<void> | void) =>
  page.route(`**${MOCK}${path}`, (r) => (r.request().method() === method ? reply(r) : r.fallback()));
/** A refusal with the words an API would use: the page must never show them. */
const refuse = (status: number) => (r: Route) => r.fulfill({ status, json: { message: 'P2002 raw database words', statusCode: status } });
const slow = (ms: number) => async (r: Route) => { await sleep(ms); await r.fallback(); };
const toasts = (page: Page) => page.locator('.k-toast__text');
const bodies = (page: Page, path: string, method: Method) => {
  const seen: unknown[] = [];
  page.on('request', (r) => { if (r.method() === method && r.url().endsWith(`${MOCK}${path}`)) seen.push(r.postDataJSON()); });
  return seen;
};
const lim = (page: Page, key: 'turns' | 'cost' | 'time' | 'gates') => page.locator(`#lim-${key}`);
const limits = (page: Page) => group(page, 'Limits');
const save = (page: Page) => limits(page).getByRole('button', { name: /^Save changes$|^Saved$/ });
const discard = (page: Page) => limits(page).locator('.k-sgroup__discard');
const ivModel = (page: Page) => page.locator('#set-iv-model');
const ivEffort = (page: Page) => page.locator('#set-iv-effort');
const review = (page: Page) => page.getByRole('switch', { name: 'Check the look after each build' });
const builds = (page: Page, n: number) => group(page, 'Concurrency').getByRole('button', { name: String(n), exact: true });
const errorOf = (page: Page, key: 'turns' | 'cost' | 'time' | 'gates') => page.locator(`#lim-${key}-e`);
/* ---------- the API's /auth/*, answered by the test ---------- */
const CORS = { 'access-control-allow-origin': `http://localhost:${process.env.E2E_PORT ?? '3220'}`, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const USER = { id: 'u1', email: 'admin@studio.dev', firstName: 'Iris', lastName: 'Vance', fullName: 'Iris Vance', roles: ['ADMIN'] };
const SIGNED_IN = { status: 200, json: { user: USER, expiresAt: Date.now() + 900_000 } };
type Reply = { status: number; json?: unknown; headers?: Record<string, string> } | 'refuse' | undefined;
/** `answer(path, body)` is the API's reply to each request (undefined: nothing is listening, as the harness has it). */
async function authApi(page: Page, answer: (path: string, body: { email?: string; password?: string } | undefined) => Reply | Promise<Reply>) {
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const reply = await answer(new URL(req.url()).pathname.replace('/apis/v1', ''), req.method() === 'POST' ? (req.postDataJSON() ?? undefined) : undefined);
    if (!reply || reply === 'refuse') return route.abort('failed');
    return route.fulfill({ status: reply.status, headers: { ...CORS, ...reply.headers }, json: reply.json });
  });
}
/** What studio/api answers a wrong password (`AuthService.login`) and, after ten of them in a minute, the next attempt (`TooManySignIns`, `Retry-After` in seconds). */
const noMatch = { status: 401, json: { message: 'Invalid email or password', error: 'Unauthorized', statusCode: 401 } };
const tooMany = { status: 429, headers: { 'retry-after': '60' }, json: { statusCode: 429, message: 'Too many tries', error: 'Too Many Requests' } };

/** Tidemark alone, as the mock lists it today (Harbour joins once its build has passed: the list changes with the clock). */
const justTidemark = (page: Page) => page.route(`**${MOCK}/admin/containers`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [previews()[0]] }) : r.fallback()));
const group = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const loaded = async (page: Page) => {
  await expect(page.getByRole('switch', { name: 'Check the look after each build' })).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
};
async function open(page: Page) {
  await page.goto('/settings');
  await loaded(page);
}

// the previews and settings as the mock seeds them, whatever a spec before this one did to them (opening a project makes its preview not idle)
test.beforeEach(async ({ request }) => { await reset(request); });
test.afterEach(async ({ page, request }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await reset(request);
});

test.describe('Settings looks', () => {
  test('settings-1440-dark', async ({ page, artifact }) => {
    await open(page);
    await expect(group(page, 'Running previews').getByText('Atelier Tejo')).toBeVisible();
    await shot(page, 'settings');
    await artifact('settings');
  });

  test('settings-1280-light', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await expect(group(page, 'Running previews').getByText('Atelier Tejo')).toBeVisible();
    await shot(page, 'settings-1280-light');
    await artifact('settings', { theme: 'light', as: 'settings-1280-light' });
  });

  test('settings-1100', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await expect(group(page, 'Running previews').getByText('Atelier Tejo')).toBeVisible();
    await shot(page, 'settings-1100');
    await artifact('settings', { as: 'settings-1100' });
  });

  test('settings-390', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await expect(group(page, 'Running previews').getByText('Atelier Tejo')).toBeVisible();
    await shot(page, 'settings-390');
    await artifact('settings', { as: 'settings-390' });
  });

  test('settings-bottom: Builder and Running previews', async ({ page, artifact }) => {
    await open(page);
    await expect(group(page, 'Running previews').getByText('Atelier Tejo')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.mouse.move(0, 0);
    await expect(page.getByRole('link', { name: 'Running previews' })).toHaveAttribute('aria-current', 'true');
    await shot(page, 'settings-bottom');
    await artifact('settings', { as: 'settings-bottom', act: (p) => p.evaluate(() => { const el = document.querySelector('.s-app--page')!; el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); }) });
  });

  test('settings-technical', async ({ page, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(group(page, 'Running previews').getByText('Atelier Tejo')).toBeVisible();
    await shot(page, 'settings-technical');
    await artifact('settings', { view: 'technical', as: 'settings-technical' });
  });
});

test.describe('Settings', () => {
  test('the page: title, sections, Technical keys, no console errors', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await expect(page).toHaveTitle('Settings · Studio');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    for (const name of ['API key', 'Limits', 'Concurrency', 'Builder', 'Running previews']) await expect(group(page, name)).toBeVisible();
    await expect(page.getByText('Claude subscription')).toBeVisible();
    await expect(page.getByText('Not used with a subscription')).toBeVisible();
    await expect(limits(page).locator('.k-srow__key').first()).toBeHidden();   // Simple hides the keys…
    await page.evaluate(() => localStorage.setItem('studio.view', 'technical'));
    await page.reload();
    await loaded(page);
    await expect(limits(page).locator('.k-srow__key').first()).toHaveText('limits.turns');   // …Technical shows them
    await expect(page.locator('.k-srow__tech', { hasText: 'bun run studio:image' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the section nav: a click jumps at once and marks the section; scrolling marks the one in view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await open(page);
    const link = (name: string) => page.getByRole('link', { name, exact: true });
    await expect(link('API key')).toHaveAttribute('aria-current', 'true');
    await link('Limits').click();
    await expect(link('Limits')).toHaveAttribute('aria-current', 'true');
    await expect(link('API key')).not.toHaveAttribute('aria-current', 'true');
    // at once, not smoothly: the section is at the top (under the page head) in the next frame
    const top = await group(page, 'Limits').evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeGreaterThan(60);
    expect(top).toBeLessThan(80);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(link('API key')).toHaveAttribute('aria-current', 'true');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(link('Running previews')).toHaveAttribute('aria-current', 'true');
  });

  test('loading keeps the page’s shape: the same heights before and after, controls off until there is data', async ({ page }) => {
    await justTidemark(page);
    const errors = consoleErrors(page);
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    await intercept(page, '/admin/settings', 'GET', async (r) => { await gate; await r.fallback(); });
    await page.goto('/settings');
    await expect(page.locator('.k-set__body')).toHaveAttribute('aria-busy', 'true');
    await expect(review(page)).toBeDisabled();
    await expect(ivModel(page)).toBeDisabled();
    await expect(ivEffort(page)).toBeDisabled();
    await expect(lim(page, 'turns')).toBeDisabled();
    await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(group(page, 'Running previews').getByText('Tidemark')).toBeVisible();
    const shape = () => page.evaluate(() => ({ height: document.documentElement.scrollHeight, tops: [...document.querySelectorAll('.k-sgroup')].map((g) => Math.round(g.getBoundingClientRect().top + scrollY)) }));
    const before = await shape();
    release();
    await loaded(page);
    await expect(page.locator('.k-set__body')).not.toHaveAttribute('aria-busy', 'true');
    expect(await shape()).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('states: loading, a load that failed, not an admin (shots, no artifact: the screens have none)', async ({ page }) => {
    await justTidemark(page);
    let mode: 'wait' | 'fail' = 'wait';
    await intercept(page, '/admin/settings', 'GET', async (r) => { if (mode === 'wait') await sleep(60_000); else await refuse(500)(r); });
    await page.goto('/settings');
    await expect(page.locator('.k-set__body')).toHaveAttribute('aria-busy', 'true');
    await expect(group(page, 'Running previews').getByText('Tidemark')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shot(page, 'settings-loading');
    mode = 'fail';
    await page.goto('/settings');
    await expect(page.locator('.k-notice__text')).toBeVisible();
    await shot(page, 'settings-failed');
  });

  test('the API key row says nothing false before the data comes, and holds its shape in every mode, the three ways to reach Claude', async ({ page }) => {
    await justTidemark(page);
    const shape = () => page.evaluate(() => ({ height: document.documentElement.scrollHeight, tops: [...document.querySelectorAll('.k-sgroup')].map((g) => Math.round(g.getBoundingClientRect().top + scrollY)), rows: [...document.querySelectorAll('#set-key .k-srow')].map((r) => Math.round(r.getBoundingClientRect().height)) }));
    const key = page.locator('#set-key');
    let shapeOfFirst: Awaited<ReturnType<typeof shape>> | undefined;
    for (const [mode, patch, billed, hint, status] of [
      ['a subscription, the key set', {}, 'Claude subscription', 'Not used with a subscription', 'Set'],
      ['a subscription, no key', { apiKeyPresent: false }, 'Claude subscription', 'Not used with a subscription', 'Not set'],
      ['an API key, set', { auth: 'api-key' }, 'API key', 'Used for every build', 'Set'],
      ['the interview on a key, set', { auth: 'interview-key' }, 'Claude subscription, interview on an API key', 'Used for the interview and Home’s first read', 'Set'],
      ['the interview on a key, missing', { auth: 'interview-key', apiKeyPresent: false }, 'Claude subscription, interview on an API key', 'The interview waits until a key is added', 'Missing'],
      ['an API key, missing', { auth: 'api-key', apiKeyPresent: false }, 'API key', 'Builds wait until a key is added', 'Missing'],
    ] as const) {
      let release = () => {};
      const gate = new Promise<void>((r) => { release = r; });
      await page.unroute(`**${MOCK}/admin/settings`).catch(() => {});
      await intercept(page, '/admin/settings', 'GET', async (r) => {
        const real = await (await r.fetch()).json();
        await gate;
        await r.fulfill({ json: { ...real, ...patch } });
      });
      await page.goto('/settings');
      await expect(page.locator('.k-set__body')).toHaveAttribute('aria-busy', 'true');
      await expect(key.getByText(/Not used|Used for every|Used for the interview and Home’s first read|Builds wait|interview waits/)).toHaveCount(0);   // nothing is claimed before it is known ({mode})
      await expect(key.locator('.s-settings-skel')).toHaveCount(3);
      const before = await shape();
      release();
      await loaded(page);
      await expect(key.locator('.s-settings-value')).toHaveText(billed);
      await expect(key.locator('.k-srow__hint')).toHaveText(hint);
      await expect(key.locator('.k-status__text')).toHaveText(status);
      expect(await shape(), mode).toEqual(before);   // nothing moves when the data arrives
      shapeOfFirst ??= before;
      expect(before, mode).toEqual(shapeOfFirst);   // and every mode is the same height
    }
    await expect(key.locator('.k-status')).toHaveClass(/k-status--danger/);   // the last: a missing key in API-key mode is the one danger
  });

  test('not an admin: one sentence, no form, and no request for what only an admin may read', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes(`${MOCK}/admin/`)) asked.push(r.url()); });
    await page.addInitScript(() => localStorage.setItem('auth-storage', JSON.stringify({ state: { user: { id: 'u2', email: 'maker@studio.dev', firstName: 'Theo', lastName: 'Marsh', fullName: 'Theo Marsh', roles: ['USER'] }, isAuthenticated: true }, version: 0 })));
    await page.goto('/settings');
    await expect(page.getByText('Settings are for admins.')).toBeVisible();
    await expect(page.locator('.s-settings-empty .k-cinder svg')).toBeVisible();   // Cinder asleep
    await expect(page.locator('input, select, [role="switch"], .k-sgroup')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Limits' })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length)).toBe(0);
    await shot(page, 'settings-not-admin');
    await page.waitForTimeout(300);
    expect(asked).toEqual([]);
  });

  test('a 403 from the server says the same, and shows no form', async ({ page }) => {
    await intercept(page, '/admin/settings', 'GET', refuse(403));
    await page.goto('/settings');
    await expect(page.getByText('Settings are for admins.')).toBeVisible();
    await expect(page.locator('input, select, [role="switch"], .k-sgroup')).toHaveCount(0);
    await expect(page.getByText('P2002')).toHaveCount(0);
  });

  test('a load that fails: one sentence and Try again, whatever the failure', async ({ page }) => {
    const errors = consoleErrors(page);
    const sentence = page.locator('.k-notice__text');
    // the page may ask more than once (a remount asks again): what it is told depends on the step, not on the count
    let mode: 'server' | 'down' | 'odd' | 'ok' = 'server';
    await intercept(page, '/admin/settings', 'GET', (r) => {
      if (mode === 'server') return refuse(500)(r);
      if (mode === 'down') return r.abort('failed');
      if (mode === 'odd') return r.fulfill({ json: { ...SETTINGS, limits: 'many' } });   // not settings
      return r.fallback();
    });
    await page.goto('/settings');
    await expect(sentence).toContainText('Settings couldn’t be loaded.');
    await expect(sentence.locator('.k-sr')).toHaveText('Problem: ');
    await expect(page.getByText('P2002')).toHaveCount(0);
    await expect(page.locator('input, [role="switch"]')).toHaveCount(0);
    mode = 'down';
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(sentence).toContainText('Settings couldn’t be loaded because Studio isn’t answering.');
    mode = 'odd';
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(sentence).toContainText('Settings came back in a form Studio can’t read.');
    mode = 'ok';
    await page.getByRole('button', { name: 'Try again' }).click();
    await loaded(page);
    await expect(lim(page, 'turns')).toHaveValue('120');
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);   // the refused and aborted loads Chromium reports itself
  });

  test('a server that never answers is a failed load after a wait, not a page that waits for ever', async ({ page }) => {
    test.setTimeout(45_000);
    await intercept(page, '/admin/settings', 'GET', () => new Promise(() => {}));
    await page.goto('/settings');
    await expect(page.locator('.k-set__body')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.k-notice__text')).toContainText('Settings couldn’t be loaded because Studio isn’t answering.', { timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('offline, then online again: a page that could not load loads by itself', async ({ page, context }) => {
    let up = false;
    await intercept(page, '/admin/settings', 'GET', (r) => (up ? r.fallback() : r.abort('internetdisconnected')));
    await page.goto('/settings');
    await expect(page.locator('.k-notice__text')).toContainText('Settings couldn’t be loaded because Studio isn’t answering.');
    up = true;
    await context.setOffline(true);
    await context.setOffline(false);   // the browser says it is back
    await loaded(page);
    await expect(lim(page, 'turns')).toHaveValue('120');
  });

  test('a refresh that fails keeps what is shown, says it may be out of date, and tries again', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await lim(page, 'cost').fill('15');   // typed, not saved: it must survive all of this
    let how: 'server' | 'down' | 'ok' = 'server';
    await intercept(page, '/admin/settings', 'GET', (r) => (how === 'server' ? refuse(500)(r) : how === 'down' ? r.abort('failed') : r.fallback()));
    const notice = page.locator('.s-settings-state .k-notice');
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));   // the tab comes back: the page asks again
    await expect(notice.locator('.k-notice__text')).toContainText('Settings couldn’t be refreshed, so what’s shown may be out of date.');
    await expect(notice).toHaveClass(/k-notice--warning/);
    await expect(page.getByText('P2002')).toHaveCount(0);
    await expect(lim(page, 'turns')).toHaveValue('120');   // the rows stay
    await expect(lim(page, 'cost')).toHaveValue('15');
    await expect(review(page)).toBeEnabled();
    how = 'down';
    await notice.getByRole('button', { name: 'Try again' }).click();
    await expect(notice.locator('.k-notice__text')).toContainText('Studio isn’t answering, so what’s shown may be out of date.');
    how = 'ok';
    await notice.getByRole('button', { name: 'Try again' }).click();
    await expect(notice).toHaveCount(0);
    await expect(lim(page, 'cost')).toHaveValue('15');
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  test('a key the page does not know is ignored', async ({ page }) => {
    const errors = consoleErrors(page);
    await intercept(page, '/admin/settings', 'GET', async (r) => {
      const real = await (await r.fetch()).json();
      await r.fulfill({ json: { ...real, futureSwitch: true, limits: { ...real.limits, retries: 4 }, image: { ...real.image, digest: 'sha256:abc' }, extra: { nested: [1, 2] } } });
    });
    await open(page);
    await expect(lim(page, 'turns')).toHaveValue('120');
    await expect(page.locator('.k-sgroup')).toHaveCount(5);
    expect(errors).toEqual([]);
  });

  test('long values are cut and say themselves whole; nothing pushes the page wider', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const tag = `codecraft-builder:${'7f3c2e1'.repeat(30)}`;
    const name = 'A very long project name that goes on and on and on '.repeat(3).trim();
    await intercept(page, '/admin/settings', 'GET', async (r) => {
      const real = await (await r.fetch()).json();
      await r.fulfill({ json: { ...real, image: { ...real.image, tag } } });
    });
    await page.route(`**${MOCK}/admin/containers`, (r) => r.fulfill({ json: [{ ...previews()[0], projectName: name }] }));
    await open(page);
    await expect(group(page, 'Running previews').getByRole('button', { name: `Stop ${name}` })).toBeVisible();
    const cut = await page.locator('[data-trunc]').evaluateAll((els) => els.map((e) => ({ text: (e.textContent ?? '').slice(0, 12), cut: e.scrollWidth > e.clientWidth })));
    expect(cut.filter((c) => c.text.startsWith('codecraft-b') || c.text.startsWith('A very long'))).toEqual([{ text: 'codecraft-bu', cut: true }, { text: 'A very long ', cut: true }]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const stop = await group(page, 'Running previews').getByRole('button', { name: `Stop ${name}` }).boundingBox();
    expect(stop!.x + stop!.width).toBeLessThanOrEqual(390);
    // a value too long for the line moves under its words, and is cut at the row's width
    const row = group(page, 'Builder').locator('.k-srow', { hasText: 'Image' });
    const [words, value, whole] = await Promise.all([row.locator('.k-srow__label').boundingBox(), row.locator('.s-settings-value').boundingBox(), row.boundingBox()]);
    expect(value!.y).toBeGreaterThanOrEqual(words!.y + words!.height);
    expect(value!.x + value!.width).toBeLessThanOrEqual(whole!.x + whole!.width);
    const image = group(page, 'Builder').locator('[data-trunc]');
    await image.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await expect.poll(async () => { const y = await page.evaluate(() => scrollY); await sleep(150); return y === (await page.evaluate(() => scrollY)); }).toBe(true);   // the page has stopped scrolling (a scroll closes a tooltip)
    await image.hover();
    await expect(page.locator('#k-tip')).toHaveText(tag);
  });

  test.describe('the interview’s model and effort', () => {
    const NOTE = 'Used for the questions Studio asks. Planning and building use the models set on the server.';
    const sentence = 'Studio can’t price that model, so the interview can’t use it. Choose one from the list.';

    test('two rows with the current values, the choices Studio can price, and one line under them', async ({ page }) => {
      const errors = consoleErrors(page);
      await open(page);
      const rows = group(page, 'API key').locator('.k-srow');
      await expect(rows.nth(2).locator('.k-srow__label')).toHaveText(/^Interview model/);
      await expect(rows.nth(3).locator('.k-srow__label')).toHaveText(/^Interview effort/);
      // nothing is held in Settings: "as the server says" is the one selected, and says what the server says
      await expect(ivModel(page)).toHaveValue('');
      await expect(ivModel(page).locator('option:checked')).toHaveText('As the server says (Sonnet 5.5)');
      await expect(ivModel(page).locator('option')).toHaveText(['As the server says (Sonnet 5.5)', 'Opus 5.5', 'Sonnet 5.5', 'Haiku 5.5']);
      await expect(ivEffort(page)).toHaveValue('');
      await expect(ivEffort(page).locator('option:checked')).toHaveText('As the server says (Medium)');
      await expect(ivEffort(page).locator('option')).toHaveText(['As the server says (Medium)', 'Low', 'Medium', 'High', 'Extra high', 'Max']);
      await expect(ivModel(page)).toBeEnabled();
      await expect(group(page, 'API key').getByText(NOTE, { exact: true })).toBeVisible();
      await expect(group(page, 'API key').locator('.k-srow__key').first()).toBeHidden();   // Simple hides the keys…
      await page.evaluate(() => localStorage.setItem('studio.view', 'technical'));
      await page.reload();
      await loaded(page);
      await expect(group(page, 'API key').locator('.k-srow__key').nth(2)).toHaveText('interview.model');   // …Technical shows them
      await expect(group(page, 'API key').locator('.k-srow__key').nth(3)).toHaveText('interview.effort');
      expect(errors).toEqual([]);
    });

    test('choosing another model saves at once, says so, and survives a reload; so does the effort, on its own', async ({ page, request }) => {
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await intercept(page, '/admin/settings', 'PATCH', slow(250));
      await open(page);
      await ivModel(page).selectOption('claude-haiku-5-5');
      await expect(ivModel(page)).toHaveValue('claude-haiku-5-5');   // it moved first
      expect((await settings(request)).interview.model).toBe('claude-sonnet-5-5');
      await expect(toasts(page)).toHaveText('Interview model set to Haiku 5.5');
      await expect(page.locator('.k-toast')).toHaveAttribute('data-kind', 'success');
      expect(sent.at(-1)).toEqual({ interview: { model: 'claude-haiku-5-5' } });
      expect((await settings(request)).interview).toMatchObject({ model: 'claude-haiku-5-5', effort: 'medium', set: { model: true, effort: false } });
      await ivEffort(page).selectOption('xhigh');
      await expect(toasts(page).last()).toHaveText('Interview effort set to Extra high');
      expect(sent.at(-1)).toEqual({ interview: { effort: 'xhigh' } });
      await expect(ivModel(page)).toHaveValue('claude-haiku-5-5');   // the effort's answer put nothing old back
      await page.reload();
      await loaded(page);
      await expect(ivModel(page)).toHaveValue('claude-haiku-5-5');
      await expect(ivModel(page).locator('option:checked')).toHaveText('Haiku 5.5');
      await expect(ivEffort(page)).toHaveValue('xhigh');
      await expect(ivEffort(page).locator('option:checked')).toHaveText('Extra high');
    });

    test('from the keyboard: the arrow keys choose, and it saves at once', async ({ page, request }) => {
      await open(page);
      await ivEffort(page).focus();
      await page.keyboard.press('ArrowDown');   // from "as the server says" to the first choice
      await expect(toasts(page)).toHaveText('Interview effort set to Low');
      expect((await settings(request)).interview).toMatchObject({ effort: 'low', set: { effort: true } });
      await page.keyboard.press('ArrowUp');
      await expect(toasts(page).last()).toHaveText('Interview effort is as the server says');
      expect((await settings(request)).interview).toMatchObject({ effort: 'medium', set: { effort: false } });
    });

    test('a refused change says the server’s sentence and puts the choice back', async ({ page, request }) => {
      const errors = consoleErrors(page);
      await intercept(page, '/admin/settings', 'PATCH', (r) => r.fulfill({ status: 400, json: { message: sentence, statusCode: 400 } }));
      await open(page);
      await ivModel(page).selectOption('claude-haiku-5-5');
      await expect(toasts(page)).toHaveText(sentence);
      await expect(page.locator('.k-toast')).toHaveAttribute('data-kind', 'error');
      await expect(ivModel(page)).toHaveValue('');   // back to what it was: as the server says
      expect((await settings(request)).interview.model).toBe('claude-sonnet-5-5');
      // and it can be tried again
      await page.unroute(`**${MOCK}/admin/settings`);
      await ivModel(page).selectOption('claude-haiku-5-5');
      await expect(toasts(page).last()).toHaveText('Interview model set to Haiku 5.5');
      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    });

    for (const [name, how, words] of [
      ['a server error', refuse(500), 'The interview effort couldn’t be saved, so it’s still as the server says.'],
      ['no connection', (r: Route) => r.abort('failed'), 'Studio couldn’t be reached, so it’s still as the server says.'],
      ['a refusal that is not the server’s to explain', refuse(403), 'Only admins can do that.'],
    ] as const) {
      test(`an effort that cannot be saved goes back, with one sentence that never carries a framework's words: ${name}`, async ({ page }) => {
        await intercept(page, '/admin/settings', 'PATCH', how);
        await open(page);
        await ivEffort(page).selectOption('max');
        await expect(toasts(page)).toHaveText(words);
        await expect(page.getByText('P2002')).toHaveCount(0);
        await expect(ivEffort(page)).toHaveValue('');
      });
    }

    test('the mock refuses what the API refuses, in the same words, and clears with null', async ({ request }) => {
      const patch = (interview: unknown) => request.patch(`${MOCK}/admin/settings`, { data: { interview } });
      for (const [bad, words] of [
        [{ model: 'gpt-4' }, sentence],
        [{ effort: 'fast' }, 'The interview’s effort is one of Low, Medium, High, Extra high or Max.'],
        ['claude-haiku-5-5', 'Send the interview’s model and effort as text.'],
      ] as const) {
        const r = await patch(bad);
        expect(r.status()).toBe(400);
        expect((await r.json()).message).toBe(words);
      }
      expect((await settings(request)).interview).toMatchObject({ model: 'claude-sonnet-5-5', env: { model: 'claude-sonnet-5-5', effort: 'medium' }, set: { model: false, effort: false } });   // nothing was saved
      expect((await (await patch({ model: 'claude-haiku-5-5', effort: 'low' })).json()).interview).toMatchObject({ model: 'claude-haiku-5-5', effort: 'low', env: { model: 'claude-sonnet-5-5', effort: 'medium' }, set: { model: true, effort: true } });
      expect((await (await patch({ model: null, effort: null })).json()).interview).toMatchObject({ model: 'claude-sonnet-5-5', effort: 'medium', set: { model: false, effort: false } });
    });

    test('a model Studio cannot price is shown as it is, whether the server uses it or Settings holds it, never as another one', async ({ page }) => {
      let held = false;
      await intercept(page, '/admin/settings', 'GET', async (r) => {
        const real = await (await r.fetch()).json();
        const interview = held ? { ...real.interview, model: 'a-local-model', set: { ...real.interview.set, model: true } } : { ...real.interview, model: 'a-local-model', env: { ...real.interview.env, model: 'a-local-model' } };
        await r.fulfill({ json: { ...real, interview } });
      });
      await open(page);
      await expect(ivModel(page)).toHaveValue('');
      await expect(ivModel(page).locator('option:checked')).toHaveText('As the server says (a-local-model)');
      held = true;
      await page.reload();
      await loaded(page);
      await expect(ivModel(page)).toHaveValue('a-local-model');
      await expect(ivModel(page).locator('option:checked')).toHaveText('a-local-model');
    });

    test('"As the server says" clears the setting, says so, and survives a reload; the selected choice reflects what Settings holds', async ({ page, request }) => {
      expect((await request.patch(`${MOCK}/admin/settings`, { data: { interview: { model: 'claude-haiku-5-5', effort: 'low' } } })).ok()).toBe(true);
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await intercept(page, '/admin/settings', 'PATCH', slow(250));
      await open(page);
      await expect(ivModel(page)).toHaveValue('claude-haiku-5-5');
      await expect(ivModel(page).locator('option:checked')).toHaveText('Haiku 5.5');
      await expect(ivEffort(page).locator('option:checked')).toHaveText('Low');
      await ivModel(page).selectOption('');
      await expect(ivModel(page)).toHaveValue('');   // it moved first
      expect((await settings(request)).interview.set.model).toBe(true);
      await expect(toasts(page)).toHaveText('Interview model is as the server says');
      expect(sent.at(-1)).toEqual({ interview: { model: null } });
      expect((await settings(request)).interview).toMatchObject({ model: 'claude-sonnet-5-5', effort: 'low', set: { model: false, effort: true } });
      await expect(ivEffort(page)).toHaveValue('low');   // the effort is its own
      await page.reload();
      await loaded(page);
      await expect(ivModel(page).locator('option:checked')).toHaveText('As the server says (Sonnet 5.5)');
      await expect(ivEffort(page).locator('option:checked')).toHaveText('Low');
      await ivEffort(page).selectOption('');
      await expect(toasts(page).last()).toHaveText('Interview effort is as the server says');
      expect(sent.at(-1)).toEqual({ interview: { effort: null } });
      await page.reload();
      await loaded(page);
      await expect(ivEffort(page)).toHaveValue('');
      await expect(ivEffort(page).locator('option:checked')).toHaveText('As the server says (Medium)');
      expect((await settings(request)).interview.set).toEqual({ model: false, effort: false });
    });

    test('at 390 wide the rows move their choice under the words, and nothing pushes the page wider', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page);
      const [words, select] = await Promise.all([ivModel(page).evaluate((el) => el.closest('.k-srow')!.querySelector('.k-srow__label')!.getBoundingClientRect().toJSON()), ivModel(page).boundingBox()]);
      expect(select!.y).toBeGreaterThanOrEqual(words.y + words.height);
      expect(select!.x + select!.width).toBeLessThanOrEqual(390);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(group(page, 'API key').getByText(NOTE, { exact: true })).toBeVisible();
    });
  });

  test.describe('applied at once', () => {
    test('a switch moves before the server answers, then says so with a toast', async ({ page, request }) => {
      const errors = consoleErrors(page);
      await intercept(page, '/admin/settings', 'PATCH', slow(400));
      await open(page);
      await expect(review(page)).toHaveAttribute('aria-checked', 'false');
      await review(page).click();
      await expect(review(page)).toHaveAttribute('aria-checked', 'true');
      expect((await settings(request)).review).toBe(false);   // not saved yet: it moved first
      await expect(toasts(page)).toHaveText('Look check turned on');
      await expect(page.locator('.k-toast')).toHaveAttribute('data-kind', 'success');
      expect((await settings(request)).review).toBe(true);
      await review(page).click();
      await expect(toasts(page).last()).toHaveText('Look check turned off');
      expect((await settings(request)).review).toBe(false);
      expect(errors).toEqual([]);
    });

    test('a switch works from the keyboard', async ({ page, request }) => {
      await open(page);
      await review(page).focus();
      await page.keyboard.press('Space');
      await expect(toasts(page)).toHaveText('Look check turned on');
      await page.keyboard.press('Enter');
      await expect(toasts(page).last()).toHaveText('Look check turned off');
      expect((await settings(request)).review).toBe(false);
    });

    test('flips made while a write is on its way: the last one wins, and only it is announced', async ({ page, request }) => {
      await intercept(page, '/admin/settings', 'PATCH', slow(300));
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await open(page);
      // on, off: two writes, in order
      await review(page).click();
      await review(page).click();
      await expect(review(page)).toHaveAttribute('aria-checked', 'false');
      await expect(toasts(page)).toHaveText('Look check turned off');
      await expect.poll(() => sent.length).toBe(2);
      expect(sent).toEqual([{ review: true }, { review: false }]);
      expect((await settings(request)).review).toBe(false);
      // on, off, on: it ends on, and the middle flip never needed a write
      sent.length = 0;
      await review(page).click();
      await review(page).click();
      await review(page).click();
      await expect(review(page)).toHaveAttribute('aria-checked', 'true');
      await expect(toasts(page).last()).toHaveText('Look check turned on');
      await expect.poll(() => sent.length).toBe(1);
      expect((await settings(request)).review).toBe(true);
      await page.waitForTimeout(600);
      expect(sent).toEqual([{ review: true }]);
      expect(await toasts(page).count()).toBeLessThanOrEqual(3);
    });

    test('quick choices of builds at once end on the last one', async ({ page, request }) => {
      await intercept(page, '/admin/settings', 'PATCH', slow(250));
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await open(page);
      await expect(builds(page, 2)).toHaveAttribute('aria-pressed', 'true');
      await builds(page, 4).click();
      await builds(page, 1).click();
      await builds(page, 3).click();
      await expect(builds(page, 3)).toHaveAttribute('aria-pressed', 'true');
      await expect(toasts(page).last()).toHaveText('Up to 3 builds at once');
      expect((await settings(request)).concurrency).toBe(3);
      expect(sent.at(-1)).toEqual({ concurrency: 3 });
      await builds(page, 1).click();
      await expect(toasts(page).last()).toHaveText('Up to 1 build at once');
    });

    for (const [name, how, words] of [
      ['a server error', refuse(500), 'The look check couldn’t be saved, so it’s still off.'],
      ['a refusal', refuse(403), 'Only admins can do that.'],
      ['no connection', (r: Route) => r.abort('failed'), 'Studio couldn’t be reached, so it’s still off.'],
      ['too many tries', refuse(429), 'The look check couldn’t be saved, so it’s still off.'],
    ] as const) {
      test(`a switch that cannot be saved goes back, with one sentence: ${name}`, async ({ page, request }) => {
        const errors = consoleErrors(page);
        await intercept(page, '/admin/settings', 'PATCH', how);
        await open(page);
        await review(page).click();
        await expect(toasts(page)).toHaveText(words);
        await expect(page.locator('.k-toast')).toHaveAttribute('data-kind', 'error');
        await expect(page.getByText('P2002')).toHaveCount(0);
        await expect(review(page)).toHaveAttribute('aria-checked', 'false');
        expect((await settings(request)).review).toBe(false);
        // and it can be tried again
        await page.unroute(`**${MOCK}/admin/settings`);
        await review(page).click();
        await expect(toasts(page).last()).toHaveText('Look check turned on');
        expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
      });
    }

    test('an answer that is not settings is a failed save, and the page then reads the truth', async ({ page, request }) => {
      let reads = 0;
      page.on('request', (r) => { if (r.method() === 'GET' && r.url().endsWith(`${MOCK}/admin/settings`)) reads++; });
      await intercept(page, '/admin/settings', 'PATCH', (r) => r.fulfill({ json: { ok: true } }));
      await open(page);
      const before = reads;
      await review(page).click();
      await expect(toasts(page)).toHaveText('The look check couldn’t be saved, so it’s still off.');
      await expect(review(page)).toHaveAttribute('aria-checked', 'false');
      await expect.poll(() => reads).toBeGreaterThan(before);   // a failed write may have landed: it asks again
      expect((await settings(request)).review).toBe(false);
    });

    test('a failed choice of builds goes back to the one it was', async ({ page, request }) => {
      await intercept(page, '/admin/settings', 'PATCH', refuse(500));
      await open(page);
      await builds(page, 4).click();
      await expect(toasts(page)).toHaveText('Builds at once couldn’t be saved, so it’s still 2.');
      await expect(builds(page, 2)).toHaveAttribute('aria-pressed', 'true');
      await expect(builds(page, 4)).toHaveAttribute('aria-pressed', 'false');
      expect((await settings(request)).concurrency).toBe(2);
    });

    test('a write that fails after another flip is not announced: the newest flip is the answer', async ({ page, request }) => {
      let n = 0;
      await intercept(page, '/admin/settings', 'PATCH', async (r) => {
        n++;
        await sleep(250);
        if (n === 1) return refuse(500)(r);
        return r.fallback();
      });
      await open(page);
      await review(page).click();   // fails
      await review(page).click();   // off: already what the server has, and the first one never landed: written again to be sure
      await expect(review(page)).toHaveAttribute('aria-checked', 'false');
      await expect(toasts(page)).toHaveText('Look check turned off');
      expect((await settings(request)).review).toBe(false);
    });
  });

  test.describe('Limits: applied on Save', () => {
    test('nothing changes until Save: it waits disabled, Discard appears with the first edit, Save saves only what changed', async ({ page, request }) => {
      const errors = consoleErrors(page);
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await open(page);
      await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
      await expect(save(page)).toHaveAttribute('data-tip', 'Nothing to save yet');
      await expect(discard(page)).toHaveAttribute('inert', '');
      await lim(page, 'cost').fill('15');
      await expect(save(page)).not.toHaveAttribute('aria-disabled', 'true');
      await expect(discard(page)).not.toHaveAttribute('inert', '');
      await expect(limits(page)).toHaveAttribute('data-dirty', '');
      expect((await settings(request)).limits.costUsd).toBe(12);   // typing saved nothing
      expect(sent).toEqual([]);
      await save(page).click();
      await expect(save(page)).toHaveText('Saved');
      await expect(save(page)).toHaveAttribute('data-tip', 'Everything is saved');
      await expect(discard(page)).toHaveAttribute('inert', '');
      expect(sent).toEqual([{ limits: { costUsd: 15 } }]);   // not the three it did not touch
      expect((await settings(request)).limits).toEqual({ turns: 120, costUsd: 15, minutes: 45, gateRounds: 3 });
      await expect(lim(page, 'cost')).toHaveValue('15');
      await expect(save(page)).toHaveText('Save changes', { timeout: 4000 });   // back after 1.8 s
      await expect(save(page)).toHaveAttribute('data-tip', 'Nothing to save yet');
      expect(errors).toEqual([]);
    });

    test('Enter in a field saves, and the typed 12.0 for 12 is no change', async ({ page, request }) => {
      await open(page);
      await lim(page, 'cost').fill('12.0');
      await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
      await lim(page, 'turns').fill('200');
      await lim(page, 'turns').press('Enter');
      await expect(save(page)).toHaveText('Saved');
      expect((await settings(request)).limits.turns).toBe(200);
    });

    test('each bad number is marked once typing pauses, with one sentence; Save stays off and says why', async ({ page, request }) => {
      await open(page);
      await lim(page, 'cost').fill('0');
      await expect(errorOf(page, 'cost')).toHaveCount(0);   // not on the keystroke
      await expect(errorOf(page, 'cost')).toHaveText('Enter a number above zero.');
      await expect(lim(page, 'cost')).toHaveAttribute('aria-invalid', 'true');
      await expect(lim(page, 'cost')).toHaveAttribute('aria-describedby', 'lim-cost-e');
      await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
      await expect(save(page)).toHaveAttribute('data-tip', 'Fix the highlighted field first');
      await lim(page, 'turns').fill('5');
      await lim(page, 'gates').fill('11');
      await lim(page, 'time').fill('');
      await expect(errorOf(page, 'turns')).toHaveText('Enter a whole number from 10 to 1000.');
      await expect(errorOf(page, 'gates')).toHaveText('Enter a whole number up to 10.');
      await expect(errorOf(page, 'time')).toHaveText('Enter a number above zero.');
      await lim(page, 'cost').fill('600');
      await expect(errorOf(page, 'cost')).toHaveText('Enter a number up to 500.');
      // fixing one clears it at once
      await lim(page, 'cost').fill('13');
      await expect(errorOf(page, 'cost')).toHaveCount(0);
      await expect(lim(page, 'cost')).not.toHaveAttribute('aria-invalid', 'true');
      await expect(save(page)).toHaveAttribute('aria-disabled', 'true');   // the others are still wrong
      // Enter on a form with a wrong field marks it and goes to it, and sends nothing
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await lim(page, 'turns').press('Enter');
      await expect(lim(page, 'turns')).toBeFocused();
      expect(sent).toEqual([]);
      for (const [k, v] of [['turns', '50'], ['gates', '4'], ['time', '30']] as const) await lim(page, k).fill(v);
      await expect(save(page)).not.toHaveAttribute('aria-disabled', 'true');
      await save(page).click();
      await expect(save(page)).toHaveText('Saved');
      expect((await settings(request)).limits).toEqual({ turns: 50, costUsd: 13, minutes: 30, gateRounds: 4 });
    });

    test('cost keeps cents; each field has its own min, max and step; 0.5 is a fine cost', async ({ page, request }) => {
      await open(page);
      for (const [key, min, max, step] of [['turns', '10', '1000', '10'], ['cost', '0', '500', '1'], ['time', '5', '600', '5'], ['gates', '1', '10', '1']] as const) {
        await expect(lim(page, key)).toHaveAttribute('min', min);
        await expect(lim(page, key)).toHaveAttribute('max', max);
        await expect(lim(page, key)).toHaveAttribute('step', step);
      }
      await lim(page, 'cost').fill('12.345');
      await expect(errorOf(page, 'cost')).toHaveText('Enter a number with at most two decimals.');
      await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
      await lim(page, 'cost').fill('12.34');
      await expect(errorOf(page, 'cost')).toHaveCount(0);
      await lim(page, 'cost').fill('0.5');
      await expect(errorOf(page, 'cost')).toHaveCount(0);
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await save(page).click();
      await expect(save(page)).toHaveText('Saved');
      expect(sent).toEqual([{ limits: { costUsd: 0.5 } }]);
      expect((await settings(request)).limits.costUsd).toBe(0.5);
      await expect(lim(page, 'cost')).toHaveValue('0.5');
    });

    test('a field is marked when it is left, without waiting', async ({ page }) => {
      await open(page);
      await lim(page, 'turns').fill('0');
      await lim(page, 'turns').blur();
      await expect(errorOf(page, 'turns')).toHaveText('Enter a number above zero.');
    });

    test('a save that fails keeps what was typed, says so in one sentence, and can be tried again', async ({ page, request }) => {
      const errors = consoleErrors(page);
      await intercept(page, '/admin/settings', 'PATCH', async (r) => { await sleep(300); await refuse(500)(r); });
      await open(page);
      await lim(page, 'cost').fill('15');
      await lim(page, 'turns').fill('200');
      await save(page).click();
      await expect(save(page)).toHaveAttribute('aria-busy', 'true');
      await expect(toasts(page)).toHaveText('The limits couldn’t be saved, so your changes are still here.');
      await expect(page.getByText('P2002')).toHaveCount(0);
      await expect(lim(page, 'cost')).toHaveValue('15');
      await expect(lim(page, 'turns')).toHaveValue('200');
      await expect(save(page)).not.toHaveAttribute('aria-disabled', 'true');
      await expect(save(page)).not.toHaveAttribute('aria-busy', 'true');
      await expect(discard(page)).not.toHaveAttribute('inert', '');
      expect((await settings(request)).limits.costUsd).toBe(12);
      await page.unroute(`**${MOCK}/admin/settings`);
      await save(page).click();
      await expect(save(page)).toHaveText('Saved');
      expect((await settings(request)).limits).toEqual({ turns: 200, costUsd: 15, minutes: 45, gateRounds: 3 });
      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    });

    test('while it saves: busy, one request however often Save is pressed, and a number typed meanwhile stays', async ({ page, request }) => {
      await intercept(page, '/admin/settings', 'PATCH', slow(500));
      const sent = bodies(page, '/admin/settings', 'PATCH');
      await open(page);
      await lim(page, 'cost').fill('15');
      await save(page).click();
      await expect(save(page)).toHaveAttribute('aria-busy', 'true');
      await lim(page, 'cost').press('Enter');
      await save(page).click({ force: true });
      await lim(page, 'turns').fill('300');   // typed while the first write is on its way
      await expect(save(page)).toHaveText('Saved');
      expect(sent).toEqual([{ limits: { costUsd: 15 } }]);
      await expect(lim(page, 'turns')).toHaveValue('300');
      await expect(save(page)).not.toHaveAttribute('aria-disabled', 'true');   // it is still to save
      expect((await settings(request)).limits.turns).toBe(120);
    });

    test('Discard puts the saved numbers back and keeps focus in the form', async ({ page }) => {
      await open(page);
      await lim(page, 'cost').fill('15');
      await lim(page, 'time').fill('50');
      await discard(page).click();
      await expect(lim(page, 'cost')).toHaveValue('12');
      await expect(lim(page, 'time')).toHaveValue('45');
      await expect(discard(page)).toHaveAttribute('inert', '');
      await expect(lim(page, 'cost')).toBeFocused();
      await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
    });

    test('leaving with unsaved numbers keeps them: they are still there on return, and in a reload', async ({ page, request }) => {
      await open(page);
      await lim(page, 'cost').fill('15');
      await lim(page, 'turns').fill('0');   // not even valid: still kept
      await page.getByRole('link', { name: 'Studio', exact: true }).click();
      await expect(page).toHaveURL('/');
      await page.goBack();
      await loaded(page);
      await expect(lim(page, 'cost')).toHaveValue('15');
      await expect(lim(page, 'turns')).toHaveValue('0');
      await expect(errorOf(page, 'turns')).toHaveText('Enter a number above zero.');
      await expect(discard(page)).not.toHaveAttribute('inert', '');
      await page.reload();
      await loaded(page);
      await expect(lim(page, 'cost')).toHaveValue('15');
      await discard(page).click();
      await page.reload();
      await loaded(page);
      await expect(lim(page, 'cost')).toHaveValue('12');
      expect((await settings(request)).limits.costUsd).toBe(12);
    });

    test('numbers changed elsewhere reach the fields that were not touched; what was typed stays', async ({ page, request }) => {
      await open(page);
      await lim(page, 'cost').fill('15');
      expect((await request.patch(`${MOCK}/admin/settings`, { data: { limits: { turns: 300, costUsd: 99 } } })).ok()).toBe(true);
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));   // the tab comes back
      await expect(lim(page, 'turns')).toHaveValue('300');   // not touched: follows the server
      await expect(lim(page, 'cost')).toHaveValue('15');   // typed: stays
      await save(page).click();
      await expect(save(page)).toHaveText('Saved');
      expect((await settings(request)).limits).toEqual({ turns: 300, costUsd: 15, minutes: 45, gateRounds: 3 });
    });

    test('a 403 while the form is open ends in the same sentence as the page, and the typed numbers wait', async ({ page }) => {
      await open(page);
      await lim(page, 'cost').fill('15');
      await intercept(page, '/admin/settings', 'PATCH', refuse(403));
      await save(page).click();
      await expect(toasts(page)).toHaveText('Only admins can do that.');
      await expect(lim(page, 'cost')).toHaveValue('15');
    });
  });

  test('the Builder image is 26h old whatever the age of the mock server (the seed’s age, moved on with it)', async ({ request }) => {
    expect((Date.now() - Date.parse((await settings(request)).image.builtAt)) / H).toBeCloseTo(26, 1);   // within 3 minutes
  });

  test.describe('Running previews', () => {
    const row = (page: Page, name: string) => group(page, 'Running previews').locator('[data-preview]', { hasText: name });

    test('the mock lists two previews as settings.html draws them: Tidemark running, Atelier Tejo (a website) idle; Stop works on each', async ({ page, request }) => {
      const errors = consoleErrors(page);
      const listed = async () => (await (await request.get(`${MOCK}/admin/containers`)).json()) as { projectSlug: string; state: string; startedAt: string }[];
      expect((await listed()).filter((c) => ['tidemark', 'ateliertejo'].includes(c.projectSlug)).map((c) => [c.projectSlug, c.state])).toEqual([['tidemark', 'running'], ['ateliertejo', 'idle']]);
      // opening a project is seeing its preview: it is idle no more, until a test says so again
      expect((await request.get(`${MOCK}/projects/ateliertejo`)).ok()).toBe(true);
      expect((await listed()).find((c) => c.projectSlug === 'ateliertejo')!.state).toBe('running');
      expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'ateliertejo', idle: true } })).ok()).toBe(true);
      await open(page);
      // the longest up first, each with the time up that the seed gave it, whatever the age of the mock server (it is counted back from now, not from when the server started)
      await expect(row(page, 'Tidemark').locator('.k-status')).toHaveText('Running · 1d 1h');
      await expect(row(page, 'Atelier Tejo').locator('.k-status')).toHaveText('Idle · 23h 40m');
      await expect(row(page, 'Atelier Tejo').locator('.k-status')).toHaveAttribute('data-status', 'idle');
      const order = await group(page, 'Running previews').locator('[data-preview]').evaluateAll((els) => els.map((e) => e.textContent ?? ''));
      expect(order.findIndex((t) => t.includes('Tidemark'))).toBeLessThan(order.findIndex((t) => t.includes('Atelier Tejo')));
      // Stop on the idle one: it goes, Tidemark stays up
      await page.getByRole('button', { name: 'Stop Atelier Tejo' }).click();
      await expect(row(page, 'Atelier Tejo').locator('.k-status')).toHaveText('Stopped');
      await expect(row(page, 'Atelier Tejo')).toHaveCount(0, { timeout: 5000 });
      await expect(row(page, 'Tidemark').locator('.k-status')).toContainText('Running');
      expect((await listed()).map((c) => c.projectSlug)).not.toContain('ateliertejo');
      expect((await (await request.get(`${MOCK}/projects/ateliertejo`)).json()).status).toBe('STOPPED');
      // wake the site again: up and running, not idle, so two previews run at once
      expect((await request.post(`${MOCK}/projects/ateliertejo/preview/wake`)).ok()).toBe(true);
      expect((await listed()).filter((c) => ['tidemark', 'ateliertejo'].includes(c.projectSlug)).map((c) => [c.projectSlug, c.state])).toEqual([['tidemark', 'running'], ['ateliertejo', 'running']]);
      expect(errors).toEqual([]);
    });

    test('Stop: a spinner while it works, then Stopped and Stop off, then the row leaves; nothing asks first', async ({ page, request }) => {
      const errors = consoleErrors(page);
      const sent: string[] = [];
      page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/stop')) sent.push(r.url().replace(/^.*\/admin/, '')); });
      await open(page);
      const stop = page.getByRole('button', { name: 'Stop Tidemark' });
      await expect(row(page, 'Tidemark').locator('.k-status')).toContainText('Running');
      await expect(row(page, 'Tidemark').locator('.k-status__meta')).toContainText(/\d+(m|h \d+m|d \d+h)/);
      await stop.click();
      await expect(stop).toHaveAttribute('aria-busy', 'true');
      await expect(row(page, 'Tidemark').locator('.k-status')).toHaveText('Stopped');
      await expect(stop).toHaveAttribute('aria-disabled', 'true');
      await expect(stop).toHaveAttribute('data-tip', 'Opening the project starts it again');
      await expect(stop).not.toHaveAttribute('aria-busy', 'true');
      await stop.click({ force: true });   // off: no second stop
      await expect(row(page, 'Tidemark')).toHaveCount(0, { timeout: 5000 });
      expect(sent).toEqual(['/containers/tidemark/stop']);
      expect((await (await request.get(`${MOCK}/admin/containers`)).json()).map((c: { projectSlug: string }) => c.projectSlug)).not.toContain('tidemark');
      expect((await (await request.get(`${MOCK}/projects/tidemark`)).json()).status).toBe('STOPPED');   // the project is asleep, not gone
      expect(errors).toEqual([]);
    });

    test('a double click stops once', async ({ page }) => {
      const sent: string[] = [];
      page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/stop')) sent.push(r.url()); });
      await open(page);
      await page.getByRole('button', { name: 'Stop Tidemark' }).dblclick();
      await expect(row(page, 'Tidemark').locator('.k-status')).toHaveText('Stopped');
      expect(sent).toHaveLength(1);
    });

    test('Stop that fails: the row stays running, with one sentence, and can be stopped again', async ({ page }) => {
      await page.route(`**${MOCK}/admin/containers`, (r) => r.fulfill({ json: previews() }));
      let n = 0;
      await page.route('**/admin/containers/*/stop', (r) => (++n === 1 ? refuse(500)(r) : r.fulfill({ json: [previews()[1]] })));
      await open(page);
      await page.getByRole('button', { name: 'Stop Tidemark' }).click();
      await expect(toasts(page)).toHaveText('Tidemark couldn’t be stopped, so it’s still running.');
      await expect(page.getByText('P2002')).toHaveCount(0);
      await expect(row(page, 'Tidemark').locator('.k-status')).toContainText('Running');
      await expect(page.getByRole('button', { name: 'Stop Tidemark' })).not.toHaveAttribute('aria-busy', 'true');
      await page.getByRole('button', { name: 'Stop Tidemark' }).click();
      await expect(row(page, 'Tidemark').locator('.k-status')).toHaveText('Stopped');
      await expect(row(page, 'Atelier Tejo')).toHaveCount(1);   // the other one is untouched
    });

    test('a preview that is idle says Idle with its time; a stopped one elsewhere leaves the list without ceremony', async ({ page }) => {
      let list = previews();
      await page.route(`**${MOCK}/admin/containers`, (r) => r.fulfill({ json: list }));
      await open(page);
      await expect(row(page, 'Atelier Tejo').locator('.k-status')).toHaveText(/^Idle · 23h 4\dm$/);
      await expect(row(page, 'Atelier Tejo').locator('.k-status')).toHaveClass(/k-status--neutral/);
      await expect(row(page, 'Tidemark').locator('.k-status')).toHaveClass(/k-status--success/);
      list = [previews()[0]];
      await expect(row(page, 'Atelier Tejo')).toHaveCount(0, { timeout: 8000 });   // the list polls
      await expect(row(page, 'Tidemark')).toHaveCount(1);
    });

    test('a list that does not load says so in its own card and tries again; the rest of the page works', async ({ page }) => {
      let broken = true;
      await page.route(`**${MOCK}/admin/containers`, (r) => (broken ? refuse(500)(r) : r.fallback()));
      await open(page);
      const card = group(page, 'Running previews');
      await expect(card.getByText('Running previews couldn’t be loaded.')).toBeVisible();
      await expect(card.getByText('P2002')).toHaveCount(0);
      await expect(review(page)).toBeEnabled();
      broken = false;
      await card.getByRole('button', { name: 'Try again' }).click();
      await expect(row(page, 'Tidemark')).toHaveCount(1);
    });

    test('a list that stops refreshing keeps its rows, says so, and tries again', async ({ page }) => {
      let down = false;
      await page.route(`**${MOCK}/admin/containers`, (r) => (down ? refuse(500)(r) : r.fulfill({ json: previews() })));
      await open(page);
      const card = group(page, 'Running previews');
      await expect(row(page, 'Atelier Tejo')).toHaveCount(1);
      down = true;
      const notice = card.locator('.k-notice');
      await expect(notice.locator('.k-notice__text')).toContainText('Running previews couldn’t be refreshed, so what’s shown may be out of date.', { timeout: 10_000 });   // the list polls every 5 s
      await expect(row(page, 'Tidemark')).toHaveCount(1);   // the rows stay
      await expect(row(page, 'Atelier Tejo')).toHaveCount(1);
      await expect(page.getByText('P2002')).toHaveCount(0);
      down = false;
      await notice.getByRole('button', { name: 'Try again' }).click();
      await expect(notice).toHaveCount(0);
      await expect(row(page, 'Tidemark')).toHaveCount(1);
    });

    test('a list that is not a list is the same sentence, not a crash', async ({ page }) => {
      const errors = consoleErrors(page);
      await page.route(`**${MOCK}/admin/containers`, (r) => r.fulfill({ json: [{ id: 1 }] }));
      await open(page);
      await expect(group(page, 'Running previews').getByText('Running previews came back in a form Studio can’t read.')).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('no previews: one line with Cinder asleep, and the row heights hold in the others', async ({ page }) => {
      await page.route(`**${MOCK}/admin/containers`, (r) => r.fulfill({ json: [] }));
      await open(page);
      await expect(group(page, 'Running previews').getByText('No previews running')).toBeVisible();
      await expect(group(page, 'Running previews').locator('.k-cinder')).toHaveAttribute('data-mood', 'asleep');
    });

    test('many previews: the card grows, every Stop reachable at 390', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const many = Array.from({ length: 30 }, (_, i) => ({ ...previews()[0], id: `c${i}`, projectSlug: `p${i}`, projectName: `Project ${i}`, webPort: 4000 + 2 * i, apiPort: 4001 + 2 * i }));
      await page.route(`**${MOCK}/admin/containers`, (r) => r.fulfill({ json: many }));
      await open(page);
      await expect(group(page, 'Running previews').locator('[data-preview]')).toHaveCount(30);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole('button', { name: 'Stop Project 29' }).scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: 'Stop Project 29' })).toBeInViewport();
    });
  });

  test('keyboard only: Tab reaches every control in order, Space and Enter work them', async ({ page, request }) => {
    await justTidemark(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await page.getByRole('link', { name: 'API key', exact: true }).focus();
    const order: string[] = [];
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => { const a = document.activeElement as HTMLElement; return a.id || a.getAttribute('aria-label') || a.textContent?.trim() || a.tagName; }));
      if (order.at(-1) === 'Stop Tidemark') break;
    }
    // Discard is inert until something changed, so Tab skips it; Save (aria-disabled, so its tooltip can say why) is reached
    expect(order).toEqual(['Limits', 'Concurrency', 'Builder', 'Running previews', 'set-iv-model', 'set-iv-effort', 'lim-turns', 'lim-cost', 'lim-time', 'lim-gates', 'Save changes', '1', '2', '3', '4', 'Check the look after each build', 'Stop Tidemark']);
    // with a change made, Discard comes just before Save
    await lim(page, 'gates').fill('4');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Discard');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Save changes');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');   // Discard, from the keyboard
    await expect(lim(page, 'gates')).toHaveValue('3');
    await builds(page, 3).focus();
    await page.keyboard.press('Enter');
    await expect(toasts(page)).toHaveText('Up to 3 builds at once');
    expect((await settings(request)).concurrency).toBe(3);
  });

  test('at 200% zoom (a 720 px window) nothing is cut off or pushed wider', async ({ page }) => {
    await justTidemark(page);
    await page.setViewportSize({ width: 720, height: 450 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await save(page).scrollIntoViewIfNeeded();
    await expect(save(page)).toBeInViewport();
    await page.getByRole('button', { name: 'Stop Tidemark' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Stop Tidemark' })).toBeInViewport();
  });

  test('narrow: the section nav becomes a row, and nothing is wider than the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const nav = await page.locator('.k-snav').boundingBox();
    const first = await page.getByRole('link', { name: 'API key', exact: true }).boundingBox();
    const second = await page.getByRole('link', { name: 'Limits', exact: true }).boundingBox();
    expect(second!.y).toBe(first!.y);   // one row
    expect(nav!.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

test.describe('Sign in', () => {
  test.use({ signedIn: false });
  const email = (page: Page) => page.getByLabel('Email');
  const password = (page: Page) => page.getByLabel('Password', { exact: true });
  const submit = (page: Page) => page.getByRole('button', { name: 'Sign in', exact: true });
  const demo = (page: Page, who: 'Admin' | 'Maker') => page.getByRole('button', { name: `Sign in as ${who}` });
  const alert = (page: Page) => page.locator('form .k-field__error');
  const open = async (page: Page, to = '/login') => {
    await page.goto(to);
    await expect(page.getByRole('heading', { name: 'Sign in to Studio' })).toBeVisible();
    await expect(email(page)).toBeFocused();   // autofocus, once the page has hydrated
    await expect(page.locator('.s-signin-mark .k-cinder svg')).toBeVisible();   // and Cinder is drawn once it is alive: the button is a submit button from then
  };
  const fill = async (page: Page, e = 'iris@studio.dev', p = 'a password') => { await email(page).fill(e); await password(page).fill(p); };
  const logins = (page: Page) => {
    const seen: unknown[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/auth/login')) seen.push(r.postDataJSON()); });
    return seen;
  };

  test('the form: its words, Cinder, and the demo accounts with their addresses as tooltips', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    await expect(page).toHaveTitle('Sign in · Studio');
    await expect(email(page)).toHaveAttribute('placeholder', 'you@company.com');
    await expect(email(page)).toHaveAttribute('autocomplete', 'email');
    await expect(password(page)).toHaveAttribute('autocomplete', 'current-password');
    await expect(password(page)).toHaveAttribute('type', 'password');
    await expect(page.getByText('Demo accounts')).toBeVisible();
    await expect(demo(page, 'Admin')).toHaveText('Admin');
    await expect(demo(page, 'Admin')).toHaveAttribute('data-tip', 'admin@studio.dev');
    await expect(demo(page, 'Maker')).toHaveAttribute('data-tip', 'maker@studio.dev');
    await expect(page.locator('.s-signin-mark .k-cinder')).toHaveAttribute('data-cinder', 'portrait');
    await expect(page.locator('.s-signin-mark .k-cinder svg')).toBeVisible();
    await expect(alert(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Cinder looks away while the password is typed, and listens to the email', async ({ page }) => {
    await open(page);
    const cinder = page.locator('.s-signin-mark .k-cinder');
    await expect(cinder).toHaveAttribute('data-mood', 'idle');
    await password(page).focus();
    await expect(cinder).toHaveAttribute('data-mood', 'asleep');
    await email(page).focus();
    await expect(cinder).toHaveAttribute('data-mood', 'idle');
  });

  test('the password can be shown and hidden, and the button names what it will do', async ({ page }) => {
    await open(page);
    await password(page).fill('secret-words');
    const eye = page.locator('.k-input-end .k-iconbtn');
    await expect(eye).toHaveAttribute('aria-label', 'Show the password');
    await expect(eye).toHaveAttribute('aria-pressed', 'false');
    await eye.click();
    await expect(password(page)).toHaveAttribute('type', 'text');
    await expect(password(page)).toHaveValue('secret-words');
    await expect(eye).toHaveAttribute('aria-label', 'Hide the password');
    await expect(eye).toHaveAttribute('aria-pressed', 'true');
    await eye.click();
    await expect(password(page)).toHaveAttribute('type', 'password');
  });

  test('the form checks before it asks: what is missing, one sentence, the field it is about', async ({ page }) => {
    const sent = logins(page);
    await open(page);
    await submit(page).click();
    await expect(alert(page)).toHaveText('Enter your email');
    await expect(email(page)).toBeFocused();
    await expect(email(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(email(page)).toHaveAttribute('aria-describedby', 's-signin-email-e');
    await email(page).fill('nope');
    await expect(alert(page)).toHaveCount(0);   // typing clears it
    await submit(page).click();
    await expect(alert(page)).toHaveText('That doesn’t look like an email address');
    await email(page).fill('iris@studio.dev');
    await submit(page).click();
    await expect(alert(page)).toHaveText('Enter your password');
    await expect(password(page)).toBeFocused();
    await expect(password(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(email(page)).not.toHaveAttribute('aria-invalid', 'true');
    await password(page).fill('x');
    await expect(alert(page)).toHaveCount(0);
    expect(sent).toEqual([]);
  });

  test('a wrong email or password: one sentence under the password, back in it, emptied; the email is kept', async ({ page }) => {
    const errors = consoleErrors(page);
    await authApi(page, (path) => (path === '/auth/login' ? noMatch : undefined));
    const sent = logins(page);
    await open(page);
    await fill(page, 'iris@studio.dev', 'not-it');
    await submit(page).click();
    await expect(alert(page)).toHaveText('That email and password don’t match an account');
    await expect(alert(page)).toHaveAttribute('role', 'alert');
    await expect(page.locator('.k-field', { has: password(page) }).locator('.k-field__error')).toHaveCount(1);   // under the password
    await expect(password(page)).toBeFocused();
    await expect(password(page)).toHaveValue('');
    await expect(password(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(password(page)).toHaveAttribute('aria-describedby', 's-signin-password-e');
    await expect(email(page)).toHaveValue('iris@studio.dev');
    await expect(page.getByText('Invalid email or password')).toHaveCount(0);
    expect(sent).toEqual([{ email: 'iris@studio.dev', password: 'not-it' }]);
    await expect(submit(page)).not.toHaveAttribute('aria-busy', 'true');
    await password(page).fill('again');   // typing clears the sentence
    await expect(alert(page)).toHaveCount(0);
    await expect(password(page)).not.toHaveAttribute('aria-invalid', 'true');
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  for (const [name, reply, words] of [
    ['too many tries', tooMany, 'Too many tries, so try again in a minute'],
    ['a server error', { status: 500, json: { message: 'Prisma P1001 cannot reach database' } }, 'Something went wrong on Studio’s side, so try again in a moment'],
    ['a bad gateway with no body', { status: 502 }, 'Something went wrong on Studio’s side, so try again in a moment'],
    ['a reply it cannot use', { status: 200, json: { ok: true } }, 'Sign in didn’t work, so try again in a moment'],
    ['a request the server refuses', { status: 400, json: { message: ['email must be an email'] } }, 'Sign in didn’t work, so try again in a moment'],
    ['no connection', 'refuse', 'Studio can’t be reached, so check your connection and try again'],
  ] as const) {
    test(`${name}: one sentence, nothing typed is lost, and it can be tried again`, async ({ page }) => {
      const errors = consoleErrors(page);
      let n = 0;
      await authApi(page, (path) => (path === '/auth/login' ? (++n === 1 ? reply : SIGNED_IN) : undefined));
      await open(page);
      await fill(page);
      await submit(page).click();
      await expect(alert(page)).toHaveText(words);
      await expect(page.getByText(/Throttler|Prisma|P1001|must be an email|Too Many Requests/)).toHaveCount(0);
      await expect(email(page)).toHaveValue('iris@studio.dev');
      await expect(password(page)).toHaveValue('a password');   // it was not wrong, so it is not cleared
      await expect(email(page)).not.toHaveAttribute('aria-invalid', 'true');
      await expect(password(page)).not.toHaveAttribute('aria-invalid', 'true');
      await expect(submit(page)).not.toHaveAttribute('aria-busy', 'true');
      await expect(submit(page)).toBeEnabled();
      await submit(page).click();   // the second try goes through
      await expect(page).toHaveURL('/');
      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    });
  }

  test('a slow answer: the button works, nothing else sends, Enter does nothing, then it goes on', async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    await authApi(page, async (path) => { if (path === '/auth/login') { await gate; return SIGNED_IN; } });
    const sent = logins(page);
    await open(page);
    await fill(page);
    await submit(page).click();
    await expect(submit(page)).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('form')).toHaveAttribute('aria-busy', 'true');
    await expect(submit(page)).toBeFocused();   // it keeps focus: it is busy, not disabled
    await expect(email(page)).toHaveAttribute('readonly', '');   // what was sent is what the fields show
    await expect(password(page)).toHaveAttribute('readonly', '');
    await expect(demo(page, 'Admin')).toHaveAttribute('aria-disabled', 'true');
    await expect(demo(page, 'Maker')).toHaveAttribute('aria-disabled', 'true');
    await email(page).press('Enter');
    await password(page).press('Enter');
    await submit(page).click({ force: true });
    await demo(page, 'Admin').click({ force: true });
    await page.waitForTimeout(400);
    expect(sent).toHaveLength(1);
    await expect(email(page)).toHaveValue('iris@studio.dev');   // the demo did not overwrite it
    release();
    await expect(page).toHaveURL('/');
  });

  test('a server that never answers: after the wait the form is free again, with what was typed', async ({ page }) => {
    test.setTimeout(60_000);
    let hang = true;
    await authApi(page, (path) => (path === '/auth/login' ? (hang ? new Promise<undefined>(() => {}) : SIGNED_IN) : undefined));
    const sent = logins(page);
    await open(page);
    await fill(page);
    await submit(page).click();
    await expect(submit(page)).toHaveAttribute('aria-busy', 'true');
    await expect(alert(page)).toHaveText('Studio isn’t answering, so try again in a moment', { timeout: 25_000 });
    await expect(submit(page)).not.toHaveAttribute('aria-busy', 'true');
    await expect(email(page)).toHaveValue('iris@studio.dev');   // nothing typed is lost
    await expect(password(page)).toHaveValue('a password');
    await expect(email(page)).not.toHaveAttribute('readonly', '');
    await expect(password(page)).not.toHaveAttribute('readonly', '');
    await expect(demo(page, 'Admin')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('form')).not.toHaveAttribute('aria-busy', 'true');
    hang = false;
    await submit(page).click();   // and it can be tried again
    await expect(page).toHaveURL('/');
    expect(sent).toHaveLength(2);
  });

  test('the demo buttons fill the form with the account and sign in', async ({ page }) => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    await authApi(page, async (path) => { if (path === '/auth/login') { await gate; return SIGNED_IN; } });
    const sent = logins(page);
    await open(page);
    await demo(page, 'Maker').click();
    await expect(email(page)).toHaveValue('maker@studio.dev');
    await expect(password(page)).toHaveValue('user123');
    await expect(demo(page, 'Maker')).toHaveAttribute('aria-busy', 'true');
    await expect(demo(page, 'Admin')).toHaveAttribute('aria-disabled', 'true');
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true');
    release();
    await expect(page).toHaveURL('/');
    expect(sent).toEqual([{ email: 'maker@studio.dev', password: 'user123' }]);
  });

  test('the Admin button signs in as the admin', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/login' ? SIGNED_IN : undefined));
    const sent = logins(page);
    await open(page);
    await demo(page, 'Admin').click();
    await expect(page).toHaveURL('/');
    expect(sent).toEqual([{ email: 'admin@studio.dev', password: 'admin123' }]);
  });

  test('a demo account the server does not have: one sentence, the fields stay filled, the buttons are free again', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/login' ? noMatch : undefined));
    await open(page);
    await demo(page, 'Admin').click();
    await expect(alert(page)).toHaveText('That demo account isn’t on this server');
    await expect(email(page)).toHaveValue('admin@studio.dev');
    await expect(password(page)).toHaveValue('admin123');
    await expect(password(page)).toBeFocused();
    await expect(demo(page, 'Admin')).not.toHaveAttribute('aria-busy', 'true');
    await expect(demo(page, 'Maker')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('Invalid email or password')).toHaveCount(0);
  });

  test('autofill: values the browser puts in without a keystroke are sent', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/login' ? SIGNED_IN : undefined));
    const sent = logins(page);
    await open(page);
    await page.evaluate(() => {   // no input event, as an autofill that never fires one
      (document.getElementById('s-signin-email') as HTMLInputElement).value = 'filled@studio.dev';
      (document.getElementById('s-signin-password') as HTMLInputElement).value = 'filled-in';
    });
    await submit(page).click();
    await expect(page).toHaveURL('/');
    expect(sent).toEqual([{ email: 'filled@studio.dev', password: 'filled-in' }]);
  });

  test('words typed before the page has woken up are still there when it has', async ({ page }) => {
    await page.route('**/_next/static/**/*.js', async (r) => { await sleep(1500); await r.fallback(); });   // a slow script: the form shows first
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await email(page).fill('early@studio.dev');
    await password(page).fill('typed-early');
    await expect(page.locator('.s-signin-mark .k-cinder svg')).toBeVisible({ timeout: 20_000 });   // Cinder is drawn once the page is alive
    await expect(email(page)).toHaveValue('early@studio.dev');
    await expect(password(page)).toHaveValue('typed-early');
  });

  test('keyboard only: Tab goes email, password, show, Sign in, the demos; Enter signs in from either field', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/login' ? SIGNED_IN : undefined));
    const sent = logins(page);
    await open(page);
    const at = () => page.evaluate(() => { const a = document.activeElement as HTMLElement; return a.id || a.getAttribute('aria-label') || a.textContent?.trim() || a.tagName; });
    await page.keyboard.type('iris@studio.dev');
    await page.keyboard.press('Tab');
    expect(await at()).toBe('s-signin-password');
    await page.keyboard.type('a password');
    const order: string[] = [];
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); order.push(await at()); }
    expect(order).toEqual(['Show the password', 'Sign in', 'Sign in as Admin', 'Sign in as Maker']);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Space');   // Show the password, from the keyboard
    await expect(password(page)).toHaveAttribute('type', 'text');
    await password(page).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/');
    expect(sent).toEqual([{ email: 'iris@studio.dev', password: 'a password' }]);
  });

  test('Enter in the email field signs in too', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/login' ? SIGNED_IN : undefined));
    await open(page);
    await fill(page);
    await email(page).press('Enter');
    await expect(page).toHaveURL('/');
  });

  test('signing in goes where the link says, and only inside Studio', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/login' ? SIGNED_IN : undefined));
    await open(page, `/login?next=${encodeURIComponent('/p/harbour?view=plan')}`);
    await fill(page);
    await submit(page).click();
    await expect(page).toHaveURL('/p/harbour?view=plan');
  });

  for (const next of ['//evil.example/x', 'https://evil.example', '/\\evil.example', '/login?next=/settings']) {
    test(`a return address that leaves Studio or loops is ignored: ${next}`, async ({ page }) => {
      await authApi(page, (path) => (path === '/auth/login' ? SIGNED_IN : undefined));
      await open(page, `/login?next=${encodeURIComponent(next)}`);
      await fill(page);
      await submit(page).click();
      await expect(page).toHaveURL('/');
    });
  }

  /* ---------- one tab, two people ---------- */
  const THEO = { id: 'u2', email: 'maker@studio.dev', firstName: 'Theo', lastName: 'Marsh', fullName: 'Theo Marsh', roles: ['USER'] };
  const homeDraft = (page: Page) => page.getByRole('textbox', { name: 'Describe what to build' });

  test('signing out clears what the person left in the tab: the next person to sign in sees none of their projects, in any frame, and none of their words', async ({ page, request }) => {
    const errors = consoleErrors(page);
    const all: { name: string }[] = await (await request.get(`${MOCK}/projects`)).json();
    const iris = { ...all[0], id: 'zephyr', slug: 'zephyr', name: 'Zephyr Iris Only' }, rest = all.slice(1);
    let who = USER;
    await authApi(page, (path, body) => {
      if (path === '/auth/login') { who = body?.email?.startsWith('maker') ? THEO : USER; return { status: 200, json: { user: who, expiresAt: Date.now() + 900_000 } }; }
      if (path === '/auth/me') return { status: 200, json: { user: who } };
      if (path === '/auth/logout') return { status: 204 };
    });
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: who === USER ? [iris, ...rest] : rest }) : r.fallback()));
    await open(page);
    await fill(page, 'admin@studio.dev', 'admin123');
    await submit(page).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('.k-ptile__name').getByText('Zephyr Iris Only')).toBeVisible();
    await homeDraft(page).fill('Iris’s private draft');
    expect(await page.evaluate(() => sessionStorage.getItem('studio.words.new'))).toBe('Iris’s private draft');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL('/login');
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('studio.words')))).toEqual([]);
    // from here on, every frame: Iris's project is never in the page, nor in the query cache's reach of the next person
    await expect(page.getByRole('heading', { name: 'Sign in to Studio' })).toBeVisible();
    await page.evaluate(() => {
      const w = window as unknown as { __iris: boolean };
      w.__iris = false;
      const look = () => { if (document.body.textContent?.includes('Zephyr Iris Only')) w.__iris = true; };
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
      look();
    });
    await fill(page, 'maker@studio.dev', 'user123');
    await submit(page).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('.k-ptile__name').getByText(rest[0].name, { exact: true }).first()).toBeVisible();
    await expect(homeDraft(page)).toHaveValue('');
    await page.waitForTimeout(500);   // past the first frames, and the first read that replaces what was never cached
    expect(await page.evaluate(() => (window as unknown as { __iris: boolean }).__iris)).toBe(false);
    await expect(page.getByText('Zephyr Iris Only')).toHaveCount(0);
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  for (const [left, kept] of [['u9', ''], ['u1', 'Left in the tab']] as const) {
    test(`a session that ended: ${left === 'u1' ? 'the same person signing in again finds their words' : 'a different person signing in does not get the last one’s words'}`, async ({ page }) => {
      await page.addInitScript(([person, words]) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        sessionStorage.setItem('studio.person', person);
        sessionStorage.setItem('studio.words.new', words);
      }, [left, 'Left in the tab']);
      await authApi(page, (path) => (path === '/auth/login' ? SIGNED_IN : path === '/auth/me' ? { status: 200, json: { user: USER } } : undefined));
      await open(page);
      await fill(page);
      await submit(page).click();
      await expect(page).toHaveURL('/');
      await expect(homeDraft(page)).toHaveValue(kept);
    });
  }

  test('200% zoom (a 720 × 450 window): nothing is cut off, every control can be reached', async ({ page }) => {
    await page.setViewportSize({ width: 720, height: 450 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await demo(page, 'Maker').scrollIntoViewIfNeeded();
    await expect(demo(page, 'Maker')).toBeInViewport();
    await page.mouse.wheel(0, -500);
    await expect(page.getByRole('heading', { name: 'Sign in to Studio' })).toBeInViewport();   // nothing is above the top
    await submit(page).click();   // clickable
    await expect(alert(page)).toHaveText('Enter your email');
  });

  test('390 wide: the form fits with room at its sides', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const box = await page.locator('form').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(24);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390 - 24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await fill(page);
    await authApi(page, () => ({ status: 429 }));
    await submit(page).click();
    await expect(alert(page)).toBeInViewport();
    const err = await alert(page).boundingBox();
    expect(err!.x + err!.width).toBeLessThanOrEqual(390 - 24);
  });
});

test.describe('Sign in with a session', () => {
  test('a session that ended comes back to Sign in with the page kept, and signing in returns there', async ({ page }) => {
    const errors = consoleErrors(page);
    let session = false;
    await authApi(page, (path) => {
      if (path === '/auth/login') { session = true; return SIGNED_IN; }
      if (path === '/auth/me') return session ? { status: 200, json: { user: USER } } : { status: 401, json: { message: 'Unauthorized' } };
      if (path === '/auth/refresh') return { status: 401, json: { message: 'Unauthorized' } };   // nothing to renew: the session is over
    });
    await page.goto('/settings?from=mail');   // the persisted user says signed in; the server says the session is over
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/settings?from=mail')}`);
    await expect(page.getByRole('heading', { name: 'Sign in to Studio' })).toBeVisible();
    await page.getByLabel('Email').fill('admin@studio.dev');
    await page.getByLabel('Password', { exact: true }).fill('admin123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/settings?from=mail');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  test('a session that ended on Home needs no return address', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/me' || path === '/auth/refresh' ? { status: 401, json: { message: 'Unauthorized' } } : undefined));
    await page.goto('/');
    await expect(page).toHaveURL('/login');
  });

  // the wait between Sign in and everything: /auth/me is held, so the guard has nothing to show but the wait
  async function holdMe(page: Page) {
    let release!: () => void;
    const held = new Promise<void>((done) => { release = done; });
    await authApi(page, async (path) => {
      if (path !== '/auth/me') return undefined;
      await held;
      return { status: 200, json: { user: USER } };
    });
    return release;
  }

  test('the wait for the session is Kiln’s spinner on the canvas, in dark and in light', async ({ page }) => {
    const release = await holdMe(page);
    await page.goto('/settings');
    const wait = page.getByRole('status').filter({ hasText: 'Loading' });
    await expect(wait).toHaveClass('s-auth-wait');
    await expect(wait.locator('.k-spinner')).toBeVisible();
    await expect(wait.locator('.s-auth-wait__in')).toHaveCSS('opacity', '1');   // it comes in after a beat, so a quick answer never flashes it
    expect((await wait.boundingBox())!.height).toBe(900);
    await shot(page, 'auth-loading-1440-dark');
    const dark = await wait.evaluate((el) => getComputedStyle(el).color);
    await page.evaluate(() => localStorage.setItem('theme', 'light'));
    await page.reload();
    await expect(wait.locator('.s-auth-wait__in')).toHaveCSS('opacity', '1');
    expect(await wait.evaluate((el) => getComputedStyle(el).color)).not.toBe(dark);
    await shot(page, 'auth-loading-1440-light');
    release();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect(wait).toHaveCount(0);
  });

  test('the wait stops spinning when motion is reduced', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const release = await holdMe(page);
    await page.goto('/settings');
    const spin = page.getByRole('status').filter({ hasText: 'Loading' }).locator('.k-spinner');
    await expect(page.locator('.s-auth-wait__in')).toHaveCSS('opacity', '1');
    expect(await spin.evaluate((el) => getComputedStyle(el).animationIterationCount)).toBe('1');
    release();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  });

  test('already signed in: Sign in goes to Home, or to the page it was asked to return to', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveURL('/');
    await page.goto(`/login?next=${encodeURIComponent('/settings')}`);
    await expect(page).toHaveURL('/settings');
  });

  test('signing out ends at Sign in, with no return address', async ({ page }) => {
    await authApi(page, (path) => (path === '/auth/logout' ? { status: 204 } : undefined));
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { name: 'Sign in to Studio' })).toBeVisible();
  });
});

test.describe('A session that ends in the middle of an action', () => {
  test.use({ signedIn: false });

  test('a session that ends in the middle of an action: Sign in with the page kept, and the numbers typed are still there after', async ({ page }) => {
    // signed in once, at the start (the fixture's seed would sign them in again on every page load, as a hard redirect makes one)
    await page.addInitScript((value) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('auth-storage', value);
    }, JSON.stringify({ state: { user: USER, isAuthenticated: true }, version: 0 }));
    let session = true;
    await authApi(page, (path) => {
      if (path === '/auth/login') { session = true; return SIGNED_IN; }
      if (path === '/auth/me') return session ? { status: 200, json: { user: USER } } : { status: 401, json: { message: 'Unauthorized' } };
      if (path === '/auth/refresh') return { status: 401, json: { message: 'Unauthorized' } };
    });
    await open(page);
    await lim(page, 'cost').fill('15');
    session = false;   // the session ends while the form is open
    await intercept(page, '/admin/settings', 'PATCH', refuse(401));
    await review(page).click();   // the next thing they do reaches a server that no longer knows them
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/settings')}`);
    await expect(page.getByLabel('Email')).toBeFocused();   // the page is alive (autofocus runs at hydration): a form filled before that is not one the page can send
    await expect(page.locator('.s-signin-mark .k-cinder svg')).toBeVisible();
    await page.unroute(`**${MOCK}/admin/settings`);
    await page.getByLabel('Email').fill('admin@studio.dev');
    await page.getByLabel('Password', { exact: true }).fill('admin123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/settings');
    await loaded(page);
    await expect(lim(page, 'cost')).toHaveValue('15');   // typed before the session ended, kept through signing in again
    await expect(save(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(review(page)).toHaveAttribute('aria-checked', 'false');
  });
});
