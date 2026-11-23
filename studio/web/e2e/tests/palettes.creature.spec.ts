import type { Page } from '@playwright/test';
import { test, expect, SIGNED_IN } from '../fixtures';
import { CINDER, CREATURE, DRAWN, bodyBox, delayChunks, hotHues, isShown, shown } from '../creature-kit';

/**
 * Choosing a character changes the room (docs/superpowers/specs/2026-11-18-character-palettes-design.md §2): a 280ms cross-fade where it was chosen,
 * instant in another tab, none under reduced motion. Run in the `creature` project: /characters draws with WebGL.
 */
test.use({ body: 'gather' });
test.describe.configure({ timeout: 60_000 });

type State = { x: number; y: number; h: number };
const place = (page: Page, name: string) => page.locator(`.s-chars__place[data-character="${name}"]`);
const state = (page: Page, name: string) => page.evaluate((n) => (document.querySelector('.s-chars__canvas') as unknown as { lineup: { state(n: string): State } }).lineup.state(n), name);
/** The line is drawn and every character stands still on it. */
const ready = async (page: Page) => {
  await expect(page.locator('.s-chars__line')).toHaveAttribute('data-drawn', 'yes', { timeout: 30_000 });
  await expect.poll(async () => (await state(page, 'gather')).h, { timeout: 10_000 }).toBeGreaterThan(40);
  await expect.poll(async () => { const a = await Promise.all(['gather', 'bisque'].map((n) => state(page, n))); await page.waitForTimeout(150); const b = await Promise.all(['gather', 'bisque'].map((n) => state(page, n))); return a.every((s, i) => Math.abs(s.y - b[i].y) < .5 && Math.abs(s.h - b[i].h) < .5); }, { timeout: 10_000 }).toBe(true);
};
const open = async (page: Page) => { await page.goto('/characters'); await ready(page); };
/** `Use X` is there only for the character being shown: put the pointer on its place first, then press it. */
const choose = async (page: Page, name: string) => {
  const b = (await place(page, name.toLowerCase()).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * .5, { steps: 4 });
  await page.getByRole('button', { name: `Use ${name}` }).click();
};
const palette = (page: Page) => page.evaluate(() => document.documentElement.dataset.palette ?? null);
const fades = (page: Page) => page.evaluate(() => (window as unknown as { __fades: number }).__fades);
/** Counts the cross-fades the page asks for. */
const countFades = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __fades: number };
  w.__fades = 0;
  const start = Document.prototype.startViewTransition;
  if (start) Document.prototype.startViewTransition = function (this: Document, ...a: Parameters<typeof start>) { w.__fades++; return start.apply(this, a); } as typeof start;
});

/** The cross-fade's old picture is drawn by an animation on `::view-transition-old(root)`: its duration in ms once the browser has started it, else null. */
const oldRoomFade = () => {
  const a = document.getAnimations().find((x) => (x.effect as KeyframeEffect | null)?.pseudoElement === '::view-transition-old(root)');
  return a ? (a.effect!.getTiming().duration as number) : null;
};

test.beforeEach(async ({ page }) => { await page.addInitScript(DRAWN); await countFades(page); });
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a held chunk goes now, not into the next test
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('choosing a character changes the room, and another tab follows', async ({ page, context }) => {
  const other = await context.newPage();
  await other.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
  await other.addInitScript(DRAWN);
  await countFades(other);
  await open(page);
  await other.goto('/');
  await expect.poll(() => palette(other)).toBe('gather');
  await isShown(other, CREATURE, 30_000);   // hydrated: its creature is made by the page's effect and a dynamic import, so PaletteSync has subscribed to storage by now
  await other.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });   // gone if the document is ever loaded again
  const fading = page.waitForFunction(oldRoomFade, undefined, { polling: 'raf' });   // started before the click: the fade lasts 280 ms
  await choose(page, 'Bisque');
  expect(await (await fading).jsonValue()).toBe(280);   // the cross-fade is really drawn, at Kiln's enter time, and not only asked for
  await expect.poll(() => palette(page)).toBe('bisque');
  await expect.poll(() => palette(other)).toBe('bisque');
  expect(await fades(page)).toBe(1);   // the cross-fade is where it was chosen
  expect(await fades(other)).toBe(0);  // the other tab changes at once
  await ready(page);
  await choose(page, 'Gather');
  await expect.poll(() => palette(page)).toBe('gather');
  await expect.poll(() => palette(other)).toBe('gather');
  expect(await other.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
  expect(await fades(other)).toBe(0);
});

