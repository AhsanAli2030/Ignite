import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, held, consoleErrors, SIGNED_IN } from '../fixtures';
import { CREATURE, DRAWN, isShown } from '../creature-kit';

/**
 * The bad states and the edges of the interview rail (docs/superpowers/specs/2026-11-20-interview-v3-design.md: "Bad states", §4 and §5, "Decided for the person" 10 to 12), against the
 * mock: what the person sees when a control is not one the page knows, when a number is wrong, when a press is doubled, when a turn fails or its stream drops, when a page is reloaded
 * or a second one follows, when they type through the wait, and on a phone. Each with the page's character on the page (Cinder, and Gather where it matters). The scripted Harbour
 * interview asks, in order: a choice, a number, several (multi), a yes or no (confirm), a scale and words (src/lib/mock/studio/interview-script.ts).
 */
const MOCK = '/api/mock/studio';
const MESSAGES = /\/api\/mock\/studio\/projects\/[a-z]+\/messages$/;
const BUSY = 'Studio is still reading your last answer.';
const Q = {
  missed: 'When a patient misses an appointment, what should happen?',
  length: 'How long is a first appointment?',
  notify: 'Who should hear when an appointment changes?',
  myday: 'Is that the right first screen?',
  invoice: 'How much can the front desk change on an invoice?',
  hello: 'What should the booking page say first?',
};
/** What answers the first five questions (the words of each control's own answer), so a page can be put at the next one without a click. */
const SAID = ['Ask them to rebook', '45 minutes', 'The patient, The physio', 'Yes', 'Notes'];
type Who = 'cinder' | 'gather' | 'bisque';
/** What a body needs to be drawn in software (the `creature` project's launch args, playwright.config.ts). */
const SOFTWARE_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// (a launch option cannot be set for one group of tests: the whole file is drawn in software, which a page with no 3D body does not notice)
test.use({ launchOptions: { args: SOFTWARE_GL } });

const rail = (page: Page) => page.locator('.s-thread');
const title = (page: Page) => rail(page).locator('.k-ask__q');
const think = (page: Page) => rail(page).locator('.k-ask__think');
const tiles = (page: Page) => rail(page).locator('.k-tile');
const send = (page: Page) => rail(page).locator('.k-answer-send');
const field = (page: Page) => rail(page).locator('input.k-dial__n');
const chips = (page: Page) => rail(page).locator('.k-trail__chip');
const hot = (page: Page) => rail(page).locator('.k-trail__chip[data-hot]');
const input = (page: Page) => page.locator('.k-composer__input');
const toasts = (page: Page) => page.locator('.k-toast');

/** `slug`'s interview put back as the seed has it (Harbour: DRAFTING at its first scripted question), at the real interviewer's pace when asked. */
async function harbour(request: APIRequestContext, pace?: 'real' | 'slow') {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', pace } })).ok()).toBe(true);
}
/** Answers the first `n` questions of Harbour's script through the API, so a page opened after it is at the next one. */
async function advance(request: APIRequestContext, n: number) {
  for (const text of SAID.slice(0, n)) expect((await request.post(`${MOCK}/projects/harbour/messages`, { data: { text } })).ok()).toBe(true);
}
/** The answers this page sends (the bodies of its POSTs to the conversation). */
function posts(page: Page) {
  const sent: { text: string; pick?: Record<string, unknown> }[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && MESSAGES.test(r.url())) sent.push(r.postDataJSON()); });
  return sent;
}
/** The page's character is `who` (the fixture's `body` option decides whether a 3D body may be drawn at all). */
async function character(page: Page, who: Who) {
  await page.addInitScript((c) => localStorage.setItem('studio-character', c), who);
}
async function open(page: Page, who: Who = 'cinder', path = '/p/harbour') {
  await page.goto(path);
  await expect(title(page)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  if (who !== 'cinder') await isShown(page, CREATURE, 30_000);
  await expect.poll(() => atHome(page, who), { timeout: 10_000 }).toBe(true);
}

/* ---------------------------------------------------------------- what is on the page, noted from inside it */

type R = { l: number; t: number; r: number; b: number };
type Snap = {
  t: number; q: string | null; think: string | null; rows: string[]; hot: string | null; chips: number;
  /** What the character has over the page now (`OVER`, and while drawn the rings, the scan's head and glow: see `MADE`). */
  sparks: (R & { head: boolean })[]; /** How many `.s-spark` are in the air (a count of those alone), and how many rings are drawn. */ air: number; rings: number; hit: R | null; comp: R | null; input: R | null; typed: string; ctl: R[];
  trail: number | null; anim: number; rail: boolean; focus: string;
};
/**
 * What a character has over the page while it plays: what is in the air (`.s-spark`) and what it leaves where a throw lands (`.s-land`: Gather's and Bisque's
 * beads, marks and flashes, which linger up to 2.35 s). Every check of what is over the page counts both (map H10); Cinder makes no `.s-land`.
 */
const OVER = '.s-spark, .s-land';
/**
 * Everything a character adds to the page's body, which reduced motion draws none of (`made`): `OVER`, and what Bisque's play adds (thread/play-bisque.ts): its orbit
 * rings (`svg.s-orbits`, in two layers), the scan's head and the glow it lights an earlier answer with. A ring is drawn as shapes inside its svg, which is 1 px, so
 * a check of where one is reads those (`.s-orbits > g`, while shown and above .02 opacity), as it reads the scan's head and glow while they are above .02.
 */
const MADE = `${OVER}, .s-orbits, .s-scan, .s-scan-glow`;
const hitOf = (who: Who) => (who === 'cinder' ? '.k-cinder-live__hit' : '.k-creature__hit');
const overlap = (a: R, b: R) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** The character stands on the composer: its feet are at the composer's top (a nod or a hop lifts it a few px) and it is over the composer's width. */
const atHome = (page: Page, who: Who) => page.evaluate((sel) => {
  const h = document.querySelector(sel)?.getBoundingClientRect(), c = document.querySelector('.k-composer')?.getBoundingClientRect();
  return !!h && !!c && h.bottom >= c.top - 20 && h.bottom <= c.top + 6 && h.left + h.width / 2 >= c.left && h.left + h.width / 2 <= c.right;
}, hitOf(who));

/**
 * From now on the page notes what is on it, every `every` ms (0: every frame): the rail's words, the sparks, the character, the composer, the control's pieces, where the trail
 * is in the rail and whether an animation runs on it, and where focus is. `made` is how many sparks were ever added to the page (short ones too).
 */
async function record(page: Page, who: Who, every = 50) {
  await page.evaluate(([sel, ms, over, made]) => {
    const w = window as unknown as { __rec?: { snaps: unknown[]; made: number; stop(): void } };
    w.__rec?.stop();
    const snaps: unknown[] = [], rec = { snaps, made: 0, stop: () => {} };
    const watch = new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n instanceof Element && n.matches(made)) rec.made++; });
    watch.observe(document.body, { childList: true });
    const box = (el: Element | null) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    // where a piece of the control rests: its box less the few px it rises from while it comes in (a piece that has not begun to show is not where a spark could cover it)
    const rests = (el: Element) => { const r = el.getBoundingClientRect(), m = new DOMMatrixReadOnly(getComputedStyle(el).transform); return { l: r.left - m.m41, t: r.top - m.m42, r: r.right - m.m41, b: r.bottom - m.m42 }; };
    const $ = (s: string) => document.querySelector(s);
    /** Drawn: above .02 opacity. A ring is a `g` in its svg that is shown (the play sets `display: none` on one it does not draw). */
    const drawn = (e: Element) => +getComputedStyle(e).opacity > .02;
    const rings = () => [...document.querySelectorAll('.s-orbits > g')].filter((g) => getComputedStyle(g).display !== 'none' && drawn(g));
    let live = true, timer = 0;
    const note = () => {
      const thread = $('.s-thread'), trail = $('.s-thread .k-trail'), on = document.activeElement;
      snaps.push({
        t: performance.now(),
        q: $('.s-thread .k-ask__q')?.textContent ?? null,
        think: $('.s-thread .k-ask__think')?.textContent?.trim() ?? null,
        rows: [...document.querySelectorAll('.s-thread .k-made__row')].map((e) => e.textContent ?? ''),
        hot: $('.s-thread .k-trail__chip[data-hot]')?.textContent ?? null,
        chips: document.querySelectorAll('.s-thread .k-trail__chip').length,
        sparks: [...document.querySelectorAll(over)].map((e) => ({ ...box(e)!, head: e.classList.contains('s-spark--head') })).concat([...document.querySelectorAll('.s-scan, .s-scan-glow')].filter(drawn).map((e) => ({ ...box(e)!, head: false })), rings().map((e) => ({ ...box(e)!, head: false }))),
        air: document.querySelectorAll('.s-spark').length,
        rings: rings().length,
        hit: box($(sel)), comp: box($('.k-composer')), input: box($('.k-composer__input')),
        typed: ($('.k-composer__input') as HTMLTextAreaElement | null)?.value ?? '',
        ctl: [...document.querySelectorAll('.s-thread .k-ask__q, .s-thread .k-ask__lead, .s-thread .k-ask .k-tile, .s-thread .k-ask .k-dial, .s-thread .k-ask .k-starter, .s-thread .k-ask .k-answer-send, .s-thread .k-ask .k-ask__decide')].map(rests),
        trail: trail && thread ? trail.getBoundingClientRect().top - thread.getBoundingClientRect().top + thread.scrollTop : null,
        anim: trail ? trail.getAnimations().length : 0,
        rail: !!on?.closest('.s-thread'),
        focus: on ? `${on.tagName.toLowerCase()}.${on.className}` : '',
      });
    };
    const next = () => { if (!live) return; note(); timer = ms ? window.setTimeout(next, ms) : requestAnimationFrame(next); };
    rec.stop = () => { live = false; watch.disconnect(); if (ms) clearTimeout(timer); else cancelAnimationFrame(timer); };
    w.__rec = rec;
    next();
  }, [hitOf(who), every, OVER, MADE] as const);
}
async function stopped(page: Page) {
  return page.evaluate(() => { const r = (window as unknown as { __rec: { snaps: unknown[]; made: number; stop(): void } }).__rec; r.stop(); return { snaps: r.snaps, made: r.made }; }) as Promise<{ snaps: Snap[]; made: number }>;
}
/** What `page` has done since `record`, without ending it. */
const noted = (page: Page) => page.evaluate(() => (window as unknown as { __rec: { snaps: unknown[] } }).__rec.snaps) as Promise<Snap[]>;

