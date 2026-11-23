import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot } from '../../fixtures';
import { settled } from '../../settle-kit';

/** The Build view of a plan that waits (an old project at Ready to build) beside plan-ready.html and technical-plan.html (`bun run shots`). They check nothing; the checks are in ../build-plan.spec.ts. */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, onePlan: true } })).ok()).toBe(true);

async function open(page: Page, path = '/p/harbour?view=build') {
  await page.goto(path);
  await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe('the Build view of a plan that waits, beside its artifacts', () => {
  test('plan-ready', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await open(page);
    await settled(page);
    await shot(page, 'plan-ready');
    await artifact('plan-ready');
  });

  test('plan-ready-1280-light', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await settled(page);
    await shot(page, 'plan-ready-1280-light');
    await artifact('plan-ready', { theme: 'light', as: 'plan-ready-1280-light' });
  });

  test('plan-ready-1100', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await settled(page);
    await shot(page, 'plan-ready-1100');
    await artifact('plan-ready', { as: 'plan-ready-1100' });
  });

  test('technical-plan-1100', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await settled(page);
    await shot(page, 'technical-plan-1100');
    await artifact('technical-plan', { view: 'technical', as: 'technical-plan-1100' });
  });});
