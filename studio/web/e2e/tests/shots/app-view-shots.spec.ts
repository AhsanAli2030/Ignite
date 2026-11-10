import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot } from '../../fixtures';
import { settled } from '../../settle-kit';

/** The App view beside live.html (`bun run shots`). It checks nothing; the checks are in ../app-view.spec.ts. */
const MOCK = '/api/mock/studio';
const ASK = 'Put a Book appointment button at the top of Today';
const input = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });

/** Harbour live with live.html's earlier changes, and the composer holding the next request. */
const live = async (page: Page, request: APIRequestContext) => {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'LIVE', changes: true, finished: true, onePlan: true } })).ok()).toBe(true);
  await page.goto('/p/harbour');
  await expect(page.frameLocator('.s-live-frame iframe').getByRole('main')).toBeVisible();
  await expect(page.locator('.k-deviceframe__page-path')).toHaveText('/today');   // the app said where it landed
  await page.evaluate(() => document.fonts.ready);
  await input(page).fill(ASK);
  await settled(page);
};

test.describe('the App view beside its artifact', () => {
  test('versions', async ({ page, request }) => {
    await live(page, request);
    await page.getByRole('button', { name: 'Versions' }).click();
    await settled(page);
    await shot(page, 'live-versions');
  });
});
