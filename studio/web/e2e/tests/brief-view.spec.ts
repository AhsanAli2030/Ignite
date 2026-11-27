import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test, expect, shot, consoleErrors, drained, caretToEnd } from '../fixtures';
import { MOCK, BRIEF, MESSAGES, EDITS, ANSWERS, PROJECT, scenario, readBrief, withBrief, stubbed, ADD_RECEPTIONIST, RECEPTIONIST, type BriefData } from '../brief-view-kit';
import { settled } from '../settle-kit';

/**
 * The Brief view (src/components/studio/views/brief-view.tsx, views/brief-drawer.tsx, views/brief-canvas.tsx) on the workspace page. An app's (plan mode,
 * docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md): the canvas is the whole panel and plays the interview's film (the app, what it covers,
 * who uses it, the workflows in their module lanes); the brief is a drawer over it, closed until it is asked for (the head's Brief button, a press on a piece,
 * `?sheet=brief`); Studio asks one round of questions on a card in the conversation (thread/batch.tsx) and writes the plan from the answers. A website's keeps the
 * per-turn interview, its brief beside its flow map, and its answers' previews (the last describes).
 * Harbour (`_scenario` DRAFTING) is the interview done unless a test puts its round back (`scenario(…, false)`); the brief's writes are answered here (`stubbed`),
 * so no sentence a test writes reaches the mock store (one copy per server, shared by every spec). Each test sets Harbour's status with `_scenario` first.
 */
/** What studio-shared `events.ts` says (a spec can't import the TypeScript of another package, so it reads the source): how long the server lets an interview run take, and the grace the page adds before it reads the brief for a run it lost. */
const eventsSource = readFileSync(path.join(import.meta.dirname, '..', '..', '..', 'shared', 'src', 'events.ts'), 'utf8');
const constant = (name: string) => Number(new RegExp(`${name} = ([\\d_]+)`).exec(eventsSource)![1].replaceAll('_', ''));
const INTERVIEW_TURN_LIMIT_MS = constant('INTERVIEW_TURN_LIMIT_MS'), INTERVIEW_RUN_GRACE_MS = constant('INTERVIEW_RUN_GRACE_MS');
const thread = (page: Page) => page.locator('.s-thread');
/** The round of questions: the question box docked over the composer, one question at a time, a step per question on its bar, the summary after the last. */
const round = (page: Page) => page.locator('.s-dock').getByRole('region', { name: 'Studio’s questions', exact: true });
const tabs = (page: Page) => round(page).locator('.k-batch__step');
/** The box at its first question (Back until it is there), or at its summary (Next until it is there). */
async function toFirst(page: Page) { for (let k = 0; k < 6 && !/^Question 1 /.test(await round(page).locator('.k-batch__now').innerText()); k++) await round(page).getByRole('button', { name: /^Back$/ }).click(); }
async function toReview(page: Page) { for (let k = 0; k < 6 && (await round(page).locator('.k-batch__now').innerText()) !== 'Review your answers'; k++) await round(page).getByRole('button', { name: /^Next/ }).click(); }
/** The plan's line at the top of the conversation (thread/plan-steps.tsx): "Step 2 of 4 · Answer 3 questions"; `step` is it while it says `label`. */
const steps = (page: Page) => thread(page).locator('[data-plan-steps] .k-planline');
const step = (page: Page, label: RegExp) => steps(page).filter({ has: page.locator('.k-planline__now', { hasText: label }) });
/** Studio's thought line while it reads. */
const thinking = (page: Page) => thread(page).locator('.k-msg__think[data-state="live"]');
/** The canvas head's Approve and build (an app's brief is not a card in the chat). */
const approval = (page: Page) => page.locator('.s-brief-approve');
const doc = (page: Page) => page.locator('.s-brief-doc');
const drawer = (page: Page) => page.locator('#s-brief-drawer');
const toggle = (page: Page) => page.locator('.k-briefpanel__head .s-brief-toggle');
/** A website's map: a page by its id (the flow map). */
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
/** An app's map: the one canvas, where the camera is aimed (`data-aim`: `fit`, `region:roles`, `flow:appointmentFlow`, `lane:bookings`). */
const canvas = (page: Page) => page.locator('.s-brief-canvas');
/** A piece of the canvas by its key (`intro`, `module:bookings`, `role:frontDesk`, `lane:bookings`, `flow:appointmentFlow`, `state:appointmentFlow:BOOKED`). */
const piece = (page: Page, key: string) => page.locator(`.s-brief-canvas [data-key="${key}"]:not(g)`).first();
/** The mark a piece wears (its rule's `--mark`): `lit`, `hot`, `ghost`, `gone`, or '' for none; `absent` when it is not drawn. */
const markOf = (page: Page, key: string) => page.evaluate((k) => {
  const el = document.querySelector(`.s-brief-canvas [data-key="${CSS.escape(k)}"]`);
  return el ? getComputedStyle(el).getPropertyValue('--mark').trim() : 'absent';
}, key);
const camera = (page: Page) => canvas(page).locator('.react-flow__viewport').evaluate((e) => (e as HTMLElement).style.transform);
/** The camera has come to rest (two reads 400 ms apart are the same). */
async function atRest(page: Page) {
  let was = '';
  await expect.poll(async () => { const now = await camera(page); const same = now === was; was = now; return same; }, { message: 'the camera is at rest', intervals: [400], timeout: 15_000 }).toBe(true);
}
type Scene = 'App' | 'Modules' | 'Roles' | 'Workflows' | 'Overview';
/** The canvas's camera on a scene, as the person puts it there: its button at the canvas's foot (the camera flies there and comes to rest). */
async function show(page: Page, scene: Scene) {
  await canvas(page).getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: scene, exact: true }).click();
  await atRest(page);
}
/**
 * The piece `key` in the middle of the canvas's pane, as the person gets it there: its scene's button at the canvas's foot, then drags of the canvas, each less
 * than half the pane, until the piece is in the middle.
 */
async function bring(page: Page, key: string, scene: Scene) {
  const box = async (loc: Locator) => (await loc.boundingBox())!;
  await show(page, scene);
  for (let i = 0; i < 4; i++) {
    const p = await box(canvas(page)), b = await box(piece(page, key));
    const dx = p.x + p.width / 2 - (b.x + b.width / 2), dy = p.y + p.height / 2 - (b.y + b.height / 2);
    if (Math.abs(dx) < 40 && Math.abs(dy) < 40) break;
    const mx = Math.max(20 - p.width / 2, Math.min(p.width / 2 - 20, dx)), my = Math.max(20 - p.height / 2, Math.min(p.height / 2 - 20, dy));
    const [cx, cy] = [p.x + p.width / 2, p.y + p.height / 2];
    await page.mouse.move(cx - mx / 2, cy - my / 2);
    await page.mouse.down();
    await page.mouse.move(cx + mx / 2, cy + my / 2, { steps: 10 });
    await page.mouse.up();
  }
  await page.mouse.move(0, 0);
}
/** The canvas has framed its world (before that it is not shown). */
const fitted = (page: Page) => expect(page.locator('.s-brief-canvas .theater[data-fitted]')).toBeVisible();
/** A question's note: `q-<i>` the brief's own `openQuestions[i]` (on the canvas for an app, on the flow map for a website, where `q-open` is the one being asked). */
const note = (page: Page, id = 'q-open') => page.locator(`:is(.s-brief-canvas, .s-fm) [data-note="${id}"]`);
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);
const input = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });
/** Where the character is: on the composer (home), on the canvas (the film's, on a desk), or somewhere else in the page. */
const standing = (page: Page) => page.evaluate(() => {
  const at = window.Kiln.cinder.live().state().perch as HTMLElement | null;
  return !at ? null : at.matches('.k-composer, .k-rail__foot') ? 'home' : at.closest('.s-brief-canvas') ? 'canvas' : 'elsewhere';
});
/**
 * From now on, every piece of the canvas as it comes and goes (its key, and when, ms from now), every place the camera is aimed at, and the states a token
 * stands on. `came` keeps the first time a key is drawn; `left` when a drawn key is gone.
 */
const record = (page: Page) => page.evaluate(() => {
  type Rec = { came: [string, number][]; left: [string, number][]; aims: string[]; token: string[] };
  const w = window as unknown as { __rec: Rec; __recT?: number };
  if (w.__recT) clearInterval(w.__recT);
  const r: Rec = w.__rec = { came: [], left: [], aims: [], token: [] };
  const t0 = performance.now(), had = new Set<string>(), now = () => Math.round(performance.now() - t0);
  for (const el of document.querySelectorAll('.s-brief-canvas [data-key]')) had.add(el.getAttribute('data-key')!);
  const look = () => {
    const keys = new Set([...document.querySelectorAll('.s-brief-canvas [data-key]')].map((el) => el.getAttribute('data-key')!));
    for (const k of keys) if (!had.has(k)) { had.add(k); r.came.push([k, now()]); }
    for (const k of had) if (!keys.has(k)) { had.delete(k); r.left.push([k, now()]); }
    const aim = document.querySelector('.s-brief-canvas')?.getAttribute('data-aim') ?? '';
    if (r.aims.at(-1) !== aim) r.aims.push(aim);
    for (const el of document.querySelectorAll('.s-brief-canvas .world-token[data-key]')) { const k = el.getAttribute('data-key')!; if (r.token.at(-1) !== k) r.token.push(k); }
  };
  look();
  w.__recT = setInterval(look, 40) as unknown as number;
});
const recorded = (page: Page) => page.evaluate(() => (window as unknown as { __rec: { came: [string, number][]; left: [string, number][]; aims: string[]; token: string[] } }).__rec);

