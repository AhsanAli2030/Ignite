import type { Page, Route } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';
import { USER, authApi, axeViolations } from '../resilience-kit';

/**
 * Home's first visit, forming (docs/superpowers/specs/2026-11-17-studio-home-alive-design.md §2, §3, §4, §7 and the matching rows of §8): the words in the
 * composer become a rough sketch beside it, from a first read the mock answers at a pace a test sets (`_firstread`). `key` answers in about a second and
 * asks for a 500 ms pause; the first call after a page loads waits the default 900 ms (the route says which, with its first answer).
 */
const MOCK = '/api/mock/studio';
const DENTAL = 'A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day';
const DENTAL_PARTS = ['Bookings', 'New booking', 'Appointments', 'My day', 'Receptionist', 'Dentist', 'Booking', 'Appointment'];
const NOTE = 'A rough first read of your words. The interview asks about the rest.';
const FAILED = 'Couldn’t read that just now. You can start: the interview asks about everything.';

const input = (page: Page) => page.getByRole('textbox', { name: 'Describe what to build' });
const kind = (page: Page, name: 'App' | 'Website') => page.getByRole('group', { name: 'Kind' }).getByRole('button', { name });
const marks = (page: Page) => page.locator('.s-fr-marks mark');
const parts = (page: Page) => page.locator('.s-fr-sheet .s-fr-part[data-fr-key]');
const names = (page: Page) => parts(page).evaluateAll((els) => els.map((e) => e.textContent ?? ''));
const arrived = (page: Page, n: number) => expect(page.locator('.s-fr-sheet .s-fr-part[data-fr-key][data-state="in"]')).toHaveCount(n, { timeout: 15_000 });
const pace = async (page: Page, p: string) => expect((await page.request.post(`${MOCK}/_firstread`, { data: { pace: p } })).ok()).toBe(true);
/** The first-read calls the page makes, as the lines it sent. */
const calls = (page: Page) => {
  const sent: { line: string; kind?: string }[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith(`${MOCK}/first-read`)) sent.push(r.postDataJSON()); });
  return sent;
};
/** What the console says apart from the browser's own line about a call that was answered with a failure (the failure is the test). */
const apart = (errors: string[]) => errors.filter((e) => !/Failed to load resource/.test(e));
const settled = (page: Page, ms = 2200) => page.waitForTimeout(ms);

test.beforeEach(async ({ page, request }) => {
  await request.post(`${MOCK}/_firstread`, { data: { pace: 'key' } });
  await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
});
test.afterAll(async ({ request }) => { await request.post(`${MOCK}/_firstread`, { data: { pace: 'subscription' } }); });

