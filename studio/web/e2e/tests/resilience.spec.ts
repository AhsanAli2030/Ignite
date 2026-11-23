import type { APIRequestContext, Page } from '@playwright/test';
import { test, expect, shot, consoleErrors } from '../fixtures';
import {
  MOCK, SCREENS, USER, authApi, axeViolations, boxes, covered, errorsApartFromTheFailure, fail, failEverything, failPath, openScreen, prepare, scenario, slowEverything,
  type Failure,
} from '../resilience-kit';

/**
 * The state matrix on every screen (the plan's addendum): Home, Brief, Plan, Build, App, Settings, Sign in and the website views, each
 * run through route interception. Every case ends the same way: one sentence in the screen's own component, nothing blank, no console
 * error beyond the request the test itself failed, the words the person typed still there, and focus somewhere sensible. A failed
 * request is the browser's own console report ("Failed to load resource"), so those lines are not counted.
 */
test.afterEach(async ({ page }) => {
  await page.goto('about:blank');   // a stream still open goes now, not into the next test's store
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const SENTENCE = {
  down: /couldn’t be loaded because Studio isn’t answering\./,
  '500': /couldn’t be loaded\./,
  malformed: /came back in a form Studio can’t read\./,
};
/**
 * Every open slot has finished unfolding: nothing of it is still moving and its clip shows all that is in it. While it unfolds, the clip has revealed only the top of the
 * notice and the content that slides down under it is what is at the middle of Try again: that is the fold, not a cover, and it lasts a few frames.
 */
const unfolded = (page: Page) => expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.k-notice-slot[data-open]')].every((slot) => !slot.getAnimations().length
  && slot.querySelector('.k-notice-slot__clip')!.clientHeight >= slot.querySelector('.k-notice-slot__in')!.scrollHeight)), { timeout: 5000 }).toBe(true);
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Try again' });
/** The notices on the screen: not the ones in a slot that is folded away (inert). */
const notices = (page: Page) => page.locator('.k-notice:not([inert] .k-notice)');
/** Nothing is blank: the main region has words in it, whatever state it is in. */
const hasWords = async (page: Page) => expect((await page.locator('main').first().innerText()).trim().length).toBeGreaterThan(20);

/* ---------- a screen's first read fails ---------- */
for (const s of SCREENS) {
  test.describe(`${s.id}: the first read fails`, () => {
    for (const how of ['down', '500', 'malformed'] as const) {
      test(`${how}: one sentence in the screen’s own state, Try again lands focus, and the screen loads when Studio answers`, async ({ page, request }) => {
        await prepare(request, s);
        const errors = consoleErrors(page);
        await failEverything(page, how);
        await page.goto(s.path);
        await expect(page.getByText(SENTENCE[how]).first()).toBeVisible();
        await expect(tryAgain(page).first()).toBeVisible();
        await hasWords(page);
        if (s.workspace) await expect(tryAgain(page)).toBeFocused();   // focus lands on the way on
        await shot(page, `resilience-${s.id}-${how}`);
        await page.unrouteAll({ behavior: 'ignoreErrors' });
        await tryAgain(page).first().click();
        await expect(s.loaded(page).first()).toBeVisible();
        await expect(page.getByText(SENTENCE[how])).toHaveCount(0);
        expect(errorsApartFromTheFailure(errors)).toEqual([]);
      });
    }
  });
}

/* ---------- a brief that could not be read is read again by itself ---------- */
test.describe('the brief could not be read at first', () => {
  for (const id of ['brief', 'plan', 'build', 'site-brief', 'site-plan']) {
    test(`${id}: it says so, and when Studio answers again the screen draws itself: no Try again needed`, async ({ page, request }) => {
      test.setTimeout(60_000);
      const s = SCREENS.find((x) => x.id === id)!;
      await prepare(request, s);
      await failPath(page, /\/projects\/[^/]+\/brief$/, '500', ['GET']);
      await page.goto(s.path);
      await expect(page.getByText(/couldn’t be loaded\./).first()).toBeVisible({ timeout: 15_000 });   // it was asked twice, and said so
      await page.unrouteAll({ behavior: 'ignoreErrors' });   // Studio is back: the project and the jobs say so on their next poll, and the brief is asked again with them
      await expect(s.loaded(page).first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(/couldn’t be loaded\./)).toHaveCount(0);
    });
  }
  test('brief: while it keeps failing, the sentence and Try again stay open and still through two tries (it is asked again every 4 s)', async ({ page, request }) => {
    test.setTimeout(60_000);
    const s = SCREENS.find((x) => x.id === 'brief')!;
    await prepare(request, s);
    await failPath(page, /\/projects\/harbour\/brief$/, '500', ['GET']);
    await page.goto(s.path);
    await expect(page.getByText(/couldn’t be loaded\./).first()).toBeVisible({ timeout: 15_000 });
    await expect(tryAgain(page)).toBeFocused();
    let asked = 0;
    page.on('request', (r) => { if (r.method() === 'GET' && new URL(r.url()).pathname === `${MOCK}/projects/harbour/brief`) asked++; });
    // every frame for 9.5 s, which spans two tries: the notice is there, Try again is where it was and has the focus
    const frames = await page.evaluate(async () => {
      const at = (document.querySelector('.s-gone .k-notice__action') as HTMLElement | null)?.getBoundingClientRect().top;
      const bad: string[] = [];
      let n = 0;
      const t0 = performance.now();
      await new Promise<void>((done) => {
        const tick = () => {
          n++;
          const b = document.querySelector<HTMLElement>('.s-gone .k-notice__action');
          if (!b) bad.push(`${Math.round(performance.now() - t0)}ms: no notice`);
          else if (b.getBoundingClientRect().top !== at) bad.push(`${Math.round(performance.now() - t0)}ms: Try again moved`);
          else if (document.activeElement !== b) bad.push(`${Math.round(performance.now() - t0)}ms: Try again lost the focus`);
          if (performance.now() - t0 < 9500) requestAnimationFrame(tick); else done();
        };
        requestAnimationFrame(tick);
      });
      return { n, bad: bad.slice(0, 5) };
    });
    expect(asked).toBeGreaterThanOrEqual(3);   // it was asked again, twice over (each try is asked twice)
    expect(frames.n).toBeGreaterThan(100);
    expect(frames.bad).toEqual([]);
  });
  test('a refusal (403) is the answer: it is not asked again', async ({ page, request }) => {
    const s = SCREENS.find((x) => x.id === 'plan')!;
    await prepare(request, s);
    await failPath(page, /\/projects\/harbour\/brief$/, '403', ['GET']);
    const reads: string[] = [];
    page.on('request', (r) => { if (r.method() === 'GET' && new URL(r.url()).pathname === `${MOCK}/projects/harbour/brief`) reads.push(r.url()); });
    await page.goto(s.path);
    await expect(page.getByText(/couldn’t be loaded|no longer have access|don’t have access/).first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(9000);   // two polls of the others
    expect(reads).toHaveLength(1);
  });
});

/* ---------- JSON that parses and is not what the screen reads ---------- */
test.describe('a payload that does not fit', () => {
  const FORM = /came back in a form Studio can’t read/;
  const cases: [string, string, RegExp, unknown][] = [
    ['home', 'home', /\/projects$/, { projects: [] }],
    ['the project', 'brief', /\/projects\/harbour$/, { slug: 7, nope: true }],
    ['the project’s list of jobs', 'plan', /\/projects\/harbour\/jobs$/, { jobs: [] }],
    ['the brief', 'brief', /\/projects\/harbour\/brief$/, { nope: 1 }],
    ['the conversation', 'brief', /\/projects\/harbour\/messages$/, 'a sentence, not a list'],
    ['the brief of a website', 'site-brief', /\/projects\/marrowgrain\/brief$/, { data: {}, version: 1 }],
  ];
  for (const [what, screen, route, body] of cases) {
    test(`${what} (${screen}): one sentence, never a render that breaks`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      const s = SCREENS.find((x) => x.id === screen)!;
      await prepare(request, s);
      await page.route((u) => u.pathname.startsWith(MOCK) && route.test(u.pathname), (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, json: body }) : r.fallback()));
      await page.goto(s.path);
      await expect(page.getByText(FORM).first()).toBeVisible();
      await expect(page.locator('.k-topbar')).toBeVisible();   // the frame is standing: nothing crashed into the boundary
      await expect(page.getByText('This part of Studio stopped working.')).toHaveCount(0);
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
  }
});

