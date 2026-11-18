import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, consoleErrors } from '../fixtures';

/**
 * Home, returning (docs/superpowers/specs/2026-11-17-studio-home-alive-design.md §1, §6, §7 and the matching rows of §8): "Since you were here" beside the composer, the piece that
 * takes its column over once the first read has understood something, the composer addressed to a project (no first read then), and the fixes that joined the lanes
 * (a carried tile is one card and shrinks, a full piece at 400px, "+N more" in the page grid). The list is the mock's own, each project put in the status a test asks for by
 * answering `GET /projects` (a page route), so that no test changes the mock's store; what is kept in the browser is set from the page, as the workspace writes it.
 */
const MOCK = '/api/mock/studio';
const KEPT = 'studio-home-seen';
/** The seed's projects as each stands in the seed: a stopped build, a plan to read, two builds under way (one a website), a brief approved, two live, two drafts, one archived. */
const SEED: Record<string, string> = {
  harbour: 'BUILDING', lumenweddings: 'BUILDING', 'copperleaf-lettings': 'READY', marrowgrain: 'SPEC_READY', 'northwind-kitchen': 'FAILED', ateliertejo: 'LIVE', tidemark: 'LIVE',
  fieldnote: 'DRAFTING', northfieldarchitecture: 'DRAFTING', 'brightside-tutors': 'ARCHIVED',
};
type Listed = { slug: string; name: string; status: string; updatedAt: string; lastBuild: { id: string; number: number; status: string } | null; spec: { number: number; status: string } | null };

const input = (page: Page) => page.getByRole('textbox', { name: 'Describe what to build' });
const aside = (page: Page) => page.locator('.s-home-aside');
const rows = (page: Page) => page.locator('.s-since__row');
const calls = (page: Page) => {
  const sent: { line: string }[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith(`${MOCK}/first-read`)) sent.push(r.postDataJSON()); });
  return sent;
};
/** What the console says apart from the browser's own line about a call that was answered with a failure. */
const apart = (errors: string[]) => errors.filter((e) => !/Failed to load resource/.test(e));

/** Home's list as the test says it is: the seed's projects, each in `status` (default: as the seed has it), with `more` changed on top; nothing else the mock holds. */
async function list(page: Page, request: APIRequestContext, status: Record<string, string> = {}, more: Record<string, Partial<Listed>> = {}) {
  const real = (await (await request.get(`${MOCK}/projects`)).json()) as Listed[];
  // (each changed 1 h before the one above it in SEED: what the lines are ordered by within a kind does not depend on what other specs have touched)
  const out = real.filter((p) => p.slug in SEED).map((p) => ({ ...p, status: status[p.slug] ?? SEED[p.slug], updatedAt: new Date(Date.UTC(2026, 10, 16, 12 - Object.keys(SEED).indexOf(p.slug))).toISOString(), ...more[p.slug] }));
  await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: out }) : r.fallback()));
  return out;
}
/** What the browser has kept, as snapshots (home/since.ts): every project as it is in `out`, with `over` changed. */
const kept = (out: Listed[], over: Record<string, object> = {}) => Object.fromEntries(out.map((p) => [p.slug, {
  status: p.status, build: p.lastBuild ? { id: p.lastBuild.id, status: p.lastBuild.status } : null, plan: p.spec ? { number: p.spec.number, status: p.spec.status } : null, ...over[p.slug],
}]));
const keep = (page: Page, map: unknown) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEPT, map] as const);
const keptNow = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as Record<string, { status: string; build: { id: string } | null }> | null, KEPT);

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator('.k-plist')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
/** Nothing on the page is still moving (a fade, a tile's arrival, the character). */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}
const tile = (page: Page, slug: string) => page.locator(`li.s-tile[data-slug="${slug}"]`);

