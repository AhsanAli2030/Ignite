import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot } from '../../fixtures';
import { CINDER, CREATURE, DRAWN, isShown } from '../../creature-kit';
import { settled } from '../../settle-kit';

/**
 * The three rooms by eye (docs/superpowers/specs/2026-11-18-character-palettes-design.md): Home, the Build view mid-build and the characters page, each in every
 * character's room and both themes, out/<page>-<character>-<theme>.png (`bun run shots`). They check nothing; the checks are in ../palettes*.spec.ts.
 * The 3D bodies are drawn in software (as the `creature` project does), so a shot is the same on every machine.
 */
test.use({ body: 'gather', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
test.describe.configure({ timeout: 90_000 });

const MOCK = '/api/mock/studio';
const CHARACTERS = ['cinder', 'gather', 'bisque'] as const;
const THEMES = ['dark', 'light'] as const;

/** One project's build held part way, the others as the seed has them. Home's lead is Harbour, 6.5 s into its run (a page made, one in the kiln, the rest to write); the Build view is Lumen Weddings', held where the mock holds a website's build (2 of 4 pages). */
const midBuild = async (request: APIRequestContext, slug: 'harbour' | 'lumenweddings') => {
  expect((await request.post(`${MOCK}/_scenario`, { data: { reset: true } })).ok()).toBe(true);
  expect((await request.post(`${MOCK}/_scenario`, { data: slug === 'harbour' ? { slug, status: 'BUILDING', at: 6.5, finished: true, onePlan: true } : { slug, status: 'BUILDING' } })).ok()).toBe(true);
};

/** The body of the room's character is on the page, where the page has one: Cinder is drawn by Kiln, the others by the creature. A shot does not fail for it. */
const alive = (page: Page, character: string) => isShown(page, character === 'cinder' ? CINDER : CREATURE, 15_000).catch(() => {});

for (const character of CHARACTERS) for (const theme of THEMES) {
  test.describe(`${character}, ${theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(DRAWN);
      // Cinder is the older switch (`studio-body`), not a stored choice: a stored `studio-character = cinder` reads as Gather
      await page.addInitScript(([c, t]) => { localStorage.setItem(c === 'cinder' ? 'studio-body' : 'studio-character', c); localStorage.setItem('theme', t); }, [character, theme]);
    });

    test('home', async ({ page, request }) => {
      await midBuild(request, 'harbour');
      await page.goto('/');
      await expect(page.locator('.k-plist')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => page.locator('.k-plist__lead .s-build-part[data-b="hot"]').count(), { timeout: 15_000 }).toBeGreaterThan(0);
      await alive(page, character);
      await settled(page);
      await shot(page, `home-${character}-${theme}`);
    });

    test('build', async ({ page, request }) => {
      await midBuild(request, 'lumenweddings');
      await page.goto('/p/lumenweddings?view=build');
      await expect(page.locator('.s-build-state[data-state="running"]')).toBeVisible();
      await expect(page.locator('.s-build-counts')).toHaveText(/2 of 4 (pages|routes)/);
      await page.evaluate(() => document.fonts.ready);
      await alive(page, character);
      await settled(page);
      await shot(page, `build-${character}-${theme}`);
    });

    test('characters', async ({ page }) => {
      await page.goto('/characters');
      await expect(page.locator('.s-chars__line')).toHaveAttribute('data-drawn', 'yes', { timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);
      // they come down onto their lines one after another: wait until nothing moves
      const feet = () => page.evaluate(() => {
        const { lineup } = document.querySelector('.s-chars__canvas') as unknown as { lineup: { state(n: string): { y: number; h: number } } };
        return ['gather', 'bisque'].map((n) => { const { y, h } = lineup.state(n); return `${y.toFixed(1)}/${h.toFixed(1)}`; }).join(' ');
      });
      let last = '';
      await expect.poll(async () => { const now = await feet(); const still = now === last; last = now; return still; }, { timeout: 20_000, intervals: [400] }).toBe(true);
      await settled(page);
      await shot(page, `characters-${character}-${theme}`);
    });
  });
}
