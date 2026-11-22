import { test, expect, shot, consoleErrors } from '../fixtures';
import type { APIRequestContext, Page } from '@playwright/test';

/** The workspace frame (spec §11.2–11.4): one route per project, the Kiln top bar, Simple/Technical, panes, menus, ⌘K, phone tabs. */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string) => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, finished: true, onePlan: true } })).ok()).toBe(true);

const views = (page: Page) => page.getByRole('group', { name: 'View' });
const viewBtn = (page: Page, name: string) => views(page).getByRole('button', { name, exact: true });
const convo = (page: Page) => page.locator('.s-body > .s-convo');
const panel = (page: Page) => page.locator('.s-body > .s-panel');
const edge = (page: Page) => page.locator('.s-body > .k-split');
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
/** True while the conversation is drawn left of the panel (read after the swap's slide has settled). */
const convoLeft = async (page: Page) => (await convo(page).boundingBox())!.x < (await panel(page).boundingBox())!.x;

test.describe('workspace frame', () => {
  test('the view follows ?view= and otherwise the status; a locked view falls back', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.s-panel')).toHaveAttribute('aria-label', 'Brief');

    await page.goto('/p/harbour?view=build');   // locked while drafting: the default view instead
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/p/harbour?view=plan');   // an old link to the Plan view: Build, which is locked while drafting, so the Brief
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    // three views: there is no Plan view (the plan is made in the build)
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button')).toHaveText(['Brief', 'Build', 'App']);

    await scenario(request, 'LIVE');
    await page.goto('/p/harbour?view=plan');   // approved: the old link opens Build
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');
    await viewBtn(page, 'App').click();
    await viewBtn(page, 'Build').click();
    await expect(page).toHaveURL(/\/p\/harbour\?view=build$/);
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.s-panel')).toHaveAttribute('aria-label', 'Build');
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'App')).toHaveAttribute('aria-pressed', 'true');
  });

  test('?job= pins Build to a run for that view only: switching views drops it, with no history entry added', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour?view=build&job=job_harbour_2');
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');
    expect(params(page)).toEqual({ view: 'build', job: 'job_harbour_2' });
    const length = await page.evaluate(() => history.length);
    await viewBtn(page, 'App').click();
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    expect(await page.evaluate(() => history.length)).toBe(length);
  });

  test('locked views are aria-disabled with the reason as their tooltip', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'Brief')).not.toHaveAttribute('aria-disabled', 'true');
    for (const [name, why] of [['Build', 'Approve the brief first'], ['App', 'Nothing built yet']]) {
      await expect(viewBtn(page, name)).toHaveAttribute('aria-disabled', 'true');
      await expect(viewBtn(page, name)).toHaveAttribute('data-tip', why);
    }
    await viewBtn(page, 'Build').click({ force: true });   // force: Playwright will not click what is aria-disabled; a person can
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    expect(params(page).view).toBeUndefined();
    await viewBtn(page, 'Build').hover();
    await expect(page.locator('#k-tip')).toHaveText('Approve the brief first');
  });

  test('old addresses redirect to the view, keeping job and ask', async ({ page, request }) => {
    for (const [from, to] of [
      ['/p/harbour/brief', '/p/harbour?view=brief'],
      ['/p/harbour/spec', '/p/harbour?view=build'],   // the Plan view's page: the plan is on Build
      ['/p/harbour/build', '/p/harbour?view=build'],
      ['/p/harbour/build/job_harbour_2', '/p/harbour?view=build&job=job_harbour_2'],
      ['/p/harbour/preview', '/p/harbour?view=app'],
      ['/p/harbour/usage', '/p/harbour?sheet=usage'],
    ]) {
      const res = await request.get(from, { maxRedirects: 0 });
      expect(res.status(), from).toBe(308);
      expect(res.headers().location, from).toBe(to);
    }
    await scenario(request, 'SPEC_READY');
    await page.goto('/p/harbour/spec?ask=x');
    await expect(page).toHaveURL(/\/p\/harbour\?/);
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('x');   // the sentence came with the redirect, and is used once: it is out of the URL
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');
  });

  test('⇧⌘T flips Simple and Technical, and the choice survives a reload', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-view', 'simple');
    const detail = page.locator('.k-topbar').getByRole('group', { name: 'Detail' });
    await expect(detail.getByRole('button', { name: 'Simple' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ControlOrMeta+Shift+T');
    await expect(html).toHaveAttribute('data-view', 'technical');
    await expect(detail.getByRole('button', { name: 'Technical' })).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('studio.view'))).toBe('technical');
    await page.reload();
    await expect(html).toHaveAttribute('data-view', 'technical');
    await detail.getByRole('button', { name: 'Simple' }).click();
    await expect(html).toHaveAttribute('data-view', 'simple');
  });

  test('the Layout menu folds the conversation into its rail; the rail opens it again', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await page.getByRole('button', { name: 'Layout' }).click();
    const menu = page.getByRole('menu', { name: 'Layout' });
    await expect(menu).toBeVisible();
    const toggle = menu.getByRole('menuitemcheckbox', { name: 'Conversation' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(convo(page)).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');   // a checkbox row keeps the menu open
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    const rail = page.locator('.s-body > .k-rail');
    await expect(rail).toBeVisible();
    expect((await rail.boundingBox())!.width).toBe(40);
    await expect(page.locator('.s-body > .k-rail .k-rail__foot')).toHaveCount(1);
    await rail.click();
    await expect(convo(page)).toBeVisible();
    await expect(rail).toBeHidden();
  });

  test('dragging the edge widens the conversation, and the width is remembered', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    const before = (await convo(page).boundingBox())!.width;
    expect(before).toBe(420);
    const e = (await edge(page).boundingBox())!;
    const y = e.y + e.height / 2;
    await page.mouse.move(e.x + e.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(e.x + e.width / 2 + 60, y, { steps: 4 });
    await page.mouse.move(e.x + e.width / 2 + 120, y, { steps: 4 });
    await page.mouse.up();
    expect((await convo(page).boundingBox())!.width).toBe(before + 120);
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('studio-pane-chat')))!)).toMatchObject({ w: before + 120 });
    await page.reload();
    await expect(convo(page)).toBeVisible();
    expect((await convo(page).boundingBox())!.width).toBe(before + 120);
    // the window-splitter keys: ← narrows by 16, double-click puts it back
    await edge(page).focus();
    await page.keyboard.press('ArrowLeft');
    expect((await convo(page).boundingBox())!.width).toBe(before + 104);
    await edge(page).dblclick();   // it springs back (tests/motion.spec.ts), so the width is read when it has arrived
    await expect.poll(async () => (await convo(page).boundingBox())!.width).toBe(before);
  });

  test('⌘\\ swaps the conversation and the panel, and it is remembered', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(convo(page)).toBeVisible();
    expect(await convoLeft(page)).toBe(true);
    await page.keyboard.press('ControlOrMeta+Backslash');
    await expect.poll(() => convoLeft(page)).toBe(false);
    await page.reload();
    await expect(convo(page)).toBeVisible();
    expect(await convoLeft(page)).toBe(false);
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.getByRole('menu', { name: 'Layout' }).getByRole('menuitem', { name: 'Swap sides' }).click();
    await expect.poll(() => convoLeft(page)).toBe(true);
  });

  test('⌘K runs commands: a view, Technical, the theme', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'App')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ControlOrMeta+K');
    const cmdk = page.getByRole('dialog', { name: 'Command menu' });
    await expect(cmdk).toBeVisible();
    await expect(cmdk.getByRole('option', { name: 'Open the build' })).toBeVisible();
    await expect(cmdk.getByRole('option', { name: 'Open the plan' })).toHaveCount(0);
    await page.keyboard.type('open the build');
    await page.keyboard.press('Enter');
    await expect(cmdk).toBeHidden();
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Search', exact: true }).click();   // the plan's pages have Search sections too
    await expect(cmdk).toBeVisible();
    await page.keyboard.type('technical');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');

    await page.keyboard.press('ControlOrMeta+K');
    await page.keyboard.type('light');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.keyboard.press('ControlOrMeta+K');
    await page.keyboard.type('invoce');
    await expect(cmdk.getByRole('status')).toHaveText('No commands match “invoce”');
    await page.keyboard.press('Escape');
    await expect(cmdk).toBeHidden();
  });

  test('⌘K offers approve and stop only when there is something to approve or stop', async ({ page, request }) => {
    const cmdk = page.getByRole('dialog', { name: 'Command menu' });
    await scenario(request, 'DRAFTING');   // Harbour's brief is complete enough to approve
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ControlOrMeta+K');
    await expect(cmdk.getByRole('option', { name: /^Approve the brief/ })).toBeVisible();
    await expect(cmdk.getByRole('option', { name: /^Stop/ })).toHaveCount(0);
    await expect(cmdk.getByRole('option', { name: 'Open the build' })).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');

    await scenario(request, 'BUILDING');
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ControlOrMeta+K');
    await expect(cmdk.getByRole('option', { name: /^Stop/ })).toBeVisible();
    await expect(cmdk.getByRole('option', { name: /^Approve/ })).toHaveCount(0);
  });

  test('⌘K: Approve the brief opens the build, and an old plan’s Approve the plan and build starts it (the menu is gone by the time Studio answers)', async ({ page, request }) => {
    const cmdk = page.getByRole('dialog', { name: 'Command menu' });
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ControlOrMeta+K');
    await cmdk.getByRole('option', { name: /^Approve the brief/ }).click();
    await expect(cmdk).toBeHidden();
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');   // the plan and its build, from Approve
    await scenario(request, 'SPEC_READY');
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'ready');
    await page.keyboard.press('ControlOrMeta+K');
    await cmdk.getByRole('option', { name: /^Approve the plan and build/ }).click();
    await expect(cmdk).toBeHidden();
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
  });

  test('the account menu changes the theme and signs out', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await page.getByRole('button', { name: 'Account' }).click();
    const menu = page.getByRole('menu', { name: 'Account' });
    await menu.getByRole('menuitem', { name: 'Light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(menu).toBeHidden();
    await page.getByRole('button', { name: 'Account' }).click();
    await menu.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('the project switcher lists projects and opens Usage', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.goto('/p/harbour');
    await page.locator('.k-topbar__crumb').click();
    const sw = page.getByRole('dialog', { name: 'Switch project' });
    await expect(sw).toBeVisible();
    await expect(sw.getByRole('option', { name: /Harbour Clinics/ })).toHaveAttribute('aria-current', 'true');
    await page.keyboard.type('zzzz');
    await expect(sw.getByRole('status')).toHaveText('No project called “zzzz”');
    await page.keyboard.press('Escape');
    await expect(sw).toBeHidden();
    await page.locator('.k-topbar__crumb').click();
    await sw.getByRole('option', { name: 'Usage' }).click();
    await expect.poll(() => params(page).sheet).toBe('usage');
    await expect(page.getByRole('dialog', { name: 'Usage' })).toBeVisible();
  });

  test('at 390px the conversation and the panel are two tabs', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    const tabs = page.locator('.s-tabs').getByRole('group', { name: 'Show' });
    await expect(tabs.getByRole('button')).toHaveText(['Conversation', 'Brief']);
    await expect(tabs.getByRole('button', { name: 'Conversation' })).toHaveAttribute('aria-pressed', 'true');
    await expect(convo(page)).toBeVisible();
    await expect(panel(page)).toBeHidden();
    await expect(edge(page)).toBeHidden();
    await tabs.getByRole('button', { name: 'Brief' }).click();
    await expect(panel(page)).toBeVisible();
    await expect(convo(page)).toBeHidden();
    // nothing spills sideways, and the account menu stays reachable
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.getByRole('button', { name: 'Account' })).toBeVisible();
    // Cinder's home went out of sight with the conversation: it fades out rather than float over the panel
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown)).toBe(false);
    await page.waitForTimeout(200);
    await shot(page, 'frame-390');
  });

  test('(Review Focus 1) a 60-character name is cut in the bar and shown whole in its tooltip', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const name = 'Harbour Clinics Physiotherapy Bookings and Billing for Six Q';
    expect(name).toHaveLength(60);
    await page.route('**/api/mock/studio/projects/harbour', async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: { ...(await res.json()), name } });
    });
    await page.goto('/p/harbour');
    const label = page.locator('.k-topbar__name');
    await expect(label).toHaveText(name);
    expect(await label.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    // the view switcher stays centred
    const seg = (await views(page).boundingBox())!;
    expect(Math.abs(seg.x + seg.width / 2 - 720)).toBeLessThan(2);
    await label.hover();
    await expect(page.locator('#k-tip')).toHaveText(name);
  });

  test('(Review Focus 4) a build starting under the Brief: the dot and the unlock arrive, the chosen view stays', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour?view=brief');
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-disabled', 'true');
    await expect(viewBtn(page, 'Build').locator('.k-live')).toHaveCount(0);
    await scenario(request, 'BUILDING');
    await expect(viewBtn(page, 'Build').locator('.k-live')).toHaveCount(1, { timeout: 10_000 });
    await expect(viewBtn(page, 'Build')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(viewBtn(page, 'Build')).not.toHaveAttribute('data-tip');
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    expect(params(page)).toEqual({ view: 'brief' });

    // with no view chosen, the status-change rule moves it: the view is the status's default
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(viewBtn(page, 'Brief')).toHaveAttribute('aria-pressed', 'true');
    await scenario(request, 'BUILDING');
    await expect(viewBtn(page, 'Build')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  });

  test('one live Cinder, at home on the composer; no console errors', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(page.locator('.k-composer')).toBeVisible();
    await expect(page.locator('.k-cinder-layer')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown)).toBe(true);
    const seat = await page.evaluate(() => { const s = window.Kiln.cinder.live().state() as { perch?: Element }; return s.perch?.className; });
    expect(seat).toContain('k-composer');
    await viewBtn(page, 'Brief').click();
    await page.waitForLoadState('networkidle');
    expect(errors).toEqual([]);
  });

  test('Home and Settings have the Kiln page head', async ({ page, artifact }) => {
    await page.goto('/');
    const head = page.locator('header.k-topbar');
    await expect(head.getByRole('link', { name: 'Studio' })).toBeVisible();
    await expect(head.getByRole('group', { name: 'Detail' })).toBeVisible();
    await shot(page, 'page-head');   // the head row only: Home's body is Task 12's
    await artifact('home', { as: 'page-head' });
    await head.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menu', { name: 'Account' }).getByRole('menuitem', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.locator('header.k-topbar').getByRole('button', { name: 'Home' })).toBeVisible();
  });
});

test.describe('screenshots', () => {
  test('frame-1440-dark', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(page.locator('.k-composer')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await shot(page, 'frame-1440-dark');
    await artifact('interview-v2', { as: 'frame-1440-dark' });
  });

  test('frame-1280-light', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await page.goto('/p/harbour');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.k-composer')).toBeVisible();
    await shot(page, 'frame-1280-light');
    await artifact('interview-v2', { theme: 'light', as: 'frame-1280-light' });
  });

  test('frame-technical', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await page.goto('/p/harbour');
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await expect(page.locator('.k-composer')).toBeVisible();
    await shot(page, 'frame-technical');
    await artifact('interview-v2', { view: 'technical', as: 'frame-technical' });
  });
});
