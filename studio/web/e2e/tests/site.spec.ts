import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * Websites in the same workspace (src/components/studio/views/*, thread/site-plan-run.ts, thread/site-build-run.ts,
 * views/site-inbox.tsx, thread/attachments.ts): a project of kind SITE opens on the same frame and the same four views, the
 * fourth called Site. Plan is site-plan.html (a tree: Home on top, its pages under it, its forms in the band below); Brief, Build
 * and Site follow interview-v2.html, building.html, needs-help.html and live.html with a website's words. Each test puts a website in
 * a status with `_scenario` first (`play`: a stage under way runs to its end instead of holding).
 */
const MOCK = '/api/mock/studio';
type Opts = { play?: boolean; from?: number; at?: number; changes?: boolean; noForms?: boolean };
const scenario = async (request: APIRequestContext, slug: string, status: string, opts: Opts = {}) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug, status, ...opts } })).ok()).toBe(true);

const TEJO = 'ateliertejo', MARROW = 'marrowgrain', LUMEN = 'lumenweddings', NORTH = 'northfieldarchitecture';
const thread = (page: Page) => page.locator('.s-thread');
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
const rec = (page: Page, id: string) => page.locator(`.s-fm [data-rec="${id}"]`);
const steps = (page: Page) => thread(page).locator('.k-steps').last().locator('.k-step');
const labels = (page: Page) => steps(page).locator('.k-step__label');
const input = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });
const viewBtn = (page: Page, name: string) => page.locator('.k-topbar .k-seg[aria-label="View"] .k-seg__item', { hasText: new RegExp(`^${name}$`) });
const frame = (page: Page) => page.locator('.s-live-frame');
const live = (page: Page) => page.frameLocator('.s-live-frame iframe');
const toast = (page: Page, text: string) => page.locator('.k-toast__text', { hasText: text });
/** Console errors that are the app's: a response a test made fail on purpose is logged by the browser, and is not one. */
const own = (errors: string[]) => errors.filter((e) => !/Failed to load resource/.test(e));
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const posts = (page: Page) => {
  const seen: { url: string; method: string }[] = [];
  page.on('request', (r) => { if (r.method() !== 'GET' && r.url().includes(MOCK)) seen.push({ url: r.url().replace(/^.*\/api\/mock\/studio/, ''), method: r.method() }); });
  return seen;
};

async function open(page: Page, slug: string, query = '', ready = '.s-fm .s-fm-board') {
  await page.goto(`/p/${slug}${query}`);
  await expect(page.locator(ready).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
/** Nothing on the page is still moving (a crossfade, a cooling edge, Cinder's hop): the moment a screenshot can be read. */
async function settled(page: Page) {
  await page.mouse.move(0, 0);
  await expect.poll(() => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length;
    return moving + (window.Kiln.cinder.live().state().mode === 'rest' ? 0 : 1);
  }), { timeout: 15_000 }).toBe(0);
}

type Seen = { most: number; back: string[]; fired: Record<string, number> };
/** Watches every piece of the map from now on: the most firing at once, any that went from made back to raw, how often each fired. */
async function watchPieces(page: Page, early = false) {
  const install = () => {
    const w = window as unknown as { __seen: Seen };
    w.__seen = { most: 0, back: [], fired: {} };
    new MutationObserver((ms) => {
      for (const m of ms) {
        const el = m.target as HTMLElement, key = el.dataset.key ?? '';
        if (!el.classList.contains('s-fm-piece') || m.oldValue === el.dataset.state) continue;
        if ((m.oldValue === 'planned' || m.oldValue === 'built') && el.dataset.state === 'raw') w.__seen.back.push(key);
        if (el.dataset.state === 'firing') w.__seen.fired[key] = (w.__seen.fired[key] ?? 0) + 1;
      }
      w.__seen.most = Math.max(w.__seen.most, document.querySelectorAll('.s-fm-piece[data-state="firing"]').length);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'], attributeOldValue: true });
  };
  if (early) await page.addInitScript(install); else await page.evaluate(install);
  return () => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
}

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a stream still open, a sentence still being saved goes now, not into the next test's store
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the four websites open on their views', () => {
  const CASES: [string, string, string, string, string[]][] = [
    // slug, status, the view it opens on, a piece of that view, the views that are locked
    [NORTH, 'DRAFTING', 'Brief', '.s-brief-panel .s-brief-doc', ['Plan', 'Build', 'Site']],
    [MARROW, 'SPEC_READY', 'Plan', '.s-plan-map .s-fm-board', ['Build', 'Site']],
    [LUMEN, 'BUILDING', 'Build', '.s-build-map .s-fm-board', ['Site']],
    [TEJO, 'LIVE', 'Site', '.s-live-frame .k-deviceframe__bar', []],
  ];
  for (const [slug, status, view, piece, locked] of CASES) {
    test(`${slug} (${status}) opens on ${view}, with Site as the fourth view`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await scenario(request, slug, status);
      await page.goto(`/p/${slug}`);
      await expect(page.locator(piece)).toBeVisible();
      await expect(page.locator('.k-topbar .k-seg[aria-label="View"] .k-seg__item')).toHaveText(['Brief', 'Plan', 'Build', 'Site']);
      await expect(viewBtn(page, view)).toHaveAttribute('aria-pressed', 'true');
      for (const name of ['Brief', 'Plan', 'Build', 'Site']) {
        if (locked.includes(name)) await expect(viewBtn(page, name)).toHaveAttribute('aria-disabled', 'true');
        else await expect(viewBtn(page, name)).not.toHaveAttribute('aria-disabled', 'true');
      }
      await expect(page.locator('.s-tabs .k-seg[aria-label="Show"] .k-seg__item').last()).toHaveText(view);   // the phone's tabs name the panel as the top bar does
      expect(errors).toEqual([]);
    });
  }

  test('⌘K says "Open the site", and opening it goes there', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '?view=brief', '.s-brief-doc');
    await page.keyboard.press('Control+k');
    await page.getByRole('option', { name: 'Open the site' }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    await expect(frame(page)).toBeVisible();
  });
});

