import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors, answered } from '../fixtures';

/**
 * The App view (src/components/studio/views/app-view.tsx, thread/change.tsx, frame/versions.tsx) on the workspace page, as
 * live.html and asleep.html draw it: the running app in the device frame beside the conversation, where each change asked for
 * lands as a ChangeCard with Undo. Each test puts Harbour in a status with `_scenario` first (`changes`: live.html's four earlier
 * changes, the third undone). A mock change runs about ten seconds after it starts.
 */
const MOCK = '/api/mock/studio';
const scenario = async (request: APIRequestContext, status: string, changes = false) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, changes, finished: true, onePlan: true } })).ok()).toBe(true);

const ASK = 'Put a Book appointment button at the top of Today';
const thread = (page: Page) => page.locator('.s-thread');
const frame = (page: Page) => page.locator('.s-live-frame');
const app = (page: Page) => page.frameLocator('.s-live-frame iframe');
const input = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });
const cards = (page: Page) => thread(page).locator('.k-change');
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const posts = (page: Page) => {
  const seen: { url: string; body: unknown }[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes(MOCK)) seen.push({ url: r.url().replace(/^.*\/api\/mock\/studio/, ''), body: r.postDataJSON() }); });
  return seen;
};

async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(app(page).getByRole('main')).toBeVisible();
  await expect(page.locator('.k-deviceframe__page-path')).toHaveText('/today');   // the app said where it landed
  await page.evaluate(() => document.fonts.ready);
}
async function ask(page: Page, text = ASK) {
  await input(page).fill(text);
  await input(page).press('Enter');
}

