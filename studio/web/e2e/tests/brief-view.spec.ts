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
 * draws it: the interview in the conversation, the brief written in place beside the map: for an app the one canvas
 * (views/brief-canvas.tsx), for a website the flow map. Harbour's transcript ends on the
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
/** A website's map: a page by its id (the flow map). */
const node = (page: Page, id: string) => page.locator(`.s-fm [data-node="${id}"]`);
/** An app's map: the one canvas, where the camera is aimed (`data-aim`: `fit`, `region:pages`, `flow:appointmentFlow`, `data:Appointment`). */
const canvas = (page: Page) => page.locator('.s-brief-canvas');
/** A piece of the canvas by its key (`page:today`, `table:Appointment`, `flow:appointmentFlow`, `state:appointmentFlow:BOOKED`, `area:frontDesk`). */
const piece = (page: Page, key: string) => page.locator(`.s-brief-canvas [data-key="${key}"]:not(g)`).first();
/** The mark a piece wears (its rule's `--mark`): `lit`, `hot`, `ghost`, `gone`, or '' for none; `absent` when it is not drawn. */
const markOf = (page: Page, key: string) => page.evaluate((k) => {
  const el = document.querySelector(`.s-brief-canvas [data-key="${CSS.escape(k)}"]`);
  return el ? getComputedStyle(el).getPropertyValue('--mark').trim() : 'absent';
}, key);
/** The canvas's camera on a region, as the person puts it there: its button at the canvas's foot (the camera flies there and comes to rest). */
async function show(page: Page, region: 'Workflows' | 'Data model' | 'Site map') {
  const camera = () => canvas(page).locator('.react-flow__viewport').evaluate((e) => (e as HTMLElement).style.transform);
  await canvas(page).getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: region }).click();
  let was = '';
  await expect.poll(async () => { const now = await camera(); const same = now === was; was = now; return same; }, { message: 'the camera is at rest', intervals: [400], timeout: 10_000 }).toBe(true);
}
/**
 * The piece `key` in the middle of the canvas's pane, as the person gets it there: its region's button at the canvas's foot (the camera flies there; at rest it frames
 * what matters now at a size that can be read, canvas.tsx `FLOOR`), then drags of the canvas, each less than half the pane, until the piece is in the middle.
 */
