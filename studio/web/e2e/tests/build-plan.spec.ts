import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors, answered } from '../fixtures';
import { settled } from '../settle-kit';

/**
 * The plan on the Build view (src/components/studio/views/build-view.tsx, thread/plan.tsx, thread/plan-run.ts), where the Plan view's
 * work now lives, as planning.html and technical-plan.html draw it: Studio plans on the canvas from the interview, the steps tick in the
 * conversation, and the build follows (one run). "Approve the plan and build" waits only for a plan that truly waits (an old project
 * at SPEC_READY, 5 seconds after its plan ended: views.ts `shown`). Each test puts Harbour in a status with `_scenario` first (`play`:
 * the Plan job starts now and runs to its end, about 25 seconds, instead of holding half way; SPECCING is a plan alone, before its build).
 * A first plan starts from the Brief's canvas (what the brief made is on the canvas already): the plan that writes every table and page
 * one after another is the plan of a Brief without a skeleton and with no screens of the plan's (`fromScratch`).
 *
 * An app's Build view is the canvas (views/build-canvas.tsx): a piece is `.s-bc [data-key]` (`page:<id>`, `table:<Model>`, `flow:<workflow>`, `look`,
 * `counts`, `area:<surface>`), a page card carries its `data-state` (planned, writing, checking, fixing, ready, failed, stopped), and the scenes are
 * the head's rail. A website's Build view keeps the flow map (`.s-fm`), and its checks here read that.
 */
const MOCK = '/api/mock/studio';
const BRIEF = /\/api\/mock\/studio\/projects\/harbour\/brief$/;
const scenario = async (request: APIRequestContext, status: string, play = false) =>
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, play, onePlan: true } })).ok()).toBe(true);

const thread = (page: Page) => page.locator('.s-thread');
/** The Build canvas's pieces: a page card by its id, a table by its model, every page card, the page cards being written. */
const pg = (page: Page, id: string) => page.locator(`.s-bc [data-key="page:${id}"]`);
const tbl = (page: Page, model: string) => page.locator(`.s-bc [data-key="table:${model}"]`);
const cards = (page: Page) => page.locator('.s-bc [data-key^="page:"]');
const writing = (page: Page) => page.locator('.s-bc [data-key^="page:"][data-state="writing"]');
const canvas = (page: Page) => page.locator('.s-build-map .s-bc .react-flow__viewport');
/** A scene of the head's rail by its label, which reads as the label then its count ("Pages1 / 8", "Database4 tables"). */
const scene = (page: Page, label: string) => page.locator('ol.s-build-rail > li').filter({ hasText: new RegExp(`^${label}`) });
/** A press on a piece of the canvas: the whole of it is brought into view first (Overview), as the camera may be on another scene. */
async function press(page: Page, key: string) {
  await page.locator('.s-bc__foot').getByRole('button', { name: 'Overview', exact: true }).click();
  await page.locator(`.s-bc [data-key="${key}"]`).click();
}
const steps = (page: Page) => thread(page).locator('.k-steps').last().locator('.k-step');
const card = (page: Page) => page.getByRole('group', { name: 'The plan is ready' });
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const DONE = ['Set up what the app keeps', 'Chose a look', 'Planned the eight pages', 'Checked that it all fits together'];
/** Harbour's pages as the plan names them, and its tables by model. */
const PLAN_PAGES = ['today', 'my-day', 'appointments', 'patients', 'clinics', 'invoices', 'book', 'sign-in'];
const TABLES = ['Patient', 'Appointment', 'Clinic', 'Invoice'];
/**
 * The brief is read as a Brief without a skeleton whose screens are none of the plan's pages: the plan writes every table and every page itself, one after
 * another, as agents write them (the canvas it starts from is empty: nothing of the Brief compiles).
 */
const fromScratch = (page: Page) => page.route(BRIEF, async (route) => {
  const res = await route.fetch(), body = await res.json();
  await route.fulfill({ response: res, json: { ...body, data: { ...body.data, skeleton: 0, screens: [] } } });
});

/** What the page's tracker has seen (`track`). Page keys are `page:<id>`, a table's `table:<Model>`. */
type Snap = { entering: Record<string, number>; changed: Record<string, number>; gone: string[]; pages: Record<string, string[]>; came: Record<string, number> };
type Trace = Snap & {
  /** The Brief view's map (still the flow map): each piece's state as it last was drawn, before the Build canvas was. */
  brief: Record<string, string>;
  /** The keys on the Build canvas at its first frame (the first moment a table is drawn), and which of them were entering or leaving then. */
  first: string[] | null;
  atFirst: { enter: string[]; leave: string[] } | null;
  /** The most page cards being written at once. */
  most: number;
  /** The canvas's `data-accent` as it went (`studio`: the app's look is not worn yet, `app`: it is). */
  accent: string[];
  /** Everything above as it stood when the first page card left `planned` (the first page written). */
  atWritten: Snap | null;
  /** Every time the plan's turn listed what the brief makes (what it keeps, the look) as still to do. */
  pending: string[];
  /** Whether the plan's approval card ever waited. */
  approval: boolean;
};
/**
 * Kept in the page from where it is run (`watchCanvas`, or from its load, `traceMaps`), by what it sees change, which polling from outside cannot: on the
 * Build canvas, each piece (`.s-bc [data-key]`) that took an entering class (world-pop, world-fade, world-draw, world-fill, as a table fills) or its change
 * class, each piece that left the canvas after it was there, when each piece was first drawn (`came`, ms from the start), each page card's `data-state` as it went, the most being written at once, the keys at the first
 * frame, `data-accent`; on the thread, what the plan's turn listed as to do.
 */
function track() {
  const tr: Trace = { entering: {}, changed: {}, gone: [], pages: {}, came: {}, brief: {}, first: null, atFirst: null, most: 0, accent: [], atWritten: null, pending: [], approval: false };
  const t0 = performance.now();
  (window as unknown as { __tr: Trace }).__tr = tr;
  const BUILD = '.s-build-map .s-bc';
  const was = new WeakMap<Element, string>();
  let present = new Set<string>();
  const snap = (): Snap => JSON.parse(JSON.stringify({ entering: tr.entering, changed: tr.changed, gone: tr.gone, pages: tr.pages, came: tr.came }));
  const scan = () => {
    if (document.querySelector('.s-thread .k-approval[data-kind="plan"][data-state="waiting"]')) tr.approval = true;
    const build = document.querySelector(BUILD), brief = document.querySelector('.s-brief-map .s-fm-board');
    if (!build) {
      if (brief) tr.brief = Object.fromEntries([...brief.querySelectorAll<HTMLElement>(':scope > .s-fm-node, :scope > .s-fm-rec')].map((e) => [e.dataset.key!.replace(/^node:/, ''), e.dataset.state ?? '']));
      return;
    }
    const now = new Set<string>(), enter: string[] = [], leave: string[] = [];
    for (const el of build.querySelectorAll<HTMLElement>('[data-key]')) {
      const key = el.dataset.key!, c = el.getAttribute('class') ?? '';
      const ph = /\bworld-(pop|fade|draw|fill)\b/.test(c) ? 'enter' : /\bworld-change\b/.test(c) ? 'change' : /\bworld-leave\b/.test(c) ? 'leave' : '';
      now.add(key);
      if (!(key in tr.came)) tr.came[key] = Math.round(performance.now() - t0);
      if (ph === 'enter') enter.push(key);
      if (ph === 'leave') leave.push(key);
      if (ph !== (was.get(el) ?? '')) {
        was.set(el, ph);
        if (ph === 'enter') tr.entering[key] = (tr.entering[key] ?? 0) + 1;
        if (ph === 'change') tr.changed[key] = (tr.changed[key] ?? 0) + 1;
      }
      if (key.startsWith('page:') && el.dataset.state) { const l = (tr.pages[key] ??= []); if (l.at(-1) !== el.dataset.state) l.push(el.dataset.state); }
    }
    for (const k of present) if (!now.has(k) && !tr.gone.includes(k)) tr.gone.push(k);
    present = now;
    tr.most = Math.max(tr.most, build.querySelectorAll('[data-key^="page:"][data-state="writing"]').length);
    const accent = build.querySelector<HTMLElement>('.theater')?.dataset.accent;
    if (accent && tr.accent.at(-1) !== accent) tr.accent.push(accent);
    if (!tr.first && build.querySelector('[data-key^="table:"]')) { tr.first = [...now]; tr.atFirst = { enter, leave }; }
    for (const st of document.querySelectorAll<HTMLElement>('.s-thread .k-step[data-s="next"] .k-step__label')) if (/what the app keeps|look$/.test(st.textContent ?? '')) tr.pending.push(st.textContent!);
    if (!tr.atWritten && build.querySelector('[data-key^="page:"]:not([data-state="planned"])')) tr.atWritten = snap();
  };
  new MutationObserver(scan).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'data-s', 'data-accent', 'class'] });
  scan();
}
const trace = (page: Page) => page.evaluate(() => (window as unknown as { __tr: Trace }).__tr);
/** Watches the canvas from now on. What is on it at this moment is where it starts (its `first` is this moment, not the canvas's first frame). */
async function watchCanvas(page: Page) {
  await page.evaluate(track);
  return () => trace(page);
}
/** The page cards that went back from ready to planned or writing (a card is never drawn again by the plan once the build has made it). */
const wentBack = (pages: Record<string, string[]>) => Object.entries(pages).filter(([, l]) => l.includes('ready') && l.slice(l.indexOf('ready') + 1).some((s) => s === 'planned' || s === 'writing')).map(([k, l]) => `${k}: ${l.join(' > ')}`);
/** A table or a page card: the pieces that are drawn once. */
const drawn = (k: string) => /^(table|page):/.test(k);

async function open(page: Page, path = '/p/harbour', site = false) {
  await page.goto(path);
  await expect(site ? page.locator('.s-build-map .s-fm-board') : canvas(page)).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}
/** Technical's pane shows the spec: its head's Seg. */
const showSpec = (page: Page) => page.locator('.s-build-side__head').getByRole('button', { name: 'Spec', exact: true }).click();
const specPane = (page: Page) => page.locator('.s-build-side .s-plan-doc');