test('quick choices end on the last one', async ({ page }) => {
  await open(page);
  await choose(page, 'Bisque');
  await choose(page, 'Gather');
  await choose(page, 'Bisque');
  await page.waitForTimeout(1000);
  expect(await palette(page)).toBe('bisque');
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('no cross-fade under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await choose(page, 'Bisque');
  await expect.poll(() => palette(page)).toBe('bisque');
  expect(await fades(page)).toBe(0);
});

/** Which character the page stores: nothing is Gather's (the default). */
const store = (page: Page, character: string | null) => page.evaluate((c) => (c ? localStorage.setItem('studio-character', c) : localStorage.removeItem('studio-character')), character);

/**
 * The live creature glows in the room's colour from its first frame. Gather is frosted glass over a blur of the page, and it reads blue at rest (code-map H7
 * feared it would not: measured on Home, about 1300 coloured pixels, .98 blue), so both characters are read at their first frame, and none of Gather is Kiln's
 * orange. A reading waits for pixels (the creature is still fading in when it is first drawn); Gather needs over 100 of them, Bisque (opaque glaze, a soft
 * violet, about 50 pixels at this saturation) over 30.
 */
test("the live creature glows in the room's colour from its first frame", async ({ page }) => {
  await page.goto('/');
  for (const [character, hue, pixels] of [[null, 'blue', 100], ['bisque', 'violet', 30]] as const) {
    await store(page, character);
    await page.reload();
    await isShown(page, CREATURE, 30_000);   // the first frame it shows, not after it settles
    let seen: Awaited<ReturnType<typeof hotHues>> | undefined;
    await expect.poll(async () => (seen = await hotHues(page, (await bodyBox(page))!)).n, { timeout: 10_000, message: 'pixels to read' }).toBeGreaterThan(pixels);
    const { n, share } = seen!;
    const label = `${character ?? 'gather'}: ${n} pixels, ${JSON.stringify(share)}`;
    expect(share[hue], label).toBeGreaterThanOrEqual(.7);
    if (!character) expect(share.orange, label).toBeLessThanOrEqual(.05);
  }
});

/**
 * Gather read while it is hot (code-map H7), on the playground, whose creature is the same `live()` and body as Home's and whose `body.drawn.heat` says how hot it
 * is. A poke makes it glow, and its hottest frames lean toward the paler end of the heat ramp (between `#5cc8ff`, hue 200, which the hue families count as blue, and
 * `#e6f6ff`: pixels such as 127,234,255, hue 190, count as aqua; measured up to .39 aqua, as little as .61 blue), so every coloured pixel must stay on the blue side (blue or aqua), and none may be orange or violet. The heat is read before and after each
 * look: it was hot while it was read.
 */
test('Gather stays blue while a poke has it hot', async ({ page }) => {
  await page.goto('/dev/creature');
  await isShown(page, CREATURE, 30_000);
  type Hot = { __body: { drawn: { heat: number } } };
  await page.evaluate(async () => {
    const w = window as unknown as Hot & { creature: { creature(make: () => Promise<unknown>): Promise<void> }; dressed(n: string): () => Promise<unknown> };
    const make = w.dressed('gather');
    await w.creature.creature(async () => (w.__body = (await make()) as Hot['__body']));   // kept, to read how hot it is
  });
  await isShown(page, CREATURE, 30_000);
  const heat = () => page.evaluate(() => (window as unknown as Hot).__body.drawn.heat);
  // it is over `min` (within `ms`), read in the page on every frame: a poke's glow is under a second long, and reads made from here are up to a second apart (on a
  // production build the software renderer draws nothing for over a second just after the page opens, and a read on each side of that stepped over the whole glow)
  const glows = (min: number, ms = 5000) => page.evaluate(([m, span]) => new Promise<boolean>((done) => {
    const t0 = performance.now(), read = () => { if ((window as unknown as Hot).__body.drawn.heat > m) done(true); else if (performance.now() - t0 > span) done(false); else requestAnimationFrame(read); };
    read();
  }), [min, ms] as const);
  for (let i = 0; i < 5; i++) {
    // A look counts when the glow lasted through it. One poke's glow is over .5 for under a second and over .3 for about a second and a half, so a look that began on
    // its tail (a quick page is at the next look before the glow is under .5, and no new poke is made), or that took longer than that, is taken again after a new poke.
    let seen: Awaited<ReturnType<typeof hotHues>> | undefined, after = 0;
    for (let again = 0; again < 4 && after <= .3; again++) {
      if ((await heat()) < .5) { const b = (await bodyBox(page))!; await page.mouse.click(b.x + b.width / 2, b.y + b.height * .6); }   // a poke (at most one a second)
      expect(await glows(.5), `hot before look ${i}`).toBe(true);
      await expect.poll(async () => (seen = await hotHues(page, (await bodyBox(page))!)).n, { timeout: 10_000, message: 'pixels to read' }).toBeGreaterThan(100);
      after = await heat();
    }
    const { n, share } = seen!, note = `hot ${i}: ${n} pixels, ${JSON.stringify(share)}`;
    expect(after, `hot after look ${i}`).toBeGreaterThan(.3);
    expect(share.blue + share.aqua, note).toBeGreaterThanOrEqual(.95);
    expect(share.orange, note).toBeLessThanOrEqual(.05);
    expect(share.violet, note).toBeLessThanOrEqual(.05);
  }
});

/**
 * What this browser keeps (`studio-character`, and the older `studio-body`) and who the page is then: the same table as palettes.spec.ts's rows, read through the
 * live creature (hooks/use-cinder.ts, `readCharacter`) as well as the room (`PALETTE_INIT`), so the two readers cannot drift. A stored choosable value wins; then the
 * older switch means Cinder; then Gather. Each row is applied before the page's own scripts run, from `sessionStorage` (it survives the reload; the fixture's
 * script clears `studio-body` on every load, and runs first).
 */
const READS: { stored: string | null; body: boolean; who: 'gather' | 'bisque' | 'cinder' }[] = [
  { stored: null, body: false, who: 'gather' },   // the reference body
  { stored: 'clinker', body: false, who: 'gather' },
  { stored: 'clinker', body: true, who: 'cinder' },
  { stored: 'cinder', body: false, who: 'gather' },
  { stored: 'cinder', body: true, who: 'cinder' },
  { stored: 'bisque', body: true, who: 'bisque' },
  { stored: 'garbage', body: false, who: 'gather' },
  { stored: 'garbage', body: true, who: 'cinder' },
];
test('the stored choices hold for the live creature too: Gather, Bisque or Cinder, as in the room', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    const row = JSON.parse(sessionStorage.getItem('reads') ?? 'null') as { stored: string | null; body: boolean } | null;
    if (!row) return;
    if (row.stored) localStorage.setItem('studio-character', row.stored); else localStorage.removeItem('studio-character');
    if (row.body) localStorage.setItem('studio-body', 'cinder');
  });
  await page.goto('/');
  const peek = () => page.locator('.k-creature').getAttribute('data-peek');
  let gather = '';
  for (const row of READS) {
    const label = `stored ${row.stored}${row.body ? ' with studio-body = cinder' : ''}`;
    await page.evaluate((r) => sessionStorage.setItem('reads', JSON.stringify(r)), row);
    await page.reload();
    expect(await palette(page), `${label}: the room`).toBe(row.who === 'gather' ? 'gather' : row.who === 'bisque' ? 'bisque' : null);
    if (row.who === 'cinder') {
      await isShown(page, CINDER);
      expect(await shown(page, CREATURE), `${label}: no creature`).toBe(false);
      continue;
    }
    await isShown(page, CREATURE, 30_000);
    expect(await shown(page, CINDER), `${label}: not Cinder`).toBe(false);
    if (!gather) gather = (await peek())!;
    if (row.who === 'gather') await expect.poll(peek, { timeout: 10_000, message: `${label}: Gather's body` }).toBe(gather);
    else await expect.poll(peek, { timeout: 10_000, message: `${label}: Bisque's body` }).not.toBe(gather);
  }
});