test.describe('the words form the piece', () => {
  test('words become marks, then parts in their places; no spinner; Start works while it reads; nothing is hot once typing stops', async ({ page }) => {
    const errors = consoleErrors(page), sent = calls(page);
    await page.goto('/');
    await expect(page.locator('.s-fr-piece')).toBeHidden();   // at rest: no piece, and nothing drawn in its place
    await input(page).click();
    await page.keyboard.type(DENTAL, { delay: 6 });
    // it is reading: there is still no piece, nothing spins, Start is there
    await expect(page.locator('.s-fr-sheet')).toHaveAttribute('data-reading', '');
    await expect(page.locator('.s-fr-piece')).toBeHidden();
    await expect(page.locator('[role="progressbar"], .k-spinner')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
    await expect(page.locator('.s-fr-note')).toHaveText(NOTE);
    // understood: each word marked, hot, then its part travels (a layer of its own, never inside the sheet) and lands
    await expect(marks(page)).toHaveText(['booking', 'receptionist', 'books', 'appointments', 'dentist', 'their day'], { timeout: 15_000 });
    await expect(marks(page).first()).toHaveAttribute('data-hot', '');
    await arrived(page, 8);
    expect((await names(page)).sort()).toEqual([...DENTAL_PARTS].sort());
    await expect(page.locator('.s-fr-sheet')).not.toHaveAttribute('data-empty', '');
    await expect(page.locator('.s-fr-piece')).toBeVisible();
    await expect(page.locator('.s-fr-sheet')).not.toHaveAttribute('data-flat', '');   // on glass, where the browser can draw it
    // when typing stops and the parts have landed, nothing is hot: the heat is on what is being made, for a moment
    await settled(page);
    await expect(page.locator('.s-fr-part[data-hot], .s-fr-marks mark[data-hot]')).toHaveCount(0);
    await expect(page.locator('.s-fr-flier')).toHaveCount(0);
    expect(sent).toEqual([{ line: DENTAL }]);   // (no kind: the person has not chosen one)
    expect(apart(errors)).toEqual([]);
  });

  test('a screen reader hears the piece as a labelled list, politely', async ({ page }) => {
    await page.goto('/');
    await input(page).fill(DENTAL);
    await expect(page.locator('.s-fr-piece [role="status"]')).toHaveAttribute('aria-live', 'polite');
    const list = page.getByRole('list', { name: 'What Studio has understood so far' });
    await expect(list.getByRole('listitem')).toHaveText(['Pages: Bookings, New booking, Appointments, My day', 'People: Receptionist, Dentist', 'Records: Booking, Appointment'], { timeout: 15_000 });
    await expect(page.locator('.s-fr-sheet')).toHaveAttribute('aria-hidden', 'true');   // the drawing is not read twice
  });

  test('the first visit, with a piece drawn, has no serious or critical accessibility violation', async ({ page }) => {
    await page.goto('/');
    await input(page).fill(DENTAL);
    await arrived(page, 8);
    await settled(page, 2200);
    expect(await axeViolations(page)).toEqual([]);
  });

  test('a call goes after the pause, for 8 characters or more that changed; never twice for the same words; only the first 600 characters go', async ({ page }) => {
    const sent = calls(page);
    await page.goto('/');
    await input(page).click();
    await page.keyboard.type('A shop', { delay: 5 });
    await settled(page, 1500);
    expect(sent).toEqual([]);   // under 8 characters: not read
    await page.keyboard.type(' for plants', { delay: 5 });
    await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);
    await expect(page.locator('.s-fr-sheet[data-reading]')).toHaveCount(0, { timeout: 5000 });   // answered
    await page.keyboard.type('s', { delay: 5 });
    await page.keyboard.press('Backspace');   // the same words as were read
    await settled(page, 1500);
    expect(sent.length).toBe(1);
    // 2,000 characters pasted: the composer keeps all of it, and the first 600 are read
    const long = ('Track the orders for our bakery and its customers. ').repeat(40).slice(0, 2000);
    await input(page).fill(long);
    await expect.poll(() => sent.length, { timeout: 5000 }).toBe(2);
    expect(sent[1].line).toBe(long.slice(0, 600));
    expect((await input(page).inputValue()).length).toBe(2000);
    await page.keyboard.type(' more at the end');   // past 600: the same line, not read again
    await settled(page, 1800);
    expect(sent.length).toBe(2);
  });

  test('a new call cancels the one in flight, and a late answer for older words is dropped', async ({ page }) => {
    let first: Route | undefined;
    await page.route(`**${MOCK}/first-read`, (r) => { if (!first) first = r; else void r.fallback(); });
    await page.goto('/');
    await input(page).click();
    await page.keyboard.type('Track invoices for a plumber', { delay: 5 });
    await expect.poll(() => !!first, { timeout: 5000 }).toBe(true);   // the first call is out, and held
    const aborted = new Promise<void>((done) => page.on('requestfailed', (r) => { if (r.url().endsWith('/first-read')) done(); }));
    await page.keyboard.type(' and quotes', { delay: 5 });
    await aborted;   // the words changed: the call in flight is cancelled
    await first!.fulfill({ json: { kind: 'APP', pages: [], people: [], records: [{ name: 'Zebra', span: [0, 5] }] } }).catch(() => {});
    await expect(page.locator('.s-fr-sheet .s-fr-chip', { hasText: 'Invoice' })).toBeVisible({ timeout: 10_000 });   // the new call's answer
    await expect(page.locator('.s-fr-sheet .s-fr-chip', { hasText: 'Zebra' })).toHaveCount(0);
  });

  test('words typed back to after their call was ended are read: a call that was ended is not a read', async ({ page }) => {
    await pace(page, 'subscription');   // an answer in about 3.5 s: there is time to change the words while it is out
    const sent = calls(page);
    await page.goto('/');
    await input(page).fill(DENTAL);
    await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);   // the call is out
    await input(page).fill(`${DENTAL} and more`);   // other words: that call is ended
    await input(page).fill(DENTAL);   // and back, before the new words were sent
    await arrived(page, 8);   // read after all
    expect(sent.map((c) => c.line)).toEqual([DENTAL, DENTAL]);
  });

  test('edited in the middle: the marks on changed words go at once, the rest follow their words, and the next read sorts the parts', async ({ page }) => {
    await page.goto('/');
    await input(page).fill(DENTAL);
    await arrived(page, 8);
    await settled(page, 1500);
    // the word "receptionist" is replaced by "nurse": no mark may stay on it, or sit on the word now in its place
    await input(page).evaluate((el: HTMLTextAreaElement) => { const at = el.value.indexOf('receptionist'); el.focus(); el.setSelectionRange(at, at + 'receptionist'.length); });
    await page.keyboard.type('nurse');
    expect(await marks(page).evaluateAll((els) => els.map((e) => e.textContent))).toEqual(['booking', 'books', 'appointments', 'dentist', 'their day']);   // the same tick
    // the words after the edit moved with it: each mark is on its own word
    const marked = await marks(page).evaluateAll((els) => els.map((e) => e.textContent));
    const value = await input(page).inputValue();
    for (const m of marked) expect(value).toContain(m!);
    await expect.poll(async () => (await names(page)).sort(), { timeout: 15_000 }).toContain('Nurse');   // the next read
    await expect.poll(async () => (await names(page)).includes('Receptionist'), { timeout: 5000 }).toBe(false);
    await expect(marks(page)).toHaveText(['booking', 'nurse', 'books', 'appointments', 'dentist', 'their day']);
  });

  test('the layer of marks is the textarea\'s words in the same box: same type, same width, scrolled with it, at every width', async ({ page }) => {
    await page.goto('/');
    const long = DENTAL + '. ' + Array.from({ length: 12 }, (_, i) => `Line ${i}: the receptionist and the dentist`).join('\n');
    for (const w of [1440, 1024, 400]) {
      await page.setViewportSize({ width: w, height: 820 });
      await input(page).fill(long);
      await expect(marks(page).first()).toBeVisible({ timeout: 15_000 });
      const same = await page.evaluate(() => {
        const t = document.querySelector<HTMLTextAreaElement>('.k-composer__input')!, m = document.querySelector<HTMLElement>('.s-fr-marks')!;
        const a = getComputedStyle(t), b = getComputedStyle(m);
        t.scrollTop = t.scrollHeight;
        t.dispatchEvent(new Event('scroll'));
        return {
          font: [a.fontFamily, a.fontSize, a.lineHeight, a.fontWeight, a.letterSpacing].join('|') === [b.fontFamily, b.fontSize, b.lineHeight, b.fontWeight, b.letterSpacing].join('|'),
          width: Math.round(t.clientWidth) === Math.round(m.clientWidth + parseFloat(b.paddingRight)),
          lines: Math.round(m.scrollHeight / parseFloat(b.lineHeight)) === Math.round(t.scrollHeight / parseFloat(a.lineHeight)),
          scrolled: t.scrollTop > 0 && m.scrollTop === t.scrollTop,
        };
      });
      expect(same, `${w}px`).toEqual({ font: true, width: true, lines: true, scrolled: true });
    }
  });

  test('App | Website follows the read until the person has touched it; a read is told the kind only when the person chose it', async ({ page }) => {
    const sent = calls(page);
    await page.goto('/');
    await input(page).fill('A website for a bakery with a menu and opening hours');
    await expect(kind(page, 'Website')).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
    // the switch only followed the read: the next read is not told "a website" (told so, a real read says what it is told, and an app would be started as a site)
    await input(page).fill('');
    await expect(kind(page, 'App')).toHaveAttribute('aria-pressed', 'true');   // emptied: back where it starts (a next read that fails must not leave an app to be started as a site)
    await input(page).fill(DENTAL);
    await arrived(page, 8);
    await expect(kind(page, 'App')).toHaveAttribute('aria-pressed', 'true');
    expect(sent.map((c) => c.kind)).toEqual([undefined, undefined]);
    await kind(page, 'Website').click();
    await input(page).fill('A website for a florist with a gallery and pricing');
    await arrived(page, 2);
    await expect(kind(page, 'Website')).toHaveAttribute('aria-pressed', 'true');   // touched: never again
    expect(sent.at(-1)).toMatchObject({ line: 'A website for a florist with a gallery and pricing', kind: 'SITE' });   // the person's choice goes with the words
    await kind(page, 'App').click();
    await input(page).fill('A website for a florist with a gallery, pricing and a blog');
    await expect.poll(() => sent.at(-1)?.kind, { timeout: 5000 }).toBe('APP');
    await expect(kind(page, 'App')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a start carries the last read as a hint; if it fails the piece and the words stay; the piece cools while it is under way', async ({ page }) => {
    const bodies: Record<string, unknown>[] = [];
    let fail = true;
    await page.route(`**${MOCK}/projects`, async (r) => {
      if (r.request().method() !== 'POST') return r.fulfill({ json: [] });
      bodies.push(r.request().postDataJSON());
      await new Promise((done) => setTimeout(done, 700));
      return fail ? r.fulfill({ status: 500, json: { message: 'Prisma P2002 unique constraint' } }) : r.fulfill({ status: 201, json: { id: 'prj_x', slug: 'harbour', name: 'Dental', status: 'DRAFTING', kind: 'APP' } });
    });
    await page.goto('/');
    await input(page).fill(DENTAL);
    await arrived(page, 8);
    await input(page).press('Enter');
    await expect(page.locator('.s-fr-piece[data-starting]')).toBeVisible();   // the piece cools
    await expect(page.locator('.s-fr-piece[data-starting]')).toHaveCount(0, { timeout: 5000 });
    await expect(page.locator('.k-toast')).toContainText('couldn’t start');
    expect((await names(page)).length).toBe(8);   // the piece and the words stay
    await expect(input(page)).toHaveValue(DENTAL);
    const hint = bodies[0].hint as { kind: string; pages: { name: string; shape: string; span: number[] }[]; people: { name: string }[]; records: { name: string }[] };
    expect(hint.kind).toBe('APP');
    expect(hint.pages.map((p) => p.name)).toEqual(['Bookings', 'New booking', 'Appointments', 'My day']);
    expect(hint.people.map((p) => p.name)).toEqual(['Receptionist', 'Dentist']);
    expect(hint.records.map((p) => p.name)).toEqual(['Booking', 'Appointment']);
    fail = false;
    await input(page).press('Enter');
    await expect(page).toHaveURL('/p/harbour');
  });
});