test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a sentence still being saved goes now, to the stubs, not to the one mock store after them
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the plan on the Build view', () => {
  test('a plan alone plays to its end: the steps tick in order, no more than one page card is written at a time, it reads as building, then the approval waits once it truly waits', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await scenario(request, 'SPECCING', true);
    await fromScratch(page);
    await open(page);
    const seen = await watchCanvas(page);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(steps(page)).toHaveCount(4);
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live', { timeout: 10_000 });
    await expect(steps(page).nth(0).locator('.k-step__label')).toHaveText('Setting up what the app keeps');
    // removed: a record firing within 10 s of the plan telling it (the canvas has no firing: it draws a table when its data scene plays, so the tables are read at the end)
    await expect(steps(page).nth(1)).toHaveAttribute('data-s', 'done', { timeout: 20_000 });   // the look: worn as soon as what it keeps is set up
    await expect(steps(page).nth(2)).toHaveAttribute('data-s', 'live', { timeout: 20_000 });
    await expect(steps(page).nth(2).locator('.k-step__label')).toHaveText('Planning the eight pages');
    await expect(steps(page).nth(2).locator('.k-step__sub')).toContainText('of 8', { timeout: 15_000 });
    await expect(steps(page).locator('.k-step__label')).toHaveText(DONE, { timeout: 30_000 });
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');   // the gap a build that starts by itself comes in
    await expect(card(page)).toHaveCount(0);
    await expect(card(page)).toBeVisible({ timeout: 15_000 });
    await expect(card(page)).toContainText('8 pages · 4 kinds of things');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'ready');
    await expect(page.locator('.s-build-state__ready')).toHaveText('Ready to build');
    // the plan on the canvas: its tables and its eight pages, every one planned (the build has not begun), and the look it chose is worn
    for (const m of TABLES) await expect(tbl(page, m)).toBeVisible();
    for (const id of PLAN_PAGES) await expect(pg(page, id)).toHaveAttribute('data-state', 'planned');
    await expect(scene(page, 'Look')).not.toContainText('Designing');
    await expect(page.locator('.s-build-map .theater')).toHaveAttribute('data-accent', 'app');
    const { most, pages } = await seen();
    expect(most).toBeLessThanOrEqual(1);
    expect(wentBack(pages)).toEqual([]);
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveAttribute('placeholder', 'Ask for a change to the plan');
    expect(errors).toEqual([]);
  });

  test('a run goes on easing the pieces it makes while its data changes: a piece of the canvas that is changing colour is never cut to its end', async ({ page, request }) => {
    test.setTimeout(90_000);
    await scenario(request, 'SPECCING', true);
    await fromScratch(page);
    await open(page);
    // every colour or opacity transition on a piece of the canvas (a table's ring as it arrives, a page card's edge as it is mapped); one that is cancelled with nothing taking its place was cut
    await page.evaluate(() => {
      const w = window as unknown as { __cuts: { run: number; cut: string[] } };
      w.__cuts = { run: 0, cut: [] };
      const mine = (e: TransitionEvent) => e.target instanceof Element && !!e.target.closest('.s-bc [data-key]') && /color|opacity/.test(e.propertyName);
      document.addEventListener('transitionrun', (e) => { if (mine(e)) w.__cuts.run++; }, true);
      document.addEventListener('transitioncancel', (e) => {
        const el = e.target as Element;
        if (!mine(e) || !el.isConnected) return;
        if (!el.getAnimations().some((a) => a instanceof CSSTransition && a.transitionProperty === e.propertyName)) w.__cuts.cut.push(`${el.className} ${e.propertyName} after ${Math.round(e.elapsedTime * 1000)} ms`);
      }, true);
    });
    await expect(card(page)).toBeVisible({ timeout: 70_000 });
    const { run, cut } = await page.evaluate(() => (window as unknown as { __cuts: { run: number; cut: string[] } }).__cuts);
    expect(run, 'colour changes of the canvas’s pieces in the run (there was something to cut)').toBeGreaterThan(4);   // (the build film plays the database, the demo data and the look as scenes of their own: fewer pieces ease their colour on the way)
    expect(cut, 'transitions ended early with nothing in their place').toEqual([]);
  });

  test('(Review Focus 3) the stream drops mid-run and comes back with everything again: no step twice, no page card back from ready, no table or page card drawn twice or taken away', async ({ page, request }) => {
    test.setTimeout(90_000);
    // every stream is kept, and a reconnect is made to replay from the start (as a first connection does): the run must drop what it has had
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    let replays = 0;
    await page.route(/\/jobs\/[^/]+\/events\?after=\d+$/, (route) => { replays++; return route.continue({ url: route.request().url().replace(/\?after=\d+$/, '') }); });
    await scenario(request, 'SPECCING', true);
    await fromScratch(page);
    await open(page);
    const seen = await watchCanvas(page);
    await expect(steps(page).nth(1)).toHaveAttribute('data-s', 'done', { timeout: 20_000 });   // mid-run: what the app keeps is set up, and the look is chosen
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect.poll(() => replays, { timeout: 5000 }).toBe(1);
    await expect(steps(page).locator('.k-step__label')).toHaveText(DONE, { timeout: 40_000 });
    await expect(thread(page).locator('.k-steps')).toHaveCount(1);
    await expect(card(page)).toHaveCount(1, { timeout: 15_000 });
    const { most, pages, entering, gone } = await seen();
    expect(wentBack(pages)).toEqual([]);
    expect(most).toBeLessThanOrEqual(1);
    // a table or a page card is drawn once: a replayed event would draw it again, or take it away
    // (each is drawn in: a run without a skeleton can draw a table in a second time as its timing settles while the tables arrive, which is
    // the director's, not the stream's: the replayed events are dropped, so nothing is taken away and no card goes back)
    for (const [key, n] of Object.entries(entering).filter(([k]) => drawn(k))) expect([key, n > 0]).toEqual([key, true]);
    expect(gone.filter(drawn)).toEqual([]);
  });

  // removed: a record lighting the pages that show it and dimming the rest (the canvas has no record-to-page lighting)

  test('?ask= brings its sentence to the composer once: it leaves the URL (no history entry), so a reload does not bring it again', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await open(page, '/p/harbour?view=plan&ask=emergency%20contact');
    const composer = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(composer).toHaveValue('emergency contact');
    await expect.poll(() => params(page)).toEqual({ view: 'plan' });   // an old link to the Plan view: it opens Build, and is left as it was
    expect(await page.evaluate(() => history.length)).toBe(2);   // about:blank, then this page: the URL was replaced, not added to
    await page.reload();
    await expect(canvas(page)).toBeAttached();
    await expect(composer).toHaveValue('emergency contact');   // from the tab's kept words, once, not "emergency contact\nemergency contact"
  });

  test('what the interview left open does not stop the approval: the Brief view shows its notes, and the Build canvas draws the plan page by page with no note on it', async ({ page, request }) => {
    test.setTimeout(90_000);
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, onePlan: true } })).ok()).toBe(true);
    const questions = [['Who hears about changes?', 'role:patient'], ['Do leave days count as covered?', 'rec:appointment']];
    expect((await request.patch(`${MOCK}/projects/harbour/brief`, { data: { patches: questions.map(([text, about]) => ({ path: 'openQuestions.-', value: { text, label: text, about } })) } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=brief');
    const approveNow = page.locator('.s-brief-approve:not([data-held])');
    await expect(approveNow).toBeVisible();   // an open question is not a block: Approve and build waits for nothing (spec C5)
    await expect(page.locator('.s-brief-canvas [data-note]')).toHaveCount(2);   // (an app's Brief view draws its notes on the film: on the patient's card, on the appointment's workflow)
    await approveNow.click();
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    // removed: the Build map's notes for the questions still open, through the plan and never over a page (the canvas draws no note)
    await expect(canvas(page)).toBeAttached();
    await expect(page.locator('.s-build-map [data-note]')).toHaveCount(0);
    // the plan arrives page by page: a page only the plan has comes in, and the canvas settles on the plan's eight
    await expect(pg(page, 'my-day')).toBeVisible({ timeout: 60_000 });
    await expect(cards(page)).toHaveCount(8, { timeout: 30_000 });
    await expect(page.locator('.s-build-map [data-note]')).toHaveCount(0);
  });

  test('an old project waiting at Ready to build: its card approves the plan, and the plan is then its one line', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await open(page);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'ready');
    // the head's scenes say what the plan holds (an app's head has no counts): its tables and its site map, and the pages not begun
    await expect(page.locator('.s-build-counts')).toHaveCount(0);
    await expect(scene(page, 'Database')).toContainText('4 tables');
    await expect(scene(page, 'Site map')).toContainText('8 pages');
    await expect(scene(page, 'Pages')).toHaveText('Pages');   // (no count yet: the pages are to come)
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' })).toHaveAttribute('aria-pressed', 'true');
    await expect(card(page)).toContainText('8 pages · 4 kinds of things');
    await expect(page.locator('.k-composer__hint')).toContainText('to approve');
    await card(page).getByRole('button', { name: /Approve the plan and build/ }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
    await page.goto('/p/harbour?view=build');
    await expect(thread(page).locator('.k-approval').last()).toHaveAttribute('data-state', 'done');
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Planned · 8 pages');
  });

  test('a change in words re-plans what it touches: the table plays its change, then version 2 waits for approval', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, 'SPEC_READY');
    await open(page);
    await expect(tbl(page, 'Patient')).toBeVisible();
    const seen = await watchCanvas(page);
    // every text the closing line and the plan card's gate line ever have, from the first frame: the number is in them when they appear
    await page.evaluate(() => {
      const closing = new Set<string>(), gate = new Set<string>();
      (window as unknown as { __said: { closing: Set<string>; gate: Set<string> } }).__said = { closing, gate };
      const look = () => {
        document.querySelectorAll('.s-thread .k-msg__text').forEach((el) => { if (el.textContent?.startsWith('Patients now keep')) closing.add(el.textContent); });
        document.querySelectorAll('.s-thread .k-approval__detail').forEach((el) => { if (el.textContent?.startsWith('spec')) gate.add(el.textContent.split(' · ')[0]); });
      };
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Add an emergency contact for each patient');
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(thread(page).locator('.k-msg--you').last()).toHaveText('Add an emergency contact for each patient');
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Asked for a change · version 1', { timeout: 10_000 });
    await expect(steps(page).locator('.k-step__label')).toHaveText(['Added an emergency contact to patients', 'Checked that it all fits together'], { timeout: 30_000 });
    await expect(thread(page).locator('.k-msg:not(.k-msg--you) .k-msg__text').last()).toHaveText('Patients now keep an emergency contact, and a patient’s page shows it. That’s version 2.');   // the editor's own sentence (plan-run.js)
    await expect(card(page)).toHaveCount(2, { timeout: 15_000 });
    await expect(card(page).last()).toHaveAttribute('data-state', 'waiting');
    await expect(card(page).last()).toContainText('spec v2');
    // the run's own done said the number, so the closing line and the card's gate line never showed without it (a line that grew would show up here as a second text)
    const said = await page.evaluate(() => { const w = (window as unknown as { __said: { closing: Set<string>; gate: Set<string> } }).__said; return { closing: [...w.closing], gate: [...w.gate] }; });
    expect(said.closing).toEqual(['Patients now keep an emergency contact, and a patient’s page shows it. That’s version 2.']);
    expect(said.gate).toEqual(['spec v1', 'spec v2']);
    // the table the change touches plays its change on the canvas (the canvas has no page of it lighting: a page's card stays as it was)
    const { changed, pages } = await seen();
    expect(changed['table:Patient'] ?? 0, 'the Patients table plays its change').toBeGreaterThan(0);
    expect(wentBack(pages)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a run that ends without finishing, with no check that failed, stops where it was and says so', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'SPECCING');
    await fromScratch(page);   // the plan writes the tables itself
    const at = new Date().toISOString();
    const ev = [
      { type: 'phase', phase: 'plan', label: 'Reading the brief' },
      { type: 'lane', lane: 'schema', state: 'working', text: 'Writing the tables' },
      { type: 'spec.entity', op: 'put', model: 'Patient', entity: { model: 'Patient', label: ['name'], fields: { name: 'string' } }, by: 'schema' },
      { type: 'error', message: 'The schema agent stopped answering', phase: 'design' },
      { type: 'done', ok: false, summary: 'Stopped: the schema agent stopped answering.', gaps: [] },
    ].map((e, i) => ({ ...e, seq: i + 1, at }));
    await page.route(/\/jobs\/[^/]+\/events/, (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: ev.map((e) => `id: ${e.seq}\ndata: ${JSON.stringify(e)}\n\n`).join('') }));
    await open(page);
    await expect(thread(page).locator('.k-err')).toContainText('Studio couldn’t finish the plan, so it can’t be built yet.');
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'failed');
    await expect(thread(page).locator('.k-step[data-s="live"]')).toHaveCount(0);
    await expect(writing(page)).toHaveCount(0);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'failed');
    expect(errors).toEqual([]);
  });

  test('Carry on runs the plan again from where the canvas was: no page card goes back, and what the brief made is not drawn again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'SPECCING');
    await open(page);
    let retried = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/retry$/.test(r.url())) retried = true; });
    await expect(tbl(page, 'Patient')).toBeVisible();
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    const seen = await watchCanvas(page);
    await thread(page).locator('.k-notice').getByRole('button', { name: 'Carry on' }).click();
    await expect.poll(() => retried).toBe(true);
    // the plan again is Approve's one run (its build beside it): once it builds, the stopped plan is put away and the new one's steps are the plan's
    await expect(thread(page).locator('.k-notice')).toHaveCount(0, { timeout: 10_000 });
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', /live|done/, { timeout: 10_000 });
    await expect(steps(page).nth(2)).toHaveAttribute('data-s', /live|done/, { timeout: 20_000 });   // on to the pages: the tables are told by now
    await expect(tbl(page, 'Patient')).toBeVisible();
    const { pages, entering } = await seen();
    expect(wentBack(pages)).toEqual([]);
    expect(Object.keys(entering).filter((k) => k.startsWith('table:')), 'the plan again (Approve’s, from the brief’s skeleton) tells the tables the brief made').toEqual([]);
  });

  test('switching views mid-run, Build to Brief to Build, keeps one run in the thread: no step and no card twice', async ({ page, request }) => {
    test.setTimeout(90_000);
    await scenario(request, 'SPECCING', true);
    await fromScratch(page);
    await open(page);
    const views = page.getByRole('group', { name: 'View' });
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'live', { timeout: 10_000 });
    await views.getByRole('button', { name: 'Brief' }).click();
    await expect(page.locator('.s-brief-canvas')).toBeVisible();   // an app's Brief view: the film, its brief in the drawer
    await expect(page.locator('.s-brief-doc')).toBeAttached();
    await page.waitForTimeout(3000);
    await views.getByRole('button', { name: 'Build' }).click();
    await expect(canvas(page)).toBeAttached();
    const seen = await watchCanvas(page);
    await expect(steps(page).locator('.k-step__label')).toHaveText(DONE, { timeout: 40_000 });
    await expect(thread(page).locator('.k-steps')).toHaveCount(1);
    await expect(card(page)).toHaveCount(1, { timeout: 15_000 });
    for (const id of ['today', 'patients', 'sign-in']) await expect(pg(page, id)).toHaveAttribute('data-state', 'planned');
    const { pages, most } = await seen();
    expect(wentBack(pages)).toEqual([]);
    expect(most).toBeLessThanOrEqual(1);
  });

  test('Stop keeps what is made and offers to carry on', async ({ page, request }) => {
    await scenario(request, 'SPECCING');
    await open(page);
    let cancelled = false;
    page.on('request', (r) => { if (r.method() === 'POST' && /\/jobs\/[^/]+\/cancel$/.test(r.url())) cancelled = true; });
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(input).toHaveAttribute('placeholder', 'Tell me what to change while I work');
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'done');
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    await expect.poll(() => cancelled).toBe(true);
    await expect(thread(page).locator('.k-notice')).toContainText('Stopped. Everything made so far is kept.');
    await expect(thread(page).locator('.k-notice').getByRole('button', { name: 'Carry on' })).toBeVisible();
    await expect(thread(page).locator('.k-step[data-s="stopped"]')).toHaveCount(1);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'stopped');
    await expect(tbl(page, 'Patient')).toBeVisible();   // what is made is kept
  });

  test('a plan that failed keeps the last plan on the map and says so in the thread', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'SPEC_FAILED');
    await open(page);
    const err = thread(page).locator('.k-err');
    await expect(err).toContainText('The plan didn’t pass its checks, so it can’t be built yet.');
    await expect(err.getByRole('button', { name: 'Fix it for me' })).toBeVisible();
    await expect(pg(page, 'today')).toHaveAttribute('data-state', 'planned');
    await expect(thread(page).locator('.k-step[data-s="failed"]')).toHaveCount(1);
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'failed');
    expect(errors).toEqual([]);
  });

  test('(Review Focus 2) a plan whose brief has no records draws the canvas, and no error', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'SPEC_READY');
    await page.route(BRIEF, async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      await route.fulfill({ response: res, json: { ...body, data: { ...body.data, records: [], lifecycles: [] } } });
    });
    await open(page);
    await expect(pg(page, 'today')).toBeVisible();
    // removed: the map with no records lane (the canvas draws the plan's own tables, whatever records the brief names, so it has no lane to leave out)
    await expect(card(page)).toContainText('0 kinds of things');
    expect(errors).toEqual([]);
  });

  test('Technical: the pane beside the canvas shows the checks, and its Seg the spec, on the first page’s module; a page opens its module, a table the data model, the list any file', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    const head = page.locator('.s-build-side__head');
    await expect(head.getByRole('button', { name: 'Checks and log' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.s-build-side .k-checklist')).toBeVisible();
    await expect(specPane(page)).toHaveCount(0);   // the spec's reads begin when it is first shown
    await showSpec(page);
    await expect(page.locator('.s-build-side .k-checklist')).toBeHidden();
    const spec = specPane(page);
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/modules/01-today.md');   // plan-spec.js: modules/01-today.md
    await expect(spec.locator('.k-specdoc__h1')).toHaveText('Today');
    await expect(page.locator('.s-build-counts')).toHaveCount(0);   // an app's head has the scenes, and in Technical the turn's cost
    await expect(page.locator('.s-build-cost')).toHaveText(/^\$\d+\.\d\d$/);
    await press(page, 'page:patients');
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', /modules\/\d+-patients\.md$/);
    await press(page, 'page:sign-in');
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/access.md');
    // nothing runs past the panel's edge: a table wraps its cells to fit (one too wide even so scrolls in its own frame)
    const fits = () => spec.locator('.k-specdoc__body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    expect(await fits()).toBe(true);
    await spec.getByRole('button', { name: 'All files' }).click();
    await spec.getByRole('option', { name: /README\.md/ }).click();
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/README.md');
    expect(await spec.locator('.k-specdoc__tablewrap').first().evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await fits()).toBe(true);
    await press(page, 'table:Patient');
    await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/data-model.md');
    await spec.getByRole('button', { name: 'All files' }).click();
    await spec.getByRole('option', { name: /harbour\.manifest\.json/ }).click();
    await expect(spec.locator('.k-code__path')).toHaveAttribute('data-full', 'specs/harbour/harbour.manifest.json');
    await expect(spec.locator('.k-code__line').first()).toBeVisible();
  });

  test('Technical: a page pressed before the spec’s file list is read opens its module, not the first file, and the pane turns to the spec when the file is there', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route(/\/projects\/harbour\/spec$/, async (route) => { await held; await route.continue(); });   // the file list, held until the page is pressed
    await open(page);
    const path = page.locator('.s-build-side .k-specdoc__path');
    const seg = (name: string) => page.locator('.s-build-side__head').getByRole('button', { name, exact: true });
    await press(page, 'page:patients');   // the spec has no file list yet: it is not known that there is a file to show
    await page.waitForTimeout(300);
    await expect(seg('Checks and log')).toHaveAttribute('aria-pressed', 'true');   // so the pane stays on the checks
    await expect(path).toHaveCount(0);   // no file yet: the list has not been read
    release();
    await expect(seg('Spec')).toHaveAttribute('aria-pressed', 'true');
    await expect(path).toHaveAttribute('data-full', /modules\/\d+-patients\.md$/);
    await page.waitForTimeout(400);
    await expect(path, 'and the first file does not take its place').toHaveAttribute('data-full', /modules\/\d+-patients\.md$/);
  });

  /**
   * The spec's versions (spec §11.7, item 2). Harbour's plan has been changed once by default, so the spec has two versions to compare:
   * "First plan" and "Added an emergency contact" (plan-spec.js VERSIONS); the other tests here pin the plan as it was before that history.
   */
  test.describe('spec versions', () => {
    const history = async (request: APIRequestContext, status = 'SPEC_READY', extra: Record<string, unknown> = {}) =>
      expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, ...extra } })).ok()).toBe(true);
    const technical = async (page: Page, path?: string) => {
      await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
      await open(page, path);
      await showSpec(page);
      await expect(specOf(page).locator('.k-specdoc__h1')).toBeVisible();   // its files are there: a piece of the map has a file to open
    };
    const specOf = (page: Page) => specPane(page);
    const versionButton = (page: Page) => specOf(page).locator('.s-plan-versions > button');   // "Version N", or "Where it stopped"
    const versions = (page: Page) => specOf(page).locator('.s-plan-versions .k-specdoc__menu');
    /**
     * The row's time is a day and a time of day, and the day is the one that time of day says: a time within the last day that is still ahead on the page's clock was
     * yesterday (the mock makes these an hour before they are read: "Yesterday 23:40" in the first hour after midnight, "Today" in the other twenty-three).
     */
    const dayAndTime = async (page: Page, when: Locator) => {
      await expect(when).toHaveText(/^(Today|Yesterday) \d\d:\d\d$/);
      const [day, at] = ((await when.textContent()) ?? '').split(' ');
      const now = await page.evaluate(() => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; });
      expect(day, `${at}, read at ${now}`).toBe(at <= now ? 'Today' : 'Yesterday');
    };
    const compareOf = (page: Page, n = 1) => specOf(page).getByRole('button', { name: `Compare with version ${n}` });
    const pickFile = async (page: Page, name: RegExp) => {
      await specOf(page).getByRole('button', { name: 'All files' }).click();
      await specOf(page).getByRole('option', { name }).click();
    };
    const pickVersion = async (page: Page, n: number) => {
      await versionButton(page).click();
      await versions(page).getByRole('option', { name: new RegExp(`^Version ${n}\\b`) }).click();
    };
    const FILE = /\/projects\/harbour\/spec\/file\?/;
    const RETRY_PROMPT = 'Add an emergency contact for each patient';
    const stopped = (page: Page) => specOf(page).getByRole('button', { name: 'Where it stopped' });

    test('the picker lists the plan’s two versions with their titles and the time, the newest chosen', async ({ page, request }) => {
      await history(request);
      await technical(page);
      await expect(versionButton(page)).toHaveText('Version 2');
      await versionButton(page).click();
      const options = versions(page).getByRole('option');
      await expect(options).toHaveCount(2);
      await expect(options.nth(0)).toContainText('Version 2');
      await expect(options.nth(0)).toContainText('Added an emergency contact');
      await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
      await expect(options.nth(1)).toContainText('Version 1');
      await expect(options.nth(1)).toContainText('First plan');
      await expect(options.nth(1)).toHaveAttribute('aria-selected', 'false');
      await dayAndTime(page, options.nth(0).locator('.k-specdoc__opt-w'));
      expect(await options.locator('svg.s-plan-versions__kind').count()).toBe(0);   // plans have no kind icon (SpecDoc draws none)
      expect(await options.locator('.s-plan-versions__gap').count()).toBe(0);       // and a list of plans only keeps no slot for one
    });

    test('a version is read as it was: the Patients module without the emergency contact, and Compare off at version 1', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await press(page, 'page:patients');
      await expect(spec.locator('.k-specdoc__body')).toContainText('emergencyContact');
      await pickVersion(page, 1);
      await expect(versionButton(page)).toHaveText('Version 1');
      await expect(spec.locator('.k-specdoc__h1')).toHaveText('Patients');
      await expect(spec.locator('.k-specdoc__body')).not.toContainText('emergencyContact');
      await expect(spec.locator('.k-specdoc__body')).toContainText('dateOfBirth');
      const compare = compareOf(page);
      await expect(compare).toHaveAttribute('aria-disabled', 'true');
      await expect(compare).toHaveAttribute('data-tip', 'Nothing earlier to compare with');
      await compare.click({ force: true });   // aria-disabled: Playwright waits for a button that is enabled, and this one never is
      await expect(compare).toHaveAttribute('aria-pressed', 'false');
      await expect(spec.locator('.k-specdoc')).not.toHaveAttribute('data-compare', '');
      await pickVersion(page, 2);
      await expect(spec.locator('.k-specdoc__body')).toContainText('emergencyContact');
      await expect(compareOf(page)).not.toHaveAttribute('aria-disabled', 'true');
    });

    test('Compare on screens.json: +1 −0, the one added line on its ground, three lines of context and the rest left out', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await pickFile(page, /screens\.json/);
      await expect(spec.locator('.k-code__path')).toHaveAttribute('data-full', 'specs/harbour/screens.json');
      await expect(spec.locator('.k-code--diff')).toHaveCount(0);
      const compare = compareOf(page);
      await expect(compare).toHaveAttribute('data-tip', 'Compare with version 1');
      await compare.click();
      await expect(compare).toHaveAttribute('aria-pressed', 'true');
      await expect(spec.locator('.k-code--diff')).toBeVisible();
      await expect(spec.locator('.k-code__stat')).toHaveText('+1−0');
      await expect(spec.locator('.k-code__stat')).toHaveAttribute('data-tip', '1 added · 0 removed');
      await expect(spec.locator('.k-code__line--add')).toHaveCount(1);
      await expect(spec.locator('.k-code__line--add')).toContainText('emergencyContact');
      await expect(spec.locator('.k-code__line--add .k-sr')).toHaveText('added: ');
      await expect(spec.locator('.k-code__line--rm')).toHaveCount(0);
      // a hunk: three lines of context before and after the change, everything else a gap
      const shown = spec.locator('.k-code__line:not(.k-code__line--ctx), .k-code__line--ctx');
      const gaps = spec.locator('.k-code__line--ctx').filter({ hasText: /^⋯ \d+ lines$/ });
      await expect(gaps).toHaveCount(2);
      expect(await shown.count()).toBe(2 + 3 + 1 + 3);
      // the numbers: an added line has none in the old text
      const add = spec.locator('.k-code__line--add');
      expect(await add.locator('.k-code__ln').first().getAttribute('data-n')).toBe('');
      expect(Number(await add.locator('.k-code__ln').nth(1).getAttribute('data-n'))).toBeGreaterThan(0);
      // off again: the file as it is
      await compare.click();
      await expect(compare).toHaveAttribute('aria-pressed', 'false');
      await expect(spec.locator('.k-code--diff')).toHaveCount(0);
      await expect(spec.locator('.k-code__stat')).toHaveCount(0);
    });

    test('Compare on a module: the note says +1 −0 since version 1 and the added row is marked', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await press(page, 'page:patients');
      await expect(spec.locator('.k-specdoc__h1')).toHaveText('Patients');
      await expect(spec.locator('.k-specdoc__note')).toBeEmpty();
      await compareOf(page).click();
      await expect(spec.locator('.k-specdoc')).toHaveAttribute('data-compare', '');
      await expect(spec.locator('.k-specdoc__note')).toHaveText('+1−0since version 1');
      await expect(spec.locator('.k-specdoc__note')).toHaveAttribute('role', 'status');
      const added = spec.locator('tr.k-specdoc__add-row');
      await expect(added).toHaveCount(1);
      await expect(added).toContainText('emergencyContact');
      await expect(added.locator('.k-sr')).toHaveText('Added: ');
      await expect(spec.locator('.k-specdoc__add')).toHaveCount(0);   // no prose changed: the page names only the row
      await expect(added.locator('td').first()).toHaveCSS('background-color', /rgba?\(/);
      expect(await added.locator('td').first().evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
      await compareOf(page).click();
      await expect(spec.locator('.k-specdoc')).not.toHaveAttribute('data-compare', '');
      await expect(spec.locator('.k-specdoc__note')).toBeEmpty();
    });

    test('a file with no change says so, and the data model shows its added row', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await pickFile(page, /access\.md/);
      await compareOf(page).click();
      await expect(spec.locator('.k-specdoc__note')).toHaveText('No changes since version 1');
      await expect(spec.locator('tr.k-specdoc__add-row, ins.k-specdoc__add')).toHaveCount(0);
      await press(page, 'table:Patient');
      await expect(spec.locator('.k-specdoc__path')).toHaveAttribute('data-full', 'specs/harbour/data-model.md');
      await expect(spec.locator('.k-specdoc__note')).toHaveText('+1−0since version 1');
      await expect(spec.locator('tr.k-specdoc__add-row')).toContainText('emergencyContact');
    });

    test('the picker works from the keyboard: Enter opens on the chosen one with no motion, Up, Down, Home and End move, Enter picks, Esc closes', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const menu = versions(page);
      const options = menu.getByRole('option');
      await versionButton(page).focus();
      await page.keyboard.press('Enter');
      await expect(menu).toHaveAttribute('data-open', '');
      await expect(menu).toHaveAttribute('data-instant', '');
      await expect(options.nth(0)).toBeFocused();   // the chosen one
      await page.keyboard.press('ArrowDown');
      await expect(options.nth(1)).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(options.nth(1)).toBeFocused();   // the last: it stops
      await page.keyboard.press('Home');
      await expect(options.nth(0)).toBeFocused();
      await page.keyboard.press('End');
      await expect(options.nth(1)).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(options.nth(0)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(menu).not.toHaveAttribute('data-open', '');
      await expect(versionButton(page)).toBeFocused();
      await expect(versionButton(page)).toHaveAttribute('aria-expanded', 'false');
      // Enter on an option picks it, closes, and gives focus back
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(versionButton(page)).toHaveText('Version 1');
      await expect(versionButton(page)).toBeFocused();
      await expect(menu).not.toHaveAttribute('data-open', '');
      // the pointer's list grows from its corner: it is not instant
      await versionButton(page).click();
      await expect(menu).toHaveAttribute('data-open', '');
      await expect(menu).not.toHaveAttribute('data-instant', '');
      await page.mouse.click(5, 5);
      await expect(menu).not.toHaveAttribute('data-open', '');
      // opened from the keyboard and closed with the pointer: it leaves with its motion, as the pointer's does
      await versionButton(page).focus();
      await page.keyboard.press('Enter');
      await expect(menu).toHaveAttribute('data-instant', '');
      await page.mouse.click(5, 5);
      await expect(menu).not.toHaveAttribute('data-open', '');
      await expect(menu).not.toHaveAttribute('data-instant', '');
    });

    test('the file list and the version list open inside the panel, from a markdown head and from a JSON one', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const panel = specOf(page);
      const inside = async (menu: Locator) => {
        await expect(menu).toHaveAttribute('data-open', '');
        await page.waitForTimeout(400);   // grown from its corner
        const [m, p] = [await menu.boundingBox(), await panel.boundingBox()];
        expect(m!.x).toBeGreaterThanOrEqual(p!.x - 1);
        expect(m!.x + m!.width).toBeLessThanOrEqual(p!.x + p!.width + 1);
      };
      for (const file of [null, /screens\.json/]) {
        if (file) await pickFile(page, file);
        await panel.getByRole('button', { name: 'All files' }).click();
        await inside(panel.locator('.s-plan-files .k-specdoc__menu'));
        await page.keyboard.press('Escape');
        await versionButton(page).click();
        await inside(versions(page));
        await page.keyboard.press('Escape');
      }
    });

    test('a version that does not load is one sentence, with the pickers still there; a file it lacks says so', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await page.route(/\/projects\/harbour\/spec\?version=1$/, (route) => route.fulfill({ status: 404, json: { message: 'That version wasn’t kept.' } }));
      await pickVersion(page, 1);
      await expect(spec.locator('.k-specdoc__body')).toHaveText('That version didn’t load.');
      await expect(versionButton(page)).toHaveText('Version 1');   // the pickers are still there to try another
      await pickVersion(page, 2);
      await expect(spec.locator('.k-specdoc__h1')).toBeVisible();
      await expect(spec.locator('.k-specdoc__body')).not.toContainText('didn’t load');
      // a file the version does not have
      await page.unroute(/\/projects\/harbour\/spec\?version=1$/);
      await page.route(FILE, (route) => (route.request().url().includes('version=1') ? route.fulfill({ status: 404, json: { message: 'No such file' } }) : route.fallback()));
      await pickVersion(page, 1);
      await pickFile(page, /README\.md/);
      await expect(spec.locator('.k-specdoc__body')).toHaveText('This file isn’t in version 1.');
      await expect(spec.locator('.k-specdoc__path')).toBeVisible();   // the header stays: another file or version can be chosen
      await pickFile(page, /screens\.json/);
      await expect(spec.locator('.k-code__scroll')).toHaveText('This file isn’t in version 1.');
      const copy = spec.getByRole('button', { name: 'Copy' });   // nothing to copy while the body is a sentence
      await expect(copy).toHaveAttribute('aria-disabled', 'true');
      await expect(copy).toHaveAttribute('data-tip', 'Nothing to copy');
      await pickVersion(page, 2);
      await expect(spec.locator('.k-code__line').first()).toBeVisible();
      await expect(copy).not.toHaveAttribute('aria-disabled', 'true');
      await expect(copy).toHaveAttribute('data-tip', 'Copy');
    });

    test('a file the earlier version lacks is all added in Compare; one that fails to load is the sentence', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await pickFile(page, /screens\.json/);
      await expect(spec.locator('.k-code__line').first()).toBeVisible();
      const lines = await spec.locator('.k-code__line').count();
      await page.route(FILE, (route) => (route.request().url().includes('version=1') ? route.fulfill({ status: 404, json: { message: 'No such file' } }) : route.fallback()));
      await compareOf(page).click();
      await expect(spec.locator('.k-code--diff')).toBeVisible();
      await expect(spec.locator('.k-code__line--add')).toHaveCount(lines);
      await expect(spec.locator('.k-code__line--rm')).toHaveCount(0);
      await expect(spec.locator('.k-code__stat')).toHaveText(`+${lines}−0`);
      await page.unroute(FILE);
      await compareOf(page).click();   // off
      await page.route(FILE, (route) => (route.request().url().includes('version=1') ? route.fulfill({ status: 500, json: { message: 'Boom' } }) : route.fallback()));
      await compareOf(page).click();
      await expect(spec.locator('.k-code__scroll')).toHaveText('That version didn’t load.');
    });

    test('a version on its way keeps the page as it is, busy, and swaps with no jump', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await press(page, 'page:patients');
      await expect(spec.locator('.k-specdoc__body')).toContainText('emergencyContact');
      const body = spec.locator('.k-specdoc__body');
      const before = await body.boundingBox();
      let release!: () => void;
      const gate = new Promise<void>((done) => { release = done; });
      await page.route(FILE, async (route) => { if (route.request().url().includes('version=1')) await gate; await route.fallback(); });
      await pickVersion(page, 1);
      await expect(versionButton(page)).toHaveText('Version 1');
      await expect(body).toHaveAttribute('aria-busy', 'true');
      await expect(body).toContainText('emergencyContact');   // the version that was there, until the new one is
      expect(await body.boundingBox()).toEqual(before);
      release();
      await expect(body).not.toContainText('emergencyContact');
      await expect(body).not.toHaveAttribute('aria-busy', 'true');
      expect((await body.boundingBox())?.height).toBe(before?.height);
    });

    test('Compare on its way keeps the page, then marks it', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await press(page, 'page:patients');
      await expect(spec.locator('.k-specdoc__body')).toContainText('emergencyContact');
      let release!: () => void;
      const gate = new Promise<void>((done) => { release = done; });
      await page.route(FILE, async (route) => { if (route.request().url().includes('version=1')) await gate; await route.fallback(); });
      await compareOf(page).click();
      await expect(compareOf(page)).toHaveAttribute('aria-pressed', 'true');   // the press answers at once
      await expect(spec.locator('.k-specdoc__body')).toHaveAttribute('aria-busy', 'true');
      await expect(spec.locator('tr.k-specdoc__add-row')).toHaveCount(0);
      release();
      await expect(spec.locator('tr.k-specdoc__add-row')).toHaveCount(1);
      await expect(spec.locator('.k-specdoc__body')).not.toHaveAttribute('aria-busy', 'true');
    });

    test('Compare turns itself off when another version has nothing earlier, and stays off after', async ({ page, request }) => {
      await history(request);
      await technical(page);
      const spec = specOf(page);
      await pickFile(page, /screens\.json/);
      await compareOf(page).click();
      await expect(spec.locator('.k-code--diff')).toBeVisible();
      await pickVersion(page, 1);
      await expect(spec.locator('.k-code--diff')).toHaveCount(0);
      await expect(compareOf(page)).toHaveAttribute('aria-pressed', 'false');
      await pickVersion(page, 2);
      await expect(versionButton(page)).toHaveText('Version 2');
      await expect(compareOf(page)).toHaveAttribute('aria-pressed', 'false');
      await expect(spec.locator('.k-code--diff')).toHaveCount(0);
    });

    test('at Live the build is a version too, worded as the Versions popover words it, with the cube; Compare says nothing changed', async ({ page, request }) => {
      await history(request, 'LIVE');
      await technical(page, '/p/harbour?view=build');
      await expect(versionButton(page)).toHaveText('Version 3');
      await versionButton(page).click();
      const options = versions(page).getByRole('option');
      await expect(options).toHaveCount(3);
      await expect(options.nth(0)).toContainText('First full build');
      await expect(options.nth(0).locator('svg.s-plan-versions__kind use')).toHaveAttribute('href', '#ph-cube');
      await expect(options.nth(1)).toContainText('Added an emergency contact');
      await expect(options.nth(2)).toContainText('First plan');
      // a list with a build in it: the plans keep the icon's place, so every label starts at the same x
      const starts = await options.evaluateAll((els) => els.map((el) => {
        const text = [...el.querySelector('.k-specdoc__opt-d')!.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).at(-1)!;
        const range = document.createRange();
        range.selectNodeContents(text);
        return Math.round(range.getBoundingClientRect().left);
      }));
      expect(new Set(starts).size).toBe(1);
      await page.keyboard.press('Escape');
      await compareOf(page, 2).click();
      await expect(specOf(page).locator('.k-specdoc__note')).toHaveText('No changes since version 2');
    });

    test('a live app’s changes are versions too, each with the pencil and its own name', async ({ page, request }) => {
      await history(request, 'LIVE', { changes: true });
      await technical(page, '/p/harbour?view=build');
      await versionButton(page).click();
      const options = versions(page).getByRole('option');
      expect(await options.count()).toBeGreaterThan(3);
      const changes = options.filter({ has: page.locator('svg.s-plan-versions__kind use[href="#ph-pencil-simple"]') });
      expect(await changes.count()).toBeGreaterThan(0);
      for (const text of await changes.locator('.k-specdoc__opt-d').allTextContents()) expect(text.trim().length).toBeGreaterThan(0);
      // the same name in the App view's Versions popover (one job reads the same in both places)
      const first = (await changes.first().locator('.k-specdoc__opt-d').textContent())!.trim();
      await page.keyboard.press('Escape');
      await page.goto('/p/harbour?view=app');
      await page.locator('[data-ver-trigger]').click();
      await expect(page.locator('.k-versions__title', { hasText: first }).first()).toBeVisible();
    });

    test('a project from before versions were kept lists them, off, with the reason; its latest is the spec as it is, and Compare cannot read the one before', async ({ page }) => {
      await technical(page, '/p/tidemark?view=build');
      await expect(versionButton(page)).toHaveText('Version 2');
      await versionButton(page).click();
      const options = versions(page).getByRole('option');
      await expect(options).toHaveCount(2);
      await expect(options.nth(1)).toHaveAttribute('aria-disabled', 'true');
      await expect(options.nth(1)).toHaveAttribute('data-tip', 'Made before versions were kept');
      await expect(options.nth(0)).not.toHaveAttribute('aria-disabled', 'true');
      await options.nth(1).click({ force: true });   // off: nothing happens, the list stays
      await expect(versionButton(page)).toHaveText('Version 2');
      await expect(versions(page)).toHaveAttribute('data-open', '');
      await page.keyboard.press('Escape');
      await expect(specOf(page).locator('.k-specdoc__body')).not.toBeEmpty();
      const compare = compareOf(page);
      await expect(compare).toHaveAttribute('aria-disabled', 'true');
      await expect(compare).toHaveAttribute('data-tip', 'The earlier version wasn’t kept');
    });

    // the screens beside their artifact (technical-plan.html): out/plan-spec-*.png and .artifact.png
    test('plan-spec-versions', async ({ page, request, artifact }) => {
      await history(request);
      await technical(page);
      await versionButton(page).click();
      await expect(versions(page)).toHaveAttribute('data-open', '');
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
      await shot(page, 'plan-spec-versions-1440-dark');
      await artifact('technical-plan', {
        view: 'technical', as: 'plan-spec-versions-1440-dark',
        act: async (screen) => { await screen.locator('[data-pick]').click(); await screen.mouse.move(0, 0); await screen.waitForTimeout(500); },
      });
    });

    test('plan-spec-compare', async ({ page, request, artifact }) => {
      await history(request);
      await technical(page);
      await pickFile(page, /screens\.json/);
      await compareOf(page).click();
      await expect(specOf(page).locator('.k-code--diff')).toBeVisible();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
      await shot(page, 'plan-spec-compare-1440-dark');
      await artifact('technical-plan', {
        view: 'technical', as: 'plan-spec-compare-1440-dark',
        act: async (screen) => {
          await screen.evaluate(() => (window as unknown as { PlanSpec: { open: (p: string) => void } }).PlanSpec.open('screens.json'));
          await screen.locator('.k-specdoc__compare').click();
          await screen.mouse.move(0, 0);
          await screen.waitForTimeout(500);
        },
      });
    });

    // a run that stopped left its files on disk: they are what the unversioned read serves, shown as a row above the versions, not as a version
    test.describe('where a run stopped', () => {
      const row = (page: Page) => versions(page).getByRole('option', { name: /^Where it stopped/ });
      test.beforeEach(async ({ page, request }) => {
        await history(request, 'SPEC_FAILED');
        await technical(page);
      });

      test('the row is above the versions, selected, with its time and what it was; it is not a version', async ({ page }) => {
        await expect(stopped(page)).toHaveText('Where it stopped');
        await stopped(page).click();
        const options = versions(page).getByRole('option');
        await expect(options).toHaveCount(3);
        await expect(options.nth(0)).toContainText('Where it stopped');
        await expect(options.nth(0)).toContainText('Not a version · Keep a room for each appointment');
        await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
        await dayAndTime(page, options.nth(0).locator('.k-specdoc__opt-w'));
        await expect(options.nth(0)).not.toContainText('Version');
        await expect(options.nth(1)).toContainText('Version 2');
        await expect(options.nth(1)).toContainText('Added an emergency contact');
        await expect(options.nth(1)).toHaveAttribute('aria-selected', 'false');
        await expect(options.nth(2)).toContainText('Version 1');
      });

      test('what it shows is what the run left: the data model has the room, version 2 has not', async ({ page }) => {
        const spec = specOf(page);
        await pickFile(page, /data-model\.md/);
        await expect(spec.locator('.k-specdoc__body')).toContainText('room');
        await pickVersion(page, 2);
        await expect(versionButton(page)).toHaveText('Version 2');
        await expect.poll(async () => (await spec.locator('.k-specdoc__body').innerText()).includes('room')).toBe(false);
        await versionButton(page).click();
        await versions(page).getByRole('option', { name: /^Where it stopped/ }).click();   // the row again: back to the disk
        await expect(stopped(page)).toBeVisible();
        await expect.poll(async () => (await spec.locator('.k-specdoc__body').innerText()).includes('room')).toBe(true);
      });

      test('Compare on it reads the disk against the latest version: +1 −0 on screens.json, and the note says since version 2', async ({ page }) => {
        const spec = specOf(page);
        const compare = compareOf(page, 2);
        await expect(compare).toHaveAttribute('data-tip', 'Compare with version 2');
        await pickFile(page, /screens\.json/);
        await compare.click();
        await expect(spec.locator('.k-code--diff')).toBeVisible();
        await expect(spec.locator('.k-code__stat')).toHaveText('+1−0');
        await expect(spec.locator('.k-code__line--add')).toHaveCount(1);
        await expect(spec.locator('.k-code__line--add')).toContainText('"room"');
        await pickFile(page, /data-model\.md/);
        await expect(spec.locator('.k-specdoc__note')).toHaveText('+1−0since version 2');
        await expect(spec.locator('tr.k-specdoc__add-row')).toContainText('room');
        await expect(stopped(page)).toBeVisible();
      });

      test('a job started since: the API answers with the latest version’s text, which is not the stopped run’s and is not kept as it', async ({ page }) => {
        const spec = specOf(page);
        // the unversioned read, as it answers once something else has started: the latest version's file, carrying that version
        await page.route((u) => u.pathname === `${MOCK}/projects/harbour/spec/file` && !u.searchParams.has('version'), async (route) => {
          const url = new URL(route.request().url());
          url.searchParams.set('version', '2');
          const res = await route.fetch({ url: url.toString() });
          await route.fulfill({ response: res, json: { ...(await res.json()), version: 2 } });
        });
        await pickFile(page, /data-model\.md/);
        await expect(spec.locator('.k-specdoc__body')).toContainText('This file didn’t open.');   // not version 2's words under the stopped run's name
        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await pickFile(page, /screens\.json/);
        await pickFile(page, /data-model\.md/);   // the disk again, read now: nothing was kept from the answer that was not its own
        await expect.poll(async () => (await spec.locator('.k-specdoc__body').innerText()).includes('room')).toBe(true);
      });

      test('the keyboard reaches it: Enter opens on the row, Down goes to Version 2, Up comes back, Enter picks it', async ({ page }) => {
        await stopped(page).focus();
        await page.keyboard.press('Enter');
        await expect(row(page)).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(versions(page).getByRole('option', { name: /^Version 2/ })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(versionButton(page)).toHaveText('Version 2');
        await page.keyboard.press('Enter');
        await expect(versions(page).getByRole('option', { name: /^Version 2/ })).toBeFocused();   // opens on the chosen one
        await page.keyboard.press('ArrowUp');
        await expect(row(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(stopped(page)).toBeFocused();
        await expect(stopped(page)).toHaveText('Where it stopped');
      });

      test('the thread numbers its versions as the picker does, and the run that stopped has no number', async ({ page }) => {
        // the ErrorCard's technical line: a run that did not pass is not a version
        await expect(thread(page).locator('.k-err__ctx')).toHaveText('not a version · failed');
        await expect(thread(page).locator('.k-err__ctx')).not.toContainText(/\bv\d/);
        // each earlier plan says the number the picker gives it: two plans passed, so 1 and 2, and nothing names a third
        const done = thread(page).locator('.k-approval[data-kind="plan"] .k-approval__done');
        await expect(done).toHaveCount(2);
        await expect(done.nth(0)).toContainText('Asked for a change · version 1');
        await expect(done.nth(1)).toContainText('Asked for a change · version 2');
        await expect(thread(page).locator('.k-msg:not(.k-msg--you) .k-msg__text', { hasText: 'That’s version' })).toHaveText(['Patients now keep an emergency contact, and a patient’s page shows it. That’s version 2.']);
        await stopped(page).click();
        await expect(versions(page).getByRole('option')).toHaveCount(3);   // the row, version 2, version 1: no version 3
        await expect(versions(page).getByRole('option', { name: /^Version 3/ })).toHaveCount(0);
      });

      test('a later job that passes takes the row away: the latest version is read again', async ({ page, request }) => {
        test.setTimeout(60_000);
        await expect(stopped(page)).toBeVisible();
        // the edit is made again and passes (about half a minute): its files are the latest version, and nothing has stopped
        expect((await request.post(`${MOCK}/projects/harbour/spec/edit`, { data: { prompt: RETRY_PROMPT } })).ok()).toBe(true);
        await expect(versionButton(page)).toHaveText('Version 3', { timeout: 45_000 });
        await versionButton(page).click();
        await expect(versions(page).getByRole('option')).toHaveCount(3);
        await expect(versions(page).getByRole('option', { name: /^Where it stopped/ })).toHaveCount(0);
      });

      test('a run on its way: the latest version is what is read, not the half-written disk', async ({ page, request }) => {
        test.setTimeout(60_000);
        expect((await request.post(`${MOCK}/projects/harbour/spec/edit`, { data: { prompt: RETRY_PROMPT } })).ok()).toBe(true);
        await expect(versionButton(page)).toHaveText('Version 2', { timeout: 20_000 });
        await expect(stopped(page)).toHaveCount(0);
      });
    });

    test('plan-spec-stopped', async ({ page, request, artifact }) => {
      await history(request, 'SPEC_FAILED');
      await technical(page);
      await stopped(page).click();
      await expect(versions(page)).toHaveAttribute('data-open', '');
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500);
      await shot(page, 'plan-spec-stopped-1440-dark');
      await artifact('technical-plan', {
        view: 'technical', as: 'plan-spec-stopped-1440-dark',
        act: async (screen) => { await screen.locator('[data-pick]').click(); await screen.mouse.move(0, 0); await screen.waitForTimeout(500); },
      });
    });

    test('a plan edit after a build says the picker’s number: the build is a version between the plans', async ({ page, request }) => {
      test.setTimeout(90_000);
      await history(request, 'LIVE');   // the first plan, its edit, the build: versions 1, 2, 3
      expect((await request.post(`${MOCK}/projects/harbour/spec/edit`, { data: { prompt: 'Add an emergency contact for each patient' } })).ok()).toBe(true);
      await technical(page, '/p/harbour?view=build');
      // the third plan job passes as version 4, because the build between is version 3: the thread, the card and the picker say 4
      await expect(versionButton(page)).toHaveText('Version 4', { timeout: 60_000 });
      const line = 'Patients now keep an emergency contact, and a patient’s page shows it.';
      await expect(thread(page).locator('.k-msg:not(.k-msg--you) .k-msg__text', { hasText: 'That’s version' })).toHaveText([`${line} That’s version 2.`, `${line} That’s version 4.`]);   // not 3: the build is
      await expect(card(page).last()).toContainText('spec v4');
      await versionButton(page).click();
      await expect(versions(page).getByRole('option').nth(0)).toContainText('Version 4');
      await expect(versions(page).getByRole('option').nth(1)).toContainText('First full build');
    });

    test('a list that cannot be read again leaves the one that was read: the picker still works', async ({ page, request }) => {
      test.setTimeout(60_000);
      await history(request);
      await technical(page);
      await expect(versionButton(page)).toHaveText('Version 2');
      // a job passes (a new look, about ten seconds), the page goes to read the list again, and the server cannot answer
      await page.route(/\/projects\/harbour\/spec$/, (route) => route.fulfill({ status: 500, json: { message: 'Boom' } }));
      expect((await request.post(`${MOCK}/projects/harbour/spec/look`)).ok()).toBe(true);
      await expect.poll(async () => (await (await request.get(`${MOCK}/projects/harbour/spec`)).json()).versions.length, { timeout: 40_000 }).toBe(3);
      await page.waitForResponse((r) => /\/projects\/harbour\/spec$/.test(r.url()) && r.status() === 500, { timeout: 30_000 });
      await expect(versionButton(page)).toHaveText('Version 2');
      await versionButton(page).click();
      await expect(versions(page).getByRole('option')).toHaveCount(2);
      await expect(specOf(page).locator('.k-specdoc__h1')).toBeVisible();
    });
  });

  test('on a phone the panel is the canvas, and nothing is wider than the screen', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await page.locator('.s-tabs').getByRole('button', { name: 'Build' }).click();
    await expect(pg(page, 'today')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.locator('.s-tabs').getByRole('button', { name: 'Conversation' }).click();
    await expect(card(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test('a narrow window opens Technical with its pane folded beside the conversation, and it opens on the spec once the spec was chosen', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(page.locator('.s-convo')).toBeVisible();
    await expect(page.locator('.s-build-side')).toBeHidden();
    const rail = page.locator('.s-build-body > .k-rail[aria-label="Checks and log"]');
    await expect(rail).toBeVisible();
    await rail.click();   // no room for both: the canvas folds as the pane opens
    await expect(page.locator('.s-build-side')).toBeVisible();
    await expect(page.locator('.s-build-body > .k-rail[aria-label="Canvas"]')).toBeVisible();
    await showSpec(page);
    await expect(specPane(page).locator('.k-specdoc__h1')).toBeVisible();
  });
});

/**
 * The number the thread says for a plan whose own `done` does not carry it (an older run) comes from the list of spec versions, and the
 * list can lag the jobs. Here the run's `done` has no `version`, the jobs list says the plan is still running for its first two reads,
 * the first read of the list is slow and so spans the moment the plan passes, and the list answers no version until then. The plan's card
 * must wait for all of it and never say "spec" without its number and then grow.
 */
test.describe('the spec number in the thread', () => {
  test('a done without its version: the card waits for the plan to have passed and the list to have been read after, then says the number once', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, 'SPEC_READY');
    const specs: number[] = [];
    let jobReads = 0;
    await page.route(/\/jobs\/[^/]+\/events/, async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).split('\n').map((l) => {
        if (!l.startsWith('data: ')) return l;
        const e = JSON.parse(l.slice(6));
        if (e.type === 'done') delete e.version;   // an older run: the number is not in its done
        return `data: ${JSON.stringify(e)}`;
      }).join('\n');
      await route.fulfill({ response: res, body });
    });
    await page.route((u) => u.pathname === `${MOCK}/projects/harbour/jobs`, async (route) => {
      const res = await route.fetch();
      const jobs = (await res.json()) as { kind: string; status: string; endedAt: string | null }[];
      const early = jobReads++ < 2;   // the first two reads are from before the plan's last step was written
      await route.fulfill({ response: res, json: early ? jobs.map((j) => (j.kind === 'SPEC' ? { ...j, status: 'RUNNING', endedAt: null } : j)) : jobs });
    });
    await page.route((u) => u.pathname === `${MOCK}/projects/harbour/spec`, async (route) => {
      specs.push(jobReads);
      const res = await route.fetch();
      const list = (await res.json()) as { versions: unknown[] };
      if (specs.length === 1) {   // slow, and from before: it spans the jobs' change, and has no version in it
        await new Promise((r) => setTimeout(r, 4500));
        await route.fulfill({ response: res, json: { ...list, versions: [], builds: [] } });
      } else await route.fulfill({ response: res, json: list });
    });
    await page.goto('/p/harbour');
    await expect(canvas(page)).toBeAttached();
    // every text the plan card's gate line ever has, from the first frame
    await page.evaluate(() => {
      const gate = new Set<string>();
      (window as unknown as { __gate: Set<string> }).__gate = gate;
      const look = () => document.querySelectorAll('.s-thread .k-approval__detail').forEach((el) => { if (el.textContent?.startsWith('spec')) gate.add(el.textContent.split(' · ')[0]); });
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
      look();
    });
    await expect(card(page)).toContainText('spec v1', { timeout: 30_000 });
    expect(await page.evaluate(() => [...(window as unknown as { __gate: Set<string> }).__gate])).toEqual(['spec v1']);   // never "spec" first
    expect(specs.length).toBeGreaterThanOrEqual(2);   // the read that began before the jobs changed was given up, and the list asked again after
    expect(errors).toEqual([]);
  });

  test('the versions are read only when a run needs them: a plan whose done says its number never asks the list, on any view', async ({ page, request }) => {
    await scenario(request, 'SPEC_READY');
    let asked = 0;
    await page.route((u) => u.pathname === `${MOCK}/projects/harbour/spec`, (r) => { asked++; return r.fallback(); });
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeAttached();   // (an app's brief is in its drawer)
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' }).click();
    await expect(canvas(page)).toBeAttached();
    await expect(card(page)).toContainText('spec v1');
    expect(asked).toBe(0);
  });
});