test("in another character's room Cinder never stands in", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('studio-character', 'bisque'));
  const hold = await delayChunks(page, 3000);
  await page.goto('/');
  await expect.poll(() => hold.held(), { timeout: 20_000 }).toBeGreaterThan(0);   // the creature's code is being held
  await expect(page.locator(CINDER)).toBeAttached();
  expect(await page.locator(CINDER).evaluate((el) => getComputedStyle(el).opacity)).toBe('0');   // its place is not held by an orange Cinder
  expect(await shown(page, CREATURE)).toBe(false);
  await isShown(page, CREATURE, 30_000);   // then the creature shows, in Bisque's colours
  expect(await shown(page, CINDER)).toBe(false);
  // Cinder's own room: Cinder stands in the place, as it always did
  const own = await context.newPage();
  // (the storage is the page's too: its stored Bisque is cleared, and the older switch says Cinder)
  await own.addInitScript((v) => { localStorage.setItem('auth-storage', v); localStorage.removeItem('studio-character'); localStorage.setItem('studio-body', 'cinder'); }, SIGNED_IN);
  await own.addInitScript(DRAWN);
  await own.goto('/');
  await isShown(own, CINDER);
  expect(await own.locator(CINDER).evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  expect(await shown(own, CREATURE)).toBe(false);
});