/* ---------- the states on a phone (390 × 844) ---------- */
test.describe('on a phone', () => {
  for (const s of SCREENS) {
    test(`${s.id}: a failed first read is its sentence and Try again, inside the screen`, async ({ page, request }) => {
      await prepare(request, s);
      await page.setViewportSize({ width: 390, height: 844 });
      await failEverything(page, 'down');
      await page.goto(s.path);
      await expect(page.getByText(SENTENCE.down).first()).toBeVisible();
      await expect(tryAgain(page).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const box = (await tryAgain(page).first().boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      await shot(page, `resilience-${s.id}-phone`);
    });
  }
});

/* ---------- 403 and 404 on load ---------- */
test.describe('refused and gone', () => {
  for (const s of SCREENS.filter((x) => x.workspace)) {
    test(`${s.id}: a project that is not there (404) says so and goes back to all projects; one that is closed to you (403) says that`, async ({ page, request }) => {
      await prepare(request, s);
      const errors = consoleErrors(page);
      await failPath(page, /\/projects\/[^/]+$/, '404');
      await page.goto(s.path);
      await expect(page.getByText('This project isn’t here.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'All projects' }).last()).toBeFocused();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await failPath(page, /\/projects\/[^/]+$/, '403');
      await page.reload();
      await expect(page.getByText('You don’t have access to this project.')).toBeVisible();
      await expect(tryAgain(page)).toHaveCount(0);   // asking again will not change a refusal
      await hasWords(page);
      await page.getByRole('button', { name: 'All projects' }).last().click();
      await expect(page).toHaveURL('/');
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
  }

  test('home: a list that is refused (403) or missing (404) is one sentence with the composer still there', async ({ page }) => {
    for (const how of ['403', '404'] as const) {
      await failPath(page, /\/projects$/, how, ['GET']);
      await page.goto('/');
      await expect(page.getByText('Your projects couldn’t be loaded.')).toBeVisible();
      await expect(page.getByRole('textbox', { name: /make/i }).or(page.locator('.k-hstart textarea')).first()).toBeVisible();
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  });

  test('a project deleted while it is open: the frame says so at the next read, and the words in the composer are kept for the project', async ({ page, request }) => {
    await prepare(request, SCREENS.find((x) => x.id === 'app')!);
    await page.goto('/p/harbour?view=app');
    const box = page.getByRole('textbox', { name: 'Message', exact: true });
    await expect(box).toBeVisible();
    await box.fill('Make the waiting room list longer');
    await failPath(page, /\/projects\/harbour$/, '404', ['GET']);
    await expect(page.getByText('This project isn’t here.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('studio.words.harbour'))).toBe('Make the waiting room list longer');
  });
});

/* ---------- a screen that has loaded, and a read that fails after ---------- */
test.describe('a read that fails after the screen loaded', () => {
  for (const s of SCREENS.filter((x) => x.id !== 'settings')) {
    test(`${s.id}: the screen stays, one sentence says it may be out of date, and Try again stays put while it asks`, async ({ page, request }) => {
      test.setTimeout(60_000);
      const errors = consoleErrors(page);
      await openScreen(page, request, s);
      const read = s.workspace ? new RegExp(`/projects/${s.project!.slug}$`) : /\/projects$/;
      await failPath(page, read, '500', ['GET']);
      const stale = page.getByText(/couldn’t be refreshed, so what’s shown may be out of date\./);
      await expect(stale).toBeVisible({ timeout: 20_000 });
      await expect(s.loaded(page).first()).toBeVisible();
      await expect(notices(page)).toHaveCount(1);   // one notice for the region
      await unfolded(page);
      expect(await covered(page)).toEqual([]);   // the sentence is in the flow: it covers no head, no bar, no control, and its own Try again is the thing under the pointer
      await shot(page, `resilience-${s.id}-stale`);
      // Try again while the server is slow: the button does not go anywhere, and says it is busy
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      let release!: () => void;
      const held = new Promise<void>((r) => { release = r; });
      await page.route((u) => read.test(u.pathname), async (r) => { await held; await r.fallback(); });
      const again = tryAgain(page).first();
      await again.click();
      await expect(again).toHaveAttribute('aria-busy', 'true');
      await expect(stale).toBeVisible();
      release();
      await expect(stale).toHaveCount(0);
      await expect(s.loaded(page).first()).toBeVisible();
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
  }
});

/* ---------- a slow network ---------- */
test.describe('a slow network', () => {
  for (const s of SCREENS) {
    test(`${s.id}: a loading state in the screen’s own place, and the frame does not move when the content arrives`, async ({ page, request }) => {
      await prepare(request, s);
      await slowEverything(page, 1500);
      await page.goto(s.path);
      const bar = ['.k-topbar'];
      await expect(page.locator('.k-topbar')).toBeVisible();
      const before = await boxes(page, bar);
      // not blank, waiting: a status that says what for (Settings draws its own skeletons, marked busy)
      await expect(s.id === 'settings' ? page.locator('[aria-busy="true"]').first() : page.getByRole('status').filter({ hasText: /^Loading/ }).first()).toBeAttached();
      await page.waitForTimeout(700);   // the spinner comes in a quarter of a second after the screen starts to wait
      await shot(page, `resilience-${s.id}-slow`);
      await expect(s.loaded(page).first()).toBeVisible({ timeout: 20_000 });
      expect(await boxes(page, bar)).toEqual(before);
    });
  }
});

/* ---------- an action that fails: 500, 409, 422, no answer ---------- */
const WORDS = 'Also let patients book a second visit from the same page';
const composer = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });
const OFFLINE = 'Studio isn’t answering. Try again when it is back.';
const API_409 = 'Something changed while you were working.';
const API_422 = 'That doesn’t fit the plan.';
const toast = (page: Page) => page.locator('.k-toast');
/** The sentence for each failure; the exceptions are the actions whose own words the screens carry. */
type Says = Partial<Record<Failure, string>> & { '500': string };
type Action = {
  id: string;
  screen: string;
  route: RegExp;
  method: string;
  says: Says;
  /** Does the thing; `typed`: the words that were typed to do it and must come back. */
  run: (page: Page) => Promise<void>;
  typed?: boolean;
  more?: object;
  status?: string;
  slug?: string;
};
const type = (words: string) => async (page: Page) => { await composer(page).fill(words); await composer(page).press('Enter'); };
const ACTIONS: Action[] = [
  { id: 'brief: an answer', screen: 'brief', route: /\/messages$/, method: 'POST', says: { '500': 'Studio couldn’t read that.' }, run: type(WORDS), typed: true },
  { id: 'brief: approve', screen: 'brief', route: /\/brief\/approve$/, method: 'POST', says: { '500': 'The brief wasn’t approved.', '409': 'The brief changed while you were approving it. Have a look, then approve again.' }, run: (p) => p.getByRole('button', { name: 'Approve and build' }).click() },
  { id: 'plan: a change in words', screen: 'plan', route: /\/spec\/edit$/, method: 'POST', says: { '500': 'Studio couldn’t start that change.' }, run: type(WORDS), typed: true },
  { id: 'plan: approve', screen: 'plan', route: /\/spec\/approve$/, method: 'POST', says: { '500': 'The plan wasn’t approved.' }, run: (p) => p.getByRole('button', { name: 'Approve the plan and build' }).click() },
  { id: 'build: stop', screen: 'build', route: /\/jobs\/[^/]+\/cancel$/, method: 'POST', says: { '500': 'Studio couldn’t stop.' }, run: (p) => p.getByRole('button', { name: 'Stop', exact: true }).click() },
  { id: 'app: a change', screen: 'app', route: /\/changes$/, method: 'POST', says: { '500': 'Studio couldn’t start that change.', '422': 'One of the images is gone. Attach it again.' }, run: type(WORDS), typed: true },
  { id: 'app: wake it', screen: 'app', route: /\/preview\/wake$/, method: 'POST', says: { '500': 'Studio couldn’t wake the preview.' }, run: (p) => p.getByRole('button', { name: 'Wake it' }).click(), status: 'STOPPED' },
  { id: 'site: an answer', screen: 'site-brief', route: /\/messages$/, method: 'POST', says: { '500': 'Studio couldn’t read that.' }, run: type(WORDS), typed: true },
  { id: 'site: a change', screen: 'site', route: /\/changes$/, method: 'POST', says: { '500': 'Studio couldn’t start that change.', '422': 'One of the images is gone. Attach it again.' }, run: type(WORDS), typed: true },
];
test.describe('an action that fails', () => {
  for (const a of ACTIONS) {
    for (const how of ['500', '409', '422', 'down'] as const) {
      test(`${a.id} (${how}): one sentence in a toast, and ${a.typed ? 'the words are back in the composer' : 'the screen stays as it was'}`, async ({ page, request }) => {
        const s = SCREENS.find((x) => x.id === a.screen)!;
        const errors = consoleErrors(page);
        await prepare(request, s);
        if (a.status) await request.post(`${MOCK}/_scenario`, { data: { slug: s.project!.slug, status: a.status, finished: true, onePlan: true } });
        await page.goto(s.path);
        // ready to act is what the action needs: its button, or the composer once the project is read. The app and the site draw their preview besides, and that takes
        // the longest (the project, a probe of the preview, three redirects, the app's own start: 3 s on a quiet machine, 4 to 5 s on a busy one), so it is not waited for here
        if (a.typed) await expect(composer(page)).toBeEnabled({ timeout: 15_000 });
        else await expect(a.status ? page.getByRole('button', { name: 'Wake it' }) : s.loaded(page).first()).toBeVisible({ timeout: 15_000 });
        await failPath(page, a.route, how, [a.method]);
        await a.run(page);
        const said = a.says[how] ?? { down: OFFLINE, '409': API_409, '422': API_422 }[how as 'down' | '409' | '422'] ?? a.says['500'];
        await expect(toast(page).first()).toHaveText(said);
        await expect(toast(page)).toHaveCount(1);
        if (a.typed) await expect(composer(page)).toHaveValue(WORDS);
        // the screen is still there: the preview document has had the time it takes (above). A sleeping app has no document (nothing is asked of it): its card and Wake it stay
        await expect(a.status ? page.getByRole('button', { name: 'Wake it' }) : s.loaded(page).first()).toBeVisible({ timeout: 15_000 });
        expect(errorsApartFromTheFailure(errors)).toEqual([]);
      });
    }
  }
});

test.describe('a sentence written into the brief that does not save', () => {
  const rule = (page: Page) => page.locator('.s-brief-doc [data-line="rule-0"] .k-briefpiece__text');
  for (const how of ['500', 'down'] as const) {
    test(`${how}: the page goes back to the brief the server has, and the words the person wrote are in the composer`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
      await failPath(page, /\/projects\/harbour\/brief$/, how, ['PATCH']);
      await rule(page).focus();
      await page.keyboard.press('ControlOrMeta+End');
      await page.keyboard.type(' on a Monday');
      await page.keyboard.press('Escape');
      await expect(toast(page)).toHaveText('That change didn’t save.');
      await expect(composer(page)).toHaveValue('A physio is never booked twice at once on a Monday');
      await expect(rule(page)).toHaveText('A physio is never booked twice at once');
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
  }
  test('words Studio is sent to read into the brief that it could not (500): they come back to the composer', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, /\/projects\/harbour\/brief\/edits$/, '500', ['POST']);
    const keeps = page.locator('.s-brief-doc [data-line="keeps"] .k-briefpiece__text');
    await keeps.focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(' and referrals.');
    await page.keyboard.press('Escape');
    await expect(toast(page)).toHaveText('Studio couldn’t read that.');
    await expect(composer(page)).toHaveValue('It keeps patients, appointments, clinics and invoices and referrals.');
  });
});

const homeInput = (page: Page) => page.getByRole('textbox', { name: 'Describe what to build' });
test.describe('an action that fails: Home', () => {
  for (const how of ['500', '409', 'down'] as const) {
    test(`starting a project (${how}): one sentence, and what was written stays in the composer`, async ({ page }) => {
      const errors = consoleErrors(page);
      await page.goto('/');
      await expect(page.locator('.k-plist')).toBeVisible();
      await failPath(page, /\/projects$/, how, ['POST']);
      await homeInput(page).fill('A booking tool for a climbing gym');
      await homeInput(page).press('Enter');
      await expect(toast(page).first()).toHaveText({ '500': 'Studio couldn’t start the project.', '409': API_409, down: OFFLINE }[how]);
      await expect(toast(page)).toHaveCount(1);
      await expect(homeInput(page)).toHaveValue('A booking tool for a climbing gym');
      await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();   // free to try again
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
  }
});

/* ---------- a double click on every primary action asks once ---------- */
test.describe('a double submit', () => {
  const asks = (page: Page, route: RegExp, method = 'POST') => {
    const seen: string[] = [];
    page.on('request', (r) => { if (r.method() === method && route.test(new URL(r.url()).pathname)) seen.push(r.url()); });
    return seen;
  };
  const cases: { id: string; screen: string; route: RegExp; status?: string; more?: object; act: (page: Page) => Promise<void> }[] = [
    { id: 'Start a project', screen: 'home', route: /\/projects$/, act: async (p) => { await homeInput(p).fill('A booking tool for a climbing gym'); await p.getByRole('button', { name: 'Start' }).dblclick(); } },
    { id: 'send an answer', screen: 'brief', route: /\/messages$/, act: async (p) => { await composer(p).fill(WORDS); await composer(p).press('Enter'); await composer(p).press('Enter'); } },
    { id: 'Approve the brief', screen: 'brief', route: /\/brief\/approve$/, act: (p) => p.getByRole('button', { name: 'Approve and build' }).dblclick() },
    { id: 'send a change to the plan', screen: 'plan', route: /\/spec\/edit$/, act: async (p) => { await composer(p).fill(WORDS); await composer(p).press('Enter'); await composer(p).press('Enter'); } },
    { id: 'Approve the plan and build', screen: 'plan', route: /\/spec\/approve$/, act: (p) => p.getByRole('button', { name: 'Approve the plan and build' }).dblclick() },
    { id: 'Stop the build', screen: 'build', route: /\/jobs\/[^/]+\/cancel$/, act: (p) => p.getByRole('button', { name: 'Stop', exact: true }).dblclick() },
    { id: 'send a change', screen: 'app', route: /\/changes$/, act: async (p) => { await composer(p).fill(WORDS); await composer(p).press('Enter'); await composer(p).press('Enter'); } },
    { id: 'Wake it', screen: 'app', route: /\/preview\/wake$/, status: 'STOPPED', act: (p) => p.getByRole('button', { name: 'Wake it' }).dblclick() },
    { id: 'send a change to a site', screen: 'site', route: /\/changes$/, act: async (p) => { await composer(p).fill(WORDS); await composer(p).press('Enter'); await composer(p).press('Enter'); } },
  ];
  for (const c of cases) {
    test(`${c.id}: two quick presses ask once`, async ({ page, request }) => {
      const s = SCREENS.find((x) => x.id === c.screen)!;
      const errors = consoleErrors(page);
      await prepare(request, s);
      if (c.status) await request.post(`${MOCK}/_scenario`, { data: { slug: s.project!.slug, status: c.status, finished: true, onePlan: true } });
      await page.goto(s.path);
      await expect(c.status ? page.getByRole('button', { name: 'Wake it' }) : s.loaded(page).first()).toBeVisible();
      const seen = asks(page, c.route);
      await c.act(page);
      await expect.poll(() => seen.length).toBeGreaterThan(0);
      await page.waitForTimeout(700);   // the second press has had its chance
      expect(seen).toHaveLength(1);
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
  }
});

/* ---------- the session ends ---------- */
test.describe('the session ends', () => {
  test.use({ signedIn: false });
  const SIGNED_IN = { status: 200, json: { user: USER, expiresAt: Date.now() + 900_000 } };
  /** Signed in once, at the start (the fixture's seed would sign them in again on every page load, as a hard redirect makes one), and an API whose session can end. */
  async function endable(page: Page, refresh: 'ends' | 'renews' = 'ends') {
    await page.addInitScript((value) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('auth-storage', value);
    }, JSON.stringify({ state: { user: USER, isAuthenticated: true }, version: 0 }));
    const state = { session: true };
    await authApi(page, (path) => {
      if (path === '/auth/login') { state.session = true; return SIGNED_IN; }
      if (path === '/auth/me') return state.session ? { status: 200, json: { user: USER } } : { status: 401, json: { message: 'Unauthorized' } };
      if (path === '/auth/refresh') return refresh === 'renews' ? { status: 200, json: {} } : { status: 401, json: { message: 'Unauthorized' } };
    });
    return state;
  }
  const signIn = async (page: Page) => {
    await expect(page.getByLabel('Email')).toBeFocused();
    await expect(page.locator('.s-signin-mark .k-cinder svg')).toBeVisible();   // the page is alive (Cinder is drawn once it has hydrated): until then the button submits nothing, by design
    await page.getByLabel('Email').fill('admin@studio.dev');
    await page.getByLabel('Password', { exact: true }).fill('admin123');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  };

  for (const [id, path, status] of [['the Brief', '/p/harbour?view=brief', 'DRAFTING'], ['the Build', '/p/harbour?view=build', 'SPEC_READY'], ['the App', '/p/harbour?view=app', 'LIVE']] as const) {
    test(`${id}: the session ends while words are being written: Sign in keeps the page, and the words are still in the composer after`, async ({ page, request }) => {
      test.setTimeout(60_000);
      const state = await endable(page);
      await scenario(request, 'harbour', status);
      await page.goto(path);
      await expect(composer(page)).toBeVisible();
      await composer(page).fill(WORDS);
      state.session = false;
      await failPath(page, /\/projects\/harbour$/, '401', ['GET']);   // the next read is refused: the poll, within seconds
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await endable(page);
      await signIn(page);
      await expect(page).toHaveURL(path);
      await expect(composer(page)).toHaveValue(WORDS);
    });
  }

  test('Home: the session ends while a project is started: what was written is in the composer after signing in', async ({ page }) => {
    test.setTimeout(60_000);
    const state = await endable(page);
    await page.goto('/');
    await homeInput(page).fill('A booking tool for a climbing gym');
    state.session = false;
    await failPath(page, /\/projects$/, '401', ['POST']);
    await homeInput(page).press('Enter');
    await expect(page).toHaveURL('/login');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await endable(page);
    await signIn(page);
    await expect(page).toHaveURL('/');
    await expect(homeInput(page)).toHaveValue('A booking tool for a climbing gym');
  });

  test('an image being added when the session needs renewing: the upload goes again after the renewal and completes', async ({ page, request }) => {
    test.setTimeout(60_000);
    await endable(page, 'renews');
    await scenario(request, 'harbour', 'LIVE');
    await page.goto('/p/harbour?view=app');
    await expect(composer(page)).toBeVisible();
    let refused = 0, tries = 0;
    await page.route((u) => u.pathname === `${MOCK}/projects/harbour/assets`, (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      tries++;
      if (refused++ === 0) return r.fulfill({ status: 401, json: { message: 'Unauthorized' } });   // the access token ran out between the click and the request
      return r.fallback();
    });
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add images' }).click();
    await (await chooser).setFiles({ name: 'clinic-front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    const chip = page.locator('.k-composer .k-chip[data-state]').first();
    await expect(chip).toHaveAttribute('data-state', 'done');
    expect(tries).toBe(2);   // refused once, sent again, taken
    await chip.getByRole('button', { name: /^Remove/ }).click();   // the mock keeps what it is given: put it back
    await expect(page.locator('.k-composer .k-chip[data-state]')).toHaveCount(0);
  });

  test('an image being added when the session is over: signed out with the page kept, and the words that were typed are still there', async ({ page, request }) => {
    test.setTimeout(60_000);
    await endable(page, 'ends');
    await scenario(request, 'harbour', 'LIVE');
    await page.goto('/p/harbour?view=app');
    await composer(page).fill(WORDS);
    await page.route((u) => u.pathname === `${MOCK}/projects/harbour/assets`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 401, json: { message: 'Unauthorized' } }) : r.fallback()));
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add images' }).click();
    await (await chooser).setFiles({ name: 'clinic-front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent('/p/harbour?view=app')}`, { timeout: 20_000 });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await endable(page);
    await signIn(page);
    await expect(page).toHaveURL('/p/harbour?view=app');
    await expect(composer(page)).toHaveValue(WORDS);
  });
});

/* ---------- offline, then online ---------- */
test.describe('offline, then online', () => {
  const OFFLINE_NOTICE = 'You’re offline. Studio carries on when you’re back.';
  for (const id of ['home', 'brief', 'app', 'settings', 'site']) {
    test(`${id}: the sentence comes with the offline browser, what is shown stays, the words stay, and it all reads again when the connection is back`, async ({ page, request, context }) => {
      test.setTimeout(60_000);
      const s = SCREENS.find((x) => x.id === id)!;
      const errors = consoleErrors(page);
      await openScreen(page, request, s);
      const typed = id === 'home' ? homeInput(page) : id === 'settings' ? null : composer(page);
      if (typed) await typed.fill(WORDS);
      await context.setOffline(true);
      await expect(page.getByText(OFFLINE_NOTICE)).toBeVisible();
      await page.waitForEvent('requestfailed', { predicate: (r) => r.url().includes('/api/mock/'), timeout: 20_000 });   // a poll has failed: the data may be old, and it is not said again
      await expect(page.getByText('Studio isn’t answering, so what’s shown may be out of date.')).toHaveCount(0);   // offline is the known cause: its sentence is the only one
      await expect(notices(page)).toHaveCount(1);
      await expect(s.loaded(page).first()).toBeVisible();   // the last good thing stays
      expect(await covered(page)).toEqual([]);   // and nothing is under the sentence
      if (typed) await expect(typed).toHaveValue(WORDS);
      await shot(page, `resilience-${id}-offline`);
      await context.setOffline(false);
      await expect(page.getByText(OFFLINE_NOTICE)).toHaveCount(0);
      await expect(page.getByText('Studio isn’t answering, so what’s shown may be out of date.')).toHaveCount(0, { timeout: 20_000 });   // read again by itself
      expect(await covered(page)).toEqual([]);
      if (typed) await expect(typed).toHaveValue(WORDS);
      expect(errorsApartFromTheFailure(errors).filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([]);
    });
  }

  test('an action sent while offline says so, and the words come back', async ({ page, request, context }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'plan')!);
    await context.setOffline(true);
    await composer(page).fill(WORDS);
    await composer(page).press('Enter');
    await expect(toast(page).first()).toHaveText(OFFLINE);
    await expect(composer(page)).toHaveValue(WORDS);
    await context.setOffline(false);
  });
});

/* ---------- the stream drops, errs, or the server restarts ---------- */
test.describe('a stream that fails', () => {
  const node = (page: Page, id: string) => page.locator(`.s-bc [data-key="page:${id}"]`);   // a page's card on the Build canvas: `ready` is what the map called `built`
  const lists = (page: Page) => page.locator('.s-thread ol[aria-label="Build steps"]');

  test('the server restarts: the stream is refused a few times and the build goes on from where it was, whatever time that takes', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    await scenario(request, 'harbour', 'BUILDING', { play: true });
    await page.goto('/p/harbour?view=build');
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    let refused = 0;
    const asked: string[] = [];
    await page.route(/\/jobs\/[^/]+\/events/, (r) => {
      asked.push(new URL(r.request().url()).search);
      if (refused++ < 3) return r.fulfill({ status: 503, json: { message: 'Restarting' } });   // the API is coming back up
      return r.fallback();
    });
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
    expect(refused).toBeGreaterThanOrEqual(4);   // three refusals, then the stream that held
    expect(asked.every((q) => /^\?after=\d+$/.test(q))).toBe(true);   // always from the last event it had
    await expect(lists(page)).toHaveCount(1);
  });

  test('a stream refused again and again is still tried, further apart each time, and is opened at once when the browser says it is online', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    await page.clock.install();
    await scenario(request, 'harbour', 'BUILDING', { play: true });
    await page.goto('/p/harbour?view=build');
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    let down = true, asks = 0;
    await page.route(/\/jobs\/[^/]+\/events/, (r) => { asks++; return down ? r.fulfill({ status: 503, json: { message: 'Restarting' } }) : r.fallback(); });
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.close();
      es.dispatchEvent(new Event('error'));
    });
    // seven refusals (the stream used to be given up on after five), each waited out by moving the page's clock past its back-off
    for (let i = 1; i <= 7; i++) {
      await expect.poll(() => asks, { timeout: 15_000 }).toBeGreaterThanOrEqual(i);
      await page.clock.fastForward(16_000);
    }
    down = false;
    const before = asks;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));   // no waiting for the next back-off
    await expect.poll(() => asks).toBeGreaterThan(before);
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  });

  test('a frame that is not an event is dropped; the stream and the page go on', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await page.addInitScript(() => {
      const ES = window.EventSource, w = window as unknown as { __es: EventSource[] };
      w.__es = [];
      window.EventSource = class extends ES { constructor(url: string | URL, init?: EventSourceInit) { super(url, init); w.__es.push(this); } };
    });
    await scenario(request, 'harbour', 'BUILDING', { play: true });
    await page.goto('/p/harbour?view=build');
    await expect(node(page, 'today')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    await page.evaluate(() => {
      const es = (window as unknown as { __es: EventSource[] }).__es.filter((e) => e.url.includes('/events') && e.readyState !== EventSource.CLOSED).at(-1)!;
      es.onmessage?.(new MessageEvent('message', { data: '{"type":"phase",' }));
      es.onmessage?.(new MessageEvent('message', { data: 'not json at all' }));
    });
    await expect(node(page, 'my-day')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });
});

/* ---------- two tabs, and back and forward ---------- */
test.describe('two tabs and history', () => {
  const rule = (page: Page, i: number) => page.locator(`.s-brief-doc [data-line="rule-${i}"] .k-briefpiece__text`);
  test('two tabs editing the brief: the stale tab’s removal of a sentence the other changed is refused with the sentence, and it shows the other tab’s words', async ({ page, request, context }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    const brief = SCREENS.find((x) => x.id === 'brief')!;
    await openScreen(page, request, brief);
    const other = await context.newPage();
    await other.goto(brief.path);
    await expect(rule(other, 2)).toBeVisible();
    const was = await rule(page, 2).innerText();
    // tab one changes the sentence
    await rule(page, 2).focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' (agreed on Friday)');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await request.get(`${MOCK}/projects/harbour/brief`).then((r) => r.json())).data.rules[2].text).toContain('(agreed on Friday)');
    // tab two still has the old words, and takes them out
    await expect(rule(other, 2)).toHaveText(was);
    await rule(other, 2).focus();
    await other.keyboard.press('ControlOrMeta+a');
    await other.keyboard.press('Backspace');
    await other.keyboard.press('Escape');
    await expect(other.locator('.k-toast')).toHaveText('That sentence changed, so it wasn’t removed.');
    await expect(rule(other, 2)).toContainText('(agreed on Friday)');   // nothing stale stays on screen
    await expect(rule(page, 2)).toContainText('(agreed on Friday)');
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
    await other.close();
  });

  test('back and forward in the middle of a flow: Home, the project, its other view, and the words typed there all come back as they were', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, 'harbour', 'SPEC_READY');
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    await page.locator('a.k-ptile', { hasText: 'Harbour Clinics' }).first().click();
    await expect(page).toHaveURL(/\/p\/harbour/);
    await expect(composer(page)).toBeVisible();
    await composer(page).fill(WORDS);
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Brief' }).click();
    await expect(page).toHaveURL(/view=brief/);
    await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible();
    await page.goBack();
    await expect(page.locator('.k-plist')).toBeVisible();
    await hasWords(page);
    await page.goForward();
    await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible();
    await expect(composer(page)).toHaveValue(WORDS);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.k-plist')).toBeVisible();
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });

  test('two Enters in the same tick start exactly one project', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    const count = async () => ((await (await request.get(`${MOCK}/projects`)).json()) as unknown[]).length;
    const before = await count();
    const starts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === `${MOCK}/projects`) starts.push(r.url()); });
    await homeInput(page).fill('A booking tool for a climbing gym');
    await page.evaluate(() => {   // one task: React has not drawn the first Enter's "starting" when the second comes
      const el = document.querySelector('textarea[aria-label="Describe what to build"]')!;
      for (let i = 0; i < 2; i++) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
    await expect(page).toHaveURL(/\/p\//, { timeout: 15_000 });
    await page.waitForTimeout(500);
    expect(starts).toHaveLength(1);
    expect(await count()).toBe(before + 1);
  });

  /** A start the test answers when it chooses: the POST is held until `release()`, so where the person is when it answers is the test's doing, not a timer's. */
  async function heldStart(page: Page) {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const starts: string[] = [];
    const made: { project?: { name: string; slug: string } } = {};
    await page.route((u) => u.pathname === `${MOCK}/projects`, async (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      await gate;
      return r.fallback();
    });
    page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === `${MOCK}/projects`) starts.push(r.url()); });
    page.on('response', async (r) => { if (r.request().method() === 'POST' && new URL(r.url()).pathname === `${MOCK}/projects` && r.ok()) made.project = await r.json(); });
    return { release, starts, made };
  }
  const toSettings = async (page: Page) => {
    await page.getByRole('button', { name: 'Account' }).click();
    await page.getByRole('menuitem', { name: 'Settings' }).click();   // a move inside the app: Home unmounts, the start is still on its way
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByRole('switch', { name: 'Check the look after each build' })).toBeEnabled();
  };
  const WORDS_NEW = 'A booking tool for a climbing gym';
  const projectsCount = async (request: APIRequestContext) => ((await (await request.get(`${MOCK}/projects`)).json()) as unknown[]).length;

  test('away from Home while a start is on its way, and it goes: the person stays where they are, the words are cleared, and a plain toast names the project and opens it', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    const { release, starts, made } = await heldStart(page);
    await homeInput(page).fill(WORDS_NEW);
    await homeInput(page).press('Enter');
    await expect.poll(() => starts.length).toBe(1);
    await toSettings(page);
    release();   // the person is on Settings: now it answers
    await expect.poll(() => made.project, { timeout: 15_000 }).toBeTruthy();
    const note = toast(page);
    await expect(note).toContainText(`Started ${made.project!.name}`);
    await expect(note).toHaveAttribute('data-kind', 'neutral');   // not the first build's toast
    await expect(note.locator('.k-cinder')).toHaveCount(0);
    await expect(note).toHaveAttribute('style', /--k-ms: 6000ms/);   // it carries an action: it stays as long as Undo's
    expect(await page.evaluate(() => sessionStorage.getItem('studio.words.new') ?? '')).toBe('');   // the words went with the project
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/settings/);   // not taken away
    await note.getByRole('button', { name: 'Open' }).click();
    await expect(page).toHaveURL(new RegExp(`/p/${made.project!.slug}`));
    expect(starts).toHaveLength(1);
  });

  test('away from Home and back while a start is on its way: Home shows that start, a second Enter makes no second project, and the one that was started opens', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    const before = await projectsCount(request);
    const { release, starts, made } = await heldStart(page);
    await homeInput(page).fill(WORDS_NEW);
    await homeInput(page).press('Enter');
    await expect.poll(() => starts.length).toBe(1);
    await toSettings(page);
    await page.goBack();   // client-side: Home mounts again, a new instance, with the first start still on its way
    await expect(page.locator('.k-plist')).toBeVisible();
    await expect(homeInput(page)).toHaveValue(WORDS_NEW);   // the kept words
    await expect(homeInput(page)).toHaveAttribute('readonly', '');   // and the composer is busy with them
    await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
    await expect.poll(() => page.evaluate(() => window.Kiln.cinder.live().state().mood)).toBe('working');   // Cinder works, as before the person left
    await homeInput(page).press('Enter');
    await page.waitForTimeout(700);
    expect(starts).toHaveLength(1);   // no second start
    release();   // it answers while the person is on Home: the project opens
    await expect(page).toHaveURL(/\/p\//, { timeout: 15_000 });
    await expect(toast(page)).toHaveCount(0);
    expect(starts).toHaveLength(1);
    expect(await projectsCount(request)).toBe(before + 1);
    expect(made.project).toBeTruthy();
  });

  const cinderMood = (page: Page) => page.evaluate(() => window.Kiln.cinder.live().state().mood);

  test('a start that has answered holds Home until the project opens: a Home opened again has its words cleared and is busy, and Enter makes no second project', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    const before = await projectsCount(request);
    const { release, starts, made } = await heldStart(page);
    await homeInput(page).fill(WORDS_NEW);
    await homeInput(page).press('Enter');
    await expect.poll(() => starts.length).toBe(1);
    await toSettings(page);
    await page.goBack();   // a Home opened again: the first one, and the code that answers, are gone
    await expect(page.locator('.k-plist')).toBeVisible();
    await expect(homeInput(page)).toHaveValue(WORDS_NEW);
    // the project's page is held: Studio has answered and the person is still on Home
    let open!: () => void;
    const held = new Promise<void>((r) => { open = r; });
    await page.route((u) => u.pathname.startsWith('/p/'), async (r) => { await held; await r.fallback(); });
    release();
    await expect.poll(() => made.project, { timeout: 15_000 }).toBeTruthy();
    await expect(homeInput(page)).toHaveValue('');   // the kept words went with the project, in the Home that is open
    await expect(homeInput(page)).toHaveAttribute('readonly', '');
    await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
    await expect.poll(() => cinderMood(page)).toBe('working');
    await homeInput(page).press('Enter');
    await page.waitForTimeout(700);   // a window for a second start, if one could go
    expect(starts).toHaveLength(1);
    expect(new URL(page.url()).pathname).toBe('/');   // still held
    open();
    await expect(page).toHaveURL(/\/p\//, { timeout: 15_000 });
    expect(starts).toHaveLength(1);
    expect(await projectsCount(request)).toBe(before + 1);
  });

  test('a start that fails while the person is away: no page shows Cinder working, and Home opened again has the words, rests, and starts again', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    let release!: () => void, failing = true;
    const gate = new Promise<void>((r) => { release = r; });
    const starts: string[] = [];
    await page.route((u) => u.pathname === `${MOCK}/projects`, async (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      starts.push(r.request().url());
      await gate;
      return failing ? r.fulfill({ status: 500, json: { message: 'P2002 raw database words' } }) : r.fallback();
    });
    await homeInput(page).fill(WORDS_NEW);
    await homeInput(page).press('Enter');
    await expect.poll(() => starts.length).toBe(1);
    await expect.poll(() => cinderMood(page)).toBe('working');
    await toSettings(page);
    release();   // it fails while the person is on Settings
    await expect(toast(page).first()).toHaveText('Studio couldn’t start the project.');
    await expect.poll(() => cinderMood(page)).not.toBe('working');   // nothing leaves it working, on the page the person is on
    await page.goBack();
    await expect(page.locator('.k-plist')).toBeVisible();
    await expect(homeInput(page)).toHaveValue(WORDS_NEW);   // the words are kept
    await expect(homeInput(page)).not.toHaveAttribute('readonly', '');
    await expect.poll(() => cinderMood(page)).not.toBe('working');   // and Home rests
    failing = false;
    await page.getByRole('button', { name: 'Start' }).click();   // Start works
    await expect(page).toHaveURL(/\/p\//, { timeout: 15_000 });
    expect(starts).toHaveLength(2);
  });

  test('still on Home when a start goes: the project opens, and nothing else is said', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    const starts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === `${MOCK}/projects`) starts.push(r.url()); });
    await homeInput(page).fill(WORDS_NEW);
    await homeInput(page).press('Enter');
    await expect(page).toHaveURL(/\/p\//, { timeout: 15_000 });
    await expect(toast(page)).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('studio.words.new') ?? '')).toBe('');
    expect(starts).toHaveLength(1);
  });

  test('back while a start is on its way: the project is made once, and the words are not lost if it did not go', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('switch', { name: 'Check the look after each build' })).toBeEnabled();
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    await failPath(page, /\/projects$/, '500', ['POST']);
    const starts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === `${MOCK}/projects`) starts.push(r.url()); });
    await homeInput(page).fill('A booking tool for a climbing gym');
    await homeInput(page).press('Enter');
    await expect.poll(() => starts.length).toBe(1);
    await page.goBack();
    await expect(page.getByRole('switch', { name: 'Check the look after each build' })).toBeEnabled();
    await page.goForward();
    await expect(homeInput(page)).toHaveValue('A booking tool for a climbing gym');
    expect(starts).toHaveLength(1);   // made at most once, however the person moved around it
  });
});

