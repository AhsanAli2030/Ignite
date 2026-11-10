import { test, expect, shot } from '../../fixtures';
import type { Page } from '@playwright/test';

/** Sign in beside signin.html (`bun run shots`). They check nothing; the checks are in ../settings-signin.spec.ts. */
test.describe('Sign in beside its artifact', () => {
  test.use({ signedIn: false });
  const form = async (page: Page) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in to Studio' })).toBeVisible();
    await expect(page.locator('.s-signin-mark .k-cinder svg')).toBeVisible();   // Cinder is drawn
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
  };

  test('signin-1440-dark', async ({ page, artifact }) => {
    await form(page);
    await shot(page, 'signin');
    await artifact('signin');
  });

  test('signin-1280-light', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await form(page);
    await shot(page, 'signin-1280-light');
    await artifact('signin', { theme: 'light', as: 'signin-1280-light' });
  });

  test('signin-1100', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await form(page);
    await shot(page, 'signin-1100');
    await artifact('signin', { as: 'signin-1100' });
  });

  test('signin-390', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await form(page);
    await shot(page, 'signin-390');
    await artifact('signin', { as: 'signin-390' });
  });});
