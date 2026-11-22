import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test, expect, shot, consoleErrors, drained, held } from '../fixtures';
import { MOCK, BRIEF, MESSAGES, EDITS, scenario, MY_DAY, ANSWER_PHYSIO, asking, type Effects, type Msg, type BriefData } from '../brief-view-kit';
import { settled } from '../settle-kit';

/**
 * The Brief view (src/components/studio/views/brief-view.tsx, thread/interview.tsx) on the workspace page, as interview-v2.html
 * draws it: the interview in the conversation, the brief written in place beside the flow map. Harbour's transcript ends on the
 * review line, so the interview is read back cut after an earlier question (`asking`), with the brief as those answers left it;
 * the answers are answered here, so no message or brief change reaches the mock store (one copy per server, shared by every spec).
 * Each test sets Harbour's status with `_scenario` first; approving in the approval test does change the store, and the next
 * test's `_scenario` puts it back.
 */
/** What studio-shared `events.ts` says (a spec can't import the TypeScript of another package, so it reads the source): how long the server lets an interview run take, and the grace the page adds before it reads the brief for a run it lost. */
const eventsSource = readFileSync(path.join(import.meta.dirname, '..', '..', '..', 'shared', 'src', 'events.ts'), 'utf8');
const constant = (name: string) => Number(new RegExp(`${name} = ([\\d_]+)`).exec(eventsSource)![1].replaceAll('_', ''));
const INTERVIEW_TURN_LIMIT_MS = constant('INTERVIEW_TURN_LIMIT_MS'), INTERVIEW_RUN_GRACE_MS = constant('INTERVIEW_RUN_GRACE_MS');
const thread = (page: Page) => page.locator('.s-thread');
/** What was said so far: a chip for each answer in the trail, while the interview goes on (listed or folded only once the brief is approved). */
const answers = (page: Page) => thread(page).locator('.k-trail__chip');
/** The open question: the question and its control. (While Studio reads an answer `.k-ask` holds the thought line and the made rows, with no question.) */
const question = (page: Page) => thread(page).locator('.k-ask').filter({ has: page.locator('.k-ask__q') });
const heading = (page: Page) => thread(page).locator('.k-ask__q');
/** The tiles of the open question (a choice's answers), and the quiet row that decides for the person. */
const tiles = (page: Page) => question(page).locator('.k-tile');
const decide = (page: Page) => question(page).locator('.k-ask__decide');
/** The thought line while Studio reads an answer. */
const thinking = (page: Page) => thread(page).locator('.k-ask__think');
const doc = (page: Page) => page.locator('.s-brief-doc');
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
/** A question's note on the map: `q-open` is the one being asked, `q-<i>` the brief's own `openQuestions[i]`. */
const note = (page: Page, id = 'q-open') => page.locator(`.s-fm [data-note="${id}"]`);
/** What Cinder sits by: a screen's id, or `note:<id>` for a question's note. */
const perch = (page: Page) => page.evaluate(() => {
  const at = window.Kiln.cinder.live().state().perch as HTMLElement | null;
  return at?.dataset?.node ?? (at?.dataset?.note ? `note:${at.dataset.note}` : null);
});
/** The character is at home: on the composer (or the folded conversation's rail). With a question open that is where it waits. */
const home = (page: Page) => page.evaluate(() => !!(window.Kiln.cinder.live().state().perch as HTMLElement | null)?.matches('.k-composer, .k-rail__foot'));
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
  test('answering with 1: one message, the trail grows by one chip, Studio’s thought is up, the brief gains the sentence, the screen fires then cools, the character waits at home for the next question', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, patch: ANSWER_PHYSIO, hold: 800 });
    await open(page);
    await expect(answers(page)).toHaveCount(7);
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
    await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Today’s patients, in order', 'Their week', 'Notes still to write']);
    await expect(decide(page)).toContainText('Decide for me');   // a quiet row after the answers, not a tile
    await expect(decide(page).locator('.k-kbd')).toHaveText('4');   // its number key is the next one
    await expect(node(page, 'my-day')).toHaveCount(0);
    await expect(page.locator('.k-composer__hint')).toContainText('to answer');

    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Today’s patients, in order']);
    await expect(answers(page)).toHaveCount(8);
    await expect(thinking(page)).toHaveText(/\S/);   // while Studio reads, the thread says what it is doing: never a caret alone
    await expect(question(page)).toHaveCount(0);

    // the brief gains its sentence (and says it once, politely); the map fires the screen, then it cools (the rail's row for the piece is read in interview-turn.spec.ts, on a held stream)
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');
    await expect(page.locator('.s-panel p.k-sr[aria-live="polite"]')).toContainText('My day');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'firing');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'planned', { timeout: 5000 });

    // the next question; the character waits at home on the composer, not by its note on the map (appointments change on Appointments: "Who hears about changes?" hangs beside it)
    await expect(heading(page)).toHaveText('Who should hear when an appointment changes?');
    await expect(note(page)).toHaveText('Who hears about changes?');
    await expect.poll(() => home(page), { timeout: 6000 }).toBe(true);
    expect(await perch(page)).toBe(null);
    expect(calls.messages).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test('every question offers "Decide for me"; the composer answers in the person’s own words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 5 });
    await open(page);
    await expect(heading(page)).toHaveText('What should Harbour Clinics feel like?');
    await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Clinical but warm', 'Bright and friendly', 'Premium and quiet']);
    await expect(decide(page)).toContainText('Decide for me');   // this question has none of its own: the page adds it, after the answers, with the next number key
    await expect(decide(page).locator('.k-kbd')).toHaveText('4');
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(input).toHaveAttribute('placeholder', 'Or answer in your own words');
    await input.fill('Calm, like a good waiting room');
    await input.press('Enter');
    await expect.poll(() => calls.messages).toEqual(['Calm, like a good waiting room']);
    await expect(input).toHaveValue('');
    await expect(answers(page)).toHaveCount(6);
    await expect(heading(page)).toHaveText('When a patient misses an appointment, what should happen?');
    await expect(answers(page).last()).toContainText('Calm, like a good waiting room');
    await expect(thread(page).locator('.k-trail__first')).toContainText('Bookings for our six physio clinics');
    // a chip is what was said; the question it answered is its tooltip, and it points at no sentence of the brief: a press changes nothing
    const chip = answers(page).first(), url = page.url();
    await expect(chip).toHaveAttribute('data-tip', 'What does it need to keep track of?');
    await chip.click();
    await page.mouse.move(0, 0);
    expect(page.url()).toBe(url);
    await expect(doc(page).locator('.is-lit')).toHaveCount(0);
  });

  test('a new project opens on the idea and the first question, with an empty trail', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 0 });
    await open(page);
    await expect(heading(page)).toHaveText('What does it need to keep track of?');
    await expect(answers(page)).toHaveCount(0);
    await expect(thread(page).locator('.k-trail__first')).toContainText('Bookings for our six physio clinics');
    await expect(thread(page).locator('.k-trail__first')).toBeVisible();
  });

  test('an answer that never reaches Studio says so once, comes back to the composer, and the next one still goes', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 6, fail: 1 });
    await open(page);
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Text them a new time');
    await input.press('Enter');
    await expect(page.locator('.k-toast')).toHaveText('Studio isn’t answering. Try again when it is back.');   // the connection failed: that is what happened, and it is what is said
    await expect(input).toHaveValue('Text them a new time');
    await expect(answers(page)).toHaveCount(6);
    await expect(heading(page)).toHaveText('When a patient misses an appointment, what should happen?');
    await input.press('Enter');
    await expect.poll(() => calls.messages).toEqual(['Text them a new time', 'Text them a new time']);
    await expect(answers(page)).toHaveCount(7);
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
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
    await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible({ timeout: 15_000 });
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
    await expect(head).not.toContainText('Ready to build');
    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Charge a £20 fee']);
    await expect(count).toHaveText('About 2 more questions');
    await page.keyboard.press('1');   // the question that came back is open, and answered in turn
    await expect.poll(() => calls.messages).toHaveLength(2);
    await expect(count).toHaveText('One more question');
    await expect(count.locator('.k-num')).toHaveCount(0);
    await expect(count).toBeAttached();   // the same live region, its words changed
  });

  test('"Ready to build" when the brief is ready: no count and no percentage', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');   // Harbour is ready: the mock's own `left` is 0
    await open(page);
    const head = page.locator('.s-panel .k-briefpanel__head');
    await expect(head).toContainText('Ready to build');
    await expect(head.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('');
    await expect(head).not.toContainText('more question');
    await expect(head).not.toContainText('covered');
  });

  test('the mock counts what is left with the API’s function: Fieldnote’s head, and `left` of every version of the brief', async ({ request, page }) => {
    // Fieldnote is a draft at 41%, three answers in: a standard interview's eight less three outweighs what is still open (one rule and one
    // kind of person count in full since the app-generator merge, so fewer things are open than the six there were)
    const fieldnote = (await (await request.get(`${MOCK}/projects/fieldnote/brief`)).json()) as { left: number | null };
    expect(fieldnote.left).toBe(5);
    expect(((await (await request.get(`${MOCK}/projects/tidemark/brief`)).json()) as { left: number | null }).left).toBeNull();   // approved: not being interviewed
    await page.goto('/p/fieldnote');
    await expect(page.locator('.s-panel .k-briefpanel__head .k-briefpanel__meta[aria-live="polite"]')).toHaveText('About 5 more questions');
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

  test('the approval card says what will be built, in the person’s words, and what is still open: "N questions still open" when the brief holds some, "nothing blocking" when it holds none', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    await open(page);
    await expect(card.locator('.k-approval__fact').first()).toHaveText('4 kinds of people · 4 kinds of things · 8 pages');
    await expect(card.getByRole('button', { name: /Approve and build/ })).toBeVisible();
    await expect(card).toContainText('nothing blocking');
    const hold = async (texts: string[]) => expect((await request.patch(`${MOCK}/projects/harbour/brief`, { data: { patches: texts.map((text) => ({ path: 'openQuestions.-', value: { text, label: text, about: 'page:appointments' } })) } })).ok()).toBe(true);
    await hold(['Who hears about changes?']);
    await open(page);
    await expect(card.locator('.k-approval__meta')).toContainText('1 question still open');
    await expect(card).not.toContainText('nothing blocking');
    await hold(['Do leave days count as covered?']);
    await open(page);
    await expect(card.locator('.k-approval__meta')).toContainText('2 questions still open');
    await expect(card).not.toContainText('nothing blocking');
  });

  test('an approval that finds the brief changed is one sentence, and the brief is read again for the person to look at', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await page.route(new RegExp(`/api/mock/studio/projects/harbour/brief/approve$`), (r) => r.fulfill({ status: 409, json: { message: 'The brief changed while you were approving it. Have a look, then approve again.' } }));
    await open(page);
    const before = reads;
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    await card.getByRole('button', { name: /Approve and build/ }).click();
    await expect(page.locator('.k-toast')).toHaveText('The brief changed while you were approving it. Have a look, then approve again.');
    await expect.poll(() => reads).toBeGreaterThan(before);
    await expect(card).toHaveAttribute('data-state', 'waiting');   // it can be approved again
    expect(params(page).view).not.toBe('plan');   // still on the brief
  });

  test('when the brief is ready, "Approve and build" waits in the thread; approving opens the build', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');   // Harbour's brief is complete enough to approve
    await open(page);
    await expect(page.locator('.k-briefpanel__head')).toContainText('Ready to build');
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('nothing blocking');
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveAttribute('placeholder', 'Tell me what to change');
    await card.getByRole('button', { name: /Approve and build/ }).click();
    await expect.poll(() => params(page)).toEqual({ view: 'build' });
    await page.goto('/p/harbour?view=brief');
    await expect(thread(page).locator('.k-approval')).toHaveAttribute('data-state', 'done');
    await expect(thread(page).locator('.k-approval__line')).toContainText('Brief approved');
  });

  /** The person writes into the sentence that is several fields of the brief (so it is no patch of one) and leaves it. */
  const KEEPS = 'It keeps patients, appointments, clinics and invoices.';
  async function writeKeeps(page: Page, more = ' and referrals.') {
    const words = doc(page).locator('[data-line="keeps"] .k-briefpiece__text');
    await words.focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Backspace');   // the full stop
    await page.keyboard.type(more);
    await page.keyboard.press('Escape');
    return words;
  }

  test('words written into the brief are an edit, not an answer: POST /brief/edits, the open question and the thread stay as they were, and the map fires for what Studio recorded', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, edit: { patch: ANSWER_PHYSIO, hold: 300 } });
    let messageReads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && MESSAGES.test(r.url())) messageReads++; });
    await open(page);
    const title = heading(page);
    await expect(title).toHaveText('What should a physio see first each morning?');
    const options = await tiles(page).locator('.k-tile__t').allTextContents();
    const asked = await question(page).elementHandle();   // the same element after the edit means the same question: it is keyed by its id
    const lines = await thread(page).innerText();
    const readsBefore = messageReads;
    await expect(node(page, 'my-day')).toHaveCount(0);

    await writeKeeps(page);
    await expect.poll(() => calls.edits).toEqual(['It keeps patients, appointments, clinics and invoices and referrals.']);
    expect(calls.messages).toEqual([]);   // not an answer
    expect(calls.patch).toEqual([]);      // and not one field of the brief
    // what Studio recorded shows in the brief and fires its screen on the map, then it cools
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'firing');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'planned', { timeout: 5000 });
    // the question is the one that was open: same words, same answers, same element, still answerable; the thread has no new line
    await expect(title).toHaveText('What should a physio see first each morning?');
    expect(await tiles(page).locator('.k-tile__t').allTextContents()).toEqual(options);
    expect(await asked!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(answers(page)).toHaveCount(7);
    expect(await thread(page).innerText()).toBe(lines);
    await expect(tiles(page).first()).toBeEnabled();   // still answerable
    // the conversation is not read again: an edit is not part of it
    await page.waitForTimeout(300);
    expect(messageReads).toBe(readsBefore);
    await expect(page.locator('.k-toast')).toHaveCount(0);
    expect(errors).toEqual([]);
    // an answer after it is still an answer: the open question takes it, and the composer's words go to /messages too
    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Today’s patients, in order']);
    expect(calls.edits).toHaveLength(1);
  });

  test('"Take out: …" of a sentence that is several fields is an edit too; the composer’s words are an answer', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, edit: {} });
    await open(page);
    const words = doc(page).locator('[data-line="keeps"] .k-briefpiece__text');
    await words.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect.poll(() => calls.edits).toEqual([`Take out: ${KEEPS}`]);
    expect(calls.messages).toEqual([]);
    expect(calls.patch).toEqual([]);
    // composer words are an answer to the open question: /messages, and no edit
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('Their week, by clinic');
    await input.press('Enter');
    await expect.poll(() => calls.messages).toEqual(['Their week, by clinic']);
    expect(calls.edits).toHaveLength(1);
  });

  test('an edit written while a turn streams waits its turn, and its words stay on the page meanwhile', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, patch: ANSWER_PHYSIO, hold: 900, edit: { patch: { path: 'rules.-', value: { text: 'Studio’s reading', kind: 'validation' } } } });
    await open(page);
    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Today’s patients, in order']);
    const words = await writeKeeps(page);   // Studio is still reading the answer
    await page.waitForTimeout(400);
    expect(calls.edits).toEqual([]);        // not interleaved with the answer
    await expect(words).toContainText('and referrals');   // kept on the page
    await expect.poll(() => calls.edits, { timeout: 6000 }).toEqual(['It keeps patients, appointments, clinics and invoices and referrals.']);
    await expect(answers(page)).toHaveCount(8);
    await expect(doc(page).locator('.k-briefpiece__text', { hasText: 'Studio’s reading' })).toHaveCount(1);   // what it recorded
    await expect(page.locator('.k-toast')).toHaveCount(0);
  });

  const DROPPED = 'The connection dropped. Check the brief before writing that again.';
  for (const [name, edit, toast, live] of [
    ['an interviewer that fails', { error: 'read' }, 'Studio couldn’t read that.', false],
    ['a request the server refuses', { error: 'status' }, 'Studio couldn’t read that.', false],
    ['a brief that does not take what was shown', { error: 'unsaved', patch: ANSWER_PHYSIO }, 'Studio couldn’t save that to the brief.', true],
    ['words with nothing in them to record', {}, 'Studio read that, but it changed nothing in the brief.', false],
    ['a stream that ends with neither edit.done nor an error', { error: 'ends', patch: ANSWER_PHYSIO }, DROPPED, false],   // the whole stream is in at once: what it showed is gone before it can be looked for (the cut stream, below, shows it)
  ] as const) {
    test(`${name}: one sentence, the brief is read again so the page does not keep what the brief does not have, and the open question stands`, async ({ page, request }) => {
      await scenario(request, 'DRAFTING');
      const calls = await asking(page, request, { answered: 7, edit });
      let reads = 0;
      page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
      await open(page);
      const before = reads, lines = await thread(page).innerText();
      const words = await writeKeeps(page);
      await expect.poll(() => calls.edits).toHaveLength(1);
      if (live) await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');   // shown as Studio wrote it
      await expect(page.locator('.k-toast')).toHaveText(toast);
      await expect.poll(() => reads).toBeGreaterThan(before);
      await expect(words).toHaveText(KEEPS);   // built again from the brief: the sentence is the one the brief has
      await expect(doc(page).locator('[data-line="screen-my-day"]')).toHaveCount(0);
      await expect(page.locator('.k-toast')).toHaveCount(1);
      expect(calls.messages).toEqual([]);
      expect(await thread(page).innerText()).toBe(lines);
      await expect(heading(page)).toHaveText('What should a physio see first each morning?');
      // and the next edit still goes
      await writeKeeps(page, ' and again.');
      await expect.poll(() => calls.edits).toHaveLength(2);
    });
  }

  test('a connection that fails before an answer comes: the words never reached Studio, so they stay in the document, marked, the open question stands, and nothing is read again', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, edit: { error: 'drop' } });
    let reads = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
    await open(page);
    const before = reads, lines = await thread(page).innerText();
    const words = await writeKeeps(page);
    await expect.poll(() => calls.edits).toHaveLength(1);
    await expect(page.locator('.k-toast')).toHaveText('Studio isn’t answering. What you wrote stays here, and goes when it is back.');
    await expect(words).toContainText('and referrals');   // kept: it is unsent, not lost
    await expect(doc(page).locator('[data-line="keeps"]')).toHaveAttribute('data-unsent', '');
    await page.waitForTimeout(600);
    expect(reads).toBe(before);   // nothing changed on the server: nothing to read
    expect(calls.messages).toEqual([]);
    expect(await thread(page).innerText()).toBe(lines);
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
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
    const cut = await cutting([{ type: 'brief.patch', ...ANSWER_PHYSIO }]);
    try {
      await page.clock.install();   // the second reading is 240 s away: the page's clock is ours to move
      const calls = await asking(page, request, { answered: 7, edit: { error: 'cut', cut: cut.url, patch: ANSWER_PHYSIO } });
      let reads = 0;
      page.on('request', (r) => { if (r.method() === 'GET' && BRIEF.test(r.url())) reads++; });
      await open(page);
      const before = reads, lines = await thread(page).innerText();
      const words = await writeKeeps(page);
      await expect.poll(() => calls.edits).toHaveLength(1);
      await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');   // what arrived before the cut was shown
      await expect(page.locator('.k-toast')).toHaveText('The connection dropped. Check the brief before writing that again.');   // not "couldn’t read that": the server may still be at it
      await expect.poll(() => reads).toBe(before + 1);   // read at once
      await expect(words).toHaveText(KEEPS);   // the page is the brief as the server has it now
      await expect(doc(page).locator('[data-line="screen-my-day"]')).toHaveCount(0);
      expect(await thread(page).innerText()).toBe(lines);
      // not again until the server's run would have timed out and saved (its limit and the grace for the kill and the save), then once
      await page.clock.fastForward(INTERVIEW_TURN_LIMIT_MS + INTERVIEW_RUN_GRACE_MS - 1000);
      await page.waitForTimeout(300);
      expect(reads).toBe(before + 1);
      await page.clock.fastForward(2000);
      await expect.poll(() => reads).toBe(before + 2);
      await page.waitForTimeout(300);
      expect(reads).toBe(before + 2);
      expect(calls.messages).toEqual([]);
    } finally {
      await cut.close();
    }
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
    await expect(question(page).locator('.k-tile[data-picked]')).toHaveCount(0);
    await expect(answers(page)).toHaveCount(6);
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
    expect(calls.edits).toEqual([]);   // a question for Studio, not an edit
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
    // the plan stage draws a page's parts, not what happens there (its sentence in the brief says that): the node is read with its name and its parts
    await expect(node(page, 'today').locator('.s-fm-node__sub')).toHaveCount(0);
    await expect(node(page, 'today')).toHaveAttribute('aria-label', new RegExp(`^${title}: \\S`));
  });
});

