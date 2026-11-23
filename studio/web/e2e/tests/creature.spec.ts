import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, consoleErrors, held } from '../fixtures';
import { CINDER, CINDER_HIT, CREATURE, CREATURE_HIT, DRAWN, bodyBox, delayChunks, eyesShow, isShown, shown } from '../creature-kit';
import { ANSWER_PHYSIO, asking, scenario as briefScenario } from '../brief-view-kit';

/**
 * Gather's swap (hooks/use-cinder.ts, hooks/character.ts, creature/): every page starts on Cinder, the 3D creature arrives in a chunk of its own
 * and takes Cinder's place where Cinder was; Cinder is what stays when the creature cannot be drawn. Run in the `creature` project (software
 * WebGL, so the same on every machine). Every other spec runs on Cinder: the fixtures set `localStorage['studio-body'] = 'cinder'` for them.
 */
test.use({ body: 'gather' });
test.describe.configure({ timeout: 60_000 });   // the creature's code is held for seconds in some of these, and each page of it is held again

const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, finished: true, onePlan: true } })).ok()).toBe(true);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(DRAWN);
});
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a held chunk or stream goes now, not into the next test
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

type Box = { x: number; y: number; width: number; height: number };

type At = { x: number; y: number; o: number; h: number; k: number };
/** `page.addInitScript(sampleHit)`: in every animation frame the layer is shown in, `window.__at` gets where the hit box is, how tall, how much of the body is drawn, and its size. */
const sampleHit = () => {
  const w = window as unknown as { __at: { x: number; y: number; o: number; h: number; k: number }[] };
  w.__at = [];
  const tick = () => {
    const layer = document.querySelector('.k-creature-layer'), group = document.querySelector('.k-creature'), hit = document.querySelector('.k-creature__hit');
    if (layer && !layer.hasAttribute('hidden') && group && hit && w.__at.length < 6000) {
      const r = hit.getBoundingClientRect();
      w.__at.push({ x: r.left, y: r.top, o: window.__drawn(group), h: r.height, k: new DOMMatrix(getComputedStyle(group).transform).a });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const hitFrames = (page: Page) => page.evaluate(() => (window as unknown as { __at: At[] }).__at);
const WHOLE = 84;   // the hit box of a whole Gather at full size: 76 px, and 4 px all round (place.ts BODY_PX)
/** The size it is drawn at, and how far down from its top its eyes end at full size (px). */
const sizeOf = (page: Page) => page.evaluate(() => { const g = document.querySelector('.k-creature') as HTMLElement; return { k: new DOMMatrix(getComputedStyle(g).transform).a, peek: +g.getAttribute('data-peek')! }; });

type Probe = { h: number; top: number; above: number; aboveKey: string | null; x: number; y: number; /** The size it is drawn at and its `data-peek` (as `sizeOf`), read in the same frame as the box. */ k: number; peek: number };
/** The hit box when it stands on a map piece that has another piece above it (not the top of its column): its height, its top, the piece above's bottom and `data-key`. */
const onLower = (page: Page) => page.evaluate((): Probe | null => {
  const g = document.querySelector('.k-creature') as HTMLElement, hit = document.querySelector('.k-creature__hit')!.getBoundingClientRect(), pieces = [...document.querySelectorAll('.s-build-map [data-cinder-perch]')].map((e) => ({ e, r: e.getBoundingClientRect() }));
  const on = pieces.find((p) => Math.abs(p.r.top - hit.bottom) <= 3 && hit.left + hit.width / 2 >= p.r.left && hit.left + hit.width / 2 <= p.r.right);
  const up = on && pieces.filter((p) => p !== on && p.r.bottom <= on.r.top + 1 && p.r.left < hit.right && p.r.right > hit.left).sort((a, c) => c.r.bottom - a.r.bottom)[0];
  return up ? { h: hit.height, top: hit.top, above: up.r.bottom, aboveKey: up.e.getAttribute('data-key'), x: hit.left + hit.width / 2, y: hit.top + hit.height / 2, k: new DOMMatrix(getComputedStyle(g).transform).a, peek: +g.getAttribute('data-peek')! } : null;
});
/**
 * Waits until it is at rest on such a piece (the same box at the same size in two looks 250 ms apart: the page works on one piece at a time, about 1.5 s each).
 * Its size comes with its box, from one frame: read a moment later it can be the size it is changing to as the page moves on, which is not the size that box was drawn at.
 */
async function restOnLower(page: Page) {
  let rest = null as Probe | null;
  await expect.poll(async () => {
    const [a, c] = [await onLower(page), (await page.waitForTimeout(250), await onLower(page))];
    rest = a && c && a.top === c.top && a.h === c.h && a.k === c.k ? c : null;
    return !!rest;
  }, { message: 'at rest on a piece below the top of its column', timeout: 60_000, intervals: [50] }).toBe(true);
  return rest!;
}

/** The box stands on the perch: its bottom is within 24 px above the perch's top edge, its middle inside the perch. */
const above = (box: Box | null, perch: Box | null) => {
  if (!box || !perch) return false;
  const gap = perch.y - (box.y + box.height), mid = box.x + box.width / 2;
  return gap >= 0 && gap <= 24 && mid >= perch.x && mid <= perch.x + perch.width;
};
/** Waits until the character's box stands on what `perch` finds (the perch's box is read again each time: the page moves). */
const standsOn = (page: Page, perch: ReturnType<Page['locator']>, hit = CREATURE_HIT, timeout = 10_000) =>
  expect.poll(async () => above(await bodyBox(page, hit), await perch.boundingBox()), { timeout }).toBe(true);

const composer = (page: Page) => page.locator('.k-hstart .k-composer');
/** The workspace's home for the character (workspace-frame.tsx CINDER_HOME). */
const workspaceHome = (page: Page) => page.locator('.k-composer, .s-body > .k-rail .k-rail__foot').first();
/** The page the build is making now. */
const making = (page: Page) => page.locator('.s-fm-node[data-state="firing"]');

/** The Harbour workspace with a build held at 40% (as build-view.spec.ts opens it): one page is firing, the character works on it. */
async function building(page: Page, request: APIRequestContext) {
  await scenario(request, 'BUILDING');
  await page.goto('/p/harbour');
  await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
  await expect(making(page)).toHaveCount(1);
}

/** The creature's code has arrived: its layer is in the page (made hidden; the hook unhides it when nothing has Cinder in its hand). */
const arrived = (page: Page, timeout = 30_000) => expect(page.locator(CREATURE)).toBeAttached({ timeout });

/** Which layers are not hidden and drawn (above 0.05), every 100 ms from the first page load: never two characters seen at once, and Cinder never in another's room. */
async function watchLayers(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __layers: { cinder: boolean; creature: boolean }[] };
    const on = (sel: string, body: string) => { const l = document.querySelector(sel); return !!l && !l.hasAttribute('hidden') && window.__drawn(l.querySelector(body)) > 0.05; };
    w.__layers = [];
    setInterval(() => w.__layers.push({ cinder: on('.k-cinder-layer', '.k-cinder-live'), creature: on('.k-creature-layer', '.k-creature') }), 100);
  });
  return () => page.evaluate(() => (window as unknown as { __layers: { cinder: boolean; creature: boolean }[] }).__layers);
}

/** The most of Cinder's body that was drawn in any animation frame from the first page load (`window.__cinderMax`): 0 is never seen, whatever its layer's state. */
async function watchCinder(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __cinderMax: number };
    w.__cinderMax = 0;
    const tick = () => { w.__cinderMax = Math.max(w.__cinderMax, window.__drawn(document.querySelector('.k-cinder-live'))); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  return () => page.evaluate(() => (window as unknown as { __cinderMax: number }).__cinderMax);
}

/** A page error from now on (a console error is for the tests that say so). */
function pageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

type Run = { cls: string; seconds: number; to: string };
/**
 * The opacity transitions the browser starts from now on, in order: which element (its classes), how long (computed `transition-duration`, in
 * seconds) and where to (the inline end value). Read from `transitionrun`, so no animation frame has to land inside a fade for it to be seen.
 */
async function watchFades(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __runs: Run[] };
    w.__runs = [];
    document.addEventListener('transitionrun', (e) => {
      if (e.propertyName !== 'opacity') return;
      const el = e.target as HTMLElement, cs = getComputedStyle(el), props = cs.transitionProperty.split(', '), i = props.findIndex((p) => p === 'opacity' || p === 'all');
      w.__runs.push({ cls: el.getAttribute('class') ?? '', seconds: parseFloat(cs.transitionDuration.split(', ')[i < 0 ? 0 : i]), to: el.style.opacity });
    }, true);
  });
  return () => page.evaluate(() => (window as unknown as { __runs: Run[] }).__runs);
}
const ran = (runs: Run[], cls: string, to: string) => runs.some((r) => r.cls.split(' ').includes(cls) && r.seconds > 0 && r.to === to);

