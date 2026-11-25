import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, held, consoleErrors } from '../fixtures';
import { CREATURE, DRAWN, isShown } from '../creature-kit';

/**
 * The bad states and the edges of an app's interview in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2 to C5), against
 * the mock: a read that fails while the page follows it, a stream that drops in the middle of a read, answers the server refuses, a second press, the round on a
 * phone, the keys of the card, reduced motion, and the page's character (Cinder, and Gather and Bisque where it matters), which never covers the round. The mock's
 * Harbour (`_scenario` DRAFTING) waits with its round of three questions (a choice, a number, a pick-several), or with `interview: 'reading'` Studio reads it now
 * (`fail`: the read stops after its first write), `stalled` a read that stopped (src/lib/mock/studio/batch-runs.ts). The wait-lab (`/dev/interview`) keeps the
 * per-turn rail a website's interview has, and what a landing does is measured there.
 */
const MOCK = '/api/mock/studio';
const EVENTS = /\/projects\/harbour\/interview\/events$/;
const ANSWERS = /\/projects\/harbour\/answers$/;
const SLOW = 'Studio took too long writing the brief. Try again.';
const ANSWERED = 'These questions were already answered. Reload the page.';
type Who = 'cinder' | 'gather' | 'bisque';
/** What a body needs to be drawn in software (the `creature` project's launch args, playwright.config.ts). */
const SOFTWARE_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

// (a launch option cannot be set for one group of tests: the whole file is drawn in software, which a page with no 3D body does not notice)
test.use({ launchOptions: { args: SOFTWARE_GL } });

const rail = (page: Page) => page.locator('.s-thread');
const card = (page: Page) => rail(page).locator('.k-batch').filter({ has: page.getByRole('tablist', { name: 'Studio’s questions', exact: true }) });
const tabs = (page: Page) => card(page).getByRole('tab');
const tiles = (page: Page) => card(page).locator('.k-tile');
const other = (page: Page) => card(page).locator('.k-batch__other input');
const think = (page: Page) => rail(page).locator('.k-msg__think[data-state="live"]');
const input = (page: Page) => page.locator('.k-composer__input');
const toasts = (page: Page) => page.locator('.k-toast');
const approval = (page: Page) => page.getByRole('group', { name: 'The brief is ready to build' });