test.describe('the Brief view of a website', () => {
  test('the brief is written in place, in sentences about the site, and the map shows its pages as a tree', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'DRAFTING');
    await open(page, MARROW, '', '.s-brief-doc');
    const doc = page.locator('.s-brief-doc');
    await expect(doc.locator('.k-briefpiece--name .k-briefpiece__text')).toHaveText('Marrow & Grain');
    await expect(doc.locator('.s-brief-h')).toHaveText(['Visitors and voice', 'Pages', 'What it says', 'Getting in touch', 'Look and motion']);
    await expect(doc.locator('.k-briefpiece[data-line="page-wholesale"] .k-mention')).toHaveText('Wholesale');
    await expect(doc.locator('.k-briefpiece[data-line="form-wholesale"]')).toContainText('collects café name');
    // the map has the pages as small nodes, Home on top: no records in the brief
    const home = await node(page, 'home').boundingBox(), coffees = await node(page, 'coffees').boundingBox();
    expect(home!.y + home!.height).toBeLessThan(coffees!.y);
    await expect(page.locator('.s-fm-rec')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a sentence that is one field patches it; any other goes to Studio in the person’s words', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const sent: { url: string; body: unknown }[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && /\/brief$/.test(r.url())) sent.push({ url: r.url(), body: r.postDataJSON() }); });
    await open(page, MARROW, '', '.s-brief-doc');
    const one = page.locator('.k-briefpiece--lede .k-briefpiece__text');
    await one.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' in Bristol');
    await page.locator('.k-briefpiece--name .k-briefpiece__text').click();   // leaving the sentence hands it over
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].body).toMatchObject({ patches: [{ path: 'site.oneLiner' }] });
    expect((sent[0].body as { patches: { value: string }[] }).patches[0].value).toMatch(/ in Bristol$/);
  });

  test('hovering a page’s sentence lights its node, and a node lights its sentences', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    await open(page, MARROW, '', '.s-brief-doc');
    await page.locator('.k-briefpiece[data-line="page-wholesale"] .k-briefpiece__text').hover();
    await expect(node(page, 'wholesale')).toHaveClass(/is-lit/);
    await expect(node(page, 'visit')).not.toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);
    await node(page, 'coffees').hover();
    await expect(page.locator('.k-briefpiece[data-line="page-coffees"] .k-briefpiece__text')).toHaveClass(/is-lit/);
  });

  test('approving the brief starts the plan, and the plan view opens', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const sent = posts(page);
    await open(page, MARROW, '', '.s-brief-doc');
    const card = page.getByRole('group', { name: 'The brief is ready to plan' });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: /Approve the brief/ }).click();
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/brief/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'plan' });
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
  });

  test('an interview answer streams, and the brief and the map take what Studio wrote', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, NORTH, 'DRAFTING');
    await open(page, NORTH, '', '.s-brief-doc');
    await expect(page.locator('.k-question')).toBeVisible();
    await page.keyboard.press('Escape');
    await input(page).fill('Mostly the degree show and the research groups');
    await input(page).press('Enter');
    await expect(page.locator('.k-question')).toBeVisible({ timeout: 15_000 });   // the next question
    await expect(thread(page).locator('.k-answered, .k-msg--you').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('the Plan view of a website', () => {
  test('marrowgrain: a tree, Home on top, its three pages under it, its two forms in the band', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'planned');   // the plan has been drawn
    const home = (await node(page, 'home').boundingBox())!;
    const kids = await Promise.all(['coffees', 'wholesale', 'visit'].map(async (id) => (await node(page, id).boundingBox())!));
    for (const k of kids) expect(k.y).toBeGreaterThan(home.y + home.height);
    expect(kids.map((k) => k.x)).toEqual([...kids.map((k) => k.x)].sort((a, b) => a - b));   // a row, in the brief's order
    expect(kids.every((k) => Math.abs(k.y - kids[0].y) < 1)).toBe(true);
    const band = (await page.locator('.s-fm-lane--keeps').boundingBox())!;
    expect(band.y).toBeGreaterThan(kids[0].y + kids[0].height - 1);
    for (const id of ['wholesale', 'newsletter']) {
      const r = (await rec(page, id).boundingBox())!;
      expect(r.y).toBeGreaterThanOrEqual(band.y);
      await expect(rec(page, id)).toHaveAttribute('data-state', 'planned');
    }
    for (const id of ['home', 'coffees', 'wholesale', 'visit']) await expect(node(page, id)).toHaveAttribute('data-state', 'planned');
    await expect(page.locator('.s-fm-board')).toHaveAttribute('data-layout', 'tree');
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'ready');
    await expect(page.locator('.s-plan-counts')).toHaveText('4 pages · 12 sections · 2 forms');
    // the page whose words were written without facts is flagged, and a form lights the sections that hold it
    await expect(node(page, 'wholesale').locator('.s-fm-sec__flag')).toHaveCount(1);
    await rec(page, 'wholesale').hover();
    await expect(node(page, 'wholesale')).toHaveClass(/is-lit/);
    await expect(node(page, 'coffees')).not.toHaveClass(/is-lit/);
    expect(errors).toEqual([]);
  });

  test('the conversation: the steps, then "Approve the plan and build" with the plan’s size', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(labels(page)).toHaveText(['Wrote every page and its words', 'Chose a look', 'Laid out each page', 'Checked the plan']);
    const card = page.getByRole('group', { name: 'The plan is ready' });
    await expect(card).toContainText('4 pages · 12 sections · 2 forms');
    await expect(card.getByRole('button', { name: /Approve the plan and build/ })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Try another look' })).toBeVisible();
    await expect(page.locator('.k-composer__hint')).toContainText('to approve');
    await expect(input(page)).toHaveAttribute('placeholder', 'Ask for a change to the plan');
  });

  test('a run plays: the steps tick in order, one piece fires at a time, the pages arrive one after another, then the approval waits', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPECCING', { play: true });
    await open(page, MARROW);
    const seen = await watchPieces(page);
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'running');
    await expect(steps(page)).toHaveCount(4);
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live', { timeout: 15_000 });
    await expect(labels(page).nth(0)).toHaveText('Writing every page and its words');
    // the pages are raw, dashed, until Studio writes each one; the first has its words first
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });
    await expect(node(page, 'visit')).toHaveAttribute('data-state', 'raw');
    await expect(steps(page).nth(0).locator('.k-step__sub')).toContainText('of 4');
    await expect(labels(page)).toHaveText(['Wrote every page and its words', 'Chose a look', 'Laid out each page', 'Checked the plan'], { timeout: 50_000 });
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toContainText('4 pages · 12 sections · 2 forms');
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'ready');
    for (const id of ['home', 'coffees', 'wholesale', 'visit']) { await expect(node(page, id)).toHaveAttribute('data-state', 'planned'); await expect(node(page, id)).toHaveAttribute('data-look', ''); }
    for (const id of ['wholesale', 'newsletter']) await expect(rec(page, id)).toHaveAttribute('data-state', 'planned');
    const { most, back, fired } = await seen();
    expect(most).toBe(1);
    expect(back).toEqual([]);
    // a page fires when it is written and again when it wears the look (and once more as it is laid out)
    for (const id of ['home', 'coffees', 'wholesale', 'visit']) expect(fired[`node:${id}`]).toBeGreaterThanOrEqual(2);
    for (const id of ['wholesale', 'newsletter']) expect(fired[`rec:${id}`]).toBe(1);
    expect(errors).toEqual([]);
  });

  test('the stream drops mid-run and comes back with everything again: no step twice, no piece back to raw', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    let replays = 0;
    await page.route(/\/jobs\/[^/]+\/events\?after=\d+$/, (route) => { replays++; return route.continue({ url: route.request().url().replace(/\?after=\d+$/, '') }); });
    await scenario(request, MARROW, 'SPECCING', { play: true });
    await open(page, MARROW);
    const seen = await watchPieces(page);
    await expect(node(page, 'coffees')).toHaveAttribute('data-state', 'planned', { timeout: 20_000 });
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect.poll(() => replays, { timeout: 5000 }).toBe(1);
    await expect(labels(page)).toHaveText(['Wrote every page and its words', 'Chose a look', 'Laid out each page', 'Checked the plan'], { timeout: 50_000 });
    await expect(thread(page).locator('.k-steps')).toHaveCount(1);
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toHaveCount(1);
    const { most, back, fired } = await seen();
    expect(back).toEqual([]);
    expect(most).toBe(1);
    // a form is made once; a replayed event would make it again
    for (const id of ['wholesale', 'newsletter']) expect(fired[`rec:${id}`]).toBe(1);
  });

  test('a change in words re-plans the page it names: one step says what, the page fires, the flag goes', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(node(page, 'wholesale').locator('.s-fm-sec__flag')).toHaveCount(1);
    const seen = await watchPieces(page);
    await input(page).fill('On Wholesale → why: Training, equipment and a roaster who picks up the phone');
    await input(page).press('Enter');
    await expect(thread(page).locator('.k-msg--you').last()).toContainText('Training, equipment');
    await expect(labels(page).first()).toHaveText(/Rewriting Wholesale/, { timeout: 15_000 });
    await expect(node(page, 'wholesale')).toHaveAttribute('data-state', 'firing', { timeout: 15_000 });
    await expect(labels(page)).toHaveText(['Rewrote Wholesale: why', 'Checked the plan'], { timeout: 40_000 });
    await expect(page.getByRole('group', { name: 'The plan is ready' }).last()).toBeVisible();
    await expect(node(page, 'wholesale').locator('.s-fm-sec__flag')).toHaveCount(0);
    await expect(thread(page).locator('.k-msg').last()).toContainText('That’s version 2');
    const { most, back, fired } = await seen();
    expect(most).toBe(1);
    expect(back).toEqual([]);
    expect(Object.keys(fired).filter((k) => k.startsWith('node:'))).toEqual(['node:wholesale']);   // only the page it named
  });

  test('Try another look: the pages wear the new look one after another, and the plan is ready again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    const before = await node(page, 'home').evaluate((el) => getComputedStyle(el).getPropertyValue('--a-accent'));
    const seen = await watchPieces(page);
    await page.getByRole('group', { name: 'The plan is ready' }).getByRole('button', { name: 'Try another look' }).click();
    await expect(labels(page).first()).toHaveText('Choosing another look', { timeout: 15_000 });
    await expect(labels(page)).toHaveText(['Chose another look', 'Checked the plan'], { timeout: 40_000 });
    await expect(page.getByRole('group', { name: 'The plan is ready' }).last()).toBeVisible();
    const after = await node(page, 'home').evaluate((el) => getComputedStyle(el).getPropertyValue('--a-accent'));
    expect(after).not.toBe(before);
    const { most, back } = await seen();
    expect(most).toBe(1);
    expect(back).toEqual([]);
  });

  test('a plan that fails its checks: the ErrorCard says so, and Fix it for me runs it again', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPEC_FAILED');
    await open(page, MARROW);
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'failed');
    const card = page.getByRole('group', { name: 'The plan didn’t finish' });
    await expect(card).toContainText('The plan didn’t pass its checks, so it can’t be built yet.');
    await expect(card.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Stop: what is made is kept, and Carry on runs it again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, MARROW, 'SPECCING');
    const sent = posts(page);
    await open(page, MARROW);
    await expect(node(page, 'home')).toHaveAttribute('data-state', /planned|firing/, { timeout: 15_000 });
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/cancel$/.test(x.url))).toBe(true);
    await expect(page.locator('.s-plan-state')).toHaveAttribute('data-state', 'stopped');
    await expect(page.getByText('Stopped. Everything made so far is kept.')).toBeVisible();
    await page.getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/retry$/.test(x.url))).toBe(true);
  });

  test('a website with no forms: no band, no error', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'SPEC_READY', { noForms: true });
    await open(page, MARROW);
    await expect(page.locator('.s-fm-rec')).toHaveCount(0);
    await expect(page.locator('.s-fm-lane--keeps')).toHaveCount(0);
    await expect(page.locator('.s-plan-counts')).toHaveText(/0 forms$/);
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toContainText('0 forms');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'planned');
    expect(errors).toEqual([]);
  });

  test('approving the plan starts the build and opens it', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    const sent = posts(page);
    await open(page, MARROW);
    await page.getByRole('group', { name: 'The plan is ready' }).getByRole('button', { name: /Approve the plan and build/ }).click();
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/spec/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible();
    await page.goto(`/p/${MARROW}?view=plan`);
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Plan approved · 4 pages');
  });

  test('a long page name in the plan fits: nothing runs past its box', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-fm-node__name, .s-fm-rec__name')].every((el) => el.scrollWidth <= el.clientWidth + 1 || el.hasAttribute('data-trunc')))).toBe(true);
  });
});