test.describe('when the read does not come', () => {
  for (const how of ['fail', 'refuse', 'malformed', 'hang'] as const) {
    test(`${how}: the last good read stays, the line says so in the design's words, and Start still works`, async ({ page }) => {
      test.setTimeout(60_000);
      const errors = consoleErrors(page);
      await page.goto('/');
      await input(page).fill('A booking tool for a dental practice with a calendar');
      await arrived(page, 3);   // a good read first (bookings, a calendar and what it keeps; the dentist is not named yet)
      const good = await names(page);
      await expect(page.locator('.s-fr-note')).toHaveText(NOTE);
      await pace(page, how);
      await input(page).press('End');
      await page.keyboard.type(' and the dentist sees their day', { delay: 4 });
      await expect(page.locator('.s-fr-note')).toHaveText(FAILED, { timeout: how === 'hang' ? 15_000 : 8000 });   // a call that is never answered is given up after 6 s
      expect(await names(page)).toEqual(good);
      await expect(page.locator('.s-fr-piece [role="status"]')).toContainText(FAILED);
      await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
      await expect(page.locator('[role="progressbar"], .k-spinner')).toHaveCount(0);
      // it comes back: the line goes with the next good read
      await pace(page, 'key');
      await page.keyboard.type(' and an invoice', { delay: 4 });
      await expect(page.locator('.s-fr-note')).toHaveText(NOTE, { timeout: 15_000 });
      expect(apart(errors)).toEqual([]);
    });
  }

  test('offline: no call is made, the failure line is not shown, and the words are read when the connection is back', async ({ page, context }) => {
    const sent = calls(page);
    await page.goto('/');
    await expect(input(page)).toBeVisible();
    await context.setOffline(true);
    await input(page).fill(DENTAL);
    await settled(page, 1800);
    expect(sent).toEqual([]);
    await expect(page.locator('.s-fr-note')).not.toHaveText(FAILED);
    await context.setOffline(false);
    await arrived(page, 8);
    expect(sent.length).toBe(1);
  });

  test.describe('the session ends', () => {
    test.use({ signedIn: false });
    test('while typing: the words are kept for after sign-in', async ({ page }) => {
      test.setTimeout(60_000);
      await page.addInitScript((value) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('auth-storage', value);
      }, JSON.stringify({ state: { user: USER, isAuthenticated: true }, version: 0 }));
      await authApi(page, (path) => (path === '/auth/me' ? { status: 200, json: { user: USER } } : path === '/auth/refresh' ? { status: 401, json: { message: 'Unauthorized' } } : undefined));
      await page.route(`**${MOCK}/first-read`, (r) => r.fulfill({ status: 401, json: { message: 'Unauthorized' } }));
      await page.goto('/');
      await input(page).fill(DENTAL);
      await expect(page).toHaveURL('/login', { timeout: 15_000 });
      expect(await page.evaluate(() => sessionStorage.getItem('studio.words.new'))).toBe(DENTAL);
    });
  });
});

