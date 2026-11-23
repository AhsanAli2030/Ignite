import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors, answered } from '../fixtures';

/**
 * The Build view (src/components/studio/views/build-view.tsx, thread/build.tsx, thread/build-run.ts) on the workspace page, as
 * building.html, first-build.html, needs-help.html and technical-build.html draw it: Studio builds on the plan's map, each page
 * node filling with the page in the app's own look, the steps tick in the conversation, and the first build ends with Open the
 * app. Each test puts Harbour in a status with `_scenario` first (`play`: the build starts now, `from` seconds into its run,
 * and runs to its end instead of holding at 40%). A page the build has not begun is as the plan it was made from left it: planned.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string, opts: { play?: boolean; from?: number; stop?: 'cost' | 'time' } = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, onePlan: true, ...opts } })).ok()).toBe(true);

const PAGES = ['today', 'my-day', 'appointments', 'patients', 'clinics', 'invoices', 'book', 'sign-in'];
const HARBOUR_CANVAS = 'rgb(246, 248, 247)';   // #F6F8F7: the plan's look, the app's own ground
const LATER = 'I’ll make that change once the build is done.';
/** The line a build opens with: the page it begins with, and why in the screens agent's words (building.html). */
const LEAD = 'I’m starting with Today, because the front desk opens it all day.';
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