test.describe('the creature takes over', () => {
  test('Home: Gather takes over', async ({ page }) => {
    await page.goto('/');
    await isShown(page, CREATURE, 30_000);
    await expect(page.locator(CINDER)).toHaveAttribute('hidden', '');
    await standsOn(page, composer(page));
  });

  test('late swap keeps the work: Gather sits on the page being built, and never more than one character is seen', async ({ page, request }) => {
    const delay = await delayChunks(page);
    const layers = await watchLayers(page);
    // where the creature's box and the page being made are in the first frame it is drawn in: a swap that drew it at home and then glided it over would pass the wait below
    await page.addInitScript(() => {
      const w = window as unknown as { __first: { hit: Box; perch: Box | null } | null };
      const box = (r: DOMRect | undefined): Box | null => (r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null);
      w.__first = null;
      const tick = () => {
        const hit = document.querySelector('.k-creature__hit'), group = document.querySelector('.k-creature');
        if (!w.__first && hit && window.__drawn(group) > 0) w.__first = { hit: box(hit.getBoundingClientRect())!, perch: box(document.querySelector('.s-fm-node[data-state="firing"]')?.getBoundingClientRect()) };
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await building(page, request);
    await isShown(page, CREATURE, 30_000);
    expect(delay.held(), 'the creature\'s code was held').toBeGreaterThan(0);
    await expect(page.locator(CINDER)).toHaveAttribute('hidden', '');
    const first = await page.evaluate(() => (window as unknown as { __first: { hit: Box; perch: Box | null } | null }).__first);
    expect(first, 'a first frame it was drawn in').not.toBeNull();
    expect(above(first!.hit, first!.perch), `on the page being made in the first frame it is drawn in (box ${JSON.stringify(first!.hit)}, page ${JSON.stringify(first!.perch)})`).toBe(true);
    await standsOn(page, making(page));
    expect(above(await bodyBox(page), await workspaceHome(page).boundingBox()), 'not on the composer').toBe(false);
    const seen = await layers();
    expect(seen.filter((s) => s.creature && !s.cinder).length, 'sampled on the creature after the swap').toBeGreaterThan(0);
    expect(seen.filter((s) => s.cinder), 'samples with Cinder seen (this is not Cinder\'s room: it never stands in)').toEqual([]);
  });

  test('the stand-in is not drawn and takes no pointer: while the creature loads, a press where Cinder sits does not press it, then the creature shows', async ({ page, request }) => {
    const delay = await delayChunks(page);
    await building(page, request);
    await expect.poll(() => delay.held(), { timeout: 15_000 }).toBeGreaterThan(0);
    // Cinder is on the page being made, at rest (the workspace remounts as it loads, and Cinder walks to its work), and not drawn
    await expect.poll(() => page.evaluate(() => { const s = window.Kiln.cinder.live().state(); return s.mode === 'rest' && s.shown && !!(s.perch as Element | null)?.matches('.s-fm-node[data-state="firing"]'); }), { timeout: 15_000 }).toBe(true);
    await expect(page.locator(CINDER)).toHaveCSS('opacity', '0');
    expect(await shown(page, CINDER), 'Cinder is not drawn').toBe(false);
    const hit = (await bodyBox(page, CINDER_HIT))!, x = hit.x + hit.width / 2, y = hit.y + hit.height / 2;
    expect(await page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest('.k-cinder-live__hit'), [x, y]), 'its hit target is not what is under the pointer').toBe(false);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.Kiln.cinder.live().state().pressed), 'Cinder is not pressed').toBe(false);
    await page.mouse.up();
    expect(delay.held(), 'the creature\'s code was held until now').toBeGreaterThan(0);
    expect(await shown(page, CREATURE), 'no creature yet: it is still loading').toBe(false);
    await isShown(page, CREATURE, 30_000);
    expect(await shown(page, CINDER), 'Cinder is never drawn').toBe(false);
  });

  test('Cinder chosen in another tab while the creature loads: Cinder shows and is grabbable, and the creature does not take over', async ({ page, context }) => {
    const delay = await delayChunks(page);
    await page.goto('/');
    await expect.poll(() => delay.held(), { timeout: 20_000 }).toBeGreaterThan(0);
    await expect(page.locator(CINDER)).toHaveCSS('opacity', '0');   // Gather's room: the stand-in is not drawn
    const other = await context.newPage();
    await other.goto('/robots.txt');   // the same origin, so the same storage
    await other.evaluate(() => localStorage.setItem('studio-body', 'cinder'));   // Cinder is the older switch now: a stored `studio-character = cinder` reads as Gather
    await expect(page.locator(CINDER)).toHaveCSS('opacity', '1');
    await isShown(page, CINDER);
    const hit = (await bodyBox(page, CINDER_HIT))!;
    expect(await page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest('.k-cinder-live__hit'), [hit.x + hit.width / 2, hit.y + hit.height / 2]), 'its hit target takes the pointer').toBe(true);
    await arrived(page);   // the creature's code arrives, and finds Cinder chosen
    await page.waitForTimeout(1000);   // a swap would have come in this time
    expect(await shown(page, CINDER), 'Cinder is still shown').toBe(true);
    await expect(page.locator(`${CREATURE}:not([hidden])`)).toHaveCount(0);
    expect(delay.held(), 'the creature\'s code was held').toBeGreaterThan(0);
  });

  test('reduced motion: the creature fades in (Cinder is never drawn), and it fades between places, never crossing the page', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const fades = await watchFades(page);
    const cinderMax = await watchCinder(page);
    await page.addInitScript(sampleHit);
    // a build that plays on: the character works on the page being written and goes to the next one when it is made, a trip
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', onePlan: true, play: true } })).ok()).toBe(true);
    await page.goto('/p/harbour');
    await isShown(page, CREATURE, 30_000);
    // (a) the creature fades in, and Cinder was never drawn
    expect(ran(await fades(), 'k-creature', '1'), 'an opacity transition to 1 ran on the creature at the swap').toBe(true);
    expect(await cinderMax(), 'the most of Cinder drawn in any frame').toBe(0);
    // (b) the trip to the next page: it fades out where it is and in at the new place (opacity to 0, then to 1) ...
    await expect.poll(async () => {
      const rs = (await fades()).filter((r) => r.cls.split(' ').includes('k-creature')), first = rs.findIndex((r) => r.to === '1');
      const out = rs.findIndex((r, i) => i > first && r.to === '0');
      return first >= 0 && out > first && rs.some((r, i) => i > out && r.to === '1');
    }, { message: 'the creature faded out and in again for a trip', timeout: 60_000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => { const a = (window as unknown as { __at: { o: number }[] }).__at; return a.length > 30 && a.slice(-20).every((s) => s.o >= 0.999); }), { timeout: 10_000 }).toBe(true);
    const at = await page.evaluate(() => (window as unknown as { __at: { x: number; y: number; o: number }[] }).__at);
    // ... and every frame it was drawn in is at a place it rested at: where it was, or where it went, never on the way (a glide is drawn at a different place each frame)
    const places: { x: number; y: number }[] = [];
    for (let i = 0, from = 0; i <= at.length; i++) {
      if (i < at.length && Math.hypot(at[i].x - at[i - 1 < 0 ? 0 : i - 1].x, at[i].y - at[i - 1 < 0 ? 0 : i - 1].y) <= 2) continue;
      if (i - from >= 4) places.push(at[from + Math.floor((i - from) / 2)]);   // 4 frames running in one spot: it rested there
      from = i;
    }
    const seen = at.filter((s) => s.o > 0.1);
    expect(seen.length, 'frames it was drawn in').toBeGreaterThan(30);
    expect(Math.hypot(seen[seen.length - 1].x - seen[0].x, seen[seen.length - 1].y - seen[0].y), 'it went to another place (px)').toBeGreaterThan(50);
    const between = seen.filter((s) => places.every((p) => Math.hypot(s.x - p.x, s.y - p.y) > 8));
    expect(between, `frames it was drawn in away from every place it rested at (${places.length} places: ${places.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ')})`).toEqual([]);
    // ... and it is never carried more than 40 px between two frames while it is drawn above 0.5: a long move is a fade out, a put and a fade in
    const jumps = at.slice(1).flatMap((s, i) => (s.o > 0.5 && at[i].o > 0.5 ? [Math.hypot(s.x - at[i].x, s.y - at[i].y)] : []));
    expect(Math.max(0, ...jumps), 'the largest move between two frames it was drawn above 0.5 in (px)').toBeLessThanOrEqual(40);
  });

  test('reduced motion: a second work inside a fade ends on the second place, and the first fade does not take it back', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/dev/creature');   // the playground drives the creature itself (window.creature): work() on its map pieces
    await isShown(page, CREATURE, 30_000);
    type Gather = { work(el: Element): Promise<boolean>; state(): { perch: Element | null; work: Element | null } };
    const piece = (n: number) => page.locator(`[data-lab="piece-${n}"]`);
    const onPiece = (n: number) => page.evaluate((sel) => {
      const s = (window as unknown as { creature: Gather }).creature.state();
      return !!s.perch?.matches(sel) && !!s.work?.matches(sel);
    }, `[data-lab="piece-${n}"]`);
    // at rest on piece 1, so that a trip to another place is a fade
    await page.evaluate(() => { const q = document.querySelector('[data-lab="piece-1"]')!; void (window as unknown as { creature: Gather }).creature.work(q); });
    await standsOn(page, piece(1), CREATURE_HIT, 30_000);
    await isShown(page, CREATURE);   // faded in again: the next work is a fade, not the first sit
    // a fade toward piece 2 (180 ms), and 60 ms in, work on piece 3: the first fade's end must not put it on piece 2
    await page.evaluate(() => {
      const c = (window as unknown as { creature: Gather }).creature, q = (n: number) => document.querySelector(`[data-lab="piece-${n}"]`)!;
      void c.work(q(2));
      setTimeout(() => void c.work(q(3)), 60);
    });
    await standsOn(page, piece(3));
    await page.waitForTimeout(400);   // past the end of the first fade
    expect(above(await bodyBox(page), await piece(3).boundingBox()), 'still on piece 3').toBe(true);
    expect(await onPiece(3), 'its perch and its work are piece 3').toBe(true);
  });

  test('Gather fades in, and Cinder is never drawn while it loads', async ({ page }) => {
    const fades = await watchFades(page);
    const cinderMax = await watchCinder(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __fade: { k: number; c: number }[] };
      let go = false;
      w.__fade = [];
      // the frames are for the one thing a sparse set cannot get wrong: both bodies above 0.5 in one frame
      const tick = () => {
        const layer = document.querySelector('.k-creature-layer'), group = document.querySelector('.k-creature'), wrap = document.querySelector('.k-cinder-live');
        // the layer is seen unhidden in one frame and read from the next: a read in the frame it is shown would be the first style the layer ever has
        if (go && group && wrap && !(w.__fade.length > 10 && w.__fade[w.__fade.length - 11].c >= 0.999)) w.__fade.push({ k: window.__drawn(wrap), c: window.__drawn(group) });   // until it has been drawn for 10 frames
        if (layer && !layer.hasAttribute('hidden')) go = true;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto('/');
    await isShown(page, CREATURE, 30_000);
    await expect.poll(() => page.evaluate(() => { const f = (window as unknown as { __fade: { c: number }[] }).__fade; return f.length > 10 && f[f.length - 11].c >= 0.999; }), { timeout: 20_000 }).toBe(true);
    const f = await page.evaluate(() => (window as unknown as { __fade: { k: number; c: number }[] }).__fade), runs = await fades();
    // the creature's own fade ran (to 1); Cinder was held at 0 and has nothing to fade out
    expect(ran(runs, 'k-creature', '1'), `an opacity transition to 1 ran on the creature (runs: ${JSON.stringify(runs)})`).toBe(true);
    expect(f.findIndex((s) => s.c >= 0.999), 'the creature reaches 1').toBeGreaterThan(-1);
    expect(f.filter((s) => s.k > 0.5 && s.c > 0.5), 'samples with both above 0.5').toEqual([]);
    expect(await cinderMax(), 'the most of Cinder drawn in any frame, from the first one').toBe(0);
  });

  test('route change: the creature goes with the person to the next page, still one layer', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/');
    await isShown(page, CREATURE, 30_000);
    await page.locator('a.k-ptile').filter({ hasText: 'Harbour Clinics' }).first().click();
    await expect(page).toHaveURL(/\/p\/harbour/);
    await expect.poll(async () => [await shown(page, CINDER), await shown(page, CREATURE)], { timeout: 2000 }).toEqual([false, true]);
    await standsOn(page, workspaceHome(page), CREATURE_HIT, 2000);
  });

  test('leaving for a page with no character: it fades out, never a cut', async ({ page }) => {
    const fades = await watchFades(page);
    await page.goto('/');
    await isShown(page, CREATURE, 30_000);
    const before = (await fades()).length;
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();   // a page that does not use the character: its layer is hidden
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.locator(CREATURE)).toHaveAttribute('hidden', '');
    const runs = (await fades()).slice(before);
    expect(runs.some((r) => r.cls.split(' ').includes('k-creature-layer') && r.seconds > 0), `an opacity transition ran on the creature's layer as it was hidden (runs: ${JSON.stringify(runs)})`).toBe(true);
    await expect(page.locator(CREATURE)).toBeHidden();   // and when it is over, nothing of it is left to catch a click
  });

  test('static marks step aside: no Cinder drawn in the ErrorCard while the creature is the live character', async ({ page, request }) => {
    await scenario(request, 'FAILED');
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.k-err')).toBeVisible();
    await isShown(page, CREATURE, 30_000);
    await expect(page.locator('.k-err .k-cinder')).toHaveCount(0);
  });
});