test.describe('the piece', () => {
  /** Every name drawn is at least 11px as it appears (its size times the sheet's scale), the sheet is between 0.7 and 1.4, and it is inside its column. */
  const fits = (page: Page) => page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>('.s-fr-sheet')!, stage = document.querySelector<HTMLElement>('.s-fr-stage')!;
    const scale = sheet.getBoundingClientRect().width / sheet.offsetWidth, r = sheet.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const px = [...sheet.querySelectorAll('.s-fr-name, .s-fr-chip')].map((e) => parseFloat(getComputedStyle(e).fontSize) * scale);
    const scroll = stage.hasAttribute('data-scroll');
    return {
      scale, smallest: Math.min(...px), scroll, over: document.documentElement.scrollWidth > innerWidth,
      inside: r.left >= s.left - 1 && r.right <= s.right + 1 && (scroll || (r.top >= s.top - 1 && r.bottom <= s.bottom + 1)),
      centred: Math.abs((r.left + r.right) / 2 - (s.left + s.right) / 2) < 2 && (scroll || Math.abs((r.top + r.bottom) / 2 - (s.top + s.bottom) / 2) < 2),
    };
  });
  const MANY = 'An app with a calendar, a dashboard, reports, a menu, a blog, a gallery, pricing, an about page, help, reviews, events and a shop for the front desk, physios, managers, patients, tutors and drivers, keeping bookings, invoices, orders, tasks, photos and defects';

  for (const [w, h] of [[1440, 900], [1024, 720], [400, 820]] as const) {
    test(`${w}px: no piece until something is understood; then ${w >= 1024 ? 'the composer moves aside and the piece is beside it' : 'the piece is under the composer, above the ideas'}; fitted, centred, names never under 11px`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/');
      const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
      // at rest: no piece, and the question and the composer in the middle of the page
      await expect(page.locator('.s-fr-piece')).toBeHidden();
      const rest = await box('.k-hstart .k-composer');
      expect(Math.abs(rest.x + rest.width / 2 - w / 2)).toBeLessThan(2);
      await input(page).fill(DENTAL);
      await arrived(page, 8);
      await settled(page, 900);
      const at = { piece: await box('.s-fr-piece'), composer: await box('.k-hstart .k-composer'), ideas: await box('.k-hstart__ideas') };
      expect(at.composer.width).toBeCloseTo(rest.width, 0);   // (it moved: it was not laid out again)
      if (w >= 1024) { expect(at.piece.x).toBeGreaterThan(at.composer.x + at.composer.width); expect(at.piece.y).toBeLessThan(at.composer.y + at.composer.height); expect(at.composer.x).toBeLessThan(rest.x - 100); }
      else { expect(at.piece.y).toBeGreaterThanOrEqual(at.composer.y + at.composer.height); expect(at.piece.y + at.piece.height).toBeLessThanOrEqual(at.ideas.y); expect(at.composer.x).toBeCloseTo(rest.x, 0); expect(at.composer.y).toBeCloseTo(rest.y, 0); }
      expect(await fits(page)).toMatchObject({ centred: true });
      const few = await fits(page);
      expect(few).toMatchObject({ over: false, inside: true });
      expect(few.scale).toBeGreaterThanOrEqual(0.7 - 0.01);
      expect(few.scale).toBeLessThanOrEqual(1.4 + 0.01);
      expect(few.smallest).toBeGreaterThanOrEqual(10.99);
      // far more than fits: fewer columns, then it scrolls, and the names are still 11px
      await input(page).fill(MANY);
      await expect.poll(async () => (await names(page)).length, { timeout: 15_000 }).toBeGreaterThan(12);
      await arrived(page, (await names(page)).length);
      await settled(page, 900);
      const many = await fits(page);
      expect(many).toMatchObject({ over: false, inside: true });
      expect(many.smallest).toBeGreaterThanOrEqual(10.99);
      if (w < 1024) expect(many.scroll).toBe(true);
      await page.screenshot({ path: `${import.meta.dirname}/../out/home-forming-${w}.png` });
    });
  }

  test('past the limits: one "+N more" chip for each group', async ({ page }) => {
    await page.goto('/');
    await input(page).fill(MANY);
    await expect(page.locator('.s-fr-more').first()).toHaveText(/^\+\d+ more$/, { timeout: 15_000 });
    const counts = await page.evaluate(() => ({
      pages: document.querySelectorAll('.s-fr-pages > .s-fr-part[data-fr-key]').length,   // (the "+N more" is a cell of the grid too, and is not a page)
      people: document.querySelectorAll('.s-fr-sheet > .s-fr-row:first-child > .s-fr-part:not(:has(.s-fr-more))').length,
      more: [...document.querySelectorAll('.s-fr-more')].map((e) => e.textContent),
    }));
    expect(counts.pages).toBeLessThanOrEqual(8);
    expect(counts.people).toBeLessThanOrEqual(5);
    expect(counts.more.length).toBeGreaterThan(0);
    await expect(page.getByRole('list', { name: 'What Studio has understood so far' })).toContainText('and ');
  });

  test('reduced motion: no part travels, no lean; parts are where they belong', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.evaluate(() => { (window as unknown as { __fliers: number }).__fliers = 0; new MutationObserver(() => { if (document.querySelector('.s-fr-flier')) (window as unknown as { __fliers: number }).__fliers++; }).observe(document.body, { childList: true, subtree: true }); });
    await input(page).fill(DENTAL);
    await arrived(page, 8);
    expect(await page.evaluate(() => (window as unknown as { __fliers: number }).__fliers)).toBe(0);
    const stage = (await page.locator('.s-fr-stage').boundingBox())!;
    await page.mouse.move(stage.x + stage.width * 0.9, stage.y + stage.height * 0.1, { steps: 4 });
    await page.waitForTimeout(400);
    expect(await page.locator('.s-fr-lean').evaluate((e) => (e as HTMLElement).style.transform)).toBe('');
  });

  test('it leans a few degrees toward a fine pointer, and comes back', async ({ page }) => {
    await page.goto('/');
    await input(page).fill(DENTAL);
    await arrived(page, 8);
    await settled(page, 1200);   // (a landing rocks the plate: that has gone)
    const stage = (await page.locator('.s-fr-stage').boundingBox())!;
    await page.mouse.move(stage.x + stage.width * 0.95, stage.y + stage.height * 0.5, { steps: 6 });
    await expect.poll(() => page.locator('.s-fr-lean').evaluate((e) => (e as HTMLElement).style.transform)).toMatch(/rotateY\([1-4]\./);
    await page.mouse.move(5, 5, { steps: 4 });
    await expect.poll(() => page.locator('.s-fr-lean').evaluate((e) => (e as HTMLElement).style.transform), { timeout: 5000 }).toBe('');
  });

  test('Studio is reading, and the character shows it: listening from the pause to the answer, no spinner', async ({ page }) => {
    await pace(page, 'subscription');   // the default: an answer in about 3.5 s
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().mood)).toBe('idle');
    await input(page).fill(DENTAL);
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().mood), { timeout: 3000 }).toBe('listening');
    await page.waitForTimeout(2200);   // the pause is over and the call is out
    await expect(page.locator('.s-fr-sheet')).toHaveAttribute('data-reading', '');
    expect(await page.evaluate(() => window.Kiln.cinder.live().state().mood)).toBe('listening');
    await expect(page.locator('[role="progressbar"], .k-spinner')).toHaveCount(0);
    await arrived(page, 8);
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().mood), { timeout: 5000 }).toBe('idle');   // the read is in
  });

  test('a mouse can compose with an input method: nothing is read while it is composing', async ({ page, context }) => {
    const sent = calls(page);
    await page.goto('/');
    await input(page).click();
    await page.keyboard.type('A booking tool for ', { delay: 4 });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: 'ね', selectionStart: 1, selectionEnd: 1 });
    await settled(page, 1800);
    expect(sent).toEqual([]);   // 19 characters, a pause, and still composing: no call
    await cdp.send('Input.insertText', { text: '猫のクリニック' });
    await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);
  });
});

