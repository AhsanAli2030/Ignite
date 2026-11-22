import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { hotHues } from '../creature-kit';

/**
 * What CSS cannot reach, in each room (docs/superpowers/specs/2026-11-18-character-palettes-design.md §3): the lineup's characters glow in their own
 * colours, and Home's glass takes the page's palette, also when the character is chosen in another tab. Colours are measured on the screenshot
 * (`hotHues`). Run in the `creature` project: both draw with WebGL.
 */
test.use({ body: 'gather' });
test.describe.configure({ timeout: 60_000 });

type State = { x: number; y: number; h: number };
const state = (page: Page, name: string) => page.evaluate((n) => (document.querySelector('.s-chars__canvas') as unknown as { lineup: { state(n: string): State } }).lineup.state(n), name);
/** The line is drawn and every character stands still on it. */
const ready = async (page: Page) => {
  await expect(page.locator('.s-chars__line')).toHaveAttribute('data-drawn', 'yes', { timeout: 30_000 });
  await expect.poll(async () => (await state(page, 'gather')).h, { timeout: 10_000 }).toBeGreaterThan(40);
  await expect.poll(async () => { const a = await Promise.all(['gather', 'bisque'].map((n) => state(page, n))); await page.waitForTimeout(150); const b = await Promise.all(['gather', 'bisque'].map((n) => state(page, n))); return a.every((s, i) => Math.abs(s.y - b[i].y) < .5 && Math.abs(s.h - b[i].h) < .5); }, { timeout: 10_000 }).toBe(true);
};
/** What of a place is on the screen, in viewport px. */
const clipOf = async (page: Page, sel: string) => {
  const b = (await page.locator(sel).first().boundingBox())!;
  const x = Math.max(0, b.x), y = Math.max(0, b.y), vp = page.viewportSize()!;
  return { x, y, width: Math.min(b.width, vp.width - x), height: Math.min(b.height, vp.height - y) };
};

const MOCK = '/api/mock/studio';
const DENTAL = 'A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day';

test('each character on the lineup glows in its own colours', async ({ page }) => {
  await page.goto('/characters');
  await ready(page);
  const own = { gather: 'blue', bisque: 'violet' } as const;
  for (const [name, hue] of Object.entries(own) as [keyof typeof own, 'blue' | 'violet'][]) {
    const { share } = await hotHues(page, await clipOf(page, `.s-chars__place[data-character="${name}"]`));
    expect(share[hue], `${name}: ${hue}`).toBeGreaterThanOrEqual(.7);
    expect(share.orange, `${name}: the glow is not Kiln's`).toBeLessThanOrEqual(.2);   // (the reflected room stays warm by design: Bisque's biscuit glaze shows .11 to .13 of it)
  }
});

test.describe('Home’s glass', () => {
  test.beforeEach(async ({ page, request }) => {
    await request.post(`${MOCK}/_firstread`, { data: { pace: 'key' } });
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
  });
  test.afterAll(async ({ request }) => { await request.post(`${MOCK}/_firstread`, { data: { pace: 'subscription' } }); });

  test('follows the room, also from another tab', async ({ page, context }) => {
    await page.goto('/');
    await page.getByRole('textbox', { name: 'Describe what to build' }).fill(DENTAL);
    await expect(page.locator('.s-fr-sheet .s-fr-part[data-fr-key][data-state="in"]')).toHaveCount(8, { timeout: 15_000 });
    const hues = async () => (await hotHues(page, await clipOf(page, '.s-fr-glass > canvas'))).share;
    await expect.poll(async () => (await hues()).blue, { timeout: 10_000, message: 'Gather’s glass is blue' }).toBeGreaterThanOrEqual(.7);
    const other = await context.newPage();
    await other.goto('/');
    await other.evaluate(() => localStorage.setItem('studio-character', 'bisque'));
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.palette)).toBe('bisque');
    // Bisque's glass is a soft violet: none of its pixels reach the default saturation floor (.3), so it is read at .15 (measured: Bisque 9.7k pixels, all violet;
    // Gather 9.4k, all blue). Waited for with `n`, so a glass that draws nothing cannot pass for violet.
    const soft = async () => hotHues(page, await clipOf(page, '.s-fr-glass > canvas'), .15);
    await expect.poll(async () => { const { n, share } = await soft(); return n > 1000 ? share.violet : 0; }, { timeout: 10_000, message: 'the glass follows to Bisque’s violet' }).toBeGreaterThanOrEqual(.7);
    const { share } = await soft();
    expect(share.blue, 'and it has left Gather’s blue').toBeLessThanOrEqual(.1);
    expect(share.orange, 'and it is not Kiln’s').toBeLessThanOrEqual(.05);
  });
});
