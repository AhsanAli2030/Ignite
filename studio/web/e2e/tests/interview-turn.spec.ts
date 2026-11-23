import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, held, drained, SIGNED_IN } from '../fixtures';

/**
 * The interview turn on the workspace page (specs 2026-11-12-interview-turn-design and 2026-11-20-interview-v3-design), against the mock at the real interviewer's pace (`_scenario` with `pace`,
 * real-shape.ts): what the rail says while Studio reads (the thought line, a row for each piece it writes), the question in its pieces and the control that fits it, what was said staying
 * in sight as the trail's chips, what the character does and says, a page that joins a run it did not start (a new project's opening, a second tab), the 409, a stream that drops while Studio
 * thinks, and the server's own error sentence. Each test puts Harbour back at the start of its scripted interview first (interview-script.ts): six questions, one of each kind of control
 * (a choice, a number, several, a yes or no, a scale, the person's own words); its first, "when a patient misses an appointment", brings "how long is a first appointment".
 */
const MOCK = '/api/mock/studio';
const MESSAGES = /\/api\/mock\/studio\/projects\/harbour\/messages$/;
const BUSY = 'Studio is still reading your last answer.';
const PROJECT = /\/api\/mock\/studio\/projects\/harbour$/;
const EVENTS = /\/interview\/events$/;
const thread = (page: Page) => page.locator('.s-thread');
/** The open question: its title and its control. (While Studio reads an answer `.k-ask` holds the thought line and the made rows, with no title.) */
const question = (page: Page) => thread(page).locator('.k-ask').filter({ has: page.locator('.k-ask__q') });
const title = (page: Page) => thread(page).locator('.k-ask__q');
const tiles = (page: Page) => question(page).locator('.k-tile');
const decide = (page: Page) => question(page).locator('.k-ask__decide');
/** Studio's thought line while it reads an answer. */
const task = (page: Page) => thread(page).locator('.k-ask__think');
/** The trail: a chip for each answer so far. */
const chips = (page: Page) => thread(page).locator('.k-trail__chip');
/** The rows of what an answer became, as the pieces are written. */
const pieceRows = (page: Page) => thread(page).locator('.k-made__row');
/** An answer is possible: the question has a control that is not locked (tiles, the dial's send, starters). */
const answerable = (page: Page) => expect(question(page).locator('.k-tile, .k-answer-send, .k-starter').first()).toBeEnabled();
const input = (page: Page) => page.locator('.k-composer__input');
/** Cinder's tag (Kiln's once it lands there, the page's own until then). */
const tag = (page: Page) => page.locator('.s-says, [data-cinder-says]');
/** What Cinder's tag has said since the page loaded, in order (`watchSays` first): one line replaces another as it is said, so a check of what it says now can miss one that came and went. */
const says = (page: Page) => page.evaluate(() => (window as unknown as { __says: string[] }).__says);
const watchSays = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __says: string[] };
  w.__says = [];
  setInterval(() => { const t = document.querySelector('.s-says, [data-cinder-says]')?.textContent; if (t && w.__says.at(-1) !== t) w.__says.push(t); }, 50);
});
const mood = (page: Page) => page.evaluate(() => window.Kiln.cinder.live().state().mood);
/** What the scripted Harbour asks after its first question (a number); the streams some tests hold open say a question of their own, `HELD_Q`. */
const NEXT = 'How long is a first appointment?';
const HELD_Q = 'What does it pass through before it is done?';
const FIRST = 'When a patient misses an appointment, what should happen?';
const NOTIFY = 'Who should hear when an appointment changes?';
/** Where the character is: on the composer (or the folded conversation's rail), on the slot of the wait, or on something else (a piece of the map). */
const standing = (page: Page) => page.evaluate(() => {
  const at = window.Kiln.cinder.live().state().perch as HTMLElement | null;
  return !at ? null : at.matches('.k-composer, .k-rail__foot') ? 'home' : at.matches('.k-made') ? 'slot' : 'elsewhere';
});

async function harbour(request: APIRequestContext, pace?: 'real' | 'slow') {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', pace }, maxRetries: 3 })).ok()).toBe(true);   // (the server closes a connection that has been idle for five seconds: a request on it is sent again)
}
/** A new project (an app) for the test: it is put away when the test ends, so the other specs find the projects as the seed has them. */
const made: string[] = [];
async function newProject(request: APIRequestContext, line: string, pace?: 'real' | 'slow') {
  const res = await request.post(`${MOCK}/projects`, { data: { line, pace } });
  expect(res.status()).toBe(201);
  const project = (await res.json()) as { slug: string; thinking?: boolean };
  made.push(project.slug);
  return project;
}
async function open(page: Page, path = '/p/harbour') {
  await page.goto(path);
  await expect(question(page).or(task(page))).toBeVisible();
  await expect(page.locator('.s-brief-doc [data-line]').first()).toBeVisible();   // the brief is there: a turn applies what Studio writes to it as it comes, and has nothing to apply it to before
  await page.evaluate(() => document.fonts.ready);
}
const MESSAGES_URL = `${MOCK}/projects/harbour/messages`;
/** Answers Harbour's first `n` scripted questions with "Decide for me" through the API (the mock reads each as the script's own default), so the page opens on the one after. */
async function reach(request: APIRequestContext, n: number) {
  for (let i = 0; i < n; i++) expect((await request.post(MESSAGES_URL, { data: { text: 'Decide for me' }, maxRetries: 3 })).ok()).toBe(true);
}
/** The id of the question that is open: what a pick says it is a pick of. */
const openId = async (request: APIRequestContext) => ((await (await request.get(MESSAGES_URL, { maxRetries: 3 })).json()) as { id: string }[]).at(-1)!.id;
/** What `act` sends Studio as the answer (the body of the POST), once the turn it starts has ended. */
async function sends(page: Page, act: () => Promise<unknown>) {
  const posted = page.waitForRequest((r) => r.method() === 'POST' && MESSAGES.test(r.url()));
  await act();
  const body = (await posted).postDataJSON() as Record<string, unknown>;
  await drained(page);   // the turn is read to its end: the next question is there, and nothing of it reaches the next test
  return body;
}