test("a page that mounted with Cinder takes the creature when another tab chooses another character", async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('studio-body', 'cinder'));   // Cinder is the older switch now, not a choice
  await page.goto('/');
  await isShown(page, CINDER);
  expect(await shown(page, CREATURE)).toBe(false);
  const other = await context.newPage();
  await other.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
  await other.goto('/');
  await other.evaluate(() => localStorage.setItem('studio-character', 'gather'));
  await expect.poll(() => palette(page)).toBe('gather');   // the room turns blue...
  await isShown(page, CREATURE, 30_000);   // ...and the creature takes the place, with no reload
  expect(await shown(page, CINDER)).toBe(false);
  // and back to Cinder, then to Gather again: the creature is made already, and is handed the place
  await other.evaluate(() => localStorage.removeItem('studio-character'));   // no choice: the older switch, still stored, says Cinder
  await isShown(page, CINDER);
  await other.evaluate(() => localStorage.setItem('studio-character', 'gather'));
  await isShown(page, CREATURE, 30_000);
  expect(await shown(page, CINDER)).toBe(false);
});

test("the stand-in does not speak while it holds the place for the creature", async ({ page }) => {
  // every line said is kept: a tag of Kiln's (`k-cinder-says`) that was ever added to the page, whenever it was taken away again
  await page.addInitScript(() => {
    const w = window as unknown as { __says: string[] };
    w.__says = [];
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n instanceof HTMLElement && n.matches('[data-cinder-says]')) w.__says.push(n.textContent ?? ''); }))).observe(document, { childList: true, subtree: true });
  });
  const hold = await delayChunks(page, 4000);
  await page.goto('/');
  await expect.poll(() => hold.held(), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(page.locator('.s-home-aside[data-news]')).toBeAttached({ timeout: 15_000 });   // Home has news to say: Gather says it 1.2 s after (home-aside.tsx)
  await page.waitForTimeout(2500);
  expect(await shown(page, CREATURE)).toBe(false);   // still the stand-in's time
  expect(await page.evaluate(() => (window as unknown as { __says: string[] }).__says)).toEqual([]);
  await isShown(page, CREATURE, 30_000);
});
