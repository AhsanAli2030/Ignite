import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';

/**
 * A page of the plan, zoomed into on the Build view (src/components/studio/views/plan-page-zoom.tsx, build-view.tsx, build-canvas.tsx;
 * docs/superpowers/specs/2026-11-13-plan-page-zoom-design.md): in Simple a press on a page's card on the canvas opens what there is to know about it
 * beside it, and its Open moves the camera into it (`press`); what is there is the page's diagram, which can be minimized to a chip and shown again. Each test puts a project at "Ready to build" (an old plan that waits) with `_scenario` first, which opens
 * on Build. The closer look is the mock's (a fixture behind a wait): a test that reads it waits for it. A website's pages are still the
 * flow map's pieces (`.s-fm`), and its test says so.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, slug = 'harbour') =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug, status: 'SPEC_READY', onePlan: true } })).ok()).toBe(true);

const card = (page: Page, id: string) => page.locator(`.s-bc [data-key="page:${id}"]`);
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);   // a website's page on its flow map
const zoomed = (page: Page) => page.locator('.s-pm');
const blocks = (page: Page) => page.locator('.s-pg__block');
const steps = (page: Page) => page.locator('.s-flow__step');
const marks = (page: Page) => page.locator('.s-pg__cell .s-pg__q');
const chip = (page: Page) => page.locator('.k-composer__chips');
const composer = (page: Page) => page.locator('.k-composer__input');
/** A page's card pressed on the canvas, then Open in what it says about the page (theater/inspect.tsx). */
async function press(page: Page, id: string) {
  // a card the frame does not show is brought into it with a drag, as a person would (the canvas is never scrolled under its camera)
  const pane = (await page.locator('.s-bc__canvas').boundingBox())!, box = (await card(page, id).boundingBox())!, foot = 80, rail = (await page.locator('.s-bc__agents').count()) ? 320 : 0;
  const dy = box.y + box.height > pane.y + pane.height - foot ? box.y + box.height - (pane.y + pane.height - foot) : box.y < pane.y ? box.y - pane.y - 16 : 0;
  const dx = box.x + box.width > pane.x + pane.width - rail ? box.x + box.width - (pane.x + pane.width - rail - 16) : 0;
  if (dx || dy) {
    const x = pane.x + 40, y = pane.y + pane.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - dx, y - dy, { steps: 8 });
    await page.mouse.up();
    await cameraStill(page);
  }
  await card(page, id).click();
  // (once it has risen: a button still rising is scrolled into view by the click, and the canvas's own box, hidden but scrollable, would move under it)
  const pop = page.locator('[data-canvas-pop]');
  await expect(pop).toHaveCSS('opacity', '1');
  await pop.getByRole('button', { name: 'Open' }).click();
}