test.describe('screenshots', () => {
  test('plan-planning', async ({ page, request, artifact }) => {
    test.setTimeout(60_000);
    await scenario(request, 'SPECCING', true);
    await fromScratch(page);
    await open(page);
    await page.mouse.move(0, 0);
    await expect(steps(page).nth(2).locator('.k-step__sub')).toContainText('3 of 8', { timeout: 40_000 });   // the artifact's moment: a page being planned
    await shot(page, 'plan-planning');
    await artifact('planning', { as: 'plan-planning' });
  });

  test('technical-plan', async ({ page, request, artifact }) => {
    await scenario(request, 'SPEC_READY');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await showSpec(page);
    await expect(specPane(page).locator('.k-specdoc__h1')).toBeVisible();
    await settled(page);
    await shot(page, 'technical-plan');
    await artifact('technical-plan', { view: 'technical' });
  });

});

/**
 * One run (the API's Approve of a Brief with its skeleton, as the mock's `startSpec` and `_scenario { oneRun }` make it): the plan, approved at
 * its creation, and its build (`ref`), from the same moment, on one canvas and in one turn of the thread. The canvas shows the run: a page card is
 * planned, then writing, then ready; the approval of the plan never shows.
 */
test.describe('one run: the plan and its build together', () => {
  test('Approve the brief: the plan runs on the Build canvas, the build takes each page once the site map has it, and no plan approval ever shows', async ({ page, request }) => {
    test.setTimeout(120_000);
    const errors = consoleErrors(page);
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, onePlan: true } })).ok()).toBe(true);
    await page.goto('/p/harbour?view=brief');
    await page.locator('.s-brief-approve').click();
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await expect(canvas(page)).toBeAttached();
    // the build takes the stage: the conversation slides away (folded for this visit only, never saved) and the head offers it back
    await expect(page.locator('.s-convo')).toHaveAttribute('data-folded', '', { timeout: 5_000 });
    await expect(page.locator('.s-bh__chat')).toHaveText('Show chat');
    expect(await page.evaluate(() => localStorage.getItem('studio-pane-chat'))).toBeNull();
    // what the app keeps was made from the brief: the database scene draws its tables after Approve (once each), and the plan, which tells the same tables, does not draw them again
    const seen = await watchCanvas(page);
    for (const m of TABLES) await expect(tbl(page, m)).toBeVisible({ timeout: 30_000 });
    // the jobs as the worker makes them: the plan approved at its creation, its build beside it
    const jobs = (await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { id: string; kind: string; ref: string | null; approvedAt: string | null }[];
    const spec = jobs.find((j) => j.kind === 'SPEC')!;
    expect(spec.approvedAt).not.toBeNull();
    expect(jobs.find((j) => j.kind === 'BUILD')?.ref).toBe(spec.id);
    // Building, with one clock, from Approve; the live dot is on Build
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(page.locator('.s-build-state__run')).toContainText('Building');
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' }).locator('.k-live')).toHaveCount(1);
    await expect(steps(page).nth(0).locator('.k-step__label')).toHaveText('Set up what the app keeps');
    await expect(steps(page).nth(0)).toHaveAttribute('data-s', 'done');
    // the plan is done: its one line, then the build's steps in the same turn; a page card is written (one at a time), then ready, and the head's Pages counts them
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Planned · 8 pages', { timeout: 40_000 });
    await expect(thread(page).locator('.k-steps:not([aria-label="Pages"])')).toHaveCount(2, { timeout: 15_000 });   // (the build's pages are one step: their own list is folded in it)
    await expect(writing(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('.s-bc [data-key^="page:"][data-state="ready"]').first()).toBeVisible({ timeout: 30_000 });
    await expect(scene(page, 'Pages')).toHaveText(/^Pages[1-8] of 8 pages$/);
    const { approval, pages, most, entering } = await seen();
    expect(approval, 'Approve the plan and build never shows in a run that builds by itself').toBe(false);
    expect(wentBack(pages), 'a page the build has made is never drawn by the plan again').toEqual([]);
    expect(most, 'the mock writes one page at a time').toBe(1);
    expect(Object.entries(entering).filter(([k, n]) => k.startsWith('table:') && n > 1), 'a table is drawn in once, in the database scene, never again').toEqual([]);
    // (the thread above is read where the stage folded it away) Show chat brings the conversation back, and its composer is the build's
    await page.locator('.s-bh__chat').click();
    await expect(page.locator('.s-convo')).not.toHaveAttribute('data-folded', '');
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveAttribute('placeholder', 'Tell me what to change while I work');
    expect(errors).toEqual([]);
  });

  test('a reload mid-run shows the plan as its one line and the build going on; Stop ends both', async ({ page, request }) => {
    test.setTimeout(60_000);
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'BUILDING', oneRun: true, at: 45, onePlan: true } })).ok()).toBe(true);
    await open(page, '/p/harbour');
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(thread(page).locator('.k-approval__line').last()).toContainText('Planned · 8 pages');   // replayed, not watched: folded
    await expect(thread(page).locator('.k-steps:not([aria-label="Pages"])')).toHaveCount(1);   // the build's (its pages' own list is folded in its pages' step)
    await expect(tbl(page, 'Patient')).toBeVisible();
    await expect(page.locator('.s-bc [data-key^="page:"][data-state="ready"]').first()).toBeVisible();
    await answered(page, /\/jobs\/[^/]+\/cancel$/, () => page.getByRole('button', { name: 'Stop', exact: true }).click());
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'stopped', { timeout: 10_000 });
    const jobs = (await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { kind: string; status: string }[];
    expect(jobs.filter((j) => j.status === 'RUNNING' || j.status === 'QUEUED')).toEqual([]);
  });

  test('a website: Approve builds it in one run too, its plan and its build on the one tree', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'marrowgrain', status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    expect((await request.post(`${MOCK}/projects/marrowgrain/brief/approve`)).ok()).toBe(true);
    const jobs = (await (await request.get(`${MOCK}/projects/marrowgrain/jobs`)).json()) as { id: string; kind: string; ref: string | null; approvedAt: string | null }[];
    const spec = jobs.find((j) => j.kind === 'SPEC')!;
    expect(spec.approvedAt).not.toBeNull();
    expect(jobs.find((j) => j.kind === 'BUILD')?.ref).toBe(spec.id);
    await open(page, '/p/marrowgrain', true);
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Build' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running');
    await expect(page.locator('.s-build-map .s-fm-board')).toHaveAttribute('data-layout', 'tree');
    await expect(page.locator('.s-build-map .s-fm-node[data-state="firing"]')).toHaveCount(1, { timeout: 20_000 });
    await expect(thread(page).locator('.k-approval[data-kind="plan"][data-state="waiting"]')).toHaveCount(0);
    expect(errors).toEqual([]);
    await page.goto('about:blank');
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'marrowgrain', status: 'SPEC_READY' } })).ok()).toBe(true);   // as the mock seeds it
  });
});

