import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors, answered } from '../fixtures';

/**
 * The Plan view (src/components/studio/views/plan-view.tsx, thread/plan.tsx, thread/plan-run.ts) on the workspace page, as
 * planning.html, plan-ready.html and technical-plan.html draw it: Studio plans on the map from the interview, the steps tick in
 * the conversation, and "Approve the plan and build" waits there. Each test puts Harbour in a status with `_scenario` first
 * (`play`: the Plan job starts now and runs to its end, about 25 seconds, instead of holding half way).
 */
const MOCK = '/api/mock/studio';
const BRIEF = /\/api\/mock\/studio\/projects\/harbour\/brief$/;
const scenario = async (request: APIRequestContext, status: string, play = false) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, play } })).ok()).toBe(true);

const thread = (page: Page) => page.locator('.s-thread');
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
const rec = (page: Page, id: string) => page.locator(`.s-fm [data-rec="${id}"]`);
const steps = (page: Page) => thread(page).locator('.k-steps').last().locator('.k-step');
const card = (page: Page) => page.getByRole('group', { name: 'The plan is ready' });
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const DONE = ['Set up what the app keeps', 'Planned the eight pages', 'Chose a look', 'Checked that it all fits together'];

type Seen = { most: number; back: string[]; fired: Record<string, number> };
/** Watches every piece of the map from now on: the most firing at once, any piece that went from made back to raw, how often each fired. */
async function watchPieces(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __seen: Seen };
    w.__seen = { most: 0, back: [], fired: {} };
    new MutationObserver((ms) => {
      for (const m of ms) {
        const el = m.target as HTMLElement, key = el.dataset.key ?? '';
        if (!el.classList.contains('s-fm-piece') || m.oldValue === el.dataset.state) continue;
        if (m.oldValue === 'planned' && el.dataset.state === 'raw') w.__seen.back.push(key);
        if (el.dataset.state === 'firing') w.__seen.fired[key] = (w.__seen.fired[key] ?? 0) + 1;
      }
      w.__seen.most = Math.max(w.__seen.most, document.querySelectorAll('.s-fm-piece[data-state="firing"]').length);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-state'], attributeOldValue: true });
  });
  return () => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
}