test.describe('a perch in a scroller', () => {
  /** The Follow switch in the Build head, as a screen reader gets it. */
  const followSwitch = (page: Page) => page.getByRole('switch', { name: /Follow the work/ });
  const KEY = 'studio.workspace.follow-work';
  const MAP_PIECE = '.s-fm-node[data-state="firing"]';
  /** The piece being made is in view with room above it, in the map that scrolls. */
  const inView = (page: Page) => page.evaluate((sel) => {
    const m = document.querySelector('.s-fm')!.getBoundingClientRect(), p = document.querySelector(sel)!.getBoundingClientRect();
    return p.top >= m.top + 36 && p.bottom <= m.bottom;
  }, MAP_PIECE);

  test('scrolled away by the person: the view stops following, a line says where the piece is and the character stands on it; scrolled back it stays stopped (the switch reads Paused) until Show', async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 500 });   // the map scrolls (at 900 it does not)
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true, at: 45 } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(making(page)).toHaveCount(1);   // Patients, low in the map
    await isShown(page, CREATURE, 30_000);
    await page.mouse.move(2, 2);
    await standsOn(page, making(page));
    const map = page.locator('.s-fm');   // the scroller the pieces are in
    const line = page.locator('.s-line[data-on]');
    const scrollTo = (top: number) => map.evaluate((el, t) => { el.scrollTop = t; }, top);
    /** Its hit box takes the click at its middle: a body that is not drawn must not sit over the top bar and eat clicks. */
    const catches = () => page.evaluate(() => {
      const r = document.querySelector('.k-creature__hit')!.getBoundingClientRect();
      return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.k-creature__hit');
    });
    expect(await catches(), 'its hit box catches the click while it stands there').toBe(true);
    await expect(followSwitch(page), 'following is on by default').toHaveAttribute('aria-checked', 'true');
    // the person's hand on the map (a wheel) stops following: the window gets shorter and the piece is below the fold, and the map stays where it was
    await map.hover();
    await page.mouse.wheel(0, 1);
    await page.waitForTimeout(400);   // the wheel's own scroll is done
    const held = await map.evaluate((el) => el.scrollTop);
    await page.setViewportSize({ width: 1440, height: 300 });
    await expect(line, 'the line says what is made and where').toContainText('Building Patients');
    await expect(line).toHaveAttribute('data-edge', 'below');
    expect(await map.evaluate((el) => el.scrollTop), 'the map did not move').toBe(held);
    await standsOn(page, line);   // the character is on the line, at the edge, and not over text or a control
    expect(await catches(), 'its hit box catches the click while it stands there').toBe(true);
    await expect(followSwitch(page), 'the switch says it paused').toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.k-deviceframe__switch-label', { hasText: 'Paused' })).toBeVisible();
    await scrollTo(300);   // the person scrolls the work back into view: the line goes, the character is on the piece, and following does not come back
    await expect(line).toHaveCount(0);
    await standsOn(page, making(page));
    await expect(followSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await scrollTo(1e5);   // and out at the top: still paused, so the line is at the top edge, and the map stays there
    await expect(line).toHaveAttribute('data-edge', 'above');   // (in a window this short there is no room over the line: the character shows what fits, and no more)
    await page.waitForTimeout(1500);
    expect(await map.evaluate((el) => el.scrollTop), 'the map is not taken back to the work').toBe(await map.evaluate((el) => el.scrollHeight - el.clientHeight));
    await scrollTo(300);
    await expect(line).toHaveCount(0);
    await standsOn(page, making(page));
    await expect(followSwitch(page), 'still paused: scrolling the work back into view is not asking for it').toHaveAttribute('aria-checked', 'false');
    // Show brings it back, and glides there
    await scrollTo(1e5);
    await expect(line).toHaveAttribute('data-edge', 'above');
    await line.click();
    await expect.poll(() => inView(page), { message: 'the map glides to the piece', timeout: 10_000 }).toBe(true);
    await expect(followSwitch(page), 'following is back').toHaveAttribute('aria-checked', 'true');
    await expect(line).toHaveCount(0);
    await scrollTo(1e5);   // and it follows again: out of view, the map goes back to the piece with no hand on it
    await expect.poll(() => inView(page), { message: 'it follows again', timeout: 10_000 }).toBe(true);
  });

  test('following: the map glides to the piece that is out of view, so the character lands on it', async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 400 });
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true, at: 45 } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(making(page)).toHaveCount(1);
    await isShown(page, CREATURE, 30_000);
    await page.mouse.move(2, 2);
    const map = page.locator('.s-fm');
    await standsOn(page, making(page));
    const inView = () => page.evaluate(() => {
      const m = document.querySelector('.s-fm')!.getBoundingClientRect(), p = document.querySelector('.s-fm-node[data-state="firing"]')!.getBoundingClientRect();
      return p.top >= m.top + 36 && p.bottom <= m.bottom;
    });
    expect(await inView(), 'the piece being made is in view, with room above it, with nothing done by anyone').toBe(true);
    expect(await map.evaluate((el) => el.scrollTop), 'the map moved to it').toBeGreaterThan(0);
  });

  test('a pause stays through the next run (a new job, a new run), and the switch pressed from it follows again', async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 400 });
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true, at: 45 } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(making(page)).toHaveCount(1);
    await isShown(page, CREATURE, 30_000);
    const map = page.locator('.s-fm'), line = page.locator('.s-line[data-on]');
    await expect.poll(() => inView(page), { timeout: 10_000 }).toBe(true);
    await map.hover();
    await page.mouse.wheel(0, 1);   // paused by the person's hand
    await expect(followSwitch(page)).toHaveAttribute('aria-checked', 'false');
    // the page the person is on is the first run's: Patients is in view. The map is scrolled to its end, where the first pages of the next run are out of view
    const end = await map.evaluate((el) => { el.scrollTop = 1e5; return el.scrollTop; });
    expect(end, 'the map scrolls').toBeGreaterThan(100);
    // the build is stopped and made again: a new job with a new id (a `_scenario` posted again brings the same ids back, and the page goes on with the same run)
    const was = ((await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { id: string; kind: string }[]).find((j) => j.kind === 'BUILD')!.id;
    expect((await request.post(`${MOCK}/jobs/${was}/cancel`)).ok()).toBe(true);
    const again = await request.post(`${MOCK}/jobs/${was}/retry`);
    expect(again.status()).toBe(201);
    expect(((await again.json()) as { id: string }).id, 'a new job').not.toBe(was);
    // proof the new run is making its first page: the line names a page that is not Patients, above the map's view
    await expect(line, 'the new run is under way and its piece is out of view').toContainText(/Building (?!Patients)\S/, { timeout: 30_000 });
    await expect(line).toHaveAttribute('data-edge', 'above');
    expect(await map.evaluate((el) => el.scrollTop), 'the new run does not take the map back').toBe(end);
    await expect(followSwitch(page), 'and the pause is still the person’s').toHaveAttribute('aria-checked', 'false');
    await followSwitch(page).click();   // the switch: following is on again, and the map goes to the piece
    await expect(followSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => inView(page), { message: 'the map glides to the piece', timeout: 10_000 }).toBe(true);
  });

  test('a pause stays through the next run on a lane that is still counting what the last run made out of view', async ({ page, request }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 400 });
    // the build plays live from 36 s into its run: Patients (33.5 s to 49 s) is being made, and is made a few seconds after the page is up
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true, play: true, from: 36 } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(making(page)).toHaveAttribute('data-node', 'patients');
    const map = page.locator('.s-fm'), line = page.locator('.s-line[data-on]');
    await expect.poll(() => inView(page), { timeout: 10_000 }).toBe(true);
    await map.hover();
    await page.mouse.wheel(0, 1);   // paused by the person's hand
    await expect(followSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await map.evaluate((el) => { el.scrollTop = 0; });   // Patients is below the fold
    await expect(line, 'Patients is made while the person is not looking: the line counts it').toContainText('1 page built', { timeout: 30_000 });
    // the build is stopped and made again while the line still counts: the lane is the same one, and the next run is told to it
    const was = ((await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { id: string; kind: string }[]).find((j) => j.kind === 'BUILD')!.id;
    expect((await request.post(`${MOCK}/jobs/${was}/cancel`)).ok()).toBe(true);
    expect((await request.post(`${MOCK}/jobs/${was}/retry`)).status()).toBe(201);
    await expect(making(page), 'the new run is making its first page').toHaveAttribute('data-node', 'today', { timeout: 30_000 });
    // a wrong glide starts on the tick that sees the new run and moves the map on the frames after it: the paused line naming Today is drawn by that same tick (a glide would be under way by now)
    await expect(line, 'the line is the new run\'s, with its first page out of view').toContainText(/Building Today/, { timeout: 10_000 });
    expect(await map.evaluate((el) => el.scrollTop), 'the map stayed where it was (the wheel\'s own 1 px may still have been running)').toBeLessThanOrEqual(2);
    await expect(followSwitch(page), 'and the pause is still the person’s').toHaveAttribute('aria-checked', 'false');
  });

  test('the switch off: the map does not move during the run, the line still says where the piece is, and the choice is remembered after a reload', async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 400 });
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true, at: 45 } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(making(page)).toHaveCount(1);
    const sw = followSwitch(page), map = page.locator('.s-fm'), line = page.locator('.s-line[data-on]');
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe('0');
    await expect(page.locator('.k-deviceframe__switch-label', { hasText: 'Paused' }), 'off is not paused').toHaveCount(0);
    await map.evaluate((el) => { el.scrollTop = 0; });
    await expect(line, 'the line says where it is').toContainText('Building Patients');
    await page.reload();   // a whole run, from its start, with the switch off
    await expect(making(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(followSwitch(page), 'remembered').toHaveAttribute('aria-checked', 'false');
    await expect(line).toContainText('Building Patients');
    await isShown(page, CREATURE, 30_000);
    await page.waitForTimeout(2000);
    expect(await map.evaluate((el) => el.scrollTop), 'the map never moved').toBe(0);
    // Show is a look at the work, and does not turn following on
    await line.click();
    await expect.poll(() => inView(page), { message: 'Show glides to the piece', timeout: 10_000 }).toBe(true);
    await expect(followSwitch(page)).toHaveAttribute('aria-checked', 'false');
    // and that was all it did: scrolled away again (once the glide has ended: it runs to its end whatever is done to the map), the line is back and the map stays where it is
    await expect.poll(async () => { const was = await map.evaluate((el) => el.scrollTop); await page.waitForTimeout(250); return was === (await map.evaluate((el) => el.scrollTop)); }, { message: 'the glide has ended' }).toBe(true);
    await map.evaluate((el) => { el.scrollTop = 0; });
    await expect(line, 'the line says where the work is again').toContainText('Building Patients');
    await page.waitForTimeout(1500);
    expect(await map.evaluate((el) => el.scrollTop), 'Show was one look: nothing follows').toBe(0);
    // the switch on: following is back
    await followSwitch(page).click();
    await expect(followSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => inView(page), { message: 'it follows again', timeout: 10_000 }).toBe(true);
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe('1');
  });

  test('Tab stepping while pointing scrolls the pane for the person: following does not take it back once aiming ends', async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 400 });
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true, at: 45 } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(making(page)).toHaveCount(1);
    await isShown(page, CREATURE, 30_000);
    const map = page.locator('.s-fm');
    await expect.poll(() => inView(page), { timeout: 10_000 }).toBe(true);
    await page.mouse.move(2, 2);
    await page.keyboard.press('.');   // aiming
    await expect(page.locator('html')).toHaveAttribute('data-aiming', '');
    const before = await map.evaluate((el) => el.scrollTop);
    // Tab steps through the pieces of the screen in order, and brings each into view: the first ones are above the work
    for (let i = 0; i < 40 && (await map.evaluate((el) => el.scrollTop)) === before; i++) await page.keyboard.press('Tab');
    const stepped = await map.evaluate((el) => el.scrollTop);
    expect(stepped, 'a piece higher in the map was brought into view').not.toBe(before);
    await page.keyboard.press('Escape');   // aiming ends
    await expect(page.locator('html')).not.toHaveAttribute('data-aiming', '');
    await expect(followSwitch(page), 'following is paused').toHaveAttribute('aria-checked', 'false');
    await page.waitForTimeout(1500);   // (the ticks that would glide back)
    expect(await map.evaluate((el) => el.scrollTop), 'the map is where the person put it').toBe(stepped);
  });

  test('a focus a script moves after a key (Esc closing a page zoomed into) is not the person’s hand: following stays on; a Tab into the map is one', async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 500 });
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPECCING', onePlan: true, play: true } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-build-state[data-state="running"]')).toBeVisible();
    await expect(page.locator('.s-fm [data-rec][data-state="planned"]').first(), 'the run has made something: its pieces are being followed').toBeVisible();
    await expect(followSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await page.locator('.s-fm [data-node="appointments"]').click();
    await expect(page.locator('.s-pm')).toHaveAttribute('data-open', '');
    await page.keyboard.press('Escape');   // the zoom closes, and its code gives the focus back to the page's piece in the map
    await expect(page.locator('.s-pm')).toHaveCount(0);
    expect(await page.evaluate(() => !!document.activeElement?.closest('.s-fm')), 'the focus went back into the map').toBe(true);
    await page.waitForTimeout(1000);   // (the person's hand would show at once)
    await expect(followSwitch(page), 'a focus after Esc is not a pause').toHaveAttribute('aria-checked', 'true');
    // the same map: a Tab into it is the person's (the run may have ended by then: then there is nothing to pause, and the test says so)
    await expect.poll(async () => { await page.keyboard.press('Tab'); return followSwitch(page).getAttribute('aria-checked'); }, { message: 'a Tab is a hand', timeout: 20_000, intervals: [300] }).toBe('false');
  });

  let closing: { close(): Promise<void> } | null = null;   // a turn a test holds open
  test.afterEach(async () => { await closing?.close(); closing = null; });
  for (const head of ['plan', 'build', 'brief'] as const) {
    test(`${head === 'plan' ? 'the Build head, while its plan leads, has' : `the ${head} head has`} the Follow switch: on, named "Follow the work", and "Paused" after the person's hand`, async ({ page, request }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1440, height: 500 });
      const sw = followSwitch(page), headBar = page.locator('.k-briefpanel__head');
      // the brief's turn is held open (closed by the hook below): a wheel is a hand only while Studio writes, and a patch and the turn's end sent in one response leave
      // no time for one (it was read in the moment between the two being drawn: there on `next dev`, half the time not on a production build)
      const turn = head === 'brief' ? await held([{ type: 'brief.patch', ...ANSWER_PHYSIO }]) : null;
      closing = turn;
      if (head === 'brief') {
        await briefScenario(request, 'DRAFTING');
        await asking(page, request, { answered: 7, stream: turn!.url });
        await page.goto('/p/harbour?view=brief');
        await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible();
      } else if (head === 'plan') {
        expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPECCING', onePlan: true, play: true } })).ok()).toBe(true);
        await page.goto('/p/harbour?view=build');
        await expect(page.locator('.s-build-state[data-state="running"]')).toBeVisible();
      } else {
        expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', finished: true, onePlan: true, at: 45 } })).ok()).toBe(true);
        await page.goto('/p/harbour?view=build');
        await expect(making(page)).toHaveCount(1, { timeout: 15_000 });   // (the machine may be busy)
      }
      await expect(sw).toHaveAttribute('aria-checked', 'true');
      await expect(headBar.getByText('Follow', { exact: true })).toBeVisible();
      await expect(sw).toHaveAccessibleName('Follow the work');
      if (head === 'brief') {
        await page.keyboard.press('1');   // the answer: Studio writes a sentence, and the brief's body is where it is told (a wheel over it, as a hand does)
        await expect.poll(async () => { await page.evaluate(() => document.querySelector('.s-brief-body')?.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, bubbles: true }))); return sw.getAttribute('aria-checked'); }, { timeout: 20_000, intervals: [50] }).toBe('false');
      } else {
        await page.locator('.s-fm').hover();
        // a pane follows from the first piece it is told (the hand is read from then on)
        await expect.poll(async () => { await page.mouse.wheel(0, 1); return sw.getAttribute('aria-checked'); }, { timeout: 20_000, intervals: [250] }).toBe('false');
      }
      await expect(headBar.getByText('Paused', { exact: true })).toBeVisible();
      await expect(sw).toHaveAccessibleName('Follow the work, paused');
      await sw.click();
      await expect(sw, 'one press from on').toHaveAttribute('aria-checked', 'true');
    });
  }

  /** The Brief while Studio writes a sentence: the answer is sent, its stream is held open (the run goes on until `turn.close()`), and the body and the map both scroll. */
  async function writingBrief(page: Page, request: APIRequestContext) {
    await page.setViewportSize({ width: 1440, height: 420 });
    await briefScenario(request, 'DRAFTING');
    const turn = await held([{ type: 'brief.patch', ...ANSWER_PHYSIO }]);
    await asking(page, request, { answered: 7, stream: turn.url });
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible();
    await page.keyboard.press('1');
    return turn;
  }
  const wheelBody = (page: Page) => page.evaluate(() => document.querySelector('.s-brief-body')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, bubbles: true })));
  const bodyTop = (page: Page) => page.evaluate(() => document.querySelector('.s-brief-body')!.scrollTop);

  test('a click in the brief’s margin during the run pauses nothing, even while Studio’s own glide scrolls the body under the press', async ({ page, request }) => {
    test.setTimeout(120_000);
    const turn = await writingBrief(page, request);
    try {
      const sw = followSwitch(page), body = (await page.locator('.s-brief-body').boundingBox())!;
      const margin = { x: body.x + 8, y: body.y + body.height / 2 };   // the body's own padding: a press there is on the scroller itself, not on anything in it
      expect(await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement).className, [margin.x, margin.y]), 'the point is the scroller’s own blank').toContain('s-brief-body');
      await expect.poll(() => bodyTop(page), { message: 'the body glides to the sentence being written', timeout: 20_000, intervals: [20] }).toBeGreaterThan(30);
      await page.mouse.move(margin.x, margin.y);
      await page.mouse.down();   // held while the glide runs
      const at = await bodyTop(page);
      await page.waitForTimeout(150);
      expect(await bodyTop(page), 'the glide went on under the press (it is Studio’s scroll, not the person’s)').toBeGreaterThan(at);
      await page.mouse.up();
      await expect(sw, 'a press in the margin with Studio’s own scroll under it is not a pause').toHaveAttribute('aria-checked', 'true');
      for (let i = 0; i < 4; i++) { await page.mouse.click(margin.x, margin.y); await page.waitForTimeout(100); }
      await expect(sw, 'a click in the margin is not a pause').toHaveAttribute('aria-checked', 'true');
      await wheelBody(page);   // the lane is really there: a wheel is a hand on it
      await expect(sw).toHaveAttribute('aria-checked', 'false');
    } finally {
      await turn.close();
    }
  });

  test('a press on the brief body itself and a scroll while the button is down is the person’s (a drag of its scrollbar); the tip says "Paused by you"', async ({ page, request }) => {
    test.setTimeout(120_000);
    const turn = await writingBrief(page, request);
    try {
      const sw = followSwitch(page), body = (await page.locator('.s-brief-body').boundingBox())!;
      const margin = { x: body.x + 8, y: body.y + body.height / 2 };
      await expect.poll(() => bodyTop(page), { timeout: 20_000, intervals: [20] }).toBeGreaterThan(30);   // the lane exists: the body is gliding
      await expect.poll(async () => (await bodyTop(page)) - (await (page.waitForTimeout(250), bodyTop(page))), { message: 'the glide has ended', timeout: 10_000 }).toBe(0);
      await expect(sw).toHaveAttribute('aria-checked', 'true');
      const nudge = () => page.evaluate(() => { const b = document.querySelector('.s-brief-body')!; b.scrollTop = b.scrollTop > 40 ? 0 : 60; });
      await page.mouse.move(margin.x, margin.y);
      await page.mouse.down(); await page.mouse.up();
      await nudge();   // the button is up: a scroll after it is not read as a hand
      await page.waitForTimeout(300);
      await expect(sw, 'a scroll after the press was let go is not a hand').toHaveAttribute('aria-checked', 'true');
      await page.mouse.down();
      await nudge();   // the scrollbar dragged: the scroll comes with the button down
      await expect(sw, 'a scroll with the button down on the scroller is a hand').toHaveAttribute('aria-checked', 'false');
      await page.mouse.up();
      await expect(sw).toHaveAccessibleName('Follow the work, paused');
      await expect(sw).toHaveAttribute('data-tip', 'Paused by you. Press to follow again');
    } finally {
      await turn.close();
    }
  });

  test('a click in the brief’s margin, then PageDown: the browser scrolls the body for the person, and that is a hand', async ({ page, request }) => {
    test.setTimeout(120_000);
    const turn = await writingBrief(page, request);
    try {
      const sw = followSwitch(page), body = (await page.locator('.s-brief-body').boundingBox())!;
      const margin = { x: body.x + 8, y: body.y + body.height / 2 };
      await expect.poll(() => bodyTop(page), { message: 'the lane exists: the body glides to the sentence', timeout: 20_000, intervals: [20] }).toBeGreaterThan(30);
      await expect.poll(async () => (await bodyTop(page)) - (await (page.waitForTimeout(250), bodyTop(page))), { message: 'the glide has ended', timeout: 10_000 }).toBe(0);
      await page.keyboard.press('PageDown');   // no press on the body yet: the key is not aimed at it
      await page.waitForTimeout(300);
      await expect(sw, 'a key before any press on the body is not a hand').toHaveAttribute('aria-checked', 'true');
      await page.mouse.click(margin.x, margin.y);
      await expect(sw, 'the click alone is not a hand').toHaveAttribute('aria-checked', 'true');
      await page.keyboard.press('PageDown');   // the focus is on nothing, so the browser sends it to the scroller last pressed
      await expect(sw).toHaveAttribute('aria-checked', 'false');
      await expect(page.locator('.k-deviceframe__switch-label', { hasText: 'Paused' })).toBeVisible();
    } finally {
      await turn.close();
    }
  });

  test('Show on the brief body’s line lets go of the map beside it too: the switch reads Follow again', async ({ page, request }) => {
    test.setTimeout(120_000);
    const turn = await writingBrief(page, request);
    try {
      const sw = followSwitch(page), lines = page.locator('.s-line[data-on]');
      // the person’s wheel is on the body and on the map, and each is off the piece being written (the body at its top, the map where the screen is not): each has its line, and a line stands only where following is paused
      await expect.poll(async () => {
        await page.evaluate(() => {
          document.querySelectorAll('.s-brief-body, .s-brief-map .s-fm').forEach((e) => e.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, bubbles: true })));
          (document.querySelector('.s-brief-body') as HTMLElement).scrollTop = 0;
          const m = document.querySelector('.s-brief-map .s-fm') as HTMLElement, n = m.querySelector('[data-node="my-day"]');
          if (n) { const r = n.getBoundingClientRect(), v = m.getBoundingClientRect(); if (r.top >= v.top + 30 && r.top <= v.bottom - 24) m.scrollTop = m.scrollTop > (m.scrollHeight - m.clientHeight) / 2 ? 0 : m.scrollHeight; }
        });
        return lines.count();
      }, { message: 'the body and the map each have a line', timeout: 20_000, intervals: [100] }).toBe(2);
      await expect(sw).toHaveAttribute('aria-checked', 'false');
      const xs = await Promise.all([0, 1].map(async (i) => (await lines.nth(i).boundingBox())!.x));
      await lines.nth(xs[0] < xs[1] ? 0 : 1).click();   // the body is the left pane: Show on its line
      await expect(sw, 'Show lets go of the whole pane: the map’s pause too').toHaveAttribute('aria-checked', 'true');
      await expect(page.locator('.k-deviceframe__switch-label', { hasText: 'Paused' })).toHaveCount(0);
    } finally {
      await turn.close();
    }
  });
});