/**
 * The Build view starts as the Brief's canvas (brief-to-build §3.3, lib/studio/brief/canvas.ts): at Approve the canvas is the world the Brief made a moment
 * before (its tables, workflow, look, demo counts and screens as pages), and the plan changes only what changes. A trace kept in the page from its load
 * (`traceMaps`, which is `track`) sees every frame the pieces are drawn in, which polling from outside cannot.
 */
async function traceMaps(page: Page) {
  await page.addInitScript(track);
  return () => trace(page);
}
type Brief = { skeleton?: number; records: { key: string }[]; screens: { key: string; title: string; roles: string[]; purpose: string; kind: string }[] };
/** Harbour's brief, ready to build with its look and demo rows made for it, changed by `edit` (as an answer would have changed it) before the page opens. Returns the brief as it is then. */
async function readyBrief(request: APIRequestContext, edit: (b: Brief) => void) {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, onePlan: true, look: 'ready' } })).ok()).toBe(true);
  const b = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()).data as Brief;
  edit(b);
  expect((await request.patch(`${MOCK}/projects/harbour/brief`, { data: { data: b } })).ok()).toBe(true);
  return b;
}
const approve = (page: Page) => page.locator('.s-brief-approve').click();
/** A record of the brief as the table the canvas draws for it (the model is the key, capitalised). */
const modelOf = (key: string) => key[0].toUpperCase() + key.slice(1);

