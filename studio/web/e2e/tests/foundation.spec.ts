import { test, expect, consoleErrors } from '../fixtures';

test.describe('foundation', () => {
  test('signed in: the persisted user gets past AuthGuard', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
    await expect(page).toHaveURL('/');
  });

  test('kiln runtime loaded', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => window.Kiln?.version === 3);
    await expect(page.locator('#ph-check')).toHaveCount(1);
  });

  test('dark by default', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const canvas = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim());
    expect(canvas).toBe('#0c0c0d');
  });

  test('type', async ({ page }) => {
    await page.goto('/');
    const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(family).toMatch(/^"?(__)?Schibsted[ _]Grotesk/);
  });

  test('theme persists', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('theme', 'light'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('no console errors', async ({ page }) => {
    const errors = consoleErrors(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  });
});
