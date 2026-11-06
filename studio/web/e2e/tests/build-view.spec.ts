import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * The Build view (src/components/studio/views/build-view.tsx, thread/build.tsx, thread/build-run.ts) on the workspace page, as
 * building.html, first-build.html, needs-help.html and technical-build.html draw it: Studio builds on the plan's map, each page
 * node filling with the page in the app's own look, the steps tick in the conversation, and the first build ends with Open the
 * app. Each test puts Harbour in a status with `_scenario` first (`play`: the build starts now, `from` seconds into its run,
 * and runs to its end instead of holding at 40%).
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string, opts: { play?: boolean; from?: number } = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, ...opts } })).ok()).toBe(true);

const PAGES = ['today', 'my-day', 'appointments', 'patients', 'clinics', 'invoices', 'book', 'sign-in'];
const HARBOUR_CANVAS = 'rgb(246, 248, 247)';   // #F6F8F7: the plan's look, the app's own ground
const thread = (page: Page) => page.locator('.s-thread');
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
const lists = (page: Page) => thread(page).locator('ol[aria-label="Build steps"]');
const steps = (page: Page) => lists(page).last().locator('.k-step');
const state = (page: Page) => page.locator('.s-build-state');
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

type Seen = { most: number; order: string[]; back: string[] };
/**
 * Watches the page nodes: the most firing at once, the order they first fired in, any that went from made back to raw. From
 * now on, or (`early`) from the next page load, before anything fires.
 */