/* ---------- the preview, the clipboard, the fonts, 200% ---------- */
test.describe('the browser and the preview', () => {
  test('the preview does not load: the device says it isn’t answering, and Wake it brings it back', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    const app = SCREENS.find((x) => x.id === 'app')!;
    await prepare(request, app);
    await page.route(/\/app-preview\//, (r) => r.abort('connectionrefused'));
    await page.goto(app.path);
    await expect(page.getByRole('heading', { name: 'The preview isn’t answering' })).toBeVisible();
    await expect(page.locator('.s-live-frame iframe')).toHaveCount(0);
    await shot(page, 'resilience-app-preview-down');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.getByRole('button', { name: 'Wake it' }).click();
    await expect(app.loaded(page).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'The preview isn’t answering' })).toBeHidden();
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });

  const noClipboard = (page: Page) => page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')), readText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } });
  });
  test('clipboard access denied: copying a sign-in says it can’t, once, and nothing says it copied', async ({ page, request }) => {
    await noClipboard(page);
    await openScreen(page, request, SCREENS.find((x) => x.id === 'app')!);
    await page.locator('.k-deviceframe__page').click();
    await page.getByRole('menu', { name: 'Pages' }).getByRole('menuitem').filter({ hasText: 'priya.shah' }).click();
    await expect(toast(page)).toHaveText('Copying isn’t allowed here.');
    await expect(toast(page)).toHaveCount(1);
  });
  test('clipboard access denied: the ErrorCard’s Copy for a developer says it can’t, and does not turn into Copied', async ({ page, request }) => {
    await noClipboard(page);
    await page.addInitScript(() => localStorage.setItem('studio.view', 'technical'));
    await scenario(request, 'harbour', 'FAILED');
    await page.goto('/p/harbour?view=build');
    const copy = page.locator('.k-err').getByRole('button', { name: 'Copy for a developer' });
    await expect(copy).toBeVisible();
    await copy.click();
    await expect(toast(page)).toHaveText('Copying isn’t allowed here.');
    await expect(copy).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copied' })).toHaveCount(0);
  });

  for (const s of SCREENS) {
    test(`${s.id}: fonts that do not load (the files, the web fonts): it reads in the fallback faces and nothing is wider than the window`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await prepare(request, s);
      await page.route(/\/fonts\/|fonts\.(googleapis|gstatic)\.com/, (r) => r.abort('failed'));
      await page.goto(s.path);
      await expect(s.loaded(page).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await hasWords(page);
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
    test(`${s.id}: 200% zoom (a 720 × 450 window): nothing is cut off sideways and the words are there`, async ({ page, request }) => {
      await prepare(request, s);
      await page.setViewportSize({ width: 720, height: 450 });
      await page.goto(s.path);
      await expect(page.locator('.k-topbar')).toBeVisible();
      await expect.poll(async () => (await page.locator('main').first().innerText()).trim().length).toBeGreaterThan(20);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await shot(page, `resilience-${s.id}-zoom`);
    });
  }
});

