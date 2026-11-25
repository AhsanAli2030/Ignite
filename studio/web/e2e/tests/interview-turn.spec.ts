import type { APIRequestContext, Page, Request } from '@playwright/test';
import { test, expect, drained, held, SIGNED_IN } from '../fixtures';

/**
 * An app's interview in plan mode on the workspace page (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2 to C5), against the mock: Studio
 * reads the person's description and writes what it understood (the app, its parts, its people), its read-back typing in under the thought line and each thing it
 * notes a line (on a phone; a desk's canvas shows them); then it asks first, then plans: a round of at most four questions, in the question box docked over the
 * composer, one question at a time with its own pick chosen on each (none when the description says it all), and at most one short follow-up round; the plan is
 * written from the answers in the background and the interview ends on one line that the plan is ready, with Approve and build in the canvas head (what Studio
 * decided is at the top of the brief, in its drawer). After that the person's words are a
 * change to the brief, with Studio's reply. A page that arrives in the middle of a read follows it; a second tab sees the same round. While the film plays the brief on
 * the canvas the character is the film's: it works there and says the film's lines.
 *
 * The mock's Harbour (`_scenario` DRAFTING) waits with its round of three questions (a choice, a number and a pick-several, Studio's picks already in its brief),
 * `finished` is the interview done, `interview: 'reading'` Studio reading it now (at `pace`), `stalled` a read that stopped (lib/mock/studio/batch-runs.ts). A new
 * project with a short idea gets a round of two; the real run's idea (a dog grooming salon) is complete, so nothing is asked.
 */
const MOCK = '/api/mock/studio';
const EVENTS = /\/interview\/events$/;
const ANSWERS = /\/api\/mock\/studio\/projects\/[a-z0-9-]+\/answers$/;
const BUSY = 'Studio is still reading your last answer.';
const ASKING = 'Answer Studio’s questions first, or let Studio decide.';
const SLOW = 'Studio took too long writing the brief. Try again.';
const IDEA = 'A booking app for a small dog grooming salon: owners book a slot for their dog, groomers see their day, the manager sets prices and opening hours.';

const thread = (page: Page) => page.locator('.s-thread');
/** The round: the question box docked over the composer, one question at a time, a step per question on its bar, the summary after the last (the round still being written is a box of its own, named so). */
const card = (page: Page) => page.locator('.s-dock').getByRole('region', { name: 'Studio’s questions', exact: true });
const tabs = (page: Page) => card(page).locator('.k-batch__step');
/** The questions' headers, as the bar's steps are named. */
const headers = (page: Page) => tabs(page).evaluateAll((els) => els.map((e) => e.getAttribute('title')));
const where = (page: Page) => card(page).locator('.k-batch__now');
const title = (page: Page) => card(page).locator('.k-batch__q');
const tiles = (page: Page) => card(page).locator('.k-batch__opt:not(.k-batch__opt--other, .k-batch__opt--writing)');
const pickLine = (page: Page) => card(page).locator('.k-batch__pick');
const other = (page: Page) => card(page).locator('.k-batch__opt--writing input');
/** The open question's Other row, opened (a quiet row until pressed). */
const openOther = async (page: Page) => { const row = card(page).locator('.k-batch__opt--other'); if (await row.count()) await row.click(); return other(page); };
const note = (page: Page) => card(page).locator('.k-batch__note textarea');
const button = (page: Page, name: RegExp) => card(page).getByRole('button', { name });
/** The box moved to question `i` (from 0) with Back and Next, or to the summary (`'review'`). */
async function goTo(page: Page, i: number | 'review') {
  for (let k = 0; k < 8; k++) {
    const t = await where(page).innerText(), m = /^(?:Question|Follow-up) (\d+)/.exec(t), at = m ? Number(m[1]) - 1 : Infinity;
    if (i === 'review' ? !m : at === i) return;
    await (i !== 'review' && at > i ? button(page, /^Back$/) : button(page, /^Next/)).click();
  }
}
/** Studio's thought line while it reads, its read-back, and what it noted (a plain line each, on a desk). */
const thought = (page: Page) => thread(page).locator('.k-msg__think[data-state="live"] .k-msg__task');
const said = (page: Page) => thread(page).locator('.k-msg__text');
/** The canvas head's Approve and build (held while the round waits or Studio writes), and the conversation's one line that the plan is ready. */
const approval = (page: Page) => page.locator('.s-brief-approve:not([data-held])');
const readyLine = (page: Page) => said(page).filter({ hasText: 'Your plan is ready' });
const plan = (page: Page) => thread(page).locator('[data-plan-steps] .k-planline');
const input = (page: Page) => page.locator('.k-composer__input');
const toasts = (page: Page) => page.locator('.k-toast');
const mood = (page: Page) => page.evaluate(() => window.Kiln.cinder.live().state().mood);
/** Where the character is: on the composer (home), on the canvas (the film's), or somewhere else in the page. */
const standing = (page: Page) => page.evaluate(() => {
  const at = window.Kiln.cinder.live().state().perch as HTMLElement | null;
  return !at ? null : at.matches('.k-composer, .k-rail__foot, .s-dock > .k-batch') ? 'home' : at.closest('.s-brief-canvas') ? 'canvas' : 'elsewhere';
});
/** What Cinder's tag has said since the page loaded, in order (`watchSays` first). */
const watchSays = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __says: string[] };
  w.__says = [];
  setInterval(() => { const t = document.querySelector('.s-says, [data-cinder-says]')?.textContent; if (t && w.__says.at(-1) !== t) w.__says.push(t); }, 50);
});
const says = (page: Page) => page.evaluate(() => (window as unknown as { __says: string[] }).__says);