/** Nothing on the page is still moving (a fade, Cinder's hop): the moment a screenshot can be read. */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a stream still open goes now, not into the next test's store
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the App view', () => {
  test('a change: the card applies, lands live with Undo, and Undo undoes it', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    const sent = posts(page);
    await scenario(request, 'LIVE');
    await open(page);
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'App' })).toHaveAttribute('aria-pressed', 'true');
    await expect(app(page).getByText('Today at Harbour Quay')).toBeVisible();
    await expect(page.locator('.k-composer__chips .k-chip__text')).toHaveText('Today');   // the page on screen goes with the message
    await ask(page);
    await expect(input(page)).toHaveValue('');
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText(ASK);
    await expect.poll(() => sent.find((x) => x.url === '/projects/harbour/changes')?.body).toEqual({ prompt: ASK, page: '/today' });
    const card = cards(page).last();
    await expect(card).toHaveAttribute('data-state', 'applying');
    await expect(card.locator('.k-change__b[data-for="applying"]')).toBeVisible();
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change while I work');
    await expect(thread(page).locator('.s-live-run .k-step').first()).toBeVisible({ timeout: 10_000 });
    await expect(frame(page)).toHaveAttribute('data-state', 'following');   // the preview is on the page Studio changes
    await expect(page.locator('.k-deviceframe__live')).toHaveText('Editing Today');
    await expect(card).toHaveAttribute('data-state', 'applied', { timeout: 20_000 });
    await expect(card).toHaveAttribute('data-latest', 'true');
    await expect(card.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(card.locator('.k-change__meta')).toHaveText('just now');
    await expect(thread(page).locator('.s-live-turn').last().locator('.k-msg:not(.k-msg--you) .k-msg__text')).toHaveText('Today is updated.');
    await expect(thread(page).locator('.s-live-run')).toHaveCount(0);   // the steps folded into "Thought for"
    await expect(frame(page)).toHaveAttribute('data-state', 'live');

    await card.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => sent.some((x) => /^\/projects\/harbour\/changes\/[^/]+\/undo$/.test(x.url))).toBe(true);
    await expect(card).toHaveAttribute('data-state', 'undone');
    await expect(frame(page)).toHaveAttribute('data-state', 'updating');
    await expect(page.locator('.k-deviceframe__notice')).toHaveText('Updating Today');
    await expect(frame(page)).toHaveAttribute('data-state', 'live', { timeout: 15_000 });
    await expect(card).toHaveAttribute('data-state', 'undone');
    expect(errors).toEqual([]);
  });

  test('Stop during a change: the card says Stopped, and Studio says the page hasn’t changed', async ({ page, request }) => {
    test.setTimeout(40_000);
    const sent = posts(page);
    await scenario(request, 'LIVE');
    await open(page);
    await ask(page);
    await expect(thread(page).locator('.s-live-run .k-step').first()).toBeVisible({ timeout: 10_000 });
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    await expect.poll(() => sent.some((x) => /^\/jobs\/[^/]+\/cancel$/.test(x.url))).toBe(true);
    const card = cards(page).last();
    await expect(card).toHaveAttribute('data-state', 'stopped');
    await expect(card.locator('.k-change__b[data-for="stopped"]')).toBeVisible();
    await expect(thread(page).locator('.s-live-turn').last().locator('.k-msg:not(.k-msg--you) .k-msg__text')).toHaveText('Stopped. Today hasn’t changed.');
    await expect(thread(page).locator('.s-live-turn').last().locator('.k-step[data-s="stopped"]')).toHaveCount(1);
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change');
  });

  test('the size control: the arrow keys switch the device, and switching never animates', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page);
    const size = page.getByRole('group', { name: 'Device size' });
    const device = page.locator('.s-live-frame .k-deviceframe__device');
    const wide = (await device.boundingBox())!.width;
    await size.getByRole('button', { name: 'Desktop' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(size.getByRole('button', { name: 'Tablet' })).toHaveAttribute('aria-pressed', 'true');
    await expect(frame(page)).toHaveAttribute('data-device', 'tablet');
    expect((await device.boundingBox())!.width).toBe(768);
    expect(await device.evaluate((d) => d.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition || (a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity)).length)).toBe(0);
    await page.keyboard.press('ArrowRight');
    await expect(frame(page)).toHaveAttribute('data-device', 'phone');
    expect((await device.boundingBox())!.width).toBe(390);
    await expect(app(page).locator('.links')).toBeHidden();   // the app answers to its width
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(frame(page)).toHaveAttribute('data-device', 'desktop');
    expect((await device.boundingBox())!.width).toBe(wide);
  });

  test('the page picker opens a page; its chip goes with the message until removed', async ({ page, request }) => {
    const sent = posts(page);
    await scenario(request, 'LIVE');
    await open(page);
    await page.locator('.k-deviceframe__page').click();
    const menu = page.getByRole('menu', { name: 'Pages' });
    await expect(menu.getByRole('menuitemradio')).toHaveText(['Today/today', 'My day/my-day', 'Appointments/appointments', 'Patients/patients', 'Clinics/clinics', 'Invoices/invoices', 'Book online/book', 'Sign in/sign-in']);
    await expect(menu.locator('.k-menu__sep')).toHaveCount(2);   // staff pages, the public ones, then the demo people
    await expect(menu.getByRole('menuitemradio', { name: /^Today/ })).toHaveAttribute('aria-checked', 'true');
    await menu.getByRole('menuitemradio', { name: /^Appointments/ }).click();
    await expect(app(page).getByText('Week of 9 November')).toBeVisible();
    await expect(page.locator('.k-deviceframe__page-name')).toHaveText('Appointments');
    await expect(page.locator('.k-deviceframe__page')).toHaveAttribute('aria-label', 'Page: Appointments, /appointments');
    await expect(page.locator('.k-composer__chips .k-chip__text')).toHaveText('Appointments');
    await app(page).getByRole('link', { name: 'Patients' }).click();   // moving around inside the app moves the picker too
    await expect(page.locator('.k-deviceframe__page-name')).toHaveText('Patients');
    await page.getByRole('button', { name: 'Remove the page' }).click();
    await expect(page.locator('.k-composer__chips')).toHaveCount(0);
    await ask(page, 'Make the table rows taller');
    await expect.poll(() => sent.find((x) => x.url === '/projects/harbour/changes')?.body).toEqual({ prompt: 'Make the table rows taller' });
  });

  test('Follow Studio is a switch that is remembered; off, the preview stays where you are', async ({ page, request }) => {
    test.setTimeout(40_000);
    await scenario(request, 'LIVE');
    await open(page);
    const sw = page.getByRole('switch', { name: 'Follow Studio' });
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await page.locator('.k-deviceframe__switch-label').click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(await page.evaluate(() => localStorage.getItem('studio.workspace.follow'))).toBe('0');
    await ask(page);
    await expect(thread(page).locator('.s-live-run .k-step').nth(1)).toBeVisible({ timeout: 10_000 });
    await expect(frame(page)).toHaveAttribute('data-state', 'live');   // not following: no ember edge, no "Editing"
    await page.reload();
    await expect(page.getByRole('switch', { name: 'Follow Studio' })).toHaveAttribute('aria-checked', 'false');
  });

  test('asleep: the card says so, Wake POSTs /preview/wake and the app comes back', async ({ page, request }) => {
    const errors = consoleErrors(page);
    const sent = posts(page);
    await scenario(request, 'STOPPED');
    await open(page);
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
    const card = page.locator('.k-deviceframe__sleep');
    await expect(card.locator('.k-deviceframe__sleep-title')).toHaveText('The preview is asleep');
    await expect(card.locator('.s-live-sleep-why')).toHaveText('It sleeps after 30 minutes unused');
    await expect.poll(() => page.evaluate(() => (window.Kiln.cinder.live().state().perch as HTMLElement | null)?.className)).toBe('s-live-sleep');   // Cinder sleeps on it
    await card.getByRole('button', { name: 'Wake it' }).click();
    await expect.poll(() => sent.some((x) => x.url === '/projects/harbour/preview/wake')).toBe(true);
    await expect(card.getByRole('button', { name: 'Wake it' })).toHaveAttribute('aria-busy', 'true');
    await expect(frame(page)).toHaveAttribute('data-state', 'live', { timeout: 10_000 });
    await expect(app(page).getByText('Today at Harbour Quay')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('sending while asleep wakes the preview first, then asks for the change', async ({ page, request }) => {
    const sent = posts(page);
    await scenario(request, 'STOPPED');
    await open(page);
    await ask(page);
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText(ASK);   // shown at once
    await expect.poll(() => sent.map((x) => x.url).filter((u) => /wake|changes$/.test(u)), { timeout: 10_000 }).toEqual(['/projects/harbour/preview/wake', '/projects/harbour/changes']);
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applying', { timeout: 10_000 });
    await expect(thread(page).locator('.k-msg--you', { hasText: ASK })).toHaveCount(1);
  });

  test('two messages sent while the preview wakes: one wake, then both are asked for; none is dropped', async ({ page, request }) => {
    const sent = posts(page);
    await scenario(request, 'STOPPED');
    await open(page);
    await ask(page, 'Make the waiting room list longer');
    await ask(page, 'Show the clinic phone number on Today');
    await expect(thread(page).locator('.k-msg--you')).toContainText(['Make the waiting room list longer', 'Show the clinic phone number on Today']);
    await expect.poll(() => sent.filter((x) => x.url === '/projects/harbour/changes').map((x) => (x.body as { prompt: string }).prompt), { timeout: 10_000 })
      .toEqual(['Make the waiting room list longer', 'Show the clinic phone number on Today']);
    expect(sent.filter((x) => x.url.endsWith('/preview/wake'))).toHaveLength(1);
    // the first is made; the second, sent while the first runs, is refused by the API and comes back to be sent again
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applying', { timeout: 10_000 });
    await expect(input(page)).toHaveValue('Show the clinic phone number on Today');
    await expect(page.locator('.k-toast')).toContainText('Studio couldn’t start that change.');
    await expect(thread(page).locator('.k-msg--you', { hasText: 'Show the clinic phone number on Today' })).toHaveCount(0);
  });

  test('the page picker also holds the demo people: picking one copies its sign-in', async ({ page, request, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await scenario(request, 'LIVE');
    await open(page);
    await page.locator('.k-deviceframe__page').click();
    const menu = page.getByRole('menu', { name: 'Pages' });
    await expect(menu.locator('.k-menu__sep')).toHaveCount(2);
    const people = menu.getByRole('menuitem');
    await expect(people).toHaveText(['Front desk' + 'priya.shah@harbourclinics.co.uk', 'Physio' + 'emma.hale@harbourclinics.co.uk', 'Operations manager' + 'ana.costa@harbourclinics.co.uk']);
    await people.first().click();
    await expect(page.locator('.k-toast')).toHaveText(/Copied the front desk sign-in\./);
    await expect(page.locator('.k-toast')).toHaveCount(1);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('priya.shah@harbourclinics.co.uk harbour123');
  });

  test('while Studio asks whether the preview answers, the device says so in one quiet line', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await page.route(/\/app-preview\/harbour$/, async (route) => { await held; await route.continue(); });
    await page.goto('/p/harbour');
    await expect(page.locator('.s-live-reach')).toHaveText('Reaching the preview…');
    release();
    await expect(app(page).getByRole('main')).toBeVisible();
    await expect(page.locator('.s-live-reach')).toHaveCount(0);
  });

  for (const [w, h] of [[1280, 2200], [390, 2200]]) {
    test(`a tall thread at ${w}: the latest two changes show, two fold (a hidden thread folds nothing)`, async ({ page, request }) => {
      await scenario(request, 'LIVE', true);
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/p/harbour');
      await expect(app(page).getByRole('main')).toBeVisible();
      if (w < 761) {
        await expect(page.locator('.s-convo')).toBeHidden();   // the phone opens on the app
        await page.waitForTimeout(1500);   // the turns fill in meanwhile, out of sight
        await page.locator('.s-tabs').getByRole('button', { name: 'Conversation' }).click();
      }
      await expect(thread(page).locator('.s-live-fold > .k-msg__think .k-msg__done')).toHaveText('2 earlier changes');
      await expect(page.locator('.s-thread > .s-live-turn')).toHaveCount(2);
    });
  }

  test('older changes fold to one line; the latest two show, Undo on the newest, Compare lays before over after', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'LIVE', true);
    await open(page);
    const fold = thread(page).locator('.s-live-fold');
    await expect(fold.locator('> .k-msg__think .k-msg__done')).toHaveText('2 earlier changes');
    await expect(thread(page).locator('.s-live-turn').filter({ has: page.locator('.k-change') })).toHaveCount(4);
    const shown = page.locator('.s-thread > .s-live-turn');
    await expect(shown).toHaveCount(2);
    await expect(shown.nth(0).locator('.k-change')).toHaveAttribute('data-state', 'undone');
    await expect(shown.nth(0).locator('.k-change__title')).toHaveText('A bigger Check in button');
    await expect(shown.nth(0).locator('.k-msg__chip')).toContainText('Today');   // sent from Today, and it doesn't name a page
    await expect(shown.nth(1).locator('.k-msg--you .k-mention')).toHaveText('Today');   // it names the page: a mention, no chip
    await expect(shown.nth(1).locator('.k-msg__chip')).toHaveCount(0);
    await expect(shown.nth(1).locator('.k-msg__done')).toHaveText('Thought for 2s');
    await expect(shown.nth(1).locator('.k-msg__text').last()).toHaveText('The menu now matches where the front desk lands.');
    await expect(shown.nth(1).locator('.k-change')).toHaveAttribute('data-latest', 'true');
    await expect(shown.nth(1).getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(fold.locator('> .k-msg__sum')).not.toHaveAttribute('data-open');
    await fold.locator('> .k-msg__think .k-msg__done').click();
    await expect(fold.locator('> .k-msg__sum')).toHaveAttribute('data-open', '');
    await expect(fold.locator('.k-change__title')).toHaveText(['Takings so far on Today', 'Clinic name in every page header']);
    await expect(fold.locator('.k-change').nth(1).locator('.k-change__page')).toHaveCount(4);
    await expect(fold.getByRole('button', { name: 'Restore' })).toHaveCount(2);   // older live changes restore, the newest undoes

    // the "why" and the steps behind "Thought for"
    await shown.nth(1).locator('.k-msg__done').click();
    await expect(shown.nth(1).locator('.k-msg__sum-body')).toContainText('Only the front desk\'s menu changes.');
    await expect(shown.nth(1).locator('.k-msg__sum-body .k-step')).toHaveCount(4);

    await shown.nth(1).getByRole('button', { name: 'Compare' }).click();
    const cmp = page.locator('.s-live-cmp');
    await expect(cmp).toBeVisible();
    await expect(shown.nth(1).getByRole('button', { name: 'Compare' })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => cmp.locator('img').evaluateAll((xs) => xs.every((x) => (x as HTMLImageElement).naturalWidth === 1280))).toBe(true);
    const handle = cmp.getByRole('slider', { name: 'Before and after' });
    await handle.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(handle).toHaveAttribute('aria-valuenow', '45');
    await page.keyboard.press('Escape');
    await expect(cmp).toHaveCount(0);
    await expect(shown.nth(1).getByRole('button', { name: 'Compare' })).toBeFocused();
    await shown.nth(1).getByRole('button', { name: 'Compare' }).click();
    await cmp.getByRole('button', { name: 'Close' }).click();
    await expect(cmp).toHaveCount(0);
    await expect(shown.nth(1).getByRole('button', { name: 'Compare' })).toBeFocused();   // Close, like Esc, gives focus back
    expect(errors).toEqual([]);
  });

  test('Versions: Live on the current change, Undone, and Restore asks first', async ({ page, request }) => {
    const sent = posts(page);
    await scenario(request, 'DRAFTING');
    await page.goto('/p/harbour');
    await expect(page.locator('.k-topbar__crumb')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Versions' })).toHaveCount(0);   // nothing to go back to yet

    await scenario(request, 'LIVE', true);
    await page.goto('/p/harbour?view=build');   // it stays in the top bar on every view while the app runs
    const trigger = page.getByRole('button', { name: 'Versions' });
    await trigger.click();
    const pop = page.getByRole('dialog', { name: 'Versions' });
    await expect(pop).toBeVisible();
    await expect(pop.locator('.k-versions__title')).toHaveText(['Today leads the front desk menu', 'A bigger Check in button', 'Clinic name in every page header', 'Takings so far on Today', 'First full build']);
    await expect(pop.locator('.k-versions__row').nth(0)).toHaveAttribute('aria-current', 'true');
    await expect(pop.locator('.k-versions__row').nth(0).locator('.k-versions__status')).toHaveText('Live');
    await expect(pop.locator('.k-versions__row').nth(1)).toHaveAttribute('data-undone', '');
    await expect(pop.locator('.k-versions__row').nth(1)).toContainText('Undone');
    await expect(pop.getByRole('button', { name: 'Restore to before this' })).toHaveCount(2);
    await expect(pop.locator('.k-versions__row').nth(4).getByRole('button')).toHaveCount(0);   // never on the first build
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await pop.locator('.k-versions__row').nth(2).hover();
    await pop.locator('.k-versions__row').nth(2).getByRole('button', { name: 'Restore to before this' }).click();
    const dlg = page.getByRole('alertdialog', { name: 'Restore to before this change?' });
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('.k-dialog__body')).toHaveText('This undoes “Clinic name in every page header” and one later change. Everything saved in the app stays.');
    await expect(dlg.getByRole('button', { name: 'Restore' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    expect(sent.some((x) => x.url.endsWith('/undo'))).toBe(false);

    await trigger.click();
    await pop.locator('.k-versions__row').nth(2).hover();
    await pop.locator('.k-versions__row').nth(2).getByRole('button', { name: 'Restore to before this' }).click();
    await dlg.getByRole('button', { name: 'Restore' }).click();
    await expect.poll(() => sent.find((x) => x.url.endsWith('/undo'))?.url).toMatch(/\/changes\/job_harbour_4\/undo$/);
    await trigger.click();
    await expect(pop.locator('.k-versions__row').nth(0).locator('.k-versions__status')).toHaveText('Undone');   // it and the change after it
    await expect(pop.locator('.k-versions__row').nth(2)).toContainText('Undone');
    await expect(pop.locator('.k-versions__row').nth(3).locator('.k-versions__status')).toHaveText('Live');
    await pop.getByRole('button', { name: 'All versions' }).click();
    await expect.poll(() => params(page).view).toBe('build');
  });

  test('the Usage sheet is a Kiln dialog: what was spent, by stage and model, every call; Esc closes it', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'LIVE', true);
    await page.goto('/p/harbour?sheet=usage');
    const sheet = page.getByRole('dialog', { name: 'Usage' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveClass(/k-dialog__panel/);
    await expect(sheet.locator('.k-dialog__title')).toHaveText('Usage');
    await expect(sheet.locator('.s-usage__sum')).toHaveText(/^\$\d+\.\d\d$/);
    await expect(sheet.locator('section.k-schema')).toHaveCount(3);
    await expect(sheet.locator('section.k-schema').first().locator('tbody')).toContainText('Changes');
    await expect(sheet.getByRole('button', { name: 'Close' })).toBeFocused();
    await expect(page.locator('.s-app')).toHaveAttribute('inert', '');   // the page behind is out of reach
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);   // Tab stays inside
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.s-app')).not.toHaveAttribute('inert');
    await expect.poll(() => params(page).sheet).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('a change that needs new data: the card hands the ask to the Plan', async ({ page, request }) => {
    test.setTimeout(30_000);
    await scenario(request, 'LIVE');
    await open(page);
    await ask(page, 'Show a patient’s emergency contact');
    const card = cards(page).last();
    await expect(card).toHaveAttribute('data-state', 'data', { timeout: 15_000 });
    await card.getByRole('button', { name: 'Open the plan' }).click();
    await expect.poll(() => params(page).view).toBe('plan');
    await expect(input(page)).toHaveValue('Keep each patient’s emergency contact');
    await expect(input(page)).toHaveAttribute('placeholder', 'Ask for a change to the plan');   // sent from here, it changes the plan
  });

  test('(Review Focus 2) a live app with no changes yet: just the app, and the thread’s one line', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'LIVE');
    await open(page);
    await expect(thread(page).locator('.s-live-turn, .s-live-fold')).toHaveCount(0);
    await expect(thread(page).locator('.k-msg__text').last()).toHaveText('It’s running. Try it, then tell me what to change.');
    await expect(app(page).getByText('Today at Harbour Quay')).toBeVisible();
    await page.getByRole('button', { name: 'Versions' }).click();
    await expect(page.locator('.k-versions__title')).toHaveText(['First full build']);
    await expect(page.locator('.k-versions__status')).toHaveText(['Live']);
    expect(errors).toEqual([]);
  });

  test('(Review Focus 3) the stream drops mid-change and replays from the start: no step or card twice', async ({ page, request }) => {
    test.setTimeout(40_000);
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    let replays = 0;
    await page.route(/\/jobs\/[^/]+\/events\?after=\d+$/, (route) => { replays++; return route.continue({ url: route.request().url().replace(/\?after=\d+$/, '') }); });
    await scenario(request, 'LIVE');
    await open(page);
    await ask(page);
    await expect(thread(page).locator('.s-live-run .k-step').nth(1)).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect.poll(() => replays, { timeout: 5000 }).toBe(1);
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applied', { timeout: 20_000 });
    await expect(cards(page)).toHaveCount(1);
    await expect(thread(page).locator('.s-live-turn').last().locator('.k-msg__sum-body .k-step')).toHaveCount(4);
    await expect(thread(page).locator('.s-live-turn')).toHaveCount(1);
  });

  test('(Review Focus 4) the app falls asleep while you look: the card shows, your words stay', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page);
    await input(page).fill('Make the waiting room list longer');
    await scenario(request, 'STOPPED');
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep', { timeout: 10_000 });
    await expect(page.locator('.k-deviceframe__sleep-title')).toBeVisible();
    await expect(input(page)).toHaveValue('Make the waiting room list longer');
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'App' })).toHaveAttribute('aria-pressed', 'true');
    expect(params(page)).toEqual({});
  });

  test('(Review Focus 5) typing in the composer moves nothing, and the preview can’t take the keys', async ({ page, request }) => {
    await scenario(request, 'LIVE', true);
    await open(page);
    await page.locator('.s-thread > .s-live-turn').last().getByRole('button', { name: 'Compare' }).click();
    await expect(page.locator('.s-live-cmp')).toBeVisible();
    const before = params(page);
    await input(page).click();
    await input(page).pressSequentially('1[]');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await expect(input(page)).toHaveValue('1[]');
    await expect(page.locator('.s-live-cmp')).toBeVisible();   // Esc in the composer stops a change, nothing else
    await expect(frame(page)).toHaveAttribute('data-device', 'desktop');
    expect(params(page)).toEqual(before);
    // the app in the frame takes focus while someone types: it goes back to the composer
    await input(page).pressSequentially('a');
    await page.locator('.s-live-frame iframe').evaluate((f) => (f as HTMLIFrameElement).focus());
    await expect(input(page)).toBeFocused();
    await page.keyboard.type('b');
    await expect(input(page)).toHaveValue('1[]ab');
  });

  test('a click into the preview right after typing is the person’s own: the app keeps the focus', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page);
    await input(page).click();
    await input(page).pressSequentially('x');
    await page.locator('.s-live-frame iframe').hover();
    await page.locator('.s-live-frame iframe').evaluate((f) => (f as HTMLIFrameElement).focus());
    await page.waitForTimeout(200);
    await expect(input(page)).not.toBeFocused();
  });

  test('(Review Focus 1) a long page name and a long request: cut with data-trunc, nothing overflows', async ({ page, request }) => {
    const long = 'Every appointment booked this week across all six clinics';
    await page.route(/\/spec\/model$/, async (route) => {
      const res = await route.fetch();
      const m = await res.json();
      m.pages = m.pages.map((x: { id: string; title: string }) => (x.id === 'today' ? { ...x, title: long } : x));
      await route.fulfill({ response: res, json: m });
    });
    await scenario(request, 'LIVE', true);
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    const name = page.locator('.k-deviceframe__page-name');
    await expect(name).toHaveText(long);
    await expect(name).toHaveAttribute('data-trunc');
    expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await page.route(/\/projects\/harbour\/changes$/, (route) => route.fulfill({ status: 500, json: { message: 'boom' } }));
    const words = 'Move the waiting room list above the people still to pay, keep the counts where they are and make every row a little taller so the front desk can tap them';
    await ask(page, words);
    await expect(page.locator('.k-toast')).toContainText('Studio couldn’t start that change.');   // one plain sentence, never the API's words
    await expect(input(page)).toHaveValue(words);   // never shown as sent and dropped
    await page.getByRole('button', { name: 'Versions' }).click();
    expect(await page.locator('.k-versions__title').evaluateAll((xs) => xs.every((x) => x.hasAttribute('data-trunc')))).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-thread .k-change, .k-deviceframe__bar, .s-composer')].every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  });

  test('on a phone the panel is the app, and nothing is wider than the screen', async ({ page, request }) => {
    await scenario(request, 'LIVE', true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await expect(app(page).getByRole('main')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

test.describe('screenshots', () => {
  /** Nothing in the frame's bar or the thread runs past its edge. */
  const fits = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.k-deviceframe__bar, .s-thread .k-change, .s-thread .k-msg--you, .k-topbar')].every((el) => el.scrollWidth <= el.clientWidth + 1));
  const live = async (page: Page, request: APIRequestContext) => {
    await scenario(request, 'LIVE', true);
    await open(page);
    await input(page).fill(ASK);   // live.html's composer holds the next request
    await settled(page);
  };

  test('live', async ({ page, request, artifact }) => {
    await live(page, request);
    await shot(page, 'live');
    await artifact('live');
    expect(await fits(page)).toBe(true);
  });

  test('asleep', async ({ page, request, artifact }) => {
    await scenario(request, 'STOPPED', true);
    await open(page);
    await settled(page);
    await shot(page, 'asleep');
    await artifact('asleep');
    expect(await fits(page)).toBe(true);
  });

  for (const [w, h] of [[1280, 800], [1100, 760]]) {
    test(`live at ${w}`, async ({ page, request, artifact }) => {
      await page.setViewportSize({ width: w, height: h });
      await live(page, request);
      await shot(page, `live-${w}`);
      await artifact('live', { as: `live-${w}` });
      expect(await fits(page)).toBe(true);
    });
  }

  test('live, light', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await live(page, request);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await shot(page, 'live-light');
    await artifact('live', { theme: 'light', as: 'live-light' });
    expect(await fits(page)).toBe(true);
  });

  test('live, Technical', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await live(page, request);
    await expect(page.locator('.k-composer .s-live-tech')).toHaveText('/today');
    await shot(page, 'live-technical');
    await artifact('live', { view: 'technical', as: 'live-technical' });
    expect(await fits(page)).toBe(true);
  });

  test('versions', async ({ page, request }) => {
    await live(page, request);
    await page.getByRole('button', { name: 'Versions' }).click();
    await settled(page);
    await shot(page, 'live-versions');
  });

  test('usage', async ({ page, request }) => {
    await scenario(request, 'LIVE', true);
    await page.goto('/p/harbour?sheet=usage');
    await expect(page.getByRole('dialog', { name: 'Usage' })).toBeVisible();
    await settled(page);
    await shot(page, 'usage');
  });
});