async function bring(page: Page, key: string, region: 'Workflows' | 'Data model' | 'Site map') {
  const box = async (loc: Locator) => (await loc.boundingBox())!;
  await show(page, region);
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
/**
 * Brings a piece into the canvas's frame as a person would, for the pointer to be put on it: its region flown to with the canvas's own button (pressed
 * without taking the focus from what is being written), then what the frame cuts brought in with a drag (`whole`: all of it; else its corner is enough).
 */
async function reach(page: Page, region: string, key: string, whole = true) {
  await page.locator('.s-brief-canvas').getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: region }).dispatchEvent('click');
  let last = '', since = Date.now();
  await expect.poll(async () => {
    const now = await page.locator('.s-brief-canvas .react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
    if (now !== last) { last = now; since = Date.now(); }
    return Date.now() - since;
  }, { timeout: 10_000, intervals: [150] }).toBeGreaterThanOrEqual(600);
  const pane = (await page.locator('.s-brief-canvas').boundingBox())!, box = (await piece(page, key).boundingBox())!;
  const dx = Math.max(0, Math.round(box.x + box.width - (pane.x + pane.width - 24))), dy = Math.max(0, Math.round(box.y + box.height - (pane.y + pane.height - 96)));
  if (whole && (dx || dy)) {
    const x = pane.x + pane.width - 24, y = pane.y + pane.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - dx, y - dy, { steps: 8 });
    await page.mouse.up();
  }
  await expect(piece(page, key)).toBeInViewport({ ratio: whole ? 0.9 : 0.1 });
}
/** The canvas has framed its world (before that it is not shown). */
const fitted = (page: Page) => expect(page.locator('.s-brief-canvas .theater[data-fitted]')).toBeVisible();
/** A question's note: `q-open` is the one being asked, `q-<i>` the brief's own `openQuestions[i]` (on the canvas for an app, on the flow map for a website). */
const note = (page: Page, id = 'q-open') => page.locator(`:is(.s-brief-canvas, .s-fm) [data-note="${id}"]`);
/** What Cinder sits by: a piece's key, a screen's id, or `note:<id>` for a question's note. */
const perch = (page: Page) => page.evaluate(() => {
  const at = window.Kiln.cinder.live().state().perch as HTMLElement | null;
  return at?.dataset?.note ? `note:${at.dataset.note}` : at?.dataset?.key ?? at?.dataset?.node ?? null;
});
/** The character is at home: on the composer (or the folded conversation's rail). With a question open that is where it waits. */
const home = (page: Page) => page.evaluate(() => !!(window.Kiln.cinder.live().state().perch as HTMLElement | null)?.matches('.k-composer, .k-rail__foot'));
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(doc(page).locator('[data-line="roles"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // an app's canvas, in view: once its camera has framed it (a piece is where it will stay)
  const pane = page.locator('.s-brief-canvas');
  if (await pane.count() && await pane.isVisible()) await expect(pane.locator('.theater[data-fitted]')).toBeVisible();
}

// a refetch can still be in flight when a test ends: let the stubs go quietly
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a sentence still being saved goes now, to the stubs, not to the one mock store after them
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the Brief view', () => {
  test('answering with 1: one message, the trail grows by one chip, Studio’s thought is up, the brief gains the sentence, the canvas flies to the site map and draws the screen in, the character waits at home for the next question', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, patch: ANSWER_PHYSIO, hold: 800 });
    await open(page);
    await expect(answers(page)).toHaveCount(7);
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
    await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Today’s patients, in order', 'Their week', 'Notes still to write']);
    await expect(decide(page)).toContainText('Decide for me');   // a quiet row after the answers, not a tile
    await expect(decide(page).locator('.k-kbd')).toHaveText('4');   // its number key is the next one
    await expect(piece(page, 'page:my-day')).toHaveCount(0);
    await expect(page.locator('.k-composer__hint')).toContainText('to answer');

    await page.keyboard.press('1');
    await expect.poll(() => calls.messages).toEqual(['Today’s patients, in order']);
    await expect(answers(page)).toHaveCount(8);
    await expect(thinking(page)).toHaveText(/\S/);   // while Studio reads, the thread says what it is doing: never a caret alone
    await expect(question(page)).toHaveCount(0);

    // the brief gains its sentence (and says it once, politely); the canvas plays it: the camera on the site map, where the screen draws in, then the whole world fitted again
    // (the rail's row for the piece is read in interview-turn.spec.ts, on a held stream)
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');
    await expect(page.locator('.s-panel p.k-sr[aria-live="polite"]')).toContainText('My day');
    await expect(canvas(page)).toHaveAttribute('data-aim', 'region:pages');
    await expect(piece(page, 'page:my-day')).toBeVisible();
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 8000 });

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

  test('the brief and the canvas light each other: a mention, a sentence, a screen, a record, a workflow, a person', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await open(page);
    const lit = (key: string) => expect.poll(() => markOf(page, key));
    // a mention lights its piece; every place the brief names it lights too
    const today = doc(page).locator('.k-mention[data-ref="page:today"]').first();
    await today.hover();
    await lit('page:today').toBe('lit');
    await lit('page:clinics').toBe('');
    await expect(today).toHaveClass(/is-lit/);
    // a record's mention lights its table and its workflow; a person's, their area
    await doc(page).locator('.k-mention[data-ref="rec:appointment"]').first().hover();
    await lit('table:Appointment').toBe('lit');
    await lit('flow:appointmentFlow').toBe('lit');
    await lit('page:today').toBe('');
    await doc(page).locator('.k-mention[data-ref="role:frontDesk"]').first().hover();
    await lit('area:frontDesk').toBe('lit');
    // a sentence, hovered or written in, lights what all its mentions name ("Patients can move or cancel…": the patient's screen)
    await page.mouse.move(0, 0);
    await lit('area:frontDesk').toBe('');
    await doc(page).locator('[data-line="rule-1"] .k-briefpiece__text').focus();
    await lit('page:book').toBe('lit');
    await lit('page:today').toBe('');
    // the workflow's own sentence lights the workflow
    await doc(page).locator('[data-line="flow-appointment"] .k-briefpiece__text').hover();
    await lit('flow:appointmentFlow').toBe('lit');
    // a screen lights its sentences, and where the brief names it; so does a table, and a workflow its own sentence (each where the camera frames it: one region at a time)
    await bring(page, 'page:today', 'Site map');
    await piece(page, 'page:today').hover();
    await expect(doc(page).locator('[data-line="screen-today"] > .k-briefpiece__text')).toHaveClass(/is-lit/);
    await expect(today).toHaveClass(/is-lit/);
    await expect(doc(page).locator('[data-line="rule-1"] > .k-briefpiece__text')).not.toHaveClass(/is-lit/);
    await lit('page:today').toBe('lit');
    await bring(page, 'table:Clinic', 'Data model');
    await piece(page, 'table:Clinic').hover();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toHaveClass(/is-lit/);
    await show(page, 'Workflows');
    await piece(page, 'flow:appointmentFlow').hover({ position: { x: 8, y: 8 } });
    await expect(doc(page).locator('[data-line="flow-appointment"] > .k-briefpiece__text')).toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);
    await expect(doc(page).locator('.is-lit')).toHaveCount(0);
  });

  test('a press on a piece opens the brief on its first sentence and keeps both lit until Esc', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6 });
    await open(page);
    const sentence = doc(page).locator('[data-line="screen-invoices"] > .k-briefpiece__text');
    await expect(sentence).not.toBeInViewport();
    await piece(page, 'page:invoices').click();
    await expect(sentence).toBeInViewport();
    await expect(sentence).toHaveClass(/is-lit/);
    await page.mouse.move(0, 0);   // held: leaving the canvas keeps both lit
    await expect(sentence).toHaveClass(/is-lit/);
    expect(await markOf(page, 'page:invoices')).toBe('lit');
    await page.keyboard.press('Escape');
    await expect(sentence).not.toHaveClass(/is-lit/);
    await expect.poll(() => markOf(page, 'page:invoices')).toBe('');
  });

  test('while a sentence is being written, the map lights it without moving the caret or the page', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 6 });
    await open(page);
    const rule = doc(page).locator('[data-line="rule-0"] .k-briefpiece__text');
    await rule.focus();
    await page.keyboard.press('ControlOrMeta+End');
    const before = await page.evaluate(() => ({ top: document.querySelector('.s-brief-body')!.scrollTop, at: getSelection()!.focusOffset }));
    // (no drag to bring it in: a press would take the cursor; the pointer goes to the part of the card the frame shows)
    await reach(page, 'Site map', 'page:appointments', false);
    const pane = (await page.locator('.s-brief-canvas').boundingBox())!, card = (await piece(page, 'page:appointments').boundingBox())!;
    await page.mouse.move(card.x + card.width / 2, (Math.max(card.y, pane.y) + Math.min(card.y + card.height, pane.y + pane.height)) / 2);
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
    await expect(piece(page, 'page:my-day')).toHaveCount(0);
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

  test('words written into the brief are an edit, not an answer: POST /brief/edits, the open question and the thread stay as they were, and the canvas plays what Studio recorded', async ({ page, request }) => {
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
    await expect(piece(page, 'page:my-day')).toHaveCount(0);

    await writeKeeps(page);
    await expect.poll(() => calls.edits).toEqual(['It keeps patients, appointments, clinics and invoices and referrals.']);
    expect(calls.messages).toEqual([]);   // not an answer
    expect(calls.patch).toEqual([]);      // and not one field of the brief
    // what Studio recorded shows in the brief, and the canvas plays it: the camera on the site map, the screen drawn in, then everything fitted
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day');
    await expect(canvas(page)).toHaveAttribute('data-aim', 'region:pages');
    await expect(piece(page, 'page:my-day')).toBeVisible();
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 8000 });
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
    await expect(piece(page, 'page:today')).toBeVisible();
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
    await expect(piece(page, 'page:today')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // Cinder's home is out of sight with the conversation: it is not drawn over the map
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().shown)).toBe(false);
    await page.waitForTimeout(300);
    await shot(page, 'brief-view-390');
  });

  test('(Review Focus 1) a 40-character screen title is cut inside its card on the canvas, never over the card next to it', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const title = 'Today at the front desk of all six sites';
    expect(title).toHaveLength(40);
    await asking(page, request, { answered: 9, ready: true, brief: (b) => { b.screens.find((s) => s.key === 'today')!.title = title; } });
    await open(page);
    const card = piece(page, 'page:today'), name = card.locator('header span').first();
    await expect(name).toHaveText(title);
    expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const box = (await card.boundingBox())!, inner = (await name.boundingBox())!;
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width);
  });
});

type Held = { text: string; label?: string; about?: string };
/** Harbour's brief as the server answers it, holding these open questions. */
const holding = (...held: Held[]) => (b: BriefData) => { (b as unknown as { openQuestions: Held[] }).openQuestions = held; };

/**
 * The questions the interview left open, as dashed notes on the map (item 6): the one being asked and the brief's own `openQuestions`, each on
 * the piece it is about. On an app's canvas a note sits on its piece's top edge: a pin while the camera is far off, its words close up (its size
 * on screen is the same at any zoom); several on one piece are one note that counts them. A website's flow map hangs them in cells (the last test).
 */
