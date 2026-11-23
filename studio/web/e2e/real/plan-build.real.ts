import { test, expect } from '@playwright/test';
import { api, signIn, slugOf, untilJobEnds } from './common';

/**
 * Task 16R: an approved brief to a running app or website, through the screens: "Approve and build" on the brief's card opens Build, where the Plan runs and
 * the Build follows it with no approval between (the one run: both jobs start at the Approve). `STUDIO_REAL_KIND=SITE` for a website. `STUDIO_REAL_LIMIT=<usd>`
 * sets the cost limit before the Approve, and the build is then expected to stop at it (a website's "Fix it for me" starts from there: site-fix.real.ts); the limit
 * is put back to 12. The Plan runs under the same limit, so it has to be above what a plan costs. Screenshots: out/real-plan-*.png and out/real-build-*.png.
 * Real money: the Plan and the Build are the bulk of a run's cost.
 */
const KIND = process.env.STUDIO_REAL_KIND === 'SITE' ? 'SITE' : 'APP';
const SLUG = slugOf(KIND);
const LIMIT = process.env.STUDIO_REAL_LIMIT ? Number(process.env.STUDIO_REAL_LIMIT) : null;

test(`${KIND === 'SITE' ? 'a website' : 'an app'}: Approve and build, then the plan and the build run to their ends`, async ({ page }) => {
  test.setTimeout(60 * 60_000);
  await signIn(page, `/p/${SLUG}`);
  await page.evaluate(() => localStorage.setItem('studio.view', 'technical'));
  await page.reload();
  if (LIMIT) await api(page, '/studio/admin/settings', { method: 'PATCH', json: { limits: { costUsd: LIMIT } } });
  try {
    await page.getByRole('group', { name: 'The brief is ready to build' }).getByRole('button', { name: /Approve and build/ }).click();
    await page.waitForURL(/view=build/, { timeout: 30_000 });
    const plan = await untilJobEnds(page, SLUG, 'plan', 15_000, (j) => j.kind === 'SPEC');
    expect(plan.status).toBe('PASSED');
    const build = await untilJobEnds(page, SLUG, 'build', 15_000, (j) => j.kind === 'BUILD' && j.number > plan.number);
    expect(build.status).toBe(LIMIT ? 'FAILED' : 'PASSED');
  } finally {
    if (LIMIT) await api(page, '/studio/admin/settings', { method: 'PATCH', json: { limits: { costUsd: 12 } } });
  }
});