/**
 * The build film (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §6, C8): after Approve the Build performs what the interview's film did not
 * draw, in order: the database (its tables, gated on the database being made), the demo data, the look, the site map, then the pages as they are built. What the
 * film drew (the workflows) is done "From your interview" and there from the first frame.
 */
test.describe('the build film after Approve', () => {
  test('Approve: the workflows the interview drew are there from the first frame and do not draw in again; the database’s tables draw in once, then the demo data, the look and the site map, in that order; the plan’s new pages come in, a screen it has no page for leaves, and no page card is drawn and then taken away', async ({ page, request }) => {
    test.setTimeout(120_000);
    const errors = consoleErrors(page);
    // a real plan names its pages afresh (the Brief's `invoiceList` is its `invoices`), has pages the Brief does not (`appointments`) and none for some it has (`reports`)
    const b = await readyBrief(request, (x) => {
      x.screens = x.screens.flatMap((s) => (s.key === 'appointments' ? [] : s.key === 'invoices' ? [{ ...s, key: 'invoiceList' }] : [s]));
      x.screens.push({ key: 'reports', title: 'Reports', roles: ['manager'], purpose: 'Booked minutes and missed visits, by clinic and week', kind: 'dashboard' });
    });
    const trace = await traceMaps(page);
    await page.goto('/p/harbour?view=brief');
    // the Brief view's film: no table, no page, no look (they are prepared in the background, and performed after Approve)
    await expect(page.locator('.s-brief-canvas [data-key="flow:appointmentFlow"]:not(g)')).toBeAttached();
    await expect(page.locator('.s-brief-canvas [data-key^="table:"], .s-brief-canvas [data-key^="page:"], .s-brief-canvas [data-key="look"], .s-brief-canvas [data-key="counts"]')).toHaveCount(0);
    await approve(page);
    await expect.poll(async () => !!(await trace()).atWritten, { timeout: 60_000 }).toBe(true);
    const tr = await trace(), first = tr.first!, seen = tr.atWritten!;
    // the first frame with a table: the workflow the interview drew is already there, and never draws in again
    expect(first.some((k) => k.startsWith('flow:')), 'the interview’s workflow').toBe(true);
    for (const k of Object.keys(seen.came).filter((x) => x.startsWith('flow:'))) expect([k, seen.entering[k] ?? 0], `${k} was drawn by the interview’s film`).toEqual([k, 0]);
    // the database: each of the Brief's records a table, drawn in once
    for (const r of b.records) {
      const k = `table:${modelOf(r.key)}`;
      expect(seen.came[k], `the Brief’s ${r.key} as a table`).toBeDefined();
      expect([k, seen.entering[k] ?? 0], `${k} draws in once`).toEqual([k, 1]);
      expect(seen.gone, `${k} does not leave`).not.toContain(k);
    }
    // then the demo data, the look and the site map, in that order
    const at = (re: RegExp) => Math.min(...Object.entries(seen.came).filter(([k]) => re.test(k)).map(([, t]) => t));
    expect(at(/^table:/)).toBeLessThanOrEqual(at(/^counts$/));
    expect(at(/^counts$/)).toBeLessThanOrEqual(at(/^look$/));
    expect(at(/^look$/)).toBeLessThanOrEqual(at(/^page:/));
    // the site map: the plan's pages, the Brief's renamed screen by the plan's name; a screen it has no page for never shows; none is drawn and then taken away
    await expect.poll(async () => { const now = await trace(); return PLAN_PAGES.filter((id) => !(`page:${id}` in now.came)); }, { message: 'the plan’s pages come in', timeout: 30_000 }).toEqual([]);
    const all = await trace();
    expect(Object.keys(all.came).filter((k) => (k === 'page:reports' || k === 'page:invoice-list') && !all.gone.includes(k)), 'a screen the plan has no page for does not stay').toEqual([]);
    for (const id of PLAN_PAGES) expect(seen.gone, `the ${id} page is never drawn and then taken away`).not.toContain(`page:${id}`);
    expect(wentBack(seen.pages)).toEqual([]);
    await expect(page.locator('.s-build-map .theater')).toHaveAttribute('data-accent', 'app');   // the look the brief made is worn
    // the head's rail, in the film's order
    await expect(page.locator('ol.s-build-rail > li')).toHaveText([/^Database/, /^Schema/, /^Demo data/, /^Look/, /^Site map/, /^Pages/, /^Launch/]);
    // the thread: what the brief made is done from the start, never to do
    expect(tr.pending).toEqual([]);
    const plan = thread(page).locator('.k-steps').first().locator('.k-step');   // the plan's, above the build's
    await expect(plan.nth(0).locator('.k-step__label')).toHaveText('Set up what the app keeps');
    await expect(plan.nth(1).locator('.k-step__label')).toHaveText('Chose a look');
    await expect(plan.nth(0)).toHaveAttribute('data-s', 'done');
    expect(errors).toEqual([]);
  });

  test('a Brief without a skeleton: it compiles to nothing, so the Build canvas draws the plan’s tables as the plan tells them, each one drawing in once', async ({ page, request }) => {
    test.setTimeout(120_000);
    await readyBrief(request, (b) => { b.skeleton = 0; });
    const trace = await traceMaps(page);
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.s-brief-canvas [data-key="flow:appointmentFlow"]:not(g)')).toBeAttached();   // the film draws the Brief's own lifecycle
    await expect(page.locator('.s-brief-canvas [data-key^="table:"]')).toHaveCount(0);   // and never its tables
    await approve(page);
    await expect.poll(async () => !!(await trace()).atWritten, { timeout: 60_000 }).toBe(true);
    const tr = await trace(), seen = tr.atWritten!;
    expect(wentBack(seen.pages)).toEqual([]);
    // the tables draw in as the plan tells them (the database scene cuts in once it is made): each one once
    await expect.poll(async () => { const now = await trace(); return TABLES.filter((m) => !now.entering[`table:${m}`]); }, { message: 'every table draws in', timeout: 45_000 }).toEqual([]);
    const end = await trace();
    for (const m of TABLES) expect([m, end.entering[`table:${m}`]]).toEqual([m, 1]);
    expect(tr.pending.filter((x) => /look/.test(x)), 'the look was made with the brief').toEqual([]);
    await expect(thread(page).locator('.k-steps').first().locator('.k-step').nth(0)).toHaveAttribute('data-s', 'done');   // set up by the plan, as it ran
  });

  test('Approve while the look is still being made: the plan waits for it, and its turn says that is what it waits for, not that what it keeps is to do', async ({ page, request }) => {
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, onePlan: true, look: 'preparing' } })).ok()).toBe(true);
    const trace = await traceMaps(page);
    await page.goto('/p/harbour?view=brief');
    await approve(page);
    await expect(canvas(page)).toBeAttached();
    const plan = thread(page).locator('.k-steps').first().locator('.k-step');
    await expect(plan.locator('.k-step__label')).toHaveText(['Set up what the app keeps', 'Choosing a look', 'Plan the eight pages', 'Check that it all fits together']);
    await expect(plan.nth(0)).toHaveAttribute('data-s', 'done');
    await expect(plan.nth(1)).toHaveAttribute('data-s', 'live');
    await page.waitForTimeout(3000);
    await expect(plan.nth(1), 'still what it waits for').toHaveAttribute('data-s', 'live');
    const tr = await trace();
    expect(tr.pending.filter((x) => /what the app keeps/.test(x))).toEqual([]);
    expect(wentBack(tr.pages)).toEqual([]);
    expect(tr.accent, 'no look is worn while it is being made').not.toContain('app');
  });

  for (const [what, data] of [
    ['a reload in the middle of a one run', { status: 'BUILDING', oneRun: true, at: 45 }],
    ['a second visit to a finished one run', { status: 'BUILDING', oneRun: true, play: true, from: 900 }],
    ['the old plan waiting at Ready to build', { status: 'SPEC_READY' }],
    ['a plan that failed', { status: 'SPEC_FAILED' }],
    ['a build made the old way, in two steps, half way', { status: 'BUILDING' }],
    ['a live app built the old way, in two steps', { status: 'LIVE' }],
  ] as const) {
    test(`${what}: no page card ever goes back from ready on the Build canvas, from its first frame`, async ({ page, request }) => {
      expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', ...data } })).ok()).toBe(true);
      const trace = await traceMaps(page);
      await open(page, '/p/harbour?view=build');
      await page.waitForTimeout(3000);   // the runs' events are read and told
      const tr = await trace();
      expect(Object.keys(tr.pages).length).toBeGreaterThanOrEqual(8);
      expect(wentBack(tr.pages)).toEqual([]);
    });
  }
});

