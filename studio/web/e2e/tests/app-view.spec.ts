import type { APIRequestContext, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, shot, consoleErrors, answered, drained } from '../fixtures';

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
/** A sleeping app has no frame: it is not asked, and a real one refuses anyway. The card stands on a blank device. */
async function openAsleep(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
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
    // nothing goes on running: a step the cancel caught is stopped, a step that had finished before it landed stays done (when it lands decides which)
    await expect(thread(page).locator('.s-live-turn').last().locator('.k-step[data-s="live"]')).toHaveCount(0);
    expect(await thread(page).locator('.s-live-turn').last().locator('.k-step[data-s="stopped"]').count()).toBeLessThanOrEqual(1);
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

  test.describe('the person’s marks inside the preview', () => {
    test.use({ body: 'gather' });   // nothing stored is Gather's room; Cinder's is the older switch, `studio-body`
    // what the app draws for the aimed part: its outline's border and its shadows, as the app (inside the frame) computes them
    const marks = (page: Page, character: 'gather' | 'cinder') => test.step(character, async () => {
      await page.addInitScript((c) => { localStorage.setItem('theme', 'dark'); if (c === 'cinder') localStorage.setItem('studio-body', c); }, character);
      await open(page);
      await page.getByRole('button', { name: 'Point at something' }).click();
      const title = (await app(page).locator('.head .title b').boundingBox())!;
      await page.mouse.move(title.x + 10, title.y + title.height / 2);
      const ring = app(page).locator('#__sx .__r[data-t=aim][data-on]');
      await expect(ring).toHaveCount(1);
      // the layer reads the room's colours at most every 300 ms of the app's own age (studio-point.ts `themeAt`): an outline aimed in the app's first 300 ms is drawn in the app's text colour until then
      await expect.poll(() => ring.evaluate((e) => !!e.closest<HTMLElement>('#__sx')!.style.getPropertyValue('--sp'))).toBe(true);
      return ring.evaluate((e) => { const c = getComputedStyle(e); return { border: c.borderTopColor, shadow: c.boxShadow }; });
    });

    test('in Gather’s room the app draws the pointing outline in the room’s ink, with its hairline', async ({ page, request }) => {
      await scenario(request, 'LIVE');
      const ring = await marks(page, 'gather');
      expect(ring.border).toBe('rgb(225, 228, 233)');   // #e1e4e9: Gather's room is blue (spec §4.2)
      expect(ring.shadow).toContain('rgba(11, 12, 15, 0.85)');
    });

    test('in Cinder’s room it is Kiln’s blue as the app’s own theme has it (this app is light), with no edge', async ({ page, request }) => {
      await scenario(request, 'LIVE');
      const ring = await marks(page, 'cinder');
      expect(ring.border).toBe('rgb(47, 111, 228)');   // #2f6fe4: not the #6aa1ff of Studio's dark, the app is light
      expect(ring.shadow).toMatch(/^rgba\(0, 0, 0, 0\) /);   // a transparent hairline
    });
  });

  test('comment mode: a container with no mark of its own says which marked parts it holds, picked or boxed (the request carries `inside`)', async ({ page, request }) => {
    test.setTimeout(60_000);
    const sent = posts(page);
    await scenario(request, 'LIVE');
    await open(page);
    const at = async (css: string) => (await app(page).locator(css).first().boundingBox())!;
    const note = page.getByRole('dialog', { name: /^Note \d on / });
    const write = async (words: string, button: string) => {
      await expect(note).toBeVisible();
      await note.getByRole('textbox').fill(words);
      await note.getByRole('button', { name: button }).click();
    };
    await page.getByRole('button', { name: 'Point at something' }).click();
    const card = await at('.cols > section'), side = await at('.side');   // Today's grid is no piece of the plan; it holds Next up and the two side cards, which are
    await page.mouse.click((card.x + card.width + side.x) / 2, card.y + 40);   // its gap, which is the grid and nothing in it
    await write('Calmer', 'Add note');
    await expect(note).not.toBeVisible();
    await page.mouse.move(side.x - 6, side.y - 6);   // a box round the column of the two side cards, a wrapper with no mark
    await page.mouse.down();
    await page.mouse.move(side.x + side.width / 2, side.y + side.height / 2, { steps: 6 });
    await page.mouse.move(side.x + side.width + 6, side.y + side.height + 6, { steps: 6 });
    await page.mouse.up();
    await write('Tidier', 'Send now');
    await expect.poll(() => sent.some((x) => x.url === '/projects/harbour/changes')).toBe(true);
    const body = sent.find((x) => x.url === '/projects/harbour/changes')!.body as { notes: { text: string; target: { marks?: string[]; inside?: string[]; area?: number[] } }[] };
    expect(body.notes.map((n) => n.text)).toEqual(['Calmer', 'Tidier']);
    expect(body.notes[0].target.marks ?? []).toEqual([]);
    expect(body.notes[0].target.area).toBeUndefined();
    expect(body.notes[0].target.inside).toEqual(['pages/today/content/1', 'pages/today/content/2', 'pages/today/content/3']);
    expect(body.notes[1].target.area).toHaveLength(4);
    expect(body.notes[1].target.inside).toEqual(['pages/today/content/2', 'pages/today/content/3']);
  });

  test('comment mode: a box does not catch a part that is kept hidden (`visibility: hidden`): it is not the box’s element, and it is not counted', async ({ page, request }) => {
    test.setTimeout(60_000);
    const sent = posts(page);
    await scenario(request, 'LIVE');
    await open(page);
    const side = (await app(page).locator('.side').first().boundingBox())!;
    // a dropdown kept in the page and not shown (Tailwind `invisible`), first in the document and inside the box: caught first, it would be the box's element
    const ghost = await app(page).locator('body').evaluate((b) => {
      const r = document.querySelector('.side')!.getBoundingClientRect(), g = document.createElement('div');
      g.setAttribute('role', 'menu'); g.setAttribute('aria-label', 'Ghost');
      g.style.cssText = `position:fixed;left:${r.left + 4}px;top:${r.top + 4}px;width:30px;height:30px;visibility:hidden`;
      b.prepend(g);
      return b.querySelectorAll('*').length;
    });
    expect(ghost).toBeGreaterThan(1);
    await page.getByRole('button', { name: 'Point at something' }).click();
    await page.mouse.move(side.x - 6, side.y - 6);
    await page.mouse.down();
    await page.mouse.move(side.x + side.width / 2, side.y + side.height / 2, { steps: 6 });
    await page.mouse.move(side.x + side.width + 6, side.y + side.height + 6, { steps: 6 });
    await page.mouse.up();
    const note = page.getByRole('dialog', { name: /^Note \d on Area · 1 element$/ });   // the column of the two side cards is the one element in the box: the hidden menu is not counted
    await expect(note).toBeVisible();
    await note.getByRole('textbox').fill('Tidier');
    await note.getByRole('button', { name: 'Send now' }).click();
    await expect.poll(() => sent.some((x) => x.url === '/projects/harbour/changes')).toBe(true);
    const body = sent.find((x) => x.url === '/projects/harbour/changes')!.body as { notes: { target: { area?: number[]; element?: { name?: string; role?: string }; inside?: string[] } }[] };
    expect(body.notes[0].target.area).toHaveLength(4);
    expect(body.notes[0].target.element?.name, 'the hidden menu is not what the box is measured from').not.toBe('Ghost');
    expect(body.notes[0].target.element?.role).not.toBe('menu');
    expect(body.notes[0].target.inside).toEqual(['pages/today/content/2', 'pages/today/content/3']);
  });

  test('comment mode: a container reached from a pick by its crumb says what it holds too', async ({ page, request }) => {
    test.setTimeout(60_000);
    const sent = posts(page);
    await scenario(request, 'LIVE');
    await open(page);
    const note = page.getByRole('dialog', { name: /^Note \d on / });
    await page.getByRole('button', { name: 'Point at something' }).click();
    const title = (await app(page).locator('.head .title b').boundingBox())!;
    await page.mouse.click(title.x + 10, title.y + title.height / 2);
    await expect(note).toBeVisible();
    await note.locator('.s-point-note__crumb').nth(1).click();   // the heading's row (Today's title and its button): the way up from the text
    await expect(page.getByRole('dialog', { name: /^Note 1 on Group/ })).toBeVisible();   // answered: the element is the row now, not the text
    await note.getByRole('textbox').fill('Calmer');
    await note.getByRole('button', { name: 'Send now' }).click();
    await expect.poll(() => sent.some((x) => x.url === '/projects/harbour/changes')).toBe(true);
    const body = sent.find((x) => x.url === '/projects/harbour/changes')!.body as { notes: { target: { marks?: string[]; inside?: string[]; element: { tag: string } } }[] };
    expect(body.notes[0].target.marks ?? []).toEqual([]);
    expect(body.notes[0].target.element.tag).toBe('div');
    expect(body.notes[0].target.inside).toEqual(['pages/today/header/actions/0']);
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
    await openAsleep(page);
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

  test('a sleeping app is not asked whether it answers (its port refuses, and the console says so); waking it asks', async ({ page, request }) => {
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/app-preview/')) asked.push(r.url()); });
    await scenario(request, 'STOPPED');
    await page.goto('/p/harbour?view=app');
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
    await page.waitForTimeout(1500);   // a question to the app goes out within the first moments
    expect(asked).toEqual([]);
    await page.locator('.k-deviceframe__sleep').getByRole('button', { name: 'Wake it' }).click();
    await expect(frame(page)).toHaveAttribute('data-state', 'live', { timeout: 10_000 });
    expect(asked.length).toBeGreaterThan(0);
  });

  test('sending while asleep wakes the preview first, then asks for the change', async ({ page, request }) => {
    const sent = posts(page);
    await scenario(request, 'STOPPED');
    await openAsleep(page);
    await ask(page);
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText(ASK);   // shown at once
    await expect.poll(() => sent.map((x) => x.url).filter((u) => /wake|changes$/.test(u)), { timeout: 10_000 }).toEqual(['/projects/harbour/preview/wake', '/projects/harbour/changes']);
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applying', { timeout: 10_000 });
    await expect(thread(page).locator('.k-msg--you', { hasText: ASK })).toHaveCount(1);
  });

  test('two messages sent while the preview wakes: one wake, then both are asked for; none is dropped', async ({ page, request }) => {
    const sent = posts(page);
    await scenario(request, 'STOPPED');
    await openAsleep(page);
    await ask(page, 'Make the waiting room list longer');
    await ask(page, 'Show the clinic phone number on Today');
    await expect(thread(page).locator('.k-msg--you')).toContainText(['Make the waiting room list longer', 'Show the clinic phone number on Today']);
    await expect.poll(() => sent.filter((x) => x.url === '/projects/harbour/changes').map((x) => (x.body as { prompt: string }).prompt), { timeout: 10_000 })
      .toEqual(['Make the waiting room list longer', 'Show the clinic phone number on Today']);
    expect(sent.filter((x) => x.url.endsWith('/preview/wake'))).toHaveLength(1);
    // the first is made; the second waits for the first to be taken, so it is the one refused (with the API's own sentence) and it comes back to be sent again: whichever arrived first
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applying', { timeout: 10_000 });
    await expect(input(page)).toHaveValue('Show the clinic phone number on Today');
    await expect(page.locator('.k-toast')).toHaveText('Something is already running for this project.');
    await expect(thread(page).locator('.k-msg--you', { hasText: 'Show the clinic phone number on Today' })).toHaveCount(0);
    await expect(thread(page).locator('.k-msg--you', { hasText: 'Make the waiting room list longer' })).toHaveCount(1);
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

  test('a change that needs new data goes to the plan at once: Build shows it being made, and the thread says so in one line', async ({ page, request }) => {
    test.setTimeout(45_000);
    await scenario(request, 'LIVE');
    await open(page);
    await ask(page, 'Show a patient’s emergency contact');
    const card = cards(page).last();
    await expect(card).toHaveAttribute('data-state', 'data', { timeout: 15_000 });
    const edit = page.waitForRequest((r) => r.method() === 'POST' && /\/projects\/harbour\/spec\/edit$/.test(r.url()));
    await card.getByRole('button', { name: 'Change the plan' }).click();
    expect((await edit).postDataJSON()).toEqual({ prompt: 'Keep each patient’s emergency contact' });   // the ask itself: nothing to say again
    await expect.poll(() => params(page).view).toBe('build');
    await expect(thread(page).locator('.k-msg__text', { hasText: 'I’m changing the plan for that. You can watch it on Build.' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Change the plan' })).toHaveCount(0);   // sent once
    await expect(input(page)).toHaveValue('');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
    await expect(page.locator('.s-bc [data-key="table:Patient"]')).toContainText(/emergency\s?contact/i, { timeout: 20_000 });   // the plan's change, on the canvas: the Patient table has its new field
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
    // Compare asks for the App view, and the router writes `?view=app` when its transition commits, a moment after the panel is up: the address is read once it has
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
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

/**
 * "Add images" in the App composer (spec §11.7, item 3): the paperclip, and an image pasted or dropped, attach images to a change; the
 * request names them by key, the thread shows them under the person's words, and the change says which one it used. The chips are
 * the website composer's (Task 14: site.spec.ts), for an app.
 */
test.describe('"Add images" in the App composer', () => {
  // a 1×1 PNG
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const file = (name: string, type = 'image/png', buffer: Buffer = PNG) => ({ name, mimeType: type, buffer });
  const picker = (page: Page) => page.locator('.k-composer input[type="file"]');
  const chips = (page: Page) => page.locator('.k-composer .k-chip[data-state]');
  const toast = (page: Page, text: string) => page.locator('.k-toast__text', { hasText: text });
  const ASSETS = /\/assets$/, CHANGES = /\/changes$/;
  const WORDS = 'Put this photo at the top of the page';   // names no page: the page on screen goes with it, as a chip
  const mine = (request: APIRequestContext) => request.get(`${MOCK}/projects/harbour/assets`).then((r) => r.json() as Promise<{ key: string; label: string; url: string }[]>);
  /** What the page sent to the mock that matters here, in order: the multipart upload is not read, a JSON body is. */
  const sentOf = (page: Page) => {
    const seen: { method: string; url: string; body?: Record<string, unknown> }[] = [];
    page.on('request', (r) => {
      if (r.method() === 'GET' || !r.url().includes(MOCK)) return;
      let body: Record<string, unknown> | undefined;
      if ((r.headers()['content-type'] ?? '').includes('json')) body = r.postDataJSON();
      seen.push({ method: r.method(), url: r.url().replace(/^.*\/api\/mock\/studio/, ''), body });
    });
    return seen;
  };
  const changes = (sent: ReturnType<typeof sentOf>) => sent.filter((x) => x.method === 'POST' && x.url === '/projects/harbour/changes');
  const uploads = (sent: ReturnType<typeof sentOf>) => sent.filter((x) => x.method === 'POST' && x.url === '/projects/harbour/assets');
  const mine422 = 'One of the images is gone. Attach it again.';

  test('the paperclip opens the picker for images, and a chosen image is added as a chip: the page chip stays', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'LIVE');
    await open(page);
    await expect(page.getByRole('button', { name: 'Add images' })).toHaveCount(1);
    await expect(picker(page)).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp,image/avif,image/svg+xml');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add images' }).click();
    const picked = await chooser;
    expect(picked.isMultiple()).toBe(true);
    await picked.setFiles(file('clinic-front.jpg', 'image/jpeg'));
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('clinic-front.jpg');
    await expect(page.locator('.k-composer__chips .k-chip__text').first()).toHaveText('Today');   // the page on screen still goes with the message
    expect((await mine(request)).map((a) => a.label)).toEqual(['clinic front']);
    expect(errors).toEqual([]);
  });

  test('the message goes with the image: the request names its key, the chip goes, the thread shows the image and the change says it used it', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await open(page);
    await picker(page).setInputFiles([file('clinic-front.jpg', 'image/jpeg'), file('waiting-room.png')]);
    await expect(chips(page)).toHaveCount(2);
    for (let i = 0; i < 2; i++) await expect(chips(page).nth(i)).toHaveAttribute('data-state', 'done');
    const keys = (await mine(request)).map((a) => a.key);
    expect(keys).toHaveLength(2);
    await ask(page, WORDS);
    // the two uploads run at once and the server may take them in either order, so which chip holds which key is not fixed: both keys go, whichever way round
    await expect.poll(() => { const b = changes(sent)[0]?.body; return b && { ...b, assets: [...(b.assets as string[])].sort() }; }).toEqual({ prompt: WORDS, page: '/today', assets: [...keys].sort() });
    await expect(chips(page)).toHaveCount(0);   // they went with the message
    await expect(input(page)).toHaveValue('');
    const bubble = thread(page).locator('.k-msg--you', { hasText: WORDS });
    await expect(bubble.locator('.k-msg__chip', { hasText: 'clinic front' })).toBeVisible();   // under the words, at once
    await expect(bubble.locator('.k-msg__chip', { hasText: 'waiting room' })).toBeVisible();
    await expect(bubble.locator('.k-msg__chip', { hasText: 'Today' })).toBeVisible();   // beside the page chip
    const card = cards(page).last();
    await expect(card).toHaveAttribute('data-state', 'applied', { timeout: 25_000 });
    await expect(thread(page).locator('.s-live-turn').last().locator('.k-msg:not(.k-msg--you) .k-msg__text')).toHaveText('Today now shows ‘clinic front’ and ‘waiting room’.');
    // the job carries them: after a reload the bubble still shows both, each a link to its image
    await page.reload();
    await expect(app(page).getByRole('main')).toBeVisible();
    const again = thread(page).locator('.k-msg--you', { hasText: WORDS });
    await expect(again.locator('button.k-msg__chip', { hasText: /clinic front|waiting room/ })).toHaveCount(2);
    const popup = page.waitForEvent('popup');
    await again.locator('button.k-msg__chip', { hasText: 'clinic front' }).click();   // opens the image in its own tab
    expect((await popup).url()).toMatch(/\/api\/mock\/studio\/projects\/harbour\/assets\/photo\d+$/);
    await (await popup).close();
    expect(errors).toEqual([]);
  });

  test('words sent while an image is still being added show at once, and go after it with its key', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await page.route(ASSETS, async (r) => { if (r.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1500)); await r.continue(); });
    await open(page);
    await picker(page).setInputFiles(file('slow.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'uploading');
    await ask(page, WORDS);
    await expect(thread(page).locator('.k-msg--you', { hasText: WORDS })).toHaveCount(1);   // in the thread now, not gone for as long as the upload takes
    await expect(input(page)).toHaveValue('');
    expect(changes(sent)).toHaveLength(0);   // nothing asked for yet
    await expect.poll(() => changes(sent).length, { timeout: 15_000 }).toBe(1);
    const [{ key }] = await mine(request);
    expect(changes(sent)[0].body).toEqual({ prompt: WORDS, page: '/today', assets: [key] });
    await expect(chips(page)).toHaveCount(0);
    await expect(thread(page).locator('.k-msg--you', { hasText: WORDS })).toHaveCount(1);   // the same words, now as the change's own
  });

  test('too big or not an image: refused before anything is sent, in the design’s sentences; the other files and the words are kept', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await open(page);
    await input(page).fill('Use the big one');
    await picker(page).setInputFiles([file('ok.png'), file('big.png', 'image/png', Buffer.alloc(9 * 1024 * 1024))]);
    await expect(toast(page, 'That image is over 8 MB.')).toBeVisible();
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('ok.png');
    await picker(page).setInputFiles(file('notes.txt', 'text/plain', Buffer.from('hello')));
    await expect(toast(page, 'Use a PNG, JPG, WebP, AVIF or SVG image.')).toBeVisible();
    await expect(chips(page)).toHaveCount(1);
    await expect(input(page)).toHaveValue('Use the big one');
    expect(uploads(sent)).toHaveLength(1);   // only the good one was ever sent
  });

  test('the server refuses what the browser let through: the API’s own sentence for an app, the chip stays to be removed', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page);
    // the bytes are not an image, whatever the name and the type say
    await picker(page).setInputFiles(file('photo.png', 'image/png', Buffer.from('this is only text, not an image at all')));
    await expect(toast(page, 'Use a PNG, JPG, WebP, AVIF or SVG image.')).toBeVisible();   // the API refused the bytes, not the type: its sentence for an app
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await page.getByRole('button', { name: 'Remove photo.png' }).click();
    await expect(chips(page)).toHaveCount(0);
    expect(await mine(request)).toEqual([]);
  });

  test('sixty images is the limit: the sentence, and the chip can be removed', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'This project holds 60 images. Remove one first.' } }) : r.continue()));
    await open(page);
    await picker(page).setInputFiles(file('one-too-many.png'));
    await expect(toast(page, 'This project holds 60 images. Remove one first.')).toBeVisible();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await page.getByRole('button', { name: 'Remove one-too-many.png' }).click();
    await expect(chips(page)).toHaveCount(0);
  });

  test('an upload that fails keeps its chip with the reason, the words stay, and Try again sends it', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { message: 'EIO: write failed' } }) : r.continue()));
    await open(page);
    await input(page).fill(WORDS);
    await picker(page).setInputFiles(file('first.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await expect(toast(page, 'Studio couldn’t save that image. Try again.')).toBeVisible();
    await expect(page.getByText('EIO')).toHaveCount(0);
    await expect(input(page)).toHaveValue(WORDS);
    await page.unroute(ASSETS);
    await page.getByRole('button', { name: 'Try first.png again' }).click();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    expect((await mine(request)).map((a) => a.label)).toEqual(['first']);
    expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  });

  test('the server is not answering: the chip keeps the file and says why; back online, Try again sends it', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.abort('connectionfailed') : r.continue()));
    await open(page);
    await input(page).fill(WORDS);
    await picker(page).setInputFiles(file('offline.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await expect(toast(page, 'Studio’s server isn’t answering. Try again when it is back.')).toBeVisible();
    await expect(input(page)).toHaveValue(WORDS);
    await page.unroute(ASSETS);
    await page.getByRole('button', { name: 'Try offline.png again' }).click();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
  });

  test('an image removed in another tab before the send: a 422 takes only its chip, the other chip and the words stay, and the next send goes', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await open(page);
    await picker(page).setInputFiles([file('gone.png'), file('stays.png')]);
    for (let i = 0; i < 2; i++) await expect(chips(page).nth(i)).toHaveAttribute('data-state', 'done');
    const [gone, stays] = await mine(request);
    expect((await request.delete(`${MOCK}/projects/harbour/assets/${gone.key}`)).status()).toBe(200);   // the other tab
    await ask(page, WORDS);
    await expect(toast(page, mine422)).toBeVisible();
    await expect.poll(() => changes(sent).length).toBe(1);
    expect(changes(sent)[0].body).toEqual({ prompt: WORDS, page: '/today', assets: [gone.key, stays.key] });
    await expect(chips(page)).toHaveCount(1);   // only the gone image's chip went
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('stays.png');
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await expect(input(page)).toHaveValue(WORDS);   // the words are back
    await expect(thread(page).locator('.k-msg--you', { hasText: WORDS })).toHaveCount(0);   // and are not shown as sent
    await input(page).press('Enter');
    await expect.poll(() => changes(sent).length).toBe(2);
    expect(changes(sent)[1].body).toEqual({ prompt: WORDS, page: '/today', assets: [stays.key] });
    await expect(chips(page)).toHaveCount(0);
  });

  test('a change that could not be started gives back the words and the chips', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await page.route(CHANGES, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { message: 'boom' } }) : r.continue()));
    await open(page);
    await picker(page).setInputFiles(file('kept.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await ask(page, WORDS);
    await expect(toast(page, 'Studio couldn’t start that change.')).toBeVisible();
    await expect(input(page)).toHaveValue(WORDS);
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await expect(thread(page).locator('.k-msg--you', { hasText: WORDS })).toHaveCount(0);
    await page.unroute(CHANGES);
    await input(page).press('Enter');
    await expect.poll(() => changes(sent).length).toBe(2);
    expect((changes(sent)[1].body as { assets: string[] }).assets).toHaveLength(1);
  });

  test('an image removed from its chip leaves the project; a double Enter asks once', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await open(page);
    await picker(page).setInputFiles([file('drop.png'), file('keep.png')]);
    for (let i = 0; i < 2; i++) await expect(chips(page).nth(i)).toHaveAttribute('data-state', 'done');
    await page.getByRole('button', { name: 'Remove drop.png' }).click();
    await expect(chips(page)).toHaveCount(1);
    expect((await mine(request)).map((a) => a.label)).toEqual(['keep']);
    await input(page).fill(WORDS);
    await input(page).press('Enter');
    await input(page).press('Enter');
    await expect.poll(() => changes(sent).length).toBe(1);
    await page.waitForTimeout(300);
    expect(changes(sent)).toHaveLength(1);
  });

  test('an image pasted into the words, and files dropped on the composer, are attached the same way; a paste of words is a paste of words', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await open(page);
    const dropping = page.locator('.k-composer');
    // dragging files over the composer says it takes them
    await page.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'dragged.png', { type: 'image/png' }));
      document.querySelector('.k-composer')!.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, PNG.toString('base64'));
    await expect(dropping).toHaveAttribute('data-drop', '');
    await page.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'dropped.png', { type: 'image/png' }));
      document.querySelector('.k-composer')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, PNG.toString('base64'));
    await expect(dropping).not.toHaveAttribute('data-drop');
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('dropped.png');
    await page.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'pasted.png', { type: 'image/png' }));
      document.querySelector('textarea[aria-label="Message"]')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, PNG.toString('base64'));
    await expect(chips(page)).toHaveCount(2);
    await expect(chips(page).nth(1).locator('.k-chip__text')).toHaveText('pasted.png');
    for (let i = 0; i < 2; i++) await expect(chips(page).nth(i)).toHaveAttribute('data-state', 'done');
    // an image that comes with words (a copied table cell) leaves the paste to the words
    const kept = await page.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'pasted words');
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'cell.png', { type: 'image/png' }));
      const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      document.querySelector('textarea[aria-label="Message"]')!.dispatchEvent(e);
      return e.defaultPrevented;
    }, PNG.toString('base64'));
    expect(kept).toBe(false);
    await expect(chips(page)).toHaveCount(2);
  });

  test('a seventh image is refused before it is sent, with the sentence; the six stay, and the message goes with them', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await open(page);
    await input(page).fill(WORDS);
    await picker(page).setInputFiles(Array.from({ length: 7 }, (_, i) => file(`shot-${i + 1}.png`)));
    await expect(toast(page, 'Attach at most 6 images to one change.')).toBeVisible();
    await expect(chips(page)).toHaveCount(6);
    for (let i = 0; i < 6; i++) await expect(chips(page).nth(i)).toHaveAttribute('data-state', 'done');
    await expect(page.locator('.k-composer .k-chip[data-state]', { hasText: 'shot-7.png' })).toHaveCount(0);
    expect(uploads(sent)).toHaveLength(6);   // the seventh was never uploaded
    // one more chosen later is refused the same way
    await picker(page).setInputFiles(file('shot-8.png'));
    await expect(chips(page)).toHaveCount(6);
    expect(uploads(sent)).toHaveLength(6);
    expect(await mine(request)).toHaveLength(6);
    await input(page).press('Enter');
    await expect.poll(() => changes(sent).length).toBe(1);
    expect((changes(sent)[0].body as { assets: string[] }).assets).toHaveLength(6);
    await expect(chips(page)).toHaveCount(0);
    await expect(input(page)).toHaveValue('');
  });

  test('an old tab sends seven anyway: the API’s own sentence, not “couldn’t start”; the words and every chip come back', async ({ page, request }) => {
    await scenario(request, 'LIVE');
    await page.route(CHANGES, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'Attach at most 6 images to one change.' } }) : r.continue()));
    await open(page);
    await picker(page).setInputFiles([file('one.png'), file('two.png')]);
    for (let i = 0; i < 2; i++) await expect(chips(page).nth(i)).toHaveAttribute('data-state', 'done');
    await ask(page, WORDS);
    await expect(toast(page, 'Attach at most 6 images to one change.')).toBeVisible();
    await expect(page.locator('.k-toast__text', { hasText: 'Studio couldn’t start that change.' })).toHaveCount(0);
    await expect(input(page)).toHaveValue(WORDS);
    await expect(chips(page)).toHaveCount(2);
  });

  test('chips that will be sent are visible wherever the composer sends them: attached on the App view, still there, removable, on the Build view', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await open(page);
    await picker(page).setInputFiles(file('stays.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' }).click();
    await expect(page).toHaveURL(/view=build/);
    await expect(page.getByRole('button', { name: 'Add images' })).toHaveCount(0);   // the paperclip is on the App view only
    await expect(chips(page)).toHaveCount(1);   // the chip is not hidden while it would still go
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('stays.png');
    await expect(page.getByRole('button', { name: 'Remove stays.png' })).toBeVisible();
    await ask(page, WORDS);
    await expect.poll(() => changes(sent).length).toBe(1);
    const [{ key }] = await mine(request);
    expect(changes(sent)[0].body).toMatchObject({ prompt: WORDS, assets: [key] });
    await expect(chips(page)).toHaveCount(0);
  });

  test('Try again on a failed change that cannot be started gives back the words and the images that are still there', async ({ page, request }) => {
    test.setTimeout(60_000);
    const sent = sentOf(page);
    await scenario(request, 'LIVE');
    await open(page);
    await picker(page).setInputFiles(file('clinic-front.jpg', 'image/jpeg'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    const [{ key }] = await mine(request);
    await ask(page, WORDS);
    await expect.poll(() => changes(sent).length).toBe(1);
    await drained(page);   // a reload with the change still unanswered keeps its words (they stay kept until it is known they went), and they come back a second time with Try again
    // the mock's changes do not fail: the jobs list says this one did
    await page.route(/\/projects\/harbour\/jobs$/, async (r) => {
      const res = await r.fetch();
      const jobs = (await res.json()) as { kind: string; prompt: string }[];
      await r.fulfill({ response: res, json: jobs.map((j) => (j.kind === 'CHANGE' && j.prompt === WORDS ? { ...j, status: 'FAILED', error: 'The change didn’t make it', endedAt: new Date().toISOString() } : j)) });
    });
    await page.reload();
    await expect(app(page).getByRole('main')).toBeVisible();
    const card = cards(page).last();
    await expect(card).toHaveAttribute('data-state', 'failed');
    await page.route(CHANGES, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { message: 'boom' } }) : r.continue()));
    await card.getByRole('button', { name: 'Try again' }).click();
    await expect(toast(page, 'Studio couldn’t start that change.')).toBeVisible();
    await expect(input(page)).toHaveValue(WORDS);   // the words are back
    // (the mock's own change is still running, so the composer waits to be asked again: its chips show once it asks for a change)
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change', { timeout: 20_000 });
    await expect(chips(page)).toHaveCount(1);   // and the image that is still there
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('clinic front');
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    expect(changes(sent)[1].body).toMatchObject({ prompt: WORDS, assets: [key] });   // Try again asked for the same image
    await page.unroute(CHANGES);
    await input(page).press('Enter');
    await expect.poll(() => changes(sent).length).toBe(3);
    expect(changes(sent)[2].body).toMatchObject({ prompt: WORDS, assets: [key] });   // and sending it again takes the chip with it
  });

  test('an app’s image is a photo whatever was asked: a logo asked for through the API gets a photo key, so `logo` never comes back; and an image given to a running change stays (409)', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'LIVE');
    const url = `${MOCK}/projects/harbour/assets`;
    const made = (await (await request.post(url, { multipart: { file: file('logo.png'), kind: 'logo' } })).json()) as { key: string; kind: string };
    expect([made.key, made.kind]).toEqual(['photo1', 'photo']);
    await open(page);
    await picker(page).setInputFiles(file('hero.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    const hero = (await mine(request)).find((a) => a.label === 'hero')!;
    await ask(page, WORDS);
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applying', { timeout: 10_000 });
    const busy = await request.delete(`${MOCK}/projects/harbour/assets/${hero.key}`);   // the change has not written it yet, and will
    expect(busy.status()).toBe(409);
    expect(((await busy.json()) as { message: string }).message).toBe('That image is part of a change that is still being made. Wait for it to finish.');
    expect((await request.delete(`${MOCK}/projects/harbour/assets/${made.key}`)).status()).toBe(200);   // an image no change was given goes
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applied', { timeout: 25_000 });
  });

  test('asleep: sending wakes the preview first, and the images go with the request', async ({ page, request }) => {
    const sent = sentOf(page);
    await scenario(request, 'STOPPED');
    await openAsleep(page);
    await expect(page.getByRole('button', { name: 'Add images' })).toHaveCount(1);   // asleep.html has it too
    await picker(page).setInputFiles(file('while-asleep.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    const [{ key }] = await mine(request);
    await ask(page, WORDS);
    await expect.poll(() => sent.map((x) => x.url).filter((u) => /wake|changes$/.test(u)), { timeout: 10_000 }).toEqual(['/projects/harbour/preview/wake', '/projects/harbour/changes']);
    expect(changes(sent)[0].body).toMatchObject({ prompt: WORDS, assets: [key] });
    await expect(thread(page).locator('.k-msg--you', { hasText: WORDS }).locator('.k-msg__chip', { hasText: 'while asleep' })).toBeVisible();
  });

  test('an image the app now shows stays: removing its chip’s image from the project is a 409 naming the page', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'LIVE');
    await open(page);
    await picker(page).setInputFiles(file('hero.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    const [{ key }] = await mine(request);
    await ask(page, WORDS);
    await expect(cards(page).last()).toHaveAttribute('data-state', 'applied', { timeout: 25_000 });
    const used = await request.delete(`${MOCK}/projects/harbour/assets/${key}`);
    expect(used.status()).toBe(409);
    expect(((await used.json()) as { message: string }).message).toBe('That image is used on Today. Ask for it to be replaced first.');
    await cards(page).last().getByRole('button', { name: 'Undo' }).click();   // put back: the image is no longer used
    await expect(cards(page).last()).toHaveAttribute('data-state', 'undone', { timeout: 25_000 });   // an undo on its way counts already
    await expect.poll(async () => (await request.delete(`${MOCK}/projects/harbour/assets/${key}`)).status(), { timeout: 15_000 }).toBe(200);   // refused until the undo has put the page back
    await page.reload();
    await expect(app(page).getByRole('main')).toBeVisible();
    await expect(thread(page).locator('.k-msg--you', { hasText: WORDS }).locator('span.k-msg__chip--static', { hasText: 'Removed image' })).toBeVisible();   // a plain label now, not a button that opens it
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
    await openAsleep(page);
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

  // the composer with two images attached, the second still being added: read beside live.html (its paperclip) and Kiln's Composer "With context"
  test('attach', async ({ page, request, artifact, browser }) => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    let release!: () => void;
    const held = new Promise<void>((done) => { release = done; });
    await page.route(/\/assets$/, async (r) => {
      if (r.request().method() === 'POST' && (r.request().postDataBuffer()?.toString('latin1') ?? '').includes('waiting-room.png')) await held;
      await r.continue();
    });
    await scenario(request, 'LIVE', true);
    await open(page);
    await page.locator('.k-composer input[type="file"]').setInputFiles([{ name: 'clinic-front.jpg', mimeType: 'image/jpeg', buffer: png }, { name: 'waiting-room.png', mimeType: 'image/png', buffer: png }]);
    const chips = page.locator('.k-composer .k-chip[data-state]');
    await expect(chips).toHaveCount(2);
    await expect(chips.nth(0)).toHaveAttribute('data-state', 'done');
    await expect(chips.nth(1)).toHaveAttribute('data-state', 'uploading');
    await input(page).fill(ASK);
    await settled(page);
    await shot(page, 'app-attach-1440-dark');
    await artifact('live', { as: 'app-attach' });
    // Kiln's Composer card (its preview.html, wrapped as design/kiln/tools/harness.mjs wraps it), for the "With context" group
    const design = path.join(import.meta.dirname, '..', '..', '..', 'design');
    const kiln = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
    try {
      const card = await kiln.newPage();
      const read = (...file: string[]) => readFileSync(path.join(design, ...file), 'utf8');
      const preview = read('kiln', 'project', 'components', 'Composer', 'preview.html').replace(/^<!--.*?-->\n/, '');
      await card.setContent(`<!DOCTYPE html><html data-theme="dark"><head><meta charset="utf-8"><style>${read('screens', 'kiln', 'tokens.css')}</style><style>${read('kiln', 'project', 'components', 'bundle.css').replace(/^@import[^\n]*\n/, '')}</style><script>${read('kiln', 'project', 'components', 'bundle.js')}</script></head><body style="margin:0;background:var(--canvas)">${preview}</body></html>`);
      await card.evaluate(() => document.fonts.ready);
      await card.screenshot({ path: path.join(import.meta.dirname, '..', 'out', 'app-attach.kiln.artifact.png'), fullPage: true });
    } finally {
      await kiln.close();
      release();
    }
    expect(await fits(page)).toBe(true);
    await expect(chips.nth(0).locator('.k-chip__text')).toHaveText('clinic-front.jpg');
  });

  test('usage', async ({ page, request }) => {
    await scenario(request, 'LIVE', true);
    await page.goto('/p/harbour?sheet=usage');
    await expect(page.getByRole('dialog', { name: 'Usage' })).toBeVisible();
    await settled(page);
    await shot(page, 'usage');
  });
});
