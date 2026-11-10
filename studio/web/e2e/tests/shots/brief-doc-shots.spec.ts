import type { Page } from '@playwright/test';
import { test, expect, shot } from '../../fixtures';

/** The brief document beside interview-v2.html (`bun run shots`). They check nothing; the checks are in ../brief-doc.spec.ts. */
const BRIEF = /\/api\/mock\/studio\/projects\/harbour\/brief$/;

async function open(page: Page, query = 'harbour') {
  await page.goto(`/dev/kiln?brief=${query}`);
  await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe('the brief document beside its artifact', () => {
  test('brief-doc-1440-dark', async ({ page, artifact }) => {
    await open(page);
    await page.mouse.move(0, 0);
    await shot(page, 'brief-doc-1440-dark');
    await artifact('interview-v2', { as: 'brief-doc-1440-dark' });
  });

  /** What lint finds: a role no screen uses, and a screen that names a role the brief does not have. */
  test('brief-doc-lint', async ({ page }) => {
    await page.route(BRIEF, async (route) => {
      const body = (await (await page.request.get(route.request().url())).json()) as { data: { roles: object[]; screens: { roles: string[] }[] } };
      body.data.roles.push({ key: 'receptionist', label: 'Receptionist', description: '', staff: true });
      body.data.screens[0].roles.push('ghost');
      await route.fulfill({ json: body });
    });
    await open(page);
    await page.locator('[data-group="screens"]').scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await shot(page, 'brief-doc-lint');
  });
});