type Held = { text: string; label?: string; about?: string };
/** Harbour's brief as the server answers it, holding these open questions. */
const holding = (...held: Held[]) => (b: BriefData) => { (b as unknown as { openQuestions: Held[] }).openQuestions = held; };

/**
 * The questions the interview left open, as dashed notes on the map (item 6): the one being asked and the brief's own `openQuestions`, each at
 * the screen it is about. Harbour's lanes: Patient (Book online), Front desk (Appointments, Today, Patients, Invoices), Physio (My day),
 * Operations manager (Clinics).
 */
test.describe('open questions on the map', () => {
  const box = async (loc: Locator) => (await loc.boundingBox())!;
  const looks = (loc: Locator) => loc.evaluate((e) => { const c = getComputedStyle(e); return { text: c.color, line: c.borderTopColor, fill: c.backgroundColor, style: c.borderTopStyle }; });
  /** A design token as the browser computes it, to compare with what a piece wears. */
  const token = (page: Page, name: string) => page.evaluate((n) => { const d = document.createElement('div'); d.style.color = `var(--${n})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, name);
  const upright = async (page: Page) => (await page.locator('.s-fm-board').getAttribute('data-orient')) === 'v';
  /**
   * The screens and notes a question's link is drawn through: points sampled along the path of each link (but its first and last 4px, where it
   * meets its own two ends), against the boxes of every screen and note, each shrunk by a pixel. Empty when no link runs over any.
   */
  const through = (page: Page) => page.evaluate(() => {
    const boxes = [...document.querySelectorAll<HTMLElement>('.s-fm-node, .s-fm-ask')].map((e) => ({ id: e.dataset.node ?? `note:${e.dataset.note}`, ...e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number } }));
    const out: string[] = [];
    for (const path of document.querySelectorAll<SVGPathElement>('.s-fm-edge[data-edge^="qe-"] path.s-fm-line')) {
      const id = (path.parentElement as unknown as HTMLElement).dataset.edge!, m = path.getScreenCTM()!, len = path.getTotalLength();
      for (let l = 4; l <= len - 4; l += 2) {
        const p = path.getPointAtLength(l), at = new DOMPoint(p.x, p.y).matrixTransform(m);
        for (const b of boxes) if (at.x > b.x + 1 && at.x < b.x + b.width - 1 && at.y > b.y + 1 && at.y < b.y + b.height - 1) out.push(`${id} runs through ${b.id}`);
      }
    }
    return [...new Set(out)];
  });
  /**
   * The words of the map that Cinder's drawn body covers: the body's pixels (its svg's rects) against the text of every `[data-key]` piece (a
   * screen's name and what happens there, a note's label). Empty while Cinder is not on screen.
   */
  const covered = (page: Page) => page.evaluate(() => {
    if (!window.Kiln.cinder.live().state().shown) return [];
    const px = [...document.querySelectorAll('.k-cinder-live__body svg rect')].map((r) => r.getBoundingClientRect()).filter((r) => r.width > 0);
    if (!px.length) return [];
    const body = { l: Math.min(...px.map((r) => r.left)), r: Math.max(...px.map((r) => r.right)), t: Math.min(...px.map((r) => r.top)), b: Math.max(...px.map((r) => r.bottom)) };
    const out: string[] = [], range = document.createRange();
    for (const piece of document.querySelectorAll<HTMLElement>('.s-fm [data-key]')) {
      for (const walk = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT); walk.nextNode();) {
        const text = walk.currentNode as Text;
        if (!/\S/.test(text.data)) continue;
        range.selectNodeContents(text);
        for (const q of range.getClientRects()) if (Math.min(body.r, q.right) - Math.max(body.l, q.left) > 1 && Math.min(body.b, q.bottom) - Math.max(body.t, q.top) > 1) out.push(`${piece.dataset.key}: ${text.data.trim()}`);
      }
    }
    return [...new Set(out)];
  });
  /** Two boxes share ground. */
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

  test('the open question is a dashed note at its screen’s column, in another lane, brighter than the ones the brief holds open; hovering shows the whole question and lights its screen', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8, brief: holding({ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'page:invoices' }) });
    await open(page);
    const asked = note(page), held = note(page, 'q-0');
    await expect(asked).toHaveText('Who hears about changes?');
    await expect(held).toHaveText('Leave counts as covered?');
    await expect(asked).toHaveAttribute('role', 'note');
    await expect(asked).toHaveAttribute('data-state', 'ask');
    await expect(held).toHaveAttribute('data-state', 'raw');

    // where: along the journey at Appointments’ column, across in Physio’s lane (the nearest free one: Patient’s holds Book online)
    const along = (await upright(page)) ? 'y' : 'x', across = along === 'y' ? 'x' : 'y', size = across === 'x' ? 'width' : 'height';
    const at = await box(node(page, 'appointments')), q = await box(asked), physio = await box(page.locator('.s-fm-lane[data-lane="2"]'));
    expect(Math.abs(q[along] - at[along])).toBeLessThan(2);
    expect(q[across] + q[size] / 2).toBeGreaterThan(physio[across]);
    expect(q[across] + q[size] / 2).toBeLessThan(physio[across] + physio[size]);
    // the held one hangs at Invoices’ column the same way, and the two never share a cell
    expect(Math.abs((await box(held))[along] - (await box(node(page, 'invoices')))[along])).toBeLessThan(2);
    expect(overlap(q, await box(held))).toBe(false);
    // its link is dashed, as the artifact's q3c is: `ask` while it is the question being asked, `raw` for a held one; the journey's stays solid
    const link = (id: string) => page.locator(`.s-fm-edge[data-edge="${id}"]`);
    await expect(link('qe-q-open')).toHaveAttribute('data-state', 'ask');
    await expect(link('qe-q-0')).toHaveAttribute('data-state', 'raw');
    for (const id of ['qe-q-open', 'qe-q-0']) await expect(link(id).locator('.s-fm-line')).toHaveCSS('stroke-dasharray', '3px, 5px');
    await expect(link('go-book-today').locator('.s-fm-line')).toHaveCSS('stroke-dasharray', 'none');
    expect(await through(page)).toEqual([]);

    // dashed and quiet; the one being asked is the brighter: text-secondary on a line-control border, against text-muted on line-strong
    const [a, h] = [await looks(asked), await looks(held)];
    expect([a.style, h.style]).toEqual(['dashed', 'dashed']);
    expect([a.fill, h.fill]).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)']);
    expect(a.text).toBe(await token(page, 'text-secondary'));
    expect(h.text).toBe(await token(page, 'text-muted'));
    expect(a.line).toBe(await token(page, 'line-control'));
    expect(h.line).toBe(await token(page, 'line-strong'));

    // the tooltip is the whole question, and the screen it is about lights with it
    await asked.hover();
    await expect(page.locator('#k-tip')).toHaveText('Who should hear when an appointment changes?');
    await expect(node(page, 'appointments')).toHaveClass(/is-lit/);
    await expect(held).toHaveCSS('opacity', '0.4');   // the rest step back, as every piece does
    await page.mouse.move(0, 0);
    await expect(page.locator('.s-fm-board')).not.toHaveAttribute('data-lit', '');
  });

  test('the answer arrives: the note goes at once, the answer’s screen fires as usual, and the next question brings its own note', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6, patch: ANSWER_PHYSIO, hold: 900 });
    await open(page);
    await expect(note(page)).toHaveText('If they miss it?');   // about Today
    // Today’s column: Patient’s cell below Book online has the journey coming down through it, and Physio’s is free (its screen is not written yet)
    const along = (await upright(page)) ? 'y' : 'x', across = along === 'y' ? 'x' : 'y', size = across === 'x' ? 'width' : 'height';
    const today = await box(node(page, 'today')), q = await box(note(page)), physio = await box(page.locator('.s-fm-lane[data-lane="2"]'));
    expect(Math.abs(q[along] - today[along])).toBeLessThan(2);
    expect(q[across] + q[size] / 2).toBeGreaterThan(physio[across]);
    expect(q[across] + q[size] / 2).toBeLessThan(physio[across] + physio[size]);
    await page.keyboard.press('1');
    await expect(note(page)).toHaveCount(0);   // while Studio reads the answer there is no open question
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'firing');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'planned', { timeout: 6000 });
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
    await expect(note(page)).toHaveText('Their first screen?');   // about the physio: the screen the answer just wrote
    await expect.poll(() => home(page), { timeout: 6000 }).toBe(true);   // the character is home on the composer, listening: it does not walk to the note
  });

  test('a question about a screen that is not on the map yet has no note: it stays a sentence and a line in the thread', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7 });   // the physio’s first screen: the physio has none yet
    await open(page);
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
    await expect(page.locator('.s-fm-ask')).toHaveCount(0);
    await expect.poll(() => home(page), { timeout: 3000 }).toBe(true);   // the character is home, as with any open question
  });

  test('a ref that names nothing falls back to the words, then to nothing; a question the brief holds stays a sentence either way', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 9, ready: true, brief: holding(
      { text: 'Who pays the deposit?', label: 'Who pays?', about: 'page:nowhere' },
      { text: 'Do invoices go out on the day?', about: 'page:ghost' },
      { text: 'What does the physio see first?', about: 'role:physio' },
    ) });
    await open(page);
    await expect(doc(page).locator('[data-line^="open-"]')).toHaveCount(3);
    await expect(note(page, 'q-0')).toHaveCount(0);   // names nothing, and its words name nothing
    await expect(note(page, 'q-1')).toHaveCount(1);   // its words name the invoices (a record the Invoices screen is about)
    await expect(note(page, 'q-1')).toHaveText('Do invoices go out on the day?');
    await expect(note(page, 'q-2')).toHaveCount(1);   // role:physio: the first screen in their lane
    const along = (await upright(page)) ? 'y' : 'x';
    expect(Math.abs((await box(note(page, 'q-1')))[along] - (await box(node(page, 'invoices')))[along])).toBeLessThan(2);
    expect(Math.abs((await box(note(page, 'q-2')))[along] - (await box(node(page, 'my-day')))[along])).toBeLessThan(2);
  });

  test('at 1440, with a question open, Cinder is at home on the composer (not by the question’s note) and covers none of the map’s words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8 });
    await open(page);
    await expect(note(page)).toBeVisible();
    await expect.poll(() => home(page), { timeout: 6000 }).toBe(true);
    await settled(page);
    expect(await home(page)).toBe(true);
    expect(await perch(page)).not.toBe('note:q-open');
    expect(await covered(page)).toEqual([]);
  });

  test('at 1100 with the map open, the note at the clipped edge is nothing Cinder goes to: it stays at home on the composer whether or not the pane is scrolled to the note, and covers none of the map’s words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8, brief: holding({ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'page:invoices' }) });
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await page.locator('.s-brief-split > .k-rail[aria-label="Map"]').click();
    await expect(note(page)).toBeVisible();
    await settled(page);
    const wholly = () => page.evaluate(() => {
      const n = document.querySelector('.s-fm [data-note="q-open"]')!.getBoundingClientRect(), p = document.querySelector('.s-fm')!.getBoundingClientRect();
      return n.left >= p.left && n.right <= p.right && n.top >= p.top && n.bottom <= p.bottom;
    });
    expect(await wholly()).toBe(false);                 // Physio’s lane is cut by the pane’s edge
    expect(await home(page)).toBe(true);
    expect(await covered(page)).toEqual([]);
    // scrolled until the note is wholly in view, the character still has no reason to go to it; scrolled back, it is as it was
    await note(page).evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    await expect.poll(() => wholly()).toBe(true);
    await page.waitForTimeout(600);
    await settled(page);
    expect(await home(page)).toBe(true);
    expect(await perch(page)).not.toBe('note:q-open');
    expect(await covered(page)).toEqual([]);
    await page.locator('.s-fm').evaluate((el) => { el.scrollLeft = 0; el.scrollTop = 0; });
    await page.waitForTimeout(300);
    await settled(page);
    expect(await home(page)).toBe(true);
    expect(await covered(page)).toEqual([]);
  });

  test('a link never runs over a screen: a question about the front desk’s first screen goes round by the gutter, and one about Book online, two lanes from a free cell, gets a new column', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8, brief: holding({ text: 'Who covers the front desk at lunch?', label: 'Lunch cover?', about: 'role:frontDesk' }, { text: 'Where do patients book?', label: 'Where do they book?', about: 'page:book' }) });
    await open(page);
    const along = (await upright(page)) ? 'y' : 'x', across = along === 'y' ? 'x' : 'y', size = across === 'x' ? 'width' : 'height';
    const [asked, lunch, book] = [await box(note(page)), await box(note(page, 'q-0')), await box(note(page, 'q-1'))];
    const at = async (id: string) => box(node(page, id));
    const lane = async (i: number) => box(page.locator(`.s-fm-lane[data-lane="${i}"]`));
    const inLane = async (b: typeof asked, i: number) => { const l = await lane(i), c = b[across] + b[size] / 2; return c > l[across] && c < l[across] + l[size]; };
    // the open question (about appointments) takes Physio’s cell at Appointments’ row; the lunch question, with that taken, goes to a neighbouring row of another lane (Patient’s, by Patients), not to the end of Front desk’s lane
    expect(Math.abs(asked[along] - (await at('appointments'))[along])).toBeLessThan(2);
    expect(await inLane(asked, 2)).toBe(true);
    expect(Math.abs(lunch[along] - (await at('patients'))[along])).toBeLessThan(2);
    expect(await inLane(lunch, 0)).toBe(true);
    // the Book online question: the only free cell in its row has Appointments between, so it hangs after the last row, in the lane beside
    expect(book[along]).toBeGreaterThan((await at('invoices'))[along]);
    expect(await inLane(book, 1)).toBe(true);   // Front desk’s lane, past its last screen
    expect(await through(page)).toEqual([]);
    for (const id of ['qe-q-open', 'qe-q-0', 'qe-q-1']) await expect(page.locator(`.s-fm-edge[data-edge="${id}"] .s-fm-line`)).toHaveCSS('stroke-dasharray', '3px, 5px');
  });

  test('ten open questions each find a free cell, and none sits on a screen or on another note', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const many = Array.from({ length: 10 }, (_, i) => ({ text: `Question ${i + 1} about the front desk?`, label: `Question ${i + 1}?`, about: 'page:today' }));
    await asking(page, request, { answered: 9, ready: true, brief: holding(...many) });
    await open(page);
    await expect(page.locator('.s-fm-ask')).toHaveCount(10);
    await expect(doc(page).locator('[data-line^="open-"]')).toHaveCount(10);
    const notes = await Promise.all(Array.from({ length: 10 }, async (_, i) => box(note(page, `q-${i}`))));
    const screens = await Promise.all(['book', 'appointments', 'today', 'patients', 'invoices', 'my-day', 'clinics'].map((id) => box(node(page, id))));
    const board = await box(page.locator('.s-fm-board'));
    expect(await through(page)).toEqual([]);   // and no link runs over a screen or a note
    notes.forEach((n, i) => {
      for (const other of notes.slice(i + 1)) expect(overlap(n, other)).toBe(false);
      for (const s of screens) expect(overlap(n, s)).toBe(false);
      expect(n.x).toBeGreaterThanOrEqual(board.x - 1);
      expect(n.x + n.width).toBeLessThanOrEqual(board.x + board.width + 1);
    });
  });

  test('a long label is cut in its note and whole in its tooltip; a note without a label is made from the question’s first words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const text = 'Should a recorded leave day count as covered for the lock rule?', long = 'Does a recorded leave day at any of the six clinics count as covered for the lock rule';
    await asking(page, request, { answered: 9, ready: true, brief: holding({ text, about: 'page:invoices' }, { text: `${long}?`, label: `${long}?`, about: 'page:patients' }) });
    await open(page);
    await expect(note(page, 'q-0')).toHaveText('Should a recorded leave day…?');
    await note(page, 'q-0').hover();
    await expect(page.locator('#k-tip')).toHaveText(text);
    const cut = note(page, 'q-1'), lane = await box(page.locator('.s-fm-lane[data-lane="2"]'));
    await expect(cut).toHaveAttribute('data-trunc', '');
    expect(await cut.locator('> span').evaluate((e) => e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight)).toBe(true);
    const q = await box(cut);
    expect(q.width).toBeLessThanOrEqual(lane.width + 1);   // never wider than the lane it hangs in (or the column, in lanes)
    await page.mouse.move(0, 0);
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
      await open(page);
      await expect(page.locator('.s-fm-ask')).toHaveCount(0);
      const group = doc(page).locator('[data-group="how"]');
      await group.hover();
      await group.getByRole('button', { name: 'Add a detail' }).click();
      await page.keyboard.type(words);
      await page.keyboard.press('Escape');
      await expect.poll(() => sent).toEqual([words]);
      await expect(note(page, 'q-0')).toHaveText('Who pays when an appointment is…?', { timeout: 10_000 });   // the label made from its first words
      await expect(doc(page).locator('[data-line="open-0"] .k-briefpiece__text')).toHaveText(words);
      expect(await box(note(page, 'q-0'))).toBeTruthy();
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

  test('on a phone the notes keep the same cells: beside their screens in the lanes, over nothing, and the page does not widen', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8, brief: holding({ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'page:invoices' }) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).click();
    await expect(note(page)).toBeVisible();
    await expect(note(page, 'q-0')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const upright = await page.locator('.s-fm-board').getAttribute('data-orient') === 'v', along = upright ? 'y' : 'x';
    const asked = await box(note(page)), held = await box(note(page, 'q-0'));
    expect(Math.abs(asked[along] - (await box(node(page, 'appointments')))[along])).toBeLessThan(2);   // Appointments’ column
    expect(Math.abs(held[along] - (await box(node(page, 'invoices')))[along])).toBeLessThan(2);       // Invoices’ column
    for (const id of ['book', 'appointments', 'today', 'patients', 'invoices', 'my-day', 'clinics']) for (const n of [asked, held]) expect(overlap(n, await box(node(page, id)))).toBe(false);
    expect(overlap(asked, held)).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await settled(page);
    expect(await covered(page)).toEqual([]);   // Cinder covers none of the map’s words (it is at home, out of sight with the conversation, or on a perch that is clear)
    await shot(page, 'brief-view-ask-390');
  });

  test('rewriting an open question’s sentence clears its label, so the note says the new words, not the old', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const url = `${MOCK}/projects/harbour/brief`, was = 'Should a recorded leave day count as covered for the lock rule?';
    expect((await request.patch(url, { data: { patches: [{ path: 'openQuestions.-', value: { text: was, label: 'Leave counts as covered?', about: 'page:invoices' } }] } })).ok()).toBe(true);
    const sent: unknown[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && BRIEF.test(r.url())) sent.push(r.postDataJSON()); });
    try {
      await open(page);
      await expect(note(page, 'q-0')).toHaveText('Leave counts as covered?');
      const piece = doc(page).locator('[data-line="open-0"] .k-briefpiece__text');
      await piece.focus();
      await page.keyboard.press('ControlOrMeta+End');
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
  test('brief-view-1100-light', async ({ page, request, artifact }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8 });   // the last question but one: "One more question"
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await open(page);
    await settled(page);
    await expect(page.locator('.s-panel .k-briefpanel__head .k-briefpanel__meta')).toHaveText('One more question');
    await shot(page, 'brief-view-1100-light');
    await artifact('interview-v3', { theme: 'light', as: 'brief-view-1100-light' });
  });

  /** The questions left open as notes on the map (item 6): the one being asked and two the brief holds, at the map's own size. */
  const HELD = [{ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'page:invoices' }, { text: 'Who covers the front desk at lunch?', about: 'role:frontDesk' }];
  for (const [name, theme, size] of [['1440-dark', 'dark', [1440, 900]], ['1440-light', 'light', [1440, 900]], ['1100-dark', 'dark', [1100, 760]], ['1100-light', 'light', [1100, 760]]] as const) {
    test(`brief-view-ask-${name}`, async ({ page, request }) => {
      await scenario(request, 'DRAFTING');
      await asking(page, request, { answered: 8, brief: holding(...HELD) });
      await page.setViewportSize({ width: size[0], height: size[1] });
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await open(page);
      if (size[0] < 1200) await page.locator('.s-brief-split > .k-rail[aria-label="Map"]').click();   // a narrower window opens with the map folded
      await expect(note(page)).toBeVisible();
      await settled(page);
      await shot(page, `brief-view-ask-${name}`);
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
 * Answer previews (item 5): pointing at an answer of the open question (or focusing it) previews what the interviewer wrote for it, as interview-v2 does:
 * ghost (dashed) pieces on the map, a dashed ghost sentence when only the brief is in view. Heat, Cinder and motion read the real brief only. These tests
 * give the transcript's open question the effects its stored message would have (`asking`'s `effects`, or the real DRAFTING seed's own).
 */
test.describe('answer previews', () => {
  // the mock is one copy per server: leave Harbour as the other specs find it (the whole interview), not partway
  test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });
  /** What each answer of the physio question would do (the seventh): the first screen she lands on. "Decide for me" has none written. */
  const PHYSIO: Effects = [
    [{ path: 'screens.-', value: MY_DAY }],
    [{ path: 'screens.-', value: { ...MY_DAY, purpose: 'A calendar of their week', kind: 'calendar' } }],
    [{ path: 'screens.-', value: { ...MY_DAY, purpose: 'The notes they still have to write', kind: 'list' } }],
    null,
  ];
  const box = async (loc: Locator) => (await loc.boundingBox())!;
  /** The `i`th answer of the open question (a tile; "Decide for me" is `decide`, a row of its own). */
  const option = (page: Page, i: number) => tiles(page).nth(i);
  const ghosts = (page: Page) => page.locator('.s-fm [data-state="ghost"]');
  const ghostDoc = (page: Page) => doc(page).locator('.s-brief-ghost');
  /** What runs on the map right now: a preview never starts anything there. */
  const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.target?.closest?.('.s-fm')).length);
  const frames = (m: Msg) => [...m.text.split(/(?<= )/).map((w) => ({ type: 'question.delta', text: w })), { type: 'question.done', id: m.id, dimension: m.dimension, suggestions: m.suggestions, label: m.label ?? '', about: m.about ?? '' }];
  const transcript = async (request: APIRequestContext) => (await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as Msg[];

  test('pointing at an answer previews what it adds: a ghost screen with its lines; another answer swaps it, the gaps keep it, leaving clears it, and nothing real moves', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: PHYSIO });
    await open(page);
    await expect(node(page, 'my-day')).toHaveCount(0);
    const at = await perch(page);
    expect(await running(page)).toBe(0);

    await option(page, 0).hover();
    const mine = node(page, 'my-day');
    await expect(mine).toHaveAttribute('data-state', 'ghost');
    await expect(mine.locator('.s-fm-sec[data-kind="table"]')).toHaveCount(1);   // a list of today's patients: the plan stage draws its parts
    await expect(ghosts(page)).not.toHaveCount(0);
    await expect(page.locator('.s-fm-edge[data-state="ghost"]')).not.toHaveCount(0);   // the lines it brings are dashed
    expect(await mine.evaluate((el) => getComputedStyle(el).borderStyle)).toBe('dashed');
    expect(await page.locator('.s-fm-edge[data-state="ghost"] .s-fm-line').first().evaluate((el) => getComputedStyle(el).strokeDasharray)).not.toBe('none');
    await expect(ghostDoc(page)).toHaveCount(1);   // the brief says what the answer writes, beside the map
    await expect(ghostDoc(page)).toContainText('My day');
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toHaveCount(0);   // and the brief is not changed
    await expect(page.locator('.s-fm [data-state="firing"]')).toHaveCount(0);   // a hover never fires a screen
    expect(await perch(page)).toBe(at);   // nor moves Cinder
    expect(await running(page)).toBe(0);   // nor animates anything on the map

    await option(page, 1).hover();   // straight to another answer: its preview, in place (a calendar of their week)
    await expect(mine.locator('.s-fm-sec[data-kind="cal"]')).toHaveCount(1);
    await expect(mine).toHaveAttribute('data-state', 'ghost');
    await decide(page).hover();   // "Decide for me": nothing is written for it, so nothing is shown
    await expect(node(page, 'my-day')).toHaveCount(0);

    await option(page, 0).hover();
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
    const a = await box(option(page, 0)), b = await box(option(page, 1));
    await page.mouse.move(a.x + a.width / 2, (a.y + a.height + b.y) / 2);   // the gap between two answers keeps the last preview
    await page.waitForTimeout(150);
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');

    await heading(page).hover();   // anywhere else clears it
    await expect(node(page, 'my-day')).toHaveCount(0);
    await expect(ghosts(page)).toHaveCount(0);
    await expect(ghostDoc(page)).toHaveCount(0);
    expect(await perch(page)).toBe(at);
    expect(await running(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('an answer that settles an open question drops its note from the preview, and the note is back when the pointer leaves', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    await open(page);
    await expect(note(page, 'q-0')).toBeVisible();
    // the seed's "Ask them to rebook" adds a rule and re-words Today: it settles nothing; this one removes the held question about insurers
    await page.route(MESSAGES, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const list = (await (await route.fetch()).json()) as Msg[];
      list.at(-1)!.effects = [[{ op: 'remove', path: 'openQuestions.0', match: 'Who should hear when an appointment is moved or cancelled, and how?' }], null, null, null];
      await route.fulfill({ json: list });
    });
    await page.reload();
    await expect(note(page, 'q-0')).toBeVisible();
    await option(page, 0).hover();
    await expect(note(page, 'q-0')).toHaveCount(1);   // the other held question is now the first: the one about who hears is gone
    await expect(note(page, 'q-0')).toHaveAttribute('data-tip', 'What should a physio see first each morning?');
    await expect(note(page, 'q-1')).toHaveCount(0);
    await heading(page).hover();
    await expect(note(page, 'q-1')).toHaveCount(1);
    await expect(note(page, 'q-0')).toHaveAttribute('data-tip', 'Who should hear when an appointment is moved or cancelled, and how?');
  });

  test('with the map folded the preview is the sentence, dashed, where it would land: after its group’s sentences, aria-hidden and not editable; a group the brief has not got is made, and both go with the preview', async ({ page, request }) => {
    await page.setViewportSize({ width: 1100, height: 760 });   // a narrow panel opens with the map folded
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: PHYSIO });
    await open(page);
    await expect(page.locator('.s-fm')).toBeHidden();
    await option(page, 0).hover();
    const line = doc(page).locator('[data-group="screens"] .s-brief-ghost');
    await expect(line).toHaveCount(1);
    await expect(line).toContainText('My day');
    await expect(line).toHaveAttribute('aria-hidden', 'true');
    await expect(line).toHaveAttribute('data-state', 'raw');
    await expect(line.locator('[contenteditable]')).toHaveCount(0);
    expect(await line.evaluate((el) => getComputedStyle(el.querySelector('.k-briefpiece__raw')!).borderStyle)).toBe('dashed');
    expect(await line.evaluate((el) => !el.nextElementSibling)).toBe(true);   // the last of its group
    await expect(doc(page).locator('.k-briefpiece__text .k-mention').first()).toBeVisible();   // the real sentences are untouched
    await decide(page).hover();
    await expect(ghostDoc(page)).toHaveCount(0);
    await heading(page).hover();
    await expect(ghostDoc(page)).toHaveCount(0);

    // a group the brief does not have yet: Messages (the brief of six answers has no notification), before the group that follows it
    await page.goto('about:blank');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await asking(page, request, { answered: 6, effects: [[{ path: 'notifications.-', value: { when: 'An appointment is missed', to: 'The patient, with open times that week' } }], null, null, null] });
    await open(page);
    await expect(doc(page).locator('[data-group="messages"]')).toHaveCount(0);
    await option(page, 0).hover();
    const group = doc(page).locator('section.s-brief-ghost');
    await expect(group).toHaveCount(1);
    await expect(group.locator('h3')).toHaveText('Messages');
    await expect(group.locator('.s-brief-ghost')).toContainText('When an appointment is missed, tell the patient');
    await expect(group).toHaveAttribute('aria-hidden', 'true');
    expect(await group.evaluate((el) => (el.nextElementSibling as HTMLElement | null)?.dataset.group)).toBe('look');
    await heading(page).hover();
    await expect(group).toHaveCount(0);
  });

  test('picking makes the ghost real: the same piece goes from ghost to firing to planned, and the server is told which answer', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const id = (await transcript(request))[15].id;
    const calls = await asking(page, request, { answered: 7, effects: PHYSIO, patch: ANSWER_PHYSIO, hold: 900 });
    await open(page);
    await option(page, 0).hover();
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
    await page.evaluate(() => {   // what the piece is, every time the map changes
      const seen: string[] = [], w = window as unknown as { __seen: string[] };
      w.__seen = seen;
      new MutationObserver(() => {
        const s = document.querySelector<HTMLElement>('.s-fm [data-node="my-day"]')?.dataset.state ?? 'absent';
        if (seen.at(-1) !== s) seen.push(s);
      }).observe(document.querySelector('.s-fm')!, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
    });
    const posted = page.waitForRequest((r) => r.method() === 'POST' && MESSAGES.test(r.url()));
    await option(page, 0).click();
    expect((await posted).postDataJSON()).toEqual({ text: 'Today’s patients, in order', pick: { message: id, option: 0 } });
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');   // the turn is under way (the stub holds it): the preview stays, the screen does not vanish
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day', { timeout: 5000 });
    // the ghost becomes the real piece with no gap; the piece is written cool, takes its heat when the character's spark lands, then cools
    const states = () => page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
    await expect.poll(async () => (await states()).slice(-2), { timeout: 8000 }).toEqual(['firing', 'planned']);
    const seen = await states();
    expect(seen).not.toContain('absent');
    expect(seen[0]).toBe('ghost');
    expect(seen.slice(seen.indexOf('firing'))).toEqual(['firing', 'planned']);
    await expect(ghosts(page)).toHaveCount(0);
    expect(calls.messages).toEqual(['Today’s patients, in order']);
  });

  test('a typed answer is never previewed and is sent without a pick', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, effects: PHYSIO });
    await open(page);
    await option(page, 0).hover();
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
    const posted = page.waitForRequest((r) => r.method() === 'POST' && MESSAGES.test(r.url()));
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('A map of the morning');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');   // typing is not a preview: what was under the pointer stays until it moves
    await page.getByRole('textbox', { name: 'Message', exact: true }).press('Enter');
    expect((await posted).postDataJSON()).toEqual({ text: 'A map of the morning' });
    await expect.poll(() => calls.messages).toEqual(['A map of the morning']);
    await expect(ghosts(page)).toHaveCount(0);   // the turn under way has no preview
  });

  test('focus previews like the pointer; Tab moves it, leaving the answers clears it, and the number keys pick directly', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, effects: PHYSIO, hold: 300 });
    await open(page);
    await option(page, 1).focus();   // a calendar of their week
    await expect(node(page, 'my-day').locator('.s-fm-sec[data-kind="cal"]')).toHaveCount(1);
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
    await page.keyboard.press('Tab');   // the notes they still have to write: a list
    await expect(node(page, 'my-day').locator('.s-fm-sec[data-kind="table"]')).toHaveCount(1);
    await expect(node(page, 'my-day').locator('.s-fm-sec[data-kind="cal"]')).toHaveCount(0);
    await page.keyboard.press('Tab');   // "Decide for me"
    await expect(node(page, 'my-day')).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
    await page.getByRole('textbox', { name: 'Message', exact: true }).focus();
    await expect(ghosts(page)).toHaveCount(0);
    await heading(page).click();
    await page.keyboard.press('2');
    await expect.poll(() => calls.messages).toEqual(['Their week']);
  });

  /** Where every piece of the real map is (screens, notes and Cinder's perch aside): its box, by key. */
  const placed = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.s-fm [data-key]')].filter((e) => e.dataset.state !== 'ghost' && !e.closest('[data-state="ghost"]')).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.key!, [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2)]; })));

  /** Whether `inner` lies wholly inside `outer`. */
  const within = (inner: { x: number; y: number; width: number; height: number }, outer: { x: number; y: number; width: number; height: number }) =>
    inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;

  for (const [w, h] of [[1440, 900], [1280, 800]] as const) test(`what is real does not move while a preview shows (${w}): every screen and note keeps its box, the new screen takes a cell of its own, wholly in the map, and the map is as it was when the pointer leaves`, async ({ page, request }) => {
    await page.setViewportSize({ width: w, height: h });
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: PHYSIO });
    await open(page);
    await settled(page);
    const before = await placed(page);
    expect(Object.keys(before).length).toBeGreaterThanOrEqual(6);
    for (const i of [0, 1, 2]) {
      await option(page, i).hover();
      await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
      await page.waitForTimeout(200);
      expect(await placed(page)).toEqual(before);
      // the new screen is a cell of its own: it covers no screen and no note
      const mine = await box(node(page, 'my-day'));
      expect(within(mine, await box(page.locator('.s-fm'))), 'my-day lies in the visible map').toBe(true);
      for (const key of Object.keys(before)) {
        const r = before[key] as number[];
        expect(mine.x < r[0] + r[2] && r[0] < mine.x + mine.width && mine.y < r[1] + r[3] && r[1] < mine.y + mine.height, `my-day over ${key}`).toBe(false);
      }
    }
    await heading(page).hover();
    await expect(ghosts(page)).toHaveCount(0);
    await page.waitForTimeout(200);
    expect(await placed(page)).toEqual(before);
  });

  test('a screen that is still firing keeps its heat: pointing at an answer that re-words it does not turn it into a ghost', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, patch: ANSWER_PHYSIO, then: [[{ path: 'screens.7.purpose', value: 'Their week and the notes still to write' }], null, null, null] });
    await open(page);
    await page.evaluate(() => {   // every state the screen is in, in order, from before the key that fires it
      const w = window as unknown as { __states: string[] };
      const el = () => document.querySelector<HTMLElement>('.s-fm [data-node="my-day"]');
      w.__states = [];
      new MutationObserver(() => { const s = el()?.dataset.state; if (s && w.__states.at(-1) !== s) w.__states.push(s); }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
    });
    await page.keyboard.press('1');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'firing');
    await expect(heading(page)).toHaveText('Who should hear when an appointment changes?');
    await option(page, 0).hover();
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', /^(planned|ghost)$/, { timeout: 6000 });   // it cools as it would; after that it can be previewed
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost', { timeout: 3000 });
    // hot, cooled, then previewed: the pointer on the answer never turned the screen from firing straight to a ghost, whether or not the heat was still on when it arrived
    // (a screen is written cool and takes its heat when the character's spark lands, so it may be seen planned before it fires)
    const states = await page.evaluate(() => (window as unknown as { __states: string[] }).__states);
    expect(states.slice(states.indexOf('firing'))).toEqual(['firing', 'planned', 'ghost']);
    expect(states.indexOf('firing')).toBeLessThanOrEqual(1);
  });

  test('the answer the server read as typed leaves no stale preview: the first patch that is not the answer’s own ends it', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const next = (await transcript(request))[15];
    const turn = await held([{ type: 'brief.patch', path: 'rules.-', value: { text: 'Studio’s own rule', kind: 'validation' } }], frames(next));
    try {
      await asking(page, request, { answered: 7, effects: PHYSIO, stream: turn.url });
      await open(page);
      await option(page, 0).hover();
      await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
      await option(page, 0).click();
      await expect.poll(() => turn.bodies.length).toBe(1);
      await expect(doc(page).locator('[data-group="how"]')).toContainText('Studio’s own rule');   // the patch that came is not the answer's
      await expect(node(page, 'my-day')).toHaveCount(0);   // so the answer's screen is not shown as if it were coming, while the turn is still open
      await expect(ghostDoc(page)).toHaveCount(0);
    } finally {
      await turn.close();
    }
  });

  test('after a turn that failed, the list opens again with the pointer still on an answer, and that answer is previewed at once', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: PHYSIO, fail: 1 });
    await open(page);
    await option(page, 0).hover();
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');
    await option(page, 0).click();
    await expect(page.locator('.k-toast')).toBeVisible();   // the answer never reached Studio
    await expect(question(page).locator('.k-tiles')).not.toHaveAttribute('data-locked', '');
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');   // the pointer has not moved: the preview is back
  });

  test('effects that do not apply, that are written wrong, or that are not a list show nothing and break nothing', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: [[{ op: 'remove', path: 'rules.9', match: 'A rule nobody wrote' }], [{ path: 3 }], [{ path: 'screens.-', value: { key: 'x' } }], 'nope'] });
    await open(page);
    for (let i = 0; i < 3; i++) {   // the answers are tiles; "Decide for me", the fourth effects entry, is the page's own row
      await option(page, i).hover();
      await page.waitForTimeout(150);
      await expect(ghosts(page)).toHaveCount(0);
      await expect(node(page, 'my-day')).toHaveCount(0);
    }
    await expect(tiles(page)).toHaveCount(3);   // the question and its answers are there as always
    await expect(decide(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('effects that are not a list at all are no preview either', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: 'not a list' });
    await open(page);
    await option(page, 0).hover();
    await page.waitForTimeout(150);
    await expect(ghosts(page)).toHaveCount(0);
    await expect(tiles(page)).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test('the options unlock when the question is done, while Studio is still writing: the next pick does not wait for the previews, and is sent with its pick', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const all = await transcript(request), next = all[15];
    const turn = await held(frames(next), [{ type: 'question.effects', id: next.id, effects: PHYSIO }]);
    try {
      await asking(page, request, { answered: 6, stream: turn.url });
      await open(page);
      await page.keyboard.press('1');   // the sixth question's first answer: its stream is the held one
      await expect.poll(() => turn.bodies.length).toBe(1);
      await expect(heading(page)).toHaveText(next.text);
      await expect(question(page).locator('.k-tiles')).not.toHaveAttribute('data-locked', '');   // the run is still open, and the options are live
      await expect(tiles(page).first()).toBeEnabled();
      await option(page, 1).click();   // picked before its previews exist: sent as a pick all the same, and the server reads it as typed
      await expect.poll(() => turn.bodies.length).toBe(2);
      expect(turn.bodies[1]).toEqual({ text: next.suggestions[1], pick: { message: next.id, option: 1 } });
    } finally {
      await turn.close();
    }
  });

  test('effects that arrive after the question start the preview under a pointer that has not moved', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const next = (await transcript(request))[15];
    const turn = await held(frames(next), [{ type: 'question.effects', id: next.id, effects: PHYSIO }]);
    try {
      const calls = await asking(page, request, { answered: 6, stream: turn.url });
      await open(page);
      await page.keyboard.press('1');
      await expect(heading(page)).toHaveText(next.text);
      await option(page, 0).hover();
      await page.waitForTimeout(250);
      await expect(node(page, 'my-day')).toHaveCount(0);   // no previews yet: nothing is shown, and no spinner either
      await expect(tiles(page).first().locator('.k-spinner, [aria-busy]')).toHaveCount(0);
      calls.store(15, PHYSIO);   // the server has them
      turn.release();            // and says so
      await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ghost');   // in place: the pointer did not move
      await heading(page).hover();
      await expect(ghosts(page)).toHaveCount(0);
    } finally {
      await turn.close();
    }
  });

  test('a stream that drops after the question is no failure: no sentence, the question stands and its answers can be picked', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const next = (await transcript(request))[15];
    const turn = await held(frames(next), [], { drop: true });
    try {
      const calls = await asking(page, request, { answered: 6, stream: turn.url });
      await open(page);
      await page.keyboard.press('1');
      await expect(heading(page)).toHaveText(next.text);
      turn.release();   // the connection goes: no effects, no end of stream
      await page.waitForTimeout(600);
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(heading(page)).toHaveText(next.text);
      await expect(question(page).locator('.k-tiles')).not.toHaveAttribute('data-locked', '');
      await option(page, 0).click();
      await expect.poll(() => calls.messages).toHaveLength(2);
    } finally {
      await turn.close();
    }
  });

  /** The viewports the layout is held at, and the one the map is folded at (its brief shows the ghost sentences). */
  for (const [name, w, h, theme] of [['1440-dark', 1440, 900, 'dark'], ['1440-light', 1440, 900, 'light'], ['1280-dark', 1280, 800, 'dark'], ['1100-dark', 1100, 760, 'dark']] as const) {
    test(`brief-view-ghost-${name}: an answer previewed, as interview-v2 draws it`, async ({ page, request, artifact }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await scenario(request, 'DRAFTING', false);
      await open(page);
      await settled(page);
      await option(page, 0).hover();   // Ask them to rebook
      // the brief shows the sentence the answer would write (the rule); from 1280 the map is in view beside it
      await expect(ghostDoc(page).first()).toBeVisible();
      await page.waitForTimeout(400);
      await shot(page, `brief-view-ghost-${name}`);
      if (name === '1440-dark') await artifact('interview-v2', { as: 'brief-view-ghost-1440-dark', act: async (screen) => { await screen.locator('.s-iv2-ask .k-option').nth(1).hover(); await screen.waitForTimeout(500); } });
    });
  }

  test('on a phone the answers are on one tab and the brief on the other: a preview widens nothing and leaves nothing behind', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await scenario(request, 'DRAFTING', false);
    await page.goto('/p/harbour');
    await expect(option(page, 0)).toBeVisible();
    for (const at of [option(page, 0), option(page, 1), option(page, 2), decide(page)]) {
      await at.hover();
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
    await heading(page).hover();
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await expect(doc(page).locator('[data-line="roles"]')).toBeVisible();
    await expect(ghostDoc(page)).toHaveCount(0);   // no ghost sentence stays in the brief
    await expect(ghosts(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('DRAFTING reads like interview-v2 partway: the head counts the questions left, two held questions are dashed notes, and the seventh question has its answers’ effects', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);
    const seed = await transcript(request), last = seed.at(-1)!;
    expect(seed).toHaveLength(15);   // the six answered questions and their answers, interview-v2's recap line, and the seventh question
    // the first of the scripted six: a choice, with the words it is about, and what each answer would write first (one piece: the rule; "Decide for me" is the page's row, not an answer)
    expect(last).toMatchObject({ text: 'When a patient misses an appointment, what should happen?', label: 'If they miss it?', about: 'page:today', suggestions: ['Ask them to rebook', 'Charge a £20 fee', 'Flag them after two'], control: { kind: 'choice' }, focus: 'misses an appointment' });
    expect((last.effects as Effects).map((e) => e?.length ?? 0)).toEqual([1, 1, 1]);
    await page.goto('/p/harbour');
    await expect(heading(page)).toHaveText(last.text);
    await expect(page.locator('.k-briefpanel__meta[aria-live="polite"]')).toHaveText('About 6 more questions');   // the scripted six, this one included
    await expect(note(page, 'q-open')).toHaveText('If they miss it?');
    await expect(note(page, 'q-0')).toHaveText('Who hears about changes?');   // the artifact's own pending pieces
    await expect(note(page, 'q-1')).toHaveText('Their first screen?');
    // "Their first screen?" hangs in the physio's lane, level with Patients, as the artifact draws it
    const physio = await box(page.locator('.s-fm-lane[data-lane="2"]')), first = await box(note(page, 'q-1')), patients = await box(node(page, 'patients'));
    expect(first.x >= physio.x && first.x + first.width <= physio.x + physio.width).toBe(true);
    expect(Math.abs(first.y - patients.y)).toBeLessThan(2);
    await expect(thread(page).locator('.k-ask__lead')).toHaveText('I set the look to clinical but warm.');   // Studio's recap, one line, then the question
    await expect(heading(page)).toHaveText(last.text);
    await expect(heading(page).locator('em')).toHaveText('misses an appointment');   // the words it is about
    await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Ask them to rebook', 'Charge a £20 fee', 'Flag them after two']);
    await expect(decide(page)).toContainText('Decide for me');
    await expect(page.locator('.s-brief-ready')).toHaveCount(0);   // not ready: no approval card either
    await expect(page.getByRole('group', { name: 'The brief is ready to build' })).toHaveCount(0);
    // each answer is previewed in the brief beside the map: the rule it writes first, dashed
    for (const [i, rule] of [[0, 'A missed appointment texts the patient open times that week'], [1, 'A missed appointment adds £20 to the patient’s next invoice'], [2, 'Two missed appointments in a row flag the patient']] as const) {
      await option(page, i).hover();
      await expect(ghostDoc(page).filter({ hasText: rule })).toHaveCount(1);
      await expect(ghostDoc(page)).toHaveCount(1);   // that rule and nothing else: the rest is written once the answer is read
      expect(await ghostDoc(page).filter({ hasText: rule }).evaluate((el) => getComputedStyle(el.querySelector('.k-briefpiece__raw')!).borderStyle)).toBe('dashed');
    }
    await heading(page).hover();
    await expect(ghosts(page)).toHaveCount(0);
    await expect(ghostDoc(page)).toHaveCount(0);
  });
});

/**
 * The Brief view's map is the plan's canvas, planned while the person answers (brief-to-build §3.3): an app's is drawn at the plan stage from the Brief as it is (each page
 * with its parts, the Sign in gate, what it keeps with its details), each piece raw until the Brief says enough about it (lib/studio/brief/settled.ts), firing as Studio
 * writes it and planned once settled. A record's details are the data model its skeleton compiles to (the Brief's own fields without one); the look and the demo rows go on
 * it only once they were made for the Brief as it is.
 */
test.describe('the map is planned while the person answers', () => {
  test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });
  const rec = (page: Page, id: string) => page.locator(`.s-fm [data-rec="${id}"]`);
  const look = async (request: APIRequestContext, which?: 'ready' | 'stale' | 'preparing') => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, look: which } })).ok()).toBe(true);
  /** Every state a piece of the map goes through from now on (a node's id, or `rec:<key>`). */
  const watch = (page: Page, ids: string[]) => page.evaluate((keys) => {
    const w = window as unknown as { __seen: Record<string, string[]> };
    w.__seen = Object.fromEntries(keys.map((k) => [k, []]));
    const at = (k: string) => document.querySelector<HTMLElement>(k.startsWith('rec:') ? `.s-fm [data-rec="${k.slice(4)}"]` : `.s-fm [data-node="${k}"]`)?.dataset.state;
    const look = () => { for (const k of keys) { const s = at(k); if (s && w.__seen[k].at(-1) !== s) w.__seen[k].push(s); } };
    look();
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
  }, ids);
  const seen = (page: Page, id: string) => page.evaluate((k) => (window as unknown as { __seen: Record<string, string[]> }).__seen[k], id);

  test('an app’s map is the plan stage: each page with its parts, the Sign in gate, and what it keeps with the details of the data model its skeleton compiles to', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await open(page);
    await expect(page.locator('.s-fm-board')).toHaveAttribute('data-stage', 'plan');
    await expect(node(page, 'today').locator('.s-fm-sec')).not.toHaveCount(0);
    await expect(node(page, 'sign-in')).toHaveAttribute('data-state', 'planned');   // its own screen says what happens there
    await expect(page.locator('.s-fm-lane--keeps')).toContainText('What it keeps');
    for (const id of ['patient', 'appointment', 'clinic', 'invoice']) await expect(rec(page, id)).toHaveAttribute('data-state', 'planned');
    await expect(rec(page, 'appointment')).toContainText('checked in at');   // the compiled workflow stamps it; the Brief's fields do not name it
    await expect(rec(page, 'clinic')).toContainText('address');
    await expect(rec(page, 'clinic')).not.toContainText('Harbour Quay');   // no demo rows before they are made
    // a record lights the pages that show it, and the brief's sentences that name it; a press opens the first of them
    await rec(page, 'clinic').hover();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toHaveClass(/is-lit/);
    await rec(page, 'clinic').click();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toBeInViewport();
    await page.keyboard.press('Escape');
    // Technical: its columns
    await page.evaluate(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(rec(page, 'appointment')).toContainText('checked_in_at');
    expect(errors).toEqual([]);
  });

  test('without a skeleton, or with one that does not compile, a record lists the Brief’s own fields', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 9, ready: true, brief: (b) => { (b as unknown as { skeleton: number }).skeleton = 0; } });
    await open(page);
    await expect(rec(page, 'appointment')).toContainText('status');
    await expect(rec(page, 'appointment')).not.toContainText('checked in at');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    // a record that is the profile of someone the Brief does not have: the skeleton does not check, so it is not compiled, and the Brief's fields are drawn
    await asking(page, request, { answered: 9, ready: true, brief: (b) => { (b as unknown as { records: { profileOf?: string }[] }).records[0].profileOf = 'nobody'; } });
    await open(page);
    await expect(rec(page, 'appointment')).toContainText('status');
    await expect(rec(page, 'appointment')).not.toContainText('checked in at');
    // Fieldnote has no skeleton and no screens yet: what it keeps, from its own fields, and a gate nobody has said how to get through
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto('/p/fieldnote');
    await expect(rec(page, 'inspection')).toContainText('due on');
    await expect(rec(page, 'inspection')).toHaveAttribute('data-state', 'planned');
    await expect(node(page, 'sign-in')).toHaveAttribute('data-state', 'raw');
  });

  test('nothing is planned that the Brief does not hold: a page with no purpose and a page a held question is about are raw, their parts not drawn', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);   // partway: the brief holds two questions open, about Appointments and Patients
    await page.goto('/p/harbour');
    await expect(page.locator('.s-fm-board')).toHaveAttribute('data-stage', 'plan');
    for (const id of ['appointments', 'patients']) {
      await expect(node(page, id)).toHaveAttribute('data-state', 'raw');
      await expect(node(page, id).locator('.s-fm-plan')).toBeHidden();
    }
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'planned');
    await expect(node(page, 'today').locator('.s-fm-plan')).toBeVisible();
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 9, ready: true, brief: (b) => { b.screens.find((s) => s.key === 'clinics')!.purpose = ''; } });
    await open(page);
    await expect(node(page, 'clinics')).toHaveAttribute('data-state', 'raw');
    await expect(node(page, 'invoices')).toHaveAttribute('data-state', 'planned');
  });

  test('as Studio writes a piece it fires, then it is planned: a record gains a detail, and a page the answer settles goes from raw to planned', async ({ page, request }) => {
    await scenario(request, 'DRAFTING', false);   // the real mock's six questions, from the first
    await page.goto('/p/harbour');
    await expect(heading(page)).toHaveText('When a patient misses an appointment, what should happen?');
    await page.keyboard.press('1');
    await expect(heading(page)).toHaveText('How long is a first appointment?', { timeout: 15_000 });
    await watch(page, ['rec:appointment', 'appointments']);
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('45');
    await input.press('Enter');
    await expect(rec(page, 'appointment')).toContainText('length', { timeout: 10_000 });   // a skeleton piece: how long each visit is
    await expect.poll(() => seen(page, 'rec:appointment'), { timeout: 10_000 }).toEqual(['planned', 'firing', 'planned']);
    await expect(heading(page)).toHaveText('Who should hear when an appointment changes?', { timeout: 15_000 });
    expect(await seen(page, 'appointments')).toEqual(['raw']);
    await input.fill('The patient, by text');
    await input.press('Enter');
    await expect.poll(() => seen(page, 'appointments'), { timeout: 10_000 }).toEqual(['raw', 'firing', 'planned']);
  });

  test('the look goes on the map only when it was made for the brief as it is, with the demo rows; the card shows its colours then, and nothing for one made for an earlier brief or still being made', async ({ page, request }) => {
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    await look(request, 'ready');
    await open(page);
    await expect(node(page, 'today')).toHaveAttribute('data-look', '');
    await expect(node(page, 'sign-in')).toHaveAttribute('data-look', '');
    await expect(rec(page, 'clinic')).toContainText('Harbour Quay');   // the demo rows made with it, as example rows
    expect(await page.locator('.s-fm-board').evaluate((el) => el.style.getPropertyValue('--a-accent'))).not.toBe('');
    await expect(card.locator('.k-briefsection__swatch')).toHaveText(['Canvas', 'Ink', 'Accent'], { useInnerText: true });   // the hex is Technical's
    for (const which of ['stale', 'preparing'] as const) {
      await look(request, which);
      await open(page);
      await expect(node(page, 'today')).toHaveAttribute('data-state', 'planned');
      await expect(page.locator('.s-fm [data-look]')).toHaveCount(0);
      await expect(rec(page, 'clinic')).not.toContainText('Harbour Quay');
      expect(await page.locator('.s-fm-board').evaluate((el) => el.style.getPropertyValue('--a-accent'))).toBe('');
      await expect(card.locator('.k-briefsection__swatch')).toHaveCount(0);
    }
  });

  test('a look made while the person is here arrives as a ripple of heat across the planned pages', async ({ page, request }) => {
    await look(request);
    await open(page);
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'planned');
    await expect(page.locator('.s-fm [data-look]')).toHaveCount(0);
    await watch(page, ['today', 'clinics']);
    // a change to the brief while it is open for review has its look made in the background (a LOOK job), as the API does
    expect((await request.patch(`${MOCK}/projects/harbour/brief`, { data: { patches: [{ path: 'rules.-', value: { text: 'Invoices are numbered', kind: 'validation' } }] } })).ok()).toBe(true);
    await expect(node(page, 'today')).toHaveAttribute('data-look', '', { timeout: 20_000 });
    await expect(node(page, 'clinics')).toHaveAttribute('data-look', '');
    for (const id of ['today', 'clinics']) await expect.poll(() => seen(page, id)).toEqual(['planned', 'firing', 'planned']);
  });

  test('a previewed answer that adds a detail or a record shows it as a ghost in its row; what is real does not move', async ({ page, request }) => {
    const parking = { path: 'records.2.fields.-', value: { key: 'parking', label: 'Parking', type: 'text', required: false } };
    const room = { path: 'records.-', value: { key: 'room', label: 'Room', description: 'A treatment room', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }] } };
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: [[parking], [room], null, null] });
    await open(page);
    await settled(page);
    const boxes = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.s-fm [data-key]')].filter((e) => e.dataset.state !== 'ghost').map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.key!, [r.x, r.y, r.width, r.height].map((v) => Math.round(v))]; })));
    const before = await boxes();
    await tiles(page).nth(0).hover();
    await expect(rec(page, 'clinic')).toHaveAttribute('data-state', 'ghost');
    await expect(rec(page, 'clinic')).toContainText('parking');
    await expect(rec(page, 'appointment')).toHaveAttribute('data-state', 'planned');
    await tiles(page).nth(1).hover();
    await expect(rec(page, 'clinic')).toHaveAttribute('data-state', 'planned');
    await expect(rec(page, 'room')).toHaveAttribute('data-state', 'ghost');
    const mine = (await rec(page, 'room').boundingBox())!;
    for (const [key, [x, y, w, h]] of Object.entries(await boxes())) expect(mine.x < x + w && x < mine.x + mine.width && mine.y < y + h && y < mine.y + mine.height, `room over ${key}`).toBe(false);
    await page.waitForTimeout(200);
    expect(await boxes()).toEqual(before);
    await heading(page).hover();
    await expect(page.locator('.s-fm [data-state="ghost"]')).toHaveCount(0);
  });

  test('the plan stage fits its pane at 1440 (a pane of about 640 px) and pans on a phone without widening the page', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await open(page);
    await settled(page);
    const pane = (await page.locator('.s-fm').boundingBox())!;
    expect(pane.width).toBeLessThan(700);
    await expect(page.locator('.s-fm')).not.toHaveAttribute('data-pan', '');
    for (const el of await page.locator('.s-fm-node, .s-fm-rec').all()) {
      const r = (await el.boundingBox())!;
      expect(r.x >= pane.x - 0.5 && r.x + r.width <= pane.x + pane.width + 0.5 && r.y >= pane.y - 0.5 && r.y + r.height <= pane.y + pane.height + 0.5).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).click();
    await expect(node(page, 'today').locator('.s-fm-sec').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