/** The first spark each page makes, where it was first drawn: `window.__first` (an init script, so it is there from the first frame of a page loaded later). */
const watchSparks = (page: Page) => page.addInitScript((over) => {
  const w = window as unknown as { __first: { x: number; y: number; head: boolean; near: number }[] };
  w.__first = [];
  const seen = new WeakSet<Element>();
  const tick = () => {
    for (const e of document.querySelectorAll<HTMLElement>(over)) {
      if (seen.has(e) || !e.style.transform) continue;
      seen.add(e);
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const h = document.querySelector('.k-creature-layer:not([hidden]) .k-creature__hit, .k-cinder-layer:not([hidden]) .k-cinder-live__hit')?.getBoundingClientRect();
      const near = h ? Math.hypot(Math.max(h.left - x, 0, x - h.right), Math.max(h.top - y, 0, y - h.bottom)) : Infinity;   // how far from the character's box
      w.__first.push({ x, y, head: e.classList.contains('s-spark--head'), near });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, OVER);
const firstSparks = (page: Page) => page.evaluate(() => (window as unknown as { __first: { x: number; y: number; head: boolean; near: number }[] }).__first);

test.beforeEach(async ({ page }) => { await page.addInitScript(DRAWN); });
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a held stream or a run in the page goes now, not into the next test
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/* ---------------------------------------------------------------- tests that do not depend on which character it is */

test.describe('the interview rail’s bad states, with Cinder on the page', () => {
  test.beforeEach(async ({ page }) => { await character(page, 'cinder'); });

  test('a question with no stored control is drawn as tiles by the fallback, and answers', async ({ page, request }) => {
    const sent = posts(page);
    try {
      await open(page, 'cinder', '/p/fieldnote');
      await expect(title(page)).toHaveText('Walk me through an inspection from start to finish. What states does it pass through, and who moves it along?');
      await expect(rail(page).locator('.k-tiles')).toHaveCount(1);
      await expect(rail(page).locator('.k-tiles')).not.toHaveAttribute('data-multi', /.*/);
      await expect(rail(page).locator('.k-tiles')).not.toHaveAttribute('data-cols', /.*/);
      await expect(tiles(page).locator('.k-tile__t')).toHaveText(['Scheduled → In progress → Submitted → Closed', 'Scheduled → Done', 'Let Studio propose one']);
      await expect(rail(page).locator('.k-dial, .k-answer-send, .k-starters')).toHaveCount(0);
      await expect(rail(page).locator('.k-ask__decide')).toHaveCount(1);   // a choice has its Decide for me, whichever way it came to be one
      await expect(tiles(page).first()).toBeEnabled();
      const was = await title(page).textContent();
      await tiles(page).nth(1).click();
      expect(sent).toHaveLength(1);
      expect(sent[0].text).toBe('Scheduled → Done');
      await expect(chips(page).last()).toContainText('Scheduled → Done');
      await expect(title(page)).not.toHaveText(was!, { timeout: 15_000 });   // the next question: it was answered
      await expect(toasts(page)).toHaveCount(0);
    } finally {
      await page.goto('about:blank');   // (nothing of Fieldnote's turn is left to run)
      await request.post(`${MOCK}/_scenario`, { data: { reset: true } });   // the answer is in the mock's copy of Fieldnote: put every project back as the seed has it
    }
  });

  test('a typed number outside the range is kept as typed and sent as words; a field that is empty or unreadable disables Send and gives the stop’s value back on blur', async ({ page, request }) => {
    await harbour(request);
    await advance(request, 1);
    const sent = posts(page);
    await open(page);
    await expect(title(page)).toHaveText(Q.length);
    await expect(send(page)).toHaveText(/^45 minutes/);
    await expect(field(page)).toHaveValue('45');
    // empty: there is nothing to send. Send says so and cannot be pressed; Enter does nothing; on blur the stop's value comes back
    await field(page).fill('');
    await expect(send(page)).toHaveText(/^Type a number/);
    await expect(send(page)).toBeDisabled();
    await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
    await field(page).press('Enter');
    await page.keyboard.press('Tab');
    await expect(field(page)).toHaveValue('45');
    await expect(send(page)).toHaveText(/^45 minutes/);
    await expect(send(page)).toBeEnabled();
    // letters are not a number: the same
    await field(page).fill('abc');
    await expect(send(page)).toHaveText(/^Type a number/);
    await expect(send(page)).toBeDisabled();
    await field(page).blur();
    await expect(field(page)).toHaveValue('45');
    // below and above the range: kept as typed, even after blur, and Send says it
    await field(page).fill('5');
    await expect(send(page)).toHaveText(/^5 minutes/);
    await field(page).blur();
    await expect(field(page)).toHaveValue('5');
    await field(page).fill('200');
    await expect(send(page)).toHaveText(/^200 minutes/);
    await field(page).blur();
    await expect(field(page)).toHaveValue('200');
    await expect(send(page)).toBeEnabled();
    expect(sent).toEqual([]);   // nothing went while it was wrong
    await send(page).click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].text).toBe('200 minutes');
    expect('pick' in sent[0], 'a number outside the range is sent as words, with no pick').toBe(false);
    await expect(title(page)).toHaveText(Q.notify, { timeout: 15_000 });   // the turn read it, and went on
    await expect(chips(page).last()).toContainText('200 minutes');
    await expect(toasts(page)).toHaveCount(0);
  });

  test('a multi with nothing on sends None of these, with no options picked', async ({ page, request }) => {
    await harbour(request);
    await advance(request, 2);
    const sent = posts(page);
    await open(page);
    await expect(title(page)).toHaveText(Q.notify);
    const id = ((await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as { id: string }[]).at(-1)!.id;
    await expect(tiles(page).and(page.locator('[aria-checked="true"]'))).toHaveCount(2);   // Studio's own proposal is on
    await expect(send(page)).toHaveText(/^The patient, The physio/);
    for (const i of [0, 2]) await tiles(page).nth(i).click();
    await expect(tiles(page).and(page.locator('[aria-checked="true"]'))).toHaveCount(0);
    await expect(send(page)).toHaveText(/^None of these/);
    await expect(send(page)).toBeEnabled();
    await send(page).click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toEqual({ text: 'None of these', pick: { message: id, options: [] } });
    await expect(title(page)).toHaveText(Q.myday, { timeout: 15_000 });
    await expect(chips(page).last()).toContainText('None of these');
    await expect(toasts(page)).toHaveCount(0);
  });

  test('a second press and a second Enter while an answer is read send nothing more', async ({ page, request }) => {
    await harbour(request);
    // the stream is held: the answer is being read for as long as the test likes
    const server = await held([{ type: 'interview.thinking', text: 'A missed slot can go to someone else that week' }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      await expect(title(page)).toHaveText(Q.missed);
      await page.keyboard.press('1');
      await page.keyboard.press('1');   // a second key at once
      await expect(think(page)).toBeVisible();
      await page.keyboard.press('2');
      await page.keyboard.press('4');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      await expect(tiles(page)).toHaveCount(0);   // the control is not there to be pressed
      expect(server.bodies).toHaveLength(1);
      expect(server.bodies[0].text).toBe('Ask them to rebook');
    } finally {
      await server.close();
    }
    // a double click
    const again = await held([{ type: 'interview.thinking', text: 'A missed slot can go to someone else that week' }]);
    try {
      await harbour(request);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: again.url }) : route.fallback()));
      await open(page);
      await tiles(page).nth(1).dblclick();
      await expect(think(page)).toBeVisible();
      await page.waitForTimeout(300);
      expect(again.bodies).toHaveLength(1);
      expect(again.bodies[0].text).toBe('Charge a £20 fee');
    } finally {
      await again.close();
    }
    // several, and Enter twice (and the button pressed after it)
    await harbour(request);
    await advance(request, 2);
    const third = await held([{ type: 'interview.thinking', text: 'Whoever is waiting for the patient has to know first' }]);
    try {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: third.url }) : route.fallback()));
      await open(page);
      await expect(title(page)).toHaveText(Q.notify);
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await expect(think(page)).toBeVisible();
      await page.waitForTimeout(400);
      expect(third.bodies).toHaveLength(1);
      expect(third.bodies[0].text).toBe('The patient, The physio');
    } finally {
      await third.close();
    }
  });

  test('a turn that fails gives the words back and says so, frees the control, leaves no spark and sends the character home', async ({ page, request }) => {
    await harbour(request);
    const said = 'Studio’s key for Claude was refused. Check it in Settings.';
    // the server reads the answer for a while (a thought: the character has something to play with), then fails it
    const server = await held([{ type: 'interview.thinking', text: 'A missed slot can go to someone else that week' }], [{ type: 'error', message: said }]);
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: server.url }) : route.fallback()));
      await open(page);
      const words = 'Charge it, but waive it for regulars';
      await input(page).fill(words);
      await input(page).press('Enter');
      await expect(think(page)).toBeVisible();
      await expect.poll(() => page.locator('.s-spark').count()).toBeGreaterThan(0);   // it is playing
      await expect.poll(() => atHome(page, 'cinder'), { timeout: 8000 }).toBe(false);   // and has left the composer for the slot
      server.release();
      await expect(toasts(page)).toHaveText(said);
      await expect(input(page)).toHaveValue(words);
      await expect(title(page)).toHaveText(Q.missed);
      await expect(tiles(page).first()).toBeEnabled();
      await expect(tiles(page).last()).toBeEnabled();
      await expect.poll(() => page.locator('.s-spark').count(), { timeout: 4000 }).toBe(0);
      await expect.poll(() => atHome(page, 'cinder'), { timeout: 8000 }).toBe(true);
      await expect(hot(page)).toHaveCount(0);   // nothing is being read
      // the control answers again, by key (the composer holds the words, so it is let go of first), and fails the same way
      await input(page).blur();
      await page.keyboard.press('2');
      await expect.poll(() => server.bodies.length).toBe(2);
      expect(server.bodies[1]).toEqual({ text: 'Charge a £20 fee', pick: { message: expect.any(String), option: 1 } });
      await expect(title(page)).toHaveText(Q.missed);   // failed again: the question is back
      await expect(tiles(page).first()).toBeEnabled();
      await expect(toasts(page).last()).toHaveText(said);
      await expect.poll(() => page.locator('.s-spark').count(), { timeout: 4000 }).toBe(0);
      await expect.poll(() => atHome(page, 'cinder'), { timeout: 8000 }).toBe(true);
    } finally {
      await server.close();
    }
  });

  test('a stream that drops mid-wait while the server goes on reading is no failure: no toast, and the page follows the run to its question', async ({ page, request }) => {
    await harbour(request, 'real');
    const cut = await held([{ type: 'interview.thinking', text: 'A missed slot can go to someone else that week' }], [], { drop: true });
    let turn: Promise<unknown> | undefined;
    try {
      await page.route(MESSAGES, (route) => (route.request().method() === 'POST' ? route.continue({ url: cut.url }) : route.fallback()));
      await open(page);
      await page.keyboard.press('1');
      await expect(think(page)).toContainText('A missed slot can go to someone else that week');
      // the server was reading that answer all along (what the page held was only its stream)
      turn = request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Ask them to rebook' } });
      await expect.poll(async () => ((await (await request.get(`${MOCK}/projects/harbour`)).json()) as { thinking: boolean }).thinking).toBe(true);
      cut.release();   // the socket is cut here
      await page.waitForTimeout(600);
      await expect(toasts(page)).toHaveCount(0);
      await expect(think(page)).toBeVisible();   // it goes on with what Studio is reading, and there is nothing to answer meanwhile
      await expect(title(page)).toHaveCount(0);
      await expect.poll(() => page.locator('.s-spark').count()).toBeGreaterThan(0);   // the play goes on
      await expect(input(page)).toHaveValue('');
      await expect(title(page)).toHaveText(Q.length, { timeout: 25_000 });
      await expect(toasts(page)).toHaveCount(0);
      await expect(input(page)).toHaveValue('');
      await expect(chips(page)).toHaveCount(7);   // the answer is in the trail, once
      await expect(chips(page).last()).toContainText('Ask them to rebook');
      expect(cut.bodies).toHaveLength(1);
    } finally {
      await turn;
      await cut.close();
    }
  });

  test('a reload mid-wait replays the run: the same answer is the hot chip, the rows come back, and the next question arrives once', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    await page.keyboard.press('1');
    await expect(rail(page).locator('.k-made__row')).not.toHaveCount(0);
    await expect(hot(page)).toHaveText('Ask them to rebook');
    const first = (await rail(page).locator('.k-made__row').first().textContent())!;
    const sent = posts(page);
    await page.reload();
    await expect(think(page)).toBeVisible({ timeout: 30_000 });
    await expect(title(page)).toHaveCount(0);
    await expect(hot(page)).toHaveText('Ask them to rebook');
    await expect(chips(page)).toHaveCount(7);
    await expect(rail(page).locator('.k-made__row').first()).toHaveText(first);   // what Studio wrote so far is told again
    await expect.poll(() => page.locator('.s-spark').count()).toBeGreaterThan(0);
    // the question arrives, and it is one element for as long as the page lives
    await page.evaluate(() => { const w = window as unknown as { __arrivals: number }; w.__arrivals = 0; new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n instanceof Element && n.querySelector?.('.k-ask__q')) w.__arrivals++; }).observe(document.body, { childList: true, subtree: true }); });
    await expect(title(page)).toHaveText(Q.length, { timeout: 25_000 });
    await title(page).evaluate((el) => { el.setAttribute('data-seen', ''); });
    await page.waitForTimeout(2000);
    await expect(title(page)).toHaveAttribute('data-seen', '');   // not drawn again
    await expect(title(page)).toHaveCount(1);
    await expect(rail(page).locator('.k-ask')).toHaveCount(1);
    await expect(chips(page)).toHaveCount(7);
    await expect(hot(page)).toHaveCount(0);   // read: it has cooled
    expect(await page.evaluate(() => (window as unknown as { __arrivals: number }).__arrivals)).toBeLessThanOrEqual(1);
    expect(sent, 'a reload sends nothing').toEqual([]);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('a second tab follows the first tab’s turn: the wait with no catch spark of its own, then the same next question; an answer sent from it meanwhile is refused', async ({ page, context, request }) => {
    await harbour(request, 'real');
    await watchSparks(page);
    await open(page);
    const tile = tiles(page).first(), at = (await tile.boundingBox())!;
    await tile.click();   // by pointer: a spark flies from the answer to the character
    await expect(think(page)).toBeVisible();
    await expect.poll(async () => (await firstSparks(page)).length).toBeGreaterThan(0);
    const mine = (await firstSparks(page))[0];
    expect(Math.hypot(mine.x - (at.x + at.width / 2), mine.y - (at.y + at.height / 2)), 'the first tab’s catch spark leaves the answer').toBeLessThan(90);
    await page.waitForTimeout(1500);

    const second = await context.newPage();
    await second.addInitScript((v) => { localStorage.setItem('auth-storage', v); localStorage.setItem('studio-body', 'cinder'); localStorage.setItem('studio-character', 'cinder'); }, SIGNED_IN);
    await watchSparks(second);
    const there = posts(second), errors = consoleErrors(second);
    await second.goto('/p/harbour');
    await expect(think(second)).toBeVisible({ timeout: 30_000 });   // the wait: Studio's thought, from the start of the run
    await expect(title(second)).toHaveCount(0);   // nothing to answer meanwhile
    await expect(chips(second)).toHaveCount(7);   // the answer given in the other tab is in sight
    await second.keyboard.press('1');   // the answer keys do nothing meanwhile
    await second.waitForTimeout(300);
    expect(there).toEqual([]);
    await expect.poll(async () => (await firstSparks(second)).length).toBeGreaterThan(0);
    expect((await firstSparks(second))[0].near, 'a page that did not send the answer catches nothing: its first spark is the character’s own').toBeLessThan(60);

    // an answer sent from it is refused, in the server's words, and what it shows is left as it is
    const rows = await rail(second).locator('.k-made__row').count();
    await input(second).fill('Another answer');
    await input(second).press('Enter');
    await expect(toasts(second)).toHaveText(BUSY);
    await expect(input(second)).toHaveValue('Another answer');
    expect(there).toEqual([]);
    await expect(think(second)).toBeVisible();
    await expect(chips(second)).toHaveCount(7);
    expect(await rail(second).locator('.k-made__row').count()).toBeGreaterThanOrEqual(rows);

    // the same next question, in both
    await expect(title(second)).toHaveText(Q.length, { timeout: 25_000 });
    await expect(title(page)).toHaveText(Q.length, { timeout: 25_000 });
    await expect(rail(second).locator('.k-dial')).toBeVisible();
    await expect(chips(second)).toHaveCount(7);
    await expect(input(second)).toHaveValue('Another answer');   // what they typed is theirs
    expect(errors).toEqual([]);
  });

  test('words sent during the wait are read as the answer to the question that arrives next: the newest, hot chip of the next turn, with the answered question never drawn again', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page);
    const sent = posts(page);
    await record(page, 'cinder');
    await page.keyboard.press('1');
    await expect(think(page)).toBeVisible();
    await expect(hot(page)).toHaveText('Ask them to rebook');
    const words = 'About an hour, the first time';
    await input(page).fill(words);
    await input(page).press('Enter');   // while Studio is still reading the first answer
    await expect(hot(page)).toHaveText(words, { timeout: 30_000 });   // the next turn is reading them
    await expect(think(page)).toBeVisible();
    await expect(chips(page)).toHaveCount(8);
    await expect(chips(page).nth(6)).toContainText('Ask them to rebook');
    await expect(chips(page).last()).toContainText(words);
    await expect(chips(page).nth(6)).not.toHaveAttribute('data-hot', /.*/);
    await expect(title(page)).toHaveText(Q.notify, { timeout: 30_000 });   // and Studio read it as the answer to the number: the question after it
    await expect(hot(page)).toHaveCount(0);
    const { snaps } = await stopped(page);
    const waiting = snaps.findIndex((s) => s.think);
    expect(waiting).toBeGreaterThan(-1);
    expect(snaps.slice(waiting).filter((s) => s.q === Q.missed), 'the question that was answered is not drawn again').toEqual([]);
    const lit = snaps.findIndex((s) => s.hot === words);
    expect(lit, 'the words were the hot chip').toBeGreaterThan(-1);
    expect(snaps.slice(lit).filter((s) => s.hot !== words && s.q !== Q.notify).map((s) => s.hot), 'notes, from the words being hot until the next question, in which another chip was').toEqual([]);
    expect(sent.map((p) => p.text)).toEqual(['Ask them to rebook', words]);
    expect('pick' in sent[1], 'typed words are sent with no pick').toBe(false);
    await expect(toasts(page)).toHaveCount(0);
    await expect(input(page)).toHaveValue('');
  });

  test('an event the page cannot read, a frame with its words or its answers missing, neither blanks the page nor fails the turn', async ({ page, request }) => {
    await harbour(request);
    const errors = consoleErrors(page);
    const frame = (e: object) => `data: ${JSON.stringify(e)}\n\n`;
    await page.route(MESSAGES, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const res = await route.fetch(), body = await res.text(), at = body.indexOf('data: {"type":"question.done"');
      expect(at, 'the stream has its question').toBeGreaterThan(-1);
      await route.fulfill({
        response: res,
        body: frame({ type: 'interview.thinking' }) + frame({ type: 'question.delta' }) + body.slice(0, at)
          + frame({ type: 'question.done', id: 'msg_broken', dimension: 'rules', text: 'A question with no answers' }) + frame({ type: 'brief.patch' }) + frame({ type: 'nonsense' }) + body.slice(at),
      });
    });
    await open(page);
    await page.keyboard.press('1');
    await expect(think(page)).toBeVisible();
    await expect(rail(page)).toBeVisible();
    await expect(title(page)).toHaveText(Q.length, { timeout: 20_000 });   // the real question, not the one that could not be read
    await expect(rail(page).locator('.k-dial')).toBeVisible();
    await expect(chips(page)).toHaveCount(7);
    await expect(toasts(page)).toHaveCount(0);
    await expect(input(page)).toHaveValue('');
    expect(await page.locator('.s-thread, .k-composer').count()).toBe(2);   // nothing fell over
    expect(errors).toEqual([]);
    await page.keyboard.press('Enter');   // and the next answer goes as ever
    await expect(title(page)).toHaveText(Q.notify, { timeout: 20_000 });
  });

  test('at 390px wide every control is usable with no sideways scroll, and the send button never cuts its words', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await harbour(request);
    await open(page);
    const sent = posts(page);
    /** Nothing is wider than the page, the rail and its control are inside it, and the send button (when there is one) shows all of its words. */
    const fits = async (words?: string) => {
      const m = await page.evaluate(() => {
        const w = innerWidth, doc = document.documentElement, thread = document.querySelector('.s-thread')!;
        const out = [...document.querySelectorAll('.s-thread .k-ask__q, .s-thread .k-ask .k-tile, .s-thread .k-ask .k-dial, .s-thread .k-ask .k-starter, .s-thread .k-ask .k-answer-send, .s-thread .k-ask .k-ask__decide')]
          .filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > w + 0.5; }).map((e) => e.className);
        const b = document.querySelector<HTMLElement>('.s-thread .k-answer-send'), label = b?.querySelector<HTMLElement>('span:not(.k-kbd)');
        return {
          page: [doc.scrollWidth, w, document.body.scrollWidth], rail: [thread.scrollWidth, thread.clientWidth], out,
          send: b && label ? { box: [b.scrollWidth, b.clientWidth], label: [label.scrollWidth, label.clientWidth], text: label.textContent, h: b.getBoundingClientRect().height, lines: Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight)) } : null,
        };
      });
      expect(m.page[0], 'the page scrolls sideways').toBeLessThanOrEqual(m.page[1]);
      expect(m.page[2]).toBeLessThanOrEqual(m.page[1]);
      expect(m.rail[0], 'the rail scrolls sideways').toBeLessThanOrEqual(m.rail[1]);
      expect(m.out, 'pieces outside the page').toEqual([]);
      if (words) {
        expect(m.send, 'a send button').not.toBeNull();
        expect(m.send!.text).toBe(words);
        expect(m.send!.box[0], 'the button cuts its words').toBeLessThanOrEqual(m.send!.box[1]);
        expect(m.send!.label[0], 'the words are cut').toBeLessThanOrEqual(m.send!.label[1]);
      } else expect(m.send).toBeNull();
    };
    // a choice
    await expect(title(page)).toHaveText(Q.missed);
    await fits();
    await expect(tiles(page)).toHaveCount(3);
    for (const t of await tiles(page).all()) expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await tiles(page).nth(1).click();
    // a number: typed, stepped, then sent
    await expect(title(page)).toHaveText(Q.length, { timeout: 15_000 });
    await fits('45 minutes');
    await rail(page).getByRole('button', { name: 'More' }).click();
    await expect(send(page)).toHaveText(/^50 minutes/);
    await fits('50 minutes');
    await field(page).fill('1000');
    await fits('1000 minutes');   // a wide one
    await field(page).fill('50');
    await send(page).click();
    // several: all four on, the longest answer there is
    await expect(title(page)).toHaveText(Q.notify, { timeout: 15_000 });
    await fits('The patient, The physio');
    for (const i of [1, 3]) await tiles(page).nth(i).click();
    await fits('The patient, Front desk, The physio, Operations manager');
    await send(page).click();
    // yes or no: two tiles, side by side
    await expect(title(page)).toHaveText(Q.myday, { timeout: 15_000 });
    await fits();
    const [a, b] = [(await tiles(page).nth(0).boundingBox())!, (await tiles(page).nth(1).boundingBox())!];
    expect(a.x + a.width, 'the two tiles do not run into each other').toBeLessThanOrEqual(b.x + 0.5);
    await tiles(page).first().click();
    // a scale: a press on the track, then send
    await expect(title(page)).toHaveText(Q.invoice, { timeout: 15_000 });
    await fits('Choose notes');
    const track = (await rail(page).locator('.k-dial__track').boundingBox())!;
    await page.mouse.click(track.x + track.width - 20, track.y + track.height / 2);
    await expect(send(page)).toHaveText(/^Choose anything/);
    await fits('Choose anything');
    await send(page).click();
    // words
    await expect(title(page)).toHaveText(Q.hello, { timeout: 15_000 });
    await fits();
    await expect(rail(page).locator('.k-starter')).toHaveCount(2);
    for (const t of await rail(page).locator('.k-starter').all()) expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(36);
    await rail(page).locator('.k-starter').first().click();
    await expect.poll(() => sent.length).toBe(6);
    expect(sent.map((p) => p.text)).toEqual(['Charge a £20 fee', '50 minutes', 'The patient, Front desk, The physio, Operations manager', 'Yes', 'Anything', 'Book a physio in two minutes']);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('keys: a digit picks, toggles or sets a stop, Enter sends, and neither the top bar, the composer, a typed digit nor an open dialog answers', async ({ page, request }) => {
    await harbour(request);
    const sent = posts(page);
    await open(page);
    const still = async (n: number) => { await page.waitForTimeout(250); expect(sent, 'an answer went').toHaveLength(n); };
    // a choice: a digit typed in the composer is a digit
    await expect(title(page)).toHaveText(Q.missed);
    await input(page).click();
    await page.keyboard.press('1');
    await expect(input(page)).toHaveValue('1');
    await still(0);
    await input(page).fill('');
    await page.keyboard.press('Enter');   // empty: nothing to send
    await still(0);
    await input(page).blur();
    // a dialog over the page: a digit typed in it, and a digit pressed with focus on the page behind it, answer nothing
    await page.keyboard.press('Control+k');
    const menu = page.getByRole('dialog', { name: 'Command menu' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('1');
    await still(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('2');
    await still(0);
    await expect(menu).toBeVisible();
    await menu.getByRole('combobox').focus();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(title(page)).toHaveText(Q.missed);
    // 1 to N pick; a digit past N does nothing
    await page.keyboard.press('9');
    await page.keyboard.press('0');
    await still(0);
    await page.keyboard.press('2');
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toEqual({ text: 'Charge a £20 fee', pick: { message: expect.any(String), option: 1 } });
    // a number: Enter sends it, from its field
    await expect(title(page)).toHaveText(Q.length, { timeout: 15_000 });
    await page.keyboard.press('1');   // nothing to pick here
    await still(1);
    await field(page).press('Enter');
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].text).toBe('45 minutes');
    // several: a digit toggles, Enter sends; with focus in the top bar or the composer it does not
    await expect(title(page)).toHaveText(Q.notify, { timeout: 15_000 });
    await expect(tiles(page).nth(1)).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('2');
    await expect(tiles(page).nth(1)).toHaveAttribute('aria-checked', 'true');
    await expect(send(page)).toHaveText(/^The patient, Front desk, The physio/);
    await page.keyboard.press('1');
    await expect(tiles(page).nth(0)).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('1');
    await expect(tiles(page).nth(0)).toHaveAttribute('aria-checked', 'true');
    await page.locator('.k-topbar .k-seg__item').first().focus();
    await page.keyboard.press('Enter');
    await still(2);
    await input(page).click();
    await page.keyboard.press('Enter');
    await still(2);
    await input(page).blur();
    await page.keyboard.press('Enter');
    await expect.poll(() => sent.length).toBe(3);
    expect(sent[2]).toEqual({ text: 'The patient, Front desk, The physio', pick: { message: expect.any(String), options: [0, 1, 2] } });
    // yes or no
    await expect(title(page)).toHaveText(Q.myday, { timeout: 15_000 });
    await page.keyboard.press('1');
    await expect.poll(() => sent.length).toBe(4);
    expect(sent[3].text).toBe('Yes');
    // a scale: a digit sets the stop, Enter sends it
    await expect(title(page)).toHaveText(Q.invoice, { timeout: 15_000 });
    await page.keyboard.press('4');
    await expect(send(page)).toHaveText(/^Choose anything/);
    await still(4);
    await page.keyboard.press('Enter');
    await expect.poll(() => sent.length).toBe(5);
    expect(sent[4]).toEqual({ text: 'Anything', pick: { message: expect.any(String), option: 3 } });
    // words: the composer is the control and has the cursor once the question is the open one, so a digit is a digit there. It picks no starter and sends nothing
    // (waited for: pressed in the moment before the cursor moves, the same key goes to the page instead, and the test would read either as a pass)
    await expect(title(page)).toHaveText(Q.hello, { timeout: 15_000 });
    await expect(input(page)).toBeFocused();
    await page.keyboard.press('1');
    await expect(input(page)).toHaveValue('1');
    await still(5);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('focus: it stays in the rail through an answer sent by key and lands on the next question’s control, and a composer that had it keeps it', async ({ page, request }) => {
    await harbour(request);
    await open(page);
    await record(page, 'cinder', 25);
    const sees = async () => (await noted(page)).length;
    const turn = async (from: number, next: string, lands: string) => {
      await expect(title(page)).toHaveText(next, { timeout: 15_000 });
      await expect.poll(() => page.evaluate(() => `${document.activeElement?.tagName.toLowerCase()}.${document.activeElement?.className}`)).toContain(lands);
      const during = (await noted(page)).slice(from).filter((s) => s.think);
      expect(during.length, 'the wait was seen').toBeGreaterThan(5);
      expect(during.filter((s) => !s.rail).map((s) => s.focus), 'frames of the wait in which focus was outside the rail').toEqual([]);
    };
    // by key from a tile
    await tiles(page).first().focus();
    let from = await sees();
    await page.keyboard.press('2');
    await turn(from, Q.length, 'k-dial__n');
    // by Enter from the number's field
    from = await sees();
    await page.keyboard.press('Enter');
    await turn(from, Q.notify, 'k-tile');
    // the composer had it: it is not moved, in the wait or when the question comes
    await input(page).click();
    await input(page).fill('The patient');
    from = await sees();
    await input(page).press('Enter');
    await expect(title(page)).toHaveText(Q.myday, { timeout: 15_000 });
    await page.waitForTimeout(300);
    const { snaps } = await stopped(page);
    const after = snaps.slice(from);
    expect(after.filter((s) => s.think).length, 'the wait was seen').toBeGreaterThan(5);
    expect(after.filter((s) => !s.focus.startsWith('textarea.k-composer__input')).map((s) => s.focus), 'frames in which focus left the composer').toEqual([]);
    expect(await page.evaluate(() => document.activeElement === document.querySelector('.k-composer__input'))).toBe(true);
  });

  test('the rail does not jump when a question gives way to the wait, and under reduced motion nothing is animated', async ({ page, request }) => {
    await page.addInitScript(() => {   // every animation started on the idea or the trail, as it is asked for
      const w = window as unknown as { __started: string[] };
      w.__started = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...a: Parameters<Element['animate']>) {
        if (this.matches('.k-trail, .k-trail__first')) w.__started.push(this.className);
        return animate.apply(this, a);
      };
    });
    const pass = async (reduced: boolean) => {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await harbour(request, 'real');
      await open(page);
      await record(page, 'cinder', 0);
      await page.waitForTimeout(300);
      await page.keyboard.press('1');
      await expect(think(page)).toBeVisible();
      await page.waitForTimeout(900);
      const { snaps } = await stopped(page);
      const started = await page.evaluate(() => (window as unknown as { __started: string[] }).__started);
      const wait = snaps.findIndex((s) => s.think);
      expect(wait, 'the wait was drawn').toBeGreaterThan(0);
      const upto = snaps.filter((s) => s.t <= snaps[wait].t + 700);   // from before the press until the wait has been there a while
      const moves = upto.flatMap((s, i) => (i && s.trail !== null && upto[i - 1].trail !== null && s.anim === 0 ? [Math.abs(s.trail - upto[i - 1].trail!)] : []));
      const far = Math.max(0, ...upto.flatMap((s) => (s.trail === null ? [] : [Math.abs(s.trail - snaps[0].trail!)])));
      return { started, moves, frames: upto.length, animated: upto.filter((s) => s.anim > 0).length, far };
    };
    const calm = await pass(false);
    expect(calm.frames, 'frames sampled').toBeGreaterThan(30);
    expect(calm.far, 'the trail ends well away from where it was (the question was taller than the wait)').toBeGreaterThan(40);
    expect(calm.moves.filter((by) => by > 40), 'moves, in frames with no animation running on the trail, of more than 40px').toEqual([]);
    const still = await pass(true);
    expect(still.started, 'animations started on the idea or the trail under reduced motion').toEqual([]);
    expect(still.animated, 'frames with an animation running on the trail under reduced motion').toBe(0);
  });
});