test.describe('the Build view of a website', () => {
  test('a build writes the pages in order, one firing at a time, each page filling with its sections, then the site runs', async ({ page, request }) => {
    test.setTimeout(150_000);
    const errors = consoleErrors(page);
    await scenario(request, LUMEN, 'BUILDING', { play: true });
    await open(page, LUMEN);
    const seen = await watchPieces(page);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(thread(page).locator('ol[aria-label="Build steps"]').last().locator('.k-step')).toHaveCount(8);   // header and footer, four pages, the code, every page, the start
    await expect(page.locator('.s-build-counts')).toContainText('of 4 pages');
    for (const id of ['stories', 'about', 'enquire']) await expect(node(page, id)).toHaveAttribute('data-state', 'raw');   // dashed until written
    await expect(thread(page).getByText('I’m starting with Home.')).toBeVisible();
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'firing', { timeout: 30_000 });
    // a page fills as its sections are written: the first shows before the last
    const secs = node(page, 'home').locator('.s-fm-sec');
    await expect(secs.first()).not.toHaveAttribute('data-state', 'off', { timeout: 15_000 });
    await expect(secs.last()).toHaveAttribute('data-state', 'off');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'built', { timeout: 30_000 });
    await expect(node(page, 'stories')).toHaveAttribute('data-state', /firing|planned/, { timeout: 30_000 });
    const mid = await seen();
    expect(mid.most).toBe(1);   // one at a time while the pages are written (the wave when the site runs lights them together)
    expect(mid.back).toEqual([]);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'done', { timeout: 120_000 });
    for (const id of ['home', 'stories', 'about', 'enquire']) await expect(node(page, id)).toHaveAttribute('data-state', 'built');
    await expect(thread(page).getByText('It’s running. Try it, then tell me what to change.')).toBeVisible();
    await expect(page.locator('.s-build-open')).toHaveText('Open the site');
    await expect(page.locator('.s-build-counts')).toContainText('4 pages');
    expect((await seen()).back).toEqual([]);
    expect(params(page)).toEqual({});   // the first build ends where it was watched: Build, with Open the site
    await page.locator('.s-build-open').click();
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
    await expect(frame(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a build held half way: the steps say where it is, the pages made are solid, the rest dashed', async ({ page, request }) => {
    await scenario(request, LUMEN, 'BUILDING', { at: 17.5 });   // two pages are checked, one is being written, one is not begun
    await open(page, LUMEN);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(page.locator('.s-build-counts')).toContainText('2 of 4 pages');   // the run has been told
    const states = await page.locator('.s-fm-node').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.state));
    expect(states.filter((s) => s === 'built')).toHaveLength(2);
    expect(states.filter((s) => s === 'firing')).toHaveLength(1);
    expect(states.filter((s) => s === 'raw')).toHaveLength(1);
    await expect(page.locator('.s-build-counts')).toContainText('pages');
  });

  test('a build that fails: the page it couldn’t finish keeps the danger edge, and the ErrorCard says which', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, LUMEN, 'FAILED');
    await open(page, LUMEN);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'failed');
    await expect(node(page, 'stories')).toHaveAttribute('data-state', 'failed');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'built');
    const card = page.getByRole('group', { name: 'The build didn’t finish' });
    await expect(card).toContainText('I couldn’t finish the Stories page.');
    await expect(card.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Try again' })).toBeVisible();   // three tries, as an app's build
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change');
    expect(errors).toEqual([]);
  });

  test('Fix it for me goes on from the pages it had: one POST to continue, the card says it is fixing, then folds to "Fixed" once the site runs', async ({ page, request }) => {
    test.setTimeout(150_000);
    await scenario(request, LUMEN, 'FAILED');
    const sent = posts(page);
    await open(page, LUMEN);
    const card = page.getByRole('group', { name: 'The build didn’t finish' });
    await card.getByRole('button', { name: 'Fix it for me' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/continue$/.test(x.url))).toBe(true);
    await expect(card).toHaveAttribute('data-state', 'fixing');
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'built');   // kept: whole from the start
    await expect(thread(page).locator('ol[aria-label="Build steps"]')).toHaveCount(1);   // it goes on in the same turn, on the same steps
    await expect(card).toHaveAttribute('data-state', 'fixed', { timeout: 120_000 });
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'done');
    await expect(node(page, 'stories')).toHaveAttribute('data-state', 'built');
    await expect(card.locator('.k-err__line')).toContainText('Fixed · made the Stories page');
  });

  test('Try again builds it again from the start: one POST to retry, a new turn of steps', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, LUMEN, 'FAILED');
    const sent = posts(page);
    await open(page, LUMEN);
    await page.getByRole('group', { name: 'The build didn’t finish' }).getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/retry$/.test(x.url))).toBe(true);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running', { timeout: 15_000 });
    await expect(thread(page).locator('ol[aria-label="Build steps"]')).toHaveCount(2);
  });

  test('Stop on a build in progress: Carry on builds it again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, LUMEN, 'BUILDING', { at: 20 });
    const sent = posts(page);
    await open(page, LUMEN);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/cancel$/.test(x.url))).toBe(true);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'stopped');
    await expect(page.locator('.s-build-notice')).toContainText('Stopped.');
    await page.locator('.s-build-notice').getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => sent.some((x) => /\/jobs\/[^/]+\/continue$/.test(x.url))).toBe(true);
  });
});

