import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';

/**
 * The Brief view (src/components/studio/views/brief-view.tsx, thread/interview.tsx) on the workspace page, as interview-v2.html
 * draws it: the interview in the conversation, the brief written in place beside the flow map. Harbour's transcript ends on the
 * review line, so the interview is read back cut after an earlier question (`asking`), with the brief as those answers left it;
 * the answers are answered here, so no message or brief change reaches the mock store (one copy per server, shared by every spec).
 * Each test sets Harbour's status with `_scenario` first; approving in the approval test does change the store, and the next
 * test's `_scenario` puts it back.
 */
const MOCK = '/api/mock/studio';
const PROJECT = /\/api\/mock\/studio\/projects\/harbour$/;
const BRIEF = /\/api\/mock\/studio\/projects\/harbour\/brief$/;
const MESSAGES = /\/api\/mock\/studio\/projects\/harbour\/messages$/;
const scenario = async (request: APIRequestContext, status: string) => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status } })).ok()).toBe(true);

type Msg = { id: string; role: 'STUDIO' | 'PERSON'; text: string; dimension: string | null; suggestions: string[] };
type Screen = { key: string; title: string; roles: string[]; purpose: string; kind: string };
type BriefData = { roles: { key: string; label: string; description: string; staff: boolean }[]; rules: { text: string }[]; screens: Screen[]; notifications: { when: string }[] };
type Patch = { path: string; value: unknown };

const MY_DAY: Screen = { key: 'myDay', title: 'My day', roles: ['physio'], purpose: 'Today’s patients, in order, and the notes still to write', kind: 'list' };
const ANSWER_PHYSIO: Patch = { path: 'screens.-', value: MY_DAY };

/** The brief as the first `n` answers left it (interview-v2.html: the 7th adds the rebook rule, the 8th My day, the 9th the text). */
function cut(b: BriefData, n: number) {
  if (n < 9) { b.rules = b.rules.filter((r) => !/get a text/.test(r.text)); b.notifications = b.notifications.filter((x) => !/booked, moved/.test(x.when)); }
  if (n < 8) b.screens = b.screens.filter((s) => s.key !== 'myDay');
  if (n < 7) { b.rules = b.rules.filter((r) => !/missed appointment/.test(r.text)); b.notifications = b.notifications.filter((x) => !/missed/.test(x.when)); }
}

type Asking = {
  /** Questions answered: the next one is open. 5: the look (no "Decide for me" of its own), 6: a missed appointment, 7: the physio's first screen. */
  answered: number;
  /** What Studio writes into the brief when it reads the next answer. */
  patch?: Patch;
  /** How long Studio takes to start answering. */
  hold?: number;
  ready?: boolean;
  brief?: (b: BriefData) => void;
  /** The first this many answers never reach Studio (the connection drops). */
  fail?: number;
  /** Studio writes `patch` (it is shown as it comes) but the brief does not take it: the turn ends in the unsaved error, and nothing is stored. */
  unsaved?: boolean;
  /**
   * What the brief view says is left to ask when this many answers are in (`left`): the artifact's count, 9 questions in all, so 6 answered
   * is "About 3 more questions" and each answer takes one off, down to "One more question". 0 when `ready`. A function of the answers
   * sent, as the server's is, so the head follows each refetch.
   */
  left?: (answers: number) => number | undefined;
};

