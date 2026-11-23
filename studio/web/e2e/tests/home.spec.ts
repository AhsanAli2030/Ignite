import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * Home (src/app/(studio)/page.tsx, components/studio/home/*) as home.html and home-first.html draw it: the composer above
 * the In progress bench, the Live shelf and Archived; with no projects, the first visit. Each test puts Harbour in a status
 * with `_scenario` first, which makes it the newest change: BUILDING holds at 40% (Patients being checked); `at` holds the
 * build that many seconds in (Today, the landing page, is written part by part from 2 s to 11 s). The other projects are the mock's.
 */
const MOCK = '/api/mock/studio';
type P = { slug: string; name: string; status: string; kind: 'APP' | 'SITE' };
const scenario = async (request: APIRequestContext, status: string, o: { slug?: string; at?: number } = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: o.slug ?? 'harbour', status, at: o.at, finished: true, onePlan: true } })).ok()).toBe(true);
/** Harbour's build held 6.5 s in: Today has its top and first section made, its second in the kiln, its third still raw. */
const midBuild = (request: APIRequestContext) => scenario(request, 'BUILDING', { at: 6.5 });
const projects = async (request: APIRequestContext): Promise<P[]> => (await request.get(`${MOCK}/projects`)).json();

/** views.ts `defaultView` for a status (an archived project opens on the furthest view it reached). */
const VIEW: Record<string, string> = { DRAFTING: 'brief', READY: 'build', SPECCING: 'build', SPEC_READY: 'build', SPEC_FAILED: 'build', BUILDING: 'build', FAILED: 'build', LIVE: 'app', STOPPED: 'app' };   // the plan is made in the build
const SHELF = ['LIVE', 'STOPPED'];