/** The project's page, its brief read (its sentences are in the page, in the drawer for an app, closed unless `brief`) and, for an app, its canvas framed. */
async function open(page: Page, path = '/p/harbour', o: { brief?: boolean } = {}) {
  await page.goto(o.brief ? withBrief(path) : path);
  await expect(page.locator('.s-brief-panel .s-brief-state')).toBeAttached();
  await expect(doc(page).locator('[data-line="roles"]')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  const pane = page.locator('.s-brief-canvas');
  if (await pane.count() && await pane.isVisible()) await expect(pane.locator('.theater[data-fitted]')).toBeVisible();
  if (o.brief) await expect(drawer(page)).toBeVisible();
}

/** The person writes into the sentence that is several fields of the brief (so it is no patch of one) and leaves it. */
const KEEPS = 'It keeps patients, appointments, clinics and invoices.';
async function writeKeeps(page: Page, more = ' and referrals.') {
  const words = doc(page).locator('[data-line="keeps"] .k-briefpiece__text');
  if (!(await drawer(page).isVisible())) await readBrief(page);
  await words.focus();
  await caretToEnd(page);
  await page.keyboard.press('Backspace');   // the full stop
  await page.keyboard.type(more);
  await page.keyboard.press('Escape');
  return words;
}

// a refetch can still be in flight when a test ends: let the stubs go quietly
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a sentence still being saved goes now, to the stubs, not to the one mock store after them
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the Brief view of an app', () => {
  test('sending the round: one POST of the answers, Studio’s thought is up, the brief gains the plan, the film plays its workflows in their lane, then the approval card; the character is the film’s', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING', false);
    const calls = await stubbed(page, request);
    await open(page);
    // while the round waits the brief is what Studio understood (the app, its parts, its people): the film has drawn them, not the workflows
    await expect(round(page)).toBeVisible();
    for (const k of ['intro', 'module:bookings', 'role:physio']) await expect(piece(page, k)).toBeVisible();
    await expect(piece(page, 'flow:appointmentFlow')).toHaveCount(0);
    await expect(doc(page).locator('[data-line="flow-appointment"]')).toHaveCount(0);
    await expect(approval(page)).toHaveCount(0);
    await record(page);
    await toReview(page);
    await round(page).getByRole('button', { name: /Send answers/ }).click();
    await expect.poll(() => calls.answers.length).toBe(1);
    expect(calls.answers[0].answers).toEqual([]);   // nothing changed: every answer keeps Studio's pick
    await expect(thinking(page)).toBeVisible();   // while Studio writes the plan the thread says what it is doing
    await expect(step(page, /^Writing the plan$/)).toBeVisible();
    // the brief gains the plan, and the film plays it: the workflows' lane, the camera on the workflow as it draws, state by state
    await expect(doc(page).locator('[data-line="flow-appointment"]')).toBeAttached({ timeout: 15_000 });
    await expect(piece(page, 'flow:appointmentFlow')).toBeVisible({ timeout: 15_000 });
    await expect(approval(page)).toBeVisible({ timeout: 20_000 });
    await expect(step(page, /^Ready to approve$/)).toBeVisible();
    const r = await recorded(page);
    expect(r.came.some(([k]) => k === 'lane:bookings')).toBe(true);
    expect(r.aims.some((a) => a === 'flow:appointmentFlow' || a === 'lane:bookings' || a === 'region:workflows')).toBe(true);
    expect(calls.answers).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test('while the round waits the composer answers the card: its words go into the open tab’s Other, never to the conversation; Let Studio decide is on the card', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    const calls = await stubbed(page, request);
    const posted: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && MESSAGES.test(r.url())) posted.push(r.postDataJSON().text); });
    await open(page);
    await expect(round(page).getByRole('button', { name: 'Let Studio decide' })).toBeVisible();
    await input(page).fill('Text them a new time');
    await input(page).press('Enter');
    await expect(round(page).locator('.k-batch__opt--writing input')).toHaveValue('Text them a new time');
    await expect(input(page)).toHaveValue('');
    await page.waitForTimeout(300);
    expect(posted).toEqual([]);
    expect(calls.answers).toEqual([]);
    // the description is the trail's first line; it points at no sentence of the brief: a press changes nothing
    const first = thread(page).locator('.k-trail__first'), url = page.url();
    await expect(first).toContainText('Bookings for our six physio clinics');
    await first.click();
    expect(page.url()).toBe(url);
    await expect(doc(page).locator('.is-lit')).toHaveCount(0);
  });

  test('a new project opens on its idea: the trail’s first line, the plan’s steps at Reading your idea, the film’s first scene, and no round yet', async ({ page, request }) => {
    test.setTimeout(60_000);
    const res = await request.post(`${MOCK}/projects`, { data: { line: 'Bookings for dog groomers', pace: 'real' } });
    const { slug } = (await res.json()) as { slug: string };
    try {
      await page.goto(`/p/${slug}`);
      await expect(thread(page).locator('.k-trail__first')).toContainText('Bookings for dog groomers');
      await expect(thread(page).locator('.k-trail__first')).toBeVisible();
      await expect(step(page, /^Reading your idea$/)).toBeVisible();
      await expect(page.locator('.s-dock .k-batch:not([data-arriving])')).toHaveCount(0);
      await expect(piece(page, 'intro')).toBeVisible({ timeout: 20_000 });   // the app's scene, before any question
      await expect(round(page)).toBeVisible({ timeout: 40_000 });
      await expect(step(page, /^Answer 2 questions$/)).toBeVisible();
    } finally {
      await page.goto('about:blank');
      await request.post(`${MOCK}/_scenario`, { data: { slug, forget: true } });
    }
  });

  test('answers that never reach Studio say so once, the card keeps them, and the next Send still goes', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    const calls = await stubbed(page, request, { answers: { fail: 1 } });
    await open(page);
    await toFirst(page);
    await round(page).locator('.k-batch__opt').nth(1).click();   // the person's own pick on the first question
    await toReview(page);
    const send = round(page).getByRole('button', { name: /Send answers/ });
    await send.click();
    await expect(page.locator('.k-toast')).toHaveText('Studio isn’t answering. Try again when it is back.');   // the connection failed: that is what happened, and it is what is said
    await expect(round(page)).toBeVisible();
    await expect(tabs(page).first()).toHaveAttribute('data-mark', 'yours');   // what was chosen is kept
    await send.click();
    await expect.poll(() => calls.answers.length).toBe(2);
    expect(calls.answers[1].answers).toEqual(calls.answers[0].answers);
    await expect(approval(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.k-toast')).toHaveCount(1);
  });

  test('a brief that doesn’t load says so in one sentence, with Try again, in the panel: the button asks at once, and the brief is back when Studio answers', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'DRAFTING');
    const reads: number[] = [];
    await page.route(BRIEF, (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      reads.push(Date.now());
      return route.fulfill({ status: 500, json: { message: 'boom' } });
    });
    await page.goto('/p/harbour');
    const failed = page.locator('.s-panel .s-statepanel');
    await expect(failed).toContainText('The brief couldn’t be loaded.', { timeout: 15_000 });
    await expect(failed).not.toContainText('boom');
    const again = failed.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    // the brief is also asked again by itself every 4 s (a read, and the provider's one retry 0.8 s later). Press just after one whole cycle, so the next is 4 s away
    // and a read within a second of the press is the button's
    const seen = reads.length;
    await expect.poll(() => reads.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(seen + 2);
    const before = reads.length;
    await again.click();
    await expect.poll(() => reads.length, { timeout: 1000 }).toBeGreaterThan(before);
    await page.unrouteAll({ behavior: 'ignoreErrors' });   // Studio answers
    await expect(piece(page, 'intro')).toBeVisible({ timeout: 15_000 });   // the canvas is back, and the brief in its drawer
    await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeAttached();
  });

  test('an app’s head counts no questions: while the round waits the plan’s steps say how many, and the head says Ready to approve only once the interview is done', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    await open(page);
    const head = page.locator('.s-panel .k-briefpanel__head'), count = head.locator('.k-briefpanel__meta[aria-live="polite"]');
    await expect(count).toHaveText('');
    await expect(count).toBeAttached();   // the live region is there, saying nothing
    await expect(head).not.toContainText('more question');
    await expect(head).not.toContainText('Ready to approve');
    await expect(head).not.toContainText('%');
    await expect(steps(page).locator('.k-planline__words')).toHaveText(/^Step 2 of 4\s*·\s*Answer 3 questions$/);
    await expect(step(page, /^Answer 3 questions$/)).toBeVisible();
    await scenario(request, 'DRAFTING');
    await open(page);
    await expect(head).toContainText('Ready to approve');
    await expect(count).toHaveText('');
    await expect(step(page, /^Ready to approve$/)).toBeVisible();
    await expect(steps(page).locator('.k-planline__words')).toHaveText(/^Step 4 of 4\s*·\s*Ready to approve$/);
  });

  test('"Ready to approve" when the brief is ready: no count and no percentage', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');   // Harbour's interview is done, its brief ready
    await open(page);
    const head = page.locator('.s-panel .k-briefpanel__head');
    await expect(head).toContainText('Ready to approve');
    await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
    await expect(head).not.toContainText('more question');
    await expect(head).not.toContainText('covered');
  });

  test('the mock’s `left` is the API’s: none for an app (plan mode asks one round, not a count of turns), the site interview’s own count for a website', async ({ request, page }) => {
    for (const slug of ['harbour', 'fieldnote', 'tidemark']) expect(((await (await request.get(`${MOCK}/projects/${slug}/brief`)).json()) as { left: number | null }).left, slug).toBeNull();
    await scenario(request, 'DRAFTING', false);
    expect(((await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { left: number | null }).left).toBeNull();   // asking: still none
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'marrowgrain', status: 'DRAFTING' } })).ok()).toBe(true);
    expect(((await (await request.get(`${MOCK}/projects/marrowgrain/brief`)).json()) as { left: number | null }).left).toBeGreaterThan(0);
    await page.goto('/p/fieldnote');
    await expect(page.locator('.s-panel .k-briefpanel__head .k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
  });

  test('an API with no count shows none, never the percentage', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    await page.route(BRIEF, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const body = (await (await route.fetch()).json()) as { left?: number | null };
      delete body.left;
      await route.fulfill({ json: body });
    });
    await open(page);
    const head = page.locator('.s-panel .k-briefpanel__head');
    await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
    await expect(head).not.toContainText('covered');
    await expect(head).not.toContainText('%');
  });

  test('while the brief is read again (Studio wrote what it would not take) the head stays as it is, and does not move', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request, { edit: { error: 'unsaved', patch: ADD_RECEPTIONIST } });
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await open(page);
    const state = page.locator('.s-panel .k-briefpanel__head .s-brief-state');
    await expect(state).toContainText('Ready to approve');
    const box = await state.boundingBox(), before = reads;
    await writeKeeps(page);
    await expect.poll(() => reads).toBeGreaterThan(before);   // the brief is being read again (slowly: the stub holds it 900 ms)
    for (const wait of [0, 300, 300]) {
      await page.waitForTimeout(wait);
      await expect(state).toContainText('Ready to approve');
      expect(await state.boundingBox()).toEqual(box);
    }
    await expect(page.locator('.k-toast')).toHaveText('Studio couldn’t save that to the brief.');
    await expect(state).toContainText('Ready to approve');
  });

  test('a count that is not a count (below one) says nothing rather than something wrong', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    await page.route(BRIEF, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      await route.fulfill({ json: { ...(await (await route.fetch()).json()), left: -2 } });
    });
    await open(page);
    await expect(page.locator('.s-panel .k-briefpanel__head .k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
  });

  test('the brief and the canvas light each other: a mention, a sentence, a part, a person, a workflow', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request);
    await open(page, '/p/harbour', { brief: true });
    const lit = (key: string) => expect.poll(() => markOf(page, key));
    // a person's mention lights their card; every place the brief names them lights too
    const desk = doc(page).locator('.k-mention[data-ref="role:frontDesk"]').first();
    await desk.hover();
    await lit('role:frontDesk').toBe('lit');
    await lit('role:physio').toBe('');
    await expect(desk).toHaveClass(/is-lit/);
    // a record's mention lights its workflow and the part that keeps it
    await doc(page).locator('.k-mention[data-ref="rec:appointment"]').first().hover();
    await lit('flow:appointmentFlow').toBe('lit');
    await lit('module:bookings').toBe('lit');
    await lit('role:frontDesk').toBe('');
    // the workflow's own sentence lights the workflow
    await page.mouse.move(0, 0);
    await lit('flow:appointmentFlow').toBe('');
    await doc(page).locator('[data-line="flow-appointment"] .k-briefpiece__text').hover();
    await lit('flow:appointmentFlow').toBe('lit');
    // a person's card lights their sentence and where the brief names them; a part lights what names its records; each where the camera frames it
    await bring(page, 'role:frontDesk', 'Roles');
    await piece(page, 'role:frontDesk').hover();
    await expect(doc(page).locator('[data-line="roles"] > .k-briefpiece__text')).toHaveClass(/is-lit/);
    await expect(desk).toHaveClass(/is-lit/);
    await lit('role:frontDesk').toBe('lit');
    await bring(page, 'module:clinics', 'Modules');
    await piece(page, 'module:clinics').hover();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);
    await expect(doc(page).locator('.is-lit')).toHaveCount(0);
  });

  test('a press on a piece opens the brief on its first sentence and keeps both lit until Esc', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request);
    await open(page);
    await expect(drawer(page)).toBeHidden();
    const sentence = doc(page).locator('[data-line="roles"] > .k-briefpiece__text');   // the people's sentence: it names the physio
    await bring(page, 'role:physio', 'Roles');
    await piece(page, 'role:physio').click();
    await expect(drawer(page)).toBeVisible();   // the press opens the drawer, on the sentence
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(sentence).toBeInViewport();
    await expect(sentence).toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);   // held: leaving the canvas keeps both lit
    await expect(sentence).toHaveClass(/is-lit/);
    expect(await markOf(page, 'role:physio')).toBe('lit');
    await page.keyboard.press('Escape');
    await expect(sentence).not.toHaveClass(/is-lit/);
    await expect.poll(() => markOf(page, 'role:physio')).toBe('');
  });

  test('while a sentence is being written, the canvas lights it without moving the caret or the page', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await stubbed(page, request);
    await open(page, '/p/harbour', { brief: true });
    const rule = doc(page).locator('[data-line="rule-0"] .k-briefpiece__text');
    await rule.focus();
    await caretToEnd(page);
    const before = await page.evaluate(() => ({ top: document.querySelector('.s-brief-drawer .s-brief-body')!.scrollTop, at: getSelection()!.focusOffset }));
    // (the scene flown to with its button, pressed without taking the focus; the pointer onto the card)
    await canvas(page).getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: 'Roles', exact: true }).dispatchEvent('click');
    await atRest(page);
    const card = (await piece(page, 'role:physio').boundingBox())!;
    await page.mouse.move(card.x + card.width / 2, card.y + Math.min(40, card.height / 2));
    await expect(doc(page).locator('[data-line="roles"] > .k-briefpiece__text')).toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);
    await expect(rule).toBeFocused();
    expect(await page.evaluate(() => ({ top: document.querySelector('.s-brief-drawer .s-brief-body')!.scrollTop, at: getSelection()!.focusOffset }))).toEqual(before);
    await page.keyboard.type(' ever');
    await expect(rule).toHaveText('A physio is never booked twice at once ever');
    expect(calls.patch).toEqual([]);
  });

  test('the brief is not in the chat: one line says the plan is ready, Approve and build is in the canvas head, and what Studio decided is at the top of the brief', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await open(page);
    await expect(thread(page).locator('.k-msg__text').filter({ hasText: 'Your plan is ready. Check it on the canvas, then press Approve and build' })).toBeVisible();
    await expect(thread(page).locator('.k-approval, .k-understood, .k-noted')).toHaveCount(0);
    await expect(approval(page)).toBeVisible();
    await expect(approval(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('.k-briefpanel__head')).toContainText('Ready to approve');
    await toggle(page).click();
    await expect(drawer(page).locator('.s-brief-decided li')).toHaveText([/^Sign-in: staff are invited/, 'Patients can move or cancel up to 24 hours before', 'A physio is never booked twice at once', 'Each clinic keeps its own opening hours']);
  });

  test('an approval that finds the brief changed is one sentence, and the brief is read again for the person to look at', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await page.route(new RegExp(`/api/mock/studio/projects/harbour/brief/approve$`), (r) => r.fulfill({ status: 409, json: { message: 'The brief changed while you were approving it. Have a look, then approve again.' } }));
    await open(page);
    const before = reads;
    await approval(page).click();
    await expect(page.locator('.k-toast')).toHaveText('The brief changed while you were approving it. Have a look, then approve again.');
    await expect.poll(() => reads).toBeGreaterThan(before);
    await expect(approval(page)).not.toHaveAttribute('aria-disabled', 'true');   // it can be approved again
    expect(params(page).view).not.toBe('plan');   // still on the brief
  });

  test('when the brief is ready, "Approve and build" waits in the canvas head (⌘↵ too); approving opens the build', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');   // Harbour's interview is done, its brief complete enough to approve
    await open(page);
    await expect(page.locator('.k-briefpanel__head')).toContainText('Ready to approve');
    await expect(approval(page)).toBeVisible();
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await page.goto('/p/harbour?view=brief');
    await expect(approval(page)).toHaveCount(0);
    await expect(thread(page).locator('.k-approval')).toHaveAttribute('data-state', 'done');
    await expect(thread(page).locator('.k-approval__line')).toContainText('Brief approved');
  });

  test('words written into the brief are an edit, not a change request: POST /brief/edits, the approval card and the thread stay as they were, and the film plays what Studio recorded', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    const calls = await stubbed(page, request, { edit: { patch: ADD_RECEPTIONIST, hold: 300 } });
    const posted: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && MESSAGES.test(r.url())) posted.push(r.postDataJSON().text); });
    let messageReads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && MESSAGES.test(r.url())) messageReads++; });
    await open(page, '/p/harbour', { brief: true });
    const card = await approval(page).elementHandle();
    const lines = await thread(page).innerText();
    const readsBefore = messageReads;
    await expect(piece(page, `role:${RECEPTIONIST.key}`)).toHaveCount(0);
    await record(page);

    await writeKeeps(page);
    await expect.poll(() => calls.edits).toEqual(['It keeps patients, appointments, clinics and invoices and referrals.']);
    expect(posted).toEqual([]);   // not a change request in the conversation
    expect(calls.patch).toEqual([]);      // and not one field of the brief
    // what Studio recorded shows in the brief, and the film plays it: the camera on the people, the new card drawn in
    await expect(doc(page).locator(`.k-mention[data-ref="role:${RECEPTIONIST.key}"]`).first()).toBeAttached();
    await expect(piece(page, `role:${RECEPTIONIST.key}`)).toBeVisible({ timeout: 8000 });
    expect((await recorded(page)).aims).toContain('region:roles');
    // the card is the one that was waiting: same element, still approvable; the thread has no new line
    expect(await card!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(approval(page)).toBeEnabled();
    expect(await thread(page).innerText()).toBe(lines);
    // the conversation is not read again: an edit is not part of it
    await page.waitForTimeout(300);
    expect(messageReads).toBe(readsBefore);
    await expect(page.locator('.k-toast')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('"Take out: …" of a sentence that is several fields is an edit too; the composer’s words are a change request', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await stubbed(page, request, { edit: {} });
    const posted: string[] = [];
    await page.route(MESSAGES, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      posted.push(route.request().postDataJSON().text);
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'edit.done', applied: 0 })}\n\n` });
    });
    await open(page, '/p/harbour', { brief: true });
    const words = doc(page).locator('[data-line="keeps"] .k-briefpiece__text');
    await words.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.edits).toEqual([`Take out: ${KEEPS}`]);
    expect(posted).toEqual([]);
    expect(calls.patch).toEqual([]);
    // the composer's words, once the interview is done, are a change asked of Studio: /messages, and no edit
    await input(page).fill('Their week, by clinic');
    await input(page).press('Enter');
    await expect.poll(() => posted).toEqual(['Their week, by clinic']);
    expect(calls.edits).toHaveLength(1);
  });

  test('an edit written while Studio writes the plan waits its turn, and its words stay on the page meanwhile', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    const calls = await stubbed(page, request, { edit: { patch: { path: 'rules.-', value: { text: 'Studio’s reading', kind: 'validation' } } } });
    await open(page);
    await toReview(page);
    await round(page).getByRole('button', { name: /Send answers/ }).click();
    await expect.poll(() => calls.answers.length).toBe(1);
    await expect(thinking(page)).toBeVisible();
    // Studio is still reading the answers: words written into the brief (its people, a sentence of several fields) wait for it
    await readBrief(page);
    const words = doc(page).locator('[data-line="roles"] .k-briefpiece__text');
    await words.focus();
    await caretToEnd(page);
    await page.keyboard.type(' Receptionists too.');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    expect(calls.edits).toEqual([]);        // not interleaved with the read
    await expect(words).toContainText('Receptionists too');   // kept on the page
    await expect.poll(() => calls.edits, { timeout: 20_000 }).toHaveLength(1);
    expect(calls.edits[0]).toContain('Receptionists too.');
    await expect(approval(page)).toBeVisible();
    await expect(doc(page).locator('.k-briefpiece__text', { hasText: 'Studio’s reading' })).toHaveCount(1);   // what it recorded
    await expect(page.locator('.k-toast')).toHaveCount(0);
  });

  const DROPPED = 'The connection dropped. Check the brief before writing that again.';
  for (const [name, edit, toast, live] of [
    ['an interviewer that fails', { error: 'read' }, 'Studio couldn’t read that.', false],
    ['a request the server refuses', { error: 'status' }, 'Studio couldn’t read that.', false],
    ['a brief that does not take what was shown', { error: 'unsaved', patch: ADD_RECEPTIONIST }, 'Studio couldn’t save that to the brief.', true],
    ['words with nothing in them to record', {}, 'Studio read that, but it changed nothing in the brief.', false],
    ['a stream that ends with neither edit.done nor an error', { error: 'ends', patch: ADD_RECEPTIONIST }, DROPPED, false],   // the whole stream is in at once: what it showed is gone before it can be looked for (the cut stream, below, shows it)
  ] as const) {
    test(`${name}: one sentence, the brief is read again so the page does not keep what the brief does not have, and the approval card stands`, async ({ page, request }) => {
      await scenario(request, 'DRAFTING');
      const calls = await stubbed(page, request, { edit });
      const posted: string[] = [];
      page.on('request', (r) => { if (r.method() === 'POST' && MESSAGES.test(r.url())) posted.push(r.postDataJSON().text); });
      let reads = 0;
      page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
      await open(page, '/p/harbour', { brief: true });
      const before = reads, lines = await thread(page).innerText();
      const words = await writeKeeps(page);
      await expect.poll(() => calls.edits).toHaveLength(1);
      if (live) await expect(doc(page).locator(`.k-mention[data-ref="role:${RECEPTIONIST.key}"]`).first()).toBeAttached();   // shown as Studio wrote it
      await expect(page.locator('.k-toast')).toHaveText(toast);
      await expect.poll(() => reads).toBeGreaterThan(before);
      await expect(words).toHaveText(KEEPS);   // built again from the brief: the sentence is the one the brief has
      await expect(doc(page).locator(`.k-mention[data-ref="role:${RECEPTIONIST.key}"]`)).toHaveCount(0);
      await expect(page.locator('.k-toast')).toHaveCount(1);
      expect(posted).toEqual([]);
      expect(await thread(page).innerText()).toBe(lines);
      await expect(approval(page)).not.toHaveAttribute('aria-disabled', 'true');
      // and the next edit still goes
      await writeKeeps(page, ' and again.');
      await expect.poll(() => calls.edits).toHaveLength(2);
    });
  }

  test('a connection that fails before an answer comes: the words never reached Studio, so they stay in the document, marked, the approval card stands, and nothing is read again', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await stubbed(page, request, { edit: { error: 'drop' } });
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await open(page, '/p/harbour', { brief: true });
    const before = reads, lines = await thread(page).innerText();
    const words = await writeKeeps(page);
    await expect.poll(() => calls.edits).toHaveLength(1);
    await expect(page.locator('.k-toast')).toHaveText('Studio isn’t answering. What you wrote stays here, and goes when it is back.');
    await expect(words).toContainText('and referrals');   // kept: it is unsent, not lost
    await expect(doc(page).locator('[data-line="keeps"]')).toHaveAttribute('data-unsent', '');
    await page.waitForTimeout(600);
    expect(reads).toBe(before);   // nothing changed on the server: nothing to read
    expect(await thread(page).innerText()).toBe(lines);
    await expect(approval(page)).not.toHaveAttribute('aria-disabled', 'true');
  });

  /** A server that starts an edit's stream and then drops the socket under it: what `route.fulfill` cannot do. */
  async function cutting(frames: object[]) {
    const server = http.createServer((req, res) => {
      const cors = { 'access-control-allow-origin': req.headers.origin ?? '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' };
      if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
      req.resume();
      res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
      res.write(frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join(''));
      setTimeout(() => res.destroy(), 150);   // the connection goes: no edit.done, no end of stream
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/edits`, close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
  }

  test('a stream cut mid-way is not a failure: the dropped-connection sentence once, the brief read at once and again when the server’s run would have ended, and the next edit still goes', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const cut = await cutting([{ type: 'brief.patch', ...ADD_RECEPTIONIST }]);
    try {
      await page.clock.install();   // the second reading is 240 s away: the page's clock is ours to move
      const calls = await stubbed(page, request, { edit: { error: 'cut', cut: cut.url, patch: ADD_RECEPTIONIST } });
      let reads = 0;
      page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
      await open(page, '/p/harbour', { brief: true });
      const before = reads, lines = await thread(page).innerText();
      const words = await writeKeeps(page);
      await expect.poll(() => calls.edits).toHaveLength(1);
      await expect(doc(page).locator(`.k-mention[data-ref="role:${RECEPTIONIST.key}"]`).first()).toBeAttached();   // what arrived before the cut was shown
      await expect(page.locator('.k-toast')).toHaveText('The connection dropped. Check the brief before writing that again.');   // not "couldn’t read that": the server may still be at it
      await expect.poll(() => reads).toBe(before + 1);   // read at once
      await expect(words).toHaveText(KEEPS);   // the page is the brief as the server has it now
      await expect(doc(page).locator(`.k-mention[data-ref="role:${RECEPTIONIST.key}"]`)).toHaveCount(0);
      expect(await thread(page).innerText()).toBe(lines);
      // not again until the server's run would have timed out and saved (its limit and the grace for the kill and the save), then once
      await page.clock.fastForward(INTERVIEW_TURN_LIMIT_MS + INTERVIEW_RUN_GRACE_MS - 1000);
      await page.waitForTimeout(300);
      expect(reads).toBe(before + 1);
      await page.clock.fastForward(2000);
      await expect.poll(() => reads).toBe(before + 2);
      await page.waitForTimeout(300);
      expect(reads).toBe(before + 2);
    } finally {
      await cut.close();
    }
  });

  test('(Review Focus 5) "1", "[" and Esc in the composer or a brief sentence pick nothing on the round and go nowhere', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    const calls = await stubbed(page, request);
    await open(page);
    let navigations = 0;
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations++; });
    const url = page.url();
    const picked = await round(page).locator('.k-batch__opt[data-on]').count();

    await input(page).click();
    await page.keyboard.type('1[');
    await page.keyboard.press('Escape');
    await expect(input(page)).toHaveValue('1[');
    await expect(input(page)).toBeFocused();

    await readBrief(page);
    const line = doc(page).locator('.k-briefpanel__lede .k-briefpiece__text');   // the one line: a single field
    await line.focus();
    await caretToEnd(page);
    await page.keyboard.type(' 1[');
    await expect(line).toContainText(' 1[');
    await page.keyboard.press('Escape');   // leaving the sentence saves it: a patch, not an answer
    await expect.poll(() => calls.patch.length).toBe(1);

    await page.waitForTimeout(300);
    expect(calls.answers).toEqual([]);
    await expect(round(page).locator('.k-batch__opt[data-on]')).toHaveCount(picked);
    await expect(tabs(page).first()).toHaveAttribute('data-mark', 'studio');
    expect(new URL(page.url()).pathname).toBe(new URL(url).pathname);
    expect(navigations).toBeLessThanOrEqual(1);   // (opening the drawer writes `sheet=brief` into the address: nothing else goes anywhere)
  });

  test('"Ask me about it" while the round waits goes with the answers, in the note: nothing is sent before them', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    const calls = await stubbed(page, request);
    const posted: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && MESSAGES.test(r.url())) posted.push(r.postDataJSON().text); });
    await open(page, '/p/harbour', { brief: true });
    const act = doc(page).locator('.k-lintnote__act').first();
    const words = (await act.evaluate((el) => el.closest('.k-lintnote')?.querySelector('.k-lintnote__text, p')?.textContent ?? '')).trim();
    await act.click();
    await page.waitForTimeout(300);
    expect(posted).toEqual([]);   // a question for Studio waits for the round: it is not a message of its own
    expect(calls.edits).toEqual([]);   // and not an edit
    await toReview(page);
    const noteBox = round(page).locator('.k-batch__note textarea');
    await expect(noteBox).not.toHaveValue('');
    await round(page).getByRole('button', { name: /Send answers/ }).click();
    await expect.poll(() => calls.answers.length).toBe(1);
    expect(calls.answers[0].note).not.toBe('');
  });

  test('while Studio plans, the brief is read, not written: no text to write in, no Add rows', async ({ page, request }) => {
    await scenario(request, 'SPECCING');
    await open(page, '/p/harbour?view=brief');
    await expect(doc(page)).toHaveAttribute('data-readonly', '');
    await expect(doc(page).locator('[contenteditable="true"]')).toHaveCount(0);
    await expect(doc(page).locator('.k-briefadd')).toHaveCount(0);
    await expect(page.locator('.k-briefpanel__head')).toContainText('approved');
    await expect(thread(page).locator('.k-approval')).toHaveAttribute('data-state', 'done');
    await expect(round(page)).toHaveCount(0);
  });

  test('an app’s brief is a drawer over the canvas, closed by default: the head’s Brief button opens and closes it, Esc closes it, ?sheet=brief opens it, and closing it keeps the view', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await open(page);
    await expect(drawer(page)).toBeHidden();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas(page)).toBeVisible();
    await expect(page.locator('.s-brief-split')).toHaveCount(0);   // no column beside the canvas: it has the whole panel
    await toggle(page).click();
    await expect(drawer(page)).toBeVisible();
    await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
    expect(params(page).sheet).toBe('brief');
    await expect(canvas(page)).toBeVisible();   // non-modal: the canvas is still there beside it
    await drawer(page).getByRole('button', { name: 'Close the brief' }).click();
    await expect(drawer(page)).toBeHidden();
    await expect(toggle(page)).toBeFocused();   // a close made by code gives the focus to the toggle
    expect(params(page).sheet).toBeUndefined();
    // Esc, with the focus in the drawer
    await toggle(page).click();
    await expect(drawer(page)).toBeVisible();
    await drawer(page).getByRole('button', { name: 'Close the brief' }).focus();
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    // the deep link opens the brief view with its drawer open; closing it leaves the view where it is
    await page.goto('/p/harbour?sheet=brief');
    await expect(drawer(page)).toBeVisible();
    await toggle(page).click();
    await expect(drawer(page)).toBeHidden();
    await expect.poll(() => params(page)).toEqual({ view: 'brief' });
  });

  test('on a phone the canvas has the panel and the brief drawer covers it whole; the page does not widen', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await expect(page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' })).toHaveCount(0);   // no Brief · Map: that is a website's
    await expect(canvas(page)).toBeVisible();
    await expect(piece(page, 'intro')).toBeVisible();
    await toggle(page).click();
    await expect(drawer(page)).toBeVisible();
    const panel = (await page.locator('.s-brief-panel .s-panel-body').boundingBox())!, d = (await drawer(page).boundingBox())!;
    expect(d.width).toBeGreaterThanOrEqual(panel.width - 2);   // the whole panel
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // Cinder's home is out of sight with the conversation: it is not drawn over the canvas
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown)).toBe(false);
    await page.waitForTimeout(300);
    await shot(page, 'brief-view-390');
  });

  test('(Review Focus 1) a 40-character part name is cut inside its card on the canvas, never over the card next to it', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const label = 'Bookings at the front desk of all six sit';
    expect(label).toHaveLength(41);
    const name = label.slice(0, 40);
    await stubbed(page, request, { brief: (b) => { (b as unknown as { modules: { key: string; label: string }[] }).modules.find((m) => m.key === 'bookings')!.label = name; } });
    await open(page);
    await bring(page, 'module:bookings', 'Modules');
    const card = piece(page, 'module:bookings'), title = card.locator('h3 span').last();
    await expect(title).toHaveText(name);
    const box = (await card.boundingBox())!, inner = (await title.boundingBox())!, next = (await piece(page, 'module:clinics').boundingBox())!;
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width);
    expect(inner.y + inner.height).toBeLessThanOrEqual(box.y + box.height);
    expect(inner.x + inner.width).toBeLessThan(next.x);
  });
});

