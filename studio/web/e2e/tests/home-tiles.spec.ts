import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';

/**
 * Home's project tiles in the hand (components/studio/home: project-tile.tsx, use-tile-hand.ts, tile-menu.tsx, drop-targets.tsx, project-list.tsx): they lean and press
 * in, show the pages of their project as the pointer or the arrow keys cross them, are picked up, carried and thrown (onto Gather, onto the archive tray, or home), and
 * have a menu for what a drag does. The mock's own projects (and `_scenario` { crowd, archiveFails }, home-tiles.ts) stand for the API.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, data: Record<string, unknown>) => expect((await request.post(`${MOCK}/_scenario`, { data: { finished: true, onePlan: true, ...data } })).ok()).toBe(true);
const status = (request: APIRequestContext, s: string, o: { slug?: string; at?: number } = {}) => scenario(request, { slug: o.slug ?? 'harbour', status: s, at: o.at });
const crowd = (request: APIRequestContext, n: number) => scenario(request, { crowd: n });

const tile = (page: Page, name: string) => page.locator('li.s-tile').filter({ has: page.locator('.k-ptile__name').getByText(name, { exact: true }) });
const frame = (t: Locator) => t.locator('.k-ptile__frame');
const lead = (page: Page) => page.locator('li.k-plist__lead');
const gather = (page: Page) => page.locator('.k-cinder-live__hit');
const archivedNames = (page: Page) => page.locator('#s-home-archived .k-prow__name').allTextContents();
const transform = (t: Locator) => t.evaluate((el) => (el as HTMLElement).style.transform);
const leaning = (t: Locator) => frame(t).evaluate((el) => /rotate[XY]\((?!0deg)/.test((el as HTMLElement).style.transform));

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator('.k-plist')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
/** Nothing moves: no tile has a transform in flight, and the character is at rest. */
const settled = (page: Page) => expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-tile')].filter((t) => t.style.transform || t.hasAttribute('data-lift')).length + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1)), { timeout: 15_000 }).toBe(0);
/** Scrolls the tile to the middle of the window: there is room above it and below it. */
const middle = (t: Locator) => t.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
const center = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

/** Takes the tile with the pointer, picks it up (it has moved 6px) and carries it to `to`, holding still there so it is let go at rest. */
async function carry(page: Page, t: Locator, to: { x: number; y: number }) {
  await middle(t);
  const from = await center(frame(t));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 12, from.y - 12, { steps: 3 });
  await expect(t).toHaveAttribute('data-carry', '');
  await page.mouse.move(to.x, to.y, { steps: 16 });
  await page.waitForTimeout(150);
}
/**
 * Carries the pointer that is held from where it is to `to` over `ms` and lets go in the same breath: a throw. It is done in the page, on the page's own clock: sent from here,
 * a slow moment of this machine between the last move and the release would leave the pointer still when it lets go (a placing, not a throw).
 */
async function fling(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, ms = 96) {
  await page.evaluate(async ([a, b, t]) => {
    const send = (type: string, x: number, y: number) => window.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, bubbles: true, button: 0 }));
    const n = 8;
    for (let i = 1; i <= n; i++) {
      await new Promise((r) => setTimeout(r, t / n));
      send('pointermove', a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
    }
    send('pointerup', b.x, b.y);
  }, [from, to, ms] as const);
  await page.mouse.move(2, 2);   // (the real button is still down: it goes up away from the tile, not as a click on it)
  await page.mouse.up();
}
/** Where the character is, as a point a tile can be dropped on. */
const onGather = async (page: Page) => center(gather(page));
/** The middle of the tray when it is up. */
const onTray = async (page: Page) => { await expect(page.locator('.s-tray[data-up]')).toBeVisible(); await page.waitForTimeout(400); return center(page.locator('.s-tray')); };

/** What a test changes in the mock's one store, and how to put it back: done after the test, whatever came of it (the next run, and the next test, find the projects as the seed has them). */
const putBack: (() => Promise<unknown>)[] = [];
const archived = (request: APIRequestContext, slug: string, now = false) => { putBack.push(() => request.patch(`${MOCK}/projects/${slug}`, { data: { archived: now } })); };
test.beforeEach(async ({ request }) => { await status(request, 'LIVE'); });
test.afterEach(async ({ page, request }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await scenario(request, { crowd: 0, archiveFails: false });
  for (const undo of putBack.splice(0)) await undo();
});