/* ---------- keyboard only ---------- */
/** Presses Tab through the page and writes down every stop: what it is called, and whether it can be seen (Kiln draws the focus ring, on the control or its field). */
async function tabStops(page: Page, limit = 150) {
  // a preview frame that is still loading (its document is `interactive`, not `complete`) lets focus leave it early, after a few of its links: the walk would count a different number of stops from one run to the next
  await Promise.all(page.frames().filter((f) => f !== page.mainFrame()).map((f) => f.waitForLoadState('load')));
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const stops: { name: string; shown: boolean; inFrame: boolean }[] = [];
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const outer = document.activeElement as HTMLElement | null;
      if (!outer || outer === document.body) return null;
      // the page only sees the IFRAME: the stop is the control the frame has focused. A same-origin frame (the mock previews) is read through; from a cross-origin one (the real preview port) `contentDocument` is null and the frame itself, with its title, is the stop.
      let el = outer;
      const inner = outer instanceof HTMLIFrameElement ? outer.contentDocument?.activeElement as HTMLElement | null | undefined : null;
      if (inner && inner !== inner.ownerDocument.body) el = inner;
      const doc = el.ownerDocument;
      const r = el.getBoundingClientRect(), cs = doc.defaultView!.getComputedStyle(el);
      const labelled = (el.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => doc.getElementById(id)?.textContent?.trim() ?? '').join(' ').trim();
      const name = el.getAttribute('aria-label') || labelled || (el as HTMLInputElement).labels?.[0]?.textContent?.trim() || (el.textContent ?? '').trim().slice(0, 60) || el.getAttribute('title') || (el as HTMLInputElement).placeholder || '';   // what a person using a reader hears: never the tag
      return { name, shown: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden', inFrame: el !== outer };
    });
    if (!stop) break;   // focus went back to the browser: the page has been walked round
    stops.push(stop);
  }
  return stops;
}
test.describe('keyboard only', () => {
  for (const s of SCREENS) {
    test(`${s.id}: Tab walks every control, in sight, each with a name, and never into a trap`, async ({ page, request }) => {
      await openScreen(page, request, s);
      const stops = await tabStops(page);
      expect(stops.length).toBeGreaterThan(4);
      expect(stops.length).toBeLessThan(150);   // the walk ends (focus leaves the page for the browser), it does not go round for ever
      expect(stops.filter((x) => !x.shown).map((x) => x.name)).toEqual([]);
      expect(stops.filter((x) => !x.name).length, 'a stop with no name').toBe(0);
    });
  }

  test('a flow with no pointer: start a project from the keyboard, ask for a change to a plan, and leave the composer again', async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await expect(homeInput(page)).toBeFocused();   // Home opens on the composer
    await page.keyboard.type('A booking tool for a climbing gym');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/p\/[a-z0-9-]+/);
    await expect(composer(page)).toBeVisible();
    await scenario(request, 'harbour', 'SPEC_READY');
    await page.goto('/p/harbour?view=plan');
    await expect(composer(page)).toBeEnabled();   // it is off until the project is read: words typed before that go nowhere
    await composer(page).focus();
    await page.keyboard.type(WORDS);
    await page.keyboard.press('Enter');   // a change to the plan
    await expect(page.locator('.s-thread .k-msg--you').last()).toContainText(WORDS);
    await page.keyboard.press('Shift+Tab');   // out of the composer: nothing is trapped
    await expect(composer(page)).not.toBeFocused();
  });
});