test.describe('the small things', () => {
  const ONE = { kind: 'APP', pages: [{ name: 'Bookings', shape: 'calendar', span: [2, 9] }], people: [], records: [] };

  test('a Studio whose server has no first read (404): nothing is said, it is asked once, Start works, and an idea still forms', async ({ page }) => {
    const errors = consoleErrors(page), sent = calls(page);
    await page.route(`**${MOCK}/first-read`, (r) => r.fulfill({ status: 404, json: { message: 'Cannot POST /first-read' } }));
    await page.goto('/');
    await input(page).fill(DENTAL);
    await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);
    await settled(page, 800);
    await expect(page.locator('.s-fr-fail')).toHaveCount(0);   // not a failure to tell anyone about
    await expect(page.locator('.s-fr-piece')).toBeHidden();
    await expect(page.locator('.k-sr[role="status"]')).toHaveText('');
    await input(page).fill(`${DENTAL}, with reminders by text`);
    await settled(page, 1800);
    expect(sent.length).toBe(1);   // not asked again
    await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
    await input(page).fill('');
    await page.locator('.s-fr-idea').first().click();   // an idea's read is stored: it needs no server
    await arrived(page, 7);
    await expect(page.locator('.s-fr-piece')).toBeVisible();
    expect(apart(errors)).toEqual([]);
  });

  test('words that overlap, as a real read gives them: the marks never set a word twice, and each is under its own words', async ({ page }) => {
    const T = 'An app to track team expenses with receipts and monthly reports for managers';
    const at = (w: string): [number, number] => [T.indexOf(w), T.indexOf(w) + w.length];
    await page.route(`**${MOCK}/first-read`, (r) => r.fulfill({ json: {
      kind: 'APP',
      pages: [{ name: 'Expenses', shape: 'list', span: at('track team expenses') }, { name: 'Receipts', shape: 'list', span: at('receipts') }, { name: 'Monthly reports', shape: 'dashboard', span: at('monthly reports') }],
      people: [{ name: 'Team member', span: at('team') }, { name: 'Manager', span: at('managers') }],
      records: [{ name: 'Expense', span: at('expenses') }, { name: 'Receipt', span: at('receipts') }, { name: 'Report', span: at('reports') }],
    } }));
    await page.goto('/');
    await input(page).fill(T);
    await arrived(page, 8);   // every part is there, with or without a mark of its own
    await settled(page, 900);
    expect(await page.locator('.s-fr-marks').evaluate((e) => e.textContent)).toBe(`${T}\u200b`);   // the layer is the words, once
    await expect(marks(page)).toHaveText(['track team expenses', 'receipts', 'monthly reports', 'managers']);
    // (that the layer sets its words where the textarea does is the test of the layer above: the same words, once, is what keeps every mark under its own)
  });

  test('a composer that takes another line moves nothing above it, and does not move the piece', async ({ page }) => {
    await page.goto('/');
    const top = (sel: string) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().top));
    const ask = await top('.k-hstart__ask'), box = await top('.k-hstart .k-composer');
    await input(page).fill(DENTAL);   // two lines at this width
    await arrived(page, 8);
    await settled(page, 900);
    expect(await page.locator('.k-hstart .k-composer__input').evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThan(30);
    expect([await top('.k-hstart__ask'), await top('.k-hstart .k-composer')]).toEqual([ask, box]);
    const piece = await top('.s-fr-piece');
    await input(page).fill(`${DENTAL}. ${'It also sends reminders by text the day before. '.repeat(3)}`);   // more lines, the same parts
    await settled(page, 2500);
    expect([await top('.k-hstart__ask'), await top('.k-hstart .k-composer'), await top('.s-fr-piece')]).toEqual([ask, box, piece]);
  });

  test('the plate keeps close to what is on it: one page is a small plate, and there is one canvas under it', async ({ page }) => {
    await page.route(`**${MOCK}/first-read`, (r) => r.fulfill({ json: ONE }));
    await page.goto('/');
    await input(page).fill('A booking tool');
    await arrived(page, 1);
    await settled(page, 900);
    const at = await page.evaluate(() => { const sh = document.querySelector<HTMLElement>('.s-fr-sheet')!, c = document.querySelectorAll<HTMLCanvasElement>('.s-fr-glass > canvas'); const r = sh.getBoundingClientRect(), g = c[0].getBoundingClientRect(); return { w: sh.offsetWidth, canvases: c.length, dx: (g.left + g.right) / 2 - (r.left + r.right) / 2, dy: (g.top + g.bottom) / 2 - (r.top + r.bottom) / 2, bigger: g.width > r.width && g.height > r.height }; });
    expect(at.w).toBeLessThanOrEqual(190);   // a page and its margins, not a wide empty plate
    expect(at.canvases).toBe(1);
    expect(Math.abs(at.dx)).toBeLessThan(1.5);   // the glass is under the sheet, about its middle, with room for its shadow
    expect(Math.abs(at.dy)).toBeLessThan(1.5);
    expect(at.bigger).toBe(true);
  });

  test('a tall piece on a phone scrolls to its end and no further', async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 820 });
    await page.route(`**${MOCK}/first-read`, (r) => r.fulfill({ json: {
      kind: 'APP', pages: Array.from({ length: 11 }, (_, i) => ({ name: `Page ${String.fromCharCode(65 + i)}`, shape: 'list', span: [i * 6, i * 6 + 5] })),
      people: [{ name: 'Manager', span: [0, 5] }], records: [{ name: 'Report', span: [6, 11] }],
    } }));
    await page.goto('/');
    await input(page).fill(Array.from({ length: 11 }, (_, i) => `page${String.fromCharCode(97 + i)}`).join(' '));
    await arrived(page, 10);
    await settled(page, 900);
    const end = await page.locator('.s-fr-stage').evaluate((st) => { st.scrollTop = st.scrollHeight; const sh = st.querySelector('.s-fr-sheet')!.getBoundingClientRect(), s = st.getBoundingClientRect(); return { scroll: st.hasAttribute('data-scroll'), below: s.bottom - sh.bottom }; });
    expect(end.scroll).toBe(true);
    expect(end.below).toBeGreaterThanOrEqual(0);   // the sheet's end is in sight
    expect(end.below).toBeLessThan(70);   // with no more than the room of its shadow under it
  });
});

