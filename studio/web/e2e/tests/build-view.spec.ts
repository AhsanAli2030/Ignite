import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors, answered } from '../fixtures';

/**
 * The Build view (src/components/studio/views/build-view.tsx, build-canvas.tsx, thread/build.tsx, thread/build-run.ts) on the workspace page, as
 * building.html, first-build.html, needs-help.html and technical-build.html draw it: Studio builds on the canvas, each page a card that goes
 * writing, then ready, the steps of the build are the head's (build-header.tsx: Database, Schema, Demo data, Look, Site map, Pages, Launch, each with its count), the steps tick in the conversation, and the first build ends with Open the
 * app. Each test puts Harbour in a status with `_scenario` first (`play`: the build starts now, `from` seconds into its run, and runs to its end
 * instead of holding at 40%). A page the build has not begun is as the plan it was made from left it: planned.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string, opts: { play?: boolean; from?: number; at?: number; stop?: 'cost' | 'time'; oneRun?: boolean; finished?: boolean; look?: 'ready' } = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, onePlan: true, ...opts } })).ok()).toBe(true);

const PAGES = ['today', 'my-day', 'appointments', 'patients', 'clinics', 'invoices', 'book', 'sign-in'];
/** The head's steps (build-header.tsx): the director's scenes, the database's in two (Schema is its tables being drawn, worked out from the schedule). */
const SCENES = ['Database', 'Schema', 'Demo data', 'Look', 'Site map', 'Pages', 'Launch'];
/** A card at work: written, checked or fixed (the mock writes one page at a time). */
const BUSY = /^(writing|checking|fixing)$/;
/** What a piece arriving carries for a moment (nodes.tsx `phaseClass`): a pop, a fade, a stroke drawn on, a fill. */
const ENTERING = '.world-pop, .world-fade, .world-draw, .world-fill';
const LATER = 'I’ll make that change once the build is done.';
/** The line a build opens with: the page it begins with, and why in the screens agent's words (building.html). */
const LEAD = 'I’m starting with Today, because the front desk opens it all day.';
const thread = (page: Page) => page.locator('.s-thread');
/** The stage shown now: the canvas, or the Pages Studio once the site map takes the stage (pages-studio.tsx), never the one fading out. */
const STAGE = '.s-build-map .s-stage__layer:not([data-move="out"])';
const card = (page: Page, id: string) => page.locator(`${STAGE} [data-key="page:${id}"]`);
/** Every page card at work now. */
const busy = (page: Page) => page.locator(`${STAGE} [data-key^="page:"]:is([data-state="writing"], [data-state="checking"], [data-state="fixing"])`);
const rail = (page: Page) => page.locator('ol.s-build-rail');
/** A step of the head's rail by its label (its text is the label, then its count: "Pages2 of 8 pages"). */
const scene = (page: Page, label: string) => rail(page).locator('li').filter({ hasText: new RegExp(`^${label}`) });
const lists = (page: Page) => thread(page).locator('ol[aria-label="Build steps"]');
/** The build's steps after its pages: the checks, the start. */
const steps = (page: Page) => lists(page).last().locator('.k-step');
/** The build's pages as one step (page-count.tsx): its head, a mark per page, and the line per page it folds (there while folded, inert). */
const counter = (page: Page) => thread(page).locator('.s-pages').last();
const counterHead = (page: Page) => counter(page).locator('.s-pages__head');
const marks = (page: Page) => counter(page).locator('.s-pages__m');
const pageSteps = (page: Page) => counter(page).locator('ol[aria-label="Pages"] .k-step');
const state = (page: Page) => page.locator('.s-build-state');
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
/** Where the canvas's camera is now (the transform of React Flow's viewport). */
const camera = (page: Page) => page.locator('.s-bc .react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

type Seen = { most: number; order: string[]; back: string[] };
/**
 * Watches the page cards: the most writing at once, the order they first wrote in, any that went from ready back to anything else. From
 * now on, or (`early`) from the next page load, before anything is written.
 */
async function watchCards(page: Page, early = false) {
  const install = () => {
    const w = window as unknown as { __seen: Seen };
    w.__seen = { most: 0, order: [], back: [] };
    const last: Record<string, string | undefined> = {};
    const look = () => {
      let writing = 0;
      for (const el of document.querySelectorAll<HTMLElement>('.s-stage__layer:not([data-move="out"]) [data-key^="page:"]')) {
        const id = el.dataset.key!.slice(5), now = el.dataset.state;
        if (now === 'writing') { writing++; if (!w.__seen.order.includes(id)) w.__seen.order.push(id); }
        if (last[id] === 'ready' && now !== 'ready') w.__seen.back.push(id);
        last[id] = now;
      }
      w.__seen.most = Math.max(w.__seen.most, writing);
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
    look();
  };
  if (early) await page.addInitScript(install);
  else await page.evaluate(install);
  return () => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
}

/** Nothing on the page is still moving (a crossfade, a camera flight, Cinder's hop): the moment a screenshot can be read. */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}
/** The camera has stopped (its first fit, a layout again, a flight: all over), and where it stays. */
async function cameraStill(page: Page) {
  let last = '', since = Date.now();
  await expect.poll(async () => {
    const now = await camera(page);
    if (now !== last) { last = now; since = Date.now(); }
    return Date.now() - since;
  }, { timeout: 15_000, intervals: [150] }).toBeGreaterThanOrEqual(600);
  return last;
}
/** Cinder has landed on a piece of the canvas (`page:today`). */
const perched = (page: Page, key: string) => expect.poll(() => page.evaluate(() => {
  const s = window.Kiln.cinder.live().state();
  return s.mode === 'rest' ? (s.perch as HTMLElement | null)?.dataset.key ?? null : null;
}), { timeout: 15_000 }).toBe(key);

async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(page.locator('.s-build-map :is(.s-bc__canvas .theater, .s-ps)').first()).toBeVisible();
  await expect(page.getByText('Laying out the canvas')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a stream still open goes now, not into the next test's store
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the Build view', () => {
  test('a build writes the pages in order, one writing at a time: each page card goes writing, then ready', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    const seen = await watchCards(page, true);
    await scenario(request, 'BUILDING', { play: true });
    await open(page);
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    await expect(scene(page, 'Pages')).toContainText('of 8 pages');
    await expect(marks(page)).toHaveCount(8);   // the pages are one step, a mark each
    await expect(steps(page)).toHaveCount(2);   // the checks, the start
    await expect(thread(page)).toContainText(LEAD);
    for (const id of PAGES.slice(1)) await expect(card(page, id)).toHaveAttribute('data-state', 'planned');   // not begun: as the plan left it
    // Today is written first: its card says so, and the close-up shows the page being written
    await expect(card(page, 'today')).toHaveAttribute('data-state', 'writing', { timeout: 10_000 });
    await expect(counterHead(page)).toHaveAttribute('data-s', 'live');
    await expect(counterHead(page).locator('.s-pages__label')).toHaveText('Making the Today page');
    await expect(marks(page).nth(0)).toHaveAttribute('data-s', 'live');
    await expect(card(page, 'today')).toHaveAttribute('aria-label', /^Today, Writing/);
    // the pages are made in the Pages Studio: Today's writer stands on its tile, and Cinder watches from the live window
    await expect(page.locator('.s-ps')).toBeVisible();
    await expect(page.locator('.s-crew__tag').filter({ hasText: 'Writing Today' })).toHaveCount(1);
    await perched(page, 'live-window');
    await expect(card(page, 'today')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
    await expect(marks(page).nth(0)).toHaveAttribute('data-s', 'done');
    await expect(pageSteps(page).nth(0).locator('.k-step__label')).toHaveText('Made the Today page');
    await expect(card(page, 'my-day')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
    await expect(card(page, 'appointments')).toHaveAttribute('data-state', 'writing', { timeout: 10_000 });
    await expect(scene(page, 'Pages')).toContainText('2 of 8 pages');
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
    await expect(busy(page)).toHaveCount(1);
    const making = await busy(page).getAttribute('data-key');
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    await expect.poll(() => cancelled).toBe(true);
    await expect(state(page)).toHaveAttribute('data-state', 'stopped');
    await expect(page.locator(`${STAGE} [data-key="${making}"]`)).toHaveAttribute('data-state', 'stopped');
    await expect(card(page, 'today')).toHaveAttribute('data-state', 'ready');
    await expect(busy(page)).toHaveCount(0);
    const notice = thread(page).locator('.k-notice');
    await expect(notice).toContainText(/^(Note: )?Stopped\. \S.* (isn’t|aren’t) made yet\. Nothing is lost\./);
    await expect(counterHead(page)).toHaveAttribute('data-s', 'stopped');
    await expect(counter(page).locator('.s-pages__m[data-s="stopped"]')).toHaveCount(1);
    await notice.getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => continued).toBe(true);
    await expect(lists(page)).toHaveCount(1);   // it goes on in the same turn, on the same steps
    await expect(state(page)).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
    await expect(card(page, 'today')).toHaveAttribute('data-state', 'ready');
    expect(errors).toEqual([]);
  });

  test('a build that needs help: the page it couldn’t finish says Needs work in the danger colour, Fix it for me carries on to the end', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await scenario(request, 'FAILED');
    await open(page);
    await expect(state(page)).toHaveAttribute('data-state', 'failed');
    await expect(card(page, 'patients')).toHaveAttribute('data-state', 'failed');
    await expect(card(page, 'patients')).toHaveAttribute('aria-label', 'Patients, Needs work');
    await expect(card(page, 'patients').getByText('Needs work', { exact: true })).toHaveCSS('color', await page.evaluate(() => {
      const probe = document.createElement('i'); probe.style.color = 'var(--danger)'; document.body.append(probe);
      const c = getComputedStyle(probe).color; probe.remove(); return c;
    }));
    for (const id of PAGES.filter((x) => x !== 'patients')) await expect(card(page, id)).toHaveAttribute('data-state', 'ready');
    await expect(scene(page, 'Pages')).toContainText('7 of 8 pages');
    // removed: the part of the page it couldn't write (the danger edge and a warning by its name) and the two parts made (the canvas has no page slot drawn in parts)
    const err = thread(page).locator('.k-err');
    await expect(err.locator('.k-err__what')).toHaveText('I couldn’t finish the Patients page: appointments don’t keep a room yet.');   // the fixer's reason; the API's own words stay behind Show technical details
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
    await expect(err.locator('.k-err__safe')).toHaveAttribute('data-tip', 'Every page made so far is kept');
    await expect(err.getByRole('button', { name: 'Try again' })).toHaveAttribute('data-tip', '2 tries left');
    await expect(counterHead(page)).toHaveAttribute('data-s', 'failed');
    await expect(counterHead(page)).toContainText('Make the Patients page');
    await expect(counter(page).locator('.s-pages__m[data-s="failed"]')).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveAttribute('placeholder', 'Tell me what to change');
    let continued = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/continue$/.test(r.url())) continued = true; });
    await err.getByRole('button', { name: 'Fix it for me' }).click();
    await expect.poll(() => continued).toBe(true);
    await expect(err).toHaveAttribute('data-state', 'fixing');
    await expect(card(page, 'patients')).toHaveAttribute('data-state', BUSY, { timeout: 15_000 });
    await expect(card(page, 'today')).toHaveAttribute('data-state', 'ready');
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

  test('the lead is what the screens agent said, and it is written first: Today leads, and nothing before it is written', async ({ page, request }) => {
    test.setTimeout(60_000);
    const seen = await watchCards(page, true);
    await scenario(request, 'BUILDING', { play: true });
    await open(page);
    await expect(thread(page).getByText(LEAD)).toHaveCount(1, { timeout: 15_000 });
    await expect(card(page, 'today')).toHaveAttribute('data-state', 'writing', { timeout: 15_000 });
    expect((await seen()).order[0]).toBe('today');
  });

  test('a build that continues another does not open again: the turn keeps the line the first build said', async ({ page, request }) => {
    await scenario(request, 'FAILED');
    await open(page);
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
    await thread(page).locator('.k-err').getByRole('button', { name: 'Fix it for me' }).click();
    await expect(card(page, 'patients')).toHaveAttribute('data-state', BUSY, { timeout: 15_000 });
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
      await expect(card(page, 'patients')).toHaveAttribute('data-state', 'stopped');   // it was being written, not failed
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
    await expect(page.locator('.s-build-map :is(.s-bc__canvas .theater, .s-ps)').first()).toBeVisible();
    await expect(card(page, 'patients')).toHaveAttribute('data-state', BUSY);
    for (const id of PAGES.filter((x) => x !== 'patients')) await expect(card(page, id)).toHaveAttribute('data-state', 'ready');
    await expect(lists(page)).toHaveCount(1);
    await expect(pageSteps(page).filter({ hasText: /^Made the / })).toHaveCount(7);
    await expect(counterHead(page).locator('.s-pages__n')).toHaveText('7 of 8');
  });

  test('the first build ends on Build: the launch steps show, the app goes live on the canvas, Cinder flares, Open the app opens it', async ({ page, request }) => {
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
    await expect(page.locator('.s-ps__launch')).toBeVisible({ timeout: 10_000 });   // the end of the build, step by step (in the Pages Studio)
    await expect(state(page)).toHaveAttribute('data-state', 'done', { timeout: 50_000 });   // (the end card once the film has shown every page ready)
    await expect(scene(page, 'Launch')).toContainText('Live', { timeout: 10_000 });
    await expect(scene(page, 'Pages')).toContainText('8 of 8 pages');
    await expect(page.locator('.s-ps__launch')).toHaveCount(0);
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText('It’s running. Try it, then tell me what to change.', { timeout: 5000 });
    await expect(steps(page).locator('.k-step__label').last()).toHaveText('Started Harbour Clinics');
    expect(await page.evaluate(() => (window as unknown as { __react: string[] }).__react)).toContain('done');
    // removed: the pages lighting several at once along the journey, the one time the map did (the canvas has no light wave at the end)
    for (const id of PAGES) await expect(card(page, id)).toHaveAttribute('data-state', 'ready');
    await expect.poll(async () => (await page.request.get(`${MOCK}/projects/harbour`).then((r) => r.json())).status).toBe('LIVE');
    // the project turns live under it (App opens up): the view stays Build
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'App' })).not.toHaveAttribute('aria-disabled', 'true', { timeout: 10_000 });
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' })).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.s-build-head').getByRole('button', { name: 'Open the app', exact: true }).click();   // the head's (the Ready card has one too, and one per demo person)
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    expect(errors).toEqual([]);
  });

  test('a live project opened on Build shows the finished build, without the moment; the plan is its one line', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Planned · 8 pages');
    await expect(thread(page).locator('ol.k-steps:not([aria-label="Pages"])')).toHaveCount(1);   // the plan's four steps fold into it (building.html); the pages' own list is folded in the build's
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(page.locator('.s-build-head').getByRole('button', { name: 'Open the app', exact: true })).toBeVisible();
    for (const id of PAGES) await expect(card(page, id)).toHaveAttribute('data-state', 'ready');
    await expect(busy(page)).toHaveCount(0);
    await expect(scene(page, 'Launch')).toContainText('Live');
    await expect(rail(page).locator('[aria-current="step"]')).toHaveCount(0);   // every scene is done: none is playing
    // removed: a verb longer than its segment hidden, never drawn over the nodes (the canvas has no verbs between its pages)
  });

  test('the pages are one step in the thread: its count and its marks follow the build, a made page wears its role’s colour, and a press opens the line per page', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'BUILDING', { play: true });
    await open(page);
    const n = counterHead(page).locator('.s-pages__n');
    await expect(n).toHaveText('0 of 8');
    await expect(n).toHaveText('1 of 8', { timeout: 20_000 });
    await expect(marks(page).nth(0)).toHaveAttribute('data-s', 'done');
    await expect(marks(page).nth(1)).toHaveAttribute('data-s', 'live', { timeout: 10_000 });
    await expect(counterHead(page).locator('.s-pages__label')).toHaveText('Making the My day page');
    // Today is the front desk's page (the Brief's second role): its mark is the front desk's colour, as its card is on the canvas
    const roleTwo = await page.evaluate(() => { const i = document.createElement('i'); i.style.color = 'var(--role-2)'; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
    await expect(marks(page).nth(0)).toHaveCSS('background-color', roleTwo);
    await expect(n).toHaveText('2 of 8', { timeout: 20_000 });
    // folded, the line per page is out of reach; a press opens it as it was, with the link that shows a page, and a press folds it again
    const more = counter(page).locator('.s-pages__more');
    await expect(more).toHaveAttribute('inert', '');
    await counterHead(page).click();
    await expect(counterHead(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(more).not.toHaveAttribute('inert', '');
    await expect(pageSteps(page)).toHaveCount(8);
    await expect(pageSteps(page).nth(0).locator('a.k-step__link')).toHaveAttribute('href', '#today');
    await expect(pageSteps(page).nth(0)).toBeVisible();
    await counterHead(page).click();
    await expect(more).toHaveAttribute('inert', '');
  });

  test('the head’s steps are ticked once done (a tick drawn in, never an icon), the thread’s steps carry Kiln’s marks, a dot once done, and the app that runs is a light', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await expect(rail(page).locator('li[data-s="done"]')).toHaveCount(SCENES.length);
    await expect(rail(page).locator('li[data-s="done"] .s-bh__tick')).toHaveCount(SCENES.length);
    await expect(lists(page).last().locator('.k-step[data-s="done"]')).toHaveCount(2);
    await expect(counterHead(page)).toHaveAttribute('data-s', 'done');
    await expect(page.locator('.s-build-state__done .k-mark')).toBeVisible();
    await expect(page.locator('.s-build-head, .s-thread').locator('use[href^="#ph-check"]:visible')).toHaveCount(0);   // the thread's done is a mark, the head's a tick it draws, never the check icon (an approval card's folded button keeps its "Approved" check, out of sight)
  });

  test('(Review Focus 2) a build with no page written yet: every page card as its plan left it, no page of the build drawn, no error', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'BUILDING');
    const build = ((await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { id: string; kind: string }[]).find((j) => j.kind === 'BUILD')!;
    const at = new Date().toISOString();
    const ev = [
      { type: 'phase', phase: 'manifest', label: 'Designing the screens' },
      { type: 'build.plan', tables: 4, workflows: 1, people: 6, screens: [] },
      ...PAGES.map((id) => ({ type: 'build.page', op: 'put', id, title: id, state: 'planned' })),
    ].map((e, i) => ({ ...e, seq: i + 1, at }));
    await page.route(new RegExp(`/jobs/${build.id}/events`), (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: ev.map((e) => `id: ${e.seq}\ndata: ${JSON.stringify(e)}\n\n`).join('') }));   // the build's only: the plan keeps its own
    await open(page);
    await expect(scene(page, 'Pages')).toContainText('0 of 8 pages');
    for (const id of PAGES) await expect(card(page, id)).toHaveAttribute('data-state', 'planned');
    await expect(busy(page)).toHaveCount(0);
    await expect(page.locator(`${STAGE} [data-key^="page:"][data-state="ready"]`)).toHaveCount(0);   // every page is its plan
    // removed: every part of a page as its plan left it, raw (the canvas has no page slot drawn in parts)
    await expect(thread(page).locator('.s-build-steps').locator('.k-step[data-s="done"], .k-step[data-s="live"]')).toHaveCount(0);   // the build's (its plan's first step, what the app keeps, the brief made)
    expect(errors).toEqual([]);
  });

  test('(Review Focus 3) the stream drops mid-build and comes back with everything again: no step twice, no page back from ready', async ({ page, request }) => {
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
    await expect(card(page, 'today')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
    const seen = await watchCards(page);
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect.poll(() => replays, { timeout: 5000 }).toBe(1);
    await expect(card(page, 'my-day')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
    await expect(lists(page)).toHaveCount(1);
    await expect(marks(page)).toHaveCount(8);
    await expect(pageSteps(page)).toHaveCount(8);
    await expect(steps(page)).toHaveCount(2);
    await expect(thread(page).getByText('I’m starting with')).toHaveCount(1);   // the replay brought the lead again: it is the one line
    await expect(thread(page).getByText(LEAD)).toHaveCount(1);
    const { back, most } = await seen();
    expect(back).toEqual([]);
    expect(most).toBeLessThanOrEqual(1);
  });

  test('Technical: the checks and the log beside the canvas', async ({ page, request }) => {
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
    await expect(scene(page, 'Database')).toContainText('4 tables');
    await expect(scene(page, 'Pages')).toContainText('8 of 8 pages');
    await expect(page.locator('.s-build-cost')).toHaveText(/^\$\d+\.\d\d$/);   // the turn's cost: Technical's
    await expect(counterHead(page).locator('.k-step__detail')).toHaveText('put_page ×8');
    await counterHead(page).click();   // the line per page, each with its tool and its time
    await expect(pageSteps(page).nth(0).locator('.k-step__detail')).toBeVisible();
    await expect(pageSteps(page).nth(0).locator('.k-step__detail')).toHaveText(/^put_page today · \d+\.\ds$/);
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

  test('on a phone the panel is the canvas, and nothing is wider than the screen', async ({ page, request }) => {
    await scenario(request, 'BUILDING');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await expect(card(page, 'today')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

/**
 * The canvas an app's build is performed on (build-canvas.tsx): what Approve starts from, the order the scenes play in, the site map and the
 * pages filling, the camera the person can take and give back, the replay, a reload in the middle, reduced motion and a phone. The mock's one
 * run (`oneRun`) lands its site map at about 16 s and writes its first page at about 19 s.
 */
test.describe('the canvas', () => {
  test('Approve’s first frame is the interview’s film: the app, its parts, its people and its workflows are there at once, none entering, and none leaves; the database’s tables then draw in, each once', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'DRAFTING', { finished: true, look: 'ready' });
    // from the page's load: the first moment the Build canvas has a workflow, the keys it holds then and any that is entering; then every key of the film that
    // leaves, and how many times each table is drawn in
    await page.addInitScript((entering) => {
      type First = { at: number; keys: string[]; entering: string[] };
      const w = window as unknown as { __first: First | null; __lost: string[]; __watch: string[]; __tables: Record<string, number>; __was: WeakSet<Element> };
      w.__first = null; w.__lost = []; w.__watch = []; w.__tables = {}; w.__was = new WeakSet();
      new MutationObserver(() => {
        if (!w.__first && !document.querySelector('.s-bc [data-key^="flow:"]')) return;
        const els = [...document.querySelectorAll<HTMLElement>('.s-bc [data-key]')], keys = els.map((e) => e.dataset.key!);
        if (!w.__first) {
          w.__first = { at: performance.now(), keys, entering: els.filter((e) => e.matches(entering) || !!e.querySelector('.world-draw')).map((e) => e.dataset.key!) };
          w.__watch = keys.filter((k) => /^(flow:|module:|role:|lane:)|^intro$/.test(k));
        }
        const now = new Set(keys);
        for (const k of w.__watch) if (!now.has(k) && !w.__lost.includes(k)) w.__lost.push(k);
        for (const e of els) if (e.dataset.key!.startsWith('table:') && e.matches(entering) && !w.__was.has(e)) { w.__was.add(e); w.__tables[e.dataset.key!] = (w.__tables[e.dataset.key!] ?? 0) + 1; } else if (!e.matches(entering)) w.__was.delete(e);
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    }, ENTERING);
    await page.goto('/p/harbour?view=brief');
    const approval = page.locator('.s-brief-approve');   // the canvas head's Approve and build
    await expect(approval).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await approval.click();
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    type Frame = { at: number; keys: string[]; entering: string[] } | null;
    await expect.poll(() => page.evaluate(() => (window as unknown as { __first: Frame }).__first)).not.toBeNull();
    // the next 5 s: it is the interview's film, so nothing of it is drawn again, and nothing of it goes
    await expect.poll(() => page.evaluate(() => performance.now() - (window as unknown as { __first: NonNullable<Frame> }).__first!.at), { timeout: 15_000 }).toBeGreaterThanOrEqual(5000);
    const { first, lost } = await page.evaluate(() => ({ first: (window as unknown as { __first: Frame }).__first!, lost: (window as unknown as { __lost: string[] }).__lost }));
    expect(first.keys.filter((k) => k.startsWith('flow:')).length, 'the workflow').toBeGreaterThan(0);
    for (const k of ['intro', 'module:bookings', 'role:frontDesk']) expect(first.keys).toContain(k);
    expect(first.entering.filter((k) => /^(flow:|module:|role:|lane:)|^intro$/.test(k)), 'none of the film is entering').toEqual([]);
    expect(lost, 'none of it left').toEqual([]);
    // the database scene: every table drawn in after Approve, once
    for (const model of ['Patient', 'Appointment', 'Clinic', 'Invoice']) await expect(page.locator(`.s-bc [data-key="table:${model}"]`).first()).toBeAttached({ timeout: 20_000 });
    const tables = await page.evaluate(() => (window as unknown as { __tables: Record<string, number> }).__tables);
    expect(Object.entries(tables).filter(([, n]) => n > 1), 'no table drawn in twice').toEqual([]);
  });

  test('the head’s steps go in order, the database first: they are named, and the one at work moves forward only, the site map and then the pages', async ({ page, request }) => {
    test.setTimeout(180_000);
    await scenario(request, 'BUILDING', { oneRun: true, play: true, from: 0 });
    await open(page);
    expect(await rail(page).locator('li').evaluateAll((lis) => lis.map((li) => (li as HTMLElement).innerText.split('\n')[0].trim()))).toEqual(SCENES);
    await page.evaluate(() => {
      const w = window as unknown as { __now: number[] };
      w.__now = [];
      const look = () => {
        const i = [...document.querySelectorAll('ol.s-build-rail > li')].findIndex((li) => li.querySelector('[aria-current="step"]'));
        if (i >= 0 && w.__now.at(-1) !== i) w.__now.push(i);
      };
      new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current'] });
      look();
    });
    await expect(scene(page, 'Pages').getByRole('button')).toHaveAttribute('aria-current', 'step', { timeout: 110_000 });   // (the film never rushes: it may lag the build)
    const order = await page.evaluate(() => (window as unknown as { __now: number[] }).__now);
    expect(order, 'forward only').toEqual([...order].sort((a, b) => a - b));
    expect(order).toContain(SCENES.indexOf('Site map'));
    expect(order.indexOf(SCENES.indexOf('Site map'))).toBeLessThan(order.indexOf(SCENES.indexOf('Pages')));
  });

  test('the site map lands and the pages fill: an area appears, then a page card goes writing and ready, one at a time', async ({ page, request }) => {
    test.setTimeout(180_000);
    await scenario(request, 'BUILDING', { oneRun: true, play: true, from: 0 });
    const seen = await watchCards(page, true);
    await open(page);
    await expect(page.locator(`${STAGE} [data-key="area:staff"]`)).toBeVisible({ timeout: 80_000 });   // (once the film has played the database, the demo data and the look, and revealed the board)
    const writing = page.locator(`${STAGE} [data-key^="page:"][data-state="writing"]`);
    await expect(writing).toHaveCount(1, { timeout: 30_000 });
    const key = (await writing.getAttribute('data-key'))!;
    await expect(page.locator(`${STAGE} [data-key="${key}"]`)).toHaveAttribute('data-state', 'ready', { timeout: 40_000 });
    await expect(scene(page, 'Pages')).toContainText('1 of 8 pages');
    const { most, back } = await seen();
    expect(most).toBe(1);   // the mock writes one page at a time
    expect(back).toEqual([]);
  });

  test('Follow: a finished build is in the Pages Studio; a step of the canvas opens it there, a drag takes its camera, Follow goes back to the build', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await expect(page.locator('.s-ps')).toBeVisible();   // the build's place at its end: the Pages Studio
    await scene(page, 'Database').getByRole('button').click();
    await expect(page.locator('.s-bc__canvas .theater')).toBeVisible();
    const follow = page.locator('.s-bc__foot').getByRole('button', { name: 'Follow', exact: true });
    await expect(follow).toBeVisible();   // the step picked is the person's: Follow gives the stage back to the build
    const before = await cameraStill(page);
    const box = (await page.locator('.s-bc__canvas').boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + 10);   // the corner is inside the canvas's insets: no piece is there
    await page.mouse.down();
    await page.mouse.move(box.x + 90, box.y + 70, { steps: 8 });
    await page.mouse.move(box.x + 170, box.y + 130, { steps: 8 });
    await page.mouse.up();
    expect(await camera(page)).not.toBe(before);
    await follow.click();
    await expect(page.locator('.s-ps')).toBeVisible();
    await expect(page.locator('.s-bc__canvas')).toHaveCount(0, { timeout: 5000 });
    await scene(page, 'Pages').getByRole('button').click();   // a step of the studio, while there: it stays
    await expect(page.locator('.s-ps')).toBeVisible();
  });

  test('Watch the build replays the run from its database, into the Pages Studio, and Done watching goes back', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page, '/p/harbour?view=build');
    await page.getByRole('button', { name: 'Watch the build' }).first().click();   // in the head, once live
    await expect.poll(() => params(page).watch ?? '').toMatch(/\S/);
    await expect(scene(page, 'Database').getByRole('button')).toHaveAttribute('aria-current', 'step', { timeout: 10_000 });   // the first scene of the replay, on the canvas
    await expect(rail(page).locator('[aria-current="step"]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Done watching' }).click();
    await expect.poll(() => params(page).watch).toBeUndefined();
  });

  test('a reload in the middle of a run: one clock, not from 0, and the pages that were ready are still ready', async ({ page, request }) => {
    test.setTimeout(90_000);
    await scenario(request, 'BUILDING', { oneRun: true, at: 45 });
    await open(page);
    const clock = async () => {
      const [, m, s] = /^(?:(\d+)m )?(\d+)s$/.exec(((await page.locator('.s-build-clock').textContent()) ?? '').trim()) ?? [];
      return Number(m ?? 0) * 60 + Number(s ?? Number.NaN);
    };
    const made = page.locator(`${STAGE} [data-key^="page:"][data-state="ready"]`);
    await expect(made.first()).toBeVisible({ timeout: 15_000 });
    const was = await made.evaluateAll((cs) => cs.map((c) => (c as HTMLElement).dataset.key!));
    const before = await clock();
    await page.reload();
    await expect(page.locator('.s-build-map :is(.s-bc__canvas .theater, .s-ps)').first()).toBeVisible();
    await expect.poll(clock).toBeGreaterThanOrEqual(before);
    for (const key of was) await expect(page.locator(`${STAGE} [data-key="${key}"]`)).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
  });

  test('with reduced motion the Pages Studio holds still: it says so, its page tiles are there, and none is left moving', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await scenario(request, 'BUILDING', { oneRun: true, play: true, from: 30 });
    await open(page);
    await expect(page.locator('.s-ps')).toHaveAttribute('data-motion', 'reduce');
    await expect(page.locator(`${STAGE} [data-key^="page:"]`)).toHaveCount(PAGES.length);
    await expect(card(page, 'today')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.querySelector('.s-ps__board')!.getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5000 }).toBe(0);
  });

  test('on a phone a run is in the Pages Studio: nothing is wider than the screen, and the live window folds away and back', async ({ page, request }) => {
    test.setTimeout(90_000);
    await scenario(request, 'BUILDING', { oneRun: true, play: true, from: 30 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await expect(page.locator('.s-ps')).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const fold = page.locator('.s-ps__fold');
    await fold.click();
    await expect(page.locator('.s-ps__window')).toBeHidden();
    await fold.click();
    await expect(page.locator('.s-ps__window')).toBeVisible();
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
  const cost = (page: Page) => page.locator('.s-build-cost');
  /** The head holds on the screen: nothing in it runs past its edge, and it is no wider than the window (its scenes scroll in their own strip). */
  const uncut = (page: Page) => page.evaluate(() => {
    const head = document.querySelector<HTMLElement>('.s-build-head')!;
    return head.scrollWidth <= head.clientWidth + 1 && head.getBoundingClientRect().right <= window.innerWidth + 1;
  });

  test('Technical: the head’s cost is the turn’s, the build and the plan it was started from', async ({ page, request }) => {
    await finished(request);
    const jobs = (await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { kind: string; costUsd: number; ref: string | null }[];
    const build = jobs.find((j) => j.kind === 'BUILD')!, plan = jobs.find((j) => j.kind === 'SPEC')!;
    expect(build.ref).not.toBeNull();
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page, '/p/harbour?view=build');
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(cost(page)).toContainText(`$${(build.costUsd + plan.costUsd).toFixed(2)}`);
    await expect(cost(page)).not.toContainText(`$${build.costUsd.toFixed(2)}`);   // not the build alone
  });

  test('on a phone the head is read, not cut off: its scenes scroll in their own strip, in Simple and in Technical', async ({ page, request }) => {
    await finished(request);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/p/harbour?view=build');
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(rail(page).locator('li')).toHaveCount(SCENES.length);
    expect(await uncut(page)).toBe(true);
    // removed: the counts read in full and the Follow switch named by its tooltip (an app's head has no counts and no Follow switch: its scenes are the rail, and Follow is on the canvas)
    await page.getByRole('button', { name: 'Technical', exact: true }).click();
    await expect(rail(page).locator('li')).toHaveCount(SCENES.length);
    expect(await uncut(page)).toBe(true);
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
  /** Nothing in the panel runs past its edge: the head and the steps hold. */
  const fits = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-build-head, .s-thread .k-step, .s-build-side')].every((el) => el.scrollWidth <= el.clientWidth + 1));

  test('building', async ({ page, request, artifact }) => {
    test.setTimeout(60_000);
    await scenario(request, 'BUILDING', { play: true, from: 50 });   // Clinics being written, as the artifact's ?at=70
    await open(page);
    await page.mouse.move(0, 0);
    await expect(card(page, 'clinics')).toHaveAttribute('data-state', BUSY, { timeout: 20_000 });
    await perched(page, 'live-window');   // the pages are the Pages Studio's: Cinder watches from the live window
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
    await expect(card(page, 'clinics')).toHaveAttribute('data-state', BUSY, { timeout: 20_000 });
    await perched(page, 'live-window');   // the pages are the Pages Studio's: Cinder watches from the live window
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
