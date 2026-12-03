import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';

/**
 * A website's build film (views/site-stage.tsx, lib/studio/theater/site-run.ts, site-director.ts) as the one run plays it now: twelve section writers spread
 * over the pages, one figure a card with the rest of its team counted by its words ("+3"), a row per section saying where it is, and, when the design and the
 * site map were made before Approve (`prepared`), the board real at once (docs/superpowers/specs/2026-11-27-website-build-speed-and-film-design.md).
 */
const MOCK = '/api/mock/studio';
const LUMEN = 'lumenweddings';
type Opts = { play?: boolean; from?: number; at?: number; prepared?: boolean; stack?: boolean };
const scenario = async (request: APIRequestContext, opts: Opts) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: LUMEN, status: 'BUILDING', oneRun: true, finished: true, ...opts } })).ok()).toBe(true);

const board = (page: Page) => page.locator('.s-site .s-ps');

/** Every figure's words on the board now, and the card each stands over (by the cards' boxes: a tag is drawn over the top edge of its card). */
async function standing(page: Page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('.s-ps [data-crew-anchor]')].map((el) => ({ key: el.dataset.crewAnchor!, r: el.getBoundingClientRect() }));
    const tags = [...document.querySelectorAll<HTMLElement>('.s-crew__tag[data-in]')].filter((el) => Number(getComputedStyle(el).opacity) > 0.5).map((el) => {
      const pill = el.querySelector('.s-crew__pill')!.getBoundingClientRect();
      return { id: el.dataset.crewId!, r: { left: pill.left, right: pill.right, top: pill.top, bottom: pill.bottom }, text: el.textContent ?? '' };
    });
    const on = tags.map((t) => {
      const x = (t.r.left + t.r.right) / 2;
      // the card under it: its top edge a little below the tag (the figure stands between), the tag's middle over it
      const card = cards.find((c) => x >= c.r.left - 2 && x <= c.r.right + 2 && c.r.top >= t.r.bottom - 4 && c.r.top - t.r.bottom < 140);
      return { ...t, card: card?.key ?? null };
    });
    const overlaps = on.flatMap((a, i) => on.slice(i + 1).filter((b) => a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom).map((b) => `${a.text} × ${b.text}`));
    const perCard: Record<string, number> = {};
    for (const t of on) if (t.card) perCard[t.card] = (perCard[t.card] ?? 0) + 1;
    return { on, overlaps, most: Math.max(0, ...Object.values(perCard)) };
  });
}

test.afterEach(async ({ page }) => { await page.goto('about:blank'); });

test.describe('a website being built', () => {
  test('a site map made before Approve: the board, real, within two seconds; no design scene played again', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, { play: true, from: 0, prepared: true });
    await page.goto(`/p/${LUMEN}`);
    await expect(board(page)).toBeVisible({ timeout: 8000 });
    const t0 = Date.now();
    // its cards say where each page really is: no card held as Planned or Drafted while the writers work
    await expect.poll(async () => page.locator('.s-ps .s-pc[data-phase="writing"], .s-ps .s-pc[data-phase="checking"], .s-ps .s-pc[data-phase="ready"]').count(), { timeout: 4000 }).toBeGreaterThan(0);
    expect(Date.now() - t0).toBeLessThan(4000);
    await expect(page.locator('.s-ss-design')).toHaveCount(0);
    await expect(page.locator('.s-ss-dots')).toBeVisible();   // the design, in the strip over the wall
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  test('never more than one figure on a card, and no two figures’ words over each other', async ({ page, request }) => {
    test.setTimeout(120_000);
    await scenario(request, { play: true, from: 0, prepared: true });
    await page.goto(`/p/${LUMEN}`);
    await expect(board(page)).toBeVisible({ timeout: 8000 });
    let most = 0, seen = 0, plus = 0;
    const overlaps = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const s = await standing(page);
      most = Math.max(most, s.most);
      seen = Math.max(seen, s.on.length);
      s.overlaps.forEach((x) => overlaps.add(x));
      plus = Math.max(plus, await page.locator('.s-crew__tag[data-in] .s-crew__plus').count());
      await page.waitForTimeout(500);
    }
    expect(seen, 'figures were drawn at all').toBeGreaterThan(1);
    expect(most, 'figures on one card').toBeLessThanOrEqual(1);
    expect([...overlaps], 'tags over each other').toEqual([]);
    expect(plus, 'a team counted by its lead’s words').toBeGreaterThan(0);
  });

  test('ready with its last page: no check is performed, and none is claimed', async ({ page, request }) => {
    test.setTimeout(150_000);
    await scenario(request, { play: true, from: 2, prepared: true });
    // (on its Build view: the build is over within seconds, and a finished site opens on its Site view)
    await page.goto(`/p/${LUMEN}?view=build`);
    await expect(board(page)).toBeVisible({ timeout: 15_000 });
    // the board says Live once its last page is ready; while it gets there no launch steps are shown and no card sits at Checking for long
    let launch = 0, checkingFor = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 90_000 && !(await page.locator('.s-ps[data-ended]').count())) {
      launch = Math.max(launch, await page.locator('.s-ps__launch').count());
      checkingFor = (await page.locator('.s-ps .s-pc[data-phase="checking"]').count()) ? checkingFor + 1 : 0;
      expect(checkingFor, 'a card kept at Checking').toBeLessThan(6);
      await page.waitForTimeout(500);
    }
    await expect(page.locator('.s-ps[data-ended]')).toBeVisible();
    expect(launch, 'launch steps shown').toBe(0);
    await expect(page.locator('.s-ps-now__label')).toHaveText('Live');
    // every card ready, its rows kept (no picture is taken), and nothing on the page says a check ran
    await expect(page.locator('.s-ps .s-pc[data-key="page:home"]')).toHaveAttribute('data-phase', 'ready');
    await expect(page.locator('.s-ps .s-pc[data-key="page:home"]')).toHaveAttribute('data-view', 'parts');
    const words = await page.locator('body').innerText();
    expect(words).not.toMatch(/Check(ed|ing)? the code|Check(ed|ing)? that every page works|checked on desktop and phone/);
    // a build watched to its end opens the site it made (the Site tab) a moment after it is ready
    await expect(page).toHaveURL(/view=app/, { timeout: 8000 });
  });

  test('a page being made: a row per section, each saying where it is, and how far the page is under it', async ({ page, request }) => {
    await scenario(request, { at: 9, prepared: true });
    await page.goto(`/p/${LUMEN}`);
    await expect(board(page)).toBeVisible({ timeout: 8000 });
    const home = page.locator('.s-ps .s-pc[data-key="page:home"]');
    await expect(home).toHaveAttribute('data-view', 'parts');
    const rows = home.locator('.s-pc-part:not([data-fold])');
    await expect(rows.first()).toBeVisible();
    const states = await rows.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.state));
    expect(states.some((s) => s === 'writing' || s === 'checking'), `rows: ${states.join(', ')}`).toBe(true);
    await expect(home.locator('.s-pc-part em').first()).toHaveText(/Done|Writing|Checking|Queued|Planned|Fixing/);
    await expect(home.locator('.s-pc__words')).toHaveText(/\d+ of \d+ sections/);
    await expect(page.locator('.s-ps-summary__line')).toHaveText(/\d+ of \d+ sections/);
  });
});