type View = { thinking?: boolean; interview: string | null; interviewError: string | null; briefReady: boolean; status: string; name: string };
const project = async (request: APIRequestContext, slug = 'harbour') => (await (await request.get(`${MOCK}/projects/${slug}`)).json()) as View;
const rules = async (request: APIRequestContext, slug = 'harbour') => ((await (await request.get(`${MOCK}/projects/${slug}/brief`)).json()) as { data: { rules: { text: string }[] } }).data.rules.map((r) => r.text);
const messages = async (request: APIRequestContext, slug = 'harbour') => (await (await request.get(`${MOCK}/projects/${slug}/messages`)).json()) as { id: string; role: string; text: string; form?: { kind: string } | null }[];

/** Harbour's interview put where a test wants it (the round waiting by default). */
async function harbour(request: APIRequestContext, o: { interview?: 'reading' | 'asking' | 'done' | 'stalled'; pace?: 'real' | 'slow'; fail?: boolean; followUp?: boolean } = {}) {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', ...o }, maxRetries: 3 })).ok()).toBe(true);
}
/** A new project (an app) for the test: it is put away when the test ends, so the other specs find the projects as the seed has them. */
const made: string[] = [];
async function newProject(request: APIRequestContext, line: string, pace?: 'real' | 'slow') {
  const res = await request.post(`${MOCK}/projects`, { data: { line, pace } });
  expect(res.status()).toBe(201);
  const p = (await res.json()) as View & { slug: string };
  made.push(p.slug);
  return p;
}
/** The page open on the project, its thread and its Brief view there. */
async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(thread(page)).toBeVisible();
  await expect(page.locator('.s-brief-state')).toBeAttached();   // (empty while the round waits: an app's head counts no questions)
  await page.evaluate(() => document.fonts.ready);
}
/** The URLs of the requests `page` makes from now on that `url` matches. */
const watch = (page: Page, url: RegExp, method?: string) => { const seen: string[] = []; page.on('request', (r: Request) => { if (url.test(r.url()) && (!method || r.method() === method)) seen.push(r.url()); }); return seen; };

