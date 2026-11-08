import { test, expect } from '@playwright/test';
import path from 'node:path';
import { api, shot, signIn, slugOf, untilJobEnds, type JobRow } from './common';

/**
 * Task 16R: a change asked for in the App view with two pictures attached (a vision run): the pictures reach the change agent, which can
 * say what is in them; the job lists them; the change lands as a version. App `STUDIO_REAL_SLUG` (default: the app app-setup.real.ts made) must be built and live.
 */
const SLUG = slugOf();
const IMAGES = ['red-circle.png', 'blue-triangle.png'].map((f) => path.join(import.meta.dirname, 'assets', f));

test('a change with two pictures: the agent sees them, the job lists them, and the app changes', async ({ page }) => {
  test.setTimeout(30 * 60_000);
  await signIn(page, `/p/${SLUG}?view=app`);
  const files = page.locator('input[type=file]');
  await expect(files.first()).toBeAttached({ timeout: 30_000 });
  await files.first().setInputFiles(IMAGES);
  await expect(page.locator('.k-composer .s-attach[data-state=done]')).toHaveCount(2, { timeout: 30_000 });
  await shot(page, 'change-attached');
  const input = page.locator('.k-composer__input');
  await input.fill('Tell me what each of the two pictures I attached shows (colour and shape), then use the first one as the small logo mark in the top of the sign-in page.');
  await input.press('Enter');
  const job = await untilJobEnds(page, SLUG, 'change-run', 10_000);
  expect(job.kind).toBe('CHANGE');
  const view = (await api<(JobRow & { assets: { key: string; label: string; url?: string }[] })[]>(page, `/studio/projects/${SLUG}/jobs`)).body[0];
  console.log(`status ${view.status}; assets ${JSON.stringify(view.assets)}; reply: ${view.reply}`);
  expect(view.assets.map((a) => a.label)).toEqual(['red circle', 'blue triangle']);
  expect(view.status).toBe('PASSED');
  expect(view.reply ?? '').toMatch(/circle/i);
  expect(view.reply ?? '').toMatch(/triangle/i);
  expect(view.reply ?? '').toMatch(/red/i);
  expect(view.reply ?? '').toMatch(/blue/i);
  await page.waitForTimeout(3000);
  await shot(page, 'change-done');
});