/** Harbour's interview put where a test wants it (its round waiting by default). */
async function harbour(request: APIRequestContext, o: { interview?: 'reading' | 'asking' | 'done' | 'stalled'; pace?: 'real' | 'slow'; fail?: boolean } = {}) {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', ...o }, maxRetries: 3 })).ok()).toBe(true);
}
/** The answers this page sends (the bodies of its POSTs of a round). */
function posts(page: Page) {
  const sent: Record<string, unknown>[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && ANSWERS.test(r.url())) sent.push(r.postDataJSON()); });
  return sent;
}
/** The page's character is `who` (the fixture's `body` option decides whether a 3D body may be drawn at all). */
async function character(page: Page, who: Who) {
  await page.addInitScript((c) => localStorage.setItem('studio-character', c), who);
}
/** Harbour's page open, its thread there (and `who`, a 3D body, drawn). */
async function open(page: Page, who: Who = 'cinder', path = '/p/harbour') {
  await page.goto(path);
  await expect(rail(page)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  if (who !== 'cinder') await isShown(page, CREATURE, 30_000);
}
/** The wait-lab (a website's per-turn rail) open on its question, the character at home. */
async function openLab(page: Page, who: Who) {
  await page.goto('/dev/interview');
  await expect(rail(page).locator('.k-ask__q')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  if (who !== 'cinder') await isShown(page, CREATURE, 30_000);
  await expect.poll(() => atHome(page, who), { timeout: 10_000 }).toBe(true);
}

/* ---------------------------------------------------------------- what is on the page, noted from inside it */

type R = { l: number; t: number; r: number; b: number };
/** One note of the page: the character's box, the round's card, and what the character has over the page (sparks, and Gather's and Bisque's landings). */
type Snap = { t: number; hit: R | null; card: R | null; over: R[]; comp: R | null };
/**
 * What a character has over the page while it plays: what is in the air (`.s-spark`) and what it leaves where a throw lands (`.s-land`: Gather's and Bisque's
 * beads, marks and flashes, which linger up to 2.35 s). Cinder makes no `.s-land`.
 */
const OVER = '.s-spark, .s-land';
const hitOf = (who: Who) => (who === 'cinder' ? '.k-cinder-live__hit' : '.k-creature__hit');
const overlap = (a: R, b: R) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

/** The character stands on the composer: its feet are at the composer's top (a nod or a hop lifts it a few px) and it is over the composer's width. */
const atHome = (page: Page, who: Who) => page.evaluate((sel) => {
  const h = document.querySelector(sel)?.getBoundingClientRect(), c = document.querySelector('.k-composer')?.getBoundingClientRect();
  return !!h && !!c && h.bottom >= c.top - 20 && h.bottom <= c.top + 6 && h.left + h.width / 2 >= c.left && h.left + h.width / 2 <= c.right;
}, hitOf(who));

/** From now on the page notes, every `every` ms, where the character is, where the round's card is and what is over the page. */
async function record(page: Page, who: Who, every = 50) {
  await page.evaluate(([sel, ms, over]) => {
    const w = window as unknown as { __rec?: { snaps: unknown[]; stop(): void } };
    w.__rec?.stop();
    const snaps: unknown[] = [];
    const box = (el: Element | null) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const cardOf = () => [...document.querySelectorAll('.s-thread .k-batch')].find((b) => b.querySelector('[role="tablist"][aria-label="Studio’s questions"]')) ?? null;
    let live = true, timer = 0;
    const note = () => {
      snaps.push({ t: performance.now(), hit: box(document.querySelector(sel)), card: box(cardOf()), over: [...document.querySelectorAll(over)].map((e) => box(e)!), comp: box(document.querySelector('.k-composer')) });
      if (live) timer = window.setTimeout(note, ms);
    };
    w.__rec = { snaps, stop: () => { live = false; clearTimeout(timer); } };
    note();
  }, [hitOf(who), every, OVER] as const);
}
const stopped = (page: Page) => page.evaluate(() => { const r = (window as unknown as { __rec: { snaps: unknown[]; stop(): void } }).__rec; r.stop(); return r.snaps; }) as Promise<Snap[]>;

test.beforeEach(async ({ page }) => { await page.addInitScript(DRAWN); });
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a held stream or a run in the page goes now, not into the next test
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/* ---------------------------------------------------------------- tests that do not depend on which character it is */

test.describe('an app’s interview, its bad states and its edges, with Cinder on the page', () => {
  test.beforeEach(async ({ page }) => { await character(page, 'cinder'); });

  test('a read that fails while the page follows it: no toast, no spark left, the character home, and the stalled notice says why beside Try again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await harbour(request, { interview: 'reading', pace: 'real', fail: true });
    await open(page);
    await expect(think(page)).toBeVisible();
    const notice = rail(page).locator('.k-notice--danger');
    await expect(notice).toContainText(SLOW, { timeout: 40_000 });
    await expect(notice.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(toasts(page)).toHaveCount(0);
    await expect.poll(() => page.locator('.s-spark').count(), { timeout: 6000 }).toBe(0);
    await expect.poll(() => atHome(page, 'cinder'), { timeout: 15_000 }).toBe(true);
    await expect(input(page)).toHaveAttribute('placeholder', 'Add more, then Studio tries again');
  });

  test('the read’s stream drops while the server goes on reading: no toast, the thread says Studio reads, and the round arrives', async ({ page, request }) => {
    test.setTimeout(60_000);
    await harbour(request, { interview: 'reading', pace: 'real' });
    const cut = await held([{ type: 'interview.thinking', text: 'Reading what you want to build' }], [], { drop: true });
    let first = true;
    try {
      await page.route(EVENTS, (route) => { if (!first) return route.fallback(); first = false; return route.continue({ url: cut.url }); });
      const errors = consoleErrors(page);
      await open(page);
      await expect(think(page)).toContainText('Reading what you want to build');
      cut.release();   // the socket is cut here
      await page.waitForTimeout(600);
      await expect(toasts(page)).toHaveCount(0);
      await expect(think(page)).toBeVisible();   // Studio is still reading: the thread says so, with nothing to answer meanwhile
      await expect(card(page)).toBeVisible({ timeout: 40_000 });
      await expect(toasts(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally {
      await cut.close();
    }
  });

  test('answers the server refuses (409) say so in a toast, and the card keeps what was chosen', async ({ page, request }) => {
    await harbour(request);
    await page.route(ANSWERS, (route) => route.fulfill({ status: 409, json: { message: ANSWERED } }));
    await open(page);
    await expect(card(page)).toBeVisible();
    await other(page).fill('Text them, never call');
    await tabs(page).last().click();
    await card(page).getByRole('button', { name: /^Send answers/ }).click();
    await expect(toasts(page)).toHaveText(ANSWERED);
    await expect(card(page)).toBeVisible();
    await tabs(page).first().click();
    await expect(other(page)).toHaveValue('Text them, never call');
    await expect(approval(page)).toHaveCount(0);
  });

  test('a second press of Send answers, and ⌘↵ after it, send nothing more', async ({ page, request }) => {
    await harbour(request);
    const sent = posts(page);
    await page.route(ANSWERS, async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.fallback(); });   // the answers are on their way for a while
    await open(page);
    await tabs(page).last().click();
    const send = card(page).getByRole('button', { name: /^Send answers/ });
    await send.dblclick();
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(approval(page)).toBeVisible({ timeout: 20_000 });
    expect(sent).toHaveLength(1);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('at 390px wide the round fits: its tabs scroll inside the card, its buttons stay inside it, and the page never scrolls sideways', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await harbour(request);
    await open(page);
    await expect(card(page)).toBeVisible();
    const fits = async () => {
      const m = await card(page).evaluate((el) => {
        const w = innerWidth, doc = document.documentElement, c = el.getBoundingClientRect(), row = el.querySelector('.k-batch__tabs')!;
        const outside = [...el.querySelectorAll('.k-batch__foot .k-btn, .k-tile, .k-batch__other, .k-batch__row')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < c.left - 0.5 || r.right > c.right + 0.5; }).map((e) => e.className);
        return { page: [doc.scrollWidth, w, document.body.scrollWidth], card: [c.left, c.right], row: [row.getBoundingClientRect().right, c.right], outside };
      });
      expect(m.page[0], 'the page scrolls sideways').toBeLessThanOrEqual(m.page[1]);
      expect(m.page[2]).toBeLessThanOrEqual(m.page[1]);
      expect(m.card[0]).toBeGreaterThanOrEqual(0);
      expect(m.card[1]).toBeLessThanOrEqual(390);
      expect(m.row[0], 'the tabs run past the card').toBeLessThanOrEqual(m.row[1] + 0.5);
      expect(m.outside, 'pieces outside the card').toEqual([]);
    };
    await fits();
    for (const t of await tiles(page).all()) expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await tabs(page).nth(2).click();   // the pick-several: its four answers
    await fits();
    await tabs(page).last().click();   // the review, a row per question and the note
    await expect(tabs(page).last()).toBeInViewport();   // the open tab is scrolled into the row's view
    await fits();
  });

  test('on a phone what Studio notes while it reads are the wait’s rows, the character’s perch, inside the page', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await harbour(request, { interview: 'reading', pace: 'real' });
    await open(page);
    await expect(rail(page).locator('.k-made__row').first()).toBeVisible({ timeout: 25_000 });
    await expect(rail(page).locator('.k-noted__row')).toHaveCount(0);   // a desk's plain lines are not drawn on a phone
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(card(page)).toBeVisible({ timeout: 40_000 });
  });

  test('keys: a digit picks and toggles in the open tab; never from the composer, a typed digit or an open dialog; ⌘↵ sends from the card', async ({ page, request }) => {
    await harbour(request);
    const sent = posts(page);
    await open(page);
    await expect(card(page)).toBeVisible();
    const still = async (n: number) => { await page.waitForTimeout(250); expect(sent, 'answers went').toHaveLength(n); };
    // the composer has the cursor: a digit is a digit there, and picks nothing
    await input(page).click();
    await page.keyboard.press('2');
    await expect(input(page)).toHaveValue('2');
    await expect(tiles(page).nth(1)).not.toHaveAttribute('data-picked', /.*/);
    await input(page).fill('');
    await input(page).blur();
    // a dialog over the page: a digit in it answers nothing
    await page.keyboard.press('Control+k');
    const menu = page.getByRole('dialog', { name: 'Command menu' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('2');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(tiles(page).first()).toHaveAttribute('data-picked', '');   // Studio's pick still
    // a digit past the answers does nothing; one of them picks, and the card moves on
    await page.keyboard.press('9');
    await expect(tabs(page).first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('2');
    await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true');
    await card(page).getByRole('button', { name: /^Next$/ }).click();
    // the pick-several: a digit toggles
    await expect(tiles(page).nth(1)).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('2');
    await expect(tiles(page).nth(1)).toHaveAttribute('aria-checked', 'true');
    await still(0);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toEqual({ questionsId: expect.any(String), answers: [{ id: 'missed', selected: ['Charge a £20 fee'], other: '' }, { id: 'notify', selected: ['The patient', 'Front desk', 'The physio'], other: '' }], note: '' });
    await expect(toasts(page)).toHaveCount(0);
  });

  test('under reduced motion nothing on the round moves as it arrives: it fades in where it is, then is still, and there is never a spark', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await harbour(request, { interview: 'reading' });
    await open(page);
    await expect(card(page)).toBeVisible({ timeout: 20_000 });
    // Kiln under reduced motion: movement goes, fades stay (project/README.md, Ask/README.md). The read ends while the page is open (about 5 s at the script's
    // pace), so the card arrives in sight and comes in, here as a fade: what runs on it as it lands may change its opacity and colours, never where it is or its size
    const running = () => card(page).evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').map((a) => ({
      name: a instanceof CSSAnimation ? a.animationName : a instanceof CSSTransition ? a.transitionProperty : a.id,
      props: [...new Set((a.effect as KeyframeEffect | null)?.getKeyframes().flatMap((k) => Object.keys(k)) ?? [])].filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p)),
    })));
    const MOVES = /^(transform|translate|scale|rotate|offset[A-Z]|top|left|right|bottom|inset|margin|filter)/;   // a rise, a slide, a press scale, a blur
    expect((await running()).filter((a) => a.props.some((p) => MOVES.test(p))), 'animations that move the round').toEqual([]);
    // and the fade is over in a beat: nothing goes on running there (a dot that breathes, a rise held back)
    await expect.poll(async () => (await running()).map((a) => a.name), { timeout: 3000 }).toEqual([]);
    await expect.poll(() => page.locator('.s-spark').count()).toBe(0);
  });
});