const input = (page: Page) => page.getByRole('textbox', { name: 'Describe what to build' });
const tile = (page: Page, name: string) => page.locator('a.k-ptile').filter({ has: page.locator('.k-ptile__name').getByText(name, { exact: true }) });
const lead = (page: Page) => page.locator('.k-plist__lead > .k-ptile');
/** A tile's name in a group (the miniature draws the app's own name too, hidden from the reader). */
const named = (page: Page, group: string, name: string) => page.locator(`${group} .k-ptile__name`).getByText(name, { exact: true });
const names = (page: Page) => page.evaluate(() => {
  const of = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent ?? '').sort();
  return { bench: of('.k-plist__bench .k-ptile__name'), shelf: of('.k-plist__shelf .k-ptile__name'), archived: of('.k-plist__archived .k-prow__name') };
});
const groupsOf = (ps: P[]) => ({
  bench: ps.filter((p) => !SHELF.includes(p.status) && p.status !== 'ARCHIVED').map((p) => p.name).sort(),
  shelf: ps.filter((p) => SHELF.includes(p.status)).map((p) => p.name).sort(),
  archived: ps.filter((p) => p.status === 'ARCHIVED').map((p) => p.name).sort(),
});
const posts = (page: Page) => {
  const seen: { url: string; body: unknown }[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes(MOCK)) seen.push({ url: r.url().replace(/^.*\/api\/mock\/studio/, ''), body: r.postDataJSON() }); });
  return seen;
};
/** Every GET the page makes to the mock API, as paths (`/projects/tidemark/brief`, `/jobs/…/events`). */
const gets = (page: Page) => {
  const seen: string[] = [];
  page.on('request', (r) => { if (r.method() === 'GET' && r.url().includes(MOCK)) seen.push(r.url().replace(/^.*\/api\/mock\/studio/, '').replace(/\?.*$/, '')); });
  return seen;
};
/** The states of a tile's page parts, top first ('in', 'hot', 'raw', 'failed'), read at one moment. */
const parts = (t: ReturnType<Page['locator']>) => t.evaluate((el) => [...el.querySelectorAll('.s-build-part')].map((p) => p.getAttribute('data-b')).join(' '));
/** Made parts, the one in the kiln, and raw ones still to write: the whole story of a page being made. */
const MID = /^(in )+hot( raw)+$/;

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator('.k-plist')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Nothing on the page is still moving (the tiles' arrival, a part landing, Cinder; the building glow breathes for ever). */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}
/** The lead mid-build: made parts, a part in the kiln and raw parts, all at once. */
const inKiln = (page: Page) => expect.poll(() => parts(lead(page)), { timeout: 15_000 }).toMatch(MID);

test.beforeEach(async ({ request }) => { await scenario(request, 'BUILDING'); });
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // the lead's build stream goes now, not into the next test
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('Home', () => {
  test('every project appears once, in its group; Archived opens plain rows', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await open(page);
    // the page polls: it agrees with the API once its list is as new
    await expect.poll(async () => JSON.stringify(await names(page)) === JSON.stringify(groupsOf(await projects(request))), { timeout: 15_000 }).toBe(true);
    const all = Object.values(await names(page)).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBe((await projects(request)).length);
    await expect(page.getByRole('heading', { name: /^In progress/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Live/ })).toBeVisible();
    // Archived: hidden behind its button, which names its count and says whether it is open
    const more = page.getByRole('button', { name: /^Archived/ });
    const rows = page.locator('#s-home-archived');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(rows).toBeHidden();
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(rows.locator('.k-prow--archived').first()).toBeVisible();
    await expect(rows.locator('.k-status[data-status="ARCHIVED"]').first()).toHaveText('Archived');
    await more.click();
    await expect(rows).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('a tile opens the project where homeHref says, and offers one next step', async ({ page, request }) => {
    await open(page);
    for (const p of (await projects(request)).filter((x) => x.status !== 'ARCHIVED')) {
      await expect(tile(page, p.name)).toHaveAttribute('href', `/p/${p.slug}?view=${VIEW[p.status]}`);
    }
    await expect(tile(page, 'Fieldnote').locator('.k-ptile__next')).toHaveText('Continue');
    await expect(tile(page, 'Fieldnote').locator('.k-status')).toHaveText(/^Drafting · \d+%$/);
    await expect(tile(page, 'Northwind Kitchen').locator('.k-ptile__next')).toHaveText('Fix it');
    await tile(page, 'Fieldnote').click();
    await expect(page).toHaveURL('/p/fieldnote?view=brief');
  });

  test('the building lead: two columns, the only heat, its clock and pages; Cinder waits on the composer', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await midBuild(request);
    await open(page);
    await expect(lead(page).locator('.k-ptile__name')).toHaveText('Harbour Clinics');   // the newest building project
    await expect(lead(page)).toHaveAttribute('data-state', 'building');
    await expect(lead(page).locator('.k-ptile__glow')).toHaveCount(1);
    // the heat is only on what is being built
    const building = (await projects(request)).filter((p) => p.status === 'BUILDING' || p.status === 'SPECCING').map((p) => p.name).sort();
    expect((await page.locator('.k-ptile[data-state="building"] .k-ptile__name').allTextContents()).sort()).toEqual(building);
    expect(await page.locator('.k-ptile__glow').count()).toBe(building.length);
    // two of the bench's five columns
    const w = (await lead(page).boundingBox())!.width, one = (await page.locator('.k-plist__bench > li:not(.k-plist__lead) > .k-ptile').first().boundingBox())!.width;
    expect(Math.abs(w - (2 * one + 16))).toBeLessThan(2);
    // building has no step for the person: it says how far it is, and its clock ticks
    await expect(lead(page).locator('.k-ptile__aside')).toHaveText(/^\d+ of 8 pages$/);
    await expect(lead(page).locator('.k-ptile__next')).toHaveCount(0);
    const clock = lead(page).locator('.k-status');
    await expect(clock).toHaveText(/^Building · \d+[smh]$/);
    const first = await clock.textContent();
    await expect(clock).not.toHaveText(first!, { timeout: 3000 });
    // one live Cinder, waiting on the composer: the tile's heat tells the work
    await expect(page.locator('.k-cinder-layer')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => (window.Kiln.cinder.live().state().perch as Element | null)?.matches('.k-hstart .k-composer') ?? false)).toBe(true);
    expect(await page.evaluate(() => window.Kiln.cinder.live().state().work)).toBe(null);
    expect(errors).toEqual([]);
  });

  test('each picture tells its state: the page in the kiln, the made page, the sketch with its words', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await midBuild(request);
    await open(page);
    // building: Harbour's landing page on the kiln's stage, written part by part: made, one hot, the rest raw
    await inKiln(page);
    await expect(lead(page).locator('.s-home-pg--kiln .s-build-page')).toHaveAttribute('data-page', 'today');
    // the lead's page wears the app's type
    const head = (await (await request.get(`${MOCK}/projects/harbour/spec/model`)).json()).look.fonts.headingFamily as string;
    expect(await lead(page).locator('.s-build-title__t > b').evaluate((el) => getComputedStyle(el).fontFamily)).toContain(head);
    // failed: the last version made, every part in, the danger edge Kiln draws
    const failed = tile(page, 'Northwind Kitchen');
    await expect(failed).toHaveAttribute('data-state', 'failed');
    await expect.poll(() => parts(failed)).toMatch(/^in( in)*$/);
    // drafting: the dashed sketch, its title the project's name, its blocks the pages named so far
    const sketch = tile(page, 'Northfield School of Architecture').locator('.s-home-m--sketch');
    await expect(sketch.locator('.m-hero > span')).toHaveText('Northfield School of Architecture');
    await expect(sketch.locator('.m-row > p > span').first()).toBeAttached();
    expect((await sketch.locator('.m-row > p > span').allTextContents()).filter(Boolean).length).toBeGreaterThan(0);
    // planned: the plan's page on its sheets, crisp
    await expect(tile(page, 'Marrow & Grain').locator('.s-home-sheet')).toHaveCount(2);
    await expect(tile(page, 'Marrow & Grain').locator('.s-home-pg--sheet[data-look]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Home asks for the list and nothing per tile: no brief, plan, site or jobs, however many tiles are on screen', async ({ page, request }) => {
    const seen = gets(page);
    await page.setViewportSize({ width: 1440, height: 500 });
    await open(page);
    const all = (await projects(request)).filter((p) => p.status !== 'ARCHIVED');
    expect(all.length).toBeGreaterThanOrEqual(9);
    // a tile loads its app's typeface only once it is on screen: Tidemark's, on the shelf below the fold, is not asked for yet
    const fonts = (family: string) => page.locator(`link[href*="fonts.googleapis.com"][href*="${family}"]`);
    await expect(fonts('Fraunces')).toHaveCount(1);   // Harbour's, in view
    await page.waitForTimeout(1000);
    await expect(fonts('Geist')).toHaveCount(0);
    // every tile comes on screen, one after the other
    for (const p of all) await tile(page, p.name).scrollIntoViewIfNeeded();
    await expect(fonts('Geist')).toHaveCount(1);
    await page.waitForTimeout(1500);
    await expect(page.locator('.s-build-page')).not.toHaveCount(0);
    // the list, the lead's event stream and the screenshots: nothing else
    const asked = [...new Set(seen)].sort();
    const rest = asked.filter((u) => u !== '/projects' && !/^\/jobs\/[^/]+\/events$/.test(u) && !/^\/(app|site)-shot\//.test(u));
    expect(rest).toEqual([]);
    expect(asked.filter((u) => /\/(brief|spec|site|jobs)(\/|$)/.test(u) && !/\/events$/.test(u))).toEqual([]);
    expect(asked).toContain('/projects');
    expect(seen.filter((u) => /^\/jobs\/[^/]+\/events$/.test(u))).toEqual(['/jobs/job_harbour_2/events']);   // the lead's, once
  });

  test('the list is read again every few seconds, and a tile whose picture did not change is not drawn again', async ({ page }) => {
    test.setTimeout(45_000);
    const seen = gets(page);
    await open(page);
    const drawn = tile(page, 'Tidemark').locator('.s-build-page');
    await expect(drawn).toBeAttached();
    await drawn.evaluate((el) => el.setAttribute('data-mark', 'drawn once'));
    const lists = () => seen.filter((u) => u === '/projects').length;
    const first = lists();
    await expect.poll(lists, { timeout: 20_000 }).toBeGreaterThanOrEqual(first + 2);
    await expect(drawn).toHaveAttribute('data-mark', 'drawn once');
  });

  test('each tile draws what its picture says: the page it names, or the pages of its sketch', async ({ page, request }) => {
    await open(page);
    await settled(page);
    const list: { name: string; status: string; thumb: string | null; picture: { kind: string; pages?: string[]; node?: string } | null }[] = await projects(request) as never;
    expect(list.filter((p) => p.picture?.kind === 'page').length).toBeGreaterThan(3);
    expect(list.filter((p) => p.picture?.kind === 'sketch').length).toBeGreaterThan(1);
    for (const p of list.filter((x) => x.status !== 'ARCHIVED' && x.status !== 'BUILDING')) {
      const t = tile(page, p.name);
      if (p.status === 'LIVE' && p.thumb) {   // a live project with a screenshot shows it, not the drawn page
        await expect(t.locator('img.s-home-shot')).toBeAttached();
      } else if (p.picture?.kind === 'page') {
        await expect(t.locator('.s-build-page')).toHaveAttribute('data-page', p.picture.node!);
      } else {
        const words = await t.locator('.s-home-m--sketch .m-row > p > span').allTextContents();
        expect(words).toEqual(p.picture?.pages ?? []);
        expect(words.length).toBeLessThanOrEqual(5);
      }
    }
  });

  test('a live website\'s tile is a picture of the site, as the real API serves the crawl\'s; any other page, or a site that changed, is drawn', async ({ page, request }) => {
    const tejo = (await projects(request)).find((p) => p.slug === 'ateliertejo') as unknown as { thumb: string };
    const shot = await request.get(tejo.thumb);
    expect(shot.headers()['content-type']).toBe('image/webp');
    expect((await shot.body()).length).toBeLessThan(80_000);
    expect((await request.get(`${MOCK}/site-shot/ateliertejo/studio?mode=desktop`)).headers()['content-type']).toBe('image/svg+xml');   // no picture of that page: drawn
    expect((await request.get(`${MOCK}/site-shot/ateliertejo?mode=mobile`)).headers()['content-type']).toBe('image/svg+xml');
    await open(page);
    const img = tile(page, 'Atelier Tejo').locator('img.s-home-shot');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(640);
    // a site whose plan changed in the mock is no longer the one in the file: drawn as it is now
    try {
      await scenario(request, 'LIVE', { slug: 'marrowgrain' });
      expect((await request.get(`${MOCK}/site-shot/marrowgrain?mode=desktop`)).headers()['content-type']).toBe('image/webp');
      expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'marrowgrain', status: 'LIVE', noForms: true } })).ok()).toBe(true);
      expect((await request.get(`${MOCK}/site-shot/marrowgrain?mode=desktop`)).headers()['content-type']).toBe('image/svg+xml');
    } finally {
      await scenario(request, 'SPEC_READY', { slug: 'marrowgrain' });   // as the mock seeds it
    }
  });

  test('a plan-ready tile is the plan as a skeleton in its look: nav with its call to action, bars and boxes, no dashed labels', async ({ page, request }) => {
    await open(page);
    const marrow = tile(page, 'Marrow & Grain');
    await expect(marrow.locator('.s-home-sheet')).toHaveCount(2);
    await expect(marrow.locator('.s-sk-cta')).toHaveText('Shop the coffee');
    await expect(marrow.locator('.s-build-brand')).toHaveText('Marrow & Grain');
    for (const kind of ['hero', 'cards']) await expect(marrow.locator(`.s-sk--${kind}`)).toBeAttached();
    await expect(marrow.locator('.s-build-raw')).toHaveCount(0);   // not the dashed plan of a page being built
    expect(await marrow.locator('.s-sk--hero i.h').first().evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    // an app that is plan-ready goes through the same path
    await scenario(request, 'SPEC_READY');
    const harbour = tile(page, 'Harbour Clinics');
    await expect(harbour).toHaveAttribute('data-state', 'planned', { timeout: 15_000 });
    await expect(harbour.locator('.s-sk').first()).toBeAttached({ timeout: 15_000 });
    await expect(harbour.locator('.s-build-raw')).toHaveCount(0);
    await expect(harbour.locator('.s-build-links > i[data-on]')).toHaveText('Today');   // the page its first role lands on
  });

  for (const width of [1440, 1100]) {
    test(`a one-column tile\'s type is readable at ${width}: its page is laid out narrow, so its title\'s line is 6% or more of the tile\'s width`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      for (const name of ['Northwind Kitchen', 'Marrow & Grain', 'Tidemark']) {
        const t = tile(page, name);
        await t.scrollIntoViewIfNeeded();
        const frame = (await t.locator('.k-ptile__frame').boundingBox())!;
        const line = name === 'Marrow & Grain' ? t.locator('.s-build-brand') : t.locator('.s-build-title__t > b');
        const h = (await line.first().boundingBox())!.height;   // its line, as it is on screen
        expect(h / frame.width, `${name}: ${h.toFixed(1)}px in a ${frame.width.toFixed(0)}px tile`).toBeGreaterThan(name === 'Marrow & Grain' ? 0.045 : 0.06);
        await expect(t.locator('.s-build-page')).not.toHaveAttribute('data-short');   // nothing dropped to make room
      }
    });
  }

  test('two apps building: only the lead follows its build’s stream', async ({ page, request }) => {
    const seen = gets(page);
    await scenario(request, 'BUILDING', { slug: 'copperleaf-lettings' });   // now the newest change: it leads
    try {
      await open(page);
      await expect(lead(page).locator('.k-ptile__name')).toHaveText('Copperleaf Lettings');
      await expect(page.locator('.k-ptile[data-state="building"] .k-ptile__glow')).toHaveCount(await page.locator('.k-ptile[data-state="building"]').count());
      await expect(lead(page).locator('.k-ptile__aside')).toHaveText(/ of \d+ pages$/);
      await page.waitForTimeout(1500);
      const streams = seen.filter((u) => /^\/jobs\/[^/]+\/events$/.test(u));
      expect(streams).toEqual(['/jobs/job_copperleaf-lettings_2/events']);
      await expect(tile(page, 'Harbour Clinics').locator('.k-status')).toHaveText(/^Building · \d+[smh]$/);   // heat and its time, no stream
    } finally {
      await scenario(request, 'READY', { slug: 'copperleaf-lettings' });   // as the mock seeds it
    }
  });

  test('↵ starts a project and opens it; keys typed in the composer do nothing else', async ({ page, request }) => {
    const sent = posts(page);
    const harbour = await (await request.get(`${MOCK}/projects/harbour`)).json();
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 201, json: harbour }) : r.fallback()));
    await open(page);
    await expect(input(page)).toBeFocused();
    const start = page.getByRole('button', { name: 'Start' });
    await expect(start).toBeDisabled();
    // (Review Focus 5) keys typed here are words: no view, no group, no menu changes
    await page.keyboard.type('1 [ ] ');
    await page.keyboard.press('Escape');
    await expect(input(page)).toHaveValue('1 [ ] ');
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('button', { name: /^Archived/ })).toHaveAttribute('aria-expanded', 'false');
    await input(page).fill('A booking tool for a climbing gym');
    await expect(start).toBeEnabled();
    await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'Website' }).click();
    await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'App' }).click();
    await input(page).press('Shift+Enter');   // ⇧↵ adds a line
    await expect(input(page)).toHaveValue('A booking tool for a climbing gym\n');
    await input(page).press('Enter');
    await expect(page).toHaveURL(/\/p\/harbour/);
    expect(sent.filter((x) => x.url === '/projects')).toEqual([{ url: '/projects', body: { line: 'A booking tool for a climbing gym', kind: 'APP', depth: 'standard' } }]);
  });

  test('Technical shows the interview depth; Simple asks for Standard', async ({ page, request }) => {
    const sent = posts(page);
    const harbour = await (await request.get(`${MOCK}/projects/harbour`)).json();
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 201, json: harbour }) : r.fallback()));
    await open(page);
    const depth = page.getByRole('group', { name: 'Interview' });
    await expect(depth).toBeHidden();
    await page.getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical' }).click();
    await expect(depth).toBeVisible();
    await expect(depth.getByRole('button', { name: 'Standard' })).toHaveAttribute('aria-pressed', 'true');
    await expect(depth.getByRole('button', { name: 'Quick' })).toHaveAttribute('data-tip', 'About 5 questions');
    await expect(page.locator('.k-ptile__tech').first()).toBeVisible();
    await depth.getByRole('button', { name: 'Thorough' }).click();
    await input(page).fill('A website for a bakery in Leith');
    await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'Website' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page).toHaveURL(/\/p\/harbour/);
    expect(sent.find((x) => x.url === '/projects')?.body).toEqual({ line: 'A website for a bakery in Leith', kind: 'SITE', depth: 'thorough' });
  });

  test('a project that can’t be started keeps the words, and says so in one sentence', async ({ page }) => {
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { message: 'Prisma P2002 unique constraint' } }) : r.fallback()));
    await open(page);
    await input(page).fill('A booking tool for a climbing gym');
    await input(page).press('Enter');
    await expect(page.locator('.k-toast[role="alert"]')).toHaveText('Studio couldn’t start the project.');
    await expect(page).toHaveURL('/');
    await expect(input(page)).toHaveValue('A booking tool for a climbing gym');
    await expect(input(page)).not.toHaveAttribute('readonly');
    await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
  });

  test('projects that can’t be loaded: the composer and one line, no list', async ({ page }) => {
    test.setTimeout(40_000);
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 500, json: { message: 'down' } }) : r.fallback()));
    await page.goto('/');
    await expect(page.getByText('Your projects couldn’t be loaded.')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(input(page)).toBeVisible();
    await expect(page.locator('.k-plist')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'What do you want to make?' })).toHaveCount(0);
  });

  test('(Review Focus 4) a project whose status changes moves to its group while Home is open', async ({ page, request }) => {
    test.setTimeout(45_000);
    const errors = consoleErrors(page);
    await open(page);
    await expect(named(page, '.k-plist__bench', 'Harbour Clinics')).toBeVisible();
    await scenario(request, 'LIVE');
    await expect(named(page, '.k-plist__shelf', 'Harbour Clinics')).toBeVisible({ timeout: 15_000 });
    await expect(named(page, '.k-plist__bench', 'Harbour Clinics')).toHaveCount(0);
    await expect(tile(page, 'Harbour Clinics')).toHaveAttribute('href', '/p/harbour?view=app');
    expect(errors).toEqual([]);
  });

  test('a plan that passes while Home is open: its tile draws the plan, not the brief', async ({ page, request }) => {
    test.setTimeout(45_000);
    const seen = gets(page);
    await scenario(request, 'SPECCING');
    await open(page);
    const harbour = tile(page, 'Harbour Clinics');
    const exampleRows = async () => {
      const h = (await projects(request) as unknown as { slug: string; picture: { map: { records: { rows: unknown[] }[] } } }[]).find((p) => p.slug === 'harbour')!;
      return h.picture.map.records.flatMap((r) => r.rows).length;
    };
    await expect(lead(page)).toHaveAttribute('data-state', 'building');
    // no plan yet: the brief's page, which has no example rows to draw
    await expect(harbour.locator('.s-build-page')).toBeAttached();
    expect(await exampleRows()).toBe(0);
    await expect(harbour.locator('.s-build-row--table')).toHaveCount(0);
    await scenario(request, 'SPEC_READY');
    await expect(harbour).toHaveAttribute('data-state', 'planned', { timeout: 15_000 });
    // the plan: its seed's example rows are in the picture the list carries, and the tile draws the plan's parts as a skeleton on its sheets
    expect(await exampleRows()).toBeGreaterThan(0);
    await expect(harbour.locator('.s-home-pg--sheet .s-sk').first()).toBeAttached({ timeout: 15_000 });
    await expect(harbour.locator('.s-build-raw')).toHaveCount(0);
    // the list carried the change; the tile asked for nothing
    expect(seen.filter((u) => /\/(brief|spec|site|jobs)(\/|$)/.test(u) && !/\/events$/.test(u))).toEqual([]);
  });

  test('(Review Focus 1) a 60-character name is cut in its tile and shown whole in its tooltip', async ({ page }) => {
    const name = 'Fieldnote Site Inspections and Defect Signoff for Quayside Q';
    expect(name).toHaveLength(60);
    await page.setViewportSize({ width: 1440, height: 1100 });   // the tile is whole on screen: a scroll puts a tooltip away, and nothing here is about scrolling
    await page.route(`**${MOCK}/projects`, async (r) => {
      if (r.request().method() !== 'GET') return r.fallback();
      const res = await r.fetch();
      await r.fulfill({ response: res, json: (await res.json()).map((p: P) => (p.slug === 'fieldnote' ? { ...p, name } : p)) });
    });
    await open(page);
    const label = tile(page, name).locator('.k-ptile__name');
    await expect(label).toHaveAttribute('data-trunc');
    expect(await label.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    // the sketch's title is cut too, never spilling out of its block
    const hero = tile(page, name).locator('.m-hero > span');
    await expect(hero).toHaveAttribute('data-trunc');
    expect(await hero.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await settled(page);   // the tiles have arrived: the name stays under the pointer
    await label.hover();
    await expect(page.locator('#k-tip')).toHaveText(name);
    // the sketch's title, cut by its two-line clamp, shows whole too
    await page.mouse.move(0, 0);
    await expect(page.locator('#k-tip')).not.toHaveAttribute('data-open');
    await hero.hover();
    await expect(page.locator('#k-tip')).toHaveText(name);
    await expect(page.locator('#k-tip')).toHaveAttribute('data-open', '');
  });

  test('a malformed picture draws the sketch; the mended picture draws again, at the same status', async ({ page }) => {
    const errors = consoleErrors(page);
    let mended = false;
    type Pic = { kind: string; node: string; map: { nodes: unknown } };
    await page.route(`**${MOCK}/projects`, async (r) => {
      if (r.request().method() !== 'GET') return r.fallback();
      const res = await r.fetch();
      const broke = (pic: Pic, slug: string): Pic | null | undefined => slug === 'tidemark' ? { ...pic, map: { ...pic.map, nodes: null } }   // a map with no pages
        : slug === 'harbour' ? { ...pic, node: 'no-such-page' }   // a page that is not in the map
        : slug === 'copperleaf-lettings' ? null                     // no picture yet
        : pic;
      await r.fulfill({ response: res, json: (await res.json()).map((p: { slug: string; picture: Pic }) => (mended ? p : { ...p, picture: broke(p.picture, p.slug) })) });
    });
    await open(page);
    for (const name of ['Tidemark', 'Harbour Clinics', 'Copperleaf Lettings']) {
      const sketch = tile(page, name).locator('.s-home-m--sketch');
      await expect(sketch.locator('.m-hero > span')).toHaveText(name);   // the guard's sketch: the name, no pages
      await expect(sketch.locator('.m-row > p > span')).toHaveCount(0);
      await expect(tile(page, name).locator('.s-build-page')).toHaveCount(0);
    }
    await expect(tile(page, 'Northwind Kitchen').locator('.s-build-page')).toBeAttached();   // the rest of Home stands
    mended = true;   // the next list carries good pictures
    for (const name of ['Tidemark', 'Harbour Clinics']) await expect(tile(page, name).locator('.s-build-page')).toBeAttached({ timeout: 15_000 });
    await expect(tile(page, 'Copperleaf Lettings').locator('.s-home-m--sketch .m-row > p > span').first()).toHaveText('My homes', { timeout: 15_000 });
    // the broken drawings are all that's logged: React reports the errors the tiles' guards caught. A development build says so ("above error"); a production build reports the
    // error itself: the page that is not in its map, and the map with no pages (a null `nodes` is read as a list: "reading 'filter'")
    const caught = errors.filter((e) => /nodes|not in its map|reading 'filter'|boundary|above error/i.test(e));
    expect(caught.length).toBeGreaterThan(0);
    expect(errors.filter((e) => !caught.includes(e))).toEqual([]);
  });

  test('a name that fits shows no tooltip', async ({ page }) => {
    await open(page);
    await settled(page);
    const label = tile(page, 'Fieldnote').locator('.k-ptile__name');
    expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await label.hover();
    await page.waitForTimeout(900);   // past the tooltip's delay: a tip that was going to open has opened
    await expect(page.locator('#k-tip[data-open]')).toHaveCount(0);
  });
});

