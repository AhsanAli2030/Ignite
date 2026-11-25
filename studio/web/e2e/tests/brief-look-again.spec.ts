import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';
import { MOCK, scenario } from '../brief-view-kit';

/**
 * The look before Approve. An app's look is not shown during its interview (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §2.2, C5):
 * the conversation has no brief card (one line says the plan is ready), and nothing offers another look or shows swatches (the person changes the look by
 * asking in the chat); Approve and build is in the canvas head. Another look asked of the API (`POST :slug/brief/look`) still holds Approve until it lands, as
 * the API's does. A website's card does not offer another look either (its design is not an app's look). `look` in `_scenario` (store.ts `setLook`): `ready`,
 * `stale`, `preparing` (a LOOK job held under way), `again` (a ready look and another being made, held), `fails`.
 */
const approve = (page: Page) => page.locator('.s-brief-approve');
const look = async (request: APIRequestContext, which?: 'ready' | 'stale' | 'preparing' | 'again' | 'fails') => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, look: which } })).ok()).toBe(true);
const requestsTo = (page: Page, url: RegExp, method = 'POST') => { const seen: string[] = []; page.on('request', (r) => { if (r.method() === method && url.test(r.url())) seen.push(r.url()); }); return seen; };
const APPROVE = /\/projects\/harbour\/brief\/approve$/;

async function open(page: Page) {
  await page.goto('/p/harbour?view=brief');
  await expect(approve(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });

test.describe('the look before Approve', () => {
  test('an app’s brief offers no other look and shows none, whatever the look job is doing; the conversation holds no brief card', async ({ page, request }) => {
    const errors = consoleErrors(page);
    for (const which of ['ready', 'preparing', 'again', 'stale', undefined] as const) {
      await look(request, which);
      await open(page);
      await expect(page.getByRole('button', { name: 'Try another look' }), String(which)).toHaveCount(0);
      await expect(page.locator('.k-briefsection__chip, .k-approval__look')).toHaveCount(0);   // no swatches
      await expect(page.locator('.s-thread .k-approval')).toHaveCount(0);   // the brief is not in the chat
      await expect(page.locator('.s-thread .k-msg__text').filter({ hasText: 'Your plan is ready' })).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('Approve waits while another look is being made, however the page got there: held, with its reason, and the API says the same in one sentence', async ({ page, request }) => {
    await look(request, 'again');
    await open(page);
    await expect(approve(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(approve(page)).toHaveAttribute('data-tip', 'Approve when the new look is ready');
    const approved = requestsTo(page, APPROVE);
    await approve(page).click({ force: true });   // (playwright waits for an aria-disabled button to be enabled unless it is forced)
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.waitForTimeout(300);
    expect(approved).toEqual([]);
    const r = await request.post(`${MOCK}/projects/harbour/brief/approve`);
    expect(r.status()).toBe(400);
    expect((await r.json()).message).toBe('Another look is being made: approve when it is ready');
  });

  test('a website’s card does not offer it (its design is not an app’s look)', async ({ page, request }) => {
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'marrowgrain', status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    await page.goto('/p/marrowgrain');
    await expect(page.getByRole('group', { name: 'The brief is ready to build' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try another look' })).toHaveCount(0);
  });

  test('the API’s refusals of another look, as the mock gives them: an approved brief, no look to change, one being made, and the brief not open', async ({ request }) => {
    const ask = async () => { const r = await request.post(`${MOCK}/projects/harbour/brief/look`); return [r.status(), (await r.json()).message ?? null] as const; };
    await look(request, 'stale');
    expect(await ask()).toEqual([400, 'There is no look to change yet']);
    await look(request, undefined);
    expect(await ask()).toEqual([400, 'There is no look to change yet']);
    await look(request, 'again');
    expect(await ask()).toEqual([400, 'A look is already being made: wait for it, then ask for another']);
    await look(request, 'preparing');
    expect(await ask()).toEqual([400, 'A look is already being made: wait for it, then ask for another']);
    // the brief not open for review: a stalled read left it short of what can be approved
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', interview: 'stalled' } })).ok()).toBe(true);
    expect(await ask()).toEqual([400, 'The brief isn’t ready to review yet']);
    await scenario(request, 'SPEC_READY');
    expect(await ask()).toEqual([400, 'This brief is approved: ask for a different look in the Preview instead']);
    expect((await request.post(`${MOCK}/projects/nothing-here/brief/look`)).status()).toBe(404);
  });

  test('on a phone nothing runs off to the side: the canvas head with its Approve fits the window', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await look(request, 'preparing');
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.s-thread .k-msg__text').filter({ hasText: 'Your plan is ready' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