/* ---------------------------------------------------------------- the play: with each body that can be on the page */

/** What the character plays, with `who` on the page, while Studio reads and when the round arrives. */
function playing(who: Who) {
  test('while Studio reads and when the round arrives, the character never covers the round, nor does anything it throws; then it is home on the composer', async ({ page, request }) => {
    test.setTimeout(90_000);
    await harbour(request, { interview: 'reading', pace: 'real' });
    await open(page, who);
    await record(page, who);
    await expect(card(page)).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(1500);
    const snaps = await stopped(page);
    const shown = snaps.filter((s) => s.card);
    expect(shown.length, 'notes taken with the round on the page').toBeGreaterThan(10);
    expect(shown.filter((s) => s.hit && overlap(s.hit, s.card!)).map((s) => s.hit), 'notes in which the character was over the round').toEqual([]);
    expect(shown.filter((s) => s.over.some((o) => overlap(o, s.card!))).map((s) => s.over), 'notes with something it threw over the round').toEqual([]);
    await expect.poll(() => atHome(page, who), { timeout: 30_000 }).toBe(true);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('under reduced motion there is never a spark while Studio reads, and the round arrives', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await harbour(request, { interview: 'reading' });
    await open(page, who);
    await record(page, who, 30);
    await expect(card(page)).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(300);
    const snaps = await stopped(page);
    expect(snaps.filter((s) => s.over.length), 'notes with a spark in the air').toEqual([]);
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
    await openLab(page, who);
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