/* ---------- landmarks and labels ---------- */
test.describe('landmarks and labels (axe)', () => {
  for (const s of SCREENS) {
    test(`${s.id}: no serious or critical violations, loaded and failed`, async ({ page, request }) => {
      await openScreen(page, request, s);
      expect(await axeViolations(page)).toEqual([]);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await failEverything(page, 'down');
      await page.reload();
      await expect(page.getByText(SENTENCE.down).first()).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });
  }
  test.describe('signed out', () => {
    // signed in, the page leaves for Home as soon as it hydrates: the form is there to read only for someone who is not
    test.use({ signedIn: false });
    test('sign in: no serious or critical violations', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByLabel('Email')).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });
  });
  test('a page that is not there: no serious or critical violations', async ({ page }) => {
    await page.goto('/nowhere-at-all');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
});

/* ---------- a status the screen has never heard of, and a lot of data ---------- */
/** Changes what the mock answers on a path: the page gets the real answer, rewritten. */
async function rewrite(page: Page, path: RegExp, change: (json: unknown, url: URL) => unknown, methods = ['GET']) {
  await page.route((u) => u.pathname.startsWith(MOCK) && path.test(u.pathname), async (route) => {
    if (!methods.includes(route.request().method())) return route.fallback();
    const res = await route.fetch();
    await route.fulfill({ response: res, json: change(await res.json(), new URL(route.request().url())) });
  });
}
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('statuses the screen has never heard of', () => {
  test('Home: a project whose status is new to this Studio is listed, plainly, with the others', async ({ page }) => {
    const errors = consoleErrors(page);
    await rewrite(page, /\/projects$/, (list) => (list as { status: string }[]).map((p, i) => (i === 1 ? { ...p, status: 'PAUSED' } : p)));
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    await expect(page.locator('.k-status', { hasText: 'Status unknown' })).toHaveCount(1);
    await expect(page.locator('a.k-ptile').first()).toBeVisible();
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });
  test('a project with a status that is new opens on the brief, read-only, and nothing breaks', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'harbour', 'LIVE');
    await rewrite(page, /\/projects\/harbour$/, (p) => ({ ...(p as object), status: 'PAUSED' }));
    await page.goto('/p/harbour');   // no view asked for: the status says where it opens
    await expect(page.locator('.s-brief-doc [data-line="roles"]')).toBeVisible();
    await expect(page.locator('.s-brief-doc')).toHaveAttribute('data-readonly', '');   // read-only: the sentences are text, not places to write
    await expect(composer(page)).toBeDisabled();   // nothing is sent until Studio knows what the status means
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Brief' })).toHaveAttribute('aria-pressed', 'true');
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });
  for (const [id, path, loaded] of [['Build', '/p/harbour?view=build', '.s-bc .react-flow__viewport'], ['App', '/p/harbour?view=app', '.s-live-frame']] as const) {
    test(`${id}: asked for by address, it still draws for a status that is new, and nothing breaks`, async ({ page, request }) => {
      const errors = consoleErrors(page);
      await scenario(request, 'harbour', 'LIVE');
      await rewrite(page, /\/projects\/harbour$/, (p) => ({ ...(p as object), status: 'PAUSED' }));
      await page.goto(path);
      await expect(page.locator(loaded)).toBeVisible();
      await expect(composer(page)).toBeDisabled();
      expect(errorsApartFromTheFailure(errors)).toEqual([]);
    });
  }
  test('a job with a status that is new: the Build view still draws, and the others carry on', async ({ page, request }) => {
    const errors = consoleErrors(page);
    await scenario(request, 'harbour', 'BUILDING');
    await rewrite(page, /\/projects\/harbour\/jobs$/, (jobs) => (jobs as { status: string }[]).map((j) => ({ ...j, status: 'PAUSED' })));
    await page.goto('/p/harbour?view=build');
    await expect(page.locator('.s-bc .react-flow__viewport')).toBeVisible();
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });
});