/* ---------------------------------------------------------------- the play: with each body that can be on the page */

/** The character is on its feet on the composer, in one note of the page (its feet at the composer's top, over its width). */
const home = (s: Snap) => !!s.hit && !!s.comp && s.hit.b >= s.comp.t - 20 && s.hit.b <= s.comp.t + 6 && (s.hit.l + s.hit.r) / 2 >= s.comp.l && (s.hit.l + s.hit.r) / 2 <= s.comp.r;

/** What the character plays, with `who` on the page: words typed through the wait, reduced motion, and the move to the next question. */
function playing(who: Who) {
  test('words typed during the wait are never covered by the character or a spark, and are not lost when the question arrives', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page, who);
    await record(page, who);
    await page.keyboard.press('1');
    await expect(think(page)).toBeVisible();
    const words = 'Charge it, but waive it for regulars';
    await input(page).click();
    await input(page).pressSequentially(words, { delay: 15 });
    await expect(title(page)).toHaveText(Q.length, { timeout: 25_000 });
    await page.waitForTimeout(500);
    const { snaps } = await stopped(page);
    const typing = snaps.filter((s) => s.typed === words && s.input);
    expect(typing.length, 'notes taken while the words were in the composer').toBeGreaterThan(40);
    expect(typing.some((s) => s.air > 0), 'the sparks were in the air meanwhile').toBe(true);
    if (who === 'bisque') expect(snaps.some((s) => s.rings > 0), 'its own play ran: an orbit ring was drawn').toBe(true);   // (only Bisque's play draws rings: the shared juggle never does)
    else expect(snaps.filter((s) => s.rings), 'rings drawn by a character that has none').toEqual([]);
    expect(typing.some((s) => s.hit && s.comp && !home({ ...s, hit: s.hit })), 'the character was away from the composer for a while').toBe(true);
    expect(typing.filter((s) => s.sparks.some((k) => overlap(k, s.input!))).map((s) => s.sparks), 'notes in which a spark was over the words').toEqual([]);
    expect(typing.filter((s) => s.hit && overlap(s.hit, s.input!)).map((s) => s.hit), 'notes in which the character was over the words').toEqual([]);
    await expect(input(page)).toHaveValue(words);   // what they were writing is theirs when the question comes
    await expect(input(page)).toBeFocused();
    await expect(toasts(page)).toHaveCount(0);
  });

  test('under reduced motion there is never a spark, the character stays on the composer, and each answer ends on the next question', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await harbour(request);
    await open(page, who);
    await record(page, who, 30);
    const steps: [string, string][] = [['1', Q.length], ['Enter', Q.notify], ['Enter', Q.myday], ['1', Q.invoice], ['Enter', Q.hello]];
    for (const [key, next] of steps) {
      await page.keyboard.press(key);
      await expect(title(page)).toHaveText(next, { timeout: 20_000 });
    }
    await rail(page).locator('.k-starter').first().click();   // and the last one, as a press
    await expect(rail(page).locator('.k-ask__think, .k-ask__q')).toHaveCount(0, { timeout: 20_000 });   // the interview's last answer was read: no question is left, and nothing is being read
    await page.waitForTimeout(300);
    const { snaps, made } = await stopped(page);
    expect(made, 'sparks ever added to the page').toBe(0);
    expect(snaps.filter((s) => s.sparks.length), 'notes with a spark in the air').toEqual([]);
    expect(snaps.filter((s) => s.think).length, 'the waits were seen').toBeGreaterThan(10);
    expect(snaps.filter((s) => s.rows.length).length, 'what Studio wrote shows as rows').toBeGreaterThan(5);
    expect(snaps.filter((s) => s.hit && s.comp && s.hit.b < s.comp.t - 50).map((s) => s.hit), 'notes in which the character was well off the composer').toEqual([]);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('once Studio starts the next question the character is at home and stays there until it arrives, and then no spark is over the new control', async ({ page, request }) => {
    await harbour(request, 'real');
    await open(page, who);
    await record(page, who);
    await page.keyboard.press('1');
    await expect(title(page)).toHaveText(Q.length, { timeout: 25_000 });
    await page.waitForTimeout(1600);
    const { snaps } = await stopped(page);
    const choosing = snaps.findIndex((s) => s.think === 'Choosing the next question'), arrived = snaps.findIndex((s) => s.q === Q.length);
    expect(choosing, 'the next question was being chosen').toBeGreaterThan(0);
    expect(arrived).toBeGreaterThan(choosing);
    const back = snaps.findIndex((s, i) => i >= choosing && home(s));
    expect(back, 'it came home').toBeGreaterThan(-1);
    expect(snaps[back].t - snaps[choosing].t, 'ms from the question being chosen to the character being home').toBeLessThan(1500);
    expect(snaps.slice(back, arrived + 1).filter((s) => !home(s)).map((s) => s.hit), 'notes, between being home and the question arriving, in which it was away').toEqual([]);
    const after = snaps.slice(arrived).filter((s) => s.t <= snaps[arrived].t + 1500);
    // the notes cover the 1.5 s without a blind stretch (a body drawn in software, on a busy machine, notes slowly: how many there are is the machine's, a spark that could hide between two is not)
    expect(after.length, 'notes in the 1.5 s after the question arrived').toBeGreaterThan(6);
    expect(Math.max(...after.slice(1).map((s, i) => s.t - after[i].t)), 'the longest ms between two notes').toBeLessThan(450);
    expect(snaps.at(-1)!.t - snaps[arrived].t).toBeGreaterThan(1400);
    expect(after.filter((s) => s.sparks.some((k) => s.ctl.some((c) => overlap(k, c)))).map((s) => ({ at: Math.round(s.t - snaps[arrived].t), sparks: s.sparks })), 'notes with a spark over the new control').toEqual([]);
    expect(after.filter((s) => s.hit && s.ctl.some((c) => overlap(s.hit!, c))).length, 'notes in which the character was over the new control').toBe(0);
    await expect(toasts(page)).toHaveCount(0);
  });
}