test.describe('an app’s interview in plan mode', () => {
  test.afterEach(async ({ page, request }) => {
    await drained(page).catch(() => {});
    await page.goto('about:blank');
    await page.unrouteAll({ behavior: 'ignoreErrors' });   // a route still fetching when the test ends is not the test's failure
    for (const slug of made.splice(0)) await request.post(`${MOCK}/_scenario`, { data: { slug, forget: true }, maxRetries: 3 });
  });

  test('a new short idea: Studio reads it (the thought line, the read-back typing in, the canvas filling in with what it understood), asks before it plans, and its round arrives with its picks chosen; the plan’s line follows it', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { slug, thinking, interview } = await newProject(request, 'Bookings for dog groomers', 'real');
    expect([thinking, interview]).toEqual([true, 'reading']);
    const joined = watch(page, EVENTS);
    await page.goto(`/p/${slug}`);
    await expect(thread(page).locator('.k-trail__first')).toContainText('Bookings for dog groomers');
    await expect(thought(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);   // nothing to answer while Studio reads
    await expect(plan(page).locator('.k-planline__now')).toHaveText('Reading your idea');
    await expect(said(page).first()).toContainText('Before I write the plan', { timeout: 15_000 });   // it asks first, then plans
    await expect(thread(page).locator('.k-noted, .k-understood')).toHaveCount(0);   // on a desk the canvas shows what Studio notes: the conversation stays simple
    await expect(page.locator('.s-brief-canvas [data-key^="module:"]').first()).toBeAttached({ timeout: 30_000 });   // the film draws the parts as they are written
    // the round: a step per question on the bar, the first open, Studio's pick chosen and tagged
    await expect(card(page)).toBeVisible({ timeout: 40_000 });
    expect(await headers(page)).toEqual(['Sign-off', 'Reminders']);
    await expect(where(page)).toHaveText('Question 1 of 2 · Sign-off');
    await expect(tabs(page).first()).toHaveAttribute('data-s', 'now');
    await expect(tabs(page).first()).toHaveAttribute('data-mark', 'studio');
    await expect(title(page)).toHaveText('Does someone approve work before it counts as done?');
    await expect(tiles(page).filter({ has: page.locator('.k-batch__rec') })).toHaveAttribute('data-on', '');
    await expect(tiles(page).filter({ has: page.locator('.k-batch__rec') })).toContainText('No sign-off');
    await expect(thought(page)).toHaveCount(0);
    expect(joined, 'the page followed the read once, and did not poll for it').toHaveLength(1);
    const p = await project(request, slug);
    expect([p.thinking, p.interview, p.briefReady]).toEqual([false, 'asking', false]);   // only what it understood is written; the plan waits for the answers
    await expect(page.locator('.s-brief-canvas [data-key^="flow:"]')).toHaveCount(0);   // no workflow before the answers
    await expect(plan(page).locator('.k-planline__words')).toHaveText(/^Step 2 of 4\s*·\s*Answer 2 questions$/);
  });

  test('a pick moves the box on; Next and Back move between questions; the summary lists every answer, Studio’s picks marked; Send answers sends only what was changed, and the interview ends on one line, with Approve in the canvas head', async ({ page, request }) => {
    test.setTimeout(60_000);
    await harbour(request);
    await open(page);
    await expect(card(page)).toBeVisible();
    expect(await headers(page)).toEqual(['Missed visits', 'First visit', 'Who hears']);
    await expect(title(page)).toHaveText('When a patient misses an appointment, what should happen?');
    await expect(tiles(page).locator('.k-batch__optlabel')).toHaveText([/^Ask them to rebook/, /^Charge a £20 fee/, /^Flag them after two/]);
    await expect(tiles(page).first()).toHaveAttribute('data-on', '');   // Studio's pick, chosen
    await expect(tiles(page).first().locator('.k-batch__rec')).toHaveText('Recommended');
    // a pick of a pick-one is the answer: the box moves to the next question by itself
    await tiles(page).nth(1).click();
    await expect(tabs(page).nth(1)).toHaveAttribute('data-s', 'now');
    await expect(tabs(page).first()).toHaveAttribute('data-mark', 'yours');
    await expect(title(page)).toHaveText('How long is a first appointment?');
    await expect(card(page).locator('input.k-dial__n')).toHaveValue('45');
    await expect(pickLine(page)).toHaveText('Recommended: 45 minutes');
    await button(page, /^Next/).click();
    await expect(tabs(page).nth(2)).toHaveAttribute('data-s', 'now');
    await expect.poll(() => tiles(page).evaluateAll((els) => els.map((e) => e.getAttribute('aria-checked')))).toEqual(['true', 'false', 'true', 'false']);
    await goTo(page, 0);   // back to the first: what was chosen there is still chosen
    await expect(tiles(page).nth(1)).toHaveAttribute('data-on', '');
    await goTo(page, 'review');
    await expect(where(page)).toHaveText('Review your answers');
    const rows = card(page).locator('.k-batch__row');
    await expect(rows).toHaveCount(3);
    await expect(rows.locator('.k-batch__rowa')).toHaveText([/^Charge a £20 fee$/, /^45 minutes/, /^The patient, The physio/]);
    await expect(rows.nth(0)).not.toHaveAttribute('data-studio', /.*/);
    await expect(rows.nth(1)).toHaveAttribute('data-studio', '');
    await expect(rows.nth(2)).toHaveAttribute('data-studio', '');
    // sent: only the question the person changed (a question left as it was keeps Studio's pick)
    const posted = page.waitForRequest((r) => r.method() === 'POST' && ANSWERS.test(r.url()));
    await button(page, /^Send answers/).click();
    expect((await posted).postDataJSON()).toEqual({ questionsId: expect.any(String), answers: [{ id: 'missed', selected: ['Charge a £20 fee'], other: '' }], note: '' });
    await expect(card(page)).toHaveCount(0);   // the card gives way to the answers at once
    const answered = thread(page).locator('.k-answeredround__row');   // the round is one line now, which opens to every answer
    await expect(answered).toHaveCount(3);
    await expect(answered.nth(0)).toContainText('Charge a £20 fee');
    await expect(answered.nth(1)).toContainText('45 minutes');
    await expect(answered.nth(1)).toContainText('Studio’s pick');
    // Studio reads them, and the interview is done: one line in the conversation, Approve in the canvas head, what Studio decided at the top of the brief
    await expect(approval(page)).toBeVisible({ timeout: 20_000 });
    await expect(readyLine(page)).toBeVisible();
    await expect(page.locator('.k-approval:not([data-state="done"])')).toHaveCount(0);   // no brief card in the conversation
    await expect(page.locator('.s-brief-decided li').first()).toHaveText('Sign-in: staff are invited by the operations manager; patients book without an account');
    const p = await project(request);
    expect([p.interview, p.briefReady]).toEqual(['done', true]);
    const now = await rules(request);
    expect(now).toContain('A missed appointment adds £20 to the patient’s next invoice');   // the person's answer, in place of Studio's pick
    expect(now).not.toContain('A missed appointment texts the patient open times that week');
    // approved and built in one run: the Build view
    await approval(page).click();
    await expect(page).toHaveURL(/view=build/);
    await expect.poll(async () => (await project(request)).status).toMatch(/^(SPECCING|BUILDING)$/);
  });

  test('Let Studio decide sends at once with no answers: the brief keeps Studio’s picks and the interview ends', async ({ page, request }) => {
    await harbour(request);
    const before = await rules(request);
    await open(page);
    await tiles(page).nth(2).click();   // chosen, then left to Studio after all
    await expect(tabs(page).nth(1)).toHaveAttribute('data-s', 'now');
    const posted = page.waitForRequest((r) => r.method() === 'POST' && ANSWERS.test(r.url()));
    await button(page, /^Let Studio decide$/).click();
    expect((await posted).postDataJSON()).toEqual({ questionsId: expect.any(String), answers: [], note: '' });
    await expect(approval(page)).toBeVisible({ timeout: 20_000 });
    await expect(thread(page).locator('.k-answeredround__row').filter({ hasText: 'Studio’s pick' })).toHaveCount(3);
    await expect(thread(page).locator('.k-answeredround__line')).toContainText('3 questions, left to Studio');
    expect(await rules(request)).toEqual(before);
  });

  test('a follow-up round: the first round’s answers open something new, so Studio writes the plan and asks a short second round, named so, whose summary lists the first answers too; then it always ends, and the plan’s line counts the follow-up', async ({ page, request }) => {
    test.setTimeout(60_000);
    await harbour(request, { followUp: true });
    await open(page);
    const words = plan(page).locator('.k-planline__words');
    await expect(words).toHaveText(/^Step 2 of 4\s*·\s*Answer 3 questions$/);   // no follow-up step before one exists
    await button(page, /^Let Studio decide$/).click();
    // the follow-up: its own box, named as one, two questions with Studio's picks chosen
    const follow = page.locator('.s-dock').getByRole('region', { name: 'A few follow-up questions', exact: true });
    await expect(follow).toBeVisible({ timeout: 20_000 });
    await expect(follow.locator('.k-batch__now')).toHaveText('Follow-up 1 of 2 · Sign-in');
    expect(await follow.locator('.k-batch__step').evaluateAll((els) => els.map((e) => e.getAttribute('title')))).toEqual(['Sign-in', 'The look']);
    await expect(follow.locator('.k-batch__step').first()).toHaveAttribute('data-mark', 'studio');
    await expect(words).toHaveText(/^Step 4 of 5\s*·\s*Answer 2 more questions$/);
    await expect(approval(page)).toHaveCount(0);   // not yet: the follow-up waits
    expect((await project(request)).interview).toBe('asking');
    // the summary: the first round's answers above, read only, then this round's
    for (let k = 0; k < 2; k++) await follow.getByRole('button', { name: /^Next/ }).click();
    await expect(follow.locator('.k-batch__earlier')).toBeVisible();
    await expect(follow.locator('.k-batch__review[data-earlier] .k-batch__row')).toHaveCount(3);
    await expect(follow.locator('.k-batch__review:not([data-earlier]) .k-batch__row')).toHaveCount(2);
    await follow.locator('.k-batch__review:not([data-earlier]) .k-batch__edit').first().click();   // back to Sign-in, to change it
    await follow.locator('.k-batch__opt').nth(1).click();   // The team invites them
    await expect(follow.locator('.k-batch__now')).toHaveText('Follow-up 2 of 2 · The look');
    await follow.getByRole('button', { name: /^Next/ }).click();
    const posted = page.waitForRequest((r) => r.method() === 'POST' && ANSWERS.test(r.url()));
    await follow.getByRole('button', { name: /Send answers/ }).click();
    const body = (await posted).postDataJSON() as { questionsId: string; answers: { id: string; selected: string[] }[] };
    expect(body.answers).toEqual([expect.objectContaining({ id: 'signIn', selected: ['The team invites them'] })]);
    // the follow-up's answers always end it: Approve in the canvas head, the line at Ready to approve
    await expect(approval(page)).toBeVisible({ timeout: 20_000 });
    await expect(words).toHaveText(/^Step 5 of 5\s*·\s*Ready to approve$/);
    const p = await project(request);
    expect([p.interview, p.briefReady]).toEqual(['done', true]);
    expect((await messages(request)).map((m) => m.form?.kind ?? null)).toEqual([null, 'questions', 'answers', 'questions', 'answers', 'done']);
    // no third round, whatever is sent: the API caps it (MAX_ROUNDS)
    await expect(page.locator('.s-dock .k-batch')).toHaveCount(0);
  });

  test('keys: a digit picks on a pick-one and the box moves on; ↵ is Next; ⌘↵ sends from anywhere in the box; a digit typed in the Other box is a digit', async ({ page, request }) => {
    await harbour(request);
    await open(page);
    await expect(card(page)).toBeVisible();
    await page.keyboard.press('3');
    await expect(tabs(page).nth(1)).toHaveAttribute('data-s', 'now');
    await goTo(page, 0);
    await expect(tiles(page).nth(2)).toHaveAttribute('data-on', '');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());   // (↵ on a button is the button's own)
    await page.keyboard.press('Enter');   // a pick-one's ↵ is Next
    await expect(tabs(page).nth(1)).toHaveAttribute('data-s', 'now');
    await (await openOther(page)).fill('');
    await other(page).pressSequentially('2 slots back to back');
    await expect(other(page)).toHaveValue('2 slots back to back');
    await expect(tabs(page).nth(1)).toHaveAttribute('data-s', 'now');   // typing is typing: nothing picked, nothing moved
    const posted = page.waitForRequest((r) => r.method() === 'POST' && ANSWERS.test(r.url()));
    await page.keyboard.press('ControlOrMeta+Enter');
    const body = (await posted).postDataJSON() as { answers: { id: string }[] };
    expect(body.answers).toEqual([{ id: 'missed', selected: ['Flag them after two'], other: '' }, { id: 'length', selected: [], other: '2 slots back to back' }]);
    await expect(approval(page)).toBeVisible({ timeout: 20_000 });
  });

  test('the real run’s idea is complete: nothing is asked, Studio writes the whole brief and names it, and the interview lands on Approve', async ({ page, request }) => {
    test.setTimeout(120_000);
    const { slug } = await newProject(request, IDEA);   // read at the real interviewer's pace: the film of a whole brief is what it is for
    const asked = watch(page, /\/answers$/, 'POST');
    await page.goto(`/p/${slug}`);
    await expect(thought(page)).toBeVisible();
    await expect(said(page).first()).toContainText('That says everything I need', { timeout: 20_000 });
    await expect(approval(page)).toBeVisible({ timeout: 90_000 });
    await expect(card(page)).toHaveCount(0);
    await expect(readyLine(page)).toBeVisible();
    await expect(page.locator('.s-convo .s-head__title')).toHaveText('Pawtrim');
    const p = await project(request, slug);
    expect([p.interview, p.briefReady, p.name]).toEqual(['done', true, 'Pawtrim']);
    expect((await messages(request, slug)).map((m) => m.form?.kind ?? null)).toEqual([null, 'done']);
    expect(asked).toEqual([]);
  });

  test('while the round waits the composer’s words go into the open question’s Other box, or the note on the summary; Approve is held, and Approve and words sent to the conversation are refused in the server’s words', async ({ page, request }) => {
    await harbour(request);
    await open(page);
    await expect(card(page)).toBeVisible();
    await expect(input(page)).toHaveAttribute('placeholder', 'Type your own answer to “Missed visits”');
    await input(page).fill('Text them, never call');
    await input(page).press('Enter');
    await expect(other(page)).toHaveValue('Text them, never call');
    await expect(input(page)).toHaveValue('');
    await expect(tabs(page).first()).toHaveAttribute('data-mark', 'yours');
    await goTo(page, 'review');
    await expect(input(page)).toHaveAttribute('placeholder', 'Anything else Studio should know?');
    await input(page).fill('We open at 8 on Saturdays');
    await input(page).press('Enter');
    await expect(note(page)).toHaveValue('We open at 8 on Saturdays');
    await expect(card(page).locator('.k-batch__row').first().locator('.k-batch__rowa')).toHaveText('Text them, never call');
    // the server: Approve and words to the conversation wait for the answers
    const approve = await request.post(`${MOCK}/projects/harbour/brief/approve`);
    expect([approve.status(), (await approve.json()).message]).toEqual([409, ASKING]);
    const words = await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Add a waiting list' } });
    expect([words.status(), (await words.json()).message]).toEqual([409, ASKING]);
    await expect(approval(page)).toHaveCount(0);
    await expect(page.locator('.s-brief-approve[data-held]')).toHaveCount(0);   // the brief is not ready while the round waits: no Approve at all
    // the draft is this browser's: a reload keeps it
    await page.reload();
    await expect(card(page)).toBeVisible();
    await goTo(page, 0);
    await expect(other(page)).toHaveValue('Text them, never call');
  });

  test('once the interview is done the person’s words are a change: Studio reads them, writes the brief, replies under them, and Approve stays; nothing is asked', async ({ page, request }) => {
    await harbour(request, { interview: 'done' });
    await open(page);
    await expect(approval(page)).toBeVisible();
    await expect(input(page)).toHaveAttribute('placeholder', 'Tell me what to change');
    const before = (await messages(request)).length;
    const words = 'Patients can bring a friend to their appointment';
    await input(page).fill(words);
    await input(page).press('Enter');
    await expect(thread(page).locator('.k-msg--you').filter({ hasText: words })).toHaveCount(1);
    await expect(said(page).filter({ hasText: `Rule: ${words}` })).toBeVisible({ timeout: 15_000 });   // Studio's reply: what changed, in a plain line
    await expect(thread(page).locator('.k-msg--you').filter({ hasText: words })).toHaveCount(1);   // once, when the run is over and the conversation is read again
    await expect(approval(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await expect(input(page)).toHaveValue('');
    const after = await messages(request);
    expect(after.length).toBe(before + 2);
    expect(after.slice(-2).map((m) => [m.role, m.text])).toEqual([['PERSON', words], ['STUDIO', `Done.\nRule: ${words}`]]);
    expect(await rules(request)).toContain(words);
    expect((await project(request)).interview).toBe('done');
  });

  test('a change the server could not make says its own sentence, and the words are back in the composer', async ({ page, request }) => {
    await harbour(request, { interview: 'done' });
    const sentence = 'Studio’s key for Claude was refused. Check it in Settings.';
    // the stub's server says why and never keeps the words (the mock's conversation never holds them), so they come back. Words a server kept (it keeps them
    // before its run, then the run fails) stay in the conversation instead, and are not given back: sent again, they would be there twice
    await page.route(/\/projects\/harbour\/messages$/, (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ type: 'error', message: sentence })}\n\n` }) : route.fallback()));
    await open(page);
    await input(page).fill('Add a waiting list');
    await input(page).press('Enter');
    await expect(toasts(page)).toHaveText(sentence);
    await expect(input(page)).toHaveValue('Add a waiting list');
    await expect(approval(page)).toBeVisible();
  });

  test('a page that loads in the middle of a read follows it from its start, and a second tab sees the same round; answers, words and Approve sent meanwhile are refused', async ({ page, context, request }) => {
    test.setTimeout(90_000);
    await context.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
    await harbour(request, { interview: 'reading', pace: 'real' });
    await open(page);
    await expect(thought(page)).toBeVisible();
    await expect(said(page).first()).toContainText('Six physiotherapy clinics', { timeout: 15_000 });
    const second = await context.newPage();
    const joined = watch(second, EVENTS), posts = watch(second, /\/api\/mock\//, 'POST');
    await second.goto('/p/harbour');
    await expect(thought(second)).toBeVisible();
    await expect(said(second).first()).toContainText('Six physiotherapy clinics');   // the read-back, from the start of the run
    await expect(card(second)).toHaveCount(0);
    // the server refuses what would land in a read that is under way
    const answers = await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: 'none', answers: [] } });
    expect([answers.status(), (await answers.json()).message]).toEqual([409, BUSY]);
    const words = await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Add a waiting list' } });
    expect(words.status()).toBe(409);
    expect((await request.post(`${MOCK}/projects/harbour/brief/approve`)).status()).toBe(409);
    // the same round, in both
    await expect(card(page)).toBeVisible({ timeout: 40_000 });
    await expect(card(second)).toBeVisible({ timeout: 10_000 });
    expect(await headers(second)).toEqual(['Missed visits', 'First visit', 'Who hears']);
    expect(joined, 'the second tab followed the read once').toHaveLength(1);
    expect(posts).toEqual([]);
    await second.close();
  });

  test('a reload in the middle of a read replays it: the read-back comes back, and the round arrives once', async ({ page, request }) => {
    test.setTimeout(90_000);
    await harbour(request, { interview: 'reading', pace: 'real' });
    await open(page);
    await expect(said(page).first()).toContainText('Six physiotherapy clinics', { timeout: 20_000 });
    const first = (await said(page).first().textContent())!.trim();
    expect(first.length).toBeGreaterThan(20);
    const sent = watch(page, /\/api\/mock\//, 'POST');
    await page.reload();
    await expect(thought(page)).toBeVisible({ timeout: 30_000 });
    await expect(said(page).first()).toContainText(first);   // the read-back, told again from the start of the run
    await page.evaluate(() => { const w = window as unknown as { __cards: number }; w.__cards = 0; const box = 'section[aria-label="Studio’s questions"]'; new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n instanceof Element && (n.matches(box) || n.querySelector?.(box))) w.__cards++; }).observe(document.body, { childList: true, subtree: true }); });
    await expect(card(page)).toBeVisible({ timeout: 40_000 });
    await page.waitForTimeout(2000);
    await expect(card(page)).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as { __cards: number }).__cards)).toBeLessThanOrEqual(1);
    expect(sent, 'a reload sends nothing').toEqual([]);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('a read that stopped says why beside Try again; Try again reads again, to the round', async ({ page, request }) => {
    await harbour(request, { interview: 'stalled' });
    expect((await project(request)).interviewError).toBe(SLOW);
    await open(page);
    const notice = thread(page).locator('.k-notice--danger');
    await expect(notice).toContainText(SLOW);
    await notice.getByRole('button', { name: 'Try again' }).click();
    await expect(thought(page)).toBeVisible();
    await expect(card(page)).toBeVisible({ timeout: 20_000 });
    await expect(notice).toHaveCount(0);
    expect((await project(request)).interviewError).toBeNull();
    expect((await request.post(`${MOCK}/projects/harbour/interview/retry`)).status()).toBe(409);   // nothing waits to be tried again
  });

  test('a read that fails while the page follows it ends on the stalled notice, in the server’s words, with no toast', async ({ page, request }) => {
    test.setTimeout(60_000);
    await harbour(request, { interview: 'reading', fail: true, pace: 'real' });
    await open(page);
    await expect(thought(page)).toBeVisible();
    await expect(thread(page).locator('.k-notice--danger')).toContainText(SLOW, { timeout: 40_000 });
    await expect(thread(page).locator('.k-notice--danger').getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(toasts(page)).toHaveCount(0);
    const p = await project(request);
    expect([p.interview, p.interviewError]).toEqual(['stalled', SLOW]);
  });

  test('an interview from before plan mode waits for Finish the brief, which wraps it up in one read', async ({ page, request }) => {
    try {
      expect((await project(request, 'fieldnote')).interview).toBe('legacy');
      await open(page, '/p/fieldnote');
      const notice = thread(page).locator('.k-notice');
      await expect(notice).toContainText('Studio now reads everything at once and asks at most one set of questions.');
      await expect(thread(page).locator('.k-msg__done').first()).toContainText(/\d+ answers?/);   // its questions and answers, folded where they were
      await notice.getByRole('button', { name: 'Finish the brief' }).click();
      await expect(approval(page)).toBeVisible({ timeout: 20_000 });
      await expect(card(page)).toHaveCount(0);   // there is one round at most, and an older interview has had its questions
      expect((await project(request, 'fieldnote')).interview).toBe('done');
    } finally {
      await page.goto('about:blank');
      await request.post(`${MOCK}/_scenario`, { data: { reset: true } });   // the read is in the mock's copy of Fieldnote: every project back as the seed has it
    }
  });

  test('a stream cut under the page’s own words while Studio reads them is no failure: the page follows the read to its round, with no toast', async ({ page, request }) => {
    await harbour(request, { interview: 'stalled' });
    const cut = await held([{ type: 'interview.thinking', text: 'Reading what you want to build' }], [], { drop: true });
    try {
      await page.route(/\/projects\/harbour\/messages$/, (route) => (route.request().method() === 'POST' ? route.continue({ url: cut.url }) : route.fallback()));
      await open(page);
      await expect(input(page)).toHaveAttribute('placeholder', 'Add more, then Studio tries again');
      await input(page).fill('We also do sports massage');
      await input(page).press('Enter');
      await expect(thought(page)).toHaveText('Reading what you want to build');
      // the server was reading all along (what the page held was only its stream)
      expect((await request.post(`${MOCK}/projects/harbour/interview/retry`)).ok()).toBe(true);
      cut.release();   // the socket is cut here
      await expect(card(page)).toBeVisible({ timeout: 20_000 });
      await expect(toasts(page)).toHaveCount(0);
      expect(cut.bodies).toEqual([{ text: 'We also do sports massage' }]);
    } finally {
      await cut.close();
    }
  });

  test('while Studio reads, the character is the film’s: it works on the canvas and says the film’s lines; once the round is there and the film is at rest it is not working', async ({ page, request }) => {
    test.setTimeout(90_000);
    await harbour(request, { interview: 'reading', pace: 'real' });
    await watchSays(page);
    await open(page);
    await expect.poll(() => mood(page), { timeout: 10_000 }).toBe('working');
    await expect.poll(() => standing(page), { timeout: 20_000 }).toBe('canvas');
    await expect.poll(() => says(page), { timeout: 30_000 }).toContain('Meet Harbour Clinics');
    await expect(card(page)).toBeVisible({ timeout: 40_000 });
    await expect.poll(() => mood(page), { timeout: 30_000 }).not.toBe('working');
  });
});