test.describe('Gather peeks', () => {
  test('peeks: with little room above its perch it stands behind the edge (smaller where its eyes would not show), whole when carried, behind it again when let go', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.k-approval').filter({ hasText: /The plan is ready/ })).toBeVisible();
    await isShown(page, CREATURE, 30_000);
    await page.mouse.move(2, 2);
    const perch = page.locator('.k-composer').first(), again = page.getByRole('button', { name: 'Try another look' });
    const height = async () => (await bodyBox(page))?.height ?? 0;
    /** Behind the composer's edge: its hit box ends there, and is short of a whole body. */
    const sunk = async () => { const [b, p] = [await bodyBox(page), await perch.boundingBox()]; return !!b && !!p && Math.abs(b.y + b.height - p.y) <= 2 && b.height < WHOLE - 10 && b.x + b.width / 2 >= p.x && b.x + b.width / 2 <= p.x + p.width; };
    await expect.poll(sunk, { message: 'sunk behind the composer\'s edge', timeout: 15_000 }).toBe(true);
    const [b, t] = [(await bodyBox(page))!, (await again.boundingBox())!];
    const full = await sizeOf(page);
    expect(full.k, 'full size where its eyes show at full size').toBe(1);
    expect(eyesShow(b.height, full.k, full.peek), `its eyes show (hit box ${b.height} px, peek ${full.peek})`).toBe(true);
    expect(b.x < t.x + t.width && b.x + b.width > t.x && b.y < t.y + t.height && b.y + b.height > t.y, `Gather's hit box ${JSON.stringify(b)} is over "Try another look" ${JSON.stringify(t)}`).toBe(false);
    // a press alone leaves it where it is; carried, it is whole, at full size
    await page.mouse.move(b.x + b.width / 2, b.y + b.height - 10);
    await page.mouse.down();
    await page.waitForTimeout(600);
    expect(await sunk(), 'still behind the edge under a press').toBe(true);
    await page.mouse.move(b.x + b.width / 2 + 30, b.y - 60, { steps: 6 });
    await expect.poll(() => page.evaluate(() => (document.querySelector('.k-creature__hit') as HTMLElement).hasAttribute('data-pressed'))).toBe(true);
    await expect.poll(async () => (await sizeOf(page)).k, { message: 'full size when carried', timeout: 5000 }).toBe(1);
    await expect.poll(height, { message: 'whole when carried', timeout: 5000 }).toBeGreaterThanOrEqual(WHOLE - 1);
    // let go over the composer: it lands there and is behind its edge again
    const p = (await perch.boundingBox())!;
    await page.mouse.move(p.x + p.width / 2, p.y - 40, { steps: 8 });
    await page.mouse.up();
    await expect.poll(sunk, { message: 'sunk again where it landed', timeout: 15_000 }).toBe(true);

    // between map pieces 37 to 41 px apart a full-size head would show only its dome: it is smaller, and what shows is seen and is not over the piece above
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPECCING', onePlan: true, play: true } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-build-state[data-state="running"]')).toBeVisible();
    await isShown(page, CREATURE, 30_000);
    await page.mouse.move(2, 2);
    const rest = await restOnLower(page);
    expect(rest.k, 'smaller between the pieces (a full-size head would show only its dome)').toBeLessThan(1);
    expect(eyesShow(rest.h, rest.k, rest.peek), `its eyes show (hit box, size and peek ${JSON.stringify(rest)})`).toBe(true);
    expect(rest.top, 'nothing of it is over the piece above').toBeGreaterThanOrEqual(rest.above);
    await page.mouse.move(rest.x, rest.y);
    await page.mouse.down();
    await page.mouse.move(rest.x + 40, rest.y - 80, { steps: 6 });
    await expect.poll(async () => (await sizeOf(page)).k, { message: 'full size when carried', timeout: 5000 }).toBe(1);
    await expect.poll(height, { message: 'whole when carried', timeout: 5000 }).toBeGreaterThanOrEqual(WHOLE - 1);
    await page.mouse.up();
  });

  test('reduced motion: on Ready to build it ends sunk, and from the swap on it moves no more than 40 px between two frames drawn above 0.5', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(sampleHit);
    await scenario(request, 'SPEC_READY');
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.k-approval').filter({ hasText: /The plan is ready/ })).toBeVisible();
    await isShown(page, CREATURE, 30_000);
    await page.mouse.move(2, 2);
    const perch = page.locator('.k-composer').first();
    await expect.poll(async () => { const [b, p] = [await bodyBox(page), await perch.boundingBox()]; return !!b && !!p && Math.abs(b.y + b.height - p.y) <= 2 && b.height < WHOLE - 10; }, { message: 'sunk behind the composer\'s edge', timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(1500);   // a few beats of looking again: a change of room is a fade or a set, never a glide
    const at = await hitFrames(page);
    expect(at.filter((s) => s.o > 0.5).length, 'frames it was drawn in').toBeGreaterThan(30);
    const jumps = at.slice(1).flatMap((s, i) => (s.o > 0.5 && at[i].o > 0.5 ? [Math.hypot(s.x - at[i].x, s.y - at[i].y)] : []));
    expect(Math.max(0, ...jumps), 'the largest move between two frames it was drawn above 0.5 in (px)').toBeLessThanOrEqual(40);
  });

  test('reduced motion: on a map piece below the top of its column it ends smaller with its eyes showing, and size and sinking are set when the room changes, never run', async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(sampleHit);
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPECCING', onePlan: true, play: true } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-build-state[data-state="running"]')).toBeVisible();
    await isShown(page, CREATURE, 30_000);
    await page.mouse.move(2, 2);
    // at rest on a lower piece, the piece above it moves down 6 px (at once: the page's own transitions would make the room change over several beats): the room over it is less, and its size or its sinking has to follow, while it is drawn
    const shift = (key: string | null, to: string) => page.evaluate(([k, t]) => { const el = document.querySelector(`[data-key="${k}"]`) as HTMLElement; el.style.transition = t ? 'none' : ''; el.style.transform = t; return (window as unknown as { __at: unknown[] }).__at.length; }, [key, to] as const);
    let frames: At[] = [];
    for (let tries = 0; tries < 6 && !frames.length; tries++) {
      const rest = await restOnLower(page);
      const mark = await shift(rest.aboveKey, 'translateY(6px)');
      await page.waitForTimeout(700);
      const seen = (await hitFrames(page)).slice(mark);
      await shift(rest.aboveKey, '');
      if (seen.length > 20 && seen.every((f) => f.o > 0.5)) frames = seen;   // it stayed on the piece the whole time (the page moves on after about 1.5 s: then another try)
    }
    expect(frames.length, 'frames drawn on one piece while the room over it changed').toBeGreaterThan(20);
    const distinct = (pick: (f: At) => number) => new Set(frames.map((f) => pick(f).toFixed(2))).size;
    const runs = frames.reduce<string[]>((r, f) => { const v = `k ${f.k.toFixed(2)} h ${f.h.toFixed(2)}`; return r.at(-1) === v ? r : [...r, v]; }, []);
    expect(distinct((f) => f.h), `the part that shows changed, and by one set (not run through in-between values): ${runs.join(' | ')}`).toBe(2);
    expect(distinct((f) => f.k), 'its size took at most two values (no in-between ones)').toBeLessThanOrEqual(2);
    const end = frames[frames.length - 1], { peek } = await sizeOf(page);
    expect(end.k, 'smaller between the pieces').toBeLessThan(1);
    expect(eyesShow(end.h, end.k, peek), `its eyes show (hit box ${end.h} px, size ${end.k}, peek ${peek})`).toBe(true);
  });
});

