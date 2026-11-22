import type { APIRequestContext } from '@playwright/test';
import { test, expect } from '../fixtures';

/**
 * Which room the page is in (docs/superpowers/specs/2026-11-18-character-palettes-design.md §2, §6): the character chosen in this browser is the palette on
 * <html data-palette> before first paint, and its tokens are the UI Contract's. Cinder is Kiln: no attribute. Nothing stored is Gather's. Cinder is not
 * a choice any more (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.1): it is only the older switch, `studio-body = cinder`.
 * The values below are the UI Contract's (dark, light); `focusEdge` is the same in every room.
 */
test.use({ body: 'gather' });   // the fixture's `studio-body = cinder` is the older switch: only the test about it keeps it

const ROOMS = {
  cinder:  { palette: null,      ember: ['#ff5a00', '#ff5a00'] },   // Kiln's own tokens
  gather:  { palette: 'gather',  ember: ['#2b7fff', '#1f6fff'], focus: ['#e1e4e9', '#1b1d21'], canvasLight: '#f1f3f5', onFocus: ['#0b0c0f', '#ffffff'] },   // blue (docs/superpowers/specs/2026-11-22-gather-and-bisque-design.md §4.2)
  bisque:  { palette: 'bisque',  ember: ['#9c80f8', '#8b6ee3'], focus: ['#e4e3e9', '#1d1c21'], canvasLight: '#f3f2f5', onFocus: ['#0c0c0f', '#ffffff'] },
} as const;
type Name = keyof typeof ROOMS;
const NAMES = Object.keys(ROOMS) as Name[];
const THEMES = ['dark', 'light'] as const;
const FOCUS_EDGE = { dark: 'rgba(11, 12, 15, 0.85)', light: 'rgba(255, 255, 255, 0.9)' };
const MOCK = '/api/mock/studio';

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };

/** This browser's character and theme, set before the page's own scripts run. Cinder is the older switch: a stored `studio-character = cinder` alone reads as Gather. */
const stored = (page: import('@playwright/test').Page, character: Name, theme: (typeof THEMES)[number]) =>
  page.addInitScript(([c, t]) => { localStorage.setItem(c === 'cinder' ? 'studio-body' : 'studio-character', c); localStorage.setItem('theme', t); }, [character, theme]);

/** Records `<html data-palette>` at DOMContentLoaded (`__palette`) and what it was each time it changed (`__was`): a room that flashed another palette first leaves a non-null there. */
const watchPalette = (page: import('@playwright/test').Page) => page.addInitScript(() => {
  const w = window as unknown as { __palette?: string | null; __was: (string | null)[] };
  w.__was = [];
  new MutationObserver((ms) => ms.forEach((m) => w.__was.push(m.oldValue))).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-palette'], attributeOldValue: true });
  document.addEventListener('DOMContentLoaded', () => { w.__palette = document.documentElement.dataset.palette ?? null; });
});

/** A token's value as the stylesheet wrote it, as six-digit lower-case hex (Kiln writes `#fff`). */
const hex6 = (v: string) => { v = v.trim().toLowerCase(); return /^#[0-9a-f]{3}$/.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}` : v; };
/** What the root computes for a token. */
const token = async (page: import('@playwright/test').Page, name: string) =>
  hex6(await page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n), name));

/**
 * Every element (and its ::before / ::after) whose colour, background, border, outline or shadow is an orange-family hue (hue 0..60 or 330..360, saturation >= .3,
 * lightness .15..95): Kiln's heat where a room is not Kiln's. Not Studio's own, so skipped: the apps' own pages drawn as previews (page sketches, mock site tiles, page
 * thumbnails) and Cinder's pixels. A hit names the element and the property.
 */