test.describe('the first visit', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
  });

  test('(Review Focus 2) no projects: the question, the composer and three ideas; an idea fills the composer, it does not start', async ({ page }) => {
    const errors = consoleErrors(page);
    const sent = posts(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'What do you want to make?' })).toBeVisible();
    await expect(page.locator('.k-plist')).toHaveCount(0);
    await expect(input(page)).toHaveAttribute('placeholder', 'Who is it for, and what should it do?');
    const ideas = page.getByRole('list', { name: 'Starter ideas' });
    await expect(ideas.locator('.k-ptile__name')).toHaveText(['Clinic bookings', 'Site inspections', 'Bakery website']);
    await ideas.getByRole('button', { name: 'Bakery website' }).click();
    await expect(input(page)).toHaveValue('A website for a neighbourhood bakery: the menu, opening hours and orders for collection');
    await expect(input(page)).toBeFocused();
    await expect(page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'Website' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
    expect(await input(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart === el.value.length)).toBe(true);
    await ideas.getByRole('button', { name: 'Clinic bookings' }).click();
    await expect(page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'App' })).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(300);
    expect(sent).toEqual([]);
    await expect(page).toHaveURL('/');
    // Cinder is at home on the composer
    await expect(page.locator('.k-cinder-layer')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => (window.Kiln.cinder.live().state().perch as Element | null)?.matches('.k-hstart .k-composer') ?? false)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('⌘K on Home and Settings', () => {
  const cmdk = (page: Page) => page.getByRole('dialog', { name: 'Command menu' });
  const option = (page: Page, name: string | RegExp) => cmdk(page).getByRole('option', { name });

  test('a first visit: ⌘K and Search open the menu; it starts something new, switches Technical and the theme; Esc gives the focus back', async ({ page }) => {
    const errors = consoleErrors(page);
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
    await page.goto('/');
    await expect(input(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+K');
    await expect(cmdk(page)).toBeVisible();
    await expect(option(page, 'Start something new')).toBeVisible();
    await expect(option(page, /^Switch to Technical/)).toBeVisible();
    await expect(option(page, 'Use the light theme')).toBeVisible();
    await expect(cmdk(page).getByText('Projects', { exact: true })).toHaveCount(0);   // there are none: no empty group
    await page.keyboard.press('Escape');
    await expect(cmdk(page)).toBeHidden();
    await expect(input(page)).toBeFocused();   // the focus is back where it was
    await expect(input(page)).toHaveValue('');   // and the K was not typed
    // the button in the page's head, with its shortcut in its tooltip
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(cmdk(page)).toBeVisible();
    await page.keyboard.type('technical');
    await page.keyboard.press('Enter');
    await expect(cmdk(page)).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await page.keyboard.press('ControlOrMeta+K');
    await page.keyboard.type('light');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    // start something new: the composer has the focus, wherever it was
    await page.getByRole('button', { name: 'Account' }).focus();
    await page.keyboard.press('ControlOrMeta+K');
    await page.keyboard.type('start');
    await page.keyboard.press('Enter');
    await expect(cmdk(page)).toBeHidden();
    await expect(input(page)).toBeFocused();
    // ⌘K again closes it; what matches nothing says so
    await page.keyboard.press('ControlOrMeta+K');
    await expect(cmdk(page)).toBeVisible();
    await page.keyboard.press('ControlOrMeta+K');
    await expect(cmdk(page)).toBeHidden();
    await page.keyboard.press('ControlOrMeta+K');
    await page.keyboard.type('invoce');
    await expect(cmdk(page).getByRole('status')).toHaveText('No commands match “invoce”');
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('with projects: every project that is not archived is in the menu, and choosing one opens it; the account menu has Search too', async ({ page, request }) => {
    const ps = await projects(request), open = ps.filter((p) => p.status !== 'ARCHIVED'), gone = ps.filter((p) => p.status === 'ARCHIVED');
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: /^Search/ }).click();
    await expect(cmdk(page)).toBeVisible();
    for (const p of open) await expect(option(page, new RegExp(`^${p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))).toHaveCount(1);
    for (const p of gone) await expect(cmdk(page).getByRole('option').filter({ hasText: p.name })).toHaveCount(0);
    const pick = open.find((p) => p.slug === 'harbour') ?? open[0];
    await page.keyboard.type(pick.name);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/p/${pick.slug}(\\?|$)`));
  });

  test('on Settings: the same menu, and it goes Home', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible();
    await page.keyboard.press('ControlOrMeta+K');
    await expect(option(page, 'Go to Home')).toBeVisible();
    await expect(option(page, 'Open Settings')).toHaveCount(0);   // it is where the person is
    await page.keyboard.type('go to home');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/$/);
    await expect(input(page)).toBeVisible();
  });
});

test.describe('screenshots', () => {
  test('home-first', async ({ page, artifact }) => {
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'What do you want to make?' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    await shot(page, 'home-first');
    await artifact('home-first');
  });

  test('home-first-light', async ({ page, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await page.route(`**${MOCK}/projects`, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'What do you want to make?' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    await shot(page, 'home-first-light');
    await artifact('home-first', { theme: 'light', as: 'home-first-light' });
  });
});