/**
 * What a landing does while its target is in the page, and when it goes (design §4.4, contract-gather D8: the landing follows its target while the target is in
 * the page, and a target that goes fades it out over .3 s where it last was; it never jumps to the window's middle). The wait-lab (`/dev/interview`) throws each
 * spark at a map piece and asks `to()` for it with `el.isConnected ? midOf(el) : null`, as the brief does for a section. The page here, in the frame after the first
 * bead appears, scrolls the map's panel a few px (the bead must go with its piece), then takes the piece away (a bead stays up to 2.35 s, so it is far from its natural
 * end), and notes the bead and every other landing then in the page, once a frame, until they are gone.
 */
type Gone = {
  error?: string;
  /** The panel was scrolled `scrolled` px under the bead, and the bead moved up `moved` px with it, in `frames` frames. */
  followed: { scrolled: number; moved: number; frames: number };
  /** Where the bead was when its piece went, and the piece's box. */
  start: { x: number; y: number }; former: R;
  /** The bead each frame: ms since the piece went, its middle, its opacity. */
  samples: { t: number; x: number; y: number; o: number }[];
  /** The landings that were on that piece when it went, and when each left the page (ms; null: still there after 3 s). */
  left: { kind: string | undefined; at: number | null }[];
};
const SCROLL_BY = 12;
const armRemoval = (page: Page, by: number) => page.evaluate((by) => {
  const w = window as unknown as { __gone: Gone | 'armed' | null };
  w.__gone = 'armed';
  const none = { scrolled: 0, moved: 0, frames: 0 }, empty = { l: 0, t: 0, r: 0, b: 0 };
  const mo = new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (!(n instanceof HTMLElement) || !n.matches('.s-land[data-kind="bead"]')) continue;
      mo.disconnect();
      requestAnimationFrame(() => {   // after its first frame has placed it
        const box = (r: DOMRect) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
        const mid = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
        const first = mid(n), piece = document.elementsFromPoint(first.x, first.y).map((e) => e.closest('[data-lab]')).find(Boolean) as HTMLElement | undefined;
        const fail = (error: string) => { w.__gone = { error, followed: none, start: first, former: empty, samples: [], left: [] }; };
        if (!piece) return fail(`no map piece under the bead at ${first.x.toFixed(0)}, ${first.y.toFixed(0)}`);
        const panel = piece.closest<HTMLElement>('.wl-panel');
        if (!panel) return fail('the piece is not in the map panel');
        if (panel.scrollHeight - panel.clientHeight < 4 * by) { const room = document.createElement('div'); room.style.height = '400px'; panel.append(room); }   // (a window tall enough for the map to fit: give it room to scroll)
        const was = panel.scrollTop;
        panel.scrollTop = was + by;
        const scrolled = panel.scrollTop - was;
        let frames = 0;
        const follow = () => {   // the bead goes with its piece: up by what the panel scrolled (a few frames, and its own settling is under 2 px)
          const moved = first.y - mid(n).y;
          if (Math.abs(moved - scrolled) < 3 || ++frames > 90) return gone({ scrolled, moved, frames });
          requestAnimationFrame(follow);
        };
        const gone = (followed: Gone['followed']) => {
          const start = mid(n), former = box(piece.getBoundingClientRect());
          // the landings on this piece (a bead, its mark): another throw's landing, on another piece, is not affected by this one going
          const present = [...document.querySelectorAll<HTMLElement>('.s-land')].filter((e) => { const m = mid(e); return m.x >= former.l - 12 && m.x <= former.r + 12 && m.y >= former.t - 12 && m.y <= former.b + 12; });
          const left: Gone['left'] = present.map((e) => ({ kind: e.dataset.kind, at: null })), samples: Gone['samples'] = [], t0 = performance.now();
          piece.remove();
          const tick = () => {
            const t = performance.now() - t0;
            present.forEach((e, i) => { if (!e.isConnected && left[i].at === null) left[i].at = t; });
            if (n.isConnected) samples.push({ t, ...mid(n), o: +getComputedStyle(n).opacity });
            if (left.every((l) => l.at !== null) || t > 3000) { w.__gone = { followed, start, former, samples, left }; return; }
            requestAnimationFrame(tick);
          };
          tick();
        };
        follow();
      });
      return;
    }
  });
  mo.observe(document.body, { childList: true });
}, by);
function lingering(who: 'gather' | 'bisque') {
  test('a landing follows its target while it is in the page, and when the target goes it is faded out where it was, in about .3 s, and does not jump', async ({ page }) => {
    await open(page, who, '/dev/interview');
    await armRemoval(page, SCROLL_BY);
    await page.keyboard.press('1');
    await page.waitForFunction(() => { const g = (window as unknown as { __gone: unknown }).__gone; return !!g && g !== 'armed'; }, undefined, { timeout: 45_000 });
    const g = (await page.evaluate(() => (window as unknown as { __gone: Gone }).__gone)) as Gone;
    expect(g.error).toBeUndefined();
    const { former, start, samples, followed } = g;
    // it follows: the map's panel scrolled under it, and it went up with its piece
    expect(followed.scrolled, 'px the map panel scrolled').toBeGreaterThanOrEqual(SCROLL_BY - 1);
    expect(Math.abs(followed.moved - followed.scrolled), `px the bead was short of or past its piece's move (it moved ${followed.moved.toFixed(1)}, in ${followed.frames} frames)`).toBeLessThan(3);
    // the check means something: the piece is far from where a jump to the window's middle would land (its box less 12 px of slack does not hold the middle, nor is the bead within 28 px of it)
    const view = page.viewportSize()!, [mx, my] = [view.width / 2, view.height / 2];
    expect(former.l - 12 < mx && former.r + 12 > mx && former.t - 12 < my && former.b + 12 > my, 'the piece is at the window’s middle').toBe(false);
    expect(Math.hypot(start.x - mx, start.y - my), 'px from the bead to the window’s middle').toBeGreaterThan(28);
    // a fade is frames, not a step: at about 20 frames a second (Kiln's run caps a frame at .05 s) .3 s is six or more of them
    expect(samples.length, 'frames noted while it faded').toBeGreaterThanOrEqual(5);
    expect(samples.some((s) => s.o > .05 && s.o < .95), 'a frame part way through the fade').toBe(true);
    // where it was: inside the box its piece had, the whole way (a settling bead moves a few px; a jump to the middle or to 0, 0 is far more)
    const off = samples.map((s) => ({ t: Math.round(s.t), x: Math.round(s.x), y: Math.round(s.y) })).filter((s) => s.x < former.l - 12 || s.x > former.r + 12 || s.y < former.t - 12 || s.y > former.b + 12);
    expect(off, `frames in which the bead was away from where its piece was (${JSON.stringify(former)})`).toEqual([]);
    expect(Math.max(...samples.map((s) => Math.hypot(s.x - start.x, s.y - start.y))), 'px it moved while it faded').toBeLessThan(16);
    // fading: the opacity only goes down, and it is nearly nothing at the last frame
    expect(samples.filter((s, i) => i && s.o > samples[i - 1].o + .02).map((s) => s.t), 'frames in which it got brighter').toEqual([]);
    expect(samples.at(-1)!.o, 'its last opacity').toBeLessThan(.2);
    // about .3 s: not a pop (over 100 ms) and nowhere near its own end, which was about 2.3 s off. Kiln's run caps a frame at .05 s, so a fade of .3 s is six frames
    // at the least, and on a page drawn in software under load (5 to 8 frames a second) it takes about a second: measured 390 to 430 ms on a quiet machine, 960 ms on
    // a busy one. So the bound is .8 s, or twelve of this page's own frames if those are longer: the fling spends a frame finding its target gone, then the six of the fade, then the sampler sees it gone, so seven or eight frames, and a slow stretch can skew the median below the mean; a 2.3 s linger is about 46 capped frames, so twelve still tells a fade from it
    const gaps = samples.slice(1).map((s, i) => s.t - samples[i].t).sort((a, b) => a - b), frame = gaps[gaps.length >> 1] ?? 0, limit = Math.max(800, 12 * frame);
    const bead = g.left.find((l) => l.kind === 'bead')!;
    expect(bead.at, 'ms for the bead to be gone').not.toBeNull();
    expect(bead.at!, 'ms for the bead to be gone').toBeGreaterThan(100);
    expect(bead.at!, `ms for the bead to be gone (the limit is .8 s or twelve of its frames, ${Math.round(frame)} ms each here)`).toBeLessThan(limit);
    // and every other landing on that piece (its mark) goes with it, none of it left hanging over a target that is gone
    expect(g.left.filter((l) => l.at === null || l.at > limit), `landings on the piece still there ${Math.round(limit)} ms after it went`).toEqual([]);
    expect(await page.locator('.k-toast').count()).toBe(0);
  });
}

/* ---------------------------------------------------------------- Gather: the same, with a 3D body */

test.describe('with Cinder on the page, what it plays', () => {
  test.beforeEach(async ({ page }) => { await character(page, 'cinder'); });
  playing('cinder');
});

test.describe('with Gather on the page, what it plays', () => {
  test.use({ body: 'gather' });
  test.describe.configure({ timeout: 90_000 });
  test.beforeEach(async ({ page }) => { await character(page, 'gather'); });
  playing('gather');
  lingering('gather');
});

/* ---------------------------------------------------------------- Bisque: the same, with its own play */

test.describe('with Bisque on the page, what it plays', () => {
  test.use({ body: 'gather' });
  test.describe.configure({ timeout: 90_000 });
  test.beforeEach(async ({ page }) => { await character(page, 'bisque'); });
  playing('bisque');
  lingering('bisque');
});