test.describe('Home, the tiles in the hand', () => {
  test('the hovered tile leans toward the pointer, alone, and presses in on pointer-down', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const a = tile(page, 'Fieldnote'), b = tile(page, 'Copperleaf Lettings');
    const p = await center(frame(a));
    await page.mouse.move(p.x - 40, p.y - 30);
    await page.mouse.move(p.x + 60, p.y + 30, { steps: 5 });
    await expect.poll(() => leaning(a)).toBe(true);
    expect(await leaning(b)).toBe(false);
    expect(await frame(b).evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
    // it leans toward the pointer: the pointer is on its right, so its right edge goes away from the viewer (rotateY positive)
    expect(await frame(a).evaluate((el) => parseFloat(/rotateY\(([-\d.]+)deg\)/.exec((el as HTMLElement).style.transform)?.[1] ?? '0'))).toBeGreaterThan(0);
    // the pointer goes: it levels off
    await page.mouse.move(5, 5);
    await expect.poll(() => leaning(a)).toBe(false);
    await expect.poll(() => frame(a).evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
    // pointer-down answers at once, and a press that carries nothing is a visit
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await expect.poll(() => frame(a).evaluate((el) => parseFloat(/scale\(([\d.]+)\)/.exec((el as HTMLElement).style.transform)?.[1] ?? '1'))).toBeLessThan(0.99);
    await page.mouse.up();
    await expect(page).toHaveURL('/p/fieldnote?view=brief');
    expect(errors).toEqual([]);
  });

  test('the pointer across a built app’s picture walks its real pages, with a thin index and the page’s name; leaving goes back to the cover', async ({ page }) => {
    const errors = consoleErrors(page);
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/shots/')) asked.push(r.url().split('/').pop()!); });
    await open(page);
    const t = tile(page, 'Harbour Clinics');
    await middle(t);
    const tag = t.locator('.s-tile__tag');
    await expect(tag).toHaveText('Today · 1 of 7');
    await expect(t.locator('.s-home-shot')).toHaveAttribute('src', /\/shots\/today$/);
    await expect(t.locator('.s-tile__idx > i')).toHaveCount(7);
    const b = (await frame(t).boundingBox())!;
    await page.mouse.move(b.x + 6, b.y + b.height / 2);
    await page.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 3 });
    await page.mouse.move(b.x + b.width * 0.55, b.y + b.height / 2, { steps: 6 });
    await expect(tag).toHaveText('Patients · 4 of 7');
    await expect(t).toHaveAttribute('data-walk', '');
    await expect(tag).toBeVisible();
    // the cover stays until the next picture has decoded: the picture is a real one, the one named
    await expect(t.locator('.s-home-shot')).toHaveAttribute('src', /\/shots\/patients$/);
    await page.mouse.move(b.x + b.width * 0.95, b.y + b.height / 2, { steps: 4 });
    await expect(tag).toHaveText('Book online · 7 of 7');
    await expect(t.locator('.s-home-shot')).toHaveAttribute('src', /\/shots\/book$/);
    await page.mouse.move(5, 5);
    await expect(tag).toHaveText('Today · 1 of 7');
    await expect(t).not.toHaveAttribute('data-walk', '');
    await expect(t.locator('.s-home-shot')).toHaveAttribute('src', /\/shots\/today$/);
    expect(asked).toContain('patients');
    expect(errors).toEqual([]);
  });

  test('a picture that is missing falls back to the page drawn from the plan, and the walk goes on', async ({ page }) => {
    await page.route('**/projects/harbour/shots/appointments', (r) => r.fulfill({ status: 404, body: '{}' }));
    await open(page);
    const t = tile(page, 'Harbour Clinics');
    await middle(t);
    const b = (await frame(t).boundingBox())!;
    await page.mouse.move(b.x + 6, b.y + b.height / 2);
    await page.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 3 });
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height / 2, { steps: 4 });
    await expect(t.locator('.s-tile__tag')).toHaveText('Appointments · 3 of 7');
    await expect(t.locator('.s-home-shot')).toHaveCount(0);
    await expect(t.locator('.k-ptile__mini')).toHaveCount(1);   // the sketch of its name: the page the list carries only by name
    await expect(t.locator('.s-home-m--sketch .m-hero > span')).toHaveText('Appointments');
    await page.mouse.move(b.x + b.width * 0.55, b.y + b.height / 2, { steps: 3 });
    await expect(t.locator('.s-home-shot')).toHaveAttribute('src', /\/shots\/patients$/);
  });

  test('← and → on a focused tile walk its pages without animating, and say which', async ({ page }) => {
    await open(page);
    const t = tile(page, 'Harbour Clinics');
    await t.scrollIntoViewIfNeeded();
    const link = t.locator('a.k-ptile');
    await link.focus();
    await page.keyboard.press('Tab');   // (into the tile's menu and back, so focus is from the keyboard)
    await page.keyboard.press('Shift+Tab');
    await expect(link).toBeFocused();
    await expect(t.locator('.s-tile__idx')).toHaveCSS('opacity', '1');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(t.locator('.s-tile__tag')).toHaveText('Appointments · 3 of 7');
    await expect(t.getByRole('status')).toHaveText('Appointments · 3 of 7');
    await expect(t).toHaveAttribute('data-by-key', '');
    expect(await t.locator('.s-tile__idx > b').evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');   // a key does not animate
    await page.keyboard.press('ArrowLeft');
    await expect(t.getByRole('status')).toHaveText('Patients · 2 of 7'.replace('Patients', 'My day'));
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');   // it stops at the last page
    await expect(t.locator('.s-tile__tag')).toHaveText('Book online · 7 of 7');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    await expect(t.locator('.s-tile__tag')).toHaveText('Today · 1 of 7');   // leaving puts it back on the cover
  });

  test('the building tile: pages land one at a time, and the one being written carries the only white-hot line, which goes with the build', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await status(request, 'BUILDING', { at: 6.5 });
    await open(page);
    const l = lead(page);
    await expect(l.locator('a.k-ptile')).toHaveAttribute('data-state', 'building');
    const hot = l.locator('.s-home-pg--kiln .s-build-part[data-b="hot"]');
    await expect(hot).toHaveCount(1, { timeout: 15_000 });
    const line = (loc: Locator) => loc.evaluate((el) => { const s = getComputedStyle(el, '::before'); return { on: s.content !== 'none', color: s.backgroundColor, h: parseFloat(s.height) }; });
    const spark = await hot.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--spark').trim());
    const got = await line(hot);
    expect(got.on).toBe(true);
    expect(got.color).toBe('rgb(255, 243, 209)');
    expect(spark.toLowerCase()).toBe('#fff3d1');
    expect(got.h).toBeGreaterThan(0.5);
    // no other part of any tile has it: made and raw parts are not hot
    expect(await page.locator('.s-build-part:not([data-b="hot"])').evaluateAll((els) => els.filter((e) => getComputedStyle(e, '::before').content !== 'none').length)).toBe(0);
    expect(await page.locator('.s-build-part[data-b="hot"]').count()).toBe(1);
    // the build ends: the kiln's page, and the line, are gone (the picture changes at once: nobody holds the tile)
    await status(request, 'LIVE');
    await expect(page.locator('.s-build-part[data-b="hot"]')).toHaveCount(0, { timeout: 15_000 });
    await expect(tile(page, 'Harbour Clinics').locator('.s-home-pg--kiln')).toHaveCount(0);   // (Lumen Weddings is always building in the seed: its tile has its own kiln page)
    expect(errors).toEqual([]);
  });

  test('a build that ends while its tile is hovered: the tile stays as it was, in its group, and changes when the hover ends', async ({ page, request }) => {
    test.setTimeout(60_000);
    await status(request, 'BUILDING', { at: 6.5 });
    await open(page);
    const t = tile(page, 'Harbour Clinics');
    await expect(t.locator('.s-home-pg--kiln .s-build-part[data-b="hot"]')).toHaveCount(1, { timeout: 15_000 });
    const group = () => t.evaluate((el) => el.closest('section')?.getAttribute('aria-labelledby'));
    expect(await group()).toBe('s-home-bench');
    const p = await center(frame(t));
    await page.mouse.move(p.x - 30, p.y);
    await page.mouse.move(p.x, p.y, { steps: 3 });
    await expect.poll(() => leaning(t)).toBe(true);
    await status(request, 'LIVE');
    const reads = () => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.endsWith('/projects')).length);
    const n = await reads();
    await expect.poll(reads, { timeout: 20_000 }).toBeGreaterThanOrEqual(n + 2);
    // the list has been read twice since it ended: under the pointer nothing has changed
    await expect(t.locator('a.k-ptile')).toHaveAttribute('data-state', 'building');
    await expect(t.locator('.k-status')).toHaveText(/^Building/);
    await expect(t.locator('.s-home-pg--kiln')).toHaveCount(1);
    expect(await group()).toBe('s-home-bench');
    // the pointer goes: the tile is what the list says, where the list says
    await page.mouse.move(5, 5);
    const live = tile(page, 'Harbour Clinics');
    await expect(live.locator('a.k-ptile')).toHaveAttribute('data-state', 'live');
    await expect(live.locator('.k-ptile__aside')).toContainText('ago');   // the shelf's small tile: its name and when
    await expect(live.locator('.s-home-pg--kiln')).toHaveCount(0);
    expect(await live.evaluate((el) => el.closest('section')?.getAttribute('aria-labelledby'))).toBe('s-home-shelf');
  });

  test('onto the tray: archived, with a toast and Undo; the tray rises only while a tile is carried', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await open(page);
    archived(request, 'fieldnote');
    await expect(page.locator('.s-tray')).toBeHidden();
    const t = tile(page, 'Fieldnote');
    await carry(page, t, { x: 700, y: 600 });
    await expect(page.locator('.s-tray[data-up]')).toBeVisible();
    await expect(page.locator('.s-ring[data-up]')).toBeVisible();   // and the character's ring
    const tray = await onTray(page);
    await page.mouse.move(tray.x, tray.y, { steps: 6 });
    await expect(page.locator('.s-tray')).toHaveAttribute('data-over', '');
    const sent: unknown[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH') sent.push(r.postDataJSON()); });
    await page.waitForTimeout(150);
    await page.mouse.up();
    const toast = page.locator('.k-toast');
    await expect(toast).toContainText('Archived Fieldnote');
    expect(sent).toEqual([{ archived: true }]);
    await expect(tile(page, 'Fieldnote')).toHaveCount(0);
    await expect(page.locator('.s-tray')).toBeHidden();
    await page.getByRole('button', { name: /^Archived/ }).click();
    expect(await archivedNames(page)).toContain('Fieldnote');
    await toast.getByRole('button', { name: 'Undo' }).click();
    await expect(tile(page, 'Fieldnote')).toBeVisible();
    expect(await archivedNames(page)).not.toContain('Fieldnote');
    expect(errors).toEqual([]);
  });

  test('let go on the tray, the faded tile is never what the pointer is on: archived, it leaves though the pointer rests where it was drawn', async ({ page, request }) => {
    await open(page);
    archived(request, 'fieldnote');
    const t = tile(page, 'Fieldnote');
    await carry(page, t, { x: 700, y: 600 });
    const tray = await onTray(page);
    await page.mouse.move(tray.x, tray.y, { steps: 6 });
    await expect(page.locator('.s-tray')).toHaveAttribute('data-over', '');
    // asked at every change of the tile from here on: is it what the pointer is on? (A tile that takes the pointer in the moment between its archiving being done and
    // the list drawing without it is the tile under the pointer, which the list holds as it was: it never left, unseen, until the pointer went away.)
    await t.evaluate((el, at) => {
      const w = window as unknown as { __took: number };
      w.__took = 0;
      new MutationObserver(() => { if (el.isConnected && el.contains(document.elementFromPoint(at.x, at.y))) w.__took++; }).observe(el, { attributes: true });
    }, tray);
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(page.locator('.k-toast')).toContainText('Archived Fieldnote');
    await expect(t).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __took: number }).__took), 'times the tile took the pointer after it was let go').toBe(0);
  });

  test('flung at the tray from a distance, a tile counts as dropped there; flung at nothing it springs home with its speed', async ({ page, request }) => {
    await open(page);
    archived(request, 'copperleaf-lettings');
    const t = tile(page, 'Copperleaf Lettings');
    await middle(t);
    const from = await center(frame(t));
    const tray = await (async () => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 12, from.y + 12, { steps: 2 }); return onTray(page); })();
    // a fast sweep toward the tray, let go a good way short of it: it would fly into it
    const start = { x: from.x + 12, y: from.y + 12 };
    await fling(page, start, { x: start.x + (tray.x - start.x) * 0.2, y: start.y + (tray.y - start.y) * 0.2 });
    await expect(page.locator('.k-toast')).toContainText('Archived Copperleaf Lettings');
    // …and one flung sideways at nothing goes home
    const u = tile(page, 'Northwind Kitchen');
    await middle(u);
    const f = await center(frame(u));
    await page.mouse.move(f.x, f.y);
    await page.mouse.down();
    await page.mouse.move(f.x + 12, f.y, { steps: 2 });
    await fling(page, { x: f.x + 12, y: f.y }, { x: f.x + 200, y: f.y + 12 });
    await expect(u).toHaveAttribute('data-lift', '');   // in the air for a moment…
    await settled(page);                              // …and then it is home
    expect(await transform(u)).toBe('');
    await expect(page.locator('.k-toast')).not.toContainText('Northwind');
  });

  test('the tray refuses: the tile springs back and a toast says why', async ({ page, request }) => {
    await open(page);
    await scenario(request, { archiveFails: true });
    const t = tile(page, 'Fieldnote');
    await carry(page, t, { x: 700, y: 600 });
    const tray = await onTray(page);
    await page.mouse.move(tray.x, tray.y, { steps: 6 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(page.locator('.k-toast')).toContainText('Studio is busy with this project. Try again in a moment.');
    await expect(t).toBeVisible();
    await settled(page);
    expect(await transform(t)).toBe('');
    await expect(t.locator('.k-ptile__name')).toBeVisible();
    expect(await t.evaluate((el) => (el as HTMLElement).style.opacity)).toBe('');
    await expect(tile(page, 'Fieldnote')).toHaveCount(1);
  });

  test('onto Gather: it turns to the tile, nods and says one true line; the composer is addressed to the project, and sending opens it with the words waiting', async ({ page }) => {
    const errors = consoleErrors(page);
    await open(page);
    const t = tile(page, 'Copperleaf Lettings');
    const g0 = await onGather(page);
    await carry(page, t, { x: g0.x + 90, y: g0.y + 70 });
    await expect(page.locator('.s-ring')).toHaveAttribute('data-up', '');
    const g = await onGather(page);   // (the character moves a little when a tile comes near: it is where it is now that counts)
    await page.mouse.move(g.x, g.y, { steps: 6 });
    await expect(page.locator('.s-ring')).toHaveAttribute('data-over', '');
    await page.waitForTimeout(150);
    await page.mouse.up();
    // it said a line about the project, built from what the list holds of it
    await expect(page.locator('.k-cinder-says')).toContainText('Copperleaf Lettings: the brief is approved. The build is starting.');
    const chip = page.locator('.k-composer .k-chip');
    await expect(chip).toHaveText('Copperleaf Lettings');
    await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toHaveAttribute('placeholder', 'Ask about Copperleaf Lettings…');
    await settled(page);
    expect(await transform(t)).toBe('');   // the tile is home; Gather is not a place it goes to
    // the chip has a way to take it away
    await chip.getByRole('button', { name: 'Stop asking about Copperleaf Lettings' }).click();
    await expect(chip).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toHaveAttribute('placeholder', /^Who is it for/);
    // addressed again, from the menu: the same outcome without a drag
    await t.getByRole('button', { name: 'Actions for Copperleaf Lettings' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Ask about it' }).click();
    await expect(chip).toHaveText('Copperleaf Lettings');
    await page.getByRole('textbox', { name: 'Describe what to build' }).fill('Which pages are left to plan?');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/p\/copperleaf-lettings\?view=build/, { timeout: 30_000 });
    await expect(page.getByRole('textbox').last()).toHaveValue('Which pages are left to plan?');   // unsent, in its own composer
    expect(errors).toEqual([]);
  });

  test('released anywhere else it springs home; while it is carried the polled list does not move it, and what changed is applied when it is let go', async ({ page, request }) => {
    test.setTimeout(60_000);
    putBack.push(() => scenario(request, { slug: 'copperleaf-lettings', status: 'READY' }));
    await open(page);
    const t = tile(page, 'Copperleaf Lettings');
    const group = (name: string) => tile(page, name).evaluate((el) => (el.closest('section')?.getAttribute('aria-labelledby')));
    expect(await group('Copperleaf Lettings')).toBe('s-home-bench');
    await carry(page, t, { x: 900, y: 420 });
    await page.waitForTimeout(900);   // the swing and the shrink have settled: what is drawn is where it is held
    const drawn = await t.evaluate((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; });
    // its project goes Live while it is carried, and the list is read twice
    await scenario(request, { slug: 'copperleaf-lettings', status: 'LIVE' });
    const reads = () => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.endsWith('/projects')).length);
    const n = await reads();
    await expect.poll(reads, { timeout: 20_000 }).toBeGreaterThanOrEqual(n + 2);
    expect(await t.evaluate((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; })).toEqual(drawn);
    expect(await group('Copperleaf Lettings')).toBe('s-home-bench');   // the group is not laid out again under it
    await page.mouse.up();
    // let go: the list says it is Live now; it lands there
    await expect.poll(async () => await group('Copperleaf Lettings'), { timeout: 5000 }).toBe('s-home-shelf');
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-tile[data-slug="copperleaf-lettings"]')].map((e) => e.style.transform).join('|')), { timeout: 5000 }).toBe('');
    await expect(page.locator('.k-toast')).toHaveCount(0);
  });

  test('a project that is gone by the time its tile is let go goes with a toast', async ({ page, request }) => {
    test.setTimeout(60_000);
    await crowd(request, 3);
    await open(page);
    const t = tile(page, 'Quayside Block B site inspections, defects and sign-off for all six clinics');
    await carry(page, t, { x: 900, y: 420 });
    await crowd(request, 0);
    const reads = () => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.endsWith('/projects')).length);
    const n = await reads();
    await expect.poll(reads, { timeout: 20_000 }).toBeGreaterThanOrEqual(n + 1);
    await expect(t).toBeVisible();   // held until it is let go
    await page.mouse.up();
    await expect(page.locator('.k-toast')).toContainText('was removed');
    await expect(page.locator('.s-tile[data-slug="crowd-3"]')).toHaveCount(0);
  });

  test('the menu: Open, Ask about it, Archive; every drag outcome is reachable from the keyboard', async ({ page, request }) => {
    await open(page);
    archived(request, 'fieldnote');
    const t = tile(page, 'Fieldnote');
    const button = t.getByRole('button', { name: 'Actions for Fieldnote' });
    const quiet = t.locator('.s-tile__menu');
    // quiet until it is looked for: hidden at rest, shown on hover and on keyboard focus
    await expect(quiet).toHaveCSS('opacity', '0');
    const p = await center(frame(t));
    await page.mouse.move(p.x, p.y);
    await expect(quiet).toHaveCSS('opacity', '1');
    await page.mouse.move(5, 5);
    await expect(quiet).toHaveCSS('opacity', '0');
    await button.focus();
    await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    await expect(quiet).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem')).toHaveText(['Open', 'Ask about it', 'Archive']);
    await expect(page.getByRole('menuitem', { name: 'Open' })).toBeFocused();
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('.k-toast')).toContainText('Archived Fieldnote');
    await page.getByRole('button', { name: /^Archived/ }).click();
    expect(await archivedNames(page)).toContain('Fieldnote');
    // an archived row has its own menu: Restore
    const row = page.locator('#s-home-archived li.s-tile--row').filter({ hasText: 'Fieldnote' });
    await row.getByRole('button', { name: 'Actions for Fieldnote' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem')).toHaveText(['Open', 'Ask about it', 'Restore']);
    await page.getByRole('menuitem', { name: 'Restore' }).click();
    await expect(page.locator('.k-toast').last()).toContainText('Restored Fieldnote');
    await expect(tile(page, 'Fieldnote')).toBeVisible();
    // Open goes where the tile goes
    await tile(page, 'Fieldnote').getByRole('button', { name: 'Actions for Fieldnote' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Open' }).click();
    await expect(page).toHaveURL('/p/fieldnote?view=brief');
  });

  test('archived from its menu with the mouse, the pointer still where the tile was: the tile goes to Archived at once (the person’s own act is not held back)', async ({ page, request }) => {
    await open(page);
    archived(request, 'fieldnote');
    const t = tile(page, 'Fieldnote');
    const p = await center(frame(t));
    await page.mouse.move(p.x, p.y, { steps: 4 });   // the pointer is on the tile, which holds it as it is against the list's changes
    await t.getByRole('button', { name: 'Actions for Fieldnote' }).click();
    await page.getByRole('menuitem', { name: 'Archive' }).click();   // (the pointer does not go back to the page: it stays over the menu's place, on the tile)
    await expect(page.locator('.k-toast')).toContainText('Archived Fieldnote');
    await expect(page.locator('.k-plist__bench, .k-plist__shelf').locator('.k-ptile__name').getByText('Fieldnote', { exact: true })).toHaveCount(0, { timeout: 2000 });
    await page.getByRole('button', { name: /^Archived/ }).click();
    expect(await archivedNames(page)).toContain('Fieldnote');
  });

  test('an archived row is dragged out of its list to be restored; let go inside it, it goes home', async ({ page, request }) => {
    await open(page);
    archived(request, 'brightside-tutors', true);   // (the seed has it archived)
    await page.getByRole('button', { name: /^Archived/ }).click();
    const row = page.locator('#s-home-archived li.s-tile--row').first();
    await middle(row);
    const p = await center(row);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 10, p.y - 10, { steps: 3 });
    await expect(row).toHaveAttribute('data-carry', '');
    await expect(page.locator('.s-tray[data-up]')).toHaveCount(0);   // an archived project is already archived
    await page.mouse.move(p.x + 20, p.y + 6, { steps: 3 });
    await page.waitForTimeout(150);
    await expect(row).not.toHaveAttribute('data-out', '');
    await page.mouse.up();
    await settled(page);
    expect(await archivedNames(page)).toContain('Brightside Tutors');   // let go inside the list: nothing happens
    // out of it
    const q = await center(row);
    await page.mouse.move(q.x, q.y);
    await page.mouse.down();
    await page.mouse.move(q.x + 10, q.y - 10, { steps: 3 });
    await page.mouse.move(q.x + 40, q.y - 300, { steps: 12 });
    await expect(row).toHaveAttribute('data-out', '');
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(page.locator('.k-toast')).toContainText('Restored Brightside Tutors');
    await expect(tile(page, 'Brightside Tutors')).toBeVisible();
  });

  test('a long press that does not move opens the menu on touch; a finger that moves scrolls the page; a held finger that moves carries the tile', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 820 }, hasTouch: true, isMobile: true });
    await ctx.addInitScript(() => { localStorage.setItem('studio-body', 'cinder'); });
    const { SIGNED_IN } = await import('../fixtures');
    await ctx.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
    const page = await ctx.newPage();
    try {
      await open(page);
      const cdp = await ctx.newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      const t = tile(page, 'Northfield School of Architecture');
      await middle(t);
      const p = await center(frame(t));
      // a finger that moves at once scrolls: nothing is picked up
      await touch('touchStart', p.x, p.y);
      for (let i = 1; i <= 8; i++) { await touch('touchMove', p.x, p.y - i * 12); await page.waitForTimeout(16); }
      await touch('touchEnd', 0, 0);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(40);
      await expect(t).not.toHaveAttribute('data-carry', '');
      await page.evaluate(() => scrollTo(0, 0));
      await middle(t);
      const q = await center(frame(t));
      // held still for 350ms, then let go: the menu
      await touch('touchStart', q.x, q.y);
      await expect(t).toHaveAttribute('data-pick', '');
      await touch('touchEnd', 0, 0);
      await expect(t.locator('.k-menu[data-open]')).toBeVisible();
      expect(new URL(page.url()).pathname).toBe('/');   // and the press was not a visit
      await page.mouse.click(5, 300);
      await expect(t.locator('.k-menu[data-open]')).toHaveCount(0);
      // held, then moved: carried (the tray is up; the page does not scroll under it)
      const y0 = await page.evaluate(() => scrollY);
      await touch('touchStart', q.x, q.y);
      await expect(t).toHaveAttribute('data-pick', '');
      for (let i = 1; i <= 8; i++) { await touch('touchMove', q.x + i * 3, q.y + i * 6); await page.waitForTimeout(16); }
      await expect(t).toHaveAttribute('data-carry', '');
      await expect(page.locator('.s-tray[data-up]')).toBeVisible();
      expect(await page.evaluate(() => scrollY)).toBe(y0);
      await touch('touchEnd', 0, 0);
      await settled(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);   // no sideways scroll
    } finally { await ctx.close(); }
  });

  test('forty projects: only the hovered tile leans, and pictures are drawn only near the screen', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await crowd(request, 40);
    await open(page);
    const total = await page.locator('li.s-tile:not(.s-tile--row)').count();
    expect(total).toBeGreaterThan(40);
    await page.waitForTimeout(800);
    const drawn = () => page.locator('.k-ptile__mini > *').count();
    const first = await drawn();
    expect(first).toBeLessThan(total * 2);
    expect(await page.locator('.s-home-shot').count()).toBeLessThan(16);   // the shots of the ones near the screen, not of every one
    // one tile leans; none of the others has a transform
    const a = tile(page, 'Fieldnote');
    const p = await center(frame(a));
    await page.mouse.move(p.x - 30, p.y);
    await page.mouse.move(p.x + 40, p.y + 20, { steps: 4 });
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.k-ptile__frame')].filter((f) => f.style.transform).length)).toBe(1);
    await page.mouse.move(5, 5);
    // scrolling to the end brings the rest into view, one after another
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expect.poll(drawn, { timeout: 10_000 }).toBeGreaterThan(first);
    // the long name is one line, cut, with the whole of it in the tooltip
    const long = page.locator('.k-ptile__name', { hasText: 'Quayside Block B' }).first();
    expect(await long.evaluate((el) => [el.scrollWidth > el.clientWidth, getComputedStyle(el).whiteSpace])).toEqual([true, 'nowrap']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('reduced motion: no lean, no swing, no throw: a carried tile follows the pointer and fades home', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const t = tile(page, 'Copperleaf Lettings');
    await middle(t);
    const p = await center(frame(t));
    await page.mouse.move(p.x - 30, p.y);
    await page.mouse.move(p.x + 40, p.y + 20, { steps: 4 });
    expect(await leaning(t)).toBe(false);
    await page.mouse.down();
    expect(await frame(t).evaluate((el) => (el as HTMLElement).style.transform)).toBe('');   // it does not press in
    await page.mouse.move(p.x + 12, p.y - 12, { steps: 2 });
    await page.mouse.move(p.x + 200, p.y - 80, { steps: 8 });
    await page.waitForTimeout(150);
    expect(await frame(t).evaluate((el) => (el as HTMLElement).style.transform)).toBe('');   // and does not swing: it follows the hand
    const at = await t.evaluate((el) => (el as HTMLElement).style.transform);
    expect(at).toMatch(/^translate3d\(/);
    await page.mouse.up();
    await expect.poll(() => t.evaluate((el) => (el as HTMLElement).style.opacity)).toBe('0');   // it fades where it was let go…
    await expect.poll(() => t.evaluate((el) => (el as HTMLElement).style.opacity), { timeout: 5000 }).toBe('');   // …and fades in at home, where it is in place
    await settled(page);
    expect(await transform(t)).toBe('');
  });

  test('400px wide: one column, no lean, the menu and the long press; nothing clipped or sideways', async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 820 });
    await open(page);
    const t = tile(page, 'Fieldnote');
    await middle(t);
    expect((await frame(t).boundingBox())!.width).toBeGreaterThan(330);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await t.getByRole('button', { name: 'Actions for Fieldnote' }).focus();
    await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    const menu = t.locator('.k-menu[data-open]');
    await expect(menu).toBeVisible();
    const b = (await menu.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(400);
  });
});