async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(page.locator('.s-plan-map .s-fm-board')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a sentence still being saved goes now, to the stubs, not to the one mock store after them
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the Plan view', () => {
  test('a run plays to the plan: the steps tick in order, one piece fires at a time, then the approval waits', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await scenario(request, 'SPECCING', true);
    await open(page);
    const seen = await watchPieces(page);
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'running');
    await expect(steps(page)).toHaveCount(4);
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live', { timeout: 10_000 });
    await expect(steps(page).nth(0).locator('.k-step__label')).toHaveText('Setting up what the app keeps');
    await expect(rec(page, 'patient')).toHaveAttribute('data-state', 'firing', { timeout: 10_000 });
    await expect(steps(page).nth(1)).toHaveAttribute('data-s', 'live', { timeout: 20_000 });
    await expect(steps(page).nth(1).locator('.k-step__label')).toHaveText('Planning the eight pages');
    await expect(steps(page).nth(1).locator('.k-step__sub')).toContainText('of 8', { timeout: 15_000 });
    await expect(steps(page).locator('.k-step__label')).toHaveText(DONE, { timeout: 30_000 });
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText('8 pages · 4 kinds of things');
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'ready');
    for (const id of ['today', 'my-day', 'appointments', 'patients', 'clinics', 'invoices', 'book', 'sign-in']) await expect(node(page, id)).toHaveAttribute('data-state', 'planned');
    await expect(node(page, 'today')).toHaveAttribute('data-look', '');
    const { most, back } = await seen();
    expect(most).toBe(1);
    expect(back).toEqual([]);
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveAttribute('placeholder', 'Ask for a change to the plan');
    expect(errors).toEqual([]);
  });

  test('(Review Focus 3) the stream drops mid-run and comes back with everything again: no step twice, no piece back to raw', async ({ page, request }) => {
    test.setTimeout(90_000);
    // every stream is kept, and a reconnect is made to replay from the start (as a first connection does): the run must drop what it has had
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    let replays = 0;
    await page.route(/\/jobs\/[^/]+\/events\?after=\d+$/, (route) => { replays++; return route.continue({ url: route.request().url().replace(/\?after=\d+$/, '') }); });
    await scenario(request, 'SPECCING', true);
    await open(page);
    const seen = await watchPieces(page);
    await expect(rec(page, 'clinic')).toHaveAttribute('data-state', 'planned', { timeout: 15_000 });
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect.poll(() => replays, { timeout: 5000 }).toBe(1);
    await expect(steps(page).locator('.k-step__label')).toHaveText(DONE, { timeout: 40_000 });
    await expect(thread(page).locator('.k-steps')).toHaveCount(1);
    await expect(card(page)).toHaveCount(1);
    const { most, back, fired } = await seen();
    expect(back).toEqual([]);
    expect(most).toBe(1);
    // a record is made once, a page twice (planned, then dressed in the look): a replayed event would make them again
    for (const [key, n] of Object.entries(fired)) expect([key, n]).toEqual([key, key.startsWith('rec:') ? 1 : 2]);
  });

  test('a record lights the pages that show it and dims the rest', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await open(page);
    await rec(page, 'patient').hover();
    await expect(page.locator('.s-fm-board')).toHaveAttribute('data-lit', '');
    await expect(node(page, 'patients')).toHaveClass(/is-lit/);
    await expect(node(page, 'today')).toHaveClass(/is-lit/);
    await expect(node(page, 'invoices')).not.toHaveClass(/is-lit/);
    await expect(node(page, 'invoices')).toHaveCSS('opacity', '0.4');
    await page.mouse.move(0, 0);
    await expect(page.locator('.s-fm-board')).not.toHaveAttribute('data-lit', '');
  });

  test('?ask= brings its sentence to the composer', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await open(page, '/p/harbour?view=plan&ask=emergency%20contact');
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('emergency contact');
  });

  test('approving the plan opens the build', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await open(page);
    await expect(card(page)).toContainText('8 pages · 4 kinds of things');
    await expect(page.locator('.k-composer__hint')).toContainText('to approve');
    await card(page).getByRole('button', { name: /Approve the plan and build/ }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await page.goto('/p/harbour?view=plan');
    await expect(thread(page).locator('.k-approval').last()).toHaveAttribute('data-state', 'done');
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Plan approved · 8 pages');
  });

  test('a change in words re-plans what it touches: the record and its page fire, then version 2 waits for approval', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, 'SPEC_READY');
    await open(page);
    const seen = await watchPieces(page);
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Add an emergency contact for each patient');
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText('Add an emergency contact for each patient');
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Asked for a change · version 1', { timeout: 10_000 });
    await expect(steps(page).locator('.k-step__label')).toHaveText(['Added an emergency contact to patients', 'Checked that it all fits together'], { timeout: 30_000 });
    await expect(thread(page).locator('.k-msg:not(.k-msg--you) .k-msg__text').last()).toContainText('That’s version 2.');
    await expect(card(page)).toHaveCount(2);
    await expect(card(page).last()).toHaveAttribute('data-state', 'waiting');
    await expect(card(page).last()).toContainText('spec v2');
    const { fired, back } = await seen();
    expect(fired).toEqual({ 'rec:patient': 1, 'node:patients': 1 });
    expect(back).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a run that ends without finishing, with no check that failed, stops where it was and says so', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'SPECCING');
    const at = new Date().toISOString();
    const ev = [
      { type: 'phase', phase: 'plan', label: 'Reading the brief' },
      { type: 'lane', lane: 'schema', state: 'working', text: 'Writing the tables' },
      { type: 'spec.entity', op: 'put', model: 'Patient', entity: { model: 'Patient', label: ['name'], fields: { name: 'string' } }, by: 'schema' },
      { type: 'error', message: 'The schema agent stopped answering', phase: 'design' },
      { type: 'done', ok: false, summary: 'Stopped: the schema agent stopped answering.', gaps: [] },
    ].map((e, i) => ({ ...e, seq: i + 1, at }));
    await page.route(/\/jobs\/[^/]+\/events/, (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: ev.map((e) => `id: ${e.seq}\ndata: ${JSON.stringify(e)}\n\n`).join('') }));
    await open(page);
    await expect(thread(page).locator('.k-err')).toContainText('Studio couldn’t finish the plan, so it can’t be built yet.');
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'failed');
    await expect(thread(page).locator('.k-step[data-s="live"]')).toHaveCount(0);
    await expect(page.locator('.s-fm-piece[data-state="firing"]')).toHaveCount(0);
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'failed');
    expect(errors).toEqual([]);
  });

  test('Carry on runs the plan again from where the map was: nothing goes back to raw', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'SPECCING');
    await open(page);
    let retried = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/retry$/.test(r.url())) retried = true; });
    await expect(rec(page, 'patient')).toHaveAttribute('data-state', 'planned');
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    const seen = await watchPieces(page);
    await thread(page).locator('.k-notice').getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => retried).toBe(true);
    await expect(thread(page).locator('.k-steps')).toHaveCount(2, { timeout: 10_000 });   // the new run's steps, after the stopped one's
    await expect(thread(page).locator('.k-notice')).toHaveCount(0);
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', /live|done/, { timeout: 10_000 });
    await expect(rec(page, 'patient')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });   // made again, from where it was
    await expect(rec(page, 'patient')).toHaveAttribute('data-state', 'planned');
    const { back } = await seen();
    expect(back).toEqual([]);
  });

  test('switching views mid-run, Plan to Brief to Plan, keeps one run in the thread: no step and no card twice', async ({ page, request }) => {
    test.setTimeout(90_000);
    await scenario(request, 'SPECCING', true);
    await open(page);
    const views = page.getByRole('group', { name: 'View' });
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live', { timeout: 10_000 });
    await views.getByRole('button', { name: 'Brief' }).click();
    await expect(page.locator('.s-brief-doc')).toBeVisible();
    await page.waitForTimeout(3000);
    await views.getByRole('button', { name: 'Plan' }).click();
    await expect(page.locator('.s-plan-map .s-fm-board')).toBeVisible();
    const seen = await watchPieces(page);
    await expect(steps(page).locator('.k-step__label')).toHaveText(DONE, { timeout: 40_000 });
    await expect(thread(page).locator('.k-steps')).toHaveCount(1);
    await expect(card(page)).toHaveCount(1);
    for (const id of ['today', 'patients', 'sign-in']) await expect(node(page, id)).toHaveAttribute('data-state', 'planned');
    const { back, most } = await seen();
    expect(back).toEqual([]);
    expect(most).toBeLessThanOrEqual(1);
  });

  test('Stop keeps what is made and offers to carry on', async ({ page, request }) => {
    await scenario(request, 'SPECCING');
    await open(page);
    let cancelled = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/cancel$/.test(r.url())) cancelled = true; });
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(input).toHaveAttribute('placeholder', 'Tell me what to change while I work');
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'done');
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    await expect.poll(() => cancelled).toBe(true);
    await expect(thread(page).locator('.k-notice')).toContainText('Stopped. Everything made so far is kept.');
    await expect(thread(page).locator('.k-notice').getByRole('button', { name: 'Carry on' })).toBeVisible();
    await expect(thread(page).locator('.k-step[data-s="stopped"]')).toHaveCount(1);
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'stopped');
    await expect(rec(page, 'patient')).toHaveAttribute('data-state', 'planned');
  });

  test('a plan that failed keeps the last plan on the map and says so in the thread', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'SPEC_FAILED');
    await open(page);
    const err = thread(page).locator('.k-err');
    await expect(err).toContainText('The plan didn’t pass its checks, so it can’t be built yet.');
    await expect(err.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'planned');
    await expect(thread(page).locator('.k-step[data-s="failed"]')).toHaveCount(1);
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'failed');
    expect(errors).toEqual([]);
  });

  test('(Review Focus 2) a plan with no records draws the map without the records lane, and no error', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'SPEC_READY');
    await page.route(BRIEF, async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      await route.fulfill({ response: res, json: { ...body, data: { ...body.data, records: [], lifecycles: [] } } });
    });
    await open(page);
    await expect(node(page, 'today')).toBeVisible();
    await expect(page.locator('.s-fm-lane--keeps')).toHaveCount(0);
    await expect(page.locator('.s-fm-rec')).toHaveCount(0);
    await expect(card(page)).toContainText('0 kinds of things');
    expect(errors).toEqual([]);
  });

  test('Technical: the spec beside the map opens on the first page’s module; a page opens its module, a record the data model, the list any file', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    const spec = page.locator('.s-plan-spec');
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/modules/01-today.md');   // plan-spec.js: modules/01-today.md
    await expect(spec.locator('.k-specdoc__h1')).toHaveText('Today');
    await expect(page.locator('.s-plan-counts')).toContainText('routes');
    await node(page, 'patients').click();
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', /modules\/\d+-patients\.md$/);
    await node(page, 'sign-in').click();
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/access.md');
    // nothing runs past the panel's edge: a table wraps its cells to fit (one too wide even so scrolls in its own frame)
    const fits = () => spec.locator('.k-specdoc__body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(await fits()).toBe(true);
    await spec.getByRole('button', { name: 'All files' }).click();
    await spec.getByRole('option', { name: /README\.md/ }).click();
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/README.md');
    expect(await spec.locator('.k-specdoc__tablewrap').first().evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await fits()).toBe(true);
    await rec(page, 'patient').click();
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/data-model.md');
    await spec.getByRole('button', { name: 'All files' }).click();
    await spec.getByRole('option', { name: /harbour\.manifest\.json/ }).click();
    await expect(spec.locator('.k-code__path')).toHaveAttribute('data-full', 'specs/harbour/harbour.manifest.json');
    await expect(spec.locator('.k-code__line').first()).toBeVisible();
  });

  test('on a phone the panel is the map, and nothing is wider than the screen', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await page.locator('.s-tabs').getByRole('button', { name: 'Plan' }).click();
    await expect(node(page, 'today')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.locator('.s-tabs').getByRole('button', { name: 'Conversation' }).click();
    await expect(card(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test('a narrow window opens Technical with the spec folded beside the conversation', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(page.locator('.s-convo')).toBeVisible();
    await expect(page.locator('.s-plan-spec')).toBeHidden();
    const rail = page.locator('.s-plan-body > .k-rail[aria-label="Spec"]');
    await expect(rail).toBeVisible();
    await rail.click();   // no room for both: the map folds as the spec opens
    await expect(page.locator('.s-plan-spec')).toBeVisible();
    await expect(page.locator('.s-plan-body > .k-rail[aria-label="Map"]')).toBeVisible();
  });
});

test.describe('screenshots', () => {
  const settle = async (page: Page) => { await page.mouse.move(0, 0); await page.waitForTimeout(1400); };

  test('plan-planning', async ({ page, request, artifact }) => {
    test.setTimeout(60_000);
    await scenario(request, 'SPECCING', true);
    await open(page);
    await page.mouse.move(0, 0);
    await expect(steps(page).nth(1).locator('.k-step__sub')).toContainText('3 of 8', { timeout: 40_000 });   // the artifact's moment: a page being planned
    await shot(page, 'plan-planning');
    await artifact('planning', { as: 'plan-planning' });
  });

  test('plan-ready', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await open(page);
    await settle(page);
    await shot(page, 'plan-ready');
    await artifact('plan-ready');
  });

  test('plan-ready-1280-light', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await settle(page);
    await shot(page, 'plan-ready-1280-light');
    await artifact('plan-ready', { theme: 'light', as: 'plan-ready-1280-light' });
  });

  test('plan-ready-1100', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await settle(page);
    await shot(page, 'plan-ready-1100');
    await artifact('plan-ready', { as: 'plan-ready-1100' });
  });

  test('technical-plan', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(page.locator('.s-plan-spec .k-specdoc__h1')).toBeVisible();
    await settle(page);
    await shot(page, 'technical-plan');
    await artifact('technical-plan', { view: 'technical' });
  });

  test('technical-plan-1100', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await settle(page);
    await shot(page, 'technical-plan-1100');
    await artifact('technical-plan', { view: 'technical', as: 'technical-plan-1100' });
  });
});
