import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect } from '../fixtures';

/**
 * The one canvas can be read (theater/canvas.tsx `FLOOR`): at rest its camera frames what matters now at a zoom where a 15 px word is 12 px on screen or
 * more, on the Brief view and on the Build view, at 1440, 1100 and 390 wide. Overview is the whole, small on purpose, and a region or a scene flies back
 * to a frame that can be read. The Build view's head and foot fit: the scenes never run past the head, and none of the controls covers another.
 */
const MOCK = '/api/mock/studio';
const FLOOR = 0.8;
const SIZES = [[1440, 900], [1100, 800], [390, 844]] as const;
const harbour = async (request: APIRequestContext, status: string, data: Record<string, unknown> = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, onePlan: true, finished: true, ...data } })).ok()).toBe(true);

/** The camera's zoom (React Flow's viewport scale) once it has held still for 600 ms. */
async function restZoom(page: Page, root: string) {
  const read = () => page.locator(`${root} .react-flow__viewport`).evaluate((el) => (el as HTMLElement).style.transform);
  let last = '', since = Date.now();
  await expect.poll(async () => {
    const now = await read();
    if (now !== last) { last = now; since = Date.now(); }
    return Date.now() - since;
  }, { message: 'the camera is at rest', timeout: 25_000, intervals: [150] }).toBeGreaterThanOrEqual(600);
  return Number(/scale\(([\d.]+)\)/.exec(last)?.[1] ?? Number.NaN);
}

/** The boxes of the elements `sel` finds (drawn ones) that cover one another by more than a pixel, as "a × b"; and any outside `within`. */
const crowded = (page: Page, sel: string, within: string) => page.evaluate(([s, w]) => {
  const box = document.querySelector(w)!.getBoundingClientRect();
  const els = [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const name = (e: HTMLElement) => (e.getAttribute('aria-label') ?? e.textContent ?? e.className).trim().slice(0, 24);
  const out: string[] = [];
  for (let i = 0; i < els.length; i++) {
    const a = els[i].getBoundingClientRect();
    if (a.left < box.left - 1 || a.right > box.right + 1 || a.top < box.top - 1 || a.bottom > box.bottom + 1) out.push(`${name(els[i])} outside`);
    for (let j = i + 1; j < els.length; j++) {
      const b = els[j].getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(`${name(els[i])} × ${name(els[j])}`);
    }
  }
  return out;
}, [sel, within] as const);

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the Brief view’s canvas can be read', () => {
  for (const [w, h] of SIZES) {
    test(`${w} wide: at rest the camera frames the workflows at the floor or closer, Overview is the whole, and Workflows flies back`, async ({ page, request }) => {
      await harbour(request, 'DRAFTING');
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/p/harbour');
      if (w < 761) {
        await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
        await page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).click();
      } else if (w < 1200) await page.locator('.s-brief-split > .k-rail[aria-label="Map"]').click();   // a narrower window opens with the map folded
      const pane = page.locator('.s-brief-canvas');
      await expect(pane.locator('.theater[data-fitted]')).toBeVisible({ timeout: 15_000 });
      expect(await restZoom(page, '.s-brief-canvas')).toBeGreaterThanOrEqual(FLOOR - 0.001);
      // what matters now is in the frame: the workflows' heading is inside the pane
      const heading = await pane.locator('[data-key="region:workflows"] h2').boundingBox(), box = (await pane.boundingBox())!;
      expect(heading && heading.y >= box.y && heading.y + heading.height <= box.y + box.height && heading.x >= box.x - 1, 'the workflows’ heading is in the frame').toBe(true);
      const regions = pane.getByRole('group', { name: 'Show on the canvas' });
      await regions.getByRole('button', { name: 'Overview' }).click();
      expect(await restZoom(page, '.s-brief-canvas'), 'the whole world, small on purpose').toBeLessThan(FLOOR);
      await regions.getByRole('button', { name: 'Workflows' }).click();
      expect(await restZoom(page, '.s-brief-canvas')).toBeGreaterThanOrEqual(FLOOR - 0.001);
      expect(await crowded(page, '.s-brief-canvas [role="group"][aria-label="Show on the canvas"] button', '.s-brief-canvas'), 'the regions fit the pane').toEqual([]);
    });
  }
});

