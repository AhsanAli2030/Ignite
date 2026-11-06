import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * Home (src/app/(studio)/page.tsx, components/studio/home/*) as home.html and home-first.html draw it: the composer above
 * the In progress bench, the Live shelf and Archived; with no projects, the first visit. Each test puts Harbour in a status
 * with `_scenario` first (BUILDING holds half way, so the bench has its lead in the kiln). The other projects are the mock's.
 */
const MOCK = '/api/mock/studio';
type P = { slug: string; name: string; status: string; kind: 'APP' | 'SITE' };
const scenario = async (request: APIRequestContext, status: string) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status } })).ok()).toBe(true);
const projects = async (request: APIRequestContext): Promise<P[]> => (await request.get(`${MOCK}/projects`)).json();

/** views.ts `defaultView` for a status (an archived project opens on the furthest view it reached). */
const VIEW: Record<string, string> = { DRAFTING: 'brief', READY: 'plan', SPECCING: 'plan', SPEC_READY: 'plan', SPEC_FAILED: 'plan', BUILDING: 'build', FAILED: 'build', LIVE: 'app', STOPPED: 'app' };
const SHELF = ['LIVE', 'STOPPED'];

const input = (page: Page) => page.getByRole('textbox', { name: 'Describe what to build' });
const tile = (page: Page, name: string) => page.locator('a.k-ptile').filter({ has: page.locator('.k-ptile__name').getByText(name, { exact: true }) });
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

async function open(page: Page) {
  await page.goto('/');
  await expect(page.locator('.k-plist')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Nothing on the page is still moving (the tiles' arrival, Cinder's hop; the building glow breathes for ever). */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}

test.beforeEach(async ({ request }) => { await scenario(request, 'BUILDING'); });
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // the building tile's stream goes now, not into the next test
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
    await expect(tile(page, 'Northwind Kitchen')).toHaveAttribute('data-state', 'failed');
    await tile(page, 'Fieldnote').click();
    await expect(page).toHaveURL('/p/fieldnote?view=brief');
  });

  test('the building tile leads: two columns, the only heat, Cinder at work on it', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await open(page);
    const lead = page.locator('.k-plist__lead > .k-ptile');
    await expect(lead).toHaveAttribute('data-state', 'building');
    await expect(lead.locator('.k-ptile__glow')).toHaveCount(1);
    // the heat is only on what is being built
    const building = (await projects(request)).filter((p) => p.status === 'BUILDING' || p.status === 'SPECCING').map((p) => p.name).sort();
    expect((await page.locator('.k-ptile[data-state="building"] .k-ptile__name').allTextContents()).sort()).toEqual(building);
    expect(await page.locator('.k-ptile__glow').count()).toBe(building.length);
    // two of the bench's five columns
    const w = (await lead.boundingBox())!.width, one = (await page.locator('.k-plist__bench > li:not(.k-plist__lead) > .k-ptile').first().boundingBox())!.width;
    expect(Math.abs(w - (2 * one + 16))).toBeLessThan(2);
    // building has no step for the person: it says how far it is
    if ((await lead.locator('.k-ptile__name').textContent()) === 'Harbour Clinics') {
      await expect(lead.locator('.k-ptile__aside')).toHaveText(/^\d+ of \d+ pages$/);
      await expect(lead.locator('.k-status')).toHaveText(/^Building · \d+[smh]$/);
    }
    await expect(lead.locator('.k-ptile__next')).toHaveCount(0);
    // one live Cinder, working on the lead's picture
    await expect(page.locator('.k-cinder-layer')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().work === document.querySelector('.k-plist__lead .k-ptile__frame'))).toBe(true);
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().mood)).toBe('working');
    // typing brings it home; leaving the composer empty sends it back to work
    await input(page).fill('A rota for a climbing gym');
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().work)).toBe(null);
    await input(page).fill('');
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().work === document.querySelector('.k-plist__lead .k-ptile__frame')), { timeout: 8000 }).toBe(true);
    expect(errors).toEqual([]);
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
    await expect(page.locator('.k-toast[role="alert"]')).toHaveText('Studio couldn’t start the project. Try again.');
    await expect(page).toHaveURL('/');
    await expect(input(page)).toHaveValue('A booking tool for a climbing gym');
    await expect(input(page)).not.toHaveAttribute('readonly');
    await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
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
    // nothing builds now (unless another project does): Cinder comes home when the kiln is empty
    if (!(await projects(request)).some((p) => p.status === 'BUILDING' || p.status === 'SPECCING')) {
      await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().work)).toBe(null);
      await expect(page.locator('.k-ptile__glow')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('(Review Focus 1) a 60-character name is cut in its tile and shown whole in its tooltip', async ({ page }) => {
    const name = 'Fieldnote Site Inspections and Defect Signoff for Quayside Q';
    expect(name).toHaveLength(60);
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
    await label.hover();
    await expect(page.locator('#k-tip')).toHaveText(name);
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

test.describe('screenshots', () => {
  test('home-1440-dark', async ({ page, artifact }) => {
    await open(page);
    await settled(page);
    await shot(page, 'home');
    await artifact('home');
  });

  test('home-1280-light', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await settled(page);
    await shot(page, 'home-1280-light');
    await artifact('home', { theme: 'light', as: 'home-1280-light' });
  });

  test('home-1100', async ({ page, artifact }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await settled(page);
    await shot(page, 'home-1100');
    await artifact('home', { as: 'home-1100' });
  });

  test('home-technical', async ({ page, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await settled(page);
    await shot(page, 'home-technical');
    await artifact('home', { view: 'technical', as: 'home-technical' });
  });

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