test.describe('Cinder stays', () => {
  test.describe('forced', () => {
    test.use({ body: 'cinder' });
    test('forced to Cinder: the creature never comes', async ({ page }) => {
      const three: string[] = [];
      page.on('request', (r) => /three_build/.test(r.url()) && three.push(r.url()));
      await page.goto('/');
      await isShown(page, CINDER);
      await page.waitForTimeout(3000);   // a page that is not forced has its creature in about this time (the test above): there is nothing to wait for here, only a time to wait out
      expect(await shown(page, CINDER)).toBe(true);
      await expect(page.locator(CREATURE)).toHaveCount(0);
      expect(three, 'the creature\'s 3D code is not even asked for').toEqual([]);
    });
  });

  test('no 3D: Cinder stays', async ({ page }) => {
    const errors = pageErrors(page);
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return /^(experimental-)?webgl2?$/.test(kind) ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof get;
    });
    await page.goto('/');
    await isShown(page, CINDER);
    await page.waitForTimeout(3000);   // the creature is asked for as the page mounts and refuses at once: what it would do next has been done
    expect(await shown(page, CINDER)).toBe(true);
    await expect(page.locator(`${CREATURE}:not([hidden])`)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('context lost twice: the first comes back, the second sends Cinder to where the work is', async ({ page, request }) => {
    const errors = pageErrors(page);
    await building(page, request);
    await isShown(page, CREATURE, 30_000);
    // a context lost by the extension stays lost until it is asked to restore, as a driver's would after a moment
    const lose = () => page.evaluate(() => {
      const gl = document.querySelector<HTMLCanvasElement>('.k-creature canvas')!.getContext('webgl2')!, ext = gl.getExtension('WEBGL_lose_context')!;
      ext.loseContext();
      setTimeout(() => ext.restoreContext(), 100);
    });
    await lose();
    await expect.poll(() => page.evaluate(() => document.querySelector<HTMLCanvasElement>('.k-creature canvas')!.getContext('webgl2')!.isContextLost()), { message: 'context restored' }).toBe(false);
    await page.waitForTimeout(1500);   // the creature must still be the one on screen
    expect(await shown(page, CREATURE), 'one loss is not the end').toBe(true);
    await lose();
    await isShown(page, CINDER);
    await expect(page.locator(CREATURE)).toBeHidden();
    await standsOn(page, making(page), CINDER_HIT);
    expect(errors).toEqual([]);
  });

  test('left before it loads: nothing is drawn on the page it left for', async ({ page }) => {
    const errors = consoleErrors(page);
    const delay = await delayChunks(page);
    await page.goto('/');
    await expect.poll(() => delay.held(), { timeout: 20_000 }).toBeGreaterThan(0);   // the creature's code has been asked for and is held
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();   // a move inside the app, before the creature's code has arrived
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByRole('switch', { name: 'Check the look after each build' })).toBeEnabled();
    await arrived(page);   // it arrives, and finds nobody to take over for
    expect(delay.held(), 'the creature\'s code was held').toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    await expect(page.locator(`${CREATURE}:not([hidden])`)).toHaveCount(0);
    await expect(page.locator(`${CINDER}:not([hidden])`)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

/** The frost element in the stage's backdrop layer, and what is around it. */
const frostOf = (page: Page) => page.evaluate(() => {
  const layer = document.querySelector('.k-creature-layer'), back = document.querySelector<HTMLElement>('.k-creature-backdrop');
  const el = back ? [...back.querySelectorAll<HTMLElement>('*')].find((e) => /blur\(/.test(getComputedStyle(e).backdropFilter)) ?? null : null;
  // a backdrop root (code-map H6): an ancestor with a clip-path, filter, mask, blend mode or opacity below 1 blinds the blur to the page behind it
  const roots: string[] = [];
  for (let a = el?.parentElement; a; a = a.parentElement) {
    const c = getComputedStyle(a), why = [c.clipPath !== 'none' && 'clip-path', c.filter !== 'none' && 'filter', c.maskImage !== 'none' && 'mask', c.mixBlendMode !== 'normal' && 'blend mode', +c.opacity < 1 && 'opacity'].filter(Boolean);
    if (why.length) roots.push(`${a.tagName.toLowerCase()}.${a.className}: ${why.join(', ')}`);
  }
  return {
    layer: !!layer, backdrop: !!back, backdropHidden: back?.hidden ?? null, front: !!layer?.nextElementSibling?.classList.contains('k-creature-front'),
    before: !!back && back.nextElementSibling === layer, frost: !!el, drawn: el ? window.__drawn(el) : 0, filter: el ? getComputedStyle(el).backdropFilter : '', roots,
    inside: !!layer?.querySelector('[class*="backdrop"]'),
  };
});

/**
 * Gather's frost (design 2026-11-22-gather-and-bisque §4.3, contract-gather §3.4): the glass is drawn in 3D, and the blur behind it is an element of the page, in
 * the stage's own `backdrop` layer just before the creature's layer, never inside it. Gather has it; Bisque, which is opaque, has none.
 */
test.describe('the frost', () => {
  test('Gather: the frost is a backdrop blur just before the creature’s layer, drawn, and nothing around it blinds it', async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/');
    await isShown(page, CREATURE, 30_000);
    await expect.poll(async () => (await frostOf(page)).drawn, { timeout: 15_000, message: 'the frost is drawn' }).toBeGreaterThan(.9);
    const f = await frostOf(page);
    expect(f.backdropHidden, 'its layer is not hidden').toBe(false);
    expect(f.before, 'the backdrop layer is the creature layer’s previous sibling (under it)').toBe(true);
    expect(f.front, 'and the front layer is its next sibling (over it)').toBe(true);
    expect(f.inside, 'neither is inside the creature’s layer').toBe(false);
    expect(f.filter, 'a blur and a little more colour').toMatch(/^blur\(\d+(\.\d+)?px\) saturate\(1\.2\)$/);
    expect(f.roots, 'ancestors that would make it a backdrop root').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Bisque: no frost is drawn, and the layer for it stays hidden', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('studio-character', 'bisque'));
    await page.goto('/');
    await isShown(page, CREATURE, 30_000);
    await expect.poll(async () => (await frostOf(page)).backdrop, { timeout: 10_000 }).toBe(true);   // the stage made its layers
    const f = await frostOf(page);
    expect(f.backdropHidden, 'its backdrop layer is hidden').toBe(true);
    expect(f.drawn, 'nothing of the frost is drawn').toBe(0);
    expect(f.layer && f.before, 'the layer is still just before the creature’s').toBe(true);
  });

  test('swapped on the playground, the frost goes with Gather and comes back with it', async ({ page }) => {
    await page.goto('/dev/creature');
    await isShown(page, CREATURE, 30_000);
    await expect.poll(async () => (await frostOf(page)).drawn, { timeout: 15_000 }).toBeGreaterThan(.9);
    const dress = (name: 'gather' | 'bisque') => page.evaluate(async (n) => {
      const w = window as unknown as { creature: { creature(make: () => Promise<unknown>): Promise<void> }; dressed(n: string): () => Promise<unknown> };
      await w.creature.creature(w.dressed(n));
    }, name);
    await dress('bisque');
    await expect.poll(async () => (await frostOf(page)).backdropHidden, { timeout: 10_000, message: 'Bisque has no frost' }).toBe(true);
    expect((await frostOf(page)).drawn).toBe(0);
    await dress('gather');
    await expect.poll(async () => (await frostOf(page)).drawn, { timeout: 15_000, message: 'Gather has it again' }).toBeGreaterThan(.9);
    expect((await frostOf(page)).backdropHidden).toBe(false);
  });
});

/**
 * The two characters played and left alone, on the playground (`/dev/creature`, mock only: `window.creature` is the creature and `window.dressed(name)` makes a
 * character's body to put on). `emote(id)` plays one of its body's emotes now; "Doze soon" sets the idle time to 3 s, so the ladder (calm, drowsy at .75, asleep
 * at 1, in creature/emote.ts) runs in a few seconds. What the body drew is read from `body.drawn`, the frame it was last given.
 */
test.describe('the two characters, played and left alone', () => {
  type Probe = {
    emote(id: string | null, o?: { kind?: number }): void; emotes(): { id: string; dur: number; needs?: string }[];
    state(): { rest: string }; creature(make: () => Promise<unknown>): Promise<void>;
  };
  type Win = { creature: Probe; dressed(n: string): () => Promise<unknown>; __body: { drawn: { emote: { id: string; t: number } | null; rest: string } } };
  const NAMES = ['gather', 'bisque'] as const;

  /** The playground, with `name`'s body on, and the creature on it. */
  async function playground(page: Page, name: (typeof NAMES)[number]) {
    await page.goto('/dev/creature');
    await isShown(page, CREATURE, 30_000);
    await page.evaluate(async (n) => {
      const w = window as unknown as Win;
      const make = w.dressed(n);
      await w.creature.creature(async () => ((w.__body = (await make()) as Win['__body'])));   // kept, to read what it draws
    }, name);
    await isShown(page, CREATURE, 30_000);
  }
  const rest = (page: Page) => page.evaluate(() => (window as unknown as Win).creature.state().rest);
  const playing = (page: Page) => page.evaluate(() => (window as unknown as Win).__body.drawn.emote);
  const emotes = (page: Page) => page.evaluate(() => (window as unknown as Win).creature.emotes().map((e) => e.id));
  const doze = async (page: Page) => { await page.getByRole('button', { name: 'Doze soon' }).click(); };
  /** Gather's frost is drawn, whatever it is doing; Bisque has none. */
  const frostIsRight = async (page: Page, name: (typeof NAMES)[number]) => {
    const f = await frostOf(page);
    if (name === 'gather') expect(f.drawn, 'Gather’s frost is drawn').toBeGreaterThan(.9);
    else expect([f.drawn, f.backdropHidden], 'Bisque has none').toEqual([0, true]);
  };

  for (const name of NAMES) {
    test(`${name}: every emote of its own can be played, runs on its own clock and is let go`, async ({ page }) => {
      const errors = consoleErrors(page);
      await playground(page, name);
      const ids = await emotes(page);
      expect(ids.length, `${name}’s emotes`).toBe(7);
      for (const id of ids) {
        await page.evaluate((i) => (window as unknown as Win).creature.emote(i), id);
        await expect.poll(async () => (await playing(page))?.id ?? null, { timeout: 10_000, message: `${id} is drawn` }).toBe(id);
        const t0 = (await playing(page))!.t;
        await expect.poll(async () => (await playing(page))?.t ?? 0, { timeout: 10_000, message: `${id}'s clock runs` }).toBeGreaterThan(t0 + .1);
        await page.evaluate(() => (window as unknown as Win).creature.emote(null));
        await expect.poll(() => playing(page), { timeout: 10_000, message: `${id} is let go` }).toBeNull();
      }
      expect(errors).toEqual([]);
    });

    test(`${name}: left alone it drowses, then falls asleep; a key wakes it, and a pointer that keeps moving never lets it drowse`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors = consoleErrors(page);
      await playground(page, name);
      await doze(page);
      await expect.poll(() => rest(page), { timeout: 15_000, message: 'drowsy' }).toBe('drowsy');
      await expect.poll(() => rest(page), { timeout: 15_000, message: 'asleep' }).toBe('asleep');
      await frostIsRight(page, name);   // asleep, the frost is still as it should be
      // a key wakes it (explicit activity): it wakes in its own way (waking), then it is awake
      await page.keyboard.press('Shift');
      await expect.poll(() => rest(page), { timeout: 5000, message: 'waking' }).toBe('waking');
      await expect.poll(() => rest(page), { timeout: 15_000, message: 'awake again' }).toBe('awake');
      await frostIsRight(page, name);   // and awake again
      // a pointer that goes on moving is presence: for twice as long as it takes to doze, it never drowses (the clock is held at no more than half)
      const until = Date.now() + 7000;
      let moves = 0; const seen: string[] = [];
      while (Date.now() < until) { await page.mouse.move(40 + (moves++ % 2) * 30, 40); seen.push(await rest(page)); await page.waitForTimeout(150); }
      expect(seen.length, 'looks while the pointer moved').toBeGreaterThan(10);
      expect(seen.filter((r) => r !== 'awake'), 'it was awake the whole time').toEqual([]);
      // and still, it drowses; a pointer move then wakes the sleeper (presence wakes it, a move at a time)
      await expect.poll(() => rest(page), { timeout: 15_000, message: 'asleep once the pointer is still' }).toBe('asleep');
      await page.mouse.move(300, 300);
      await expect.poll(() => rest(page), { timeout: 5000, message: 'woken by the pointer' }).toBe('waking');
      expect(errors).toEqual([]);
    });

    test(`${name}: under reduced motion no emote plays, and it still goes to sleep`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await playground(page, name);
      const id = (await emotes(page))[0];
      await page.evaluate((i) => (window as unknown as Win).creature.emote(i), id);
      // thirty frames drawn after the call, and in none of them is an emote
      const seen = await page.evaluate(() => new Promise<(string | null)[]>((done) => {
        const w = window as unknown as Win, out: (string | null)[] = [];
        const tick = () => { out.push(w.__body.drawn.emote?.id ?? null); if (out.length < 30) requestAnimationFrame(tick); else done(out); };
        requestAnimationFrame(tick);
      }));
      expect(seen.filter(Boolean), 'emotes drawn').toEqual([]);
      await doze(page);
      await expect.poll(() => rest(page), { timeout: 15_000, message: 'asleep' }).toBe('asleep');
      // and the body is drawn asleep: the frame it was last given says so (it wears the rest the page holds), with no emote in it
      await expect.poll(() => page.evaluate(() => (window as unknown as Win).__body.drawn.rest), { timeout: 10_000, message: 'drawn asleep' }).toBe('asleep');
      expect(await playing(page)).toBeNull();
    });
  }
});