test.describe('the starter ideas', () => {
  test('an idea types itself in, its stored read lands as its words are written with no call, and any key takes it to the end', async ({ page }) => {
    const errors = consoleErrors(page), sent = calls(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Clinic bookings' }).click();
    await expect(input(page)).toBeFocused();
    const mid = (await input(page).inputValue()).length;
    expect(mid).toBeLessThan(135);   // writing: not all of it yet
    await expect(marks(page).first()).toBeVisible({ timeout: 5000 });   // a word is marked once it is whole
    await expect(input(page)).toHaveValue(/physiotherapy clinics: the front desk books, physios see their day, and the operations manager sees every clinic$/, { timeout: 5000 });
    await arrived(page, 7);
    expect((await names(page)).sort()).toEqual(['Bookings', 'Clinic', 'Every clinic', 'Front desk', 'My day', 'Operations manager', 'Physio'].sort());
    expect(sent).toEqual([]);   // a stored read: no call, now or after the pause
    await settled(page, 1500);
    expect(sent).toEqual([]);
    // a second idea, any key skips to its end
    await page.getByRole('button', { name: 'Bakery website' }).click();
    await page.waitForTimeout(250);
    expect((await input(page).inputValue()).length).toBeLessThan(87);
    await page.keyboard.press('x');
    await expect(input(page)).toHaveValue('A website for a neighbourhood bakery: the menu, opening hours and orders for collection');   // the key ended it, and was not typed
    await expect(kind(page, 'Website')).toHaveAttribute('aria-pressed', 'true');   // the idea's read says website
    await arrived(page, 5);
    expect(sent).toEqual([]);
    // edited by hand, it is read like any words
    await page.keyboard.type(' and a shop', { delay: 4 });
    await expect.poll(() => sent.length, { timeout: 5000 }).toBe(1);
    expect(errors).toEqual([]);
  });

  test('carried to the composer with a mouse: it follows the hand, the composer shows where it will go, it is dropped there and goes home; let go elsewhere, nothing is chosen', async ({ page }) => {
    await page.goto('/');
    await expect(input(page)).toBeVisible();
    await page.waitForTimeout(900);
    const tile = page.getByRole('button', { name: 'Site inspections' });
    const b = (await tile.boundingBox())!, c = (await page.locator('.k-hstart .k-composer').boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await page.mouse.down();
    await expect.poll(() => tile.evaluate((e) => (e as HTMLElement).style.transform)).toMatch(/scale\(0\.9/);   // pressed in on pointer-down
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 30, { steps: 3 });
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 10 });
    await expect(page.locator('.k-hstart .k-composer')).toHaveAttribute('data-drop', '');
    const now = (await tile.boundingBox())!;
    expect(Math.abs(now.x + now.width / 2 - (c.x + c.width / 2))).toBeLessThan(6);   // 1:1, keeping the grab
    await page.mouse.up();
    await expect(input(page)).toHaveValue('Site inspections from a phone, with photos, defects and sign-off by the site manager', { timeout: 5000 });
    await expect(page.locator('.k-hstart .k-composer')).not.toHaveAttribute('data-drop', '');
    await expect.poll(() => tile.evaluate((e) => (e as HTMLElement).style.transform), { timeout: 4000 }).not.toMatch(/translate3d\((?!0px, 0px)/);   // home again
    // dropped nowhere
    await input(page).fill('');
    await page.waitForTimeout(300);
    const t = (await tile.boundingBox())!;
    await page.mouse.move(t.x + 20, t.y + 20);
    await page.mouse.down();
    await page.mouse.move(t.x + 200, t.y + 160, { steps: 8 });
    await page.mouse.move(t.x + 420, t.y + 180, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
    await expect(input(page)).toHaveValue('');
  });

  test('from the keyboard: a focused idea is chosen with Enter, and nothing about it animates but its words', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Bakery website' }).focus();
    await page.keyboard.press('Enter');
    await expect(input(page)).toHaveValue(/collection$/, { timeout: 5000 });
    await expect(kind(page, 'Website')).toHaveAttribute('aria-pressed', 'true');
  });

  test('reduced motion: an idea is there at once and its parts come where they belong', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByRole('button', { name: 'Site inspections' }).click();
    await expect(input(page)).toHaveValue('Site inspections from a phone, with photos, defects and sign-off by the site manager');
    await arrived(page, 7);
  });
});

