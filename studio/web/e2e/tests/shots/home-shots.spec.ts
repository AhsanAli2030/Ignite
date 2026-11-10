import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot } from '../../fixtures';
import { settled } from '../../settle-kit';

/**
 * Home beside home.html: a picture of each state for the pass that reads the pairs (`bun run shots`). They check nothing; the checks are in ../home.spec.ts.
 * Home is held mid-build, still: the lead's page part made, a part in the kiln.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string, o: { slug?: string; at?: number } = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: o.slug ?? 'harbour', status, at: o.at, finished: true, onePlan: true } })).ok()).toBe(true);
/** Harbour's build held 6.5 s in: Today has its top and first section made, its second in the kiln, its third still raw. */
const midBuild = (request: APIRequestContext) => scenario(request, 'BUILDING', { at: 6.5 });
const lead = (page: Page) => page.locator('.k-plist__lead > .k-ptile');
/** The states of a tile's page parts, top first ('in', 'hot', 'raw', 'failed'), read at one moment. */
const parts = (t: ReturnType<Page['locator']>) => t.evaluate((el) => [...el.querySelectorAll('.s-build-part')].map((p) => p.getAttribute('data-b')).join(' '));
/** Made parts, the one in the kiln, and raw ones still to write: the whole story of a page being made. */
const MID = /^(in )+hot( raw)+$/;
const inKiln = (page: Page) => expect.poll(() => parts(lead(page)), { timeout: 15_000 }).toMatch(MID);

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator('.k-plist')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function home(page: Page, request: APIRequestContext) {
  await midBuild(request);
  await open(page);
  await inKiln(page);
  await settled(page);
}

test.describe('home beside home.html', () => {
  test('home-1440-dark', async ({ page, request, artifact }) => {
    await home(page, request);
    await shot(page, 'home');
    await artifact('home');
  });

  test('home-1280-light', async ({ page, request, artifact }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await home(page, request);
    await shot(page, 'home-1280-light');
    await artifact('home', { theme: 'light', as: 'home-1280-light' });
  });

  test('home-1440-light', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await home(page, request);
    await shot(page, 'home-1440-light');
    await artifact('home', { theme: 'light', as: 'home-1440-light' });
  });

  test('home-1100-light', async ({ page, request, artifact }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await home(page, request);
    await shot(page, 'home-1100-light');
    await artifact('home', { theme: 'light', as: 'home-1100-light' });
  });

  test('home-1100', async ({ page, request, artifact }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await home(page, request);
    await shot(page, 'home-1100');
    await artifact('home', { as: 'home-1100' });
  });

  test('home-technical', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await home(page, request);
    await shot(page, 'home-technical');
    await artifact('home', { view: 'technical', as: 'home-technical' });
  });

  test('home-shelf: Live and Archived', async ({ page, request, artifact }) => {
    const toShelf = async (p: Page) => {
      await p.getByRole('button', { name: /^Archived/ }).click();
      await p.locator('#s-home-shelf').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await p.mouse.move(0, 0);
      await p.waitForTimeout(400);
    };
    await home(page, request);
    await toShelf(page);
    await settled(page);
    await shot(page, 'home-shelf');
    await artifact('home', { as: 'home-shelf', act: toShelf });
  });

  test('home-shelf-light: Live and Archived', async ({ page, request, artifact }) => {
    const toShelf = async (p: Page) => {
      await p.getByRole('button', { name: /^Archived/ }).click();
      await p.locator('#s-home-shelf').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await p.mouse.move(0, 0);
      await p.waitForTimeout(400);
    };
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await home(page, request);
    await toShelf(page);
    await settled(page);
    await shot(page, 'home-shelf-light');
    await artifact('home', { theme: 'light', as: 'home-shelf-light', act: toShelf });
  });
});