test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/_firstread`, { data: { pace: 'key' } }); });
test.afterAll(async ({ request }) => { await request.post(`${MOCK}/_firstread`, { data: { pace: 'subscription' } }); });
test.afterEach(async ({ page, request }) => {
  await page.goto('about:blank');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await request.post(`${MOCK}/_scenario`, { data: { empty: false, crowd: 0, archiveFails: false } });
});

test.describe('"Since you were here"', () => {
  test('nothing kept yet: "Waiting for you", what needs the person and what is ready for them, one action each to the right view; a snapshot is taken of everything', async ({ page, request }) => {
    const errors = consoleErrors(page);
    const out = await list(page, request);
    await open(page);
    await expect(page.getByRole('heading', { name: 'Waiting for you' })).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(0)).toHaveAttribute('aria-label', 'Northwind Kitchen: Build 6 failed at Route. 2 of 5 pages made. Open the build');
    await expect(rows(page).nth(0)).toHaveAttribute('href', '/p/northwind-kitchen?view=build');
    await expect(rows(page).nth(1)).toHaveAttribute('aria-label', 'Marrow & Grain: The plan is ready to read. Read the plan');
    await expect(rows(page).nth(1)).toHaveAttribute('href', '/p/marrowgrain?view=plan');
    // not what is under way, and not what finished: only the first two kinds
    await expect(page.locator('.s-since__row[data-kind="busy"], .s-since__row[data-kind="done"]')).toHaveCount(0);
    const map = await keptNow(page);
    expect(Object.keys(map ?? {}).sort()).toEqual(out.map((p) => p.slug).sort());
    expect(map!['tidemark'].status).toBe('LIVE');
    expect(apart(errors)).toEqual([]);
  });

  test('with a snapshot: what went live and what is under way come after, four lines at most; a line stays through a refresh until its project is opened', async ({ page, request }) => {
    const out = await list(page, request);
    await open(page);   // takes the snapshot
    // Tidemark was building when the person last looked; Atelier Tejo too
    await keep(page, kept(out, { tidemark: { status: 'BUILDING', build: { id: 'job_tidemark_2', status: 'RUNNING' } }, ateliertejo: { status: 'BUILDING', build: { id: 'job_ateliertejo_2', status: 'RUNNING' } } }));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Since you were here' })).toBeVisible();
    const kinds = () => rows(page).evaluateAll((els) => els.map((e) => `${e.getAttribute('data-kind')}:${e.getAttribute('data-slug')}`));
    // most important first; the newest change first among equals; the fifth (a build under way) is not drawn
    await expect.poll(kinds).toEqual(['needs:northwind-kitchen', 'ready:marrowgrain', 'done:ateliertejo', 'done:tidemark']);
    await expect(rows(page).nth(3)).toHaveAttribute('aria-label', 'Tidemark: It is live. Build 2 passed. Open the app');
    await expect(rows(page).nth(2)).toHaveAttribute('aria-label', 'Atelier Tejo: It is live. Build 2 passed. Open the site');
    await page.reload();
    await expect.poll(kinds).toEqual(['needs:northwind-kitchen', 'ready:marrowgrain', 'done:ateliertejo', 'done:tidemark']);   // through a refresh
    // using a line is seeing the project: it is as it is now, and its line is gone next time
    await rows(page).nth(3).click();
    await expect(page).toHaveURL('/p/tidemark?view=app');
    expect((await keptNow(page))!['tidemark']).toMatchObject({ status: 'LIVE', build: { id: 'job_tidemark_2' } });
    await page.goBack();
    await expect(rows(page).first()).toBeVisible();
    await expect.poll(kinds).toEqual(['needs:northwind-kitchen', 'ready:marrowgrain', 'done:ateliertejo', 'busy:harbour']);
  });

  test('every kind of line is built from the project’s own fields, with its action', async ({ page, request }) => {
    const out = await list(page, request, { harbour: 'SPEC_FAILED', lumenweddings: 'SPECCING', 'copperleaf-lettings': 'READY', fieldnote: 'DRAFTING', marrowgrain: 'LIVE', 'northwind-kitchen': 'LIVE' }, { fieldnote: { briefReady: true } as never });
    await open(page);
    await keep(page, kept(out));
    await page.reload();
    const label = (slug: string) => page.locator(`.s-since__row[data-slug="${slug}"]`).getAttribute('aria-label');
    // a failed plan needs the person, a brief to approve waits for them; a plan being written and a brief that is approved are under way
    await expect(rows(page)).toHaveCount(4);
    expect(await label('harbour')).toBe('Harbour Clinics: The plan didn’t finish. Open the plan');
    expect(await label('fieldnote')).toBe('Fieldnote: The brief is ready to approve. Read the brief');
    expect(await label('lumenweddings')).toBe('Lumen Weddings: The plan is being written. Watch the plan');
    expect(await label('copperleaf-lettings')).toBe('Copperleaf Lettings: The brief is approved. The plan is next. Open the plan');
    await expect(page.locator('.s-since__row[data-slug="harbour"]')).toHaveAttribute('href', '/p/harbour?view=plan');
    await expect(page.locator('.s-since__row[data-slug="fieldnote"]')).toHaveAttribute('href', '/p/fieldnote?view=brief');
  });

  test('nothing to say: no lines are drawn and no piece; the composer has the width it has always had, in the middle of the band', async ({ page, request }) => {
    const out = await list(page, request, Object.fromEntries(Object.keys(SEED).filter((s) => SEED[s] !== 'ARCHIVED' && SEED[s] !== 'DRAFTING').map((s) => [s, 'LIVE'])));
    await open(page);
    await keep(page, kept(out));
    await page.reload();
    await expect(page.locator('.k-plist')).toBeVisible();
    await expect(page.locator('.s-since')).toHaveCount(0);
    await expect(aside(page).locator('.s-fr-piece')).toBeHidden();   // nothing is drawn where a piece would be
    await expect(aside(page)).not.toHaveAttribute('data-piece', '');
    const w = await page.evaluate(() => { const a = document.querySelector('.k-hstart')!.getBoundingClientRect(), b = document.querySelector('.s-home-new')!.getBoundingClientRect(); return [a.width, b.width, a.left + a.width / 2, b.left + b.width / 2]; });
    expect(w[0] / w[1]).toBeCloseTo(0.6, 1);   // three of the five columns, as ever
    expect(Math.abs(w[2] - w[3])).toBeLessThan(2);   // in the middle, while the column has nothing
  });

  test('a snapshot that is not one, and storage that throws: Home is right without them', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await list(page, request);
    await page.addInitScript(() => {
      const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
      Storage.prototype.getItem = function (k: string) { if (k === 'studio-home-seen') throw new Error('storage is blocked'); return get.call(this, k); };
      Storage.prototype.setItem = function (k: string, v: string) { if (k === 'studio-home-seen') throw new Error('storage is full'); return set.call(this, k, v); };
    });
    await open(page);
    await expect(page.getByRole('heading', { name: 'Waiting for you' })).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
    expect(apart(errors)).toEqual([]);
  });

  test('something else kept under the key is not trusted: an entry that is no snapshot is dropped', async ({ page, request }) => {
    const out = await list(page, request);
    await open(page);
    await keep(page, { ...kept(out, { tidemark: { status: 'BUILDING', build: { id: 'job_tidemark_2', status: 'RUNNING' } } }), ateliertejo: 'live', harbour: { status: 'NOT_A_STATUS' } });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Since you were here' })).toBeVisible();
    await expect(page.locator('.s-since__row[data-kind="done"]')).toHaveCount(1);   // Tidemark, from the entry that is one
    await keep(page, 'a string');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Waiting for you' })).toBeVisible();
  });

  test('the workspace writes the snapshot when a project is opened, and again as it changes while it is open', async ({ page, request }) => {
    await list(page, request);
    await page.goto('/p/tidemark?view=app');
    await expect(page.locator('.s-body')).toBeVisible();
    await expect.poll(async () => (await keptNow(page))?.['tidemark']).toMatchObject({ status: 'LIVE', build: { id: 'job_tidemark_2' } });
  });

  test('a line lifts its tile and Gather looks at it; from the keyboard the lift is not animated', async ({ page, request }) => {
    await list(page, request);
    await open(page);
    await settled(page);
    await page.evaluate(() => {
      const c = window.Kiln.cinder.live(), attend = c.attend.bind(c);
      (window as unknown as { __looked: string[] }).__looked = [];
      c.attend = (el: Element, ms?: number) => { (window as unknown as { __looked: string[] }).__looked.push((el.closest('[data-slug]') as HTMLElement | null)?.dataset.slug ?? el.className); attend(el, ms); };
    });
    const looked = () => page.evaluate(() => (window as unknown as { __looked: string[] }).__looked);
    const lifted = (slug: string) => tile(page, slug).evaluate((el) => ({ on: el.hasAttribute('data-since'), key: el.getAttribute('data-since') === 'key', translate: getComputedStyle(el).translate, transition: getComputedStyle(el).transitionDuration }));
    const row = page.locator('.s-since__row[data-slug="marrowgrain"]');
    await row.hover();
    await expect(tile(page, 'marrowgrain')).toHaveAttribute('data-since', '');
    expect(await looked()).toContain('marrowgrain');
    await expect.poll(async () => (await lifted('marrowgrain')).translate).toBe('0px -4px');
    expect((await lifted('marrowgrain')).transition).not.toBe('0s');   // a pointer: it eases
    await page.mouse.move(700, 500);
    await expect(tile(page, 'marrowgrain')).not.toHaveAttribute('data-since');
    // a key: lifted, at once, and not on a transition
    await page.keyboard.press('Shift');
    await page.locator('.s-since__row[data-slug="northwind-kitchen"]').focus();
    await expect(tile(page, 'northwind-kitchen')).toHaveAttribute('data-since', 'key');
    expect((await lifted('northwind-kitchen')).transition).toBe('0s');
    expect(await looked()).toContain('northwind-kitchen');
    await page.locator('.s-since__row[data-slug="marrowgrain"]').focus();
    await expect(tile(page, 'northwind-kitchen')).not.toHaveAttribute('data-since');
  });

  test('reduced motion: the tile is not lifted (a fade, no travel)', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await list(page, request);
    await open(page);
    await page.locator('.s-since__row[data-slug="marrowgrain"]').hover();
    await expect(tile(page, 'marrowgrain')).toHaveAttribute('data-since', '');
    expect(await tile(page, 'marrowgrain').evaluate((el) => getComputedStyle(el).translate)).toBe('none');
  });

  test('Home opens with news: Gather says the first line, once, and looks at that tile; not again on the next visit', async ({ page, request }) => {
    await list(page, request);
    await open(page);
    await expect(page.locator('.k-cinder-says')).toHaveText('Northwind Kitchen: build 6 failed at Route.', { timeout: 15_000 });
    await expect(page.locator('.k-cinder-says')).toHaveCount(1);   // it does not go on to the next line
    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    await page.waitForTimeout(3000);
    await expect(page.locator('.k-cinder-says')).toHaveCount(0);   // said: it is not said again
  });
});

test.describe('the column beside the composer', () => {
  test('the piece takes it over from the news once the first read has understood something, and gives it back when the composer is emptied', async ({ page, request }) => {
    const errors = consoleErrors(page);
    const out = await list(page, request);
    await open(page);
    await keep(page, kept(out));
    await page.reload();
    await expect(rows(page).first()).toBeVisible();
    await expect(aside(page)).not.toHaveAttribute('data-piece');
    const box = () => page.locator('.k-hstart .k-composer').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
    const rest = await box();
    await input(page).fill('A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day');
    await expect(aside(page)).toHaveAttribute('data-piece', '', { timeout: 15_000 });
    await expect(page.locator('.s-home-aside .s-fr-part[data-state="in"]')).toHaveCount(8, { timeout: 15_000 });
    await settled(page);
    expect(await box()).toEqual(rest);   // the composer is where it was and as tall as it was: a piece taller than the lines hangs lower, it does not stretch what is beside it
    // the lines are out of reach while the piece is there
    await expect(page.locator('.s-home-aside__since')).toHaveCSS('visibility', 'hidden');
    expect(await page.locator('.s-home-aside__piece').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await input(page).fill('');
    await expect(aside(page)).not.toHaveAttribute('data-piece');
    await expect(page.locator('.s-home-aside__since')).toHaveCSS('visibility', 'visible');
    await expect(rows(page).first()).toBeVisible();
    expect(apart(errors)).toEqual([]);
  });

  test('with no news: the composer stands in the middle and moves aside as the piece forms beside it, not laid out again; under a narrow composer the column takes no room until there is a piece', async ({ page, request }) => {
    const out = await list(page, request, Object.fromEntries(Object.keys(SEED).filter((s) => SEED[s] === 'BUILDING' || SEED[s] === 'READY' || SEED[s] === 'FAILED' || SEED[s] === 'SPEC_READY').map((s) => [s, 'LIVE'])));
    await open(page);
    await keep(page, kept(out));
    await page.reload();
    await expect(page.locator('.k-plist')).toBeVisible();
    await settled(page);
    const box = () => page.evaluate(() => { const r = document.querySelector('.k-hstart .k-composer__input')!.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; });
    const rest = await box();
    await expect(aside(page).locator('.s-fr-piece')).toBeHidden();
    await input(page).fill('A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day');
    await expect(aside(page)).toHaveAttribute('data-piece', '', { timeout: 15_000 });
    await expect(page.locator('.s-home-aside .s-fr-part[data-state="in"]')).toHaveCount(8, { timeout: 15_000 });
    await settled(page);
    const formed = await box(), piece = (await aside(page).locator('.s-fr-sheet').boundingBox())!;
    expect(formed[0]).toBeLessThan(rest[0] - 100);   // it moved aside
    expect([formed[1], formed[2]]).toEqual([rest[1], rest[2]]);   // and only aside: the same line, the same width (its words keep their lines)
    expect(piece.x).toBeGreaterThan(formed[0] + formed[2]);   // the piece is beside it
    await expect(aside(page).locator('.s-fr-sheet')).not.toHaveAttribute('data-flat', '');   // on glass
    await expect(page.locator('.s-home-aside__since')).toHaveCount(0);   // no news: no lines in it
    await input(page).fill('');
    await expect(aside(page).locator('.s-fr-piece')).toBeHidden({ timeout: 5000 });
    await expect.poll(box, { timeout: 5000 }).toEqual(rest);   // and back to the middle
    // narrow: under the composer, no room until there is a piece, and none again when it has gone
    await page.setViewportSize({ width: 400, height: 820 });
    await expect.poll(() => aside(page).evaluate((el) => el.getBoundingClientRect().height)).toBe(0);
    await input(page).fill('A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day');
    await expect.poll(() => aside(page).evaluate((el) => el.getBoundingClientRect().height), { timeout: 15_000 }).toBeGreaterThan(150);
    await input(page).fill('');
    await expect.poll(() => aside(page).evaluate((el) => el.getBoundingClientRect().height), { timeout: 5000 }).toBe(0);
  });

  test('addressed to a project the words are not read and no piece forms; taking the chip away reads them', async ({ page, request }) => {
    const sent = calls(page);
    await list(page, request);
    await open(page);
    const t = tile(page, 'copperleaf-lettings');
    await t.getByRole('button', { name: 'Actions for Copperleaf Lettings' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Ask about it' }).click();
    const chip = page.locator('.k-composer .k-chip');
    await expect(chip).toHaveText('Copperleaf Lettings');
    await expect(input(page)).toHaveAttribute('placeholder', 'Ask about Copperleaf Lettings…');
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
    await input(page).fill('Which pages are left to plan, and who will approve them?');
    await page.waitForTimeout(2500);   // longer than the pause, and the answer
    expect(sent).toEqual([]);
    await expect(aside(page)).not.toHaveAttribute('data-piece');
    await expect(page.locator('.s-fr-marks mark')).toHaveCount(0);
    // not an idea: the chip goes, the same words are read
    await chip.getByRole('button', { name: 'Stop asking about Copperleaf Lettings' }).click();
    await expect(chip).toHaveCount(0);
    await expect.poll(() => sent.length, { timeout: 8000 }).toBe(1);
    expect(sent[0].line).toBe('Which pages are left to plan, and who will approve them?');
    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
    // addressed again while a read is out: the read is emptied, and the piece with it
    await expect(aside(page)).toHaveAttribute('data-piece', '', { timeout: 15_000 });
    await t.getByRole('button', { name: 'Actions for Copperleaf Lettings' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Ask about it' }).click();
    await expect(aside(page)).not.toHaveAttribute('data-piece');
    await expect(page.locator('.s-fr-marks mark')).toHaveCount(0);
    // sending is a question about the project: it opens with the words waiting
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/p\/copperleaf-lettings\?view=plan/, { timeout: 30_000 });
    expect(sent.length).toBe(1);
  });
});

test.describe('the layout', () => {
  /** Where the character is drawn (its hit box), against what it must not cover. */
  const covered = (page: Page) => page.evaluate(() => {
    const hit = document.querySelector('.k-cinder-live__hit, .k-creature__hit')!.getBoundingClientRect();
    const over = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && hit.left < r.right && hit.right > r.left && hit.top < r.bottom && hit.bottom > r.top; };
    const targets = [...document.querySelectorAll('.s-since__row, .s-since__text, .k-plist__title, .k-composer__bar *, .k-composer__input, .k-composer .k-chip, .s-fr-sheet .s-fr-part')];
    return targets.filter(over).map((e) => e.className || e.tagName);
  });

  for (const [w, h] of [[1440, 900], [1024, 720], [400, 820]] as const) {
    test(`${w}px: the news ${w >= 1024 ? 'beside the composer' : 'under it'}; the character stands on the composer and covers nothing; nothing is clipped`, async ({ page, request }) => {
      await page.setViewportSize({ width: w, height: h });
      const out = await list(page, request);
      await open(page);
      await keep(page, kept(out));
      await page.reload();
      await expect(rows(page).first()).toBeVisible();
      await settled(page);
      const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
      const at = { aside: await box('.s-home-aside'), card: await box('.s-since'), composer: await box('.k-hstart .k-composer'), list: await box('.k-plist') };
      // beside the composer the card is level with it at both ends: nothing is left empty under either
      if (w >= 1024) { expect(at.aside.x).toBeGreaterThan(at.composer.x + at.composer.width); expect(Math.abs(at.card.y - at.composer.y)).toBeLessThan(2); expect(Math.abs(at.card.y + at.card.height - at.composer.y - at.composer.height)).toBeLessThan(2); }
      else { expect(at.aside.y).toBeGreaterThan(at.composer.y + at.composer.height); expect(at.aside.width).toBeGreaterThan(w - 64); }
      expect(at.list.y).toBeGreaterThan(at.aside.y + at.aside.height);   // the tiles come after
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
      // every line is whole: not cut at its row, and its words not cut at their box
      expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-since__text, .s-since__act, .s-since__name')].filter((e) => e.scrollWidth > e.clientWidth + 1 && !e.hasAttribute('data-trunc')).length)).toBe(0);
      expect(await page.evaluate(() => window.Kiln.cinder.live().state().perch?.matches('.k-composer') ?? false)).toBe(true);   // it stands on the composer
      expect(await covered(page)).toEqual([]);
      // the same with the piece in the column
      await input(page).fill('A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day');
      await expect(page.locator('.s-home-aside .s-fr-part[data-state="in"]')).toHaveCount(8, { timeout: 15_000 });
      await settled(page);
      expect(await covered(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
      await page.screenshot({ path: `${import.meta.dirname}/../out/home-since-${w}.png` });
    });
  }
});

test.describe('the fixes that joined the lanes', () => {
  const MANY = Array.from({ length: 11 }, (_, i) => `page${String.fromCharCode(97 + i)}`).join(' ');
  /** A read of `MANY`: eleven pages (the piece draws eight and says "+3 more"), one person and one record. */
  const readMany = (page: Page) => page.route(`**${MOCK}/first-read`, (r) => r.fulfill({ json: {
    kind: 'APP',
    pages: Array.from({ length: 11 }, (_, i) => ({ name: `Page ${String.fromCharCode(65 + i)}`, shape: 'list', span: [i * 6, i * 6 + 5] })),
    people: [{ name: 'Manager', span: [0, 5] }], records: [{ name: 'Report', span: [6, 11] }],
  } }));

  test('"+N more" for pages is a cell of the page grid, not a row of its own', async ({ page }) => {
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
    await readMany(page);
    await page.goto('/');
    await input(page).fill(MANY);
    await expect(page.locator('.s-fr-pages > .s-fr-pagemore .s-fr-more')).toHaveText('+3 more', { timeout: 15_000 });
    expect(await page.locator('.s-fr-pages > .s-fr-part[data-fr-key]').count()).toBe(8);
    await expect(page.locator('.s-fr-row .s-fr-more')).toHaveCount(0);   // (the one person and the one record have no "more" of their own)
    // it is in the grid: as wide as a page, and in a column of the pages' (measured once the plate has stopped rocking from the landings: a leaning sheet is drawn a little narrower)
    await expect.poll(() => page.locator('.s-fr-lean').evaluate((e) => (e as HTMLElement).style.transform), { timeout: 5000 }).toBe('');
    const cell = (await page.locator('.s-fr-pagemore').boundingBox())!, firsts = await page.locator('.s-fr-pages > .s-fr-part[data-fr-key]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
    expect(cell.width).toBeCloseTo(112 * (await page.locator('.s-fr-sheet').evaluate((el) => el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth)), 0);
    expect(firsts.some((x) => Math.abs(x - cell.x) < 1)).toBe(true);
  });

  test('a full piece at 400px: the stage grows under the composer (which does not move) to a share of the screen, then scrolls with a fade at the cut, never a hard clip', async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 820 });
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
    await readMany(page);
    await page.goto('/');
    const stage = page.locator('.s-fr-stage');
    const composer = (await page.locator('.k-hstart .k-composer').boundingBox())!.y;
    expect(await stage.evaluate((el) => el.getBoundingClientRect().height)).toBe(0);   // no piece yet: no room taken
    await input(page).fill('A short one: report for the manager');
    await input(page).fill(MANY);
    await expect(page.locator('.s-fr-sheet .s-fr-part[data-state="in"]')).toHaveCount(11, { timeout: 15_000 });   // eight pages and "+3 more", a person and a record
    await settled(page);
    const state = await stage.evaluate((el) => ({ h: el.getBoundingClientRect().height, scroll: el.hasAttribute('data-scroll'), over: el.scrollHeight - el.clientHeight, top: el.style.getPropertyValue('--fade-t'), bottom: el.style.getPropertyValue('--fade-b'), mask: getComputedStyle(el).maskImage }));
    expect(state.h).toBeGreaterThan(150);
    expect(state.h).toBeLessThanOrEqual(820 * 0.44 + 1);   // (piece.tsx GROW_SHARE)
    expect(Math.abs((await page.locator('.k-hstart .k-composer').boundingBox())!.y - composer)).toBeLessThan(1);   // the composer is where it was
    expect(state.scroll).toBe(true);
    expect(state.over).toBeGreaterThan(8);
    expect(state.top).toBe('0px');   // at the top: nothing is cut there
    expect(parseFloat(state.bottom)).toBeGreaterThan(8);   // where it is cut, it fades
    expect(state.mask).toContain('linear-gradient');
    await stage.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => stage.evaluate((el) => [el.style.getPropertyValue('--fade-t'), el.style.getPropertyValue('--fade-b')])).toEqual([expect.stringMatching(/^[1-9]/), '0px']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });

  test('a carried tile is one card, shrinks toward the point it was taken by (320px at most, less on a phone) and grows back as it goes home', async ({ page, request }) => {
    for (const [w, h, most] of [[1440, 900, 330], [400, 820, 0.62 * 400 + 12]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await list(page, request);
      await open(page);
      const li = page.locator('li.k-plist__lead');
      await li.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const b = (await li.boundingBox())!;
      const from = { x: b.x + b.width * 0.5, y: b.y + b.height * 0.2 };
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 12, from.y + 8, { steps: 3 });
      await expect(li).toHaveAttribute('data-carry', '');
      await page.mouse.move(from.x + 40, from.y + 60, { steps: 6 });
      await page.waitForTimeout(900);
      const held = await li.evaluate((el) => {
        const r = el.getBoundingClientRect(), card = getComputedStyle(el, '::before');
        return { w: r.width, card: card.content !== 'none' && card.backgroundColor !== 'rgba(0, 0, 0, 0)', z: card.zIndex, transform: (el as HTMLElement).style.transform, origin: (el as HTMLElement).style.transformOrigin };
      });
      expect(held.w, `${w}px`).toBeLessThanOrEqual(most);
      expect(held.w).toBeGreaterThan(100);
      expect(held.card).toBe(true);   // a solid surface behind the whole tile
      expect(held.z).toBe('-1');
      expect(held.transform).toMatch(/scale\(0\.\d+\)/);
      expect(held.origin).not.toBe('');
      // the point it was taken by stays under the pointer
      const r = (await li.boundingBox())!;
      expect(r.x).toBeLessThan(from.x + 40);
      expect(r.x + r.width).toBeGreaterThan(from.x + 40);
      expect(r.y).toBeLessThan(from.y + 60);
      expect(r.y + r.height).toBeGreaterThan(from.y + 60);
      // it does not hide the tray, nor the character
      const tray = (await page.locator('.s-tray').boundingBox())!;
      expect(r.y + r.height).toBeLessThan(tray.y + 8);
      await page.mouse.up();
      await expect.poll(() => li.evaluate((el) => (el as HTMLElement).style.transform), { timeout: 8000 }).toBe('');   // home, and full size
      expect((await li.boundingBox())!.width).toBeCloseTo(b.width, 0);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });
});

test.describe('the demo launcher', () => {
  test('public/home-demo.html signs in, sets the mock and opens Home: a new person, then a returning one', async ({ page, request }) => {
    await page.goto('/home-demo.html');
    await expect(page.getByRole('heading', { name: 'Home demo' })).toBeVisible();
    await page.getByRole('button', { name: /A new person/ }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'What do you want to make?' })).toBeVisible({ timeout: 15_000 });
    await page.goto('/home-demo.html');
    await page.getByRole('button', { name: /Returning person/ }).click();
    await expect(page.getByRole('heading', { name: 'Waiting for you' })).toBeVisible({ timeout: 30_000 });
    await page.goto('/home-demo.html');
    await page.getByRole('button', { name: /With a key/ }).click();
    await expect(page).toHaveURL('/');
    expect(((await (await request.get(`${MOCK}/_firstread`)).json()) as { pace: string }).pace).toBe('key');
  });
});