test.describe('a lot of data', () => {
  const LONG = (n: number) => `${'A very long sentence that keeps going without a full stop and without any natural place to break it, '.repeat(Math.ceil(n / 100))}`.slice(0, n);
  test('Home: 60 projects are 60 tiles, in their groups, and the page scrolls without a sideways bar', async ({ page }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await rewrite(page, /\/projects$/, (list) => {
      const src = list as { id: string; slug: string; name: string; status: string }[];
      const statuses = ['LIVE', 'DRAFTING', 'SPEC_READY', 'FAILED', 'STOPPED', 'ARCHIVED'];
      return Array.from({ length: 60 }, (_, i) => ({ ...src[i % src.length], id: `p${i}`, slug: `${src[i % src.length].slug}-${i}`, name: `${src[i % src.length].name} ${i + 1}`, status: statuses[i % statuses.length] }));
    });
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    await expect(page.locator('a.k-ptile, a.k-prow')).toHaveCount(60);
    expect(await noSideways(page)).toBe(true);
    await page.mouse.wheel(0, 20_000);
    expect(await noSideways(page)).toBe(true);
    await shot(page, 'resilience-home-60');
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });

  test('Home: a project named with 2,000 characters is cut in its tile, and the page keeps its shape', async ({ page }) => {
    await rewrite(page, /\/projects$/, (list) => (list as { name: string; oneLiner: string }[]).map((p, i) => (i === 0 ? { ...p, name: LONG(2000), oneLiner: LONG(2000) } : p)));
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    expect(await noSideways(page)).toBe(true);
    for (const t of await page.locator('a.k-ptile').all()) expect((await t.boundingBox())!.width).toBeLessThan(900);
  });

  test('Brief: a rule of 2,000 characters and 30 screens: the document wraps, the map holds all 30, nothing is wider than its pane', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await scenario(request, 'harbour', 'DRAFTING');
    await rewrite(page, /\/projects\/harbour\/brief$/, (b) => {
      const v = b as { data: { rules: { text: string }[]; screens: { key: string; roles: string[] }[] } };
      v.data.rules[0].text = LONG(2000);
      const base = v.data.screens[0];
      v.data.screens = [...v.data.screens, ...Array.from({ length: 30 }, (_, i) => ({ ...base, key: `extra-${i + 1}`, label: `Extra screen ${i + 1}` }))];
      return v;
    });
    await page.goto('/p/harbour?view=brief');
    await expect(page.locator('.s-brief-doc [data-line="rule-0"]')).toBeVisible();
    await expect.poll(() => page.locator('.s-brief-panel .s-fm-node').count()).toBeGreaterThanOrEqual(30);
    expect(await noSideways(page)).toBe(true);
    const doc = page.locator('.s-brief-doc');
    expect(await doc.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(8);   // the 8px the pieces bleed into the document's padding, as with any brief
    await shot(page, 'resilience-brief-long');
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });

  test('the conversation: a 2,000-character answer wraps in the thread and in the composer, and sends whole', async ({ page, request }) => {
    const s = SCREENS.find((x) => x.id === 'app')!;
    await openScreen(page, request, s);
    const words = LONG(2000);
    await composer(page).fill(words);
    expect(await noSideways(page)).toBe(true);
    const sent: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /\/changes$/.test(r.url())) sent.push((r.postDataJSON() as { prompt: string }).prompt); });
    await composer(page).press('Enter');
    await expect(page.locator('.s-thread .k-msg--you').last()).toContainText('A very long sentence');
    expect(await page.locator('.s-thread').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(sent).toEqual([words.trim()]);
  });
});