async function watchNodes(page: Page, early = false) {
  const install = () => {
    const w = window as unknown as { __seen: Seen };
    w.__seen = { most: 0, order: [], back: [] };
    new MutationObserver((ms) => {
      for (const m of ms) {
        const el = m.target as HTMLElement, id = el.dataset.node;
        if (!id || m.oldValue === el.dataset.state) continue;
        if (el.dataset.state === 'firing' && !w.__seen.order.includes(id)) w.__seen.order.push(id);
        if ((m.oldValue === 'built' || m.oldValue === 'planned') && el.dataset.state === 'raw') w.__seen.back.push(id);
      }
      w.__seen.most = Math.max(w.__seen.most, document.querySelectorAll('.s-fm-node[data-state="firing"]').length);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'], attributeOldValue: true });
  };
  if (early) await page.addInitScript(install);
  else await page.evaluate(install);
  return () => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
}

async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a stream still open goes now, not into the next test's store
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the Build view', () => {
  test('a build writes the pages in order, one firing at a time, each drawn in the app’s own look, then cools', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    const seen = await watchNodes(page, true);
    await scenario(request, 'BUILDING', { play: true });
    await open(page);
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    await expect(page.locator('.s-build-counts')).toContainText('of 8 pages');
    await expect(steps(page)).toHaveCount(10);
    await expect(thread(page)).toContainText('I’m starting with Today.');
    for (const id of PAGES.slice(1)) await expect(node(page, id)).toHaveAttribute('data-state', 'raw');
    // Today is written part by part: its slot holds the page, the part being written has the ember edge
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'firing', { timeout: 10_000 });
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live');
    await expect(steps(page).nth(0).locator('.k-step__label')).toHaveText('Making the Today page');
    await expect(node(page, 'today').locator('.s-build-part[data-b="hot"]')).toHaveCount(1, { timeout: 10_000 });
    await expect(node(page, 'today').locator('.s-build-page')).toHaveCSS('background-color', HARBOUR_CANVAS);
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'built', { timeout: 20_000 });
    await expect(node(page, 'today').locator('.s-build-part[data-b="hot"]')).toHaveCount(0);
    await expect(steps(page).nth(0).locator('.k-step__label')).toHaveText('Made the Today page');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'built', { timeout: 20_000 });
    await expect(node(page, 'appointments')).toHaveAttribute('data-state', 'firing', { timeout: 10_000 });
    await expect(page.locator('.s-build-counts')).toContainText('2 of 8 pages');
    const { most, order, back } = await seen();
    expect(most).toBe(1);
    expect(order).toEqual(PAGES.slice(0, 3));   // Today, My day, Appointments: in the plan's order
    expect(back).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Stop cancels the build: the page being written stops, the thread says what isn’t made, Carry on goes on', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'BUILDING');
    await open(page);
    let cancelled = false, continued = false;
    page.on('request', (r) => {
      if (r.method() === 'POST' && /\/jobs\/[^/]+\/cancel$/.test(r.url())) cancelled = true;
      if (r.method() === 'POST' && /\/jobs\/[^/]+\/continue$/.test(r.url())) continued = true;
    });
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(input).toHaveAttribute('placeholder', 'Tell me what to change while I work');
    await expect(page.locator('.s-fm-node[data-state="firing"]')).toHaveCount(1);
    const making = await page.locator('.s-fm-node[data-state="firing"]').getAttribute('data-node');
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => cancelled).toBe(true);
    await expect(state(page)).toHaveAttribute('data-state', 'stopped');
    await expect(node(page, making!)).toHaveAttribute('data-state', 'stopped');
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'built');
    await expect(page.locator('.s-fm-node[data-state="firing"]')).toHaveCount(0);
    const notice = thread(page).locator('.k-notice');
    await expect(notice).toContainText(/^(Note: )?Stopped\. \S.* (isn’t|aren’t) made yet\. Nothing is lost\./);
    await expect(thread(page).locator('.k-step[data-s="stopped"]')).toHaveCount(1);
    await notice.getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => continued).toBe(true);
    await expect(lists(page)).toHaveCount(1);   // it goes on in the same turn, on the same steps
    await expect(state(page)).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'built');
    expect(errors).toEqual([]);
  });

  test('a build that needs help: the page it couldn’t finish has the danger edge, Fix it for me carries on to the end', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await scenario(request, 'FAILED');
    await open(page);
    await expect(state(page)).toHaveAttribute('data-state', 'failed');
    await expect(node(page, 'patients')).toHaveAttribute('data-state', 'failed');
    await expect(node(page, 'patients')).toHaveCSS('border-top-color', await page.evaluate(() => {
      const probe = document.createElement('i'); probe.style.color = 'var(--danger)'; document.body.append(probe);
      const c = getComputedStyle(probe).color; probe.remove(); return c;
    }));
    for (const id of PAGES.filter((x) => x !== 'patients')) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
    await expect(page.locator('.s-build-counts')).toContainText('7 of 8 pages');
    const err = thread(page).locator('.k-err');
    await expect(err.locator('.k-err__what')).toHaveText('I couldn’t finish the Patients page.');   // the API's own words stay behind Show technical details
    await expect(err.locator('.k-err__safe')).toHaveAttribute('data-tip', 'Every page made so far is kept');
    await expect(err.getByRole('button', { name: 'Try again' })).toHaveAttribute('data-tip', '2 tries left');
    await expect(thread(page).locator('.k-step[data-s="failed"]')).toContainText('Make the Patients page');
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveAttribute('placeholder', 'Tell me what to change');
    let continued = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/continue$/.test(r.url())) continued = true; });
    await err.getByRole('button', { name: 'Fix it for me' }).click();
    await expect.poll(() => continued).toBe(true);
    await expect(err).toHaveAttribute('data-state', 'fixing');
    await expect(node(page, 'patients')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'built');
    await expect(lists(page)).toHaveCount(1);
    // the same turn goes on to the end: the card folds to one line, the steps all done, the app runs
    await expect(err).toHaveAttribute('data-state', 'fixed', { timeout: 60_000 });
    await expect(err.locator('.k-err__line')).toHaveText('Fixed · made the Patients page');
    await expect(lists(page)).toHaveCount(1);
    await expect(steps(page).locator('.k-step__label').last()).toHaveText('Started Harbour Clinics');
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText('It’s running. Try it, then tell me what to change.');
    expect(errors).toEqual([]);
  });

  test('the first build ends on Build: the pages light along the journey, Cinder flares, Open the app opens it', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, 'BUILDING', { play: true, from: 92 });   // the checks and the start are left
    await open(page);
    await page.evaluate(() => {
      const w = window as unknown as { __react: string[] };
      w.__react = [];
      const c = window.Kiln.cinder.live(), react = c.react.bind(c);
      c.react = (kind) => { w.__react.push(kind); return react(kind); };
    });
    const seen = await watchNodes(page);
    await expect(state(page)).toHaveAttribute('data-state', 'done', { timeout: 40_000 });
    await expect(page.locator('.s-build-counts')).toContainText('8 pages · 4 kinds of things · built in');
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText('It’s running. Try it, then tell me what to change.', { timeout: 5000 });
    await expect(steps(page).locator('.k-step__label').last()).toHaveText('Started Harbour Clinics');
    expect(await page.evaluate(() => (window as unknown as { __react: string[] }).__react)).toContain('done');
    expect((await seen()).most).toBeGreaterThan(1);   // the journey lights several at once, the one time the map does
    for (const id of PAGES) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
    await expect.poll(async () => (await page.request.get(`${MOCK}/projects/harbour`).then((r) => r.json())).status).toBe('LIVE');
    await page.waitForTimeout(2500);   // the project turns live under it: the view stays Build
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Open the app' }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    expect(errors).toEqual([]);
  });

  test('a live project opened on Build shows the finished build, without the moment', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(page.getByRole('button', { name: 'Open the app' })).toBeVisible();
    for (const id of PAGES) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
    await expect(page.locator('.s-fm-node[data-state="firing"]')).toHaveCount(0);
    // a verb longer than its segment is hidden here too (plan and build alike), never drawn over the nodes
    expect(await page.locator('.s-fm-verb[data-cramped]').evaluateAll((vs) => vs.every((v) => getComputedStyle(v).visibility === 'hidden'))).toBe(true);
  });

  test('(Review Focus 2) a build with no page written yet: every node raw, no error', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'BUILDING');
    const at = new Date().toISOString();
    const ev = [
      { type: 'phase', phase: 'manifest', label: 'Designing the screens' },
      { type: 'build.plan', tables: 4, workflows: 1, people: 6, screens: [] },
      ...PAGES.map((id) => ({ type: 'build.page', op: 'put', id, title: id, state: 'planned' })),
    ].map((e, i) => ({ ...e, seq: i + 1, at }));
    await page.route(/\/jobs\/[^/]+\/events/, (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: ev.map((e) => `id: ${e.seq}\ndata: ${JSON.stringify(e)}\n\n`).join('') }));
    await open(page);
    await expect(page.locator('.s-build-counts')).toContainText('0 of 8 pages');
    for (const id of PAGES) await expect(node(page, id)).toHaveAttribute('data-state', 'raw');
    await expect(page.locator('.s-build-page')).toHaveCount(0);
    await expect(thread(page).locator('.k-step[data-s="done"], .k-step[data-s="live"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('(Review Focus 3) the stream drops mid-build and comes back with everything again: no step twice, no page back to raw', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    let replays = 0;
    await page.route(/\/jobs\/[^/]+\/events\?after=\d+$/, (route) => { replays++; return route.continue({ url: route.request().url().replace(/\?after=\d+$/, '') }); });
    await scenario(request, 'BUILDING', { play: true });
    await open(page);
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'built', { timeout: 20_000 });
    const seen = await watchNodes(page);
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect.poll(() => replays, { timeout: 5000 }).toBe(1);
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'built', { timeout: 20_000 });
    await expect(lists(page)).toHaveCount(1);
    await expect(steps(page)).toHaveCount(10);
    const { back, most } = await seen();
    expect(back).toEqual([]);
    expect(most).toBeLessThanOrEqual(1);
  });

  test('Technical: the checks and the log beside the map', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page, '/p/harbour?view=build');
    const side = page.locator('.s-build-side');
    await expect(side.locator('.k-checklist__item')).toHaveCount(3);
    await expect(side.locator('.k-checklist__item[data-state="passed"]')).toHaveCount(3);
    await expect(side.locator('.k-checklist__count')).toContainText('3 of 3 passed');
    await expect(side.locator('.k-log__line').first()).toBeVisible();
    await expect(side.locator('.k-log__phase').first()).toHaveText(/Designing the screens/);
    await side.getByRole('button', { name: 'Warnings' }).click();
    await expect(side.locator('.k-log')).toHaveAttribute('data-filter', 'warn');
    await expect(page.locator('.s-build-counts')).toContainText('8 routes · 4 tables');
    await expect(steps(page).nth(0).locator('.k-step__detail')).toHaveText(/^put_page today · \d+\.\ds$/);
  });

  test('(Review Focus 5) typing in the composer moves nothing; words wait for the build; Esc there stops it and gives them back', async ({ page, request }) => {
    await scenario(request, 'BUILDING');
    await open(page);
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.click();
    await input.pressSequentially('1[]');
    await expect(input).toHaveValue('1[]');
    await expect.poll(() => params(page)).toEqual({});
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText('1[]');
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText('I’ll make that change once the build is done.');
    let cancelled = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/cancel$/.test(r.url())) cancelled = true; });
    await input.press('Escape');
    await expect.poll(() => cancelled).toBe(true);
    await expect(input).toHaveValue('1[]');   // the build stopped: the words come back to be sent again
  });

  test('on a phone the panel is the map, and nothing is wider than the screen', async ({ page, request }) => {
    await scenario(request, 'BUILDING');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await expect(node(page, 'today')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test.describe('screenshots', () => {
  const settle = async (page: Page) => { await page.mouse.move(0, 0); await page.waitForTimeout(1400); };
  /** Nothing in the panel runs past its edge: the counts and the steps hold. */
  const fits = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-build-head, .s-thread .k-step, .s-build-side')].every((el) => el.scrollWidth <= el.clientWidth + 1));

  test('building', async ({ page, request, artifact }) => {
    test.setTimeout(60_000);
    await scenario(request, 'BUILDING', { play: true, from: 50 });   // Clinics being written, as the artifact's ?at=70
    await open(page);
    await page.mouse.move(0, 0);
    await expect(node(page, 'clinics')).toHaveAttribute('data-state', 'firing', { timeout: 20_000 });
    await page.waitForTimeout(2500);
    await shot(page, 'building');
    await artifact('building', { query: 'at=70' });
    expect(await fits(page)).toBe(true);
  });

  test('first-build', async ({ page, request, artifact }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await settle(page);
    await shot(page, 'first-build');
    await artifact('first-build', { query: 'at=end' });
    expect(await fits(page)).toBe(true);
  });

  test('needs-help', async ({ page, request, artifact }) => {
    await scenario(request, 'FAILED');
    await open(page);
    await settle(page);
    await shot(page, 'needs-help');
    await artifact('needs-help');
    expect(await fits(page)).toBe(true);
  });

  test('technical-build', async ({ page, request, artifact }) => {
    await scenario(request, 'BUILDING');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await settle(page);
    await shot(page, 'technical-build');
    await artifact('technical-build', { view: 'technical', query: 'at=70' });
    expect(await fits(page)).toBe(true);
  });

  for (const [w, h, theme] of [[1280, 800, 'light'], [1100, 760, 'dark']] as const) {
    test(`building-${w}-${theme}`, async ({ page, request, artifact }) => {
      await scenario(request, 'BUILDING');
      await page.setViewportSize({ width: w, height: h });
      if (theme === 'light') await page.addInitScript(() => localStorage.setItem('theme', 'light'));
      await open(page);
      await settle(page);
      await shot(page, `building-${w}-${theme}`);
      await artifact('building', { theme, query: 'at=70', as: `building-${w}-${theme}` });
      expect(await fits(page)).toBe(true);
    });
    test(`technical-build-${w}-${theme}`, async ({ page, request }) => {
      await scenario(request, 'BUILDING');
      await page.setViewportSize({ width: w, height: h });
      await page.addInitScript((t) => { localStorage.setItem('studio.view', 'technical'); if (t === 'light') localStorage.setItem('theme', 'light'); }, theme);
      await open(page);
      await settle(page);
      await shot(page, `technical-build-${w}-${theme}`);
      expect(await fits(page)).toBe(true);
    });
  }
});