test.describe('the Build view’s canvas can be read, and its head and foot fit', () => {
  for (const [w, h] of SIZES) {
    test(`${w} wide: building, the camera is at the floor or closer; the scenes fit the head; Overview is the whole and a scene flies back`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await harbour(request, 'BUILDING', { at: 45 });
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/p/harbour?view=build');
      await expect(page.locator('.s-bc [data-key^="page:"]:is([data-state="writing"], [data-state="checking"], [data-state="fixing"])')).toHaveCount(1, { timeout: 15_000 });
      expect(await restZoom(page, '.s-bc')).toBeGreaterThanOrEqual(FLOOR - 0.001);
      // the scenes: none past the head, none over another, the one playing named
      const rail = page.locator('ol.s-build-rail');
      expect(await rail.evaluate((el) => el.scrollWidth - el.clientWidth), 'the scenes fit the head').toBeLessThanOrEqual(1);
      expect(await crowded(page, 'ol.s-build-rail > li', 'ol.s-build-rail')).toEqual([]);
      expect(await crowded(page, '.s-build-head > :is(.s-build-state, ol.s-build-rail, .s-build-open, .s-build-cost)', '.s-build-head')).toEqual([]);
      await expect(rail.locator('[aria-current="step"]')).toContainText('Pages');
      const foot = page.locator('.s-bc__foot');
      expect(await crowded(page, '.s-bc__foot > *', '.s-bc')).toEqual([]);
      await foot.getByRole('button', { name: 'Overview' }).click();
      expect(await restZoom(page, '.s-bc'), 'the whole, small on purpose').toBeLessThan(FLOOR);
      await rail.getByRole('button', { name: /^Pages/ }).click();
      expect(await restZoom(page, '.s-bc')).toBeGreaterThanOrEqual(FLOOR - 0.001);
    });

    test(`${w} wide: watching a finished build, the replay's controls never cover one another and it ends on a frame that can be read`, async ({ page, request }) => {
      test.setTimeout(90_000);
      await harbour(request, 'LIVE');
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/p/harbour?view=build');
      const foot = page.locator('.s-bc__foot');
      expect(await restZoom(page, '.s-bc'), 'a finished build rests on a frame that can be read').toBeGreaterThanOrEqual(FLOOR - 0.001);
      await foot.getByRole('button', { name: 'Watch the build' }).click();
      await expect(foot.getByRole('button', { name: 'Done watching' })).toBeVisible();
      expect(await crowded(page, '.s-bc__foot > *', '.s-bc')).toEqual([]);
      expect(await page.locator('ol.s-build-rail').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await crowded(page, 'ol.s-build-rail > li', 'ol.s-build-rail')).toEqual([]);
    });
  }
});

/**
 * The canvas's pieces can be pressed (theater/inspect.tsx, nodes.tsx): a role on a workflow's card shows what it can do (its moves stay in its colour, the
 * others dim, a line lists them), a press on a piece opens what there is to know about it beside it, never over it, and the brief still opens on its sentence.
 */
