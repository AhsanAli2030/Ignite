import type { APIRequestContext } from '@playwright/test';
import { test, expect, shot } from '../../fixtures';

/**
 * A website's build film held at moments of its one run (`bun run shots`), to look at by eye: the board a few seconds in, mid-way, near the end, with its
 * site map made before Approve, and the old pile-up (`stack`: every writer on the first page) beside it. They check nothing; the checks are in
 * ../site-build-film.spec.ts.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, data: Record<string, unknown>) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'lumenweddings', status: 'BUILDING', oneRun: true, finished: true, ...data } })).ok()).toBe(true);

for (const [name, data] of [
  ['site-build-prepared-4s', { at: 4, prepared: true }],
  ['site-build-prepared-9s', { at: 9, prepared: true }],
  ['site-build-prepared-16s', { at: 16, prepared: true }],
  ['site-build-prepared-26s', { at: 26, prepared: true }],
  ['site-build-cold-12s', { at: 12 }],
  ['site-build-stack-9s', { at: 9, prepared: true, stack: true }],
] as const) {
  test(name, async ({ page, request }) => {
    await scenario(request, data);
    await page.goto('/p/lumenweddings');
    await expect(page.locator('.s-site')).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);   // the crew lands, the cards settle
    await shot(page, name);
  });
}