/** Harbour cut after `answered` answers; each answer sent gets the transcript's next question back. Returns what was sent. */
async function asking(page: Page, request: APIRequestContext, o: Asking) {
  const real = (await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as Msg[];
  const calls = { messages: [] as string[], patch: [] as unknown[] };
  const said: Record<number, string> = {};
  let n = o.answered, patched = false, refused = false;
  await page.route(PROJECT, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), briefReady: !!o.ready } });
  });
  await page.route(BRIEF, async (route) => {
    if (route.request().method() === 'PATCH') calls.patch.push(route.request().postDataJSON());
    if (refused) await new Promise((r) => setTimeout(r, 900));   // the brief is read again slowly: what was shown live is on the page meanwhile
    const body = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: BriefData; left?: number | null };
    cut(body.data, o.answered);
    const left = o.left ? o.left(n) : o.ready ? 0 : Math.max(1, 9 - n);
    if (left === undefined) delete body.left; else body.left = left;
    o.brief?.(body.data);
    if (patched && o.patch?.path === 'screens.-') body.data.screens.push(o.patch.value as Screen);
    await route.fulfill({ json: body });
  });
  await page.route(MESSAGES, async (route) => {
    if (route.request().method() !== 'POST') {
      return route.fulfill({ json: real.slice(0, 2 * n + 2).map((m, i) => (said[i] ? { ...m, text: said[i] } : m)) });
    }
    const text = route.request().postDataJSON().text as string;
    calls.messages.push(text);
    if (calls.messages.length <= (o.fail ?? 0)) return route.abort('connectionfailed');
    await new Promise((r) => setTimeout(r, o.hold ?? 0));
    if (o.unsaved) {
      refused = true;
      const frames = [...(o.patch ? [{ type: 'brief.patch', ...o.patch }] : []), { type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' }];
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
    }
    const next = real[2 * n + 3];
    said[2 * n + 2] = text;
    n++;
    patched = patched || !!o.patch;
    const frames = [
      ...(o.patch ? [{ type: 'brief.patch', ...o.patch }] : []),
      ...next.text.split(/(?<= )/).map((w) => ({ type: 'question.delta', text: w })),
      { type: 'question.done', id: next.id, dimension: next.dimension, suggestions: next.suggestions },
    ];
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
  });
  return calls;
}

const thread = (page: Page) => page.locator('.s-thread');
const fold = (page: Page) => thread(page).locator('.k-msg__done');
const question = (page: Page) => thread(page).locator('.k-question');
const doc = (page: Page) => page.locator('.s-brief-doc');
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
const perch = (page: Page) => page.evaluate(() => (window.Kiln.cinder.live().state().perch as HTMLElement | null)?.dataset?.node ?? null);
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(doc(page).locator('[data-line="roles"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

// a refetch can still be in flight when a test ends: let the stubs go quietly
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a sentence still being saved goes now, to the stubs, not to the one mock store after them
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the Brief view', () => {
  test('answering with 1: one message, the fold grows by one, Studio’s line streams, the brief gains the sentence, the screen fires then cools, Cinder waits by the next question', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, patch: ANSWER_PHYSIO, hold: 800 });
    await open(page);
    await expect(fold(page)).toHaveText('7 answers');
    await expect(question(page).locator('.k-question__title')).toHaveText('What should a physio see first each morning?');
    await expect(question(page).locator('.k-option__title')).toHaveText(['Today’s patients, in order', 'Their week', 'Notes still to write', 'Decide for me']);
    await expect(node(page, 'my-day')).toHaveCount(0);
    await expect(page.locator('.k-composer__hint')).toContainText('to answer');

    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Today’s patients, in order']);
    await expect(fold(page)).toHaveText('8 answers');
    await expect(thread(page).locator('.k-msg--streaming')).toBeVisible();   // Studio's line, the ember caret while it writes
    await expect(question(page)).toHaveCount(0);

    // the brief gains its sentence (and says it once, politely); the map fires the screen, then it cools
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');
    await expect(page.locator('.s-panel p.k-sr[aria-live="polite"]')).toContainText('My day');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'firing');
    await expect.poll(() => perch(page), { timeout: 3000 }).toBe('my-day');   // Cinder works on it
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'planned', { timeout: 5000 });

    // the next question, and Cinder waits by the screen it is about (appointments change on Appointments)
    await expect(question(page).locator('.k-question__title')).toHaveText('Who should hear when an appointment changes?');
    await expect.poll(() => perch(page), { timeout: 6000 }).toBe('appointments');
    expect(calls.messages).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test('every question offers "Decide for me"; the composer answers in the person’s own words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 5 });
    await open(page);
    await expect(question(page).locator('.k-question__title')).toHaveText('What should Harbour Clinics feel like?');
    await expect(question(page).locator('.k-option__title')).toHaveText(['Clinical but warm', 'Bright and friendly', 'Premium and quiet', 'Decide for me']);
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(input).toHaveAttribute('placeholder', 'Or answer in your own words');
    await input.fill('Calm, like a good waiting room');
    await input.press('Enter');
    await expect.poll(() => calls.messages).toEqual(['Calm, like a good waiting room']);
    await expect(input).toHaveValue('');
    await expect(fold(page)).toHaveText('6 answers');
    await expect(question(page).locator('.k-question__title')).toHaveText('When a patient misses an appointment, what should happen?');
    await fold(page).click();
    await expect(thread(page).locator('.k-answered').last()).toContainText('Calm, like a good waiting room');
    await expect(thread(page).locator('.k-msg__sum .k-msg--you')).toContainText('Bookings for our six physio clinics');
    // nothing says which sentence an answer wrote: the lines are text, not buttons, with no hover ground
    await expect(thread(page).locator('.k-msg__sum button.k-answered')).toHaveCount(0);
    const line = thread(page).locator('.k-msg__sum .k-answered').first();
    await line.hover();
    await expect(line).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(line).toHaveCSS('cursor', 'default');
  });

  test('a new project opens on the idea and the first question, with no fold', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 0 });
    await open(page);
    await expect(question(page).locator('.k-question__title')).toHaveText('What does it need to keep track of?');
    await expect(fold(page)).toHaveCount(0);
    await expect(thread(page).locator('.k-msg--you')).toContainText('Bookings for our six physio clinics');
    await expect(thread(page).locator('.k-msg--you')).toBeVisible();
  });

  test('an answer that never reaches Studio says so once, comes back to the composer, and the next one still goes', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 6, fail: 1 });
    await open(page);
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Text them a new time');
    await input.press('Enter');
    await expect(page.locator('.k-toast')).toHaveText('Studio couldn’t read that.');
    await expect(input).toHaveValue('Text them a new time');
    await expect(fold(page)).toHaveText('6 answers');
    await expect(question(page).locator('.k-question__title')).toHaveText('When a patient misses an appointment, what should happen?');
    await input.press('Enter');
    await expect.poll(() => calls.messages).toEqual(['Text them a new time', 'Text them a new time']);
    await expect(fold(page)).toHaveText('7 answers');
    await expect(question(page).locator('.k-question__title')).toHaveText('What should a physio see first each morning?');
    await expect(page.locator('.k-toast')).toHaveCount(1);
  });

  test('a brief that doesn’t load says so in one line', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.route(BRIEF, (route) => route.fulfill({ status: 500, json: { message: 'boom' } }));
    await page.goto('/p/harbour');
    await expect(page.locator('.s-panel .k-briefpanel__body')).toHaveText('The brief didn’t load.', { timeout: 15_000 });
  });

  test('the head counts the questions left as the artifact does, in a polite live region: each answer takes one off', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 6 });
    await open(page);
    const head = page.locator('.s-panel .k-briefpanel__head'), count = head.locator('.k-briefpanel__meta[aria-live="polite"]');
    await expect(count).toHaveText('About 3 more questions');
    await expect(count.locator('.k-num')).toHaveText('3');
    await expect(head).not.toContainText('covered');
    await expect(head).not.toContainText('%');
    await expect(head).not.toContainText('Ready to plan');
    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Charge a £20 fee']);
    await expect(count).toHaveText('About 2 more questions');
    await page.keyboard.press('1');   // the question that came back is open, and answered in turn
    await expect.poll(() => calls.messages).toHaveLength(2);
    await expect(count).toHaveText('One more question');
    await expect(count.locator('.k-num')).toHaveCount(0);
    await expect(count).toBeAttached();   // the same live region, its words changed
  });

  test('"Ready to plan" when the brief is ready: no count and no percentage', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');   // Harbour is ready: the mock's own `left` is 0
    await open(page);
    const head = page.locator('.s-panel .k-briefpanel__head');
    await expect(head).toContainText('Ready to plan');
    await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
    await expect(head).not.toContainText('more question');
    await expect(head).not.toContainText('covered');
  });

  test('the mock counts what is left with the API’s function: Fieldnote’s head, and `left` of every version of the brief', async ({ request, page }) => {
    // Fieldnote is a draft at 37%, three answers in: the six things still open outweigh a standard interview's eight less three
    const fieldnote = (await (await request.get(`${MOCK}/projects/fieldnote/brief`)).json()) as { left: number | null };
    expect(fieldnote.left).toBe(6);
    expect(((await (await request.get(`${MOCK}/projects/tidemark/brief`)).json()) as { left: number | null }).left).toBeNull();   // approved: not being interviewed
    await page.goto('/p/fieldnote');
    await expect(page.locator('.s-panel .k-briefpanel__head .k-briefpanel__meta[aria-live="polite"]')).toHaveText('About 6 more questions');
  });

  test('an API with no count shows none, never the percentage', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6, left: () => undefined });
    await open(page);
    const head = page.locator('.s-panel .k-briefpanel__head');
    await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
    await expect(head).not.toContainText('covered');
    await expect(head).not.toContainText('%');
  });

  test('while the brief is read again the count stays, and the head does not move', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    // the unsaved turn reads the brief again, slowly (asking: 900ms), and Studio's answer did not count
    await asking(page, request, { answered: 7, patch: ANSWER_PHYSIO, unsaved: true, hold: 200 });
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await open(page);
    const count = page.locator('.s-panel .k-briefpanel__head .k-briefpanel__meta[aria-live="polite"]');
    await expect(count).toHaveText('About 2 more questions');
    const box = await count.boundingBox(), before = reads;
    await page.keyboard.press('1');
    await expect.poll(() => reads).toBeGreaterThan(before);   // the brief is being read again
    for (const wait of [0, 300, 300]) {
      await page.waitForTimeout(wait);
      await expect(count).toHaveText('About 2 more questions');
      expect(await count.boundingBox()).toEqual(box);
    }
    await expect(page.locator('.k-toast')).toHaveText('Studio couldn’t save that to the brief.');
    await expect(count).toHaveText('About 2 more questions');
  });

  test('a count that is not a count (below one) says nothing rather than something wrong', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6, left: () => -2 });
    await open(page);
    await expect(page.locator('.s-panel .k-briefpanel__head .k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
  });

  test('the brief and the map light each other: a mention, a sentence, a screen', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await open(page);
    const board = page.locator('.s-fm-board'), lit = (id: string) => node(page, id);
    // a mention lights its screen and dims the rest; every place the brief names it lights too
    const today = doc(page).locator('.k-mention[data-ref="page:today"]').first();
    await today.hover();
    await expect(board).toHaveAttribute('data-lit', '');
    await expect(lit('today')).toHaveClass(/is-lit/);
    await expect(lit('clinics')).not.toHaveClass(/is-lit/);
    await expect(lit('clinics')).toHaveCSS('opacity', '0.4');
    await expect(today).toHaveClass(/is-lit/);
    // a sentence, hovered or written in, lights what all its mentions name ("Patients can move or cancel…": the patient's screen)
    await page.mouse.move(0, 0);
    await expect(board).not.toHaveAttribute('data-lit', '');
    await doc(page).locator('[data-line="rule-1"] .k-briefpiece__text').focus();
    await expect(lit('book')).toHaveClass(/is-lit/);
    await expect(lit('today')).not.toHaveClass(/is-lit/);
    // a screen lights its sentences, and where the brief names it
    await lit('today').hover();
    await expect(doc(page).locator('[data-line="screen-today"] > .k-briefpiece__text')).toHaveClass(/is-lit/);
    await expect(today).toHaveClass(/is-lit/);
    await expect(doc(page).locator('[data-line="rule-1"] > .k-briefpiece__text')).not.toHaveClass(/is-lit/);
  });

  test('a click on a screen opens the brief on its first sentence and keeps both lit until Esc', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await open(page);
    const sentence = doc(page).locator('[data-line="screen-invoices"] > .k-briefpiece__text');
    await expect(sentence).not.toBeInViewport();
    await node(page, 'invoices').click();
    await expect(sentence).toBeInViewport();
    await expect(sentence).toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);   // held: leaving the map keeps both lit
    await expect(sentence).toHaveClass(/is-lit/);
    await expect(node(page, 'invoices')).toHaveClass(/is-lit/);
    await page.keyboard.press('Escape');
    await expect(sentence).not.toHaveClass(/is-lit/);
    await expect(page.locator('.s-fm-board')).not.toHaveAttribute('data-lit', '');
  });

  test('while a sentence is being written, the map lights it without moving the caret or the page', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 6 });
    await open(page);
    const rule = doc(page).locator('[data-line="rule-0"] .k-briefpiece__text');
    await rule.focus();
    await page.keyboard.press('ControlOrMeta+End');
    const before = await page.evaluate(() => ({ top: document.querySelector('.s-brief-body')!.scrollTop, at: getSelection()!.focusOffset }));
    await node(page, 'appointments').hover();
    await expect(doc(page).locator('[data-line="screen-appointments"] > .k-briefpiece__text')).toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);
    await expect(rule).toBeFocused();
    expect(await page.evaluate(() => ({ top: document.querySelector('.s-brief-body')!.scrollTop, at: getSelection()!.focusOffset }))).toEqual(before);
    await page.keyboard.type(' ever');
    await expect(rule).toHaveText('A physio is never booked twice at once ever');
    expect(calls.patch).toEqual([]);
  });

  test('Studio read the answer but the brief did not take it: it says so in one sentence, and the brief is read again so nothing unsaved stays', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, patch: ANSWER_PHYSIO, unsaved: true, hold: 600 });
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await open(page);
    const before = reads;
    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Today’s patients, in order']);
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');   // shown live while Studio wrote it
    await expect(page.locator('.k-toast')).toHaveText('Studio couldn’t save that to the brief.');   // not "couldn’t read that": it read it
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toHaveCount(0);   // the brief as stored: without it
    await expect(node(page, 'my-day')).toHaveCount(0);
    expect(reads).toBeGreaterThan(before);
    await expect(page.locator('.k-toast')).toHaveCount(1);
  });

  test('an approval that finds the brief changed is one sentence, and the brief is read again for the person to look at', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await page.route(new RegExp(`/api/mock/studio/projects/harbour/brief/approve$`), (r) => r.fulfill({ status: 409, json: { message: 'The brief changed while you were approving it. Have a look, then approve again.' } }));
    await open(page);
    const before = reads;
    const card = page.getByRole('group', { name: 'The brief is ready to plan' });
    await card.getByRole('button', { name: /Approve the brief/ }).click();
    await expect(page.locator('.k-toast')).toHaveText('The brief changed while you were approving it. Have a look, then approve again.');
    await expect.poll(() => reads).toBeGreaterThan(before);
    await expect(card).toHaveAttribute('data-state', 'waiting');   // it can be approved again
    expect(params(page).view).not.toBe('plan');   // still on the brief
  });

  test('when the brief is ready, "Approve the brief" waits in the thread; approving opens the plan', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');   // Harbour's brief is complete enough to approve
    await open(page);
    await expect(page.locator('.k-briefpanel__head')).toContainText('Ready to plan');
    const card = page.getByRole('group', { name: 'The brief is ready to plan' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('nothing blocking');
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveAttribute('placeholder', 'Tell me what to change');
    await card.getByRole('button', { name: /Approve the brief/ }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'plan' });
    await page.goto('/p/harbour?view=brief');
    await expect(thread(page).locator('.k-approval')).toHaveAttribute('data-state', 'done');
    await expect(thread(page).locator('.k-approval__line')).toContainText('Brief approved');
  });

  test('(Review Focus 5) "1", "[" and Esc in the composer or a brief sentence pick nothing and go nowhere', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 6 });
    await open(page);
    let navigations = 0;
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations++; });
    const url = page.url();

    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.click();
    await page.keyboard.type('1[');
    await page.keyboard.press('Escape');
    await expect(input).toHaveValue('1[');
    await expect(input).toBeFocused();

    const rule = doc(page).locator('[data-line="rule-0"] .k-briefpiece__text');
    await rule.focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' 1[');
    await expect(rule).toContainText('at once 1[');
    await page.keyboard.press('Escape');   // leaving the sentence saves it: a patch, not an answer
    await expect.poll(() => calls.patch.length).toBe(1);

    await page.waitForTimeout(300);
    expect(calls.messages).toEqual([]);
    await expect(question(page).locator('.k-option[aria-pressed="true"]')).toHaveCount(0);
    await expect(fold(page)).toHaveText('6 answers');
    expect(page.url()).toBe(url);
    expect(navigations).toBe(0);
  });

  test('"Ask me about it" while a question is open waits for the answer', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, {
      answered: 6,
      brief: (b) => { b.roles.push({ key: 'receptionist', label: 'Receptionist', description: '', staff: true }); },   // a role with no screen
    });
    await open(page);
    const act = doc(page).locator('[data-group="screens"] .k-lintnote--advisory .k-lintnote__act');
    await act.click();
    await expect(act).toHaveAttribute('data-tip', 'I’ll ask after this one');
    await page.waitForTimeout(300);
    expect(calls.messages).toEqual([]);
    await page.keyboard.press('2');
    await expect.poll(() => calls.messages).toEqual(['Ask them to rebook', 'Receptionist has no screen yet']);
  });

  test('while Studio plans, the brief is read, not written: no text to write in, no Add rows', async ({ page, request }) => {
    await scenario(request, 'SPECCING');
    await open(page, '/p/harbour?view=brief');
    await expect(doc(page)).toHaveAttribute('data-readonly', '');
    await expect(doc(page).locator('[contenteditable="true"]')).toHaveCount(0);
    await expect(doc(page).locator('.k-briefadd')).toHaveCount(0);
    await expect(page.locator('.k-briefpanel__head')).toContainText('approved');
    await expect(thread(page).locator('.k-approval')).toHaveAttribute('data-state', 'done');
    await expect(question(page)).toHaveCount(0);
  });

  test('the brief and the map fold into rails; a narrower window opens with the map folded', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    const map = page.locator('.s-brief-map'), rail = (name: string) => page.locator(`.s-brief-split > .k-rail[aria-label="${name}"]`);
    await expect(map).toBeHidden();
    await expect(rail('Map')).toBeVisible();
    await rail('Map').click();
    await expect(map).toBeVisible();
    await expect(node(page, 'today')).toBeVisible();
    await page.getByRole('button', { name: 'Layout' }).click();
    await page.getByRole('menu', { name: 'Layout' }).getByRole('menuitemcheckbox', { name: 'Brief' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.s-brief-body')).toBeHidden();
    await expect(rail('Brief')).toBeVisible();
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('studio-pane-brief')))!)).toMatchObject({ fold: 'a' });
  });

  test('on a phone the panel shows the brief or the map (Brief · Map)', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    const show = page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' });
    await expect(show.getByRole('button')).toHaveText(['Brief', 'Map']);
    await expect(page.locator('.s-brief-body')).toBeVisible();
    await expect(page.locator('.s-brief-map')).toBeHidden();
    await show.getByRole('button', { name: 'Map' }).click();
    await expect(page.locator('.s-brief-map')).toBeVisible();
    await expect(page.locator('.s-brief-body')).toBeHidden();
    await expect(node(page, 'today')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // Cinder's home is out of sight with the conversation: it is not drawn over the map
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown)).toBe(false);
    await page.waitForTimeout(300);
    await shot(page, 'brief-view-390');
  });

  test('(Review Focus 1) a 40-character screen title is cut in its node and whole in its tooltip', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const title = 'Today at the front desk of all six sites';
    expect(title).toHaveLength(40);
    await asking(page, request, { answered: 9, ready: true, brief: (b) => { b.screens.find((s) => s.key === 'today')!.title = title; } });
    await open(page);
    const name = node(page, 'today').locator('.s-fm-node__name');
    await expect(name).toHaveText(title);
    expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const box = (await node(page, 'today').boundingBox())!, inner = (await name.boundingBox())!;
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width);
    await name.hover();
    await expect(page.locator('#k-tip')).toHaveText(title);
    // what happens there is cut too, and whole in its tooltip; the node is read with both
    const sub = node(page, 'today').locator('.s-fm-node__sub');
    await expect(sub).toHaveAttribute('data-trunc', '');
    expect(await sub.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await sub.hover();
    await expect(page.locator('#k-tip')).toHaveText('The day’s appointments, by clinic');
    await expect(node(page, 'today')).toHaveAttribute('aria-label', `${title}, The day’s appointments, by clinic`);
  });
});

test.describe('screenshots', () => {
  const settle = async (page: Page) => { await page.mouse.move(0, 0); await page.waitForTimeout(1400); };

  test('brief-view-1440-dark', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await open(page);
    await settle(page);
    await shot(page, 'brief-view-1440-dark');
    await artifact('interview-v2', { as: 'brief-view-1440-dark' });
  });

  test('brief-view-ready', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await open(page);
    await settle(page);
    await shot(page, 'brief-view-ready');
    await artifact('interview-v2', { hash: 'ready', as: 'brief-view-ready' });
  });

  test('brief-view-1280-light', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await settle(page);
    await shot(page, 'brief-view-1280-light');
    await artifact('interview-v2', { theme: 'light', as: 'brief-view-1280-light' });
  });

  test('brief-view-1100', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await settle(page);
    await shot(page, 'brief-view-1100');
    await artifact('interview-v2', { as: 'brief-view-1100' });
  });

  test('brief-view-technical', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await settle(page);
    await shot(page, 'brief-view-technical');
    await artifact('interview-v2', { view: 'technical', as: 'brief-view-technical' });
  });
});
