import type { Page } from '@playwright/test';
import { test, expect, shot } from '../../fixtures';
import { asking, scenario } from '../../brief-view-kit';
import { settled } from '../../settle-kit';

/** The Brief view beside interview-v2.html (`bun run shots`). They check nothing; the checks are in ../brief-view.spec.ts. */
const doc = (page: Page) => page.locator('.s-brief-doc');

async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(doc(page).locator('[data-line="roles"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe('the Brief view beside its artifact', () => {
  test('brief-view-1440-dark', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await open(page);
    await settled(page);
    await shot(page, 'brief-view-1440-dark');
    await artifact('interview-v2', { as: 'brief-view-1440-dark' });
  });

  test('brief-view-ready', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await open(page);
    await settled(page);
    await shot(page, 'brief-view-ready');
    await artifact('interview-v2', { hash: 'ready', as: 'brief-view-ready' });
  });

  test('brief-view-1280-light', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await settled(page);
    await shot(page, 'brief-view-1280-light');
    await artifact('interview-v2', { theme: 'light', as: 'brief-view-1280-light' });
  });

  test('brief-view-1100', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await settled(page);
    await shot(page, 'brief-view-1100');
    await artifact('interview-v2', { as: 'brief-view-1100' });
  });

  test('brief-view-1440-light', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await settled(page);
    await shot(page, 'brief-view-1440-light');
    await artifact('interview-v2', { theme: 'light', as: 'brief-view-1440-light' });
  });

  test('brief-view-technical', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await settled(page);
    await shot(page, 'brief-view-technical');
    await artifact('interview-v2', { view: 'technical', as: 'brief-view-technical' });
  });});