/** Nothing on the page is still moving (a crossfade, a cooling edge, Cinder's hop): the moment a screenshot can be read. */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}
/** Cinder has landed on a page's node. */
const perched = (page: Page, id: string) => expect.poll(() => page.evaluate(() => {
  const s = window.Kiln.cinder.live().state();
  return s.mode === 'rest' ? (s.perch as HTMLElement | null)?.dataset.node ?? null : null;
}), { timeout: 15_000 }).toBe(id);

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
    await expect(thread(page)).toContainText(LEAD);
    for (const id of PAGES.slice(1)) await expect(node(page, id)).toHaveAttribute('data-state', 'planned');   // not begun: as the plan left it, never raw
    // Today is written part by part: its slot holds the page, the part being written has the ember edge
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'firing', { timeout: 10_000 });
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live');
    await expect(steps(page).nth(0).locator('.k-step__label')).toHaveText('Making the Today page');
    await expect(node(page, 'today').locator('.s-build-part[data-b="hot"]')).toHaveCount(1, { timeout: 10_000 });
    await expect(node(page, 'today').locator('.s-fm-node__slot')).toHaveCSS('background-color', HARBOUR_CANVAS);
    await expect(node(page, 'today').locator('.s-build-bar .s-build-brand')).toHaveText('Harbour Clinics');   // the app's own bar
    await expect(node(page, 'today').locator('.s-build-links > i[data-on]')).toHaveText('Today');
    await perched(page, 'today');   // Cinder works on the page being written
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
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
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
    // inside the page, the part it couldn't write: the danger edge and a warning by its name (needs-help.html's "All patients ⚠")
    const failed = node(page, 'patients').locator('.s-build-part[data-b="failed"]');
    await expect(failed).toHaveCount(1);
    await expect(failed.locator('.s-build-raw__x')).toBeVisible();
    await expect(node(page, 'patients').locator('.s-build-part[data-b="in"]')).toHaveCount(2);
    const err = thread(page).locator('.k-err');
    await expect(err.locator('.k-err__what')).toHaveText('I couldn’t finish the Patients page: appointments don’t keep a room yet.');   // the fixer's reason; the API's own words stay behind Show technical details
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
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

  test('words sent while the build needs help: it is fixed now, and the words wait to change the running app', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await scenario(request, 'FAILED');
    await open(page);
    let continued = false, change: string | null = null;
    page.on('request', (r) => {
      if (r.method() === 'POST' && /\/jobs\/[^/]+\/continue$/.test(r.url())) continued = true;
      if (r.method() === 'POST' && /\/projects\/harbour\/changes$/.test(r.url())) change = r.postDataJSON().prompt;
    });
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Show the next visit on each patient');
    await input.press('Enter');
    await expect.poll(() => continued).toBe(true);
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText('Show the next visit on each patient');
    await expect(thread(page).getByText(LATER)).toHaveCount(1);
    await expect.poll(() => change, { timeout: 60_000 }).toBe('Show the next visit on each patient');   // once the app runs
    await expect(thread(page).getByText(LATER)).toHaveCount(0);   // sent: the line that said it would wait goes
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText('Show the next visit on each patient');
    expect(errors).toEqual([]);
  });

  test('words waiting for a build that fails while you watch come back to the composer', async ({ page, request }) => {
    test.setTimeout(40_000);
    await scenario(request, 'FAILED', { play: true });   // still building; it fails a few seconds from now
    await open(page);
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Show the next visit on each patient');
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(thread(page).getByText(LATER)).toHaveCount(1);
    await expect(state(page)).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
    await expect(input).toHaveValue('Show the next visit on each patient');   // not left waiting on a build that won't run
    await expect(thread(page).getByText(LATER)).toHaveCount(0);
  });

  test('Try again builds again: a new run with its own steps, and the card goes with the old one', async ({ page, request }) => {
    await scenario(request, 'FAILED');
    await open(page);
    let retried = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/retry$/.test(r.url())) retried = true; });
    await thread(page).locator('.k-err').getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => retried).toBe(true);
    await expect(lists(page)).toHaveCount(2, { timeout: 10_000 });
    await expect(state(page)).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
    await expect(thread(page).locator('.k-err')).toHaveCount(0);
  });

  test('the lead is what the screens agent said, and it is written first: Today leads, and nothing before it fires', async ({ page, request }) => {
    test.setTimeout(60_000);
    const seen = await watchNodes(page, true);
    await scenario(request, 'BUILDING', { play: true });
    await open(page);
    await expect(thread(page).getByText(LEAD)).toHaveCount(1, { timeout: 15_000 });
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });
    expect((await seen()).order[0]).toBe('today');
  });

  test('a build that continues another does not open again: the turn keeps the line the first build said', async ({ page, request }) => {
    await scenario(request, 'FAILED');
    await open(page);
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
    await thread(page).locator('.k-err').getByRole('button', { name: 'Fix it for me' }).click();
    await expect(node(page, 'patients')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });
    await expect(lists(page)).toHaveCount(1);
    await expect(thread(page).getByText('I’m starting with')).toHaveCount(1);   // one turn, one opening line
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
  });

  for (const [kind, why] of [['cost', 'it reached its $12 limit'], ['time', 'it reached its 45-minute limit']] as const) {
    test(`a build a limit stopped says why, and does not blame a page: "The build stopped: ${why}."`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await scenario(request, 'FAILED', { stop: kind });
      await open(page);
      await expect(state(page)).toHaveAttribute('data-state', 'failed');
      const err = thread(page).locator('.k-err');
      await expect(err.locator('.k-err__what')).toHaveText(`The build stopped: ${why}.`);
      await expect(node(page, 'patients')).not.toHaveAttribute('data-state', 'failed');   // it was being written, not failed
      await expect(err.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
      await expect(err.locator('.k-err__work')).toHaveText('Writing the Patients page again');   // Continue cannot change the data model: that is all it does
      expect(errors).toEqual([]);
    });
  }

  test('a long reason wraps in the card and runs out of nothing', async ({ page, request }) => {
    await scenario(request, 'FAILED');
    const why = 'appointments don’t keep a room yet, nor which physio has it, nor when the room is free, nor who cleans it between visits';
    await page.route(/\/jobs\/[^/]+\/events/, async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace('appointments don’t keep a room yet', why);
      await route.fulfill({ response: res, body });
    });
    await open(page);
    const what = thread(page).locator('.k-err__what');
    await expect(what).toHaveText(`I couldn’t finish the Patients page: ${why}.`);
    expect(await what.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);   // it wraps: the paragraph is the card's width
    expect(await what.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(40);
  });

  test('(Review Focus 3) a build that continues another, reloaded mid-way: the pages it kept stay made though it doesn’t send them again', async ({ page, request }) => {
    await scenario(request, 'FAILED');
    await open(page);
    await thread(page).locator('.k-err').getByRole('button', { name: 'Fix it for me' }).click();
    let next = '';
    await expect.poll(async () => (next = (await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()).find((j: { ref?: string | null }) => j.ref)?.id ?? '')).not.toBe('');
    // the continuation's own events only: its pages planned and Patients written again, none of the kept pages sent again
    const at = new Date().toISOString();
    const ev = [
      { type: 'phase', phase: 'manifest', label: 'Designing the screens' },
      ...PAGES.map((id) => ({ type: 'build.page', op: 'put', id, state: 'planned' })),
      { type: 'build.page', op: 'put', id: 'patients', state: 'writing', by: 'writers' },
    ].map((e, i) => ({ ...e, seq: i + 1, at }));
    await page.route(new RegExp(`/jobs/${next}/events`), (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: ev.map((e) => `id: ${e.seq}\ndata: ${JSON.stringify(e)}\n\n`).join('') }));
    await page.reload();
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await expect(node(page, 'patients')).toHaveAttribute('data-state', 'firing');
    for (const id of PAGES.filter((x) => x !== 'patients')) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
    await expect(lists(page)).toHaveCount(1);
    await expect(steps(page).filter({ hasText: /^Made the / })).toHaveCount(7);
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
    // the project turns live under it (App opens up): the view stays Build
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'App' })).not.toHaveAttribute('aria-disabled', 'true', { timeout: 10_000 });
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Open the app' }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    expect(errors).toEqual([]);
  });

  test('a live project opened on Build shows the finished build, without the moment; the plan is its one line', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Planned · 8 pages');
    await expect(thread(page).locator('ol.k-steps')).toHaveCount(1);   // the plan's four steps fold into it (building.html)
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(page.getByRole('button', { name: 'Open the app' })).toBeVisible();
    for (const id of PAGES) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
    await expect(page.locator('.s-fm-node[data-state="firing"]')).toHaveCount(0);
    // a verb longer than its segment is hidden here too (plan and build alike), never drawn over the nodes
    expect(await page.locator('.s-fm-verb[data-cramped]').evaluateAll((vs) => vs.every((v) => getComputedStyle(v).visibility === 'hidden'))).toBe(true);
  });

  test('(Review Focus 2) a build with no page written yet: every node as its plan left it, no page of the build drawn, no error', async ({ page, request }) => {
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
    for (const id of PAGES) await expect(node(page, id)).toHaveAttribute('data-state', 'planned');
    await expect(page.locator('.s-build-part:not([data-b="raw"])')).toHaveCount(0);   // every page is its plan
    await expect(lists(page).locator('.k-step[data-s="done"], .k-step[data-s="live"]')).toHaveCount(0);   // the build's (its plan's first step, what the app keeps, the brief made)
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
    await expect(thread(page).getByText('I’m starting with')).toHaveCount(1);   // the replay brought the lead again: it is the one line
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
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
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText(LATER);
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

/**
 * What a real build showed and the mock did not (the real runs of Brief to Build): a turn is the plan and the build made from it (`ref`), and
 * an app is asleep once it has been unused a while.
 */
test.describe('the turn as a real build leaves it', () => {
  const finished = async (request: APIRequestContext) =>
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', oneRun: true, play: true, from: 900, onePlan: true } })).ok()).toBe(true);   // both runs over: the plan, and its build with `ref`
  const counts = (page: Page) => page.locator('.s-build-counts');
  const cut = (page: Page) => counts(page).evaluate((el) => el.scrollWidth > el.clientWidth + 1);

  test('Technical: the head’s cost is the turn’s, the build and the plan it was started from', async ({ page, request }) => {
    await finished(request);
    const jobs = (await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { kind: string; costUsd: number; ref: string | null }[];
    const build = jobs.find((j) => j.kind === 'BUILD')!, plan = jobs.find((j) => j.kind === 'SPEC')!;
    expect(build.ref).not.toBeNull();
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page, '/p/harbour?view=build');
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(counts(page)).toContainText(`$${(build.costUsd + plan.costUsd).toFixed(2)}`);
    await expect(counts(page)).not.toContainText(`$${build.costUsd.toFixed(2)}`);   // not the build alone
  });

  test('on a phone the head’s counts are read, not cut to a digit, in Simple and in Technical', async ({ page, request }) => {
    await finished(request);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/p/harbour?view=build');
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(counts(page)).toHaveText('8 pages', { useInnerText: true });   // what is shown: the rest of the counts is not drawn this narrow
    expect(await cut(page)).toBe(false);
    await expect(page.locator('.s-build-head .s-follow__label')).toBeHidden();   // the switch is named by its tooltip, as the App bar's is
    await expect(page.locator('.s-build-head').getByRole('switch', { name: 'Follow the work' })).toBeVisible();
    await page.getByRole('button', { name: 'Technical', exact: true }).click();
    await expect(counts(page)).toHaveText('8 routes', { useInnerText: true });
    expect(await cut(page)).toBe(false);
  });

  test('a sleeping app: the thread says it is built and asleep, not that it is running', async ({ page, request }) => {
    await scenario(request, 'STOPPED');
    await open(page, '/p/harbour?view=build');
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText('It’s built and asleep. Wake it to try it, then tell me what to change.');
    await scenario(request, 'LIVE');
    await page.reload();
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText('It’s running. Try it, then tell me what to change.');
  });
});

test.describe('screenshots', () => {
  /** Nothing in the panel runs past its edge: the counts and the steps hold. */
  const fits = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-build-head, .s-thread .k-step, .s-build-side')].every((el) => el.scrollWidth <= el.clientWidth + 1));

  test('building', async ({ page, request, artifact }) => {
    test.setTimeout(60_000);
    await scenario(request, 'BUILDING', { play: true, from: 50 });   // Clinics being written, as the artifact's ?at=70
    await open(page);
    await page.mouse.move(0, 0);
    await expect(node(page, 'clinics')).toHaveAttribute('data-state', 'firing', { timeout: 20_000 });
    await perched(page, 'clinics');
    await settled(page);
    await shot(page, 'building');
    await artifact('building', { query: 'at=70' });
    expect(await fits(page)).toBe(true);
  });

  test('first-build', async ({ page, request, artifact }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await settled(page);
    await shot(page, 'first-build');
    await artifact('first-build', { query: 'at=end' });
    expect(await fits(page)).toBe(true);
  });

  test('build-lead', async ({ page, request, artifact }) => {
    test.setTimeout(60_000);
    await scenario(request, 'BUILDING', { play: true, from: 50 });   // as the artifact's ?at=70: the line the build opens with, and the steps under it
    await open(page);
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
    await expect(node(page, 'clinics')).toHaveAttribute('data-state', 'firing', { timeout: 20_000 });
    await perched(page, 'clinics');
    await settled(page);
    await shot(page, 'build-lead-1440-dark');
    await artifact('building', { query: 'at=70', as: 'build-lead-1440-dark' });
  });

  test('needs-help', async ({ page, request, artifact }) => {
    await scenario(request, 'FAILED');
    await open(page);
    await expect(state(page)).toHaveAttribute('data-state', 'failed');   // the stream has been read: the card says why
    await expect(thread(page).locator('.k-err__what')).toContainText('appointments don’t keep a room yet');
    await settled(page);
    await shot(page, 'needs-help');
    await artifact('needs-help');
    expect(await fits(page)).toBe(true);
  });

  test('technical-build', async ({ page, request, artifact }) => {
    await scenario(request, 'BUILDING');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await settled(page);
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
      await settled(page);
      await shot(page, `building-${w}-${theme}`);
      await artifact('building', { theme, query: 'at=70', as: `building-${w}-${theme}` });
      expect(await fits(page)).toBe(true);
    });
    test(`technical-build-${w}-${theme}`, async ({ page, request }) => {
      await scenario(request, 'BUILDING');
      await page.setViewportSize({ width: w, height: h });
      await page.addInitScript((t) => { localStorage.setItem('studio.view', 'technical'); if (t === 'light') localStorage.setItem('theme', 'light'); }, theme);
      await open(page);
      await settled(page);
      await shot(page, `technical-build-${w}-${theme}`);
      expect(await fits(page)).toBe(true);
    });
  }
});
