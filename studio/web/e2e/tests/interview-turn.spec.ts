import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, held, SIGNED_IN } from '../fixtures';

/**
 * The interview turn on the workspace page (spec 2026-11-12-interview-turn-design), against the mock at the real interviewer's pace (`_scenario` with `pace`, real-shape.ts):
 * what the thread says while Studio reads, the question in its pieces, what was said staying in sight, what Cinder does and says, a page that joins a run it did not start
 * (a new project's opening, a second tab), the 409, and a stream that drops while the lead is said. Each test puts Harbour back partway through its interview first: its
 * seventh question is open, "when a patient misses an appointment", and its answer brings "what does it pass through before it is done" in its pieces.
 */
const MOCK = '/api/mock/studio';
const MESSAGES = /\/api\/mock\/studio\/projects\/harbour\/messages$/;
const BUSY = 'Studio is still reading your last answer.';
const thread = (page: Page) => page.locator('.s-thread');
const question = (page: Page) => thread(page).locator('.k-question');
const title = (page: Page) => question(page).locator('.k-question__title');
const task = (page: Page) => thread(page).locator('.k-msg__think[data-state="live"] .k-msg__task');
const rows = (page: Page) => thread(page).locator('.k-answered').filter({ has: page.locator('.k-answered__q') });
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
const NEXT = 'What does it pass through before it is done?';

async function harbour(request: APIRequestContext, pace?: 'real' | 'slow') {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', pace } })).ok()).toBe(true);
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
  await page.evaluate(() => document.fonts.ready);
}

