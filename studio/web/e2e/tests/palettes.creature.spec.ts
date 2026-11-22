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
 * The live creature glows in the room's colour from its first frame. Gather is frosted glass over a blur of the page, so its hue is read twice (code-map H7):
 * at its first frame, where its edge and body still read blue (measured: about 1300 pixels, .98 blue) and none of it is Kiln's orange, and while it is hot,
 * after a poke, when its hottest frames lean toward the pale cyan its heat ramp ends in (up to .4 aqua by hue family): there every coloured pixel must stay on
 * the blue side (blue or aqua) and none may be orange or violet. Bisque is opaque glaze: its violet is read at its first frame. A reading waits for pixels
 * (the creature is still fading in when it is first drawn).
 */
test("the live creature glows in the room's colour from its first frame, and Gather stays blue while it is hot", async ({ page }) => {
  await page.goto('/');
  /** The hues in the creature's hit box, once it has pixels to read. */
  const read = async () => {
    let seen: Awaited<ReturnType<typeof hotHues>> | undefined;
    await expect.poll(async () => (seen = await hotHues(page, (await bodyBox(page))!)).n, { timeout: 10_000, message: 'pixels to read' }).toBeGreaterThan(30);
    return seen!;
  };
  for (const [character, hue] of [[null, 'blue'], ['bisque', 'violet']] as const) {
    await store(page, character);
    await page.reload();
    await isShown(page, CREATURE, 30_000);   // the first frame it shows, not after it settles
    const first = await read();
    const label = `${character ?? 'gather'}: ${first.n} pixels, ${JSON.stringify(first.share)}`;
    expect(first.share[hue], label).toBeGreaterThanOrEqual(.7);
    if (character) continue;
    expect(first.share.orange, label).toBeLessThanOrEqual(.05);
    // hot: a click makes it hop and glow (at most once a second: the clicks go on while it is read, so it stays hot)
    for (let i = 0; i < 5; i++) {
      const b = (await bodyBox(page))!;
      if (i % 3 === 0) await page.mouse.click(b.x + b.width / 2, b.y + b.height * .6);
      const hot = await read();
      const note = `hot ${i}: ${hot.n} pixels, ${JSON.stringify(hot.share)}`;
      expect(hot.share.blue + hot.share.aqua, note).toBeGreaterThanOrEqual(.95);
      expect(hot.share.orange, note).toBeLessThanOrEqual(.05);
      expect(hot.share.violet, note).toBeLessThanOrEqual(.05);
    }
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