test.describe('the Site view', () => {
  test('the site in the device frame: its pages in the picker, the size control, Reload, Open in a new tab', async ({ page, request, context }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(live(page).getByRole('heading', { level: 1 })).toContainText('Buildings that hold the light');
    await expect(page.locator('.k-deviceframe__page-name')).toHaveText('Home');
    await expect(page.locator('.k-deviceframe__page-path')).toHaveText('/');
    await page.getByRole('button', { name: /^Page:/ }).click();
    await expect(page.getByRole('menuitemradio')).toHaveText([/Home/, /Work/, /Studio/, /Contact/]);   // the plan's pages; no demo people on a website
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    await page.getByRole('menuitemradio', { name: /Work/ }).click();
    await expect(page.locator('.k-deviceframe__page-path')).toHaveText('/work', { timeout: 10_000 });
    await expect(input(page).locator('xpath=ancestor::div[contains(@class,"k-composer")]').locator('.k-chip__text')).toHaveText('Work');   // the page on screen goes with the next message
    await page.getByRole('button', { name: 'Phone' }).click();
    await expect(frame(page)).toHaveAttribute('data-device', 'phone');
    await page.getByRole('button', { name: 'Reload the preview' }).click();
    await expect(live(page).locator('main h1, main h2').first()).toBeVisible();   // /work, in a phone
    const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Open in a new tab' }).click()]);
    expect(new URL(popup.url()).pathname).toMatch(/\/site-preview\/ateliertejo\/work$/);
    await popup.close();
    expect(errors).toEqual([]);
  });

  test('a change asked for lands on the site: the card applies, then it is live with Undo', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Make the home headline reveal word by word');
    await input(page).press('Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${TEJO}/changes`)).toBe(true);
    const card = thread(page).locator('.k-change').last();
    await expect(card).toHaveAttribute('data-state', 'applying', { timeout: 10_000 });
    await expect(card).toHaveAttribute('data-state', 'applied', { timeout: 30_000 });
    await expect(card.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(card).toContainText('Home');
    expect(errors).toEqual([]);
  });

  test('asleep: the card says so, Wake it asks, the site comes back', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'STOPPED');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
    const card = page.locator('.k-deviceframe__sleep');
    await expect(card.locator('.k-deviceframe__sleep-title')).toHaveText('The preview is asleep');
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change');
    await card.getByRole('button', { name: 'Wake it' }).click();
    await expect.poll(() => sent.some((x) => x.url === `/projects/${TEJO}/preview/wake`)).toBe(true);
    await expect(frame(page)).toHaveAttribute('data-state', 'live', { timeout: 10_000 });
    await expect(live(page).getByRole('heading', { level: 1 })).toContainText('Buildings that hold the light');
    expect(errors).toEqual([]);
  });

  test('Wake failing: one plain sentence, the card stays, the words stay, and a second try wakes it', async ({ page, request }) => {
    await scenario(request, TEJO, 'STOPPED');
    await page.route(/\/preview\/wake$/, (r) => r.fulfill({ status: 500, json: { message: 'spawn ENOENT' } }));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Add a journal page');
    const card = page.locator('.k-deviceframe__sleep');
    await card.getByRole('button', { name: 'Wake it' }).click();
    await expect(toast(page, 'Studio couldn’t wake the preview.')).toBeVisible();
    await expect(page.getByText('spawn ENOENT')).toHaveCount(0);   // the API's words are for the logs
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
    await expect(card.getByRole('button', { name: 'Wake it' })).not.toHaveAttribute('aria-busy', 'true');
    await expect(input(page)).toHaveValue('Add a journal page');
    await page.unroute(/\/preview\/wake$/);
    await card.getByRole('button', { name: 'Wake it' }).click();
    await expect(frame(page)).toHaveAttribute('data-state', 'live', { timeout: 10_000 });
  });

  test('sending while asleep wakes the site first, then asks for the change', async ({ page, request }) => {
    test.setTimeout(30_000);
    await scenario(request, TEJO, 'STOPPED');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Make the footer darker');
    await input(page).press('Enter');
    await expect.poll(() => sent.map((x) => x.url).filter((u) => /wake|changes$/.test(u)), { timeout: 10_000 }).toEqual([`/projects/${TEJO}/preview/wake`, `/projects/${TEJO}/changes`]);
  });

  test('Versions: the first build and the change, the change live', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE', { changes: true });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await page.getByRole('button', { name: 'Versions' }).click();
    const rows = page.locator('.k-versions[aria-label="Versions"] .k-versions__row');
    await expect(rows.locator('.k-versions__title')).toHaveText(['Make the footer darker, with', 'First full build']);
    await expect(rows.first().locator('.k-versions__status')).toHaveText('Live');
    await page.keyboard.press('Escape');
  });

  test('a site that is not answering (its server is down) is asleep too: the card shows, nothing blank', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site-preview\/ateliertejo(\/.*)?$/, (r) => r.abort('connectionrefused'));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(frame(page)).toHaveAttribute('data-state', 'asleep');
  });
});

