import type { APIRequestContext } from '@playwright/test';
import { test, expect } from '../fixtures';

/**
 * Which room the page is in (docs/superpowers/specs/2026-11-18-character-palettes-design.md §2, §6): the character chosen in this browser is the palette on
 * <html data-palette> before first paint, and its tokens are the UI Contract's. Cinder is Kiln: no attribute. Nothing stored is Gather's.
 * The values below are the UI Contract's (dark, light); `focusEdge` is the same in every room.
 */
test.use({ body: 'gather' });   // the fixture's `studio-body = cinder` is the older switch: only the test about it keeps it

const ROOMS = {
  cinder:  { palette: null,      ember: ['#ff5a00', '#ff5a00'] },   // Kiln's own tokens
  clinker: { palette: 'clinker', ember: ['#2b7fff', '#1f6fff'], focus: ['#e1e4e9', '#1b1d21'], canvasLight: '#f1f3f5', onFocus: ['#0b0c0f', '#ffffff'] },
  gather:  { palette: 'gather',  ember: ['#08bcbc', '#05a7a7'], focus: ['#dfe5e5', '#191e1e'], canvasLight: '#f0f4f3', onFocus: ['#090d0d', '#ffffff'] },
  bisque:  { palette: 'bisque',  ember: ['#9c80f8', '#8b6ee3'], focus: ['#e4e3e9', '#1d1c21'], canvasLight: '#f3f2f5', onFocus: ['#0c0c0f', '#ffffff'] },
} as const;
type Name = keyof typeof ROOMS;
const NAMES = Object.keys(ROOMS) as Name[];
const THEMES = ['dark', 'light'] as const;
const FOCUS_EDGE = { dark: 'rgba(11, 12, 15, 0.85)', light: 'rgba(255, 255, 255, 0.9)' };
const MOCK = '/api/mock/studio';

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };

/** This browser's character and theme, set before the page's own scripts run. */
const stored = (page: import('@playwright/test').Page, character: Name, theme: (typeof THEMES)[number]) =>
  page.addInitScript(([c, t]) => { localStorage.setItem('studio-character', c); localStorage.setItem('theme', t); }, [character, theme]);

/** A token's value as the stylesheet wrote it, as six-digit lower-case hex (Kiln writes `#fff`). */
const hex6 = (v: string) => { v = v.trim().toLowerCase(); return /^#[0-9a-f]{3}$/.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}` : v; };
/** What the root computes for a token. */
const token = async (page: import('@playwright/test').Page, name: string) =>
  hex6(await page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n), name));

const building = async (request: APIRequestContext) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'lumenweddings', status: 'BUILDING' } })).ok()).toBe(true);

test.describe('the room', () => {
  for (const theme of THEMES) for (const name of NAMES) {
    test(`each character's room is on <html> before first paint: ${name}, ${theme}`, async ({ page }) => {
      await stored(page, name, theme);
      await page.addInitScript(() => {
        const w = window as unknown as { __palette?: string | null; __was: (string | null)[] };
        w.__was = [];
        // what the attribute was each time it changed: a room that flashed another palette first leaves it here
        new MutationObserver((ms) => ms.forEach((m) => w.__was.push(m.oldValue))).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-palette'], attributeOldValue: true });
        document.addEventListener('DOMContentLoaded', () => { w.__palette = document.documentElement.dataset.palette ?? null; });
      });
      await page.goto('/');
      await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeVisible();
      const room = ROOMS[name];
      expect(await page.evaluate(() => (window as unknown as { __palette?: string | null }).__palette)).toBe(room.palette);
      expect((await page.evaluate(() => (window as unknown as { __was: (string | null)[] }).__was)).filter((v) => v !== null)).toEqual([]);   // never one palette over another
      expect(await page.evaluate(() => document.documentElement.dataset.palette ?? null)).toBe(room.palette);
      expect(await token(page, '--ember')).toBe(room.ember[theme === 'dark' ? 0 : 1]);
    });
  }

  test.describe('the older switch', () => {
    test('nothing stored is Gather’s room', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-palette', 'gather');
    });
    test.describe('with studio-body = cinder', () => {
      test.use({ body: 'cinder' });
      test('is Kiln’s: no attribute', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeVisible();
        expect(await page.evaluate(() => [localStorage.getItem('studio-body'), localStorage.getItem('studio-character'), document.documentElement.dataset.palette ?? null])).toEqual(['cinder', null, null]);
      });
    });
  });

  for (const name of ['clinker', 'gather', 'bisque'] as const) {
    test(`a light page in ${name} has light tokens`, async ({ page }) => {
      await stored(page, name, 'light');
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      const room = ROOMS[name];
      expect(await token(page, '--on-primary')).toBe('#ffffff');
      expect(await token(page, '--canvas')).toBe(room.canvasLight);
      expect(await token(page, '--focus')).toBe(room.focus[1]);
    });
  }

  test('the build in progress glows in the room’s colour', async ({ page, request }) => {
    await building(request);
    await stored(page, 'clinker', 'dark');
    await page.goto('/p/lumenweddings?view=build');
    await expect(page.locator('.s-build-state[data-state="running"]')).toBeVisible();
    const live = page.locator('.k-live').first();
    await expect(live).toBeVisible();
    expect(await live.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(43, 127, 255)');
    // nothing in the document is still Kiln's orange: a hit names the element
    const orange = await page.evaluate(() => {
      const props = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'boxShadow'] as const;
      const hits: string[] = [];
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        for (const p of props) if (cs[p].includes('255, 90, 0')) hits.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).trim().replace(/\s+/g, '.')} ${p}`);
      }
      return hits;
    });
    expect(orange).toEqual([]);
  });

  test('an inner dark log keeps the room’s heat', async ({ page, request }) => {
    await building(request);
    await stored(page, 'clinker', 'light');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await page.goto('/p/lumenweddings?view=build');
    const log = page.locator('.s-build-side [data-theme="dark"]').first();
    await expect(log).toBeVisible();
    expect(hex6(await log.evaluate((e) => getComputedStyle(e).getPropertyValue('--ember')))).toBe('#2b7fff');
  });

  for (const theme of THEMES) {
    test(`the person’s marks are ink with an edge: gather, ${theme}`, async ({ page }) => {
      await stored(page, 'gather', theme);
      await page.goto('/');
      await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeVisible();
      await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div class="s-point" data-on></div><span class="s-point-n">1</span>'));
      const room = ROOMS.gather, i = theme === 'dark' ? 0 : 1;
      const point = await page.locator('.s-point').evaluate((e) => { const c = getComputedStyle(e); return { border: c.borderTopColor, shadow: c.boxShadow }; });
      expect(point.border).toBe(rgb(room.focus[i]));
      expect(point.shadow).toContain(FOCUS_EDGE[theme]);
      expect(await page.locator('.s-point-n').evaluate((e) => getComputedStyle(e).color)).toBe(rgb(room.onFocus[i]));
      // Tab onto the first button: its ring is the room's ink too
      for (let n = 0; n < 12 && !(await page.evaluate(() => document.activeElement?.tagName === 'BUTTON')); n++) await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BUTTON');
      expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineColor)).toBe(rgb(room.focus[i]));
    });
  }
});
