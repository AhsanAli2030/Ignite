import { test, expect } from '@playwright/test';
import { api, shot, signIn, slugOf } from './common';

/**
 * Task 16R: Stop on a live preview (Settings, Running previews) against a really running app, then waking it again from the App view.
 * App `STUDIO_REAL_SLUG` (default: the app app-setup.real.ts made) must be live.
 */
const SLUG = slugOf();
type P = { preview: { awake: boolean; webUrl: string } | null };

test('Stop on a live preview: the app really stops, the row says Stopped, and opening the project wakes it', async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await signIn(page, '/settings');
  const name = ((await api<{ name: string }>(page, `/studio/projects/${SLUG}`)).body).name;
  if (!(await api<P>(page, `/studio/projects/${SLUG}`)).body.preview?.awake) await api(page, `/studio/projects/${SLUG}/preview/wake`, { method: 'POST' });   // a run that left it asleep
  await page.reload();
  const row = page.locator('.k-srow', { hasText: name }).filter({ has: page.getByRole('button', { name: `Stop ${name}` }) });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await shot(page, 'stop-before');
  expect((await api<P>(page, `/studio/projects/${SLUG}`)).body.preview?.awake).toBe(true);
  const port = Number(new URL((await api<P>(page, `/studio/projects/${SLUG}`)).body.preview!.webUrl).port);
  await page.getByRole('button', { name: `Stop ${name}` }).click();
  await expect(row.getByText('Stopped')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'stop-after');
  await expect.poll(async () => (await api<P>(page, `/studio/projects/${SLUG}`)).body.preview?.awake, { timeout: 30_000 }).toBe(false);
  await expect.poll(() => fetch(`http://localhost:${port}/`).then(() => true, () => false), { timeout: 30_000 }).toBe(false);   // nothing listens any more
  // asleep: the App view offers to wake it
  await page.goto(`/p/${SLUG}?view=app`);
  await page.waitForTimeout(3000);
  await shot(page, 'stop-asleep');
  await page.getByRole('button', { name: 'Wake it' }).click();
  await expect.poll(async () => (await api<P>(page, `/studio/projects/${SLUG}`)).body.preview?.awake, { timeout: 120_000 }).toBe(true);
  await expect(page.locator('iframe').first()).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  await shot(page, 'stop-woken');
});