test.describe('the Inbox', () => {
  const trigger = (page: Page) => page.getByRole('button', { name: /^Inbox/ });
  const panel = (page: Page) => page.getByRole('dialog', { name: 'Inbox' });
  const bar = '.s-live-frame .k-deviceframe__bar';

  test('what visitors sent, newest first: the form over who sent it and when; a row opens to what was sent', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await expect(trigger(page)).toHaveAccessibleName('Inbox, 3 new');
    await trigger(page).click();
    await expect(panel(page)).toBeVisible();
    const rows = panel(page).locator('.s-inbox__row');
    await expect(rows).toHaveCount(3);
    await expect(rows.first().locator('.k-versions__title')).toHaveText('Start a project');
    await expect(rows.first().locator('.k-versions__when')).toContainText('Sofia Mendes · 14m ago');
    await expect(rows.first().locator('.k-versions__status')).toHaveText('New');
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page).locator('.s-inbox__fields').first()).toContainText('We bought a narrow 1890s building');
    await expect(panel(page)).toContainText('Kept here, for studio@ateliertejo.pt');
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(trigger(page)).toHaveAccessibleName('Inbox');   // read when it closes
    await page.reload();
    await expect(trigger(page)).toHaveAccessibleName('Inbox');   // and remembered
    expect(errors).toEqual([]);
  });

  test('a message sent through the site’s form arrives, new', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await page.keyboard.press('Escape');
    await expect(trigger(page)).toHaveAccessibleName('Inbox');
    const r = await request.post(`${MOCK}/site-preview/${TEJO}/__forms/startProject`, { data: { name: 'Rui Nobre', email: 'rui@example.pt', projectType: 'Renovation', message: 'A kitchen, mostly.' } });
    expect(r.status()).toBe(201);
    await expect(trigger(page)).toHaveAccessibleName('Inbox, 1 new', { timeout: 10_000 });
    await trigger(page).click();
    await expect(panel(page).locator('.s-inbox__row').first().locator('.k-versions__when')).toContainText('Rui Nobre');
  });

  test('empty: one line', async ({ page, request }) => {
    await scenario(request, MARROW, 'LIVE');
    await open(page, MARROW, '', bar);
    await trigger(page).click();
    await expect(panel(page)).toContainText('No messages yet');
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(0);
    await expect(trigger(page)).toHaveAccessibleName('Inbox');
  });

  test('a failed load says so, once, and Try again reads it again', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site\/outbox$/, (r) => r.fulfill({ status: 500, json: { message: 'EACCES' } }));
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await expect(panel(page)).toContainText('The inbox didn’t load.');
    await expect(panel(page)).not.toContainText('EACCES');
    await page.unroute(/\/site\/outbox$/);
    await panel(page).getByRole('button', { name: 'Try again' }).click();
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(3);
    expect(own(errors)).toEqual([]);
  });

  test('a malformed answer is the same one sentence, and never a crash', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await page.route(/\/site\/outbox$/, (r) => r.fulfill({ status: 200, json: [{ id: 1, form: null }] }));
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await expect(panel(page)).toContainText('The inbox didn’t load.');
    await expect(live(page).getByRole('heading', { level: 1 })).toBeVisible();   // the site itself is untouched
    expect(own(errors)).toEqual([]);
  });

  test('a list that is on screen stays when a later read fails, with a note and Try again', async ({ page, request }) => {
    test.setTimeout(30_000);
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(3);
    await page.route(/\/site\/outbox$/, (r) => r.fulfill({ status: 500, json: {} }));   // the next poll fails
    await expect(panel(page).locator('.k-notice')).toContainText('The list may be out of date.', { timeout: 15_000 });
    await expect(panel(page).locator('.s-inbox__row')).toHaveCount(3);
    await page.unroute(/\/site\/outbox$/);
    await panel(page).getByRole('button', { name: 'Try again' }).click();
    await expect(panel(page).locator('.k-notice')).toHaveCount(0);
  });

  test('a long message wraps and scrolls inside its row; nothing leaves the panel or the window', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const long = `${'A long, long note about a kitchen. '.repeat(120)}https://example.com/${'a-very-long-address-without-spaces'.repeat(8)}`;
    const r = await request.post(`${MOCK}/site-preview/${TEJO}/__forms/startProject`, { data: { name: 'Rui Nobre With A Very Long Name That Goes On And On', email: 'rui@example.pt', projectType: 'Renovation', message: long } });
    expect(r.status()).toBe(201);
    await open(page, TEJO, '', bar);
    await trigger(page).click();
    const row = panel(page).locator('.s-inbox__row').first();
    await expect(row.locator('.k-versions__when')).toContainText('Rui Nobre With');
    await row.click();
    const fields = panel(page).locator('.s-inbox__fields').first();
    await expect(fields).toBeVisible();
    const m = await page.evaluate(() => {
      const f = document.querySelector<HTMLElement>('.s-inbox__item[data-open] .s-inbox__fields')!, p = document.querySelector<HTMLElement>('.s-inbox .k-versions')!.getBoundingClientRect();
      return { scrolls: f.scrollHeight > f.clientHeight + 1, wide: [...f.querySelectorAll('dd')].some((d) => d.scrollWidth > d.clientWidth + 1), inside: p.left >= 0 && p.right <= innerWidth && p.bottom <= innerHeight, height: f.clientHeight };
    });
    expect(m).toMatchObject({ scrolls: true, wide: false, inside: true });
    expect(m.height).toBeLessThanOrEqual(320);
    // the title and the sender are cut with a tooltip, not wrapped
    expect(await row.locator('.k-versions__when').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(row.locator('.k-versions__when')).toHaveAttribute('data-trunc');
  });

  test('from the keyboard: Enter opens it with no motion on its first row, Esc closes it and gives focus back', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', bar);
    await trigger(page).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).toHaveAttribute('data-instant', '');
    await expect(panel(page).locator('.s-inbox__row').first()).toBeFocused();
    await page.keyboard.press('Enter');   // a row opens
    await expect(panel(page).locator('.s-inbox__row').first()).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(panel(page).locator('.s-inbox__fields').first()).toBeFocused();   // a long message scrolls from the keyboard
    await page.keyboard.press('Tab');
    await expect(panel(page).locator('.s-inbox__row').nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(trigger(page)).toBeFocused();
  });
});