type Held = { text: string; label?: string; about?: string };
/** Harbour's brief as the server answers it, holding these open questions. */
const holding = (...held: Held[]) => (b: BriefData) => { (b as unknown as { openQuestions: Held[] }).openQuestions = held; };

/**
 * The questions the brief holds open, as dashed notes on the canvas (item 6), each on the piece it is about: on an app's film a note sits on its card's top edge
 * (a part, a person, a workflow), a pin while the camera is far off, its words close up (its size on screen is the same at any zoom); several on one piece are one
 * note that counts them. An app's round of questions is on its card in the conversation, never a note. A website's flow map hangs them in cells (the last test).
 */
test.describe('open questions on the canvas', () => {
  const box = async (loc: Locator) => (await loc.boundingBox())!;
  const looks = (loc: Locator) => loc.evaluate((e) => { const c = getComputedStyle(e); return { line: c.borderTopColor, style: c.borderTopStyle }; });
  /** A design token as the browser computes it, to compare with what a piece wears. */
  const token = (page: Page, name: string) => page.evaluate((n) => { const d = document.createElement('div'); d.style.color = `var(--${n})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, name);
  /**
   * The words of the map that Cinder's drawn body covers: the body's pixels (its svg's rects) against the text of every `[data-key]` piece and every note.
   * Empty while Cinder is not on screen.
   */
  const covered = (page: Page) => page.evaluate(() => {
    if (!window.Kiln.cinder.live().state().shown) return [];
    const px = [...document.querySelectorAll('.k-cinder-live__body svg rect')].map((r) => r.getBoundingClientRect()).filter((r) => r.width > 0);
    if (!px.length) return [];
    const body = { l: Math.min(...px.map((r) => r.left)), r: Math.max(...px.map((r) => r.right)), t: Math.min(...px.map((r) => r.top)), b: Math.max(...px.map((r) => r.bottom)) };
    const out: string[] = [], range = document.createRange();
    for (const piece of document.querySelectorAll<HTMLElement>('.s-cv-note')) {
      for (const walk = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT); walk.nextNode();) {
        const text = walk.currentNode as Text;
        if (!/\S/.test(text.data)) continue;
        range.selectNodeContents(text);
        for (const q of range.getClientRects()) if (Math.min(body.r, q.right) - Math.max(body.l, q.left) > 1 && Math.min(body.b, q.bottom) - Math.max(body.t, q.top) > 1) out.push(`${piece.dataset.note}: ${text.data.trim()}`);
      }
    }
    return [...new Set(out)];
  });
  /** Two boxes share ground. */
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
  /** A note sits on its piece: on its top edge, towards its right. */
  const onIt = async (n: Locator, p: Locator) => {
    const [a, b] = [await box(n), await box(p)];
    const cx = a.x + a.width / 2, cy = a.y + a.height / 2;
    return Math.abs(cy - b.y) < 3 && cx > b.x && cx <= b.x + b.width + 1;
  };
  /** The camera close up on a piece (a wheel over it, as the person would): notes show their words. */
  const closeUp = async (page: Page, key: string) => {
    const b = await box(piece(page, key));
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(60); }
  };
  const LEAVE = { text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'rec:invoice' };
  const LUNCH = { text: 'Who covers the front desk at lunch?', label: 'Lunch cover?', about: 'role:frontDesk' };

  test('a question the brief holds open is a dashed note on the piece it is about; hovering shows the whole question and lights its piece; close up its words show', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request, { brief: holding(LEAVE, LUNCH) });
    await open(page);
    const leave = note(page, 'q-0'), lunch = note(page, 'q-1');
    await expect(leave).toHaveText('Leave counts as covered?');
    await expect(lunch).toHaveText('Lunch cover?');
    await expect(leave).toHaveAttribute('role', 'note');
    await expect(leave).not.toHaveAttribute('data-asking', '');
    // where: on the piece each is about (the invoices: the part that keeps them; the front desk: their card)
    await expect(leave).toHaveAttribute('data-of', 'module:billing');
    await expect(lunch).toHaveAttribute('data-of', 'role:frontDesk');
    await bring(page, 'module:billing', 'Modules');
    expect(await onIt(leave, piece(page, 'module:billing'))).toBe(true);
    // dashed, quiet (the ember line is for the question being asked: an app asks on its card)
    const l = await looks(leave);
    expect(l.style).toBe('dashed');
    expect(l.line).toBe(await token(page, 'line-control'));
    // the tooltip is the whole question, and the piece it is about lights with it
    await leave.hover();
    await expect(page.locator('#k-tip')).toHaveText(LEAVE.text);
    await expect.poll(() => markOf(page, 'module:billing')).toBe('lit');
    await page.mouse.move(0, 0);
    await expect.poll(() => markOf(page, 'module:billing')).toBe('');
    // close up its words show, at the same size on screen
    await closeUp(page, 'module:billing');
    await expect(leave).toHaveAttribute('data-near', '');
    await expect(leave.locator('.s-cv-note__t')).toBeVisible();
    expect((await box(leave)).height).toBeLessThan(30);
    await bring(page, 'role:frontDesk', 'Roles');
    expect(await onIt(lunch, piece(page, 'role:frontDesk'))).toBe(true);
  });

  test('while the round waits its questions are on the card, never notes on the canvas; the ones the brief holds stay on their pieces through the answers', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    await stubbed(page, request, { brief: holding(LUNCH) });
    await open(page);
    await expect(round(page)).toBeVisible();
    await expect(page.locator('.s-cv-note[data-asking]')).toHaveCount(0);
    await expect(note(page, 'q-open')).toHaveCount(0);
    await expect(note(page, 'q-0')).toHaveText('Lunch cover?');
    await toReview(page);
    await round(page).getByRole('button', { name: /Send answers/ }).click();
    await expect(piece(page, 'flow:appointmentFlow')).toBeVisible({ timeout: 15_000 });   // the plan is written
    await expect(note(page, 'q-0')).toHaveText('Lunch cover?');
    await expect(note(page, 'q-0')).toHaveAttribute('data-of', 'role:frontDesk');
    await expect(page.locator('.s-cv-note[data-asking]')).toHaveCount(0);
  });

  test('a ref that names nothing falls back to the words, then to nothing; a question the brief holds stays a sentence either way', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request, { brief: holding(
      { text: 'Who pays the deposit?', label: 'Who pays?', about: 'page:nowhere' },
      { text: 'Do invoices go out on the day?', about: 'page:ghost' },
      { text: 'What does the physio see first?', about: 'role:physio' },
    ) });
    await open(page);
    await expect(doc(page).locator('[data-line^="open-"]')).toHaveCount(3);
    await expect(note(page, 'q-0')).toHaveCount(0);   // names nothing, and its words name nothing
    await expect(note(page, 'q-1')).toHaveText('Do invoices go out on the day?');   // its words name the invoices: the part that keeps them
    await expect(note(page, 'q-1')).toHaveAttribute('data-of', 'module:billing');
    await expect(note(page, 'q-2')).toHaveAttribute('data-of', 'role:physio');   // role:physio: their card
  });

  test('at 1440, the film at rest with notes on it, the character covers none of the notes’ words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request, { brief: holding(LEAVE, LUNCH) });
    await open(page);
    await expect(note(page, 'q-0')).toBeAttached();
    await settled(page);
    expect(await covered(page)).toEqual([]);
  });

  test('at 1100, the whole canvas (Overview) has every note inside the pane, and the character covers none of their words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request, { brief: holding(LEAVE, LUNCH) });
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await settled(page);
    await show(page, 'Overview');
    await settled(page);
    const pane = await box(canvas(page));
    for (const n of [note(page, 'q-0'), note(page, 'q-1')]) {
      const b = await box(n);
      expect(b.x >= pane.x && b.x + b.width <= pane.x + pane.width && b.y >= pane.y && b.y + b.height <= pane.y + pane.height).toBe(true);
    }
    expect(await covered(page)).toEqual([]);
  });

  test('ten open questions about one person are one note on their card that counts them, with every question in its tooltip; it covers no other note', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const many = Array.from({ length: 10 }, (_, i) => ({ text: `Question ${i + 1} about the front desk?`, label: `Question ${i + 1}?`, about: 'role:frontDesk' }));
    await stubbed(page, request, { brief: holding(...many, { text: 'Who pays the deposit?', label: 'Who pays?', about: 'role:patient' }) });
    await open(page);
    await expect(doc(page).locator('[data-line^="open-"]')).toHaveCount(11);
    await expect(page.locator('.s-cv-note')).toHaveCount(2);
    const desk = note(page, 'q-0');
    await expect(desk).toHaveAttribute('data-notes', Array.from({ length: 10 }, (_, i) => `q-${i}`).join(' '));
    await expect(desk.locator('.s-cv-note__n')).toHaveText('10');
    await expect(desk).toHaveAttribute('data-tip', many.map((q) => q.text).join(' · '));
    await bring(page, 'role:frontDesk', 'Roles');
    expect(await onIt(desk, piece(page, 'role:frontDesk'))).toBe(true);
    expect(overlap(await box(desk), await box(note(page, 'q-10')))).toBe(false);
  });

  test('a long label is cut in its note and whole in its tooltip; a note without a label is made from the question’s first words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const text = 'Should a recorded leave day count as covered for the lock rule?', long = 'Does a recorded leave day at any of the six clinics count as covered for the lock rule';
    await stubbed(page, request, { brief: holding({ text, about: 'rec:invoice' }, { text: `${long}?`, label: `${long}?`, about: 'role:patient' }) });
    await open(page);
    await expect(note(page, 'q-0')).toHaveText('Should a recorded leave day…?');
    await bring(page, 'module:billing', 'Modules');
    await note(page, 'q-0').hover();
    await expect(page.locator('#k-tip')).toHaveText(text);
    await page.mouse.move(0, 0);
    await bring(page, 'role:patient', 'Roles');
    await closeUp(page, 'role:patient');
    const cut = note(page, 'q-1');
    await expect(cut).toHaveAttribute('data-near', '');
    expect(await cut.locator('.s-cv-note__t').evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
    expect((await box(cut)).width).toBeLessThanOrEqual((await box(piece(page, 'role:patient'))).width + 1);   // never wider than the card it sits on
    await cut.hover();
    await expect(page.locator('#k-tip')).toHaveText(`${long}?`);
  });

  test('words that ask something are an open question, not a rule: the edit records it, and its note hangs by what the words name', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    const words = 'Who pays when an appointment is missed?';
    const sent: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && EDITS.test(r.url())) sent.push(r.postDataJSON().text); });
    const url = `${MOCK}/projects/harbour/brief`;
    try {
      await open(page, '/p/harbour', { brief: true });
      await expect(page.locator('.s-cv-note')).toHaveCount(0);
      const group = doc(page).locator('[data-group="how"]');
      await group.hover();
      await group.getByRole('button', { name: 'Add a detail' }).click();
      await page.keyboard.type(words);
      await page.keyboard.press('Escape');
      await expect.poll(() => sent).toEqual([words]);
      await expect(note(page, 'q-0')).toHaveText('Who pays when an appointment is…?', { timeout: 10_000 });   // the label made from its first words
      await expect(doc(page).locator('[data-line="open-0"] .k-briefpiece__text')).toHaveText(words);
      await expect(note(page, 'q-0')).toHaveAttribute('data-of', 'flow:appointmentFlow');   // what the words name: the appointment, its workflow
      const stored = ((await (await request.get(url)).json()) as { data: { openQuestions: unknown[]; rules: { text: string }[] } }).data;
      expect(stored.openQuestions).toEqual([{ text: words, label: 'Who pays when an appointment is…?', about: 'rec:appointment' }]);   // the first thing the words name
      expect(stored.rules.some((r) => r.text === words)).toBe(false);   // nothing was guessed into a rule
      await expect(page.locator('.k-toast')).toHaveCount(0);
      // the sentence is bound to the question’s text: taking it out is one removal by its words, and the note goes with it
      const piece = doc(page).locator('[data-line="open-0"] .k-briefpiece__text');
      await piece.focus();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('Escape');
      await expect(note(page, 'q-0')).toHaveCount(0, { timeout: 10_000 });
      await expect.poll(async () => ((await (await request.get(url)).json()) as { data: { openQuestions: unknown[] } }).data.openQuestions).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await drained(page);
      await page.goto('about:blank');
      await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: words }] } });   // 409 when it is gone already: the store is as the fixtures made it
    }
  });

  test('on a phone the notes sit on their pieces, over no other note, and the page does not widen', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await stubbed(page, request, { brief: holding(LEAVE, LUNCH) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await expect(note(page, 'q-0')).toBeAttached();
    await expect(note(page, 'q-1')).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    await settled(page);
    await show(page, 'Modules');
    expect(await onIt(note(page, 'q-0'), piece(page, 'module:billing'))).toBe(true);
    await show(page, 'Roles');
    expect(await onIt(note(page, 'q-1'), piece(page, 'role:frontDesk'))).toBe(true);
    expect(overlap(await box(note(page, 'q-0')), await box(note(page, 'q-1')))).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await covered(page)).toEqual([]);   // Cinder covers none of the notes' words (it is at home, out of sight with the conversation)
    await shot(page, 'brief-view-ask-390');
  });

  test('rewriting an open question’s sentence clears its label, so the note says the new words, not the old', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const url = `${MOCK}/projects/harbour/brief`, was = LEAVE.text;
    expect((await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: LEAVE }] } })).ok()).toBe(true);
    const sent: unknown[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && BRIEF.test(r.url())) sent.push(r.postDataJSON()); });
    try {
      await open(page, '/p/harbour', { brief: true });
      await expect(note(page, 'q-0')).toHaveText('Leave counts as covered?');
      const piece = doc(page).locator('[data-line="open-0"] .k-briefpiece__text');
      await piece.focus();
      await caretToEnd(page);
      await page.keyboard.press('Backspace');
      await page.keyboard.type(' at Leith?');
      await page.keyboard.press('Escape');
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]).toEqual({ patches: [{ path: 'openQuestions.0.text', value: 'Should a recorded leave day count as covered for the lock rule at Leith?' }, { path: 'openQuestions.0.label', value: '' }] });
      await expect(note(page, 'q-0')).toHaveText('Should a recorded leave day…?');
    } finally {
      await drained(page);
      await page.goto('about:blank');
      for (const q of [was, `${was.slice(0, -1)} at Leith?`]) await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: q }] } });
    }
  });

  test('a website: its notes hang under their page, a page’s questions stack, and the pages row makes room for the home page’s', async ({ page, request }) => {
    const NORTH = 'northfieldarchitecture', url = `${MOCK}/projects/${NORTH}/brief`;
    const held = [
      { text: 'Which degree-show dates should the home page announce?', label: 'Degree show dates?', about: 'page:home' },
      { text: 'Is there a prospectus to download?', label: 'A prospectus?', about: 'page:home' },
      { text: 'Who answers questions about the MArch?', label: 'Who answers?', about: 'page:courses' },
    ];
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: NORTH, status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    for (const q of held) expect((await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: q }] } })).ok()).toBe(true);
    try {
      await page.goto(`/p/${NORTH}`);
      await expect(page.locator('.s-fm-board')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // the open question (about the home page) and the three held ones: all drawn, none on a screen or on each other
      const ids = ['q-open', 'q-0', 'q-1', 'q-2'];
      await expect(page.locator('.s-fm-ask')).toHaveCount(4);
      await expect(note(page, 'q-open')).toHaveText('Which other pages?');
      await expect(note(page, 'q-open')).toHaveAttribute('data-state', 'ask');
      const home = await box(node(page, 'home')), courses = await box(node(page, 'courses'));
      const boxes = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await box(note(page, id))] as const)));
      // under their page; the home page's keep left of the line that runs down from it to its pages, so none sits on it
      for (const id of ['q-open', 'q-0', 'q-1']) {
        expect(boxes[id].y).toBeGreaterThanOrEqual(home.y + home.height - 1);
        expect(boxes[id].x + boxes[id].width).toBeLessThanOrEqual(home.x + home.width / 2 - 7);
      }
      expect(boxes['q-2'].y).toBeGreaterThanOrEqual(courses.y + courses.height - 1);
      expect(Math.abs(boxes['q-2'].x + boxes['q-2'].width / 2 - (courses.x + courses.width / 2))).toBeLessThan(2);
      // the home page’s three stack, and the row of pages is below them all
      const stack = ['q-open', 'q-0', 'q-1'].map((id) => boxes[id]).sort((a, b) => a.y - b.y);
      for (let i = 1; i < stack.length; i++) expect(stack[i].y).toBeGreaterThanOrEqual(stack[i - 1].y + stack[i - 1].height);
      expect(courses.y).toBeGreaterThan(stack[2].y + stack[2].height);
      for (const id of ids) for (const other of ids.filter((x) => x !== id)) expect(overlap(boxes[id], boxes[other])).toBe(false);
      for (const id of ['home', 'courses']) for (const k of ids) expect(overlap(await box(node(page, id)), boxes[k])).toBe(false);
    } finally {
      await drained(page);
      await page.goto('about:blank');
      for (const q of held) await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: q.text }] } });
    }
  });
});

test.describe('screenshots', () => {
  test('brief-view-1100-light', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);   // the round waiting
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await expect(round(page)).toBeVisible();
    await settled(page);
    await shot(page, 'brief-view-1100-light');
  });

  /** The questions the brief holds open as notes on the film, at the canvas's own size, with the drawer shut and open. */
  const HELD = [{ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'rec:invoice' }, { text: 'Who covers the front desk at lunch?', about: 'role:frontDesk' }];
  for (const [name, theme, size] of [['1440-dark', 'dark', [1440, 900]], ['1440-light', 'light', [1440, 900]], ['1100-dark', 'dark', [1100, 760]], ['1100-light', 'light', [1100, 760]]] as const) {
    test(`brief-view-ask-${name}`, async ({ page, request }) => {
      await scenario(request, 'DRAFTING');
      await stubbed(page, request, { brief: holding(...HELD) });
      await page.setViewportSize({ width: size[0], height: size[1] });
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await open(page);
      await expect(note(page, 'q-0')).toBeAttached();
      await settled(page);
      await shot(page, `brief-view-ask-${name}`);
      await readBrief(page);
      await settled(page);
      await shot(page, `brief-view-ask-${name}-drawer`);
    });
  }

  for (const theme of ['dark', 'light'] as const) test(`brief-view-ask-site-${theme}`, async ({ page, request }) => {
    const NORTH = 'northfieldarchitecture', url = `${MOCK}/projects/${NORTH}/brief`;
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: NORTH, status: 'DRAFTING', finished: true } })).ok()).toBe(true);
    for (const q of [{ text: 'Is there a prospectus to download?', label: 'A prospectus?', about: 'page:home' }, { text: 'Who answers questions about the MArch?', label: 'Who answers?', about: 'page:courses' }]) await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: q }] } });
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    try {
      await page.goto(`/p/${NORTH}`);
      await expect(note(page)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await settled(page);
      await shot(page, `brief-view-ask-site-${theme}`);
    } finally {
      await drained(page);
      await page.goto('about:blank');
      for (const q of ['Is there a prospectus to download?', 'Who answers questions about the MArch?']) await request.patch(url, { data: { patches: [{ op: 'remove', path: 'openQuestions.0', match: q }] } });
    }
  });
});

/**
 * A website's Brief view keeps the per-turn interview (one question a turn) beside its flow map, and its answers' previews (item 5): pointing at an answer of
 * the open question (or focusing it) previews what the interviewer wrote for it, as interview-v2 does: ghost (dashed) pages on the map, a dashed ghost sentence
 * in the brief beside it. An app's round has no previews (its card says what Studio would pick instead). Marrow & Grain (`_scenario` DRAFTING) is two answers
 * in, asking which other pages it needs, with what each answer adds stored on the question (the mock's fixtures).
 */
test.describe('a website’s answer previews', () => {
  const SLUG = 'marrowgrain';
  const SITE_MESSAGES = /\/api\/mock\/studio\/projects\/marrowgrain\/messages$/;
  test.beforeEach(async ({ request }) => { expect((await request.post(`${MOCK}/_scenario`, { data: { slug: SLUG, status: 'DRAFTING' } })).ok()).toBe(true); });
  test.afterAll(async ({ request }) => { await request.post(`${MOCK}/_scenario`, { data: { slug: SLUG, status: 'DRAFTING' } }); });
  /** The open question (the question and its control), its tiles and the quiet row that decides for the person. */
  const question = (page: Page) => thread(page).locator('.k-ask').filter({ has: page.locator('.k-ask__q') });
  const heading = (page: Page) => thread(page).locator('.k-ask__q');
  const tiles = (page: Page) => question(page).locator('.k-tile');
  const decide = (page: Page) => question(page).locator('.k-ask__decide');
  const stateOf = (page: Page, id: string) => node(page, id).getAttribute('data-state');
  const ghostDoc = (page: Page) => doc(page).locator('.s-brief-ghost');
  /** What runs on the map right now: a preview never starts anything there. */
  const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.target?.closest?.('.s-fm')).length);
  const placed = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.s-fm [data-node]')].filter((e) => e.dataset.state !== 'ghost').map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.node!, [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2)]; })));
  async function openSite(page: Page) {
    await page.goto(`/p/${SLUG}`);
    await expect(heading(page)).toHaveText('Besides Home and Coffees, which pages do people need: one for café accounts, one for visiting the café, or both?');
    await expect(page.locator('.s-fm-board')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
  }

  test('DRAFTING reads like interview-v2 partway: the head counts the questions left, two held questions are dashed notes, and the open question has its answers’ effects', async ({ page, request }) => {
    const seed = (await (await request.get(`${MOCK}/projects/${SLUG}/messages`)).json()) as { text: string; label: string | null; about: string | null; suggestions: string[]; effects: unknown[] | null }[];
    const last = seed.at(-1)!;
    expect(last).toMatchObject({ label: 'Which other pages?', about: 'page:home', suggestions: ['Wholesale and Visit', 'Wholesale only', 'Decide for me'] });
    expect((last.effects as unknown[][]).map((e) => e?.length ?? 0)).toEqual([3, 2, 3]);
    await openSite(page);
    await expect(page.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText(/^(About \d+ more questions|One more question)$/);
    await expect(note(page, 'q-open')).toHaveText('Which other pages?');
    await expect(note(page, 'q-0')).toHaveText('Shipping abroad?');
    await expect(note(page, 'q-1')).toHaveText('Christmas hours?');
    await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Wholesale and Visit', 'Wholesale only']);
    await expect(decide(page)).toContainText('Decide for me');   // a quiet row after the answers, not a tile
  });

  test('pointing at an answer previews what it adds: ghost pages, dashed; another answer swaps it, leaving clears it, and nothing real moves', async ({ page }) => {
    const errors = consoleErrors(page);
    await openSite(page);
    await settled(page);
    await expect(node(page, 'wholesale')).toHaveCount(0);
    const before = await placed(page);
    await tiles(page).nth(0).hover();
    await expect.poll(() => stateOf(page, 'wholesale')).toBe('ghost');
    await expect.poll(() => stateOf(page, 'visit')).toBe('ghost');
    expect(await node(page, 'wholesale').evaluate((e) => getComputedStyle(e).borderTopStyle)).toBe('dashed');
    expect(await running(page)).toBe(0);
    await tiles(page).nth(1).hover();   // Wholesale only: the visit page goes from the preview
    await expect.poll(() => stateOf(page, 'wholesale')).toBe('ghost');
    await expect(node(page, 'visit')).toHaveCount(0);
    expect(await placed(page)).toEqual(before);   // what is real keeps its place
    await heading(page).hover();
    await expect(node(page, 'wholesale')).toHaveCount(0);
    expect(await placed(page)).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('with the map folded the preview is the sentence, dashed, in the brief: aria-hidden and not editable, and it goes with the preview', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 760 });   // a narrower window opens with the map folded
    await page.goto(`/p/${SLUG}`);
    await expect(heading(page)).toBeVisible();
    await expect(page.locator('.s-brief-map')).toBeHidden();
    await tiles(page).nth(1).hover();
    await expect(ghostDoc(page).first()).toBeVisible();
    await expect(ghostDoc(page).first()).toHaveAttribute('aria-hidden', 'true');
    await expect(ghostDoc(page).locator('[contenteditable="true"]')).toHaveCount(0);
    await expect(ghostDoc(page).filter({ hasText: 'Wholesale' }).first()).toBeVisible();
    await heading(page).hover();
    await expect(ghostDoc(page)).toHaveCount(0);
  });

  test('picking makes the ghost real: the page goes from ghost to real in place, and the server is told which answer', async ({ page }) => {
    await openSite(page);
    await settled(page);
    await tiles(page).nth(1).hover();
    await expect.poll(() => stateOf(page, 'wholesale')).toBe('ghost');
    const at = (await node(page, 'wholesale').boundingBox())!;
    const posted = page.waitForRequest((r) => r.method() === 'POST' && SITE_MESSAGES.test(r.url()));
    await tiles(page).nth(1).click();
    const body = (await posted).postDataJSON() as { text: string; pick?: { option: number } };
    expect(body.text).toBe('Wholesale only');
    expect(body.pick?.option).toBe(1);
    await expect.poll(() => stateOf(page, 'wholesale'), { timeout: 10_000 }).not.toBe('ghost');
    expect(at.width).toBeGreaterThan(0);   // (the map is laid out again once the page is real: it is not held in place)
  });

  test('a typed answer is never previewed and is sent without a pick', async ({ page }) => {
    await openSite(page);
    await input(page).fill('Wholesale, and a page for the café');
    await expect(node(page, 'wholesale')).toHaveCount(0);
    const posted = page.waitForRequest((r) => r.method() === 'POST' && SITE_MESSAGES.test(r.url()));
    await input(page).press('Enter');
    const body = (await posted).postDataJSON() as { text: string; pick?: unknown };
    expect(body.text).toBe('Wholesale, and a page for the café');
    expect(body.pick).toBeUndefined();
  });

  test('focus previews like the pointer; Tab moves it, leaving the answers clears it, and the number keys pick directly', async ({ page }) => {
    await openSite(page);
    await settled(page);
    await tiles(page).nth(0).focus();
    await expect.poll(() => stateOf(page, 'visit')).toBe('ghost');
    await page.keyboard.press('Tab');
    await expect(tiles(page).nth(1)).toBeFocused();
    await expect(node(page, 'visit')).toHaveCount(0);   // Wholesale only
    await expect.poll(() => stateOf(page, 'wholesale')).toBe('ghost');
    await input(page).focus();
    await expect(node(page, 'wholesale')).toHaveCount(0);
    await page.locator('body').click({ position: { x: 2, y: 2 } });
    const posted = page.waitForRequest((r) => r.method() === 'POST' && SITE_MESSAGES.test(r.url()));
    await page.keyboard.press('2');
    expect(((await posted).postDataJSON() as { text: string }).text).toBe('Wholesale only');
  });

  test('effects that do not apply, that are written wrong, or that are not a list show nothing and break nothing', async ({ page }) => {
    const errors = consoleErrors(page);
    for (const effects of [[[{ path: 'pages.99.title', value: 'Nowhere' }], [{ nope: true }], 'not a list'], 'not a list at all']) {
      await page.route(SITE_MESSAGES, async (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        const ms = (await (await route.fetch()).json()) as { effects: unknown }[];
        ms[ms.length - 1].effects = effects;
        await route.fulfill({ json: ms });
      });
      await openSite(page);
      for (const i of [0, 1]) await tiles(page).nth(i).hover();
      await expect(page.locator('.s-fm [data-state="ghost"]')).toHaveCount(0);
      await expect(ghostDoc(page)).toHaveCount(0);
      await expect(tiles(page).first()).toBeEnabled();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
    expect(errors).toEqual([]);
  });

  test('the brief and the map fold into rails; a narrower window opens with the map folded', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.goto(`/p/${SLUG}`);
    await expect(heading(page)).toBeVisible();
    const map = page.locator('.s-brief-map'), rail = (name: string) => page.locator(`.s-brief-split > .k-rail[aria-label="${name}"]`);
    await expect(map).toBeHidden();
    await expect(rail('Map')).toBeVisible();
    await rail('Map').click();
    await expect(map).toBeVisible();
    await expect(node(page, 'home')).toBeVisible();
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.getByRole('menu', { name: 'Layout' }).getByRole('menuitemcheckbox', { name: 'Brief' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.s-brief-body')).toBeHidden();
    await expect(rail('Brief')).toBeVisible();
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('studio-pane-brief')))!)).toMatchObject({ fold: 'a' });
  });

  test('on a phone the panel shows the brief or the map (Brief · Map)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/p/${SLUG}`);
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    const seg = page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' });
    await expect(seg.getByRole('button')).toHaveText(['Brief', 'Map']);
    await expect(page.locator('.s-brief-body')).toBeVisible();
    await expect(page.locator('.s-brief-map')).toBeHidden();
    await seg.getByRole('button', { name: 'Map' }).click();
    await expect(page.locator('.s-brief-map')).toBeVisible();
    await expect(page.locator('.s-brief-body')).toBeHidden();
    await expect(node(page, 'home')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});

/**
 * An app's canvas is the interview's film (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5, views/brief-canvas.tsx,
 * lib/studio/brief/stage.ts): the app, what it covers (its modules), who uses it (its roles), then the workflows inside each module's lane, in words anyone
 * reads. The data model, the look, the demo rows and the site map are prepared in the background and never drawn before Approve. The first whole write is one act
 * in film order; a later change plays where it is, the camera flown to it; a load shows the end state, and reduced motion end states and camera cuts.
 */
test.describe('the film plays the interview', () => {
  test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });
  const look = async (request: APIRequestContext, which?: 'ready' | 'stale' | 'preparing') => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, look: which } })).ok()).toBe(true);
  /** A move's line, as the canvas draws it: its colour. */
  const stroke = (page: Page, key: string) => page.locator(`.s-brief-canvas g[data-key="${key}"] > path`).first().evaluate((el) => getComputedStyle(el).stroke);
  /** A change Studio writes while the page is open (an edit's patches, as its stream shows them). */
  const RESCHEDULE = [
    { path: 'lifecycles.0.states.-', value: { key: 'RESCHEDULED', label: 'Rescheduled' } },
    { path: 'lifecycles.0.moves.-', value: { key: 'reschedule', label: 'Reschedule', from: ['BOOKED'], to: 'RESCHEDULED', roles: ['frontDesk'] } },
  ];
  async function edit(page: Page, request: APIRequestContext, patches: object[]) {
    let sent = false;
    await page.route(EDITS, async (route) => {
      sent = true;
      const frames = [...patches.map((p) => ({ type: 'brief.patch', ...p })), { type: 'edit.done', applied: patches.length }];
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
    });
    // the brief as the server has it once the edit is in (the stub's patches, applied the way the mock would: on top of what it holds)
    await page.route(BRIEF, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const body = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: { lifecycles: { states: object[]; moves: { key: string }[] }[] } };
      if (sent) for (const p of patches as { op?: string; path: string; value?: unknown }[]) {
        const [, i, list] = /^lifecycles\.(\d+)\.(states|moves)\./.exec(p.path) ?? [];
        const l = body.data.lifecycles[Number(i)] as unknown as Record<string, unknown[]>;
        if (p.op === 'remove') l[list] = l[list].filter((_, j) => String(j) !== p.path.split('.').at(-1));
        else l[list].push(p.value);
      }
      await route.fulfill({ json: body });
    });
    await readBrief(page);
    await writeKeeps(page);
    await expect.poll(() => sent).toBe(true);
  }

  test('an app’s canvas is the film: the app, what it covers, who uses it and the workflows in their lanes; no data model, site map or look before Approve', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await open(page);
    for (const k of ['region:intro', 'intro', 'region:modules', 'module:bookings', 'module:clinics', 'module:billing', 'region:roles', 'role:patient', 'role:frontDesk', 'role:physio', 'role:manager', 'region:workflows', 'lane:bookings', 'flow:appointmentFlow', 'state:appointmentFlow:BOOKED']) await expect(piece(page, k), k).toBeAttached();
    for (const k of ['region:data', 'region:pages', 'region:look', 'region:demo', 'table:Appointment', 'page:today']) await expect(piece(page, k), k).toHaveCount(0);
    await expect(piece(page, 'intro')).toContainText('Harbour Clinics');
    await expect(piece(page, 'module:bookings')).toContainText('Bookings');
    await expect(piece(page, 'role:patient')).toContainText('From outside');
    // the scenes at the canvas's foot, in the film's order, then the whole
    await expect(canvas(page).getByRole('group', { name: 'Show on the canvas' }).getByRole('button')).toHaveText(['App', 'Modules', 'Roles', 'Workflows', 'Overview']);
    // a part lights the sentences that name what it keeps; a press opens the brief on the first of them
    await bring(page, 'module:clinics', 'Modules');
    await piece(page, 'module:clinics').hover();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toHaveClass(/is-lit/);
    await piece(page, 'module:clinics').click();
    await expect(drawer(page)).toBeVisible();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toBeInViewport();
    await page.keyboard.press('Escape');
    // Technical: what each part keeps by key, and each person's key and how they get in
    await page.evaluate(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(piece(page, 'module:bookings')).toContainText('appointment, patient');
    await expect(piece(page, 'role:frontDesk')).toContainText('frontDesk');
    expect(errors).toEqual([]);
  });

  test('an older brief with no parts of its own: the film works them out from its records', async ({ page }) => {
    await page.goto('/p/fieldnote');
    await expect(piece(page, 'intro')).toBeAttached({ timeout: 15_000 });
    await expect(page.locator('.s-brief-canvas [data-key^="module:"]').first()).toBeAttached();
    await expect(page.locator('.s-brief-canvas [data-key^="table:"]')).toHaveCount(0);
  });

  test('the first whole write plays the film in order: the app, its parts, its people, then the workflows state by state, each scene with the camera on it', async ({ page, request }) => {
    test.setTimeout(120_000);
    const res = await request.post(`${MOCK}/projects`, { data: { line: 'A booking app for a small dog grooming salon: owners book a slot for their dog, groomers see their day, the manager sets prices and opening hours.' } });
    const { slug } = (await res.json()) as { slug: string };
    try {
      await page.goto(`/p/${slug}`);
      await expect(page.locator('.s-brief-ground').first()).toBeAttached();   // Studio reads the idea: the canvas's ground, nothing else
      await record(page);
      await expect(approval(page)).toBeVisible({ timeout: 40_000 });   // the idea says everything: nothing is asked
      await expect(page.locator('.s-brief-canvas [data-key^="flow:"]').first()).toBeVisible({ timeout: 20_000 });
      await settled(page);
      const r = await recorded(page);
      const first = (re: RegExp) => Math.min(...r.came.filter(([k]) => re.test(k)).map(([, t]) => t));
      const last = (re: RegExp) => Math.max(...r.came.filter(([k]) => re.test(k)).map(([, t]) => t));
      expect(first(/^intro$/)).toBeLessThan(first(/^module:/));
      expect(last(/^module:/)).toBeLessThan(first(/^role:/));
      expect(last(/^role:/)).toBeLessThan(first(/^state:/));
      expect(r.came.some(([k]) => /^(table|page):/.test(k))).toBe(false);   // never the data model, nor the site map
      // a workflow's states one by one along its way through, and a token walked it
      const states = r.came.filter(([k]) => k.startsWith('state:')).map(([, t]) => t);
      expect(new Set(states).size).toBeGreaterThan(2);
      expect(r.token.length).toBeGreaterThan(0);
      // the camera on each scene in turn
      const aims = r.aims.filter(Boolean);
      expect(aims.indexOf('region:modules')).toBeGreaterThanOrEqual(0);
      expect(aims.indexOf('region:modules')).toBeLessThan(aims.indexOf('region:roles'));
      expect(aims.findIndex((a) => a.startsWith('flow:') || a.startsWith('lane:'))).toBeGreaterThan(aims.indexOf('region:roles'));
      // a reload shows the end state and plays nothing
      await page.reload();
      await expect(page.locator('.s-brief-canvas [data-key^="flow:"]').first()).toBeVisible();
      await record(page);
      await page.waitForTimeout(2500);
      expect((await recorded(page)).came).toEqual([]);
    } finally {
      await page.goto('about:blank');
      await request.post(`${MOCK}/_scenario`, { data: { slug, forget: true } });
    }
  });

  test('a later change plays where it is: a state added draws in and the camera goes to its workflow; a move taken out leaves', async ({ page, request }) => {
    test.setTimeout(60_000);
    await scenario(request, 'DRAFTING');
    await open(page);
    await settled(page);
    await record(page);
    await edit(page, request, RESCHEDULE);
    await expect(piece(page, 'state:appointmentFlow:RESCHEDULED')).toBeAttached({ timeout: 10_000 });
    await settled(page);
    let r = await recorded(page);
    expect(r.aims).toContain('flow:appointmentFlow');
    expect(r.came.find(([k]) => k === 'move:appointmentFlow:BOOKED>RESCHEDULED:reschedule')).toBeTruthy();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    // the front desk's own "Mark missed" goes
    await record(page);
    await edit(page, request, [{ op: 'remove', path: 'lifecycles.0.moves.3', match: 'markMissed' }]);
    await expect.poll(async () => (await recorded(page)).left.map(([k]) => k), { timeout: 10_000 }).toContain('move:appointmentFlow:BOOKED>MISSED:markMissed');
    r = await recorded(page);
    expect(r.left.some(([k]) => k.startsWith('module:') || k.startsWith('role:'))).toBe(false);   // nothing else leaves
  });

  test('reduced motion: the change is there at once, the camera cuts to it, and nothing on the canvas animates', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await scenario(request, 'DRAFTING');
    await open(page);
    await settled(page);
    await record(page);
    const moving = page.evaluate(() => new Promise<number>((done) => {
      let most = 0;
      // what moves: an animation (a colour easing to its new value is no motion), but the short crossfade a cut is made under
      const t = setInterval(() => { most = Math.max(most, document.getAnimations().filter((a) => a.playState === 'running' && a instanceof CSSAnimation && (a.effect as KeyframeEffect | null)?.target?.closest?.('.s-brief-canvas') && !/^world-(cut|leave)$/.test(a.animationName)).length); }, 40);
      setTimeout(() => { clearInterval(t); done(most); }, 7000);
    }));
    await edit(page, request, RESCHEDULE);
    await expect(piece(page, 'state:appointmentFlow:RESCHEDULED')).toBeAttached({ timeout: 10_000 });
    expect(await moving).toBe(0);
    expect((await recorded(page)).aims).toContain('flow:appointmentFlow');
  });

  test('the look is never on the film before Approve: ready, made for an earlier brief or still being made, the canvas stays in Studio’s colours', async ({ page, request }) => {
    for (const which of ['ready', 'stale', 'preparing'] as const) {
      await look(request, which);
      await open(page);
      await expect(piece(page, 'region:look'), which).toHaveCount(0);
      await expect(piece(page, 'region:demo'), which).toHaveCount(0);
      await expect(page.locator('.s-brief-canvas [data-key^="demo:"], .s-brief-canvas [data-key="counts"]')).toHaveCount(0);
      expect(await page.locator('.s-brief-canvas').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--a-accent'))).toBe('');
    }
  });

  test('a look made while the person is here plays nothing on the film: the camera stays where it is, and the card says it is ready', async ({ page, request }) => {
    await look(request);
    await open(page);
    await settled(page);
    await record(page);
    // a change to the brief while it is open for review has its look made in the background (a LOOK job), as the API does
    expect((await request.patch(`${MOCK}/projects/harbour/brief`, { data: { patches: [{ path: 'rules.-', value: { text: 'Invoices are numbered', kind: 'validation' } }] } })).ok()).toBe(true);
    await expect.poll(async () => ((await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { kind: string; status: string }[]).filter((j) => j.kind === 'LOOK').at(-1)?.status, { timeout: 20_000 }).toBe('PASSED');
    const r = await recorded(page);
    expect(r.aims.filter((a) => /^region:(look|demo)$/.test(a))).toEqual([]);
    expect(r.came.filter(([k]) => /^(region:look|region:demo|demo:|counts|person:)/.test(k))).toEqual([]);
  });

  test('the canvas at 1440 frames each scene at a size that can be read; Overview fits the whole: every scene inside it and centred; on a phone the page does not widen', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await open(page);
    await fitted(page);
    await settled(page);
    const pane = (await canvas(page).boundingBox())!;
    const zoom = () => canvas(page).locator('.react-flow__viewport').evaluate((e) => Number(/scale\(([\d.]+)\)/.exec((e as HTMLElement).style.transform)?.[1]));
    // at rest: on the last scene played, at the scenes' floor or closer (a 22 px word is 12 px on screen at 0.55)
    expect(await zoom()).toBeGreaterThanOrEqual(0.55 - 0.001);
    for (const s of ['App', 'Modules', 'Roles', 'Workflows'] as const) {
      await show(page, s);
      expect(await zoom(), s).toBeGreaterThanOrEqual(0.55 - 0.001);
    }
    // the whole, small on purpose: each scene inside the pane, centred
    await show(page, 'Overview');
    const regions = await page.locator('.s-brief-canvas [data-key^="region:"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }));
    expect(regions.length).toBe(4);
    for (const r of regions) expect(r.x >= pane.x - 0.5 && r.x + r.width <= pane.x + pane.width + 0.5 && r.y >= pane.y - 0.5 && r.y + r.height <= pane.y + pane.height + 0.5).toBe(true);
    const left = Math.min(...regions.map((r) => r.x)) - pane.x, right = pane.x + pane.width - Math.max(...regions.map((r) => r.x + r.width));
    const top = Math.min(...regions.map((r) => r.y)) - pane.y, bottom = pane.y + pane.height - Math.max(...regions.map((r) => r.y + r.height));
    expect(Math.min(Math.abs(left - right), Math.abs(top - bottom))).toBeLessThan(4);   // centred (along the side it does not fill)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await expect(piece(page, 'intro')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
