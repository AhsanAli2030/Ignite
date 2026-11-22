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

type State = { x: number; y: number; h: number; heat: number };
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

/** The hues on `name`'s place, once there are pixels to read (a first read can come before the canvas has presented its first frame: 0 pixels, and a share of 0 reads as no colour at all). */
const read = async (page: Page, name: string) => {
  let seen: Awaited<ReturnType<typeof hotHues>> | undefined;
  await expect.poll(async () => (seen = await hotHues(page, await clipOf(page, `.s-chars__place[data-character="${name}"]`))).n, { timeout: 10_000, message: `${name}: pixels to read` }).toBeGreaterThan(30);
  return seen!;
};

const MOCK = '/api/mock/studio';
const DENTAL = 'A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day';

test('each character on the lineup glows in its own colours', async ({ page }) => {
  await page.goto('/characters');
  await ready(page);
  const own = { gather: 'blue', bisque: 'violet' } as const;
  for (const [name, hue] of Object.entries(own) as [keyof typeof own, 'blue' | 'violet'][]) {
    const { share } = await read(page, name);
    expect(share[hue], `${name}: ${hue}`).toBeGreaterThanOrEqual(.7);
    expect(share.orange, `${name}: the glow is not Kiln's`).toBeLessThanOrEqual(.2);   // (the reflected room stays warm by design: Bisque's biscuit glaze shows .11 to .13 of it)
  }
});

/**
 * Gather read while it is hot (code-map H7: it reads blue at rest, and a poke makes it glow): its hottest frames lean toward the paler end of the heat ramp (between
 * `#5cc8ff`, hue 200, which the hue families count as blue, and `#e6f6ff`: pixels such as 127,234,255, hue 190, count as aqua; measured up to .35 aqua, the rest blue), so every coloured pixel must stay on the blue side (blue or aqua), and none be orange or violet.
 * `state().heat` says how hot it is, read before and after each look: it was hot while it was read.
 */
test('Gather stays blue while a poke has it hot', async ({ page }) => {
  await page.goto('/characters');
  await ready(page);
  const place = page.locator('.s-chars__place[data-character="gather"]');
  const b = (await place.boundingBox())!;
  const heat = async () => (await state(page, 'gather')).heat;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * .5, { steps: 4 });
  for (let i = 0; i < 5; i++) {
    if ((await heat()) < .5) await page.mouse.click(b.x + b.width / 2, b.y + b.height * .5);   // a poke (at most one a second)
    await expect.poll(heat, { timeout: 5000, message: `hot before look ${i}` }).toBeGreaterThan(.5);
    const { n, share } = await read(page, 'gather');
    const note = `hot ${i}: ${n} pixels, ${JSON.stringify(share)}`;
    expect(await heat(), `hot after look ${i}`).toBeGreaterThan(.3);
    expect(n, note).toBeGreaterThan(100);
    expect(share.blue + share.aqua, note).toBeGreaterThanOrEqual(.95);
    expect(share.orange, note).toBeLessThanOrEqual(.05);
    expect(share.violet, note).toBeLessThanOrEqual(.05);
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