test.describe('"Add images" in the composer', () => {
  // a 1×1 PNG
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const file = (name: string, type = 'image/png', buffer: Buffer = PNG) => ({ name, mimeType: type, buffer });
  const picker = (page: Page) => page.locator('.k-composer input[type="file"]');
  const chips = (page: Page) => page.locator('.k-composer .s-attach');
  const ASSETS = /\/site\/assets$/;
  const assets = async (request: APIRequestContext) => ((await (await request.get(`${MOCK}/projects/${TEJO}/site`)).json()) as { assets: { key: string; label: string }[] }).assets;

  test('a website’s composer offers it, an app’s does not', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(page.getByRole('button', { name: 'Add images' })).toBeVisible();
    await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'LIVE' } });
    await page.goto('/p/harbour');
    await expect(page.locator('.k-composer')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add images' })).toHaveCount(0);
  });

  test('an image is added at once, shown as a chip, goes with the next message and then belongs to the site', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    const before = (await assets(request)).length;
    await picker(page).setInputFiles(file('clinic-front.jpg', 'image/jpeg'));
    await expect(chips(page)).toHaveCount(1);
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('clinic-front.jpg');
    expect(sent.filter((x) => x.method === 'POST' && x.url === `/projects/${TEJO}/site/assets`)).toHaveLength(1);
    expect((await assets(request)).map((a) => a.label)).toContain('clinic front');
    await input(page).fill('Put this photo above the studio’s story');
    await input(page).press('Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${TEJO}/changes`)).toBe(true);
    await expect(chips(page)).toHaveCount(0);   // it went with the message
    expect((await assets(request)).length).toBe(before + 1);   // and stays in the site's images
    expect(errors).toEqual([]);
  });

  test('a removed image: the chip goes, and the upload with it', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    const before = (await assets(request)).length;
    await picker(page).setInputFiles(file('studio-desk.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    expect((await assets(request)).length).toBe(before + 1);
    await page.getByRole('button', { name: 'Remove studio-desk.png' }).click();
    await expect(chips(page)).toHaveCount(0);
    expect(sent.some((x) => x.method === 'DELETE' && /\/site\/assets\/[a-z0-9-]+$/.test(x.url))).toBe(true);
    expect((await assets(request)).length).toBe(before);
  });

  test('too big: never sent, one sentence, nothing else is lost', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Use the big one');
    await picker(page).setInputFiles([file('ok.png'), file('big.png', 'image/png', Buffer.alloc(9 * 1024 * 1024))]);
    await expect(toast(page, 'big.png is over 8 MB.')).toBeVisible();
    await expect(chips(page)).toHaveCount(1);   // the other one went on
    await expect(chips(page).first().locator('.k-chip__text')).toHaveText('ok.png');
    await expect(input(page)).toHaveValue('Use the big one');
    expect(sent.filter((x) => x.url.endsWith('/site/assets'))).toHaveLength(1);
  });

  test('the wrong kind of file: never sent, one sentence', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const sent = posts(page);
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('notes.txt', 'text/plain', Buffer.from('hello')));
    await expect(toast(page, 'notes.txt isn’t a PNG, JPG, WebP, AVIF or SVG image.')).toBeVisible();
    await expect(chips(page)).toHaveCount(0);
    expect(sent.filter((x) => x.url.endsWith('/site/assets'))).toHaveLength(0);
  });

  test('the server answers 500: the chip says it failed, the words stay, and Try again sends it', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, json: { message: 'EIO: write failed' } }) : r.continue()));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('Put it first');
    await picker(page).setInputFiles(file('first.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await expect(toast(page, 'Studio couldn’t save that image. Try again.')).toBeVisible();
    await expect(page.getByText('EIO')).toHaveCount(0);
    await expect(input(page)).toHaveValue('Put it first');
    const n = (await assets(request)).length;
    await page.unroute(ASSETS);
    await page.getByRole('button', { name: 'Try first.png again' }).click();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    expect((await assets(request)).length).toBe(n + 1);
    expect(own(errors)).toEqual([]);
  });

  test('offline: the chip keeps the file and says why; back online, Try again sends it', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.abort('connectionfailed') : r.continue()));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).fill('A new photo for the studio page');
    await picker(page).setInputFiles(file('offline.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'failed');
    await expect(toast(page, 'Studio’s server isn’t answering. Try again when it is back.')).toBeVisible();
    await expect(input(page)).toHaveValue('A new photo for the studio page');
    await page.unroute(ASSETS);
    await page.getByRole('button', { name: 'Try offline.png again' }).click();
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
  });

  test('the API refuses it in its own words (400): the sentence is shown, the chip can be removed', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.route(ASSETS, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'A site can hold 60 images; remove one first' } }) : r.continue()));
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('one-too-many.png'));
    await expect(toast(page, 'A site can hold 60 images; remove one first.')).toBeVisible();
    await page.getByRole('button', { name: 'Remove one-too-many.png' }).click();
    await expect(chips(page)).toHaveCount(0);
  });

  test('a removal that fails leaves the chip: nothing is lost', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('keeps.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'done');
    await page.route(/\/site\/assets\/[a-z0-9-]+$/, (r) => (r.request().method() === 'DELETE' ? r.fulfill({ status: 400, json: { message: 'That image is used on Home. Ask for it to be replaced in the plan first.' } }) : r.continue()));
    await page.getByRole('button', { name: 'Remove keeps.png' }).click();
    await expect(toast(page, 'That image is used on Home: ask for it to be replaced first.')).toBeVisible();
    await expect(chips(page)).toHaveCount(1);
  });

  test('words sent while an image is still being added go after it', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const order: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/(site\/assets|changes)$/.test(r.url())) order.push(r.url().split('/').pop()!); });
    await page.route(ASSETS, async (r) => { if (r.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1200)); await r.continue(); });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await picker(page).setInputFiles(file('slow.png'));
    await expect(chips(page).first()).toHaveAttribute('data-state', 'uploading');
    await input(page).fill('Use this photo on the home page');
    await input(page).press('Enter');
    await expect.poll(() => order, { timeout: 15_000 }).toEqual(['assets', 'changes']);
  });

  test('from the keyboard: Tab reaches "Add images", Enter opens the file chooser', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    const chooser = page.waitForEvent('filechooser');   // listening from the start: the keys are faster than the page's side of it
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await input(page).focus();
    await page.keyboard.press('Tab');
    if (await page.getByRole('button', { name: 'Add images' }).evaluate((el) => el !== document.activeElement)) await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Add images' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect((await chooser).isMultiple()).toBe(true);
  });
});