test.describe('the canvas’s pieces answer a press', () => {
  /** How strongly a move is drawn: the opacity of its line, found by the words on its label. */
  const strength = (page: Page, words: string) => page.locator('.s-brief-canvas div[data-key^="move:"]', { hasText: words }).first()
    .evaluate((el) => Number(getComputedStyle(document.querySelector(`g[data-key="${CSS.escape(el.getAttribute('data-key')!)}"]`)!).opacity));

  test('a role pressed on a workflow’s card: its moves stay, the others dim, and a line says what it can do; a second compares; Esc lets go', async ({ page, request }) => {
    await harbour(request, 'DRAFTING');
    await page.goto('/p/harbour');
    const pane = page.locator('.s-brief-canvas');
    await expect(pane.locator('.theater[data-fitted]')).toBeVisible({ timeout: 15_000 });
    const card = pane.locator('[data-key="flow:appointmentFlow"]');
    const role = (name: string) => card.getByRole('group', { name: 'Who can do what' }).getByRole('button', { name: `What ${name} can do` });
    await role('Physio').click();
    await expect(role('Physio')).toHaveAttribute('aria-pressed', 'true');
    await expect(card.getByRole('status')).toHaveText('Physio can: Finish');
    await expect.poll(() => strength(page, 'Finish')).toBe(1);
    await expect.poll(() => strength(page, 'Check in'), 'a move another role makes dims').toBeLessThan(0.5);
    await role('Front desk').click();
    await expect(card.getByRole('status')).toContainText('Front desk can: Check in');
    await expect.poll(() => strength(page, 'Check in'), 'the second role’s moves are back').toBe(1);
    await page.keyboard.press('Escape');
    await expect(role('Physio')).toHaveAttribute('aria-pressed', 'false');
    await expect(role('Front desk')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => strength(page, 'Finish')).toBe(1);
  });

  test('a press on a move opens what there is to know about it beside it, not over it, and the brief opens on its sentence; Esc closes it', async ({ page, request }) => {
    await harbour(request, 'DRAFTING');
    await page.goto('/p/harbour');
    const pane = page.locator('.s-brief-canvas');
    await expect(pane.locator('.theater[data-fitted]')).toBeVisible({ timeout: 15_000 });
    const label = pane.locator('div[data-key^="move:"]', { hasText: 'Check in' }).first();
    await label.click();
    const pop = pane.getByRole('dialog', { name: 'Check in' });
    await expect(pop).toContainText('Who makes it');
    await expect(pop).toContainText('Front desk');
    const a = (await label.boundingBox())!, b = (await pop.boundingBox())!;
    expect(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 0 || Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 0, 'the popover is beside the move, not over it').toBe(true);
    await expect(page.locator('.s-brief-doc .is-lit').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pop).toHaveCount(0);
  });
});

/** The character on the canvas stands whole in front of the card it is on (creature/live.ts `sizeAt`, `data-cinder-whole`): never sunk behind its edge, never under it. */
test.describe('the character on the canvas', () => {
  test.use({ body: 'gather' });
  test('on the page being written: what is at its middle is the character, all of it is drawn, and it stands on the card’s edge', async ({ page, request }) => {
    test.setTimeout(90_000);
    await harbour(request, 'BUILDING', { at: 45 });
    await page.goto('/p/harbour?view=build');
    const writing = '.s-bc [data-key^="page:"]:is([data-state="writing"], [data-state="checking"], [data-state="fixing"])';
    await expect(page.locator(writing)).toHaveCount(1, { timeout: 15_000 });
    // at rest on the card: its box has held still for a moment
    let last = '', since = Date.now();
    await expect.poll(async () => {
      const now = await page.evaluate(() => { const r = document.querySelector('.k-creature__hit')?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map(Math.round).join() : ''; });
      if (now !== last) { last = now; since = Date.now(); }
      return now && Date.now() - since;
    }, { message: 'the character is at rest', timeout: 30_000, intervals: [200] }).toBeGreaterThanOrEqual(800);
    expect(await page.evaluate((sel) => {
      const hit = document.querySelector('.k-creature__hit')!, r = hit.getBoundingClientRect(), card = document.querySelector(sel)!.getBoundingClientRect();
      const s = Number(/scale\(([\d.]+)\)/.exec((document.querySelector('.k-creature') as HTMLElement).style.transform)?.[1] ?? 1), mid = r.left + r.width / 2;
      return { front: document.elementFromPoint(mid, r.top + r.height / 2) === hit, whole: r.height >= (76 + 8) * s - 1.5, on: r.bottom <= card.top + 2 && mid >= card.left && mid <= card.right };
    }, writing)).toEqual({ front: true, whole: true, on: true });
  });
});