/** The canvas's camera has stopped (its first fit, a layout again, a flight: all over): a card's box read now is the one a press starts from. */
async function cameraStill(page: Page) {
  let last = '', since = Date.now();
  await expect.poll(async () => {
    const now = await page.locator('.s-bc .react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
    if (now !== last) { last = now; since = Date.now(); }
    return Date.now() - since;
  }, { timeout: 15_000, intervals: [150] }).toBeGreaterThanOrEqual(600);
}
async function open(page: Page, slug = 'harbour') {
  await page.goto(`/p/${slug}`);
  await expect(card(page, 'today')).toBeVisible();
  await cameraStill(page);
  await page.evaluate(() => document.fonts.ready);
}
/** A website opens on its flow map. */
async function openSite(page: Page, slug: string) {
  await page.goto(`/p/${slug}`);
  await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
/** Zooms into a page with the pointer (its card on the canvas, or `at`: a website's piece on its map) and waits until it is drawn, its closer look read (the mock's wait). */
async function zoom(page: Page, id: string, at: (page: Page, id: string) => Locator = card) {
  if (at === card) await press(page, id); else await at(page, id).click();
  await expect(zoomed(page)).toHaveAttribute('data-open', '');
  await expect(page.locator('.s-pg__looking')).toHaveCount(0);
}
/** Where the diagram sits in the pane: how far it is drawn from each edge of its board, its scale, and whether the board scrolls. */
const fit = (page: Page) => page.evaluate(() => {
  const b = document.querySelector('.s-pm__board')!, g = document.querySelector<HTMLElement>('.s-pg')!, q = b.getBoundingClientRect(), r = g.getBoundingClientRect();
  return { k: Number(/scale\(([\d.]+)\)/.exec(g.style.transform)?.[1] ?? 0), left: r.left - q.left, top: r.top - q.top, right: q.right - r.right, bottom: q.bottom - r.bottom, scrolls: getComputedStyle(b).overflowX !== 'clip' };   // the board is clipped unless the diagram does not fit at its smallest
});
type Frames = { frame: number[]; piece: number[]; map: number; look: boolean }[];
/**
 * Samples, every frame from now, the page's frame, its card on the app's canvas and the canvas's opacity: the two boxes are to be one through a camera move.
 * `look`: the closer look is still being read. When it arrives the diagram eases to its fit, which is a move of its own and not the camera's: a way in is judged
 * on the frames before it (`.filter((f) => f.look)`), or a machine busy enough to still be sampling then would have the fit counted as the camera's.
 */
async function watchCamera(page: Page, id: string) {
  await page.evaluate((id) => {
    const w = window as unknown as { __cam: Frames; __camOn: boolean };
    w.__cam = []; w.__camOn = true;
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width].map((v) => Math.round(v * 10) / 10); };
    const tick = () => {
      const f = document.querySelector('.s-pg__frame'), p = document.querySelector(`.s-bc [data-key="page:${id}"]`), m = document.querySelector('.s-bc__canvas');
      if (f && p && m) w.__cam.push({ frame: box(f), piece: box(p), map: Number(getComputedStyle(m).opacity), look: !!document.querySelector('.s-pg__looking') });
      if (w.__camOn) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, id);
  return () => page.evaluate(() => { const w = window as unknown as { __cam: Frames; __camOn: boolean }; w.__camOn = false; return w.__cam; });
}
/** The most the frame's corner and width are away from the card's, over the frames in which the camera was moving (the frame not yet where it ends, or no longer where it began). */
const apart = (frames: Frames, still: number[]) => {
  const moving = frames.filter((f) => f.frame.join() !== still.join());
  return { moving: moving.length, gap: Math.max(0, ...moving.map((f) => Math.max(...f.frame.map((v, i) => Math.abs(v - f.piece[i]))))) };
};

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('a page of the plan, zoomed into', () => {
  test('a press on a page moves the camera into it and back: its card and its frame are one box all the way, and the canvas is given back as it was', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request);
    await open(page);
    const stop = await watchCamera(page, 'today');
    await press(page, 'today');
    await expect(zoomed(page)).toHaveAttribute('data-open', '');
    await expect.poll(async () => (await page.evaluate(() => getComputedStyle(document.querySelector('.s-bc__canvas')!).opacity))).toBe('0');
    await page.waitForTimeout(350);   // the move is 280ms: it has ended
    const inFrames = (await stop()).filter((f) => f.look), last = inFrames[inFrames.length - 1].frame, moved = apart(inFrames, last);
    expect(moved.moving, 'the camera was seen moving').toBeGreaterThan(0);
    expect(moved.gap, 'the frame and the card keep one corner and one width on the way in').toBeLessThanOrEqual(1);
    await expect(page.locator('.s-bc__canvas')).toHaveJSProperty('inert', true);
    await expect(chip(page)).toHaveText('About Today');

    await expect(page.locator('.s-pg__flows .k-live')).toHaveCount(0);
    await page.waitForTimeout(350);   // its lines arrived: the diagram eased to its fit
    const stopOut = await watchCamera(page, 'today'), before = await page.evaluate(() => { const r = document.querySelector('.s-pg__frame')!.getBoundingClientRect(); return [r.x, r.y, r.width].map((v) => Math.round(v * 10) / 10); });
    await page.getByRole('button', { name: 'Harbour Clinics' }).last().click();
    await expect(zoomed(page)).toHaveCount(0);
    const out = apart(await stopOut(), before);
    expect(out.moving).toBeGreaterThan(0);
    expect(out.gap, 'and on the way out').toBeLessThanOrEqual(1);
    const map = await page.evaluate(() => { const m = document.querySelector<HTMLElement>('.s-bc__canvas')!; return { inert: m.inert, style: m.getAttribute('style') ?? '', opacity: getComputedStyle(m).opacity }; });
    expect(map.inert).toBe(false);
    expect(map.opacity).toBe('1');
    expect(map.style).not.toMatch(/transform|opacity|transition/);
    await expect(card(page, 'today')).toBeFocused();
    await expect(chip(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the diagram fills its canvas on every page: in the middle both ways, inside the pane, its words near one size', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await zoom(page, 'book');
    const order = ['Book online', 'Appointments', 'Today', 'Patients', 'Invoices', 'My day', 'Clinics', 'Sign in'];
    for (let i = 0; i < 8; i++) {
      const name = `${order[i]}, a page of the plan`;
      await expect(zoomed(page)).toHaveAttribute('aria-label', name);
      await expect(page.locator('.s-pg__flows .k-live')).toHaveCount(0);   // its closer look is read
      await page.waitForTimeout(350);   // eased to its fit
      const at = await fit(page);
      expect(at.scrolls, `${name} does not scroll`).toBe(false);
      expect(at.k, `${name} is drawn between 0.7 and 1.15`).toBeGreaterThanOrEqual(0.7);
      expect(at.k).toBeLessThanOrEqual(1.15);
      expect(Math.abs(at.left - at.right), `${name} is in the middle, left to right`).toBeLessThanOrEqual(2);
      expect(Math.abs(at.top - at.bottom), `${name} is in the middle, top to bottom`).toBeLessThanOrEqual(2);
      expect(Math.min(at.left, at.top), `${name} keeps its air`).toBeGreaterThanOrEqual(23);
      if (i < 7) await page.keyboard.press('ArrowRight');
    }
  });

  test('nothing scrolls while the diagram eases from one fit to the next, and the pane the canvas is drawn large in never scrolls', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await press(page, 'appointments');
    await expect(zoomed(page)).toHaveAttribute('data-open', '');
    // from before its closer look is read until after the diagram has eased to its new fit: the board is never scrollable
    await page.evaluate(() => {
      const w = window as unknown as { __scrolled: boolean; __watch: boolean };
      w.__scrolled = false; w.__watch = true;
      const tick = () => { const b = document.querySelector('.s-pm__board'); if (b && getComputedStyle(b).overflowX !== 'clip') w.__scrolled = true; if (w.__watch) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await expect(page.locator('.s-pg__flows .k-live')).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => { const w = window as unknown as { __scrolled: boolean; __watch: boolean }; w.__watch = false; return w.__scrolled; })).toBe(false);
    // a mark and its change pressed one after the other, and a part far down focused: the pane stays where it is
    await page.keyboard.press('ArrowRight');
    await expect(zoomed(page)).toHaveAttribute('aria-label', 'Today, a page of the plan');
    await expect(marks(page)).toHaveCount(2);
    await marks(page).first().click();
    await page.getByRole('button', { name: 'Add “Book again”' }).click();
    await page.locator('.s-pg__stub').last().focus();
    expect(await page.evaluate(() => { const p = document.querySelector('.s-build-map')!, z = document.querySelector('.s-pm')!.getBoundingClientRect(), q = p.getBoundingClientRect(); return { scroll: [p.scrollLeft, p.scrollTop], dx: Math.round(z.x - q.x), dy: Math.round(z.y - q.y) }; })).toEqual({ scroll: [0, 0], dx: 0, dy: 0 });
  });

  test('Today is drawn as the plan has it: its parts as ghosts, the steps out of its list in columns, its records joined to it, the pages beside it', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await zoom(page, 'today');
    await expect(page.locator('.s-pg__head h3')).toHaveText('TodayFront desk');
    await expect(blocks(page).locator('> b')).toHaveText(['Counts', 'List', 'Table']);
    await expect(blocks(page).locator('.s-gh')).toHaveCount(3);
    // a ghost has no words of its own: its name is the part's only text
    expect(await blocks(page).evaluateAll((bs) => bs.map((b) => (b as HTMLElement).innerText.trim()))).toEqual(['Counts', 'List', 'Table']);
    await expect(steps(page).locator('b')).toHaveText(['Check in', 'Finish', 'Mark missed', 'Cancel']);
    await expect(page.locator('.s-flow__state')).toHaveText(['Checked in', 'Seen', 'Missed', 'Cancelled']);
    await expect(steps(page).filter({ hasText: 'Cancel' }).locator('em[data-rule]')).toHaveText('Cancel at least 24 hours before');
    await expect(steps(page).filter({ hasText: 'Mark missed' }).locator('em')).toHaveText('Then tells the patient and the physio');   // `to` as a real plan writes it: a person of the record, and a role
    await expect(steps(page).filter({ hasText: 'Finish' }).locator('small')).toHaveText('Physio');   // someone else's step says whose
    // the steps out of the list: their states start on one line down the page
    const lefts = await page.locator('.s-pg__tree > .s-flow__outs > .s-flow__out > .s-flow__node > .s-flow__state').evaluateAll((ss) => ss.map((s) => Math.round(s.getBoundingClientRect().left)));
    expect(lefts).toHaveLength(3);
    expect(new Set(lefts).size, 'one column of states').toBe(1);
    await expect(page.locator('.s-pm__rechead > b')).toHaveText(['Appointments', 'Patients', 'Clinics']);
    await expect(page.locator('.s-pg__stub')).toHaveText(['Book online', 'My day']);
    await expect(page.locator('.s-pg__verb')).toHaveText(['books', 'Finish']);
    // a record opens to every detail, and the diagram is fitted again
    await page.locator('.s-pm__rechead').first().click();
    await expect(page.locator('.s-pm__rec[open] .s-pm__field')).toHaveCount(10);
    await expect(page.locator('.s-pm__rec[open] .s-pm__choice u')).toHaveText(['Assessment', 'Follow up', 'Sports massage']);
    await page.waitForTimeout(350);
    expect((await fit(page)).scrolls).toBe(false);
  });

  test('a mark says what is open without moving a part; its change is sent as the person’s words and counted; Esc closes the mark before it zooms out', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await zoom(page, 'today');
    await expect(marks(page)).toHaveCount(2);
    await expect(marks(page).first()).toHaveAccessibleName('2 to decide here');
    await page.waitForTimeout(350);
    const tops = () => blocks(page).evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().top)));
    const was = await tops();
    await marks(page).first().click();
    const notes = page.getByRole('group', { name: 'To decide here' });
    await expect(notes.locator('.s-pg__ask')).toHaveCount(2);
    expect(await tops(), 'no part moved').toEqual(was);
    await page.keyboard.press('Escape');
    await expect(notes).toHaveCount(0);
    await expect(zoomed(page), 'the page is still zoomed into').toHaveCount(1);

    await marks(page).first().click();
    const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/spec/edit'));
    await notes.getByRole('button', { name: 'Add “Book again”' }).click();
    expect((await sent).postDataJSON()).toEqual({ prompt: 'On Today, add a “Book again” button on a missed appointment that books the patient a new time.', target: { surface: 'studio', piece: 'node:today', label: 'Today', text: 'Today' } });
    await expect(notes.locator('.s-pg__ask[data-asked]')).toContainText('Asked for: Add “Book again”');
    await expect(marks(page).first()).toHaveAccessibleName('1 to decide here');
    await expect(page.locator('.s-thread')).toContainText('add a “Book again” button');
    await page.mouse.click(1380, 860);   // a press elsewhere on the canvas
    await expect(notes).toHaveCount(0);
  });

  test('a part or a step that is pressed is what the next words are about: the chip says so, the composer takes the cursor, and they go with what is sent', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await zoom(page, 'today');
    await steps(page).filter({ hasText: 'Cancel' }).click();
    await expect(chip(page)).toHaveText('About Today › Cancel');
    await expect(composer(page)).toBeFocused();
    await expect(steps(page).filter({ hasText: 'Cancel' })).toHaveAttribute('aria-pressed', 'true');
    const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/spec/edit'));
    await page.keyboard.type('Let staff cancel at any time');
    await page.keyboard.press('Enter');
    expect((await sent).postDataJSON()).toEqual({ prompt: 'Let staff cancel at any time', target: { surface: 'studio', piece: 'sec:today/step:cancel', label: 'Today › Cancel', text: 'Cancel' } });

    await blocks(page).first().click();
    await expect(chip(page)).toHaveText('About Today › the counts');
    await blocks(page).first().click();   // again: none
    await expect(chip(page)).toHaveText('About Today');
    await chip(page).getByRole('button', { name: 'Remove the page' }).click();
    await expect(chip(page)).toHaveCount(0);
    await expect(zoomed(page), 'the page stays zoomed into without its chip').toHaveCount(1);
  });

  test('from the keyboard nothing moves: Enter is on the page at once, ← and → turn the pages, Esc is back on the canvas with the card focused', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await card(page, 'patients').focus();
    await page.keyboard.press('Enter');
    // what there is to know about it opens beside it, on its Open: Enter again
    await expect(page.locator('[data-canvas-pop]').getByRole('button', { name: 'Open' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => { const z = document.querySelector('.s-pm')!, f = document.querySelector('.s-pg__frame')!.getBoundingClientRect(), p = document.querySelector('.s-pm__board')!.getBoundingClientRect(); return { instant: z.hasAttribute('data-instant'), inside: f.left >= p.left && f.right <= p.right, map: getComputedStyle(document.querySelector('.s-bc__canvas')!).opacity }; }),
      'the page is drawn where it ends in the same frame as the key').toEqual({ instant: true, inside: true, map: '0' });
    await expect(zoomed(page)).toHaveAttribute('aria-label', 'Patients, a page of the plan');
    await page.keyboard.press('ArrowRight');
    await expect(zoomed(page)).toHaveAttribute('aria-label', 'Invoices, a page of the plan');
    await expect(chip(page)).toHaveText('About Invoices');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(zoomed(page)).toHaveAttribute('aria-label', 'Today, a page of the plan');
    await page.keyboard.press('Escape');
    await expect(zoomed(page)).toHaveCount(0);
    await expect(card(page, 'today'), 'back on the card of the page it was on').toBeFocused();
    // the keys are the page's own while something is typed
    await zoom(page, 'today');
    await composer(page).click();
    await page.keyboard.type('a');
    await page.keyboard.press('ArrowLeft');
    await expect(zoomed(page)).toHaveAttribute('aria-label', 'Today, a page of the plan');
  });

  test('a page zoomed into can be minimized: a chip at the canvas’s foot with its name, the canvas the person’s again; shown again it is as it was, and Esc closes it', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await zoom(page, 'today');
    await page.getByRole('button', { name: 'Minimize the page' }).click();
    const chipOf = page.locator('.s-pm__min');
    await expect(chipOf).toContainText('Today');
    await expect(page.locator('.s-pm__plane')).toBeHidden();
    await expect(page.locator('.s-bc__canvas')).toHaveJSProperty('inert', false);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.s-bc__canvas')!).opacity)).toBe('1');
    await expect(page.locator('.s-bc__hud')).toBeVisible();
    await card(page, 'patients').click();   // the canvas takes a press again
    await expect(page.locator('[data-canvas-pop]')).toContainText('Patients');
    await chipOf.getByRole('button', { name: 'Show the Today page' }).click();
    await expect(page.locator('.s-pm__plane')).toBeVisible();
    await expect(zoomed(page)).toHaveAttribute('aria-label', 'Today, a page of the plan');
    await expect(page.locator('.s-bc__canvas')).toHaveJSProperty('inert', true);
    await page.getByRole('button', { name: 'Minimize the page' }).click();
    await page.keyboard.press('Escape');
    await expect(zoomed(page)).toHaveCount(0);
    await expect(page.locator('.s-bc__canvas')).toHaveJSProperty('inert', false);
  });

  test('with reduced motion the camera does not move: the page is where it ends from the first frame', async ({ page, request }) => {
    await scenario(request);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const stop = await watchCamera(page, 'today');
    await press(page, 'today');
    await expect(zoomed(page)).toHaveAttribute('data-open', '');
    await page.waitForTimeout(350);
    const frames = (await stop()).filter((f) => f.look);
    expect(frames.length, 'the page was seen').toBeGreaterThan(0);
    expect(new Set(frames.map((f) => f.frame.join())).size, 'the frame is drawn in one place').toBe(1);
    expect(new Set(frames.map((f) => f.piece.join())).size, 'and the canvas is never moved').toBe(1);
  });

  test('Technical is as it was: a page opens its module in the spec beside the canvas, and nothing is zoomed into; turning to Technical while zoomed gives the canvas back', async ({ page, request }) => {
    await scenario(request);
    await open(page);
    await zoom(page, 'today');
    await page.keyboard.press('ControlOrMeta+Shift+T');
    await expect(zoomed(page)).toHaveCount(0);
    await expect(page.locator('.s-build-side')).toBeVisible();
    await expect(page.locator('.s-bc__canvas')).toHaveJSProperty('inert', false);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.s-bc__canvas')!).opacity)).toBe('1');
    await card(page, 'patients').click();
    await expect(page.locator('.s-build-side .s-plan-doc .k-specdoc__path')).toHaveAttribute('data-full', /modules\/\d+-patients\.md$/);
    await expect(zoomed(page)).toHaveCount(0);
    await expect(chip(page)).toHaveCount(0);
  });

  test('a website’s page is drawn from its plan alone: its sections as ghosts, what it collects, its home page beside it, and no closer look is asked for', async ({ page, request }) => {
    const errors = consoleErrors(page), asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/spec/closer')) asked.push(r.url()); });
    await scenario(request, 'marrowgrain');
    await openSite(page, 'marrowgrain');
    await zoom(page, 'wholesale', node);
    await expect(page.locator('.s-pg__head h3')).toHaveText('Wholesale');
    await expect(blocks(page)).toHaveCount(3);
    await expect(marks(page)).toHaveCount(0);
    await expect(steps(page)).toHaveCount(0);
    await expect(page.locator('.s-pm__rechead > b')).toHaveText(['Wholesale enquiry']);
    await expect(page.locator('.s-pg__stub')).toHaveText(['Home']);
    await page.waitForTimeout(350);
    const at = await fit(page);
    expect(at.scrolls).toBe(false);
    expect(Math.abs(at.left - at.right)).toBeLessThanOrEqual(2);
    expect(asked).toEqual([]);
    expect(errors).toEqual([]);
  });
});
