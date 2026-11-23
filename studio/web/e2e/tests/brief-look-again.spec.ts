import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';
import { MOCK, scenario } from '../brief-view-kit';

/**
 * "Try another look" on the brief's card, before Approve (thread/interview.tsx `LookRow`, lib/studio/use-look-again.ts; the API's `POST :slug/brief/look` for an app): offered beside the
 * look's swatches once the look is made for the brief as it is; pressed, the swatches' place says another look is being made (the old colours are not the new look's), the action
 * and Approve wait, and when the new look lands the swatches change and the canvas plays it (the camera on the look, its colours dropping in). A refusal or a failure is said in a toast and the card is as it was.
 * The mock's other look takes about eight seconds (store.ts `anotherLook`); `look: 'again'` is one held under way and `look: 'fails'` one that comes to nothing.
 */
const card = (page: Page) => page.getByRole('group', { name: 'The brief is ready to build' });
const chips = (page: Page) => card(page).locator('.k-briefsection__chip');
const again = (page: Page) => card(page).getByRole('button', { name: 'Try another look' });
const approve = (page: Page) => card(page).getByRole('button', { name: /Approve and build/ });
const making = (page: Page) => card(page).locator('.k-approval__making');
/** The look's colours on the canvas, as their values read (`Not yet` while this Brief has none). */
const worn = (page: Page) => page.locator('.s-brief-canvas [data-key="look"] .grid-cols-3 .font-mono');
/** The accent of every swatch chip of the card, as drawn now. */
const colours = (page: Page) => chips(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue('--k-swatch')));
const look = async (request: APIRequestContext, which?: 'ready' | 'stale' | 'preparing' | 'again' | 'fails') => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, look: which } })).ok()).toBe(true);

async function open(page: Page) {
  await page.goto('/p/harbour');
  await expect(card(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const pane = page.locator('.s-brief-canvas');   // in view (not on a phone's Brief tab): laid out once the page has read what it draws
  if (await pane.count() && await pane.isVisible()) await expect(pane.locator('.theater[data-fitted]')).toBeVisible();
}
/** The card, once it shows the look's swatches. */
const swatched = (page: Page) => expect(chips(page)).toHaveCount(3);

/** What a thing on the page was at, each time it changed from now on: the card's swatches (their colours joined), the canvas's look (its colours, '' for none) and where its camera was. */
const trace = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __was: { chips: string[]; map: string[]; aims: string[] } };
  w.__was = { chips: [], map: [], aims: [] };
  const read = () => {
    const c = [...document.querySelectorAll<HTMLElement>('.k-approval__look .k-briefsection__chip')].map((e) => e.style.getPropertyValue('--k-swatch')).join(',');
    const m = [...document.querySelectorAll('.s-brief-canvas [data-key="look"] .grid-cols-3 .font-mono')].map((e) => e.textContent).filter((t) => t !== 'Not yet').join(',');
    const a = document.querySelector('.s-brief-canvas')?.getAttribute('data-aim') ?? '';
    if (w.__was.chips.at(-1) !== c) w.__was.chips.push(c);
    if (w.__was.map.at(-1) !== m) w.__was.map.push(m);
    if (w.__was.aims.at(-1) !== a) w.__was.aims.push(a);
  };
  read();
  setInterval(read, 40);
});
const traced = (page: Page) => page.evaluate(() => (window as unknown as { __was: { chips: string[]; map: string[]; aims: string[] } }).__was);
const requestsTo = (page: Page, url: RegExp, method = 'POST') => { const seen: string[] = []; page.on('request', (r) => { if (r.method() === method && url.test(r.url())) seen.push(r.url()); }); return seen; };
const LOOK = /\/projects\/harbour\/brief\/look$/, APPROVE = /\/projects\/harbour\/brief\/approve$/;

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });

test.describe('Try another look, before Approve', () => {
  test('it is offered beside the swatches of a look made for the brief as it is, and in no other state of the look', async ({ page, request }) => {
    await look(request, 'ready');
    await open(page);
    await expect(chips(page)).toHaveCount(3);
    await expect(again(page)).toBeVisible();
    await expect(again(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(again(page)).toHaveClass(/k-btn--ghost/);   // Kiln's own quiet button
    for (const which of ['stale', 'preparing', undefined] as const) {
      await look(request, which);
      await open(page);
      await expect(approve(page)).toBeVisible();
      await expect(again(page), String(which)).toHaveCount(0);
      await expect(chips(page)).toHaveCount(0);
    }
  });

  test('a website’s card does not offer it (its design is not an app’s look)', async ({ page, request }) => {
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'marrowgrain', status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    await page.goto('/p/marrowgrain');
    await expect(page.getByRole('group', { name: 'The brief is ready to build' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try another look' })).toHaveCount(0);
  });

  test('pressed with the keyboard: one request, the row says another look is being made, the old colours go, the action and Approve wait; when it lands the swatches change and the canvas plays it', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await look(request, 'ready');
    await open(page);
    await expect(worn(page).first()).toHaveText(/^#/);
    const old = await colours(page);
    expect(old).toHaveLength(3);
    const asked = requestsTo(page, LOOK), approved = requestsTo(page, APPROVE);
    await trace(page);

    await again(page).focus();
    await page.keyboard.press('Enter');
    await expect(making(page)).toHaveText('Choosing another look');
    await expect(chips(page)).toHaveCount(0);   // the old colours are not shown as the new look's
    await expect(again(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(again(page)).toBeFocused();   // the keyboard stays where it was
    await expect(approve(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(approve(page)).toHaveAttribute('data-tip', 'Approve when the new look is ready');
    await expect(worn(page).first()).toHaveText('Not yet');   // the canvas does not wear the look being replaced

    // pressed again, and Approve pressed (with the chord too): nothing is sent, nothing is lost silently (the card says why)
    await again(page).click({ force: true });   // (playwright waits for an aria-disabled button to be enabled unless it is forced)
    await approve(page).click({ force: true });
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForTimeout(300);
    expect(asked).toHaveLength(1);
    expect(approved).toEqual([]);
    await expect(card(page)).toHaveAttribute('data-state', 'waiting');

    // it lands: other colours (all three), Approve and the action are back, the canvas plays the look (the camera on it, its colours dropping in)
    await expect.poll(() => chips(page).count(), { timeout: 25_000 }).toBe(3);
    const now = await colours(page);
    for (const [i, c] of now.entries()) expect(c, `swatch ${i}`).not.toBe(old[i]);
    await expect(making(page)).toHaveCount(0);
    await expect(again(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(approve(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(worn(page).first()).toHaveText(/^#/, { timeout: 10_000 });
    await expect(page.locator('.s-brief-canvas')).toHaveAttribute('data-aim', 'fit', { timeout: 10_000 });
    // the old look never comes back between the two: the swatches and the canvas go old, none, new (one colour at a time as they drop in)
    const was = await traced(page);
    expect(was.chips).toEqual([old.join(','), '', now.join(',')]);
    expect(was.map[0]).not.toBe('');
    expect(was.map).toContain('');
    expect(was.map.at(-1)).not.toBe(was.map[0]);
    expect(was.map.slice(was.map.indexOf('') + 1)).not.toContain(was.map[0]);
    expect(was.aims).toContain('region:look');
    expect(errors).toEqual([]);
  });

  test('with reduced motion the look lands at once on the canvas: every colour together, the camera cutting', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await look(request, 'ready');
    await open(page);
    await expect(worn(page).first()).toHaveText(/^#/);
    await trace(page);
    await again(page).click();
    await expect(making(page)).toBeVisible();
    await expect(chips(page)).toHaveCount(3, { timeout: 25_000 });
    await expect(worn(page).first()).toHaveText(/^#/, { timeout: 10_000 });
    const was = await traced(page), all = was.map.at(-1)!.split(',').length;
    expect(was.map.filter((m) => m && m.split(',').length < all)).toEqual([]);   // never some of the colours and not the others
  });

  test('Approve waits while a look is being made, however the page got there: held, with its reason, and the API says the same in one sentence', async ({ page, request }) => {
    await look(request, 'again');
    await open(page);
    await expect(making(page)).toHaveText('Choosing another look');
    await expect(approve(page)).toHaveAttribute('aria-disabled', 'true');
    const approved = requestsTo(page, APPROVE);
    await approve(page).click({ force: true });
    expect(approved).toEqual([]);
    const r = await request.post(`${MOCK}/projects/harbour/brief/approve`);
    expect(r.status()).toBe(400);
    expect((await r.json()).message).toBe('Another look is being made: approve when it is ready');
  });

  test('a refusal is said in the API’s words, one that has none in the product’s, and the card is as it was: the old colours, the action there again', async ({ page, request }) => {
    await look(request, 'ready');
    await open(page);
    await swatched(page);
    const old = await colours(page);
    await page.route(LOOK, (r) => r.fulfill({ status: 400, json: { message: 'A look is already being made: wait for it, then ask for another' } }));
    await again(page).click();
    await expect(page.locator('.k-toast')).toHaveText('A look is already being made: wait for it, then ask for another.');
    await expect(making(page)).toHaveCount(0);
    expect(await colours(page)).toEqual(old);
    await expect(again(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(approve(page)).not.toHaveAttribute('aria-disabled', 'true');
    await page.unroute(LOOK);
    await page.route(LOOK, (r) => r.fulfill({ status: 500, json: { message: 'Internal server error' } }));
    await again(page).click();
    await expect(page.locator('.k-toast').last()).toHaveText('Another look couldn’t start.');
    expect(await colours(page)).toEqual(old);
  });

  test('a run that comes to nothing is said once, and the look that was there stays', async ({ page, request }) => {
    await look(request, 'fails');
    await open(page);
    await swatched(page);
    const old = await colours(page);
    await again(page).click();
    await expect(making(page)).toBeVisible();
    await expect(page.locator('.k-toast')).toHaveText('Another look couldn’t be made. The look you had is kept.', { timeout: 20_000 });
    await expect(making(page)).toHaveCount(0);
    await expect.poll(() => colours(page)).toEqual(old);
    await expect(again(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(approve(page)).not.toHaveAttribute('aria-disabled', 'true');
    await page.waitForTimeout(4000);   // the jobs are read again meanwhile: it is not said again
    await expect(page.locator('.k-toast')).toHaveCount(1);
  });

  test('the API’s refusals, as the mock gives them: an approved brief, no look to change, one being made, and the brief not open', async ({ request }) => {
    const ask = async () => { const r = await request.post(`${MOCK}/projects/harbour/brief/look`); return [r.status(), (await r.json()).message ?? null] as const; };
    await look(request, 'stale');
    expect(await ask()).toEqual([400, 'There is no look to change yet']);
    await look(request, undefined);
    expect(await ask()).toEqual([400, 'There is no look to change yet']);
    await look(request, 'again');
    expect(await ask()).toEqual([400, 'A look is already being made: wait for it, then ask for another']);
    await look(request, 'preparing');
    expect(await ask()).toEqual([400, 'A look is already being made: wait for it, then ask for another']);
    await scenario(request, 'SPEC_READY');
    expect(await ask()).toEqual([400, 'This brief is approved: ask for a different look in the Preview instead']);
    expect((await request.post(`${MOCK}/projects/nothing-here/brief/look`)).status()).toBe(404);
  });

  test('on a phone the row wraps inside the card: nothing runs off to the side, and the action can be reached', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await look(request, 'ready');
    await open(page);
    for (const state of ['ready', 'making'] as const) {
      if (state === 'making') { await again(page).click(); await expect(making(page)).toBeVisible(); }
      const box = (await card(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, state).toBeLessThanOrEqual(390);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), state).toBeLessThanOrEqual(390);
      const row = (await card(page).locator('.k-approval__look').boundingBox())!;
      expect(row.x + row.width, state).toBeLessThanOrEqual(box.x + box.width + 1);
      const b = (await again(page).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(24);
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
    }
  });

  test('the card holds still while another look is made: its height is the same as the swatches’ row', async ({ page, request }: { page: Page; request: APIRequestContext }) => {
    await look(request, 'ready');
    await open(page);
    const height = async (l: Locator) => Math.round((await l.boundingBox())!.height);
    await swatched(page);
    const before = await height(card(page));
    await again(page).click();
    await expect(making(page)).toBeVisible();
    expect(await height(card(page))).toBe(before);
  });
});
