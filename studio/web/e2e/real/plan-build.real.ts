import { test, expect } from '@playwright/test';
import { api, signIn, slugOf, untilJobEnds } from './common';

/**
 * Task 16R: an approved brief to a running app or website, through the screens: Approve the brief (the Plan runs), Approve the plan and
 * build (the Build runs). `STUDIO_REAL_KIND=SITE` for a website. `STUDIO_REAL_LIMIT=<usd>` sets the cost limit for the build, and the
 * build is then expected to stop at it (a website's "Fix it for me" starts from there: site-fix.real.ts); the limit is put back to 12.
 * Screenshots: out/real-plan-*.png and out/real-build-*.png. Real money: the Plan and the Build are the bulk of a run's cost.
 */
const KIND = process.env.STUDIO_REAL_KIND === 'SITE' ? 'SITE' : 'APP';
const SLUG = slugOf(KIND);
const LIMIT = process.env.STUDIO_REAL_LIMIT ? Number(process.env.STUDIO_REAL_LIMIT) : null;

test(`${KIND === 'SITE' ? 'a website' : 'an app'}: Approve the brief, then the plan and build`, async ({ page }) => {
  test.setTimeout(60 * 60_000);
  await signIn(page, `/p/${SLUG}`);
  await page.evaluate(() => localStorage.setItem('studio.view', 'technical'));
  await page.reload();
  await page.getByRole('button', { name: /Approve the brief/ }).click();
  await page.waitForURL(/view=plan/, { timeout: 30_000 });
  const plan = await untilJobEnds(page, SLUG, 'plan', 15_000);
  expect(plan.status).toBe('PASSED');
  if (LIMIT) await api(page, '/studio/admin/settings', { method: 'PATCH', json: { limits: { costUsd: LIMIT } } });
  try {
    await page.getByRole('button', { name: /Approve the plan and build/ }).click();
    await page.waitForURL(/view=build/, { timeout: 30_000 });
    const build = await untilJobEnds(page, SLUG, 'build', 15_000);
    expect(build.status).toBe(LIMIT ? 'FAILED' : 'PASSED');
  } finally {
    if (LIMIT) await api(page, '/studio/admin/settings', { method: 'PATCH', json: { limits: { costUsd: 12 } } });
  }
});