test.describe('long text and many pages', () => {
  test('a long page name and a long form name are cut with a tooltip in the brief, the map and the sentences', async ({ page, request }) => {
    await scenario(request, MARROW, 'DRAFTING');
    const longTitle = 'Wholesale accounts, trade pricing and delivery terms for independent cafés and restaurants across the south west';
    const brief = (await (await request.get(`${MOCK}/projects/${MARROW}/brief`)).json()) as { data: { pages: { title: string }[] } };
    expect((await request.patch(`${MOCK}/projects/${MARROW}/brief`, { data: { patches: [{ path: 'pages.2.title', value: longTitle }] } })).ok()).toBe(true);
    expect(brief.data.pages[2].title).toBe('Wholesale');
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(node(page, 'wholesale').locator('.s-fm-node__name')).toHaveText(longTitle);
    expect(await node(page, 'wholesale').locator('.s-fm-node__name').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(node(page, 'wholesale').locator('.s-fm-node__name')).toHaveAttribute('data-trunc', '');
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-fm-node')].every((n) => n.scrollWidth <= n.clientWidth + 1))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  });
});

test.describe('many pages', () => {
  test('a site of eleven pages: the map pans instead of squeezing, every page keeps its box, the sentences stay in order', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, MARROW, 'DRAFTING');
    const patches = Array.from({ length: 7 }, (_, i) => ({ path: 'pages.-', value: { key: `extra${i + 1}`, title: `Page number ${i + 1}`, path: `/extra-${i + 1}`, purpose: `The ${i + 1}th extra page`, sections: ['Words'] } }));
    expect((await request.patch(`${MOCK}/projects/${MARROW}/brief`, { data: { patches } })).ok()).toBe(true);
    await open(page, MARROW, '', '.s-brief-doc');
    await expect(page.locator('.s-fm-node')).toHaveCount(11);
    const boxes = await page.locator('.s-fm-node').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
    expect(boxes.every((b) => b.w >= 100)).toBe(true);   // never squeezed below a readable node
    const row = boxes.slice(1).map((b) => b.x);
    expect(row).toEqual([...row].sort((a, b) => a - b));   // the pages stay in the brief's order, left to right
    expect(await page.locator('.s-fm').evaluate((el) => el.hasAttribute('data-pan'))).toBe(true);   // the map pans
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
    await expect(page.locator('.s-brief-doc .k-briefpiece[data-line^="page-"]')).toHaveCount(11);
    expect(errors).toEqual([]);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= 390);

  test('every view of a website fits, and the tabs switch between the conversation and the panel', async ({ page, request }) => {
    const errors = consoleErrors(page);
    for (const [slug, status, panel] of [[NORTH, 'DRAFTING', '.s-brief-panel'], [MARROW, 'SPEC_READY', '.s-plan-map .s-fm-board'], [LUMEN, 'FAILED', '.s-build-map .s-fm-board'], [TEJO, 'LIVE', '.s-live-frame']] as const) {
      await scenario(request, slug, status);
      await page.goto(`/p/${slug}`);
      const tabs = page.locator('.s-tabs .k-seg[aria-label="Show"] .k-seg__item');
      await expect(tabs).toHaveCount(2);
      await tabs.last().click();   // the panel (a drafting or a failed project opens on the conversation)
      await expect(page.locator(panel).first()).toBeVisible();
      expect(await fits(page)).toBe(true);
      await tabs.first().click();   // the conversation
      await expect(page.locator('.s-convo')).toBeVisible();
      await expect(page.locator(panel).first()).toBeHidden();
      expect(await fits(page)).toBe(true);
    }
    expect(errors).toEqual([]);
  });

  test('the preview bar, the Inbox and the composer’s chips fit', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await page.goto(`/p/${TEJO}`);
    await expect(page.locator('.s-live-frame .k-deviceframe__bar')).toBeVisible();
    await page.getByRole('button', { name: /^Inbox/ }).click();
    const box = (await page.getByRole('dialog', { name: 'Inbox' }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await fits(page)).toBe(true);
    await page.keyboard.press('Escape');
    await page.locator('.s-tabs .k-seg[aria-label="Show"] .k-seg__item').first().click();
    await page.locator('.k-composer input[type="file"]').setInputFiles({ name: 'a-photograph-with-a-very-long-file-name-that-keeps-going-and-going.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await expect(page.locator('.k-composer .s-attach')).toHaveCount(1);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.k-composer, .k-composer__chips, .s-attach')].every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  });
});

test.describe('keyboard only', () => {
  test('⌘↵ approves the brief, then the plan, from the composer, and ⌘K opens the views', async ({ page, request }) => {
    test.setTimeout(30_000);
    await scenario(request, MARROW, 'DRAFTING');
    const sent = posts(page);
    await open(page, MARROW, '', '.s-brief-doc');
    await input(page).focus();
    await expect(page.locator('.k-composer__hint')).toContainText('to approve');
    await page.keyboard.press('Control+Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/brief/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'plan' });
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toBeVisible();
    await input(page).focus();
    await page.keyboard.press('Control+Enter');
    await expect.poll(() => sent.some((x) => x.url === `/projects/${MARROW}/spec/approve`)).toBe(true);
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
  });

  test('the map’s pages and forms are buttons a keyboard reaches, and they light what they hold', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(node(page, 'home')).toHaveAttribute('data-state', 'planned');   // the plan has been drawn
    await rec(page, 'newsletter').focus();
    await expect(node(page, 'home')).toHaveClass(/is-lit/);   // the newsletter form is in the home page's last section
    await expect(node(page, 'wholesale')).not.toHaveClass(/is-lit/);
    await node(page, 'visit').focus();
    await expect(node(page, 'visit')).toHaveClass(/is-lit/);
    await expect(page.locator('.s-fm-board')).toHaveAttribute('data-lit', '');
  });

  test('the view and the panel are reachable in order: Tab from the top bar to the panel', async ({ page, request }) => {
    await scenario(request, TEJO, 'LIVE');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await viewBtn(page, 'Plan').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => params(page)).toEqual({ view: 'plan' });
    await expect(page.locator('.s-plan-map .s-fm-board')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('option', { name: 'Open the site' })).toBeVisible();
    await page.keyboard.type('Open the site');
    await page.keyboard.press('Enter');
    await expect.poll(() => params(page)).toEqual({ view: 'app' });
  });
});

test.describe('screenshots', () => {
  /** Nothing in the map's pieces or the thread runs past its edge. */
  const fits = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s-fm-node, .s-fm-rec, .s-thread .k-approval, .s-thread .k-steps, .k-topbar, .s-plan-head, .s-build-head')].every((el) => el.scrollWidth <= el.clientWidth + 1));
  const plan = async (page: Page, request: APIRequestContext) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await settled(page);
  };

  test('plan', async ({ page, request, artifact }) => {
    await plan(page, request);
    await shot(page, 'site-plan');
    await artifact('site-plan');
    expect(await fits(page)).toBe(true);
  });

  for (const [w, h] of [[1280, 800], [1100, 760]]) {
    test(`plan at ${w}`, async ({ page, request, artifact }) => {
      await page.setViewportSize({ width: w, height: h });
      await plan(page, request);
      await shot(page, `site-plan-${w}`);
      await artifact('site-plan', { as: `site-plan-${w}` });
      expect(await fits(page)).toBe(true);
    });
  }

  test('plan, light', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await plan(page, request);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await shot(page, 'site-plan-light');
    await artifact('site-plan', { theme: 'light', as: 'site-plan-light' });
    expect(await fits(page)).toBe(true);
  });

  test('plan, Technical', async ({ page, request, artifact }) => {
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await plan(page, request);
    await shot(page, 'site-plan-technical');
    await artifact('site-plan', { view: 'technical', as: 'site-plan-technical' });
    expect(await fits(page)).toBe(true);
  });

  test('brief', async ({ page, request, artifact }) => {
    await scenario(request, NORTH, 'DRAFTING');
    await open(page, NORTH, '', '.s-brief-doc');
    await expect(page.locator('.k-question')).toBeVisible();
    await expect(node(page, 'home')).toBeVisible();
    await settled(page);
    await shot(page, 'site-brief');
    await artifact('interview-v2');
    expect(await fits(page)).toBe(true);
  });

  test('build', async ({ page, request, artifact }) => {
    await scenario(request, LUMEN, 'BUILDING', { at: 17.5 });
    await open(page, LUMEN);
    await expect(thread(page).locator('ol[aria-label="Build steps"] .k-step')).toHaveCount(8);
    await expect(page.locator('.s-fm-node[data-state="firing"]')).toHaveCount(1);
    await shot(page, 'site-build');
    await artifact('building', { query: 'at=0.4', as: 'site-build' });
    expect(await fits(page)).toBe(true);
  });

  test('build that needs help', async ({ page, request, artifact }) => {
    await scenario(request, LUMEN, 'FAILED');
    await open(page, LUMEN);
    await expect(page.getByRole('group', { name: 'The build didn’t finish' })).toBeVisible();
    await settled(page);
    await shot(page, 'site-build-failed');
    await artifact('needs-help', { as: 'site-build-failed' });
    expect(await fits(page)).toBe(true);
  });

  test('site, live', async ({ page, request, artifact }) => {
    await scenario(request, TEJO, 'LIVE', { changes: true });
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await expect(live(page).getByRole('heading', { level: 1 })).toBeVisible();
    await settled(page);
    await shot(page, 'site-live');
    await artifact('live', { as: 'site-live' });
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.k-deviceframe__bar, .s-thread .k-change, .k-topbar')].every((el) => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  });

  test('site, asleep', async ({ page, request, artifact }) => {
    await scenario(request, TEJO, 'STOPPED');
    await open(page, TEJO, '', '.s-live-frame .k-deviceframe__bar');
    await settled(page);
    await shot(page, 'site-asleep');
    await artifact('asleep', { as: 'site-asleep' });
  });
});

test.describe('Technical', () => {
  test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('studio.view', 'technical')); });

  test('Plan: routes in mono, the counts in routes, each step’s tool, the plan’s version in the card', async ({ page, request }) => {
    await scenario(request, MARROW, 'SPEC_READY');
    await open(page, MARROW);
    await expect(page.locator('html')).toHaveAttribute('data-view', 'technical');
    await expect(page.locator('.s-plan-counts')).toHaveText('4 routes · 12 sections · 2 forms');
    await expect(node(page, 'wholesale').locator('.s-fm-node__name')).toHaveText('/wholesale');
    await expect(rec(page, 'wholesale').locator('.s-fm-rec__name')).toHaveText('wholesale');
    await expect(steps(page).first().locator('.k-step__detail')).toContainText('write_pages');
    await expect(page.getByRole('group', { name: 'The plan is ready' })).toContainText('plan v1 · 4 pages · 12 sections · 2 forms');
    await expect(page.locator('.s-plan-spec')).toHaveCount(0);   // a website's plan is the map: no file to open
  });

  test('Build: the four checks and the log beside the map', async ({ page, request }) => {
    await scenario(request, LUMEN, 'LIVE');
    await open(page, LUMEN, '?view=build');
    const checks = page.locator('.k-checklist__item');
    await expect(checks).toHaveCount(4);
    await expect(checks.locator('.k-checklist__name .k-checklist__tech')).toHaveText(['Types', 'Production build', 'Pages', 'Forms']);
    for (const i of [0, 1, 2, 3]) await expect(checks.nth(i)).toHaveAttribute('data-state', 'passed');
    const log = page.locator('.k-log');
    await expect(log.locator('.k-log__line').filter({ hasText: 'types: ok' })).toHaveCount(1);
    await expect(log.locator('.k-log__line').filter({ hasText: 'Writing /stories' })).toHaveCount(1);
    await expect(log.locator('.k-log__phase')).not.toHaveCount(0);
    await expect(page.locator('.s-build-counts')).toContainText('4 routes');
  });

  test('Build that failed: the checks that did not pass say so, and the log has the error', async ({ page, request }) => {
    await scenario(request, LUMEN, 'FAILED');
    await open(page, LUMEN);
    await expect(page.locator('.k-checklist__item[data-state="waiting"]')).toHaveCount(4);   // it stopped before the checks
    await expect(page.locator('.k-log__line[data-level="error"]')).not.toHaveCount(0);
    await expect(page.locator('.k-err__raw')).toHaveAttribute('data-open', '');   // the details are open in Technical
  });
});