const orangeIn = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const SKIP = '.s-build-page, .s-fm-node, .s-home-m, .s-home-pg, [data-look], .k-cinder, .k-cinder-layer, .k-creature-layer';
  const props = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor', 'boxShadow'] as const;
  // the status colours (error red, warning amber, the usage chart's) are hues of the same family and not the room's to change: exempt by value
  const probe = document.body.appendChild(document.createElement('i'));
  const status = new Set(['--danger', '--danger-soft', '--warning', '--warning-soft', '--stage-danger', '--stage-warning', '--usage-2', '--usage-4'].map((t) => {
    probe.style.color = `var(${t})`;
    return getComputedStyle(probe).color.match(/\d+/g)!.slice(0, 3).join();
  }));
  probe.remove();
  const orange = (c: string) => {
    for (const m of c.matchAll(/rgba?\(([^)]*)\)|color\(srgb ([^)]*)\)/g)) {
      const n = (m[1] ?? m[2]).split(/[\s,/]+/).filter(Boolean).map(Number);
      if (m[1] && status.has(n.slice(0, 3).join())) continue;
      const [r, g, b] = m[1] ? n.slice(0, 3).map((v) => v / 255) : n.slice(0, 3), a = n[3] ?? 1;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      if (a < .04 || !d) continue;
      const s = d / (1 - Math.abs(2 * l - 1));
      const h = ((mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
      if (s >= .3 && l >= .15 && l <= .95 && (h < 60 || h >= 330)) return true;
    }
    return false;
  };
  const hits: string[] = [];
  for (const el of document.querySelectorAll('*')) {
    if (el.closest(SKIP)) continue;
    for (const pseudo of [null, '::before', '::after']) {
      const cs = getComputedStyle(el, pseudo);
      if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
      for (const p of props) if (orange(cs[p])) hits.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).trim().replace(/\s+/g, '.')}${pseudo ?? ''} ${p} ${cs[p]}`);
    }
  }
  return hits;
});

const building = async (request: APIRequestContext) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'lumenweddings', status: 'BUILDING' } })).ok()).toBe(true);

test.describe('the room', () => {
  for (const theme of THEMES) for (const name of NAMES) {
    test(`each character's room is on <html> before first paint: ${name}, ${theme}`, async ({ page }) => {
      await stored(page, name, theme);
      await watchPalette(page);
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
    // what is stored and what room the first paint is in: a stored choosable value wins, then `studio-body = cinder` is Kiln's, then Gather's (hazard H1)
    const READS: { stored: string | null; body: boolean; palette: string | null; note: string }[] = [
      { stored: 'clinker', body: false, palette: 'gather', note: 'Clinker is gone: a stored clinker reads as Gather' },
      { stored: 'clinker', body: true, palette: null, note: 'a stored clinker with the older switch is Cinder' },
      { stored: 'cinder', body: false, palette: 'gather', note: 'a stored cinder alone is no choice: Gather' },
      { stored: 'cinder', body: true, palette: null, note: 'a stored cinder with the older switch is Cinder (Kiln)' },
      { stored: 'bisque', body: true, palette: 'bisque', note: 'a stored choosable value wins over the older switch' },
      { stored: 'garbage', body: false, palette: 'gather', note: 'garbage is Gather' },
      { stored: 'garbage', body: true, palette: null, note: 'garbage with the older switch is Cinder' },
    ];
    for (const r of READS) {
      test(`stored ${r.stored}${r.body ? ' with studio-body = cinder' : ''}: ${r.note}`, async ({ page }) => {
        await page.addInitScript(([c, b]) => { localStorage.setItem('studio-character', c as string); if (b) localStorage.setItem('studio-body', 'cinder'); }, [r.stored, r.body]);
        await watchPalette(page);
        await page.goto('/');
        await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeVisible();
        expect(await page.evaluate(() => (window as unknown as { __palette?: string | null }).__palette)).toBe(r.palette);
        expect((await page.evaluate(() => (window as unknown as { __was: (string | null)[] }).__was)).filter((v) => v !== null)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.dataset.palette ?? null)).toBe(r.palette);
      });
    }
    test('storage that cannot be read is Gather’s room, from the first paint', async ({ page }) => {
      await page.addInitScript(() => {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function (k: string) { if (k === 'studio-character') throw new Error('blocked'); return get.call(this, k); };
      });
      await watchPalette(page);
      await page.goto('/');
      await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { __palette?: string | null }).__palette)).toBe('gather');
      expect((await page.evaluate(() => (window as unknown as { __was: (string | null)[] }).__was)).filter((v) => v !== null)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.dataset.palette ?? null)).toBe('gather');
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

  for (const name of ['gather', 'bisque'] as const) {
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
    await stored(page, 'gather', 'dark');
    await page.goto('/p/lumenweddings?view=build');
    await expect(page.locator('.s-build-state[data-state="running"]')).toBeVisible();
    const live = page.locator('.k-live').first();
    await expect(live).toBeVisible();
    expect(await live.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(43, 127, 255)');
    expect(await orangeIn(page)).toEqual([]);   // nothing Studio draws is still Kiln's orange
  });

  test('Home’s first read, in Gather’s room, has no orange while its parts land', async ({ page, request }) => {
    await request.post(`${MOCK}/_firstread`, { data: { pace: 'key' } });
    try {
      await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
      await stored(page, 'gather', 'dark');
      await page.goto('/');
      await page.getByRole('textbox', { name: 'Describe what to build' }).fill('A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day');
      await expect(page.locator('.s-fr-sheet .s-fr-part[data-fr-key][data-state="in"]')).toHaveCount(8, { timeout: 15_000 });
      expect(await orangeIn(page)).toEqual([]);
      // a part is hot only where it lands (the ember tint, border and text): hold every chip and page hot at once, and let the 90 ms heat transition end
      await page.evaluate(() => document.querySelectorAll('.s-fr-part').forEach((el) => el.setAttribute('data-hot', '')));
      await page.waitForTimeout(300);
      expect(await orangeIn(page)).toEqual([]);
    } finally { await request.post(`${MOCK}/_firstread`, { data: { pace: 'subscription' } }); }
  });

  test('an inner dark log keeps the room’s heat', async ({ page, request }) => {
    await building(request);
    await stored(page, 'gather', 'light');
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