/**
 * A plan and a spec folder as a real build leaves them (Copperleaf Lettings in the mock): a page names no roles of its own, its area says who it is
 * for (`surfaces[area].access`), and the folder has the manifest, the plan, the look and the demo data but none of the documents (README, modules ...) the
 * other mock folders have.
 */
test.describe('a plan as a real build leaves it', () => {
  const COPPER = 'copperleaf-lettings', FOLDER = `specs/${COPPER}/`;
  const scenarioOf = async (request: APIRequestContext, status: string) =>
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: COPPER, status } })).ok()).toBe(true);
  test.afterAll(async ({ request }) => { await scenarioOf(request, 'READY'); });   // as the mock seeds it
  const seg = (page: Page, name: string) => page.locator('.s-build-side__head').getByRole('button', { name, exact: true });
  const side = (page: Page) => page.locator('.s-build-side');
  const path = (page: Page) => side(page).locator('.s-plan-doc .k-code__path');
  /** The first lines in view in the open JSON file. */
  const top = (page: Page) => side(page).locator('.k-code__scroll').evaluate((box) => {
    const t = box.getBoundingClientRect().top;
    return [...box.querySelectorAll('.k-code__line')].filter((l) => l.getBoundingClientRect().top >= t - 1).slice(0, 3).map((l) => l.textContent ?? '');
  });
  const showsAt = (page: Page, text: string) => expect.poll(async () => (await top(page)).some((l) => l.includes(text))).toBe(true);

  test('every page card is in the area of its role, not in the first area, and the zoom names that role', async ({ page, request }) => {
    await scenarioOf(request, 'LIVE');
    await open(page, `/p/${COPPER}?view=build`);
    await expect(pg(page, 'portfolio')).toBeVisible();
    // the area each card sits in (the sign-in gate apart), named by its role: an area is one box on the canvas, "Tenant area", "Property manager console"
    const lanes = await page.evaluate(() => {
      const areas = [...document.querySelectorAll<HTMLElement>('.s-bc [data-key^="area:"]')].map((a) => ({ name: (a.getAttribute('aria-label') ?? '').replace(/ (area|console)$/, ''), r: a.getBoundingClientRect() }));
      const out: Record<string, string[]> = {};
      for (const c of document.querySelectorAll<HTMLElement>('.s-bc [data-key^="page:"]:not([data-key="page:sign-in"])')) {
        const r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        (out[areas.find((a) => x >= a.r.left && x <= a.r.right && y >= a.r.top && y <= a.r.bottom)?.name ?? '?'] ??= []).push(c.dataset.key!.slice(5));
      }
      return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.sort()]));
    });
    expect(lanes).toEqual({
      Landlord: ['my-homes'],
      Tenant: ['my-tenancy'],
      'Property manager': ['landlord-list', 'portfolio', 'property-list', 'repair-board', 'tenancy-list'],
    });
    await press(page, 'page:my-tenancy');
    await expect(page.locator('.s-pm h3 small')).toHaveText('Tenant');
  });

  test('Technical: the spec opens on the manifest, not on the first file by name, and every file in its list has a label', async ({ page, request }) => {
    await scenarioOf(request, 'LIVE');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page, `/p/${COPPER}?view=build`);
    await showSpec(page);
    await expect(path(page)).toHaveAttribute('data-full', `${FOLDER}${COPPER}.manifest.json`);
    await side(page).getByRole('button', { name: 'All files' }).click();
    const options = side(page).getByRole('option');
    await expect(options).toHaveCount(9);
    for (const o of await options.all()) await expect(o.locator('.k-specdoc__opt-w')).not.toHaveText('');
  });

  test('Technical: a press on a page card opens screens.json at it, on a table the manifest at its model, on Sign in the manifest at its settings; the pane turns to the spec only then', async ({ page, request }) => {
    await scenarioOf(request, 'LIVE');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page, `/p/${COPPER}?view=build`);
    await expect(seg(page, 'Checks and log')).toHaveAttribute('aria-pressed', 'true');
    await press(page, 'page:portfolio');
    await expect(seg(page, 'Spec')).toHaveAttribute('aria-pressed', 'true');
    await expect(path(page)).toHaveAttribute('data-full', `${FOLDER}screens.json`);
    await showsAt(page, '"id": "portfolio"');
    await press(page, 'page:tenancy-list');
    await showsAt(page, '"id": "tenancy-list"');   // the same file, another place in it
    await press(page, 'table:Property');
    await expect(path(page)).toHaveAttribute('data-full', `${FOLDER}${COPPER}.manifest.json`);
    await showsAt(page, '"model": "Property"');
    await press(page, 'table:User');   // the canvas has no Sign in gate of its own: the sign-in tables are Sign in's piece
    await expect(path(page)).toHaveAttribute('data-full', `${FOLDER}${COPPER}.manifest.json`);
    await showsAt(page, '"signInPage"');
  });

  test('Technical: a press that finds no file to open leaves the pane on the checks', async ({ page, request }) => {
    await scenarioOf(request, 'LIVE');
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await page.route(new RegExp(`/projects/${COPPER}/spec$`), async (route) => {   // a folder with only its demo data: nothing a piece of the canvas could open
      const res = await route.fetch();
      const body = await res.json();
      await route.fulfill({ response: res, json: { ...body, tree: body.tree.filter((n: { name: string }) => n.name === 'seed') } });
    });
    await open(page, `/p/${COPPER}?view=build`);
    await press(page, 'page:portfolio');
    await expect(side(page).locator('.s-plan-doc')).toHaveAttribute('data-ready', 'true', { timeout: 10_000 });   // the list is read and its first file is there
    await expect(seg(page, 'Checks and log')).toHaveAttribute('aria-pressed', 'true');
    await expect(side(page).locator('.k-checklist')).toBeVisible();
  });
});
