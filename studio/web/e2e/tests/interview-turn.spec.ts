import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, held, SIGNED_IN } from '../fixtures';

/**
 * The interview turn on the workspace page (spec 2026-11-12-interview-turn-design), against the mock at the real interviewer's pace (`_scenario` with `pace`, real-shape.ts):
 * what the thread says while Studio reads, the question in its pieces, what was said staying in sight, what Cinder does and says, a page that joins a run it did not start
 * (a new project's opening, a second tab), the 409, a stream that drops while the lead is said, and the server's own error sentence. Each test puts Harbour back partway through its interview first: its
 * seventh question is open, "when a patient misses an appointment", and its answer brings "what does it pass through before it is done" in its pieces.
 */
const MOCK = '/api/mock/studio';
const MESSAGES = /\/api\/mock\/studio\/projects\/harbour\/messages$/;
const BUSY = 'Studio is still reading your last answer.';
const PROJECT = /\/api\/mock\/studio\/projects\/harbour$/;
const EVENTS = /\/interview\/events$/;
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
          lead: [...(th?.querySelectorAll('.k-lead .k-msg') ?? [])].map((m) => m.textContent ?? '').join('').trim(),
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
    await expect(thread(page).locator('.k-lead .k-msg')).toHaveText('An appointment starts when it is booked.');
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
    let asked = await title(page).textContent();
    for (let n = 1; n <= 4; n++) {
      await question(page).locator('.k-option').first().click();   // the moment the question is there: its run is over once it has been said
      await expect(rows(page)).toHaveCount(n);
      await expect(title(page)).not.toHaveText(asked!, { timeout: 10_000 });   // the next question, not the one that stepped back
      asked = await title(page).textContent();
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
    await second.addInitScript(() => {   // a followed run has no "Thought for Ns": its seconds are not known
      const w = window as unknown as { __done: boolean };
      w.__done = false;
      setInterval(() => { if (document.querySelector('.s-thread .k-msg__think[data-state="done"]')) w.__done = true; }, 30);
    });
    const posts: string[] = [], joined: string[] = [];
    second.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); if (EVENTS.test(r.url())) joined.push(r.url()); });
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
    await expect(second.locator('.s-thread .k-msg__think')).toHaveCount(0);
    expect(await second.evaluate(() => (window as unknown as { __done: boolean }).__done)).toBe(false);
    await expect(rows(second)).toHaveCount(7);
    expect(joined).toHaveLength(1);   // it opened the run's events once, in the development server too (React's strict mode runs the page's effects twice there), and did not poll
    await expect(page.locator('.s-thread .k-msg__think[data-state="done"]')).toContainText('Thought for');   // the page that read it as its own turn knows how long it took
  });

  test('approving the brief while Studio reads an answer is refused in its own words, the answer still lands, and once the question is asked the brief is approved and planned', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    await expect(title(page)).toHaveText('When a patient misses an appointment, what should happen?');
    const approve = thread(page).getByRole('button', { name: /Approve the brief/ });
    await expect(approve).toHaveCount(0);   // not ready yet (82% covered)
    await page.keyboard.press('1');
    await expect(title(page)).toHaveText(NEXT, { timeout: 30_000 });
    await expect(approve).toBeVisible();   // that answer made it ready: the card waits under the next question, as the interview goes on
    const after = await (await request.get(`${MOCK}/projects/harbour/messages`)).json() as unknown[];
    await question(page).getByRole('button', { name: /^Booked/ }).click();
    await expect(task(page)).toBeVisible();   // Studio is reading this answer
    const refused = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/projects/harbour/brief/approve'));
    await approve.click();
    expect((await refused).status()).toBe(409);
    await expect(page.locator('.k-toast')).toHaveText('Studio is still reading your last answer. Approve the brief once it has asked its next question.');
    // the answer is read and the next question asked, as if nothing had been pressed
    await expect.poll(async () => ((await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as unknown[]).length, { timeout: 30_000 }).toBe(after.length + 2);
    await expect(task(page)).toHaveCount(0, { timeout: 10_000 });
    let p = await (await request.get(`${MOCK}/projects/harbour`)).json() as { status: string; briefApproved: boolean; briefVersion: number };
    expect([p.status, p.briefApproved]).toEqual(['DRAFTING', false]);
    // now it is approved: the brief as the answer left it, one version, and its plan is made
    await approve.click();
    await expect.poll(async () => (p = await (await request.get(`${MOCK}/projects/harbour`)).json()).status).toMatch(/^(SPECCING|SPEC_READY)$/);
    expect([p.briefApproved, p.briefVersion]).toEqual([true, 1]);
  });

  test('a pick made the moment the next question appears is accepted: a run is over once its question is said, and the page does not follow its own turn', async ({ page, request }) => {
    await harbour(request, 'real');
    const events: string[] = [];
    page.on('request', (r) => { if (EVENTS.test(r.url())) events.push(r.url()); });
    await open(page);
    await page.keyboard.press('1');
    await expect(title(page)).toHaveText(NEXT, { timeout: 20_000 });
    const second = page.waitForResponse((r) => r.request().method() === 'POST' && MESSAGES.test(r.url()));
    await question(page).locator('.k-option').first().click();   // while the run is still writing its previews
    expect((await second).status()).toBe(200);
    await expect(rows(page)).toHaveCount(8);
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
    await expect(title(page)).not.toHaveText('When a patient misses an appointment, what should happen?', { timeout: 15_000 });
    const next = await title(page).textContent();
    await page.waitForTimeout(4000);   // the project is read again, twice, and still says thinking
    expect(events).toEqual([]);
    await expect(title(page)).toHaveText(next!);   // the question stays, and is answerable
    await expect(question(page).locator('.k-option').first()).toBeEnabled();
    await expect(thread(page).locator('.k-msg__think[data-state="live"]')).toHaveCount(0);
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
        const ask = !!document.querySelector('.s-thread .k-question'), thought = !!document.querySelector('.s-thread .k-msg__think');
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
    await expect(question(page).locator('.k-option').first()).toBeEnabled();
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
    await expect(second.locator('.k-toast')).toHaveCount(1);   // the one sentence, and no other
    expect(joined).toHaveLength(1);
    await second.unrouteAll({ behavior: 'ignoreErrors' });   // its poll may be in flight when the test ends: that is not the next test's error
  });

  test('a page that joins a turn that began with a pick shows every brief sentence once: the pick’s patches are in the brief it reads, and are not applied again', async ({ page, context, request }) => {
    await context.addInitScript((v) => localStorage.setItem('auth-storage', v), SIGNED_IN);
    await harbour(request, 'real');
    await open(page);
    await page.keyboard.press('1');   // "Charge a £20 fee": a rule is written the moment the turn starts
    await expect(task(page)).toBeVisible();
    await page.waitForTimeout(2000);
    const second = await context.newPage();
    await second.addInitScript(() => {   // every 50 ms: the sentences of the brief and the pieces of the map that are there more than once
      const w = window as unknown as { __twice: string[]; __rule: number };
      w.__twice = []; w.__rule = 0;
      const twice = (list: string[]) => list.filter((t, i) => t && list.indexOf(t) !== i);
      setInterval(() => {
        const sentences = [...document.querySelectorAll('.s-brief-doc .k-briefpiece__text')].map((e) => e.textContent?.trim() ?? '');
        const pieces = [...document.querySelectorAll('.s-fm [data-key]')].map((e) => (e as HTMLElement).dataset.key ?? '');
        for (const t of [...twice(sentences), ...twice(pieces)]) if (!w.__twice.includes(t)) w.__twice.push(t);
        w.__rule = Math.max(w.__rule, sentences.filter((t) => t.includes('£20')).length);
      }, 50);
    });
    await second.goto('/p/harbour');
    await expect(task(second)).toHaveText(/\S/);
    await expect(title(second)).toHaveText(NEXT, { timeout: 25_000 });
    await expect(second.locator('.s-brief-doc .k-briefpiece__text', { hasText: '£20' })).toHaveCount(1);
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
    await expect(title(page)).toHaveText('When a patient misses an appointment, what should happen?');
  });

  test('Studio’s note is said once for a turn: a later piece it touches gets the page’s own fact', async ({ page, request }) => {
    await harbour(request);
    const server = await held([
      { type: 'interview.thinking', text: 'The front desk starts before the first patient' },
      { type: 'brief.patch', path: 'screens.0.title', value: 'Today’s list', note: 'Noted as a rule' },
    ], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: NEXT, lead: [], details: [null, null] }]);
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
    // a turn that has said its question (the run is kept a moment after it ends), read by a page whose messages were read before the previews were stored
    expect((await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Charge a £20 fee' } })).ok()).toBe(true);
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
    await question(page).locator('.k-option').first().hover();
    await expect(page.locator('.s-brief-ghost, .s-fm [data-state="ghost"]').first()).toBeVisible();   // the previews arrived
    await page.waitForTimeout(1500);
    expect(events.length).toBe(1);
    await expect(page.locator('.k-toast')).toHaveCount(0);
    await expect(question(page).locator('.k-option').first()).toBeEnabled();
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

  test('the stream drops while the lead is said and Studio is still reading: the page follows the run to the next question, with no toast and nothing put back in the composer', async ({ page, request }) => {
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
      await expect(thread(page).locator('.k-lead .k-msg')).toContainText('An appointment');
      // the server was reading that answer all along (what the page held was only its stream): the same words, sent as the answer the page's own request stood for
      turn = request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Text them a new time' } });
      await expect.poll(async () => ((await (await request.get(`${MOCK}/projects/harbour`)).json()) as { thinking: boolean }).thinking).toBe(true);
      cut.release();   // the socket is cut here
      await expect(task(page)).toHaveText(/\S/);   // it follows the run that is still going: its thought, and nothing to answer meanwhile
      await expect(question(page)).toHaveCount(0);
      await expect(title(page)).toHaveText(NEXT, { timeout: 25_000 });
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(input(page)).toHaveValue('');
      await expect(rows(page).filter({ hasText: 'Text them a new time' })).toHaveCount(1);   // the answer is in the thread, once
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
      await expect(thread(page).locator('.k-lead .k-msg')).toContainText('An appointment');
      // the server read the answer while the page held a copy of its stream, and has asked: the run is over by the time the socket is cut
      expect((await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Text them a new time' } })).ok()).toBe(true);
      const next = ((await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as { text: string }[]).at(-1)!.text;
      cut.release();   // the socket is cut here
      await expect(title(page)).toHaveText(next);
      await expect(question(page).locator('.k-option').first()).toBeEnabled();
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(input(page)).toHaveValue('');
      await expect(rows(page).filter({ hasText: 'Text them a new time' })).toHaveCount(1);   // the answer is in the thread, once
      await page.waitForTimeout(1500);
      await expect(page.locator('.k-toast')).toHaveCount(0);
      await expect(input(page)).toHaveValue('');
    } finally {
      await cut.close();
    }
  });

  test('the stream drops while the lead is said and the run is gone: the lead and the thought are gone, one toast, the answer is back in the composer, Cinder listens', async ({ page, request }) => {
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
      await expect(thread(page).locator('.k-lead .k-msg')).toContainText('An appointment starts when');   // two deltas, said
      await expect(task(page).or(thread(page).locator('.k-msg__think'))).toBeVisible();
      cut.release();   // the socket is cut here
      await expect(page.locator('.k-toast')).toHaveCount(1);
      await expect(thread(page).locator('.k-lead', { hasText: 'An appointment starts when' })).toHaveCount(0);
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

  test('the wait names the piece Studio is writing before it lands in the brief, and the question while it is chosen', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    const RULE = 'Text them a new time';
    // sampled in the page every 50 ms from the answer until the next question is there: what the thought line says, whether the rule is in the brief, whether the next question's lead has begun
    const sampled = page.evaluate((rule) => new Promise<{ at: number; task: string; rule: boolean; lead: boolean }[]>((resolve) => {
      const out: { at: number; task: string; rule: boolean; lead: boolean }[] = [];
      const t0 = Date.now();
      const t = setInterval(() => {
        const th = document.querySelector('.s-thread');
        out.push({
          at: Date.now() - t0,
          task: th?.querySelector('.k-msg__think .k-msg__task')?.textContent?.trim() ?? '',
          rule: [...document.querySelectorAll('.s-brief-doc .k-briefpiece__text')].some((e) => e.textContent?.includes(rule)),
          lead: [...(th?.querySelectorAll('.k-lead .k-msg') ?? [])].some((m) => m.textContent?.startsWith('An appointment')),   // the next question's, not the one being answered
        });
        if ((document.querySelector('.s-thread .k-question__title')?.textContent ?? '').startsWith('What does it pass through')) { clearInterval(t); resolve(out); }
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
    const choosing = at((s) => s.task === 'Choosing the next question'), lead = at((s) => s.lead);
    expect(choosing, 'the question is named while it is chosen').toBeLessThan(Infinity);
    expect(lead, 'the lead begins').toBeLessThan(Infinity);
    expect(choosing).toBeLessThan(lead);
    // the real order: the question is written with the patches, so the patches land after "Choosing the next question" is up, and do not take it back
    expect(landed, 'the rule lands after the question is named').toBeGreaterThan(choosing);
    const between = timeline.filter((s) => s.at >= choosing && s.at < lead);
    expect(between.length).toBeGreaterThan(5);
    expect(between.map((s) => s.task), 'the thought line from the question being named until its lead begins').toEqual(between.map(() => 'Choosing the next question'));
  });

  test('once the question is being chosen, the patches that land in a burst after it do not take the line back; the brief still gets them', async ({ page, request }) => {
    await harbour(request);
    const server = await held([
      { type: 'interview.thinking', text: 'The front desk starts before the first patient' },
      { type: 'interview.writing', path: 'rules.-' },
      { type: 'interview.writing', path: 'ask' },
    ], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: NEXT, lead: [], details: [null, null] }]);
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
      await expect(title(page)).toHaveText(NEXT);
    } finally {
      await server.close();
    }
  });

  test('a writing line changes only the thought line’s words: the piece by name, the question, a removal; the brief, the map and Cinder stay as they were', async ({ page, request }) => {
    await harbour(request);
    const server = await held([{ type: 'interview.thinking', text: 'The front desk starts before the first patient' }], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: NEXT, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      await page.keyboard.press('1');
      await expect(task(page)).toHaveText('The front desk starts before the first patient');
      const brief = () => page.locator('.s-brief-doc .k-briefpiece__text').allTextContents();
      const map = () => page.locator('.s-fm [data-key]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.key));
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
      await expect(title(page)).toHaveText(NEXT);
    } finally {
      await server.close();
    }
  });

  test('with no writing events the thought line says what it always said: the thought, then the piece as it lands', async ({ page, request }) => {
    await harbour(request);
    const server = await held([{ type: 'interview.thinking', text: 'The front desk starts before the first patient' }], [{ type: 'question.done', id: 'msg_held', dimension: 'lifecycles', suggestions: ['Booked → Seen', 'Open → Done'], text: NEXT, lead: [], details: [null, null] }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      await page.keyboard.press('1');
      await expect(task(page)).toHaveText('The front desk starts before the first patient');
      server.send([{ type: 'brief.patch', path: 'rules.-', value: { text: 'No double bookings', kind: 'validation' } }]);
      await expect(task(page)).toHaveText('Writing down a rule');
      server.release();
      await expect(title(page)).toHaveText(NEXT);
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
    await expect(tag(page)).not.toHaveText('Longer than usual, still going', { timeout: 1000 });
  });
});