test.describe('the interview turn', () => {
  test.afterEach(async ({ page, request }) => {
    await page.goto('about:blank');
    await page.unrouteAll({ behavior: 'ignoreErrors' });   // a route still fetching when the test ends is not the test's failure
    for (const slug of made.splice(0)) await request.post(`${MOCK}/_scenario`, { data: { slug, forget: true }, maxRetries: 3 });
  });

  test('a turn never shows a caret alone: from the pick to the next question there is always the question stepping back, a thought or the next question', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    await expect(title(page)).toHaveText(FIRST);
    // sampled in the page, every 200 ms, from the moment of the pick until the next question is there
    const sampled = page.evaluate(() => new Promise<{ think: string; ask: boolean }[]>((resolve) => {
      const out: { think: string; ask: boolean }[] = [];
      const t = setInterval(() => {
        const th = document.querySelector('.s-thread');
        const ask = th?.querySelector('.k-ask__q')?.textContent ?? '';
        out.push({ think: th?.querySelector('.k-ask__think')?.textContent?.trim() ?? '', ask: !!ask });
        if (ask.startsWith('How long is a first appointment')) { clearInterval(t); resolve(out); }
      }, 200);
    }));
    await page.keyboard.press('1');
    const samples = await sampled;
    expect(samples.length).toBeGreaterThan(20);   // a wait of seconds, not a blink
    const alone = samples.filter((s) => !s.think && !s.ask);
    expect(alone, 'samples that showed no words at all').toEqual([]);
    expect(samples.some((s) => s.think)).toBe(true);
  });

  test('the conversation’s head: the project’s name as its title, and a chip for each role in the Brief’s order and the role’s colour on the canvas; a chip held lights its role', async ({ page, request }) => {
    await harbour(request);
    await open(page);
    const head = page.locator('.s-convo .s-head');
    await expect(head.locator('.s-head__title')).toHaveText('Harbour Clinics');
    const roles = head.locator('.s-head__role');
    await expect(roles).toHaveText(['Patient', 'Front desk', 'Physio', 'Operations manager']);
    const css = (v: string) => page.evaluate((x) => { const i = document.createElement('i'); i.style.color = x; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; }, v);
    for (let i = 0; i < 4; i++) {
      await expect(roles.nth(i)).toHaveCSS('background-color', await css(`var(--role-${i + 1}-chip)`));
      await expect(roles.nth(i)).toHaveCSS('color', await css(`var(--role-${i + 1}-chip-ink)`));
    }
    await page.evaluate(() => {
      const w = window as unknown as { __focus: (string | null)[] };
      w.__focus = [];
      window.addEventListener('studio:role-focus', (e) => w.__focus.push((e as CustomEvent<{ role: string | null }>).detail.role));
    });
    await roles.nth(1).hover();
    await page.mouse.move(0, 0);
    expect(await page.evaluate(() => (window as unknown as { __focus: (string | null)[] }).__focus)).toEqual(['FRONT_DESK', null]);
  });

  test('a real-shaped question is a short title with its words in the room’s colour, tiles with second lines and a quiet "Decide for me" last; a yes or no is two tiles with the lead above', async ({ page, request }) => {
    await harbour(request);
    await open(page);
    // the first question: a choice with details, and the words it is about
    await expect(title(page)).toHaveText(FIRST);
    await expect(title(page).locator('em')).toHaveText('misses an appointment');
    const h = (await title(page).boundingBox())!.height, line = parseFloat(await title(page).evaluate((el) => getComputedStyle(el).lineHeight));
    expect((await thread(page).boundingBox())!.width).toBeLessThanOrEqual(420);
    expect(Math.round(h / line)).toBeLessThanOrEqual(3);
    await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Ask them to rebook', 'Charge a £20 fee', 'Flag them after two']);
    await expect(tiles(page).locator('.k-tile__d')).toHaveText(['They get open times that week', 'Added to their next invoice']);
    await expect(tiles(page).nth(2).locator('.k-tile__d')).toHaveCount(0);
    await expect(tiles(page).locator('.k-tile__k')).toHaveText(['1', '2', '3']);
    await expect(decide(page)).toContainText('Decide for me');
    expect((await decide(page).boundingBox())!.y).toBeGreaterThan((await tiles(page).last().boundingBox())!.y);   // last, after the answers
    await expect(decide(page)).toHaveCSS('box-shadow', 'none');   // no box until it is pointed at
    await expect(decide(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(tiles(page).first()).not.toHaveCSS('box-shadow', 'none');
    // the fourth: a yes or no, with a line before the question, and no "Decide for me" (Studio's own pick is the answer it shows)
    await reach(request, 3);
    await page.reload();
    await expect(title(page)).toHaveText('Is that the right first screen?');
    await expect(thread(page).locator('.k-ask__lead')).toHaveText('I’d start physios on My day: today’s patients, in order.');
    await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Yes', 'No']);
    await expect(tiles(page).locator('.k-tile__d')).toHaveText(['Today’s patients, in order', 'Ask me what instead']);
    await expect(decide(page)).toHaveCount(0);
    const [yes, no] = [await tiles(page).first().boundingBox(), await tiles(page).last().boundingBox()];
    expect(Math.abs(yes!.y - no!.y)).toBeLessThan(2);   // side by side
    expect(no!.x).toBeGreaterThan(yes!.x + yes!.width - 1);
  });

  test('what was said stays in sight: after four answers there are four chips and the idea, and no fold', async ({ page, request }) => {
    // a new project at the script's short pace (what is under test is the thread, not the wait): Harbour has too few questions left for four
    const { slug } = await newProject(request, 'Bookings for dog groomers');
    await page.goto(`/p/${slug}`);
    await expect(question(page)).toBeVisible();
    await expect(chips(page)).toHaveCount(0);
    let asked = await title(page).textContent();
    const first = asked;
    for (let n = 1; n <= 4; n++) {
      await tiles(page).first().click();   // the moment the question is there: its run is over once it has been said
      await expect(chips(page)).toHaveCount(n);
      await expect(title(page)).not.toHaveText(asked!, { timeout: 10_000 });   // the next question, not the one that stepped back
      asked = await title(page).textContent();
    }
    await expect(chips(page)).toHaveCount(4);
    await expect(thread(page).locator('.k-trail__first')).toContainText('Bookings for dog groomers');
    await expect(thread(page).locator('.k-msg__done', { hasText: /answers?$/ })).toHaveCount(0);
    await expect(chips(page).first()).toBeVisible();
    await expect(chips(page).last()).toBeVisible();
    // each chip is what was answered, and the question it answered is its tooltip
    await expect(chips(page).first()).toHaveAttribute('data-tip', first!);
  });

  test('the wait lists a row for each piece Studio writes, hot as it lands and then cool, and the rest as "+N more"; the newest chip is hot meanwhile', async ({ page, request }) => {
    await harbour(request);
    // one stream held open: a thought and six pieces written, then the question
    const pieces = Array.from({ length: 6 }, (_, i) => ({ type: 'brief.patch', path: 'rules.-', value: { text: `Rule number ${i + 1}`, kind: 'validation' } }));
    const server = await held([{ type: 'interview.thinking', text: 'A missed slot can go to someone else' }, ...pieces],
      [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: HELD_Q, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      await expect(chips(page)).toHaveCount(6);
      await page.keyboard.press('1');
      await expect(chips(page)).toHaveCount(7);
      await expect(chips(page).last()).toHaveAttribute('data-hot', '');   // Studio is reading it
      await expect(chips(page).first()).not.toHaveAttribute('data-hot', '');
      await expect(pieceRows(page)).toHaveCount(4);   // a row for each piece, to four
      await expect(pieceRows(page).first()).toContainText('Rule number 1');
      await expect(pieceRows(page).first()).toContainText('Rule');   // what kind of piece it is
      await expect(thread(page).locator('.k-made__more')).toHaveText('+2 more');
      await expect(pieceRows(page).first()).toHaveAttribute('data-cool', '', { timeout: 6000 });   // hot as it lands, then cool
      server.release();
      await expect(title(page)).toHaveText(HELD_Q);
      await expect(pieceRows(page)).toHaveCount(0);   // the rows were the wait's: the question is here
    } finally {
      await server.close();
    }
  });

  test('the newest chip is hot while Studio reads it; once the question is here it is cool and keeps how many pieces the answer became', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    await expect(chips(page)).toHaveCount(6);
    await expect(chips(page).locator('.k-trail__n')).toHaveCount(0);   // a page that did not read the turns knows no counts
    await page.keyboard.press('1');   // "Ask them to rebook": a rule and a notice, and what it changes in the appointment's workflow (a step, the move to it, a move from it too: a row each)
    await expect(chips(page)).toHaveCount(7);
    await expect(chips(page).last()).toHaveAttribute('data-hot', '');
    await expect(chips(page).last()).toContainText('Ask them to rebook');
    await expect(title(page)).toHaveText(NEXT, { timeout: 20_000 });
    await expect(chips(page).last()).not.toHaveAttribute('data-hot', '');
    await expect(chips(page).last().locator('.k-trail__n')).toHaveText('5');
    await expect(chips(page).last()).toHaveAttribute('aria-label', 'Ask them to rebook, 5 pieces. When a patient misses an appointment, what should happen?');
    await expect(chips(page).last()).toHaveAttribute('data-tip', FIRST);   // the question it answered
    await expect(chips(page).first().locator('.k-trail__n')).toHaveCount(0);
  });

  test('with a question open the character is at home on the composer; while Studio reads it stands on the slot of the wait, and it is home again when the next question is asked', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    await expect.poll(() => standing(page)).toBe('home');
    await page.keyboard.press('1');
    await expect(task(page)).toBeVisible();
    await expect(page.locator('.k-made')).toBeVisible();   // the slot: where the first piece will land, and what the character stands on
    await expect.poll(() => standing(page), { timeout: 10_000 }).toBe('slot');
    await expect(title(page)).toHaveText(NEXT, { timeout: 20_000 });
    await expect.poll(() => standing(page), { timeout: 8000 }).toBe('home');
  });

  test('Cinder works through the wait and says Studio’s note once it has landed', async ({ page, request }) => {
    await harbour(request, 'real');
    await watchSays(page);
    await open(page);
    await expect.poll(() => mood(page)).toBe('listening');
    await page.keyboard.press('1');
    const t0 = Date.now();
    for (const at of [1000, 3000, 5000]) {
      await page.waitForTimeout(Math.max(0, t0 + at - Date.now()));
      expect(await mood(page), `Cinder at ${at / 1000} s`).toBe('working');
    }
    await expect.poll(() => says(page), { timeout: 15_000 }).toContain('They get open times that week');   // Studio's note of the answer, at the piece it landed on or where Cinder is
    await expect(title(page)).toHaveText(NEXT, { timeout: 15_000 });
    await expect.poll(() => mood(page)).toBe('listening');
  });

  test('with no note from Studio, Cinder says the plain fact: Updated', async ({ page, request }) => {
    await harbour(request);
    // Studio renames a screen and says nothing of it, and the stream is held there: what Cinder says is what the page knows
    const server = await held([
      { type: 'interview.thinking', text: 'The front desk starts before the first patient' },
      { type: 'brief.patch', path: 'screens.0.title', value: 'Today’s list' },
    ], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: HELD_Q, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await watchSays(page);
      await open(page);
      await page.keyboard.press('1');
      await expect.poll(() => says(page), { timeout: 15_000 }).toContain('Updated');
      expect(await says(page)).not.toContain('Noted as a rule');
    } finally {
      await server.close();
    }
  });

  test('a page that loads in the middle of a turn follows it: the thought, no answerable question, then the same next question; an answer sent meanwhile is refused', async ({ page, context, request }) => {
    await context.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
    await harbour(request, 'real');
    await open(page);
    await page.keyboard.press('1');
    await expect(task(page)).toBeVisible();
    await page.waitForTimeout(2000);

    const second = await context.newPage();
    const posts: string[] = [], joined: string[] = [];
    second.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); if (EVENTS.test(r.url())) joined.push(r.url()); });
    await second.goto('/p/harbour');
    await expect(task(second)).toHaveText(/\S/);   // Studio's thought, from the start of the run
    await expect(question(second)).toHaveCount(0);   // nothing to answer while Studio is reading
    await expect(chips(second)).toHaveCount(7);   // the answer given in the other tab is in sight
    await second.keyboard.press('1');   // the answer keys do nothing meanwhile
    await second.waitForTimeout(300);
    expect(posts).toEqual([]);

    // the server refuses an answer while a run is under way (409), and the page the same, in the server's words, with the person's words back in the composer
    const refused = await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Another answer' } });
    expect(refused.status()).toBe(409);
    expect(await refused.json()).toEqual({ message: BUSY });
    expect((await request.post(`${MOCK}/projects/harbour/brief/edits`, { data: { text: 'Another change' } })).status()).toBe(409);
    await input(second).fill('Text them a new time');
    await input(second).press('Enter');
    await expect(second.locator('.k-toast')).toHaveText(BUSY);
    await expect(input(second)).toHaveValue('Text them a new time');
    expect(posts).toEqual([]);
    await expect(task(second)).toBeVisible();   // what it is following goes on

    // the same next question, in both
    await expect(title(second)).toHaveText(NEXT, { timeout: 20_000 });
    await expect(title(page)).toHaveText(NEXT, { timeout: 20_000 });
    await answerable(second);
    await expect(task(second)).toHaveCount(0);
    await expect(chips(second)).toHaveCount(7);
    expect(joined).toHaveLength(1);   // it opened the run's events once, in the development server too (React's strict mode runs the page's effects twice there), and did not poll
    // the page that read the turn as its own keeps how many pieces the answer became
    await expect(chips(page).last().locator('.k-trail__n')).toHaveText('5');
  });

  test('approving the brief while Studio reads is refused in its own words, the run still lands, and once it is over the brief is approved and built in one run', async ({ page, request }) => {
    // the whole interview is answered and the brief is ready (the scripted six hold it back until the last): a run of Studio's is under way when the card is pressed
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: true, pace: 'real' } })).ok()).toBe(true);
    await page.goto('/p/harbour');
    const approve = thread(page).getByRole('button', { name: /Approve and build/ });
    await expect(approve).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    const after = await (await request.get(`${MOCK}/projects/harbour/messages`)).json() as unknown[];
    const turn = request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Charge a £20 fee' } });   // a run the page did not start; it takes the seconds below
    await expect(task(page)).toBeVisible();   // the page follows it: Studio is reading
    const refused = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/projects/harbour/brief/approve'));
    await approve.click();
    expect((await refused).status()).toBe(409);
    await expect(page.locator('.k-toast')).toHaveText('Studio is still reading your last answer. Approve the brief once it has asked its next question.');
    // the run is read and its words asked, as if nothing had been pressed
    expect((await turn).ok()).toBe(true);
    await expect.poll(async () => ((await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as unknown[]).length, { timeout: 30_000 }).toBeGreaterThan(after.length + 1);
    await expect(task(page)).toHaveCount(0, { timeout: 10_000 });
    let p = await (await request.get(`${MOCK}/projects/harbour`)).json() as { status: string; briefApproved: boolean; briefVersion: number };
    expect([p.status, p.briefApproved]).toEqual(['DRAFTING', false]);
    // now it is approved: the brief as the run left it, one version, and its plan is made
    await expect(approve).toBeVisible();
    await approve.click();
    await expect.poll(async () => (p = await (await request.get(`${MOCK}/projects/harbour`)).json()).status).toMatch(/^(SPECCING|BUILDING)$/);   // the plan and its build, from Approve
    expect([p.briefApproved, p.briefVersion]).toEqual([true, 1]);
  });

  test('a pick made the moment the next question appears is accepted: a run is over once its question is said, and the page does not follow its own turn', async ({ page, request }) => {
    test.setTimeout(90_000);   // two answers at the real interviewer's pace: a test that ends before the second is read leaves it to be written into the next test's interview
    await harbour(request, 'real');
    const events: string[] = [];
    page.on('request', (r) => { if (EVENTS.test(r.url())) events.push(r.url()); });
    await open(page);
    await page.keyboard.press('1');
    await expect(title(page)).toHaveText(NEXT, { timeout: 20_000 });
    await page.keyboard.press('Enter');   // 45 minutes: the answer after it is the third question, whose answers have previews to write
    await expect(title(page)).toHaveText(NOTIFY, { timeout: 20_000 });
    const second = page.waitForResponse((r) => r.request().method() === 'POST' && MESSAGES.test(r.url()));
    const asked = await openId(request);
    await page.keyboard.press('Enter');   // the people Studio proposed, at once: the run is still writing its previews
    const reply = await second;
    expect(reply.status()).toBe(200);
    expect(reply.request().postDataJSON()).toEqual({ text: 'The patient, The physio', pick: { message: asked, options: [0, 2] } });   // sent as the pick it is
    await expect(chips(page)).toHaveCount(9);
    await expect(page.locator('.k-toast')).toHaveCount(0);
    await expect(task(page)).toBeVisible();   // Studio is reading the new answer
    expect(events).toEqual([]);
  });

  test('the page does not follow its own turn, however long the project goes on saying thinking after the question', async ({ page, request }) => {
    await harbour(request);
    let sent = false;
    const events: string[] = [];
    await page.route(PROJECT, async (route) => {   // as if the server kept saying it after the question: the project is thinking from the answer on, and never says it is done
      const res = await route.fetch();
      await route.fulfill({ response: res, json: sent ? { ...(await res.json()), thinking: true } : await res.json() });
    });
    page.on('request', (r) => {
      if (r.method() === 'POST' && MESSAGES.test(r.url())) sent = true;
      if (EVENTS.test(r.url())) events.push(r.url());
    });
    await open(page);
    await page.keyboard.press('1');
    await expect(title(page)).not.toHaveText(FIRST, { timeout: 15_000 });
    const next = await title(page).textContent();
    await page.waitForTimeout(4000);   // the project is read again, twice, and still says thinking
    expect(events).toEqual([]);
    await expect(title(page)).toHaveText(next!);   // the question stays, and is answerable
    await answerable(page);
    await expect(task(page)).toHaveCount(0);
    expect(await mood(page)).toBe('listening');   // one place says a run is under way (the host's): the frame's mood agrees with the page, not with the project's flag
  });

  test('a page that joins a run whose question is already saved keeps the question: only its previews are taken from the stream', async ({ page, request }) => {
    await harbour(request);
    // a turn that has been through its question (the run is kept a moment after it ends), and a project that still says thinking, as the poll that joined it did
    expect((await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Charge a £20 fee' } })).ok()).toBe(true);
    const next = ((await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as { text: string }[]).at(-1)!.text;
    await page.route(PROJECT, async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: { ...(await res.json()), thinking: true } });
    });
    const events: string[] = [];
    page.on('request', (r) => { if (EVENTS.test(r.url())) events.push(r.url()); });
    await page.addInitScript(() => {
      const w = window as unknown as { __seen: { question: boolean; gone: boolean; thought: boolean } };
      w.__seen = { question: false, gone: false, thought: false };
      setInterval(() => {
        const ask = !!document.querySelector('.s-thread .k-ask__q'), thought = !!document.querySelector('.s-thread .k-ask__think');
        if (ask) w.__seen.question = true; else if (w.__seen.question) w.__seen.gone = true;
        if (thought) w.__seen.thought = true;
      }, 30);
    });
    await page.goto('/p/harbour');
    await expect(title(page)).toHaveText(next);
    await expect.poll(() => events.length).toBe(1);   // joined: the previews are read from it
    await page.waitForTimeout(2500);
    const seen = await page.evaluate(() => (window as unknown as { __seen: object }).__seen);
    expect(seen).toEqual({ question: true, gone: false, thought: false });   // never replaced by "Reading your answer", never said again
    await answerable(page);
    expect(events.length).toBe(1);
    await expect(page.locator('.k-toast')).toHaveCount(0);
  });

  test('a page mounted with a run already known to be under way (back from Home) follows it, in the development server too', async ({ page, request }) => {
    await harbour(request, 'real');
    const events: string[] = [];
    page.on('request', (r) => { if (EVENTS.test(r.url())) events.push(r.url()); });
    const turn = request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Charge a £20 fee' } });   // a turn another tab sent: it runs for the seconds below
    await page.goto('/p/harbour');
    await expect(task(page)).toBeVisible();
    await expect.poll(() => events.length).toBe(1);
    await page.getByRole('button', { name: 'All projects' }).click();
    await page.locator('a.k-ptile').filter({ hasText: 'Harbour Clinics' }).first().click();   // the project is in the page's cache, saying thinking: the page is mounted with it
    await expect(task(page)).toBeVisible();
    await expect.poll(() => events.length).toBe(2);   // it follows again: React's strict mode runs the page's effects twice there, which must not leave it polling
    await expect(title(page)).toHaveText(NEXT, { timeout: 20_000 });
    await turn;
  });

  test('a second tab answers before its poll has seen the first tab’s run: its words come back with the sentence, then it follows that run to the same next question', async ({ page, context, request }) => {
    await context.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
    await harbour(request, 'real');
    await open(page);
    const second = await context.newPage();
    // the second tab's project reads quiet until its answer is sent, as it does between two polls
    let sent = false;
    await second.route(PROJECT, async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: sent ? await res.json() : { ...(await res.json()), thinking: false } });
    });
    await second.route(MESSAGES, (route) => { if (route.request().method() === 'POST') sent = true; return route.fallback(); });
    await second.addInitScript(() => {   // every toast this tab shows, in order (a toast that is moved in the stack is the same toast)
      const w = window as unknown as { __toasts: string[] }, seen = new WeakSet<Element>();
      w.__toasts = [];
      new MutationObserver((list) => {
        for (const m of list) for (const n of m.addedNodes) if (n instanceof HTMLElement) for (const t of n.matches('.k-toast') ? [n] : n.querySelectorAll('.k-toast')) if (!seen.has(t)) { seen.add(t); w.__toasts.push(`${Math.round(performance.now())} ${t.textContent ?? ''}`); }
      }).observe(document, { childList: true, subtree: true });
    });
    const joined: string[] = [];
    second.on('request', (r) => { if (EVENTS.test(r.url())) joined.push(r.url()); });
    await open(second);
    await page.keyboard.press('1');
    await expect(task(page)).toBeVisible();
    await input(second).fill('Text them a new time');
    await input(second).press('Enter');
    await expect(second.locator('.k-toast')).toHaveText(BUSY);
    await expect(input(second)).toHaveValue('Text them a new time');
    await expect(task(second)).toHaveText(/\S/);   // and now it shows what Studio is thinking, from the other tab's run
    await expect(question(second)).toHaveCount(0);
    await expect(title(second)).toHaveText(NEXT, { timeout: 25_000 });
    await expect(title(page)).toHaveText(NEXT);
    expect((await second.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts)).map((t) => t.replace(/^\d+ /, ''))).toEqual([BUSY]);   // the one sentence, and no other, in all that time
    expect(joined).toHaveLength(1);
    await second.unrouteAll({ behavior: 'ignoreErrors' });   // its poll may be in flight when the test ends: that is not the next test's error
  });

  test('a page that joins a turn that began with a pick shows every brief sentence once: the pick’s patches are in the brief it reads, and are not applied again', async ({ page, context, request }) => {
    await context.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
    await harbour(request, 'real');
    await open(page);
    await page.keyboard.press('1');   // "Ask them to rebook": its rule is written the moment the turn starts
    await expect(task(page)).toBeVisible();
    await page.waitForTimeout(2000);
    const second = await context.newPage();
    await second.addInitScript(() => {   // every 50 ms: the sentences of the brief and the pieces of the map that are there more than once
      const w = window as unknown as { __twice: string[]; __rule: number };
      w.__twice = []; w.__rule = 0;
      const twice = (list: string[]) => list.filter((t, i) => t && list.indexOf(t) !== i);
      setInterval(() => {
        const sentences = [...document.querySelectorAll('.s-brief-doc .k-briefpiece__text')].map((e) => e.textContent?.trim() ?? '');
        const pieces = [...document.querySelectorAll(':is(.s-fm, .s-brief-canvas) [data-key]:not(g)')].map((e) => (e as HTMLElement).dataset.key ?? '');
        for (const t of [...twice(sentences), ...twice(pieces)]) if (!w.__twice.includes(t)) w.__twice.push(t);
        w.__rule = Math.max(w.__rule, sentences.filter((t) => t.includes('A missed appointment texts the patient')).length);
      }, 50);
    });
    await second.goto('/p/harbour');
    await expect(task(second)).toHaveText(/\S/);
    await expect(title(second)).toHaveText(NEXT, { timeout: 25_000 });
    await expect(second.locator('.s-brief-doc .k-briefpiece__text', { hasText: 'A missed appointment texts the patient' })).toHaveCount(1);
    const seen = await second.evaluate(() => { const w = window as unknown as { __twice: string[]; __rule: number }; return { twice: w.__twice, rule: w.__rule }; });
    expect(seen.twice, 'sentences or map pieces shown twice').toEqual([]);
    expect(seen.rule).toBe(1);
  });

  test('the server’s own sentence for what went wrong is the toast, and the words are back in the composer', async ({ page, request }) => {
    await harbour(request);
    const said = 'Studio’s key for Claude was refused. Check it in Settings.';
    await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ type: 'error', message: said })}\n\n` }) : route.fallback()));
    await open(page);
    await input(page).fill('Text them a new time');
    await input(page).press('Enter');
    await expect(page.locator('.k-toast')).toHaveText(said);
    await expect(input(page)).toHaveValue('Text them a new time');
    await expect(title(page)).toHaveText(FIRST);
  });

  test('Studio’s note is said once for a turn: a later piece it touches gets the page’s own fact', async ({ page, request }) => {
    await harbour(request);
    const server = await held([
      { type: 'interview.thinking', text: 'The front desk starts before the first patient' },
      { type: 'brief.patch', path: 'screens.0.title', value: 'Today’s list', note: 'Noted as a rule' },
    ], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: HELD_Q, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await watchSays(page);
      await open(page);
      await page.keyboard.press('1');
      await expect.poll(() => says(page), { timeout: 15_000 }).toContain('Noted as a rule');   // at the first piece it touched
      server.send([{ type: 'brief.patch', path: 'screens.1.title', value: 'Physio’s day' }]);   // a second piece, in the same turn
      await expect.poll(() => says(page), { timeout: 15_000 }).toContain('Updated');   // the page's own fact: the note is not Cinder's for this one
      expect((await says(page)).filter((t) => t === 'Noted as a rule')).toHaveLength(1);
      server.release();
    } finally {
      await server.close();
    }
  });

  test('a page reloaded in the tail of a turn, when its question has no previews yet, takes them from the run’s stream', async ({ page, request }) => {
    await harbour(request);
    // a turn that has said its question (the run is kept a moment after it ends), read by a page whose messages were read before the previews were stored: the third question's, whose answers have some
    await reach(request, 1);
    expect((await request.post(MESSAGES_URL, { data: { text: 'Decide for me' } })).ok()).toBe(true);
    const next = ((await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as { text: string }[]).at(-1)!.text;
    let first = true;
    await page.route(MESSAGES, async (route) => {
      if (route.request().method() !== 'GET' || !first) return route.fallback();
      first = false;
      const list = (await (await route.fetch()).json()) as { effects?: unknown }[];
      list.at(-1)!.effects = null;
      await route.fulfill({ json: list });
    });
    const events: string[] = [];
    page.on('request', (r) => { if (EVENTS.test(r.url())) events.push(r.url()); });
    await page.goto('/p/harbour');
    await expect(title(page)).toHaveText(next);
    await expect.poll(() => events.length).toBe(1);   // the project said it was quiet, and the stream was opened once all the same
    await tiles(page).first().hover();
    await expect(page.locator('.s-brief-ghost').first()).toBeVisible();   // the previews arrived (the rule the answer writes: a sentence)
    await page.waitForTimeout(1500);
    expect(events.length).toBe(1);
    await expect(page.locator('.k-toast')).toHaveCount(0);
    await answerable(page);
  });

  test('a 409 from the server gives the words back to the composer, with its sentence', async ({ page, request }) => {
    await harbour(request);
    await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 409, json: { message: BUSY } }) : route.fallback()));
    await open(page);
    await input(page).fill('Text them a new time');
    await input(page).press('Enter');
    await expect(page.locator('.k-toast')).toHaveText(BUSY);
    await expect(input(page)).toHaveValue('Text them a new time');
    await expect(question(page)).toBeVisible();
    await expect(page.locator('.k-toast')).toHaveCount(1);
  });

  test('words written into the brief while Studio is still reading are refused the same way: its sentence, and the words are back in the composer', async ({ page, request }) => {
    await harbour(request);
    await page.route(/\/api\/mock\/studio\/projects\/harbour\/brief\/edits$/, (route) => route.fulfill({ status: 409, json: { message: BUSY } }));
    await open(page);
    const words = page.locator('.s-brief-doc [data-line="keeps"] .k-briefpiece__text');
    await words.focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Backspace');   // the full stop
    await page.keyboard.type(' and referrals.');
    await page.keyboard.press('Escape');
    await expect(page.locator('.k-toast')).toHaveText(BUSY);
    await expect(input(page)).toHaveValue(/and referrals/);
  });

  test('the stream drops while Studio is thinking and still reading: the page follows the run to the next question, with no toast and nothing put back in the composer', async ({ page, request }) => {
    await harbour(request, 'real');
    const cut = await held([
      { type: 'interview.thinking', text: 'An appointment has a clear start: it is booked' },
      { type: 'question.delta', text: 'An appointment ' },
    ], [], { drop: true });
    let turn: Promise<unknown> | undefined;
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: cut.url }) : route.fallback()));
      await open(page);
      await input(page).fill('Text them a new time');
      await input(page).press('Enter');
      await expect(task(page)).toHaveText('An appointment has a clear start: it is booked');
      // the server was reading that answer all along (what the page held was only its stream): the same words, sent as the answer the page's own request stood for
      turn = request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Text them a new time' } });
      await expect.poll(async () => ((await (await request.get(`${MOCK}/projects/harbour`)).json()) as { thinking: boolean }).thinking).toBe(true);
      cut.release();   // the socket is cut here
      await expect(task(page)).toHaveText(/\S/);   // it follows the run that is still going: its thought, and nothing to answer meanwhile
      await expect(question(page)).toHaveCount(0);
      await expect(title(page)).toHaveText(NEXT, { timeout: 25_000 });
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(input(page)).toHaveValue('');
      await expect(chips(page).filter({ hasText: 'Text them a new time' })).toHaveCount(1);   // the answer is in the trail, once
      await expect.poll(() => mood(page)).toBe('listening');
    } finally {
      await turn;
      await cut.close();
    }
  });

  test('the stream drops after Studio has asked its next question, before the page saw it: the answer was read, so no toast, nothing put back, and the next question is open', async ({ page, request }) => {
    await harbour(request);
    const cut = await held([
      { type: 'interview.thinking', text: 'An appointment has a clear start: it is booked' },
      { type: 'question.delta', text: 'An appointment ' },
    ], [], { drop: true });
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: cut.url }) : route.fallback()));
      await open(page);
      await input(page).fill('Text them a new time');
      await input(page).press('Enter');
      await expect(task(page)).toHaveText('An appointment has a clear start: it is booked');
      // the server read the answer while the page held a copy of its stream, and has asked: the run is over by the time the socket is cut
      expect((await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Text them a new time' } })).ok()).toBe(true);
      const next = ((await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as { text: string }[]).at(-1)!.text;
      cut.release();   // the socket is cut here
      await expect(title(page)).toHaveText(next);
      await answerable(page);
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(input(page)).toHaveValue('');
      await expect(chips(page).filter({ hasText: 'Text them a new time' })).toHaveCount(1);   // the answer is in the trail, once
      await page.waitForTimeout(1500);
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(input(page)).toHaveValue('');
    } finally {
      await cut.close();
    }
  });

  test('the stream drops while Studio is thinking and the run is gone: the thought is gone, one toast, the answer is back in the composer, Cinder listens', async ({ page, request }) => {
    await harbour(request);
    const cut = await held([
      { type: 'interview.thinking', text: 'An appointment has a clear start: it is booked' },
      { type: 'question.delta', text: 'An appointment ' },
      { type: 'question.delta', text: 'starts when ' },
    ], [], { drop: true });
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: cut.url }) : route.fallback()));
      await open(page);
      await input(page).fill('Text them a new time');
      await input(page).press('Enter');
      await expect(task(page)).toHaveText('An appointment has a clear start: it is booked');   // Studio is thinking, and has begun to say its question
      cut.release();   // the socket is cut here
      await expect(page.locator('.k-toast')).toHaveCount(1);
      await expect(task(page)).toHaveCount(0);
      await expect(pieceRows(page)).toHaveCount(0);
      await expect(input(page)).toHaveValue('Text them a new time');
      await expect(title(page)).toHaveText(FIRST);
      await expect(chips(page)).toHaveCount(6);   // the answer is no chip: it was not read
      await expect.poll(() => mood(page)).toBe('listening');
      expect(cut.bodies.length).toBe(1);
    } finally {
      await cut.close();
    }
  });

  test('a new project’s first wait: Studio reads the idea, Cinder works, the first sentences of the brief come before the first question', async ({ page, request }) => {
    const { slug, thinking } = await newProject(request, 'Bookings for dog groomers', 'real');
    expect(thinking).toBe(true);
    const joined: string[] = [];
    page.on('request', (r) => { if (EVENTS.test(r.url())) joined.push(r.url()); });
    await page.goto(`/p/${slug}`);
    await expect(task(page)).toHaveText('Reading your idea');
    await expect(question(page)).toHaveCount(0);
    await expect.poll(() => mood(page)).toBe('working');
    await expect.poll(() => joined.length).toBe(1);   // it follows the opening, and does not poll for it
    // what Studio writes while it reads comes into the brief before it asks
    const sentence = page.locator('.s-brief-doc .k-briefpiece__text', { hasText: /^Bookings for dog groomers\.$/ });   // the idea, written up as a sentence
    await expect(sentence).toBeVisible({ timeout: 15_000 });
    await expect(question(page)).toHaveCount(0);
    await expect(title(page)).toHaveText('Who will use it?', { timeout: 15_000 });
    await expect(task(page)).toHaveCount(0);
    await expect(page.locator('.s-thread .k-trail__first')).toContainText('Bookings for dog groomers');
    await expect.poll(() => mood(page)).toBe('listening');
  });

  test('a run whose stream cannot be opened is waited for as before: the thread says Studio is reading, with no toast, until the project says it is done', async ({ page, request }) => {
    const { slug } = await newProject(request, 'Bookings for dog groomers', 'real');
    await page.route(/\/interview\/events$/, (route) => route.fulfill({ status: 500, json: { message: 'down' } }));
    await page.goto(`/p/${slug}`);
    await expect(task(page)).toHaveText('Reading your idea');
    await expect(question(page)).toHaveCount(0);
    await expect(title(page)).toHaveText('Who will use it?', { timeout: 20_000 });   // the poll sees the project quiet, and the conversation is read
    await expect(page.locator('.k-toast')).toHaveCount(0);
    await expect(task(page)).toHaveCount(0);
  });

  test('the wait names the piece Studio is writing before it lands in the brief, and the question while it is chosen', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    const RULE = 'Text them a new time';
    // sampled in the page every 50 ms from the answer until the next question is there: what the thought line says, whether the rule is in the brief, whether the next question has come
    const sampled = page.evaluate((rule) => new Promise<{ at: number; task: string; rule: boolean; asked: boolean }[]>((resolve) => {
      const out: { at: number; task: string; rule: boolean; asked: boolean }[] = [];
      const t0 = Date.now();
      const t = setInterval(() => {
        const th = document.querySelector('.s-thread');
        out.push({
          at: Date.now() - t0,
          task: th?.querySelector('.k-ask__think')?.textContent?.trim() ?? '',
          rule: [...document.querySelectorAll('.s-brief-doc .k-briefpiece__text')].some((e) => e.textContent?.includes(rule)),
          asked: (th?.querySelector('.k-ask__q')?.textContent ?? '').startsWith('How long is a first appointment'),   // the next question's, not the one being answered
        });
        if ((document.querySelector('.s-thread .k-ask__q')?.textContent ?? '').startsWith('How long is a first appointment')) { clearInterval(t); resolve(out); }
      }, 50);
    }), RULE);
    await input(page).fill(RULE);
    await input(page).press('Enter');
    const timeline = await sampled;
    const at = (f: (s: (typeof timeline)[number]) => boolean) => timeline.find(f)?.at ?? Infinity;
    const named = at((s) => s.task === 'Writing down a rule'), landed = at((s) => s.rule);
    expect(named, 'the rule is named on the thought line').toBeLessThan(Infinity);
    expect(landed, 'the rule lands in the brief').toBeLessThan(Infinity);
    expect(landed - named, 'ms between the line naming the rule and the rule being in the brief').toBeGreaterThan(300);
    const choosing = at((s) => s.task === 'Choosing the next question'), lead = at((s) => s.asked);
    expect(choosing, 'the question is named while it is chosen').toBeLessThan(Infinity);
    expect(lead, 'the question arrives').toBeLessThan(Infinity);
    expect(choosing).toBeLessThan(lead);
    // the real order: the question is written with the patches, so the patches land after "Choosing the next question" is up, and do not take it back
    expect(landed, 'the rule lands after the question is named').toBeGreaterThan(choosing);
    const between = timeline.filter((s) => s.at >= choosing && s.at < lead);
    expect(between.length).toBeGreaterThan(5);
    expect(between.map((s) => s.task), 'the thought line from the question being named until the question is there').toEqual(between.map(() => 'Choosing the next question'));
  });

  test('once the question is being chosen, the patches that land in a burst after it do not take the line back; the brief still gets them', async ({ page, request }) => {
    await harbour(request);
    const server = await held([
      { type: 'interview.thinking', text: 'The front desk starts before the first patient' },
      { type: 'interview.writing', path: 'rules.-' },
      { type: 'interview.writing', path: 'ask' },
    ], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: HELD_Q, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      await page.keyboard.press('1');
      await expect(task(page)).toHaveText('Choosing the next question');
      const landed = page.locator('.s-brief-doc .k-briefpiece__text', { hasText: 'No double bookings' });
      await expect(landed).toHaveCount(0);
      server.send([
        { type: 'brief.patch', path: 'rules.-', value: { text: 'No double bookings', kind: 'validation' } },
        { type: 'brief.patch', path: 'screens.0.title', value: 'Today’s list' },
        { type: 'coverage', total: 60, byDimension: {}, weakest: null },
      ]);
      await expect(landed).toHaveCount(1);
      await page.waitForTimeout(1200);   // longer than the hold on a piece's name: nothing is waiting to take the line
      await expect(task(page)).toHaveText('Choosing the next question');
      server.release();
      await expect(title(page)).toHaveText(HELD_Q);
    } finally {
      await server.close();
    }
  });

  test('a writing line changes only the thought line’s words: the piece by name, the question, a removal; the brief, the map and Cinder stay as they were', async ({ page, request }) => {
    await harbour(request);
    const server = await held([{ type: 'interview.thinking', text: 'The front desk starts before the first patient' }], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: HELD_Q, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      await page.keyboard.press('1');
      await expect(task(page)).toHaveText('The front desk starts before the first patient');
      const brief = () => page.locator('.s-brief-doc .k-briefpiece__text').allTextContents();
      const map = () => page.locator(':is(.s-fm, .s-brief-canvas) [data-key]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.key));
      const [sentences, pieces, cinder] = [await brief(), await map(), await mood(page)];
      for (const [say, words] of [
        [{ path: 'screens.-', name: 'Today' }, 'Adding the Today screen'],
        [{ path: 'roles.-', name: 'Physio' }, 'Noting who uses it: Physio'],
        [{ path: 'rules.-' }, 'Writing down a rule'],
        [{ path: 'rules.0', remove: true }, 'Taking it out of the brief'],
        [{ path: 'ask' }, 'Choosing the next question'],
      ] as const) {
        server.send([{ type: 'interview.writing', ...say }]);
        await expect(task(page)).toHaveText(words);
      }
      expect(await brief()).toEqual(sentences);
      expect(await map()).toEqual(pieces);
      expect(await mood(page)).toBe(cinder);
      server.release();
      await expect(title(page)).toHaveText(HELD_Q);
    } finally {
      await server.close();
    }
  });

  test('with no writing events the thought line says what it always said: the thought, then the piece as it lands', async ({ page, request }) => {
    await harbour(request);
    const server = await held([{ type: 'interview.thinking', text: 'The front desk starts before the first patient' }], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: HELD_Q, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      await page.keyboard.press('1');
      await expect(task(page)).toHaveText('The front desk starts before the first patient');
      server.send([{ type: 'brief.patch', path: 'rules.-', value: { text: 'No double bookings', kind: 'validation' } }]);
      await expect(task(page)).toHaveText('Writing down a rule');
      server.release();
      await expect(title(page)).toHaveText(HELD_Q);
    } finally {
      await server.close();
    }
  });

  test('a long wait: past 25 s Cinder says it is taking longer than usual', async ({ page, request }) => {
    test.setTimeout(60_000);
    await harbour(request, 'slow');
    await open(page);
    await page.keyboard.press('1');
    const t0 = Date.now();
    await expect(tag(page)).toHaveText('Longer than usual, still going', { timeout: 40_000 });
    expect(Date.now() - t0).toBeGreaterThan(24_000);
    expect(await mood(page)).toBe('working');
    // the line is about the wait: it goes when the question comes, and is not left up over it
    await expect(title(page)).toHaveText(NEXT, { timeout: 15_000 });
    // it goes as the turn is read: the same moment the character is listening again (a beat after the question, as the page reads the conversation again)
    await expect.poll(() => mood(page), { timeout: 15_000 }).toBe('listening');
    await expect(tag(page).filter({ hasText: 'Longer than usual, still going' })).toHaveCount(0, { timeout: 1000 });   // (the tag is taken away with its line)
  });

  /**
   * The six controls (interview-v3 §4), each answered by pointer and by keys, with what is sent read from the request: the words, and the pick of the question's own answers
   * (`option`), several (`options`) or a number (`value`). Each test answers the questions before the one it is about through the API, opens the page on it, and reads
   * its turn to the end.
   */
  test.describe('the answer controls', () => {
    test.describe.configure({ timeout: 90_000 });   // a test puts the interview at its question again for each way of answering: the questions before it are answered through the API
    const QUESTIONS = [FIRST, NEXT, NOTIFY, 'Is that the right first screen?', 'How much can the front desk change on an invoice?', 'What should the booking page say first?'];
    const dial = (page: Page) => question(page).locator('.k-dial');
    const slider = (page: Page) => question(page).getByRole('slider');
    const send = (page: Page) => question(page).locator('.k-answer-send');
    // the read-out draws every stop (hidden, so it keeps its width as the words change) beside the one that is shown; a number's field is the input, the span beside it is the width's
    const readout = (page: Page) => dial(page).locator('.k-dial__stop:not([aria-hidden]) .k-dial__t');
    const number = (page: Page) => dial(page).locator('input.k-dial__n');
    /** Harbour's scripted interview put at its `n`th question (counting from 0), and the page open on it. Returns the question's id. */
    async function at(page: Page, request: APIRequestContext, n: number) {
      await harbour(request);
      await reach(request, n);
      const id = await openId(request);
      await open(page);
      await expect(title(page)).toHaveText(QUESTIONS[n]);
      return id;
    }

    test('a choice: a tile is a pick of that answer, by pointer and by its number key; "Decide for me" is sent as its words, with no pick', async ({ page, request }) => {
      let id = await at(page, request, 0);
      expect(await sends(page, () => tiles(page).nth(1).click())).toEqual({ text: 'Charge a £20 fee', pick: { message: id, option: 1 } });
      id = await at(page, request, 0);
      expect(await sends(page, () => page.keyboard.press('3'))).toEqual({ text: 'Flag them after two', pick: { message: id, option: 2 } });
      await at(page, request, 0);
      expect(await sends(page, () => page.keyboard.press('4'))).toEqual({ text: 'Decide for me' });   // the quiet row has the next key
      await at(page, request, 0);
      expect(await sends(page, () => decide(page).click())).toEqual({ text: 'Decide for me' });
    });

    test('a number: Enter sends the value Studio proposes, − and + and Send the number shown, a typed number is sent as typed, and one outside the range is words alone', async ({ page, request }) => {
      let id = await at(page, request, 1);
      await expect(number(page)).toHaveValue('45');
      await expect(dial(page).locator('.k-dial__row:not([aria-hidden]) .k-dial__u')).toHaveText('minutes');
      await expect(send(page)).toContainText('45 minutes');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: '45 minutes', pick: { message: id, value: 45 } });
      id = await at(page, request, 1);
      await question(page).getByRole('button', { name: 'More' }).click();
      await question(page).getByRole('button', { name: 'More' }).click();
      await expect(number(page)).toHaveValue('55');   // steps of five
      await expect(send(page)).toContainText('55 minutes');
      expect(await sends(page, () => send(page).click())).toEqual({ text: '55 minutes', pick: { message: id, value: 55 } });
      id = await at(page, request, 1);
      await number(page).fill('60');
      await expect(send(page)).toContainText('60 minutes');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: '60 minutes', pick: { message: id, value: 60 } });
      await at(page, request, 1);
      await number(page).fill('120');   // more than the range
      await expect(send(page)).toContainText('120 minutes');
      expect(await sends(page, () => send(page).click())).toEqual({ text: '120 minutes' });
    });

    test('several: Studio’s proposals are on; a number key toggles, a press toggles, and Enter or Send sends the ones that are on, in the answers’ order, or "None of these" when none is', async ({ page, request }) => {
      let id = await at(page, request, 2);
      await expect(tiles(page)).toHaveCount(4);
      await expect(tiles(page).first()).toHaveAttribute('role', 'checkbox');
      const on = () => tiles(page).evaluateAll((els) => els.map((e) => e.getAttribute('aria-checked')));
      await expect.poll(on).toEqual(['true', 'false', 'true', 'false']);
      await expect(send(page)).toContainText('The patient, The physio');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: 'The patient, The physio', pick: { message: id, options: [0, 2] } });
      id = await at(page, request, 2);
      await page.keyboard.press('2');   // by key: Front desk comes on
      await expect.poll(on).toEqual(['true', 'true', 'true', 'false']);
      await expect(send(page)).toContainText('The patient, Front desk, The physio');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: 'The patient, Front desk, The physio', pick: { message: id, options: [0, 1, 2] } });
      id = await at(page, request, 2);
      await tiles(page).nth(0).click();
      await tiles(page).nth(3).click();
      await expect.poll(on).toEqual(['false', 'false', 'true', 'true']);
      expect(await sends(page, () => send(page).click())).toEqual({ text: 'The physio, Operations manager', pick: { message: id, options: [2, 3] } });
      id = await at(page, request, 2);
      await page.keyboard.press('1');
      await page.keyboard.press('3');
      await expect(send(page)).toContainText('None of these');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: 'None of these', pick: { message: id, options: [] } });
    });

    test('a yes or no: two tiles, the first is the yes; a press or its key sends that one as a pick', async ({ page, request }) => {
      let id = await at(page, request, 3);
      await expect(tiles(page)).toHaveCount(2);
      expect(await sends(page, () => tiles(page).nth(1).click())).toEqual({ text: 'No', pick: { message: id, option: 1 } });
      id = await at(page, request, 3);
      expect(await sends(page, () => page.keyboard.press('1'))).toEqual({ text: 'Yes', pick: { message: id, option: 0 } });
      id = await at(page, request, 3);
      expect(await sends(page, () => page.keyboard.press('2'))).toEqual({ text: 'No', pick: { message: id, option: 1 } });
    });

    test('a scale: the thumb starts on Studio’s own pick and says its words; Enter sends it, a number key moves it to that stop, and a mark with Send picks that stop', async ({ page, request }) => {
      let id = await at(page, request, 4);
      await expect(slider(page)).toHaveAttribute('aria-valuenow', '1');
      await expect(readout(page)).toHaveText('Notes');
      await expect(dial(page).locator('.k-dial__stop:not([aria-hidden]) .k-dial__d')).toHaveText('They add a note, never the amount');
      await expect(send(page)).toContainText('Choose notes');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: 'Notes', pick: { message: id, option: 1 } });
      id = await at(page, request, 4);
      await page.keyboard.press('3');
      await expect(readout(page)).toHaveText('Discounts');
      await expect(slider(page)).toHaveAttribute('aria-valuenow', '2');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: 'Discounts', pick: { message: id, option: 2 } });
      id = await at(page, request, 4);
      await dial(page).locator('.k-dial__mark', { hasText: 'Anything' }).click();
      await expect(readout(page)).toHaveText('Anything');
      await expect(send(page)).toContainText('Choose anything');
      expect(await sends(page, () => send(page).click())).toEqual({ text: 'Anything', pick: { message: id, option: 3 } });
    });

    test('the dial steps with the arrow keys, Home and End with no animation, and Enter sends the stop it is on: a scale, and a number', async ({ page, request }) => {
      let id = await at(page, request, 4);
      await slider(page).focus();
      await page.keyboard.press('ArrowRight');
      await expect(slider(page)).toHaveAttribute('aria-valuenow', '2');
      await expect(readout(page)).toHaveText('Discounts');
      await expect(dial(page).locator('.k-dial__read')).not.toHaveAttribute('data-swap', '');   // moved by a key: the read-out does not fade
      await page.keyboard.press('End');
      await expect(readout(page)).toHaveText('Anything');
      await page.keyboard.press('Home');
      await expect(readout(page)).toHaveText('Nothing');
      await page.keyboard.press('ArrowLeft');   // at the end of the line it stays
      await expect(slider(page)).toHaveAttribute('aria-valuenow', '0');
      await page.keyboard.press('ArrowUp');
      await expect(readout(page)).toHaveText('Notes');
      await expect(send(page)).toContainText('Choose notes');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: 'Notes', pick: { message: id, option: 1 } });
      id = await at(page, request, 1);
      await slider(page).focus();
      await page.keyboard.press('ArrowRight');
      await expect(number(page)).toHaveValue('50');
      await expect(slider(page)).toHaveAttribute('aria-valuetext', '50 minutes');
      await page.keyboard.press('End');
      await expect(number(page)).toHaveValue('90');
      await page.keyboard.press('Home');
      await expect(number(page)).toHaveValue('15');
      await page.keyboard.press('PageUp');   // a tenth of the line: two stops, ten minutes
      await expect(number(page)).toHaveValue('25');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: '25 minutes', pick: { message: id, value: 25 } });
    });

    test('words: starters are whole answers (a press sends that one as a pick), the composer takes focus and sends what is written with no pick, and number keys written there stay words', async ({ page, request }) => {
      const id = await at(page, request, 5);
      await expect(page.locator('.k-starter')).toHaveText(['Book a physio in two minutes', 'Find a time near you']);
      await expect(decide(page)).toContainText('Decide for me');
      await expect(input(page)).toBeFocused();   // the question wants the person's words
      expect(await sends(page, () => page.locator('.k-starter').nth(1).click())).toEqual({ text: 'Find a time near you', pick: { message: id, option: 1 } });
      await at(page, request, 5);
      await expect(input(page)).toBeFocused();
      await page.keyboard.type('2 clicks to book');   // a number is a number in the composer: it picks nothing
      await expect(input(page)).toHaveValue('2 clicks to book');
      expect(await sends(page, () => page.keyboard.press('Enter'))).toEqual({ text: '2 clicks to book' });
      await at(page, request, 5);
      expect(await sends(page, () => decide(page).click())).toEqual({ text: 'Decide for me' });
    });

    test('a toggle in a multi shows and hides its ghost at once: what is on is previewed, with the answer under the pointer', async ({ page, request }) => {
      await at(page, request, 2);
      const ghost = page.locator('.s-brief-doc .s-brief-ghost');
      await expect(ghost).toHaveCount(2);   // the two Studio proposes are ghosted from the start: each writes a notice
      await tiles(page).nth(1).click();
      await expect(ghost).toHaveCount(3);
      await expect(ghost.filter({ hasText: 'front desk' })).toHaveCount(1);
      await tiles(page).nth(1).click();
      await expect(ghost).toHaveCount(2);
      await expect(ghost.filter({ hasText: 'front desk' })).toHaveCount(0);
      await tiles(page).nth(0).click();   // one of Studio's taken off
      await expect(ghost).toHaveCount(1);
      await tiles(page).nth(2).click();
      await expect(ghost).toHaveCount(0);   // none on: nothing would be written
      await tiles(page).nth(3).hover();   // an answer that is off, under the pointer, is shown too
      await expect(ghost).toHaveCount(1);
      await page.mouse.move(0, 0);
      await expect(ghost).toHaveCount(0);
    });

    test('a question with no control (Fieldnote’s, asked before controls) is drawn as tiles and a "Decide for me" row, and its answers are picks of the question’s own answers', async ({ page, request }) => {
      const last = ((await (await request.get(`${MOCK}/projects/fieldnote/messages`)).json()) as { id: string; control?: unknown; suggestions: string[] }[]).at(-1)!;
      expect(last.control ?? null).toBeNull();
      const bodies: Record<string, unknown>[] = [];
      await page.route(/\/projects\/fieldnote\/messages$/, (route) => {   // the answers are read, not played: Fieldnote's interview stays as it is for the specs after this
        if (route.request().method() !== 'POST') return route.fallback();
        bodies.push(route.request().postDataJSON());
        return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: '' });
      });
      await open(page, '/p/fieldnote');
      await expect(tiles(page)).toHaveCount(3);
      await expect(tiles(page).locator('.k-tile__t')).toHaveText(last.suggestions);
      await expect(decide(page)).toContainText('Decide for me');   // added after the answers
      await expect(page.locator('.k-composer__hint')).toContainText('to answer');
      await tiles(page).nth(0).click();
      await expect.poll(() => bodies.length).toBe(1);
      expect(bodies[0]).toEqual({ text: last.suggestions[0], pick: { message: last.id, option: 0 } });
      await expect(tiles(page).first()).toBeEnabled();   // the turn is read; the question stands (the stream had no answer)
      await page.keyboard.press('2');
      await expect.poll(() => bodies.length).toBe(2);
      expect(bodies[1]).toEqual({ text: last.suggestions[1], pick: { message: last.id, option: 1 } });
      await expect(tiles(page).first()).toBeEnabled();
      await page.keyboard.press('4');
      await expect.poll(() => bodies.length).toBe(3);
      expect(bodies[2]).toEqual({ text: 'Decide for me' });
    });
  });
});