/* ---------- words sent to a plan or a build do not take the images that wait for a message ---------- */
test.describe('a website’s images', () => {
  test('words queued while Studio builds do not drain the chips: they are still there, to go with the next message to the site', async ({ page, request }) => {
    test.setTimeout(60_000);
    const site = SCREENS.find((x) => x.id === 'site')!;
    const busy = page.locator('.k-composer[data-busy]');
    try {
      await openScreen(page, request, site);
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Add images' }).click();
      await (await chooser).setFiles({ name: 'studio-front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
      const chips = page.locator('.k-composer .k-chip[data-state]');
      await expect(chips).toHaveCount(1);
      await expect(chips.first()).toHaveAttribute('data-state', 'done');
      // the composer has a Stop in it all the time (inert and see-through while Studio is not working), and a query by role finds it: it says nothing. The composer's own
      // `data-busy` is the state, and the chips follow the same one
      await expect(busy).toHaveCount(0);
      // the site goes back to being built (a change that needs a rebuild): words now wait for it, and they are not a message that can carry a picture
      await request.post(`${MOCK}/_scenario`, { data: { slug: 'ateliertejo', status: 'BUILDING', finished: true } });
      await expect(busy).toBeVisible({ timeout: 20_000 });   // the project is read again every 4 s (2 s while it works), and more slowly on a busy machine
      expect(await chips.count()).toBe(0);   // in the same render: not offered where nothing would carry them
      await composer(page).fill('Make the footer darker');
      await composer(page).press('Enter');
      await expect(page.locator('.s-thread .k-msg--you').last()).toContainText('Make the footer darker');
      await request.post(`${MOCK}/_scenario`, { data: { slug: 'ateliertejo', status: 'LIVE', finished: true } });
      await expect(chips).toHaveCount(1, { timeout: 20_000 });   // back where a message goes to the site: the image is still waiting for it
    } finally {
      // the site goes back as the seed has it, whatever happened above: a test that ends with it building leaves Settings without its preview
      await request.post(`${MOCK}/_scenario`, { data: { slug: 'ateliertejo', status: 'LIVE', finished: true } });
    }
  });
});

/* ---------- words that never reached Studio are unsent, not lost ---------- */
test.describe('a sentence written into the brief that never reached Studio', () => {
  const EDITS = /\/projects\/harbour\/brief\/edits$/;
  const keeps = (page: Page) => page.locator('.s-brief-doc [data-line="keeps"]');
  const MINE = 'It keeps patients, appointments, clinics and invoices and referrals.';
  async function writeKeeps(page: Page) {
    await keeps(page).locator('.k-briefpiece__text').focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(' and referrals.');
    await page.keyboard.press('Escape');
  }
  const posted = (page: Page) => {
    const seen: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && EDITS.test(new URL(r.url()).pathname)) seen.push((r.postDataJSON() as { text: string }).text); });
    return seen;
  };

  test('offline: it stays where it was written, marked as not saved, nothing is given back, and it goes once when the connection is back', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, EDITS, 'down', ['POST']);
    await writeKeeps(page);
    await expect(toast(page)).toHaveText('Studio isn’t answering. What you wrote stays here, and goes when it is back.');
    await expect(keeps(page)).toHaveAttribute('data-unsent', '');
    await expect(keeps(page).locator('.k-briefpiece__text')).toHaveText(MINE);   // its words stay in the document
    await expect(keeps(page).locator('.k-briefpiece__text')).toHaveAccessibleDescription('Not saved yet. It is sent again when Studio is back.');   // on the editable text, by aria-describedby, where a screen reader reads it
    await expect(composer(page)).toHaveValue('');   // it is in the document, not given back
    expect(await page.evaluate(() => sessionStorage.getItem('studio.unsent.harbour'))).toBe(JSON.stringify([MINE]));   // and in storage, for a reload
    await shot(page, 'resilience-brief-unsent');
    // the connection is back: once
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    const sent = posted(page);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(() => sent.length).toBe(1);
    await expect(keeps(page)).not.toHaveAttribute('data-unsent', '');
    await page.waitForTimeout(800);
    expect(sent).toEqual([MINE]);   // exactly once
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('studio.unsent.harbour'))).toBeNull();
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });

  /** The sentence reached Studio (an answer to the POST). */
  const delivered = (page: Page) => {
    let n = 0;
    page.on('response', (r) => { if (r.request().method() === 'POST' && EDITS.test(new URL(r.url()).pathname) && r.ok()) n++; });
    return () => n;
  };

  test('Studio is down and the browser is online (no online event): it is tried again at a read answering, never at every poll, and goes once when Studio is back', async ({ page, request }) => {
    test.setTimeout(90_000);
    const errors = consoleErrors(page);
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, EDITS, 'down', ['POST']);
    await failPath(page, /\/projects\/harbour$/, 'down', ['GET']);   // its reads fail too: Studio is not answering
    await writeKeeps(page);
    await expect(keeps(page)).toHaveAttribute('data-unsent', '');
    const sent = posted(page), went = delivered(page);
    await page.waitForTimeout(7000);   // reads of the other parts answer meanwhile: it is tried again, not at each of them
    expect(sent.length).toBeLessThanOrEqual(2);
    expect(went()).toBe(0);
    await expect(keeps(page)).toHaveAttribute('data-unsent', '');   // still marked: held again each time
    await page.unrouteAll({ behavior: 'ignoreErrors' });   // Studio is back: no online event, only its answers
    await expect.poll(went, { timeout: 30_000 }).toBe(1);
    await expect(keeps(page)).not.toHaveAttribute('data-unsent', '');
    await page.waitForTimeout(800);
    expect(went()).toBe(1);   // once
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('studio.unsent.harbour'))).toBeNull();
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });

  test('the outage is over before any read failed (only the send saw it): the next read that answers sends it, once', async ({ page, request }) => {
    test.setTimeout(60_000);
    const errors = consoleErrors(page);
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, EDITS, 'down', ['POST']);   // the reads all answer
    await writeKeeps(page);
    await expect(keeps(page)).toHaveAttribute('data-unsent', '');
    const went = delivered(page);
    await page.unrouteAll({ behavior: 'ignoreErrors' });   // over: no read has failed, and no online event comes
    await expect.poll(went, { timeout: 30_000 }).toBe(1);
    await expect(keeps(page)).not.toHaveAttribute('data-unsent', '');
    await page.waitForTimeout(800);
    expect(went()).toBe(1);
    expect(errorsApartFromTheFailure(errors)).toEqual([]);
  });

  test('"Not saved yet" is in the accessibility tree only while a sentence is held, and only on that sentence', async ({ page, request }) => {
    test.setTimeout(60_000);
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    const text = keeps(page).locator('.k-briefpiece__text'), other = page.locator('.s-brief-doc [data-line="roles"] .k-briefpiece__text').first();
    const said = async () => (await page.locator('body').ariaSnapshot()).includes('Not saved yet');
    expect(await said()).toBe(false);   // nothing held: nothing is said anywhere in the Brief
    expect(await page.locator('body').ariaSnapshot()).not.toContain('sent again');
    await expect(text).toHaveAccessibleDescription('');
    await expect(text).not.toHaveAttribute('aria-describedby');
    await failPath(page, EDITS, 'down', ['POST']);
    await writeKeeps(page);
    await expect(keeps(page)).toHaveAttribute('data-unsent', '');
    await expect(text).toHaveAccessibleDescription('Not saved yet. It is sent again when Studio is back.');   // held: on that sentence
    await expect(other).toHaveAccessibleDescription('');
    const snapshot = await page.locator('body').ariaSnapshot();
    expect(snapshot.split('\n').filter((l) => l.includes('Not saved yet')).map((l) => l.trim())).toEqual(['- text: Not saved yet']);   // the mark under that sentence, once
    expect(snapshot).not.toContain('sent again');   // and the long sentence only as a description, never as a paragraph in the document
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(keeps(page)).not.toHaveAttribute('data-unsent', '');
    await expect(text).toHaveAccessibleDescription('');
    await expect(text).not.toHaveAttribute('aria-describedby');
  });

  test('offline, and the page is opened again before it went: the sentence is in the composer', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, EDITS, 'down', ['POST']);
    await writeKeeps(page);
    await expect(keeps(page)).toHaveAttribute('data-unsent', '');
    await page.reload();
    await expect(composer(page)).toHaveValue(MINE);
  });

  test('refused (500): the page goes back to the brief the server has, and the sentence is in the composer, not marked', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, EDITS, '500', ['POST']);
    await writeKeeps(page);
    await expect(toast(page)).toHaveText('Studio couldn’t read that.');
    await expect(composer(page)).toHaveValue(MINE);
    await expect(page.locator('.s-brief-doc [data-unsent]')).toHaveCount(0);
  });

  test('a removal that never reached Studio: the sentence is still in the brief, and says so', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, EDITS, 'down', ['POST']);
    const text = keeps(page).locator('.k-briefpiece__text');
    await text.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(toast(page)).toHaveText('Studio isn’t answering, so that sentence is still in the brief.');
    await expect(keeps(page).locator('.k-briefpiece__text')).toContainText('It keeps patients');
  });
});

/* ---------- the composer's words: handed back in front, cleared one send at a time, queued words kept ---------- */
test.describe('the composer’s words', () => {
  const MESSAGES = /\/projects\/harbour\/messages$/;
  const NEXT = 'And a note for the physio';
  /** Holds the answers' POST until `release()`; `then` says what it does then. */
  async function holdAnswers(page: Page, then: 'fail' | 'go') {
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route((u) => MESSAGES.test(u.pathname), async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await held;
      return then === 'fail' ? fail(route, '500') : route.fallback();
    });
    return release;
  }

  test('a send that fails while the next sentence is being typed gives its words back in front of it, with a line break', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    const release = await holdAnswers(page, 'fail');
    await composer(page).fill(WORDS);
    await composer(page).press('Enter');
    await expect(composer(page)).toHaveValue('');
    await composer(page).fill(NEXT);   // typed while the first is on its way
    release();
    await expect(toast(page)).toHaveText('Studio couldn’t read that.');
    await expect(composer(page)).toHaveValue(`${WORDS}\n${NEXT}`);   // neither replaced the other
    expect(await page.evaluate(() => sessionStorage.getItem('studio.words.harbour'))).toBe(`${WORDS}\n${NEXT}`);
  });

  test('a send that goes clears only what it sent: the words typed since stay in the box and in storage, through a reload', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    const release = await holdAnswers(page, 'go');
    await composer(page).fill(WORDS);
    await composer(page).press('Enter');
    await composer(page).fill(NEXT);
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('studio.words.harbour.sending') ?? '[]'))).toEqual([WORDS]);   // on its way: kept too
    release();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('studio.words.harbour.sending'))).toBeNull();   // it went
    await expect(composer(page)).toHaveValue(NEXT);
    expect(await page.evaluate(() => sessionStorage.getItem('studio.words.harbour'))).toBe(NEXT);
    await page.reload();
    await expect(composer(page)).toHaveValue(NEXT);
  });

  test('a send that is on its way when the page is opened again comes back to the composer', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await holdAnswers(page, 'go');
    await composer(page).fill(WORDS);
    await composer(page).press('Enter');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.reload();   // the server may have it: it is kept rather than lost
    await expect(composer(page)).toHaveValue(WORDS);
  });

  for (const [what, status, view, queue] of [['plans', 'SPECCING', 'plan', 'plan'], ['builds', 'BUILDING', 'build', 'build']] as const) {
    test(`words queued while Studio ${what} are kept like a draft: a reload brings them back to the composer`, async ({ page, request }) => {
      test.setTimeout(60_000);
      await scenario(request, 'harbour', status);
      await page.goto(`/p/harbour?view=${view}`);
      await expect(composer(page)).toBeEnabled();
      await composer(page).fill(WORDS);
      await composer(page).press('Enter');
      await expect(page.locator('.s-thread .k-msg--you').last()).toContainText(WORDS);   // the thread says it has them
      expect(await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? '[]'), `studio.queued.harbour.${queue}`)).toEqual([WORDS]);
      await page.reload();
      await expect(composer(page)).toHaveValue(WORDS);
      expect(await page.evaluate((k) => sessionStorage.getItem(k), `studio.queued.harbour.${queue}`)).toBeNull();
    });
  }
});

