import type { Page } from '@playwright/test';
import { test, expect, SIGNED_IN } from '../fixtures';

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
  await expect.poll(async () => { const a = await Promise.all(['gather', 'clinker', 'bisque'].map((n) => state(page, n))); await page.waitForTimeout(150); const b = await Promise.all(['gather', 'clinker', 'bisque'].map((n) => state(page, n))); return a.every((s, i) => Math.abs(s.y - b[i].y) < .5 && Math.abs(s.h - b[i].h) < .5); }, { timeout: 10_000 }).toBe(true);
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

test.beforeEach(async ({ page }) => { await countFades(page); });

test('choosing a character changes the room, and another tab follows', async ({ page, context }) => {
  const other = await context.newPage();
  await other.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
  await countFades(other);
  await open(page);
  await other.goto('/');
  await expect.poll(() => palette(other)).toBe('gather');
  await other.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });   // gone if the document is ever loaded again
  await choose(page, 'Clinker');
  await expect.poll(() => palette(page)).toBe('clinker');
  await expect.poll(() => palette(other)).toBe('clinker');
  expect(await fades(page)).toBe(1);   // the cross-fade is where it was chosen
  expect(await fades(other)).toBe(0);  // the other tab changes at once
  await ready(page);
  await choose(page, 'Cinder');
  await expect.poll(() => palette(page)).toBeNull();
  await expect.poll(() => palette(other)).toBeNull();
  await ready(page);
  await choose(page, 'Gather');
  await expect.poll(() => palette(page)).toBe('gather');
  await expect.poll(() => palette(other)).toBe('gather');
  expect(await other.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
  expect(await fades(other)).toBe(0);
});

test('quick choices end on the last one', async ({ page }) => {
  await open(page);
  await choose(page, 'Clinker');
  await choose(page, 'Bisque');
  await choose(page, 'Gather');
  await page.waitForTimeout(1000);
  expect(await palette(page)).toBe('gather');
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('no cross-fade under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await choose(page, 'Clinker');
  await expect.poll(() => palette(page)).toBe('clinker');
  expect(await fades(page)).toBe(0);
});
