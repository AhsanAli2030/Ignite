import { test, expect } from '@playwright/test';
import { api, shot, signIn, slugOf, untilJobEnds } from './common';

/**
 * Task 16R: "Fix it for me" on a website build that stopped (JobsService.continue accepts a website's stopped build): a new build that
 * keeps the sections already written and finishes the site. The site `STUDIO_REAL_SITE` has a latest build that stopped (FAILED or CANCELLED).
 */
const SLUG = slugOf('SITE', process.env.STUDIO_REAL_SITE);

test('Fix it for me on a stopped website build continues it, keeping what was written', async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await signIn(page, `/p/${SLUG}?view=build`);
  await expect(page.getByRole('button', { name: 'Fix it for me' })).toBeVisible({ timeout: 30_000 });
  const stopped = (await api<{ id: string; number: number; status: string }[]>(page, `/studio/projects/${SLUG}/jobs`)).body[0];
  expect(['FAILED', 'CANCELLED']).toContain(stopped.status);
  await shot(page, 'site-fix-before');
  await page.getByRole('button', { name: 'Fix it for me' }).click();
  await expect.poll(async () => (await api<{ number: number }[]>(page, `/studio/projects/${SLUG}/jobs`)).body[0].number, { timeout: 30_000 }).toBe(stopped.number + 1);
  const job = await untilJobEnds(page, SLUG, 'site-fix-run', 15_000);
  console.log(`continued build #${job.number}: ${job.status}, ${job.error ?? ''}, ref ${job.ref}`);
  expect(job.ref).toBe(stopped.id);
  expect(job.status).toBe('PASSED');
  await page.waitForTimeout(3000);
  await shot(page, 'site-fix-done');
});
