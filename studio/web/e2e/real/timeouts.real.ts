import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { REAL_API } from './playwright.config';
import { shot, signIn } from './common';

/**
 * Task 16R: the 15 s waits against an API that really never answers (its process is paused with SIGSTOP, as a hung server is: the socket
 * still accepts). Sign-in says "isn't answering" and keeps what was typed; Settings says it could not be loaded; and everything comes back
 * when the server does. The API's pid is the one listening on the port of REAL_API.
 */
const port = new URL(REAL_API).port;
const pid = () => Number(execSync(`ss -ltnpH 'sport = :${port}'`).toString().match(/pid=(\d+)/)![1]);

async function hung<T>(fn: () => Promise<T>): Promise<T> {
  const p = pid();
  process.kill(p, 'SIGSTOP');
  try { return await fn(); } finally { process.kill(p, 'SIGCONT'); }
}

test('sign-in against a server that never answers: one sentence after 15 s, the email and password stay, and it works once the server is back', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@studio.dev');
  await page.getByLabel('Password', { exact: true }).fill('admin123');
  const t0 = Date.now();
  await hung(async () => {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.locator('.k-field__error')).toHaveText('Studio isn’t answering, so try again in a moment', { timeout: 40_000 });
    const took = Date.now() - t0;
    console.log(`sign-in gave up after ${Math.round(took / 1000)} s`);
    expect(took).toBeGreaterThan(14_000);
    expect(took).toBeLessThan(25_000);
    await expect(page.getByLabel('Email')).toHaveValue('admin@studio.dev');
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('admin123');
    await shot(page, 'timeout-signin');
  });
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
});

test('Settings against a server that never answers: the page says it could not be loaded, then loads when the server is back', async ({ page }: { page: Page }) => {
  test.setTimeout(150_000);
  await signIn(page, '/');
  await hung(async () => {
    await page.goto('/settings');
    await expect(page.getByText(/couldn’t be loaded because Studio isn’t answering/).first()).toBeVisible({ timeout: 60_000 });
    await shot(page, 'timeout-settings');
  });
  await page.reload();
  await expect(page.getByText('Limits').first()).toBeVisible({ timeout: 30_000 });
});