test.describe('the demo page', () => {
  test('/dev/first-read: the switch sets how the first read answers, and the first visit is there to feel it', async ({ page }) => {
    await page.goto('/dev/first-read');
    await expect(page.getByRole('heading', { name: 'What do you want to make?' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'How the first read answers' }).getByRole('button', { name: 'Key' })).toHaveAttribute('aria-pressed', 'true');   // what is set now (the test set it)
    await page.getByRole('group', { name: 'How the first read answers' }).getByRole('button', { name: 'Fails' }).click();
    await expect.poll(async () => (await (await page.request.get(`${MOCK}/_firstread`)).json()).pace).toBe('fail');
    await input(page).fill(DENTAL);
    await expect(page.locator('.s-fr-note')).toHaveText(FAILED, { timeout: 15_000 });
    await page.getByRole('group', { name: 'How the first read answers' }).getByRole('button', { name: 'Key' }).click();
    await input(page).press('End');
    await page.keyboard.type(' and more');
    await arrived(page, 8);
  });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('an idea is chosen with a tap; a press that is held then moved carries it to the composer, and the page does not scroll', async ({ page, context }) => {
    await page.setViewportSize({ width: 400, height: 820 });
    await page.goto('/');
    await expect(input(page)).toBeVisible();
    await page.getByRole('button', { name: 'Site inspections' }).tap();
    await expect(input(page)).toHaveValue(/site manager$/, { timeout: 5000 });
    await input(page).fill('');
    await page.waitForTimeout(300);
    const tile = page.getByRole('button', { name: 'Clinic bookings' });
    const b = (await tile.boundingBox())!, c = (await page.locator('.k-hstart .k-composer').boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await touch('touchStart', b.x + 40, b.y + 40);
    await page.waitForTimeout(500);   // held: it is lifted
    await expect(tile).toHaveAttribute('data-grab', '');
    for (let i = 1; i <= 8; i++) { await touch('touchMove', b.x + 40 + ((c.x + c.width / 2 - b.x - 40) * i) / 8, b.y + 40 + ((c.y + c.height / 2 - b.y - 40) * i) / 8); await page.waitForTimeout(16); }
    await expect(page.locator('.k-hstart .k-composer')).toHaveAttribute('data-drop', '');
    await touch('touchEnd', 0, 0);
    await expect(input(page)).toHaveValue(/sees every clinic$/, { timeout: 5000 });
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
});