test.describe('the interview turn', () => {
  test.afterEach(async ({ page, request }) => {
    await page.goto('about:blank');
    for (const slug of made.splice(0)) await request.post(`${MOCK}/_scenario`, { data: { slug, forget: true } });
  });

  test('a turn never shows a caret alone: from the pick to the next question there is always a thought, lead words or the question', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    await expect(title(page)).toHaveText('When a patient misses an appointment, what should happen?');
    // sampled in the page, every 200 ms, from the moment of the pick until the next question is there
    const sampled = page.evaluate(() => new Promise<{ think: string; lead: string; ask: boolean }[]>((resolve) => {
      const out: { think: string; lead: string; ask: boolean }[] = [];
      const t = setInterval(() => {
        const th = document.querySelector('.s-thread');
        const ask = document.querySelector('.s-thread .k-question__title')?.textContent ?? '';
        out.push({
          think: th?.querySelector('.k-msg__think .k-msg__task')?.textContent?.trim() ?? '',
          lead: [...(th?.querySelectorAll('.s-lead .k-msg') ?? [])].map((m) => m.textContent ?? '').join('').trim(),
          ask: !!ask,
        });
        if (ask.startsWith('What does it pass through')) { clearInterval(t); resolve(out); }
      }, 200);
    }));
    await page.keyboard.press('1');
    const samples = await sampled;
    expect(samples.length).toBeGreaterThan(20);   // a wait of seconds, not a blink
    const alone = samples.filter((s) => !s.think && !s.lead && !s.ask);
    expect(alone, 'samples that showed no words at all').toEqual([]);
    expect(samples.some((s) => s.think)).toBe(true);
    expect(samples.some((s) => s.lead)).toBe(true);
  });

  test('a real-shaped question is a short title with its lead and second lines, and Decide for me is last, set apart', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    await page.keyboard.press('1');
    await expect(title(page)).toHaveText(NEXT, { timeout: 20_000 });
    // the lead is said before the question, a line each
    await expect(thread(page).locator('.s-lead .k-msg')).toHaveText('An appointment starts when it is booked.');
    const h = (await title(page).boundingBox())!.height, line = parseFloat(await title(page).evaluate((el) => getComputedStyle(el).lineHeight));
    expect((await thread(page).boundingBox())!.width).toBeLessThanOrEqual(420);
    expect(Math.round(h / line)).toBeLessThanOrEqual(3);
    const options = question(page).locator('.k-option');
    await expect(options.locator('.k-option__title')).toHaveText(['Booked → Checked in → Seen', 'Open → Done', 'Decide for me']);
    await expect(options.locator('.k-option__desc')).toHaveText(['Or cancelled or missed along the way', 'Nothing in between']);
    const last = options.last();
    await expect(last).toHaveAttribute('data-quiet', '');
    await expect(last.locator('.k-option__desc')).toHaveCount(0);
    await expect(last).toHaveCSS('box-shadow', 'none');   // no box until it is pointed at
    await expect(options.first()).not.toHaveCSS('box-shadow', 'none');
  });

  test('what was said stays in sight: after four answers there are four rows and the idea, and no fold', async ({ page, request }) => {
    // a new project at the script's short pace (what is under test is the thread, not the wait): Harbour has too few questions left for four
    const { slug } = await newProject(request, 'Bookings for dog groomers');
    await page.goto(`/p/${slug}`);
    await expect(question(page)).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    for (let n = 1; n <= 4; n++) {
      await expect(question(page).locator('.k-option').first()).toBeEnabled();
      await page.waitForTimeout(500);   // a run is under way until its previews are written
      await page.keyboard.press('1');
      await expect(rows(page)).toHaveCount(n);
      await expect(question(page).locator('.k-question__title')).not.toHaveText('', { timeout: 10_000 });
    }
    await expect(rows(page)).toHaveCount(4);
    await expect(thread(page).locator('.k-msg--you').first()).toContainText('Bookings for dog groomers');
    await expect(thread(page).locator('.k-msg__done', { hasText: /answers?$/ })).toHaveCount(0);
    await expect(rows(page).first()).toBeVisible();
    await expect(rows(page).last()).toBeVisible();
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
    await expect.poll(() => says(page), { timeout: 15_000 }).toContain('Noted as a rule');   // at the piece it landed on, or where Cinder is
    await expect(title(page)).toHaveText(NEXT, { timeout: 15_000 });
    await expect.poll(() => mood(page)).toBe('listening');
  });

  test('with no note from Studio, Cinder says the plain fact: Updated', async ({ page, request }) => {
    await harbour(request);
    // Studio renames a screen and says nothing of it, and the stream is held there: what Cinder says is what the page knows
    const server = await held([
      { type: 'interview.thinking', text: 'The front desk starts before the first patient' },
      { type: 'brief.patch', path: 'screens.0.title', value: 'Today’s list' },
    ], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: NEXT, lead: [], details: [null, null] }]);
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
    const posts: string[] = [];
    second.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); });
    await second.goto('/p/harbour');
    await expect(task(second)).toHaveText(/\S/);   // Studio's thought, from the start of the run
    await expect(question(second)).toHaveCount(0);   // nothing to answer while Studio is reading
    await expect(rows(second)).toHaveCount(7);   // the answer given in the other tab is in sight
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
    await expect(question(second).locator('.k-option').first()).toBeEnabled();
    await expect(second.locator('.s-thread .k-msg__think[data-state="live"]')).toHaveCount(0);
    await expect(rows(second)).toHaveCount(7);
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

  test('the stream drops while the lead is said: the lead and the thought are gone, one toast, the answer is back in the composer, Cinder listens', async ({ page, request }) => {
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
      await expect(thread(page).locator('.s-lead .k-msg')).toContainText('An appointment starts when');   // two deltas, said
      await expect(task(page).or(thread(page).locator('.k-msg__think'))).toBeVisible();
      cut.release();   // the socket is cut here
      await expect(page.locator('.k-toast')).toHaveCount(1);
      await expect(thread(page).locator('.s-lead', { hasText: 'An appointment starts when' })).toHaveCount(0);
      await expect(thread(page).locator('.k-msg__think')).toHaveCount(0);
      await expect(input(page)).toHaveValue('Text them a new time');
      await expect(title(page)).toHaveText('When a patient misses an appointment, what should happen?');
      await expect.poll(() => mood(page)).toBe('listening');
      expect(cut.bodies.length).toBe(1);
    } finally {
      await cut.close();
    }
  });

  test('a new project’s first wait: Studio reads the idea, Cinder works, the first sentences of the brief come before the first question', async ({ page, request }) => {
    const { slug, thinking } = await newProject(request, 'Bookings for dog groomers', 'real');
    expect(thinking).toBe(true);
    await page.goto(`/p/${slug}`);
    await expect(task(page)).toHaveText('Reading your idea');
    await expect(question(page)).toHaveCount(0);
    await expect.poll(() => mood(page)).toBe('working');
    // what Studio writes while it reads comes into the brief before it asks
    const sentence = page.locator('.s-brief-doc .k-briefpiece__text', { hasText: /^Bookings for dog groomers\.$/ });   // the idea, written up as a sentence
    await expect(sentence).toBeVisible({ timeout: 15_000 });
    await expect(question(page)).toHaveCount(0);
    await expect(title(page)).toHaveText('Who will use it?', { timeout: 15_000 });
    await expect(page.locator('.s-thread .k-msg__think[data-state="live"]')).toHaveCount(0);
    await expect(page.locator('.s-thread .k-msg--you').first()).toContainText('Bookings for dog groomers');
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

  test('a long wait: past 25 s Cinder says it is taking longer than usual', async ({ page, request }) => {
    test.setTimeout(60_000);
    await harbour(request, 'slow');
    await open(page);
    await page.keyboard.press('1');
    const t0 = Date.now();
    await expect(tag(page)).toHaveText('Longer than usual, still going', { timeout: 40_000 });
    expect(Date.now() - t0).toBeGreaterThan(24_000);
    expect(await mood(page)).toBe('working');
  });
});