/* ---------- notices in the flow: a panel's, the conversation's, one per region ---------- */
test.describe('a sentence about old data sits in the flow of its own region', () => {
  test('Build, an old plan waiting: the jobs fail to read again: the panel’s slot says so under its head, which stays; the conversation says nothing', async ({ page, request }) => {
    const plan = SCREENS.find((x) => x.id === 'plan')!;
    await openScreen(page, request, plan);
    const head = page.locator('.s-build-head');
    const before = await head.boundingBox();
    await failPath(page, /\/projects\/harbour\/jobs$/, '500', ['GET']);
    const note = page.locator('.s-build-panel .s-panel-body .s-note .k-notice');
    await expect(note).toHaveText(/The build couldn’t be refreshed, so what’s shown may be out of date\./, { timeout: 20_000 });
    await expect(notices(page)).toHaveCount(1);
    await page.waitForTimeout(500);   // the slot has unfolded
    expect(await head.boundingBox()).toEqual(before);   // the head is where it was
    const noteBox = (await note.boundingBox())!, headBox = before!;
    expect(noteBox.y).toBeGreaterThanOrEqual(headBox.y + headBox.height - 1);   // under the head, in the flow
    expect(await covered(page)).toEqual([]);
    await shot(page, 'resilience-plan-panel-stale');
  });

  test('App: the changes fail to read again: one sentence at the top of the conversation, the device bar stays usable, and Try again is the thing under the pointer', async ({ page, request }) => {
    const appScreen = SCREENS.find((x) => x.id === 'app')!;
    await openScreen(page, request, appScreen);
    await failPath(page, /\/projects\/harbour\/jobs$/, '500', ['GET']);
    const note = page.locator('.s-convo .k-notice');
    await expect(note).toHaveText(/The changes couldn’t be refreshed, so what’s shown may be out of date\./, { timeout: 20_000 });
    await page.waitForTimeout(500);
    expect(await covered(page)).toEqual([]);
    const tops = await page.evaluate(() => ['.s-convo .k-notice', '.s-convo > .s-thread', '.s-convo > .s-composer'].map((q) => document.querySelector(q)!.getBoundingClientRect().top));
    expect(tops, 'the notice, the thread, the composer, top to bottom').toEqual([...tops].sort((a, b) => a - b));
    await page.getByRole('group', { name: 'Device size' }).getByRole('button', { name: 'Tablet' }).click();   // the bar answers while the sentence is up
    await expect(page.locator('.s-live-frame')).toHaveAttribute('data-device', 'tablet');
    await shot(page, 'resilience-app-thread-stale');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await note.getByRole('button', { name: 'Try again' }).click();
    await expect(note).toHaveCount(0);
  });

  test('Brief: an answer goes and the conversation cannot be read again after it: the conversation says it may be old, at its own top', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, /\/projects\/harbour\/messages$/, '500', ['GET']);
    await composer(page).fill(WORDS);
    await composer(page).press('Enter');
    await expect(page.locator('.s-convo .k-notice')).toHaveText(/The conversation couldn’t be refreshed, so what’s shown may be out of date\./, { timeout: 20_000 });
    expect(await covered(page)).toEqual([]);
  });

  test('a 403 on a refetch of a project that was open: it says the person no longer has access, with no Try again', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'brief')!);
    await failPath(page, /\/projects\/harbour$/, '403', ['GET']);
    await expect(page.getByText('You don’t have access to this project any more.')).toBeVisible({ timeout: 20_000 });
    await expect(tryAgain(page)).toHaveCount(0);
  });

  test('Home: a 403 on the list that was loaded: "You no longer have access…", with no Try again', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.k-plist')).toBeVisible();
    await failPath(page, /\/projects$/, '403', ['GET']);
    await expect(page.getByText('You no longer have access to your projects, so what’s shown may be out of date.')).toBeVisible({ timeout: 20_000 });
    await expect(tryAgain(page)).toHaveCount(0);
  });

  test('a job that is gone (404) on Stop says what is gone, not the project', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'build')!);
    await failPath(page, /\/jobs\/[^/]+\/cancel$/, '404', ['POST']);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(toast(page)).toHaveText('This run isn’t here any more.');
  });

  for (const [id, label, route, words] of [['brief', 'Approve the brief', /\/brief\/approve$/, 'The brief wasn’t approved.'], ['plan', 'Approve the plan and build', /\/spec\/approve$/, 'The plan wasn’t approved.']] as const) {
    test(`the command menu’s "${label}" that fails says so: the menu is gone by then, and the toast still comes`, async ({ page, request }) => {
      await openScreen(page, request, SCREENS.find((x) => x.id === id)!);
      await failPath(page, route, '500', ['POST']);
      await page.keyboard.press('ControlOrMeta+K');
      await page.getByRole('option', { name: new RegExp(`^${label}`) }).click();
      await expect(toast(page)).toHaveText(words);
    });
  }

  test('the command menu’s Stop on a job that is gone says the same', async ({ page, request }) => {
    await openScreen(page, request, SCREENS.find((x) => x.id === 'build')!);
    await failPath(page, /\/jobs\/[^/]+\/cancel$/, '404', ['POST']);
    await page.keyboard.press('ControlOrMeta+K');
    await page.getByRole('option', { name: /^Stop/ }).click();
    await expect(toast(page)).toHaveText('This run isn’t here any more.');
  });
});

test.describe('the frame that cannot go on', () => {
  test('Try again reads again only what failed with the project', async ({ page, request }) => {
    const s = SCREENS.find((x) => x.id === 'brief')!;
    await prepare(request, s);
    await failPath(page, /\/projects\/harbour$/, '500', ['GET']);   // the project alone fails: the conversation and the brief read fine
    const reads: string[] = [];
    page.on('request', (r) => { if (r.method() === 'GET' && r.url().includes(`${MOCK}/projects/harbour`)) reads.push(new URL(r.url()).pathname.replace(`${MOCK}/projects/harbour`, '') || '/'); });
    await page.goto(s.path);
    await expect(page.getByText(/This project couldn’t be loaded\./)).toBeVisible();
    await expect.poll(() => reads.includes('/messages')).toBe(true);   // read once, and fine
    await page.waitForTimeout(500);
    reads.length = 0;
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await tryAgain(page).click();
    await expect(s.loaded(page).first()).toBeVisible();
    expect(reads).toContain('/');   // the project, again
    expect(reads).not.toContain('/messages');   // not what had been read
  });

  test('Cinder leaves the composer for the sentence, asking for help, and goes home when the project is back', async ({ page, request }) => {
    const s = SCREENS.find((x) => x.id === 'app')!;
    await openScreen(page, request, s);
    await failPath(page, /\/projects\/harbour$/, '404', ['GET']);
    await expect(page.getByText('This project isn’t here.')).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => page.evaluate(() => {
      const st = window.Kiln.cinder.live().state();
      return st.mode === 'rest' && st.mood === 'help' && !!(st.perch as Element | null)?.classList.contains('s-gone__text');
    }), { timeout: 15_000 }).toBe(true);
  });
});

/* ---------- the brief while it is read, and Sign in before it is alive ---------- */
test.describe('loading and Sign in, as the design draws them', () => {
  test('the brief panel waits with raw pieces: no skeleton, no spinner', async ({ page, request }) => {
    const s = SCREENS.find((x) => x.id === 'brief')!;
    await prepare(request, s);
    await page.route((u) => u.pathname === `${MOCK}/projects/harbour/brief`, async (r) => { await new Promise((done) => setTimeout(done, 2000)); await r.fallback(); });
    await page.goto(s.path);
    await expect(page.locator('.s-brief-loading .k-briefpiece[data-state="raw"]')).toHaveCount(5);
    await expect(page.locator('.s-statepanel .k-spinner')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Loading the brief' })).toBeAttached();
    await expect(s.loaded(page).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.s-brief-loading')).toHaveCount(0);
  });

  test.describe('Sign in', () => {
    test.use({ signedIn: false });
    test('before the page is alive the form cannot send: the button looks disabled, nothing reaches the address, and what was typed is still there after', async ({ page }) => {
      await page.route('**/_next/static/**/*.js', async (r) => { await new Promise((done) => setTimeout(done, 2500)); await r.fallback(); });
      await page.goto('/login?next=%2Fsettings', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('form.s-signin-form')).toHaveAttribute('method', 'post');
      const submit = page.getByRole('button', { name: 'Sign in', exact: true });
      await expect(submit).toHaveAttribute('aria-disabled', 'true');
      await page.getByLabel('Email').fill('early@studio.dev');
      await page.getByLabel('Password', { exact: true }).fill('typed-early');
      await page.getByLabel('Password', { exact: true }).press('Enter');
      await submit.click({ force: true });
      expect(page.url()).toBe(`http://localhost:${process.env.E2E_PORT ?? '3220'}/login?next=%2Fsettings`);   // no fields in the address, nothing left behind
      await expect(page.locator('.s-signin-mark .k-cinder svg')).toBeVisible({ timeout: 20_000 });
      await expect(submit).not.toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByLabel('Email')).toHaveValue('early@studio.dev');
      await expect(page.getByLabel('Password', { exact: true })).toHaveValue('typed-early');
    });
  });
});