test.describe('open questions on the map', () => {
  const box = async (loc: Locator) => (await loc.boundingBox())!;
  const looks = (loc: Locator) => loc.evaluate((e) => { const c = getComputedStyle(e); return { line: c.borderTopColor, style: c.borderTopStyle }; });
  /** A design token as the browser computes it, to compare with what a piece wears. */
  const token = (page: Page, name: string) => page.evaluate((n) => { const d = document.createElement('div'); d.style.color = `var(--${n})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, name);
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
    for (const piece of document.querySelectorAll<HTMLElement>(':is(.s-fm, .s-brief-canvas) [data-key], .s-cv-note')) {
      for (const walk = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT); walk.nextNode();) {
        const text = walk.currentNode as Text;
        if (!/\S/.test(text.data)) continue;
        range.selectNodeContents(text);
        for (const q of range.getClientRects()) if (Math.min(body.r, q.right) - Math.max(body.l, q.left) > 1 && Math.min(body.b, q.bottom) - Math.max(body.t, q.top) > 1) out.push(`${piece.dataset.key ?? piece.dataset.note}: ${text.data.trim()}`);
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

  test('the open question is a dashed note on the piece it is about, brighter than the ones the brief holds open; hovering shows the whole question and lights its piece', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8, brief: holding({ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'page:invoices' }) });
    await open(page);
    const asked = note(page), held = note(page, 'q-0');
    await expect(asked).toHaveText('Who hears about changes?');
    await expect(held).toHaveText('Leave counts as covered?');
    await expect(asked).toHaveAttribute('role', 'note');
    await expect(asked).toHaveAttribute('data-asking', '');
    await expect(held).not.toHaveAttribute('data-asking', '');
    // where: on the piece each is about (the question names the appointment: its table; the held one, Invoices), and never on each other
    expect(await onIt(asked, piece(page, 'table:Appointment'))).toBe(true);
    expect(await onIt(held, piece(page, 'page:invoices'))).toBe(true);
    expect(overlap(await box(asked), await box(held))).toBe(false);
    // dashed; the one being asked is the brighter (the ember line, against a quiet one)
    const [a, h] = [await looks(asked), await looks(held)];
    expect([a.style, h.style]).toEqual(['dashed', 'dashed']);
    expect(a.line).toBe(await token(page, 'ember'));
    expect(h.line).toBe(await token(page, 'line-control'));
    // the tooltip is the whole question, and the piece it is about lights with it
    await bring(page, 'table:Appointment', 'Data model');
    await asked.hover();
    await expect(page.locator('#k-tip')).toHaveText('Who should hear when an appointment changes?');
    await expect.poll(() => markOf(page, 'table:Appointment')).toBe('lit');
    await page.mouse.move(0, 0);
    await expect.poll(() => markOf(page, 'table:Appointment')).toBe('');
    // close up its words show, at the same size on screen
    await closeUp(page, 'table:Appointment');
    await expect(asked).toHaveAttribute('data-near', '');
    await expect(asked.locator('.s-cv-note__t')).toBeVisible();
    expect((await box(asked)).height).toBeLessThan(30);
  });

  test('the answer arrives: the note goes at once, the canvas plays it, and the next question brings its own note', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 6, patch: ANSWER_PHYSIO, hold: 900 });
    await open(page);
    await expect(note(page)).toHaveText('If they miss it?');   // about Today
    expect(await onIt(note(page), piece(page, 'page:today'))).toBe(true);
    await page.keyboard.press('1');
    await expect(note(page)).toHaveCount(0);   // while Studio reads the answer there is no open question
    await expect(piece(page, 'page:my-day')).toBeVisible({ timeout: 8000 });
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
    await expect(note(page)).toHaveText('Their first screen?');   // about the physio: the area the answer just made
    await expect.poll(() => onIt(note(page), piece(page, 'area:physio')), { timeout: 8000 }).toBe(true);
    await expect.poll(() => home(page), { timeout: 6000 }).toBe(true);   // the character is home on the composer, listening: it does not walk to the note
  });

  test('a question about what the canvas does not draw yet has no note: it stays a sentence and a line in the thread', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7 });   // the physio’s first screen: the physio has no area yet (a screen they share with others is not theirs)
    await open(page);
    await expect(heading(page)).toHaveText('What should a physio see first each morning?');
    await expect(page.locator('.s-cv-note[data-asking]')).toHaveCount(0);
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
    await expect(note(page, 'q-1')).toHaveText('Do invoices go out on the day?');   // its words name the invoices: their table
    expect(await onIt(note(page, 'q-1'), piece(page, 'table:Invoice'))).toBe(true);
    expect(await onIt(note(page, 'q-2'), piece(page, 'area:physio'))).toBe(true);   // role:physio: their area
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

  test('at 1100 with the map open, the whole canvas (Overview) has every note inside the pane, and Cinder stays at home covering none of the map’s words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 8, brief: holding({ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'page:invoices' }) });
    await page.setViewportSize({ width: 1100, height: 760 });
    await open(page);
    await page.locator('.s-brief-split > .k-rail[aria-label="Map"]').click();
    await expect(note(page)).toBeVisible();
    await settled(page);
    // at rest it frames what matters now at a size that can be read; the whole is Overview's
    await canvas(page).getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: 'Overview' }).click();
    let was = '';
    await expect.poll(async () => { const now = await canvas(page).locator('.react-flow__viewport').evaluate((e) => (e as HTMLElement).style.transform); const same = now === was; was = now; return same; }, { message: 'the camera is at rest', intervals: [400], timeout: 10_000 }).toBe(true);
    await settled(page);
    const pane = await box(canvas(page));
    for (const n of [note(page), note(page, 'q-0')]) {
      const b = await box(n);
      expect(b.x >= pane.x && b.x + b.width <= pane.x + pane.width && b.y >= pane.y && b.y + b.height <= pane.y + pane.height).toBe(true);
    }
    expect(await home(page)).toBe(true);
    expect(await perch(page)).not.toBe('note:q-open');
    expect(await covered(page)).toEqual([]);
  });

  test('ten open questions about one screen are one note on it that counts them, with every question in its tooltip; it covers no other note', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const many = Array.from({ length: 10 }, (_, i) => ({ text: `Question ${i + 1} about the front desk?`, label: `Question ${i + 1}?`, about: 'page:today' }));
    await asking(page, request, { answered: 9, ready: true, brief: holding(...many, { text: 'Who pays the deposit?', label: 'Who pays?', about: 'page:invoices' }) });
    await open(page);
    await expect(doc(page).locator('[data-line^="open-"]')).toHaveCount(11);
    await expect(page.locator('.s-cv-note')).toHaveCount(2);
    const today = note(page, 'q-0');
    await expect(today).toHaveAttribute('data-notes', Array.from({ length: 10 }, (_, i) => `q-${i}`).join(' '));
    await expect(today.locator('.s-cv-note__n')).toHaveText('10');
    await expect(today).toHaveAttribute('data-tip', many.map((q) => q.text).join(' · '));
    expect(await onIt(today, piece(page, 'page:today'))).toBe(true);
    expect(overlap(await box(today), await box(note(page, 'q-10')))).toBe(false);
  });

  test('a long label is cut in its note and whole in its tooltip; a note without a label is made from the question’s first words', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const text = 'Should a recorded leave day count as covered for the lock rule?', long = 'Does a recorded leave day at any of the six clinics count as covered for the lock rule';
    await asking(page, request, { answered: 9, ready: true, brief: holding({ text, about: 'page:invoices' }, { text: `${long}?`, label: `${long}?`, about: 'page:patients' }) });
    await open(page);
    await expect(note(page, 'q-0')).toHaveText('Should a recorded leave day…?');
    await bring(page, 'page:invoices', 'Site map');
    await note(page, 'q-0').hover();
    await expect(page.locator('#k-tip')).toHaveText(text);
    await page.mouse.move(0, 0);
    await bring(page, 'page:patients', 'Site map');
    await closeUp(page, 'page:patients');
    const cut = note(page, 'q-1');
    await expect(cut).toHaveAttribute('data-near', '');
    expect(await cut.locator('.s-cv-note__t').evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
    expect((await box(cut)).width).toBeLessThanOrEqual((await box(piece(page, 'page:patients'))).width + 1);   // never wider than the card it sits on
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
      await expect(page.locator('.s-cv-note')).toHaveCount(0);
      const group = doc(page).locator('[data-group="how"]');
      await group.hover();
      await group.getByRole('button', { name: 'Add a detail' }).click();
      await page.keyboard.type(words);
      await page.keyboard.press('Escape');
      await expect.poll(() => sent).toEqual([words]);
      await expect(note(page, 'q-0')).toHaveText('Who pays when an appointment is…?', { timeout: 10_000 });   // the label made from its first words
      await expect(doc(page).locator('[data-line="open-0"] .k-briefpiece__text')).toHaveText(words);
      await expect(note(page, 'q-0')).toHaveAttribute('data-of', 'table:Appointment');   // what the words name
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
    await asking(page, request, { answered: 8, brief: holding({ text: 'Should a recorded leave day count as covered for the lock rule?', label: 'Leave counts as covered?', about: 'page:invoices' }) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/p/harbour');
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).click();
    await expect(note(page)).toBeVisible();
    await expect(note(page, 'q-0')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await onIt(note(page), piece(page, 'table:Appointment'))).toBe(true);
    expect(await onIt(note(page, 'q-0'), piece(page, 'page:invoices'))).toBe(true);
    expect(overlap(await box(note(page)), await box(note(page, 'q-0')))).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await settled(page);
    expect(await covered(page)).toEqual([]);   // Cinder covers none of the map’s words (it is at home, out of sight with the conversation)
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
 * ghost (dashed) pieces on the canvas (what the answer takes out stays drawn, dashed and faded), a dashed ghost sentence when only the brief is in view. Heat, Cinder and motion read the real brief only. These tests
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
  /** The pieces of the canvas a preview marks: what it adds or changes (`ghost`), what it takes out (`gone`). */
  const ghosts = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.s-brief-canvas [data-key]')].filter((el) => /^(ghost|gone)$/.test(getComputedStyle(el).getPropertyValue('--mark').trim())).map((el) => el.getAttribute('data-key')));
  const ghostDoc = (page: Page) => doc(page).locator('.s-brief-ghost');
  /** What runs on the map right now: a preview never starts anything there. */
  const running = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.target?.closest?.('.s-brief-canvas, .s-fm')).length);
  const myDay = (page: Page) => expect.poll(() => markOf(page, 'page:my-day'));
  const frames = (m: Msg) => [...m.text.split(/(?<= )/).map((w) => ({ type: 'question.delta', text: w })), { type: 'question.done', id: m.id, dimension: m.dimension, suggestions: m.suggestions, label: m.label ?? '', about: m.about ?? '' }];
  const transcript = async (request: APIRequestContext) => (await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as Msg[];

  test('pointing at an answer previews what it adds: a ghost screen and the area it brings, dashed; another answer swaps it, the gaps keep it, leaving clears it, and nothing real moves', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: PHYSIO });
    await open(page);
    await expect(piece(page, 'page:my-day')).toHaveCount(0);
    const at = await perch(page);
    await settled(page);
    expect(await running(page)).toBe(0);

    await option(page, 0).hover();
    await myDay(page).toBe('ghost');
    await expect.poll(() => markOf(page, 'area:physio')).toBe('ghost');   // the physio's area, which the screen brings
    expect(await piece(page, 'page:my-day').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('dashed');
    expect(await markOf(page, 'page:today')).toBe('');   // what the answer does not touch is not marked
    await expect(ghostDoc(page)).toHaveCount(1);   // the brief says what the answer writes, beside the map
    await expect(ghostDoc(page)).toContainText('My day');
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toHaveCount(0);   // and the brief is not changed
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit');   // a hover never plays anything
    expect(await perch(page)).toBe(at);   // nor moves Cinder
    expect(await running(page)).toBe(0);   // nor animates anything on the map

    await option(page, 1).hover();   // straight to another answer: its preview, in place (a calendar of their week)
    await myDay(page).toBe('ghost');
    await decide(page).hover();   // "Decide for me": nothing is written for it, so nothing is shown
    await expect(piece(page, 'page:my-day')).toHaveCount(0);

    await option(page, 0).hover();
    await myDay(page).toBe('ghost');
    const a = await box(option(page, 0)), b = await box(option(page, 1));
    await page.mouse.move(a.x + a.width / 2, (a.y + a.height + b.y) / 2);   // the gap between two answers keeps the last preview
    await page.waitForTimeout(150);
    await myDay(page).toBe('ghost');

    await heading(page).hover();   // anywhere else clears it
    await expect(piece(page, 'page:my-day')).toHaveCount(0);
    await expect.poll(() => ghosts(page)).toEqual([]);
    await expect(ghostDoc(page)).toHaveCount(0);
    expect(await perch(page)).toBe(at);
    expect(await running(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('an answer that changes a workflow previews it there: a state it adds is a ghost, a move it takes out stays drawn and is marked gone', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const RESCHEDULED = [
      { path: 'lifecycles.0.states.-', value: { key: 'RESCHEDULED', label: 'Rescheduled' } },
      { path: 'lifecycles.0.moves.-', value: { key: 'reschedule', label: 'Move to another day', from: ['BOOKED'], to: 'RESCHEDULED', roles: ['frontDesk', 'patient'] } },
      { op: 'remove', path: 'lifecycles.0.moves.3' },   // Mark missed
    ];
    await asking(page, request, { answered: 7, effects: [RESCHEDULED, null, null, null] });
    await open(page);
    await settled(page);
    await option(page, 0).hover();
    await expect.poll(() => markOf(page, 'state:appointmentFlow:RESCHEDULED')).toBe('ghost');
    await expect.poll(() => markOf(page, 'move:appointmentFlow:BOOKED>RESCHEDULED:reschedule')).toBe('ghost');
    await expect.poll(() => markOf(page, 'move:appointmentFlow:BOOKED>MISSED:markMissed')).toBe('gone');
    expect(await markOf(page, 'state:appointmentFlow:BOOKED')).toBe('');
    await heading(page).hover();
    await expect(piece(page, 'state:appointmentFlow:RESCHEDULED')).toHaveCount(0);
    await expect.poll(() => markOf(page, 'move:appointmentFlow:BOOKED>MISSED:markMissed')).toBe('');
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
    await expect(canvas(page)).toBeHidden();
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

  test('picking makes the ghost real: the same piece goes from ghost to real in place, with no gap and nothing played again, and the server is told which answer', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const id = (await transcript(request))[15].id;
    const calls = await asking(page, request, { answered: 7, effects: PHYSIO, patch: ANSWER_PHYSIO, hold: 900 });
    await open(page);
    await option(page, 0).hover();
    await myDay(page).toBe('ghost');
    const where = (await box(piece(page, 'page:my-day')));
    await page.evaluate(() => {   // what the piece is, every 30 ms
      const seen: string[] = [], w = window as unknown as { __seen: string[] };
      w.__seen = seen;
      setInterval(() => {
        const el = document.querySelector('.s-brief-canvas [data-key="page:my-day"]');
        const s = el ? getComputedStyle(el).getPropertyValue('--mark').trim() || 'real' : 'absent';
        if (seen.at(-1) !== s) seen.push(s);
      }, 30);
    });
    const posted = page.waitForRequest((r) => r.method() === 'POST' && MESSAGES.test(r.url()));
    await option(page, 0).click();
    expect((await posted).postDataJSON()).toEqual({ text: 'Today’s patients, in order', pick: { message: id, option: 0 } });
    await myDay(page).toBe('ghost');   // the turn is under way (the stub holds it): the preview stays, the screen does not vanish
    await expect(doc(page).locator('[data-line="screen-my-day"]')).toContainText('My day', { timeout: 5000 });
    const states = () => page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
    await expect.poll(async () => (await states()).at(-1), { timeout: 8000 }).toBe('real');
    const seen = await states();
    expect(seen[0]).toBe('ghost');
    expect(seen).not.toContain('absent');   // the ghost became the real piece with no gap (the world makes room for it where it belongs)
    expect(where.width).toBeGreaterThan(0);
    await page.waitForTimeout(1200);
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit');   // what the person saw as the preview is not played again
    await expect.poll(() => ghosts(page)).toEqual([]);
    expect(calls.messages).toEqual(['Today’s patients, in order']);
  });

  test('a typed answer is never previewed and is sent without a pick', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, effects: PHYSIO });
    await open(page);
    await option(page, 0).hover();
    await myDay(page).toBe('ghost');
    const posted = page.waitForRequest((r) => r.method() === 'POST' && MESSAGES.test(r.url()));
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('A map of the morning');
    await myDay(page).toBe('ghost');   // typing is not a preview: what was under the pointer stays until it moves
    await page.getByRole('textbox', { name: 'Message', exact: true }).press('Enter');
    expect((await posted).postDataJSON()).toEqual({ text: 'A map of the morning' });
    await expect.poll(() => calls.messages).toEqual(['A map of the morning']);
    await expect.poll(() => ghosts(page)).toEqual([]);   // the turn under way has no preview
  });

  test('focus previews like the pointer; Tab moves it, leaving the answers clears it, and the number keys pick directly', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const calls = await asking(page, request, { answered: 7, effects: PHYSIO, hold: 300 });
    await open(page);
    await option(page, 1).focus();   // a calendar of their week
    await myDay(page).toBe('ghost');
    await page.keyboard.press('Tab');   // the notes they still have to write: a list
    await myDay(page).toBe('ghost');
    await page.keyboard.press('Tab');   // "Decide for me"
    await expect(piece(page, 'page:my-day')).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    await myDay(page).toBe('ghost');
    await page.getByRole('textbox', { name: 'Message', exact: true }).focus();
    await expect.poll(() => ghosts(page)).toEqual([]);
    await heading(page).click();
    await page.keyboard.press('2');
    await expect.poll(() => calls.messages).toEqual(['Their week']);
  });

  /** Where every piece of the real canvas is (what a preview marks aside): its box, by key. */
  const placed = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.s-brief-canvas [data-key]:not(g)')].filter((e) => !/^(ghost|gone)$/.test(getComputedStyle(e).getPropertyValue('--mark').trim())).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.key!, [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2)]; })));

  /** Whether `inner` lies wholly inside `outer`. */
  const within = (inner: { x: number; y: number; width: number; height: number }, outer: { x: number; y: number; width: number; height: number }) =>
    inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;

  /** Each real piece's place in the world, as the canvas draws it now: its box less the workflows' region's corner, over that region's scale (the camera may cut to take a preview in). */
  const inWorld = async (page: Page) => {
    const at = await placed(page), ref = at['region:workflows'] as number[], k = ref[2];
    return Object.fromEntries(Object.entries(at).map(([key, r]) => [key, [(r[0] - ref[0]) / k, (r[1] - ref[1]) / k, r[2] / k, r[3] / k].map((v) => Math.round(v * 100) / 100)]));
  };
  for (const [w, h] of [[1440, 900], [1280, 800]] as const) test(`what is real does not move while a preview shows (${w}): every piece keeps its place, the new screen and its area come after the real ones, wholly in the map, and the map is as it was when the pointer leaves`, async ({ page, request }) => {
    await page.setViewportSize({ width: w, height: h });
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: PHYSIO });
    await open(page);
    await fitted(page);
    await settled(page);
    const before = await placed(page), where = await inWorld(page);
    expect(Object.keys(before).length).toBeGreaterThanOrEqual(20);
    for (const i of [0, 1, 2]) {
      await option(page, i).hover();
      await myDay(page).toBe('ghost');
      await page.waitForTimeout(400);
      const now = await inWorld(page);
      for (const [key, r] of Object.entries(where)) for (let j = 0; j < 4; j++) expect(Math.abs((now[key] as number[])[j] - (r as number[])[j]), `${key} kept its place`).toBeLessThan(2);
      // the new screen is a place of its own, in view: it covers no real screen, area or table
      const mine = await box(piece(page, 'page:my-day')), shown = await placed(page);
      expect(within(mine, await box(canvas(page))), 'my day lies in the visible map').toBe(true);
      for (const key of Object.keys(shown).filter((k) => k.startsWith('page:') || k.startsWith('area:') || k.startsWith('table:'))) {
        const r = shown[key] as number[];
        expect(mine.x < r[0] + r[2] && r[0] < mine.x + mine.width && mine.y < r[1] + r[3] && r[1] < mine.y + mine.height, `my day over ${key}`).toBe(false);
      }
    }
    await heading(page).hover();
    await expect.poll(() => ghosts(page)).toEqual([]);
    await page.waitForTimeout(1800);   // the real world back, and the camera framing it again
    await settled(page);
    expect(await placed(page)).toEqual(before);
  });

  test('the answer the server read as typed leaves no stale preview: the first patch that is not the answer’s own ends it', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    const next = (await transcript(request))[15];
    const turn = await held([{ type: 'brief.patch', path: 'rules.-', value: { text: 'Studio’s own rule', kind: 'validation' } }], frames(next));
    try {
      await asking(page, request, { answered: 7, effects: PHYSIO, stream: turn.url });
      await open(page);
      await option(page, 0).hover();
      await myDay(page).toBe('ghost');
      await option(page, 0).click();
      await expect.poll(() => turn.bodies.length).toBe(1);
      await expect(doc(page).locator('[data-group="how"]')).toContainText('Studio’s own rule');   // the patch that came is not the answer's
      await expect(piece(page, 'page:my-day')).toHaveCount(0);   // so the answer's screen is not shown as if it were coming, while the turn is still open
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
    await myDay(page).toBe('ghost');
    await option(page, 0).click();
    await expect(page.locator('.k-toast')).toBeVisible();   // the answer never reached Studio
    await expect(question(page).locator('.k-tiles')).not.toHaveAttribute('data-locked', '');
    await myDay(page).toBe('ghost');   // the pointer has not moved: the preview is back
  });

  test('effects that do not apply, that are written wrong, or that are not a list show nothing and break nothing', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: [[{ op: 'remove', path: 'rules.9', match: 'A rule nobody wrote' }], [{ path: 3 }], [{ path: 'screens.-', value: { key: 'x' } }], 'nope'] });
    await open(page);
    for (let i = 0; i < 3; i++) {   // the answers are tiles; "Decide for me", the fourth effects entry, is the page's own row
      await option(page, i).hover();
      await page.waitForTimeout(150);
      expect(await ghosts(page)).toEqual([]);
      await expect(piece(page, 'page:my-day')).toHaveCount(0);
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
    expect(await ghosts(page)).toEqual([]);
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
      await expect(piece(page, 'page:my-day')).toHaveCount(0);   // no previews yet: nothing is shown, and no spinner either
      await expect(tiles(page).first().locator('.k-spinner, [aria-busy]')).toHaveCount(0);
      calls.store(15, PHYSIO);   // the server has them
      turn.release();            // and says so
      await myDay(page).toBe('ghost');   // in place: the pointer did not move
      await heading(page).hover();
      await expect.poll(() => ghosts(page)).toEqual([]);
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
    expect(await ghosts(page)).toEqual([]);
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
    await expect(note(page, 'q-1')).toHaveAttribute('data-of', 'page:patients');   // on Patients, which it is about (the physio has no area yet)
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
    expect(await ghosts(page)).toEqual([]);
    await expect(ghostDoc(page)).toHaveCount(0);
  });
});

/**
 * An app's map is the one canvas (one-canvas design §3.7, views/brief-canvas.tsx, lib/studio/brief/stage.ts): the workflows, the data model and the screens the Brief
 * compiles to (its own records and lifecycles while it has no skeleton that compiles), played as the interview writes them, workflows first. The first whole write is
 * played region by region; a later turn's change plays where it is, the camera flown to it, then the whole world fitted again; the look and the demo rows when the
 * `LOOK` job lands, and only when they were made for the Brief as it is. A load shows the end state, and reduced motion end states and camera cuts.
 */
test.describe('the canvas plays the interview', () => {
  test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });
  const look = async (request: APIRequestContext, which?: 'ready' | 'stale' | 'preparing') => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, look: which } })).ok()).toBe(true);
  /**
   * From now on, every piece of the canvas as it comes and goes (its key, and when, ms from now), every place the camera is aimed at, and the states a token
   * stands on. `came` keeps the first time a key is drawn; `left` when a drawn key is gone.
   */
  const record = (page: Page) => page.evaluate(() => {
    type Rec = { came: [string, number][]; left: [string, number][]; aims: string[]; token: string[] };
    const w = window as unknown as { __rec: Rec };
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
    setInterval(look, 40);
  });
  const recorded = (page: Page) => page.evaluate(() => (window as unknown as { __rec: { came: [string, number][]; left: [string, number][]; aims: string[]; token: string[] } }).__rec);
  /** A move's line, as the canvas draws it: its colour. */
  const stroke = (page: Page, key: string) => page.locator(`.s-brief-canvas g[data-key="${key}"] > path`).first().evaluate((el) => getComputedStyle(el).stroke);
  const input = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });

  test('an app’s canvas draws what its skeleton compiles to: the workflows, the data model with each table’s fields, the site map of its screens; no look before one is made', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'DRAFTING');
    await open(page);
    for (const k of ['region:workflows', 'region:data', 'region:pages', 'flow:appointmentFlow', 'state:appointmentFlow:BOOKED', 'area:frontDesk', 'page:today']) await expect(piece(page, k)).toBeVisible();
    await expect(piece(page, 'region:look')).toHaveCount(0);
    await expect(piece(page, 'table:Appointment')).toContainText('Checked in at');   // the compiled workflow stamps it; the Brief's fields do not name it
    await expect(piece(page, 'table:Clinic')).toContainText('Address');
    // a table lights the sentences that name its record; a press opens the first of them
    await piece(page, 'table:Clinic').hover();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toHaveClass(/is-lit/);
    await piece(page, 'table:Clinic').click();
    await expect(doc(page).locator('.k-mention[data-ref="rec:clinic"]').first()).toBeInViewport();
    await page.keyboard.press('Escape');
    // Technical: its columns and their types
    await page.evaluate(() => localStorage.setItem('studio.view', 'technical'));
    await open(page);
    await expect(piece(page, 'table:Appointment')).toContainText('checkedInAt');
    expect(errors).toEqual([]);
  });

  test('without a skeleton, or with one that does not compile, a table lists the Brief’s own fields', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 9, ready: true, brief: (b) => { (b as unknown as { skeleton: number }).skeleton = 0; } });
    await open(page);
    await expect(piece(page, 'table:Appointment')).toContainText('Physio');
    await expect(piece(page, 'table:Appointment')).not.toContainText('Checked in at');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    // a record that is the profile of someone the Brief does not have: the skeleton does not check, so it is not compiled, and the Brief's fields are drawn
    await asking(page, request, { answered: 9, ready: true, brief: (b) => { (b as unknown as { records: { profileOf?: string }[] }).records[0].profileOf = 'nobody'; } });
    await open(page);
    await expect(piece(page, 'table:Appointment')).not.toContainText('Checked in at');
    // Fieldnote has no skeleton and no screens yet: its records and the inspection's workflow, from its own fields
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.goto('/p/fieldnote');
    await expect(piece(page, 'table:Inspection')).toContainText('Due');
  });

  test('the first whole write plays workflows, then tables, then the site map: each region with the camera on it, each workflow state by state, then everything fitted', async ({ page, request }) => {
    test.setTimeout(120_000);
    const res = await request.post(`${MOCK}/projects`, { data: { line: 'A booking app for a small dog grooming salon: owners book a slot for their dog, groomers see their day, the manager sets prices and opening hours.' } });
    const { slug } = (await res.json()) as { slug: string };
    try {
      await page.goto(`/p/${slug}`);
      await expect(page.locator('.s-brief-empty')).toHaveText('The workflows show here as you answer.');   // Studio reads the idea: nothing drawn yet
      await expect(canvas(page)).toHaveCount(0);
      await record(page);
      await expect(piece(page, 'page:owner-profile-list')).toBeVisible({ timeout: 40_000 });
      await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 8000 });
      const r = await recorded(page);
      const first = (re: RegExp) => Math.min(...r.came.filter(([k]) => re.test(k)).map(([, t]) => t));
      const last = (re: RegExp) => Math.max(...r.came.filter(([k]) => re.test(k)).map(([, t]) => t));
      expect(last(/^(flow|state):/)).toBeLessThan(first(/^table:/));
      expect(last(/^table:(?!User|Role|RefreshToken|Notification)/)).toBeLessThan(first(/^(page|area):/));
      // a workflow's states one by one along its way through
      const states = r.came.filter(([k]) => k.startsWith('state:bookingFlow:')).map(([k]) => k.split(':')[2]);
      expect(states.slice(0, 3)).toEqual(['BOOKED', 'IN_PROGRESS', 'COMPLETED']);
      expect(new Set(r.came.filter(([k]) => k.startsWith('state:bookingFlow:')).map(([, t]) => t)).size).toBeGreaterThan(2);
      expect(r.token.length).toBeGreaterThan(0);   // a token walked it
      // drawn from the first: the camera close on the workflow as it draws, then on its region for the sign-ups and actions beside it, the data model, the site map
      expect(r.aims.filter(Boolean)).toEqual(['flow:bookingFlow', 'region:workflows', 'region:data', 'region:pages', 'fit']);
      // a reload shows the end state and plays nothing
      await page.reload();
      await expect(piece(page, 'page:owner-profile-list')).toBeVisible();
      await record(page);
      await page.waitForTimeout(2500);
      const again = await recorded(page);
      expect(again.came).toEqual([]);
      expect(again.aims).toEqual(['fit']);
    } finally {
      await page.goto('about:blank');
      await request.post(`${MOCK}/_scenario`, { data: { slug, forget: true } });
    }
  });

  test('each later turn plays its change: a state added draws in and the token walks the new way through; a move taken out leaves; a move whose roles changed takes its new colour', async ({ page, request }) => {
    test.setTimeout(150_000);
    await scenario(request, 'DRAFTING', false);   // the real mock's six questions, from the first
    await page.goto('/p/harbour');
    await expect(heading(page)).toHaveText('When a patient misses an appointment, what should happen?');
    await settled(page);
    // Ask them to rebook: the appointment can be moved to another day (a state, and the move to it)
    await record(page);
    await page.keyboard.press('1');
    await expect(piece(page, 'state:appointmentFlow:RESCHEDULED')).toBeVisible({ timeout: 10_000 });
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 15_000 });
    let r = await recorded(page);
    expect(r.aims.slice(0, 2)).toEqual(['fit', 'flow:appointmentFlow']);   // calm while Studio thinks, then the camera on the workflow the answer changed
    expect(r.aims).toContain('data:Appointment');   // then the table it stamps
    expect(r.aims.indexOf('flow:appointmentFlow')).toBeLessThan(r.aims.indexOf('data:Appointment'));
    const came = r.came.find(([k]) => k === 'state:appointmentFlow:RESCHEDULED')![1];
    expect(r.came.find(([k]) => k === 'move:appointmentFlow:BOOKED>RESCHEDULED:reschedule')).toBeTruthy();
    expect(r.token.length).toBeGreaterThan(1);   // the token walked the new way through, after the change
    // How long is a first appointment: a no-show is marked by itself, so the front desk's own move goes
    await expect(heading(page)).toHaveText('How long is a first appointment?', { timeout: 15_000 });
    await record(page);
    await input(page).fill('45');
    await input(page).press('Enter');
    await expect(piece(page, 'move:appointmentFlow:BOOKED>MISSED:noShow')).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await recorded(page)).left.map(([k]) => k), { timeout: 10_000 }).toContain('move:appointmentFlow:BOOKED>MISSED:markMissed');
    await expect(page.locator('.s-brief-canvas [data-key="move:appointmentFlow:BOOKED>MISSED:markMissed"]')).toHaveCount(0);   // once it has left
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 15_000 });
    // Who hears, then the physio's first screen: physios check their own patients in, so the move takes the physio's colour
    await expect(heading(page)).toHaveText('Who should hear when an appointment changes?', { timeout: 15_000 });
    await input(page).fill('The patient, by text');
    await input(page).press('Enter');
    await expect(heading(page)).toHaveText('Is that the right first screen?', { timeout: 15_000 });
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 15_000 });
    const CHECK_IN = 'move:appointmentFlow:BOOKED>CHECKED_IN:checkIn';
    const was = await stroke(page, CHECK_IN);
    await tiles(page).first().click();   // Yes (the composer has the focus: a key would be typed there)
    await page.mouse.move(0, 0);
    await expect(canvas(page)).toHaveAttribute('data-aim', 'flow:appointmentFlow', { timeout: 10_000 });
    await expect.poll(() => stroke(page, CHECK_IN), { timeout: 10_000 }).not.toBe(was);
    await expect(page.locator(`.s-brief-canvas div[data-key="${CHECK_IN}"]`)).toContainText('Physio');
    expect(came).toBeGreaterThan(0);
  });

  test('reduced motion: the turn’s change is there at once, the camera cuts to it and back, and nothing on the canvas animates', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await scenario(request, 'DRAFTING', false);
    await page.goto('/p/harbour');
    await expect(heading(page)).toHaveText('When a patient misses an appointment, what should happen?');
    await settled(page);
    await record(page);
    const moving = page.evaluate(() => new Promise<number>((done) => {
      let most = 0;
      // what moves: an animation (a colour easing to its new value is no motion), but the short crossfade a cut is made under
      const t = setInterval(() => { most = Math.max(most, document.getAnimations().filter((a) => a.playState === 'running' && a instanceof CSSAnimation && (a.effect as KeyframeEffect | null)?.target?.closest?.('.s-brief-canvas') && !/^world-(cut|leave)$/.test(a.animationName)).length); }, 40);
      setTimeout(() => { clearInterval(t); done(most); }, 9000);
    }));
    await page.keyboard.press('1');
    await expect(piece(page, 'state:appointmentFlow:RESCHEDULED')).toBeVisible({ timeout: 10_000 });
    expect(await moving).toBe(0);
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 10_000 });
    expect((await recorded(page)).aims).toContain('flow:appointmentFlow');
  });

  test('the look goes on the canvas only when it was made for the brief as it is, with the demo rows; the card shows its colours then, and nothing for one made for an earlier brief or still being made', async ({ page, request }) => {
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    const swatch = (page: Page) => page.locator('.s-brief-canvas [data-key="look"] .font-mono');   // a colour's value, once it is decided
    await look(request, 'ready');
    await open(page);
    await expect(piece(page, 'region:look')).toBeVisible();
    await expect(swatch(page).first()).toHaveText(/^#/);
    await expect(piece(page, 'demo:Clinic').or(piece(page, 'counts'))).toBeVisible();   // the demo rows made with it
    await expect(card.locator('.k-briefsection__swatch')).toHaveText(['Canvas', 'Ink', 'Accent'], { useInnerText: true });   // the hex is Technical's
    for (const which of ['stale', 'preparing'] as const) {
      await look(request, which);
      await open(page);
      await expect(piece(page, 'region:look')).toBeVisible();   // a look was made, or is being made: its place is there
      await expect(swatch(page).first()).toHaveText('Not yet');   // but this Brief's is not
      await expect(piece(page, 'counts')).toHaveCount(0);
      await expect(card.locator('.k-briefsection__swatch')).toHaveCount(0);
    }
  });

  test('a look made while the person is here plays as it lands: the camera on the look, its colours dropping in, then the demo data, then everything fitted', async ({ page, request }) => {
    await look(request);
    await open(page);
    await expect(piece(page, 'region:look')).toHaveCount(0);
    await record(page);
    // a change to the brief while it is open for review has its look made in the background (a LOOK job), as the API does
    expect((await request.patch(`${MOCK}/projects/harbour/brief`, { data: { patches: [{ path: 'rules.-', value: { text: 'Invoices are numbered', kind: 'validation' } }] } })).ok()).toBe(true);
    await expect(piece(page, 'region:look')).toBeVisible({ timeout: 20_000 });   // being made: its place comes first
    await expect(canvas(page)).toHaveAttribute('data-aim', 'region:look', { timeout: 20_000 });
    await expect(piece(page, 'person:priya.shah@harbourclinics.co.uk')).toBeVisible({ timeout: 20_000 });
    await expect(canvas(page)).toHaveAttribute('data-aim', 'fit', { timeout: 10_000 });
    const r = await recorded(page);
    expect(r.aims.filter((a) => a !== 'fit')).toEqual(['region:look', 'region:demo']);
    const at = (k: string) => r.came.find(([x]) => x === k)?.[1] ?? Infinity;
    expect(at('counts')).toBeGreaterThan(at('region:look'));
  });

  test('a previewed answer that adds a field or a record shows it as a ghost; what is real keeps its place in the site map', async ({ page, request }) => {
    const parking = { path: 'records.2.fields.-', value: { key: 'parking', label: 'Parking', type: 'text', required: false } };
    const room = { path: 'records.-', value: { key: 'room', label: 'Room', description: 'A treatment room', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }] } };
    await scenario(request, 'DRAFTING');
    await asking(page, request, { answered: 7, effects: [[parking], [room], null, null] });
    await open(page);
    await settled(page);
    await tiles(page).nth(0).hover();
    await expect.poll(() => markOf(page, 'table:Clinic')).toBe('ghost');
    await expect(piece(page, 'table:Clinic')).toContainText('Parking');
    expect(await markOf(page, 'table:Appointment')).toBe('');
    await tiles(page).nth(1).hover();
    await expect.poll(() => markOf(page, 'table:Room')).toBe('ghost');
    await expect.poll(() => markOf(page, 'table:Clinic')).toBe('');
    await heading(page).hover();
    await expect(piece(page, 'table:Room')).toHaveCount(0);
  });

  test('the canvas at 1440 (a pane of about 640 px) frames the workflows at a size that can be read; Overview fits the whole: every region inside it and centred; on a phone the page does not widen', async ({ page, request }) => {
    await scenario(request, 'DRAFTING');
    await open(page);
    await fitted(page);
    await settled(page);
    const pane = (await canvas(page).boundingBox())!;
    expect(pane.width).toBeLessThan(700);
    // at rest: the camera at the floor or closer (canvas.tsx `FLOOR`: a 15 px word is 12 px on screen), the workflows' heading in the pane
    const zoom = () => canvas(page).locator('.react-flow__viewport').evaluate((e) => Number(/scale\(([\d.]+)\)/.exec((e as HTMLElement).style.transform)?.[1]));
    expect(await zoom()).toBeGreaterThanOrEqual(0.8 - 0.001);
    const heading = (await piece(page, 'region:workflows').locator('h2').boundingBox())!;
    expect(heading.x >= pane.x && heading.y >= pane.y && heading.y + heading.height <= pane.y + pane.height).toBe(true);
    // the whole, small on purpose: each region inside the pane, centred
    await canvas(page).getByRole('group', { name: 'Show on the canvas' }).getByRole('button', { name: 'Overview' }).click();
    await expect.poll(zoom).toBeLessThan(0.8);
    let was = '';
    await expect.poll(async () => { const now = await canvas(page).locator('.react-flow__viewport').evaluate((e) => (e as HTMLElement).style.transform); const same = now === was; was = now; return same; }, { message: 'the camera is at rest', intervals: [400], timeout: 10_000 }).toBe(true);
    const regions = await page.locator('.s-brief-canvas [data-key^="region:"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }));
    expect(regions.length).toBe(3);
    for (const r of regions) expect(r.x >= pane.x - 0.5 && r.x + r.width <= pane.x + pane.width + 0.5 && r.y >= pane.y - 0.5 && r.y + r.height <= pane.y + pane.height + 0.5).toBe(true);
    const left = Math.min(...regions.map((r) => r.x)) - pane.x, right = pane.x + pane.width - Math.max(...regions.map((r) => r.x + r.width));
    const top = Math.min(...regions.map((r) => r.y)) - pane.y, bottom = pane.y + pane.height - Math.max(...regions.map((r) => r.y + r.height));
    expect(Math.min(Math.abs(left - right), Math.abs(top - bottom))).toBeLessThan(4);   // centred (along the side it does not fill)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.s-tabs').getByRole('button', { name: 'Brief' }).click();
    await page.locator('.k-briefpanel__head').getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Map' }).click();
    await expect(piece(page, 'page:today')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
