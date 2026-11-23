import { test, expect as base, type Page } from '@playwright/test';
import http from 'node:http';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { SIGNED_IN } from '../fixtures';
import { OUT, shot, signIn } from './common';
import { REAL_API, REAL_URL } from './playwright.config';

/**
 * The whole journey, once, as a person walks it (Brief to Build: no Plan step): a sentence on Home, the interview (the first proposed answer each time),
 * the brief's card with its look, "Try another look", "Approve and build", the one map that shows the plan and the build, the live app, the App view.
 * Real money: a real interview, a look, another look, a plan and a build (about $3 to $4). Run it once on purpose, from studio/web/e2e:
 *
 *   REAL_URL=http://localhost:<web> REAL_API=http://localhost:<api> ./node_modules/.bin/playwright test -c real/playwright.config.ts real/journey.real.ts
 *
 * Env: `JOURNEY_LINE` (the sentence), `JOURNEY_MOCK=1` (rehearsal against the mock: a production build with NEXT_PUBLIC_STUDIO_MOCK=1; the few places that differ
 * are marked `MOCK`: sign-in, the base of the reads, Start opening Harbour Clinics (the mock's one scripted interview), the preview that is a stub and the shorter waits;
 * everything a person does is the same).
 * Writes out/real-journey-*.png (a shot at every step) and out/real-journey.json (the table).
 *
 * Two kinds of finding. A step that cannot go on (no question, no card, no look, the build fails) throws at once with the transcript. A cheap truth that
 * is wrong (the map, the words, a request that failed) is a `problem`: the journey goes on, so one run shows them all, and the test fails at its end.
 */
const MOCK = process.env.JOURNEY_MOCK === '1';
/** Nothing here may wait for ever (a click on a control that never comes, an assertion with the default five seconds): the real run is long and costs money. */
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 60_000 });
const LINE = process.env.JOURNEY_LINE ?? 'A booking app for a small dog grooming salon: owners book a slot for their dog, groomers see their day, the manager sets prices and opening hours.';
const API = MOCK ? `${REAL_URL}/api/mock/studio` : `${REAL_API}/apis/v1/studio`;
const MAX_TURNS = 20;
/** The longest each wait may take (the real ones: a question 10 to 40 s, a look about a minute, a build 3 to 4 minutes). The mock is quicker, and a wait that is long there is a bug. */
const WAIT = MOCK ? { question: 60_000, look: 60_000, build: 5 * 60_000 } : { question: 3 * 60_000, look: 3 * 60_000, build: 15 * 60_000 };
const secs = (ms: number) => Math.round(ms / 100) / 10;
/** How long a job ran, in seconds (null while it has not ended). */
const secsOf = (j?: { startedAt: string | null; endedAt: string | null }) => (j?.startedAt && j.endedAt ? secs(Date.parse(j.endedAt) - Date.parse(j.startedAt)) : null);

type Brief = { roles: unknown[]; records: unknown[]; screens: unknown[] };
type Turn = { n: number; question: string; secs: number; control: string; answer: string };
type Job = { id: string; number: number; kind: string; status: string; startedAt: string | null; endedAt: string | null; costUsd: number; error: string | null };
/**
 * What the page's own watcher (`watch`) keeps from the moment the project's page opens. `brief`: the Brief map's pieces as they last were before the Build
 * map was drawn (state, worn look); `first`: the Build map's first frame, the same way.
 */
type Watched = { trans: Record<string, [string, number][]>; count: [number, number][]; firstPage: number | null; bad: { t: number; view: string; what: string }[]; clock: [number, string][]; brief: Record<string, [string, boolean]>; first: Record<string, [string, boolean]> | null };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A read of (or a call to) the API, with the browser's cookies. */
async function call<T = unknown>(page: Page, p: string, method = 'GET'): Promise<{ status: number; body: T }> {
  const res = await page.context().request.fetch(`${API}${p}`, { method });
  return { status: res.status(), body: (await res.json().catch(() => null)) as T };
}

/** Polls `f` until it returns something (not false, null or undefined), or says why not after `ms`. */
async function until<T>(what: string, ms: number, f: () => Promise<T | false | null | undefined>, every = 400): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`Waited ${secs(ms)} s for ${what}`);
    await sleep(every);
  }
}

test('the journey: a sentence to a live app, brief to build', async ({ page, context }) => {
  test.setTimeout(60 * 60_000);
  const t0 = Date.now();
  const problems: string[] = [];
  const problem = (step: string, what: string) => { problems.push(`${step}: ${what}`); console.log(`  PROBLEM ${step}: ${what}`); };
  /** A check that is not needed to go on: if it throws, it is a problem, and the journey goes on. */
  const soft = async (step: string, f: () => Promise<void>) => { try { await f(); } catch (e) { problem(step, String((e as Error).message ?? e).split('\n')[0].slice(0, 300)); } };
  const transcript: Turn[] = [];
  const out: Record<string, unknown> = { line: LINE, mock: MOCK, startedAt: new Date().toISOString() };
  let slug = '';
  let phase = 'signin';

  // ---- everything the page says or fails at, from the first page to the last ----
  // Allowed, and why: (1) before sign-in the page asks who is signed in and is told no (401 on /auth/me, /auth/refresh); (2) a stream a view leaves (Esc, another view, the end of a
  // run) is cut by the browser (ERR_ABORTED on an /events request, or a Next prefetch `_rsc`). Everything else is a finding. The generated app in the App view is another origin
  // and not Studio: its own errors are not counted (phase 'app': console and page errors only from the Studio's own frame).
  const origins = new Set([new URL(REAL_URL).origin, new URL(MOCK ? REAL_URL : REAL_API).origin]);
  const aborted: string[] = [];
  const studio = (url: string) => origins.has(new URL(url).origin);
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/^Failed to load resource/.test(m.text())) return;   // said once, by the response or the failed request below
    if (m.location().url && !studio(m.location().url)) return;   // the generated app's own console
    problem(`console (${phase})`, `${m.text().slice(0, 300)} @ ${m.location().url}`);
  });
  page.on('pageerror', (e) => { if (phase !== 'app') problem(`page error (${phase})`, e.message.slice(0, 300)); else console.log(`  (app frame) page error: ${e.message.slice(0, 200)}`); });
  page.on('response', (r) => {
    if (r.status() < 400 || !studio(r.url())) return;
    const u = new URL(r.url());
    if (phase === 'signin' && r.status() === 401 && /\/auth\/(me|refresh)$/.test(u.pathname)) return;
    problem(`request (${phase})`, `${r.request().method()} ${u.pathname}${u.search} ${r.status()}`);
  });
  page.on('requestfailed', (r) => {
    if (!studio(r.url())) return;
    const u = new URL(r.url());
    if (/ERR_ABORTED/.test(r.failure()?.errorText ?? '') && (/\/events$/.test(u.pathname) || u.search.includes('_rsc='))) { aborted.push(u.pathname); return; }
    problem(`request (${phase})`, `${r.method()} ${u.pathname}${u.search} ${r.failure()?.errorText}`);
  });

  const stub: { server?: http.Server } = {};
  try {
    // ---------------------------------------------------------------- 1. sign in, a sentence on Home
    await test.step('1 sign in, start an app from one sentence', async () => {
      if (MOCK) {
        // MOCK: the mock has no sign-in of its own that reaches an API: the page keeps the user the harness persists (fixtures.ts), as every mock spec does
        await context.addInitScript((value) => localStorage.setItem('auth-storage', value), SIGNED_IN);
        // MOCK: a project the mock makes from a sentence is asked by its generic interviewer, which never comes to an end with picks (its "components" question stays the weakest). Harbour Clinics has the
        // mock's scripted interview (six questions, one of each control, and it ends). So Start answers with Harbour, as home.spec.ts does, put back to its first question first.
        expect((await context.request.post(`${API}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', finished: false } })).ok()).toBe(true);
        const harbour = await (await context.request.get(`${API}/projects/harbour`)).json();
        await page.route(`**/api/mock/studio/projects`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 201, json: harbour }) : r.fallback()));
        await page.goto('/');
      } else {
        await signIn(page);
      }
      phase = 'home';
      if (new URL(page.url()).pathname !== '/') await page.goto('/');
      const input = page.getByRole('textbox', { name: 'Describe what to build' });
      await expect(input).toBeVisible({ timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      await shot(page, 'journey-01-home');
      await input.fill(LINE);
      await expect(page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: 'App' })).toHaveAttribute('aria-pressed', 'true');
      const made = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/projects'));
      await page.getByRole('button', { name: 'Start' }).click();
      const res = await made;
      expect(res.status(), 'POST /projects').toBe(201);
      await page.waitForURL(/\/p\/[^/?]+/, { timeout: 30_000 });
      slug = new URL(page.url()).pathname.split('/')[2];
      out.slug = slug;
      console.log(`project ${slug}`);
      phase = 'interview';
      // the page's own watcher, from here to the end: it sees what polling cannot (a piece that fires and settles between two reads, a card that shows for a moment)
      await watch(page);
    });
    const tStart = Date.now();

    // ---------------------------------------------------------------- 2. the interview
    // The open question is the thread's `.k-ask` that has a title or lead lines and is not the wait (`.k-ask__think`): a question too long to be a title is read as lead lines, with no `.k-ask__q`.
    const peek = () => page.evaluate(() => {
      const th = document.querySelector('.s-thread');
      const ask = [...(th?.querySelectorAll('.k-ask') ?? [])].find((a) => !a.querySelector('.k-ask__think') && a.querySelector('.k-ask__q, .k-ask__lead'));
      const words = ask ? [...ask.querySelectorAll('.k-ask__lead, .k-ask__q')].map((e) => e.textContent?.trim() ?? '').filter(Boolean).join(' ') : null;
      return {
        q: words,
        // an answer is being read, or the page is finding out whether a run has asked this question already: the control is held
        locked: !!ask?.querySelector('[data-locked], .k-tile:disabled, .k-starter:disabled, .k-ask__decide:disabled, .k-answer-send:disabled, .k-dial__n:disabled'),
        think: th?.querySelector('.k-ask__think')?.textContent ?? null,
        card: !!document.querySelector('.k-approval[data-kind="brief"][data-state="waiting"]'),
        chips: th?.querySelectorAll('.k-trail__chip').length ?? 0,   // one for each answer folded into the trail
        toast: [...document.querySelectorAll('.k-toast[role="alert"]')].map((e) => e.textContent ?? '').join(' | '),
        closing: [...(th?.querySelectorAll('.k-msg') ?? [])].at(-1)?.textContent?.trim() ?? '',
      };
    });
    const fatal = (what: string): never => {
      out.transcript = transcript;
      throw new Error(`${what}\ntranscript:\n${transcript.map((t) => `  ${t.n}. (${t.secs} s, ${t.control}) ${t.question}\n     -> ${t.answer}`).join('\n')}`);
    };

    /** Answers the open question with its first proposed answer; "Decide for me" where it offers none; the smallest valid answer for a control of another kind. */
    async function answerFirst(): Promise<{ control: string; answer: string }> {
      const ask = page.locator('.s-thread .k-ask').filter({ hasNot: page.locator('.k-ask__think') }).filter({ has: page.locator('.k-ask__q, .k-ask__lead') });
      const tiles = ask.locator('.k-tile');
      if (await tiles.count()) {
        if (await ask.locator('.k-tiles[data-multi]').count()) {
          // pick several: Studio's own ticks are the proposal; with none, the first
          if (!(await ask.locator('.k-tile[aria-checked="true"]').count())) await tiles.first().click();
          const send = ask.locator('.k-answer-send');
          const answer = (await send.innerText()).replace(/\s*↵\s*$/, '').trim();
          await send.click();
          return { control: 'multi', answer };
        }
        const first = tiles.first();
        const answer = (await first.locator('.k-tile__t').innerText()).trim();
        const control = (await ask.locator('.k-tiles[data-cols="2"]').count()) ? 'confirm' : 'choice';
        await first.click();
        return { control, answer };
      }
      const starter = ask.locator('.k-starter').first();
      if (await starter.count()) {
        const answer = (await starter.innerText()).trim();
        await starter.click();
        return { control: 'words (a starter)', answer };
      }
      if (await ask.locator('.k-dial').count()) {
        // a scale or a number: Studio's own stop or value, sent as it stands
        const send = ask.locator('.k-answer-send');
        const answer = (await send.innerText()).replace(/\s*↵\s*$/, '').trim();
        const control = (await ask.locator('.k-dial__n').count()) ? 'number' : 'scale';
        await send.click();
        return { control, answer };
      }
      const decide = ask.locator('.k-ask__decide');
      if (await decide.count()) {
        await decide.click();
        return { control: 'words (decide)', answer: 'Decide for me' };
      }
      // a control this script does not know: the composer, the words that ask Studio to choose
      const composer = page.getByRole('textbox', { name: 'Message', exact: true });
      await composer.fill('Decide for me');
      await composer.press('Enter');
      return { control: 'unknown (typed)', answer: 'Decide for me' };
    }

    /** The map on the Brief view, as it should be at this turn (cheap truths: stage, the keeps lane, the records, nothing left firing, nothing clipped). */
    async function checkMap(n: number): Promise<void> {
      const step = `interview turn ${n}`;
      const brief = (await call<{ data: Brief }>(page, `/projects/${slug}/brief`)).body?.data;
      if (!brief || brief.screens.length + brief.records.length === 0) return;   // nothing to draw yet: the map says so in words
      const board = page.locator('.s-fm-board');
      try {
        await expect(board).toHaveAttribute('data-stage', 'plan', { timeout: 10_000 });
      } catch {
        return problem(step, `the map is not at the plan stage (data-stage ${await board.getAttribute('data-stage').catch(() => 'missing')}) with ${brief.screens.length} screens and ${brief.records.length} records in the Brief`);
      }
      const read = () => page.evaluate(() => {
        const pane = document.querySelector('.s-fm')!.getBoundingClientRect();
        const pieces = [...document.querySelectorAll<HTMLElement>('.s-fm-node, .s-fm-rec')];
        const clipped = pieces.filter((e) => { const r = e.getBoundingClientRect(); return r.x < pane.x - 1 || r.y < pane.y - 1 || r.right > pane.right + 1 || r.bottom > pane.bottom + 1; }).map((e) => e.dataset.key);
        return {
          keeps: !!document.querySelector('.s-fm-lane--keeps'),
          recs: document.querySelectorAll('.s-fm [data-rec]').length,
          firing: [...document.querySelectorAll<HTMLElement>('.s-fm [data-state="firing"]')].map((e) => e.dataset.key ?? e.className),
          clipped,
          pans: document.querySelector('.s-fm')!.hasAttribute('data-pan'),
        };
      });
      // the map follows the Brief a beat behind it: it may take a moment for a piece to settle, never ten seconds
      let m = await read();
      const t = Date.now();
      while (Date.now() - t < 10_000 && (m.firing.length || m.recs !== brief.records.length || (brief.records.length > 0 && !m.keeps))) { await sleep(500); m = await read(); }
      if (m.firing.length) problem(step, `10 s after the question was in, still firing: ${m.firing.join(', ')}`);
      if (brief.records.length > 0 && !m.keeps) problem(step, 'the Brief has records and the map has no "What it keeps" lane');
      if (m.recs !== brief.records.length) problem(step, `the map has ${m.recs} records, the Brief ${brief.records.length}`);
      if (m.clipped.length && !m.pans) problem(step, `pieces clipped by the pane's edge with no scroll: ${m.clipped.join(', ')}`);
    }

    await test.step('2 the interview, one question a turn', async () => {
      let prev = '';
      let since = tStart;
      for (let n = 1; ; n++) {
        let closed = 0;
        const s = await until(`question ${n} (or the end of the interview)`, WAIT.question, async () => {
          const s = await peek();
          if (s.toast) fatal(`A toast says: ${s.toast}`);
          // a new question: other words than the one answered, or the same words asked again (the trail has the answers' chips by then: n - 1 of them)
          // once the card says the brief is ready, a person approves: the question that is still open ("Is anything missing?") offers things to add, and taking
          // the first of them every time never ends (a real run went twenty turns that way)
          if (s.q && !s.locked && (s.q !== prev || s.chips >= n - 1)) return { ...s, end: s.card, closing: s.card ? s.q : s.closing };
          // no question, Studio is not reading, and the card waits: the interview is over (twice running, so a gap between two questions is not taken for it)
          if (!s.q && !s.think && s.card) { if (++closed >= 2) return { ...s, end: true }; } else closed = 0;
          return false;
        }).catch((e) => { if (/\ntranscript:/.test(String(e.message))) throw e; return fatal(String(e.message ?? e)); });
        const took = secs(Date.now() - since);
        if (s.end) {
          console.log(`the interview is over after ${transcript.length} questions: "${s.closing.slice(0, 120)}"`);
          out.closing = s.closing;
          await shot(page, `journey-02-turn-${String(n).padStart(2, '0')}-end`);
          break;
        }
        if (n > MAX_TURNS) fatal(`The interview has not finished after ${MAX_TURNS} questions (question ${n}: ${s.q})`);
        console.log(`turn ${n} (${took} s): ${s.q}`);
        await checkMap(n);
        await shot(page, `journey-02-turn-${String(n).padStart(2, '0')}`);
        const a = await answerFirst();
        since = Date.now();
        prev = s.q!;
        transcript.push({ n, question: s.q!, secs: took, control: a.control, answer: a.answer });
        console.log(`   ${a.control}: ${a.answer}`);
      }
      out.transcript = transcript;
      out.questions = transcript.length;
      out.interviewSecs = secs(Date.now() - tStart);
    });
    phase = 'brief';

    // ---------------------------------------------------------------- 3. the brief is whole
    const card = page.getByRole('group', { name: 'The brief is ready to build' });
    const chips = card.locator('.k-approval__look .k-briefsection__chip');
    const approve = card.getByRole('button', { name: /Approve and build/ });
    const colours = () => chips.evaluateAll((els) => els.map((e) => (e as HTMLElement).style.getPropertyValue('--k-swatch').trim()));
    /** The map's own look: how many planned pages there are, how many wear it, and its colours. */
    const mapLook = () => page.evaluate(() => {
      const planned = [...document.querySelectorAll<HTMLElement>('.s-fm .s-fm-node[data-state="planned"]')];
      const b = document.querySelector<HTMLElement>('.s-fm-board');
      return { planned: planned.length, worn: planned.filter((e) => e.hasAttribute('data-look')).length, vars: ['canvas', 'ink', 'accent'].map((k) => b?.style.getPropertyValue(`--a-${k}`).trim().toLowerCase() ?? '').join('|') };
    });
    const looks = async (): Promise<Job[]> => ((await call<Job[]>(page, `/projects/${slug}/jobs`)).body ?? []).filter((j) => j.kind === 'LOOK').sort((a, b) => a.number - b.number);
    let tReady = Date.now();
    let lookColours: string[] = [];

    await test.step('3 the brief is whole: its head and card, the look on the card and on the map', async () => {
      await expect(page.locator('.s-brief-ready')).toContainText('Ready to build', { timeout: 30_000 });
      await expect(card).toBeVisible({ timeout: 30_000 });
      tReady = Date.now();
      const facts = (await card.locator('.k-approval__fact').first().innerText()).replace(/\s+/g, ' ');
      const kinds = /(\d+) kinds? of (?:people|person) · (\d+) kinds? of things? · (\d+) pages?/.exec(facts);
      console.log(`the card: ${facts}`);
      if (!kinds) problem('brief card', `its facts do not say kinds of people, kinds of things and pages: "${facts}"`);
      else {
        const brief = (await call<{ data: Brief }>(page, `/projects/${slug}/brief`)).body.data;
        const said = [brief.roles.length, brief.records.length, brief.screens.length].join('/'), saw = kinds.slice(1).join('/');
        if (said !== saw) problem('brief card', `facts say ${saw} (people/things/pages), the Brief holds ${said}`);
        out.facts = { people: +kinds[1], things: +kinds[2], pages: +kinds[3] };
      }
      await shot(page, 'journey-03-ready');
      await expect(chips).toHaveCount(3, { timeout: WAIT.look });
      out.lookSecs = secs(Date.now() - tReady);
      out.lookJobSecs = secsOf((await looks())[0]);
      lookColours = await colours();
      console.log(`the look: ${lookColours.join(' ')} (${out.lookSecs} s on the card, the job ${out.lookJobSecs} s)`);
      await expect(card.locator('.k-briefsection__swatch')).toHaveText(['Canvas', 'Ink', 'Accent'], { useInnerText: true });
      // the map's pages wear it (the ripple takes a moment)
      let m = await mapLook();
      await until('the map to wear the look', 15_000, async () => { m = await mapLook(); return m.planned > 0 && m.worn === m.planned && m.vars.replace(/\|/g, '') !== ''; }).catch(() => problem('look on the map', `${m.worn} of ${m.planned} planned pages wear the look (vars "${m.vars}")`));
      await shot(page, 'journey-03-look');
    });

    // ---------------------------------------------------------------- 4. another look
    await test.step('4 Try another look: held, then new colours on the card and the map', async () => {
      const before = await mapLook();
      const again = card.getByRole('button', { name: 'Try another look' });
      const tAgain = Date.now();
      await again.click();
      const making = card.locator('.k-approval__making');
      await expect(making).toHaveText(/Choosing another look/, { timeout: 15_000 });
      await expect(approve).toHaveAttribute('aria-disabled', 'true');
      await expect(chips).toHaveCount(0);   // the old colours are not the new look's
      await shot(page, 'journey-04-making');
      await expect(making).toHaveCount(0, { timeout: WAIT.look });
      await expect(chips).toHaveCount(3, { timeout: 15_000 });
      out.anotherLookSecs = secs(Date.now() - tAgain);
      const now = await colours();
      console.log(`another look: ${now.join(' ')} (${out.anotherLookSecs} s)`);
      out.lookColours = { first: lookColours, another: now };
      if (!now.some((c, i) => c.toLowerCase() !== (lookColours[i] ?? '').toLowerCase())) problem('another look', `none of the three colours changed: ${now.join(' ')}`);
      await expect(approve).not.toHaveAttribute('aria-disabled', 'true');
      let m = await mapLook();
      await until('the map to take the new look', 15_000, async () => { m = await mapLook(); return m.planned > 0 && m.worn === m.planned && m.vars !== before.vars; }).catch(() => problem('another look', `the map did not take it: ${m.worn} of ${m.planned} pages wear a look, vars "${m.vars}" (was "${before.vars}")`));
      const all = await looks();
      out.anotherLookJobSecs = secsOf(all.at(-1));
      await shot(page, 'journey-04-another');
    });

    // ---------------------------------------------------------------- 5. approve and build
    const stateOf = () => page.locator('.s-build-state').getAttribute('data-state', { timeout: 2000 }).catch(() => null);
    let tPress = 0;
    await test.step('5 Approve and build: the Build view, one map, one clock, pages land and fill', async () => {
      phase = 'build';
      tPress = Date.now();
      await approve.click();
      await page.waitForURL(/view=build/, { timeout: 30_000 }).catch(async (e) => fatal(`Approve did not open the Build view: ${(await page.locator('.k-toast').allInnerTexts()).join(' | ') || e.message}`));
      await expect(page.locator('.s-build-map .s-fm-board')).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.s-build-state')).toHaveAttribute('data-state', 'running', { timeout: 30_000 });
      await expect(page.locator('.s-build-state__run')).toBeVisible();
      await expect(page.locator('.s-build-state__run')).toContainText('Building');
      expect(new URL(page.url()).searchParams.get('view')).toBe('build');
      await shot(page, 'journey-05-build-00');
      let lastShot = Date.now(), n = 1, clocks = 0;
      for (;;) {
        const st = await stateOf();
        if (st === 'done') break;
        if (st === 'failed' || st === 'stopped') {
          const jobs = (await call<Job[]>(page, `/projects/${slug}/jobs`)).body ?? [];
          await shot(page, 'journey-05-build-ended');
          fatal(`The build ${st} after ${secs(Date.now() - tPress)} s. Jobs: ${jobs.map((j) => `#${j.number} ${j.kind} ${j.status}${j.error ? ` (${j.error.slice(0, 200)})` : ''}`).join('; ')}`);
        }
        if (Date.now() - tPress > WAIT.build) { await shot(page, 'journey-05-build-timeout'); fatal(`The build has not ended after ${secs(WAIT.build)} s (the head says ${st})`); }
        clocks = Math.max(clocks, await page.locator('.s-build-clock').count());
        if (Date.now() - lastShot >= 20_000) {
          lastShot = Date.now();
          console.log(`${Math.round((lastShot - tPress) / 1000)} s: ${(await page.locator('.s-build-counts').innerText().catch(() => '')).replace(/\s+/g, ' ')}`);
          await shot(page, `journey-05-build-${String(n++).padStart(2, '0')}`);
        }
        await sleep(1000);
      }
      out.pressToLiveSecs = secs(Date.now() - tPress);
      // Live: nothing on the map is left firing (a piece may take a moment to cool)
      await until('the map to settle', 10_000, async () => !(await page.locator('.s-build-map [data-state="firing"]').count())).catch(() => problem('build', 'the build is Live and a piece of the map is still firing 10 s after'));
      if (clocks !== 1) problem('build', `${clocks} clocks showed in the head at most (one is right)`);
      await shot(page, 'journey-05-build-end');
    });

    // what the page's watcher saw from the press on
    const w = await page.evaluate(() => (window as unknown as { __jr: Watched }).__jr);
    await test.step('5b what was seen during the build', async () => {
      const all = Object.entries(w.trans).filter(([k]) => k.startsWith('node:'));
      const pages = all.filter(([, l]) => l.at(-1)![0] !== 'gone');   // the pages the map ends with
      const recs = Object.entries(w.trans).filter(([k]) => k.startsWith('rec:'));
      const states = (l: [string, number][]) => l.map(([s]) => s).join('>');
      // the Build map starts as the Brief's canvas: its first frame is what the Brief view drew a moment before the press (each piece's state, the pages in the look),
      // nothing planned there is ever raw on Build, a record the plan tells as the brief made it does not fire, and only the pages new to the plan fire in as it plans
      const planned = Object.entries(w.brief).filter(([, [s]]) => s === 'planned').map(([k]) => k);
      out.briefPlanned = planned.length;
      if (!planned.length) problem('build', 'nothing was planned on the Brief map before the press');
      for (const k of planned) {
        const was = w.brief[k], first = w.first?.[k], l = w.trans[k] ?? [];
        if (first && (first[0] !== was[0] || first[1] !== was[1])) problem('build', `${k} was ${was[0]}${was[1] ? ' in the look' : ''} on the Brief map and ${first[0]}${first[1] ? ' in the look' : ''} in the first frame of Build`);
        if (l.some(([s]) => s === 'raw')) problem('build', `${k} was planned on the Brief map and drawn raw on Build (${states(l)})`);
      }
      const fired = recs.filter(([, l]) => l.some(([s]) => s === 'firing')).map(([k]) => k);
      console.log(`${planned.length} pieces planned on the Brief map; records that fired on Build (the plan changed them): ${fired.join(', ') || 'none'}`);
      const fresh = pages.filter(([k]) => !(k in w.brief));
      for (const [k, l] of fresh) if (!l.some(([s]) => s === 'firing')) problem('build', `page ${k} is new to the plan and was never seen firing (${states(l)})`);
      console.log(`${fresh.length} pages new to the plan; ${all.length - pages.length} of the Brief's screens left the map`);
      out.pressToFirstPageSecs = w.firstPage ? secs(w.firstPage - tPress) : null;
      out.pages = pages.length;
      const landed = { first: w.count[0]?.[1] ?? 0, final: w.count.at(-1)?.[1] ?? 0, left: all.length - pages.length };
      out.mapPages = { ...landed, counts: w.count.map(([t, n]) => `${secs(t - tPress)} s: ${n}`) };
      console.log(`first page written ${out.pressToFirstPageSecs} s after the press; the map had ${landed.first} pages when it opened, ${landed.final} at the end (${landed.left} of the first left it), ${recs.length} records`);
      if (!w.firstPage) problem('build', 'no page was ever seen being written on the map');
      for (const [k, l] of recs) if (!['planned', 'built'].includes(l.at(-1)![0])) problem('build', `record ${k} ends ${l.at(-1)![0]} (${states(l)})`);
      const filled = pages.filter(([, l]) => /firing/.test(states(l)) && l.at(-1)![0] === 'built');
      console.log(`${filled.length} of ${pages.length} pages were seen firing and then built`);
      if (!pages.length) problem('build', 'no page on the Build map');
      for (const [k, l] of pages) if (l.at(-1)![0] !== 'built') problem('build', `page ${k} ends ${l.at(-1)![0]} (${states(l)})`);
      if (pages.length && !filled.length) problem('build', 'no page was seen firing and then built');
      // the pages land before they fill: some page was planned before the first one was written
      if (w.firstPage && !pages.some(([, l]) => l.some(([s, t]) => s === 'planned' && t <= w.firstPage!))) problem('build', 'no page was planned (landed) before the first page was written');
      for (const b of w.bad) problem(`never (${b.view} view, ${secs(b.t - tPress)} s from the press)`, b.what);
      // one clock, running: it counted up
      const ticks = new Set(w.clock.map(([, c]) => c));
      if (ticks.size < 3) problem('build', `the clock showed ${ticks.size} different readings (${[...ticks].slice(0, 5).join(', ')})`);
    });

    // ---------------------------------------------------------------- 6. the end
    await test.step('6 the end: Live, the plan as one line, the lanes, Simple and Technical', async () => {
      await expect(page.locator('.s-build-state__done')).toBeVisible();
      await expect(page.locator('.s-build-state__done')).toContainText('Live');
      await expect(page.getByRole('button', { name: /Open the app/ })).toBeVisible();
      out.buildCounts = (await page.locator('.s-build-counts').innerText()).replace(/\s+/g, ' ');
      await soft('the plan as one line', async () => {
        const line = page.locator('.s-thread .k-approval[data-kind="plan"] .k-approval__line').last();
        await expect(line).toContainText(/Planned · \d+ pages?/, { timeout: 15_000 });
        out.planLine = (await line.innerText()).replace(/\s+/g, ' ');
        await expect(page.locator('.s-thread .k-approval[data-kind="plan"][data-state="waiting"]')).toHaveCount(0);
      });
      // the pages are in more than one role's lane when the Brief has more than one kind of person
      const brief = (await call<{ data: Brief }>(page, `/projects/${slug}/brief`)).body.data;
      const lanes = await page.evaluate(() => {
        const lane = [...document.querySelectorAll<HTMLElement>('.s-build-map .s-fm-lane:not(.s-fm-lane--keeps)')].map((l) => l.getBoundingClientRect());
        const at = (e: HTMLElement) => { const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return lane.findIndex((l) => x >= l.x && x <= l.right && y >= l.y && y <= l.bottom); };
        const used = new Set([...document.querySelectorAll<HTMLElement>('.s-build-map .s-fm-node')].map(at).filter((i) => i >= 0));
        return { lanes: lane.length, used: used.size };
      });
      out.lanes = lanes;
      console.log(`${brief.roles.length} kinds of people in the Brief; the map has ${lanes.lanes} lanes, pages in ${lanes.used} of them`);
      if (brief.roles.length > 1 && lanes.used < 2) problem('end', `the Brief has ${brief.roles.length} kinds of people and the pages are in ${lanes.used} lane(s)`);
      await shot(page, 'journey-06-live');

      const pageNodes = page.locator('.s-build-map .s-fm-node:not(.s-fm-node--gate)');
      // Simple: a press on a page zooms in, Esc closes
      await soft('Simple zoom', async () => {
        await pageNodes.first().click();
        await expect(page.locator('.s-pm')).toHaveAttribute('data-open', '', { timeout: 15_000 });
        await expect(page.locator('.s-pg__looking')).toHaveCount(0, { timeout: 60_000 });
        await shot(page, 'journey-06-zoom');
        await page.keyboard.press('Escape');
        await expect(page.locator('.s-pm')).not.toHaveAttribute('data-open', '', { timeout: 10_000 });
        await expect(page.locator('.s-fm')).not.toHaveJSProperty('inert', true);
      });

      // Technical: the pane's switch, the Spec opens a file, a page opens a file
      await soft('Technical', async () => {
        await page.locator('.k-topbar').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Technical' }).click();
        const head = page.locator('.s-build-side__head');
        await expect(head.getByRole('button', { name: 'Checks and log' })).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
        await expect(head.getByRole('button', { name: 'Spec', exact: true })).toBeVisible();
        await expect(page.locator('.s-build-side .k-checklist')).toBeVisible();
        await shot(page, 'journey-06-technical-checks');
        await head.getByRole('button', { name: 'Spec', exact: true }).click();
        const doc = page.locator('.s-build-side .s-plan-doc');
        const file = doc.locator('.k-specdoc__path, .k-code__path').first();
        await expect(file).toHaveAttribute('data-full', /\S/, { timeout: 60_000 });
        const first = await file.getAttribute('data-full');
        await shot(page, 'journey-06-technical-spec');
        // a real spec folder has no documents: a page opens screens.json at it, a record the manifest at its model (plan-spec-panel.tsx `fileOf`). MOCK: the mock's
        // folder has the documents, a page's module (or screens.json for a page with none) and data-model.md
        await pageNodes.nth(1).click();
        await expect(file).toHaveAttribute('data-full', MOCK ? /\/(modules\/.+\.md|screens\.json)$/ : /\/screens\.json$/, { timeout: 30_000 });
        const pageFile = await file.getAttribute('data-full');
        await shot(page, 'journey-06-technical-page');
        await page.locator('.s-build-map .s-fm-rec').first().click();
        await expect(file).toHaveAttribute('data-full', MOCK ? /\/data-model\.md$/ : /\.manifest\.json$/, { timeout: 30_000 });
        out.specFiles = [first, pageFile, await file.getAttribute('data-full')];
        console.log(`the spec opened ${out.specFiles}`);
        await shot(page, 'journey-06-technical-record');
      });
      await page.locator('.k-topbar').getByRole('group', { name: 'Detail' }).getByRole('button', { name: 'Simple' }).click();
    });

    // ---------------------------------------------------------------- 7. the App view
    await test.step('7 the App view: the app answers at its preview address; then stop it', async () => {
      phase = 'app';
      type P = { preview: { webUrl: string; awake: boolean } | null };
      let proj = (await call<P>(page, `/projects/${slug}`)).body;
      // MOCK: only Harbour has a preview page in the mock. A stub that answers 200 on the project's port stands in, so the frame, the 200 and the stop are rehearsed
      if (MOCK && proj.preview) {
        const url = new URL(proj.preview.webUrl, REAL_URL);
        if (url.origin !== new URL(REAL_URL).origin) {
          stub.server = http.createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>stub app</title><h1>Preview stub</h1>'); });
          await new Promise<void>((done, fail) => { stub.server!.once('error', fail); stub.server!.listen(Number(url.port), '127.0.0.1', done); }).catch((e) => problem('app', `the rehearsal's stub could not listen on ${url.port}: ${e.message}`));
        }
      }
      const navs: number[] = [];   // the frame's own navigations: redirects (3xx) on the way are fine, the last answer is 200
      page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() !== page.mainFrame()) navs.push(r.status()); });
      await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'App' }).click();
      await page.waitForURL(/view=app/, { timeout: 15_000 });
      proj = (await call<P>(page, `/projects/${slug}`)).body;
      if (!proj.preview?.webUrl) fatal('The project has no preview address');
      const base = new URL(proj.preview!.webUrl, REAL_URL).toString();
      out.previewUrl = base;
      const direct = await page.context().request.get(base, { timeout: 30_000 }).catch((e) => ({ status: () => -1, e }));
      out.previewStatus = direct.status();
      if (direct.status() !== 200) problem('app', `GET ${base} answered ${direct.status()}`);
      const frame = page.locator('.k-deviceframe__screen iframe');
      await expect(frame).toBeVisible({ timeout: 90_000 });
      await expect.poll(() => navs.at(-1), { timeout: 60_000, message: `the frame's navigations answered ${navs.join(', ')}` }).toBe(200);
      if (navs.some((s) => s >= 400)) problem('app', `the frame's navigation answered ${navs.join(', ')}`);
      console.log(`the app: ${base} answers ${direct.status()}; its frame loaded (${navs.join(', ')})`);
      await page.waitForTimeout(2000);
      await shot(page, 'journey-07-app');
    });
  } catch (e) {
    out.error = String((e as Error).message ?? e).slice(0, 4000);
    await shot(page, 'journey-failed').catch(() => {});
    throw e;
  } finally {
    // the app must not keep its memory, whatever happened: stop it. And the numbers are written whatever happened.
    if (slug) {
      phase = 'cleanup';
      const stopped = await call(page, `/admin/containers/${slug}/stop`, 'POST').catch(() => null);
      out.stopped = stopped?.status ?? null;
      const usage = await call<{ total?: { costUsd?: number } }>(page, `/projects/${slug}/usage`).catch(() => null);
      out.costUsd = usage?.body?.total?.costUsd ?? null;
      const jobs = await call<Job[]>(page, `/projects/${slug}/jobs`).catch(() => null);
      out.jobs = (jobs?.body ?? []).slice().sort((a, b) => a.number - b.number).map((j) => `#${j.number} ${j.kind} ${j.status} ${secsOf(j) ?? '?'} s $${(j.costUsd ?? 0).toFixed(2)}`);
    }
    await new Promise<void>((done) => (stub.server ? stub.server.close(() => done()) : done()));
    out.totalSecs = secs(Date.now() - t0);
    out.problems = problems;
    out.abortedStreams = aborted.length;
    const turns = transcript.map((t) => t.secs);
    const row = (k: string, v: unknown) => console.log(`  ${k.padEnd(26)}${v ?? 'n/a'}`);
    console.log('\n  THE JOURNEY');
    row('project', slug);
    row('questions', out.questions);
    row('seconds a turn', turns.length ? `avg ${secs((turns.reduce((a, b) => a + b, 0) / turns.length) * 1000)} (min ${Math.min(...turns)}, max ${Math.max(...turns)})` : null);
    row('the look (s)', `${out.lookSecs ?? 'n/a'} on the card, job ${out.lookJobSecs ?? 'n/a'}`);
    row('another look (s)', `${out.anotherLookSecs ?? 'n/a'} on the card, job ${out.anotherLookJobSecs ?? 'n/a'}`);
    row('press to first page (s)', out.pressToFirstPageSecs);
    row('press to live (s)', out.pressToLiveSecs);
    row('pages', out.pages);
    row('cost (usage)', out.costUsd == null ? null : `$${Number(out.costUsd).toFixed(2)}`);
    row('app stopped', out.stopped);
    row('jobs', (out.jobs as string[] | undefined)?.join('; '));
    row('problems', problems.length);
    for (const p of problems) console.log(`    - ${p}`);
    writeFileSync(path.join(OUT, 'real-journey.json'), JSON.stringify(out, null, 2));
  }
  expect(problems, `what went wrong on the way:\n${problems.map((p) => `  - ${p}`).join('\n')}`).toEqual([]);
});

/**
 * The page's own watcher (it lives in the page, so it sees what polling from outside cannot): the states every piece of the Build map goes through and when, the first page written,
 * the clock's readings, and what must never show: the plan's approval card or the words "Approve the plan and build" or "Plan ready" anywhere, and "Ready to build" on the Build
 * view (its own panel: the Brief's head says it, rightly, while the map crossfades).
 */
async function watch(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __jr?: Watched };
    if (w.__jr) return;
    const jr: Watched = { trans: {}, count: [], firstPage: null, bad: [], clock: [], brief: {}, first: null };
    w.__jr = jr;
    const pieces = (board: Element) => Object.fromEntries([...board.querySelectorAll<HTMLElement>(':scope > .s-fm-node, :scope > .s-fm-rec')].map((e): [string, [string, boolean]] => [e.dataset.key!, [e.dataset.state ?? '', e.hasAttribute('data-look')]]));
    const scan = () => {
      const t = Date.now();
      const board = document.querySelector('.s-build-map .s-fm-board'), briefBoard = document.querySelector('.s-brief-map .s-fm-board');
      if (!board && briefBoard) jr.brief = pieces(briefBoard);
      if (board && !jr.first) jr.first = pieces(board);
      const here = new Set<string>();
      document.querySelectorAll<HTMLElement>('.s-build-map [data-key]').forEach((e) => {
        const l = (jr.trans[e.dataset.key!] ??= []), s = e.dataset.state ?? '';
        here.add(e.dataset.key!);
        if (l.at(-1)?.[0] !== s) l.push([s, t]);
      });
      // a piece that leaves the map (the Brief's screen that the site map has no page for) ends 'gone', not in the state it had
      for (const [k, l] of Object.entries(jr.trans)) if (!here.has(k) && l.at(-1)![0] !== 'gone') l.push(['gone', t]);
      const nodes = document.querySelectorAll('.s-build-map .s-fm-node').length;
      if (nodes && jr.count.at(-1)?.[1] !== nodes) jr.count.push([t, nodes]);
      if (jr.firstPage === null && document.querySelector('.s-build-map .s-fm-node[data-state="firing"] .s-build-page, .s-build-map .s-fm-node[data-state="built"] .s-build-page')) jr.firstPage = t;
    };
    new MutationObserver(scan).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'data-look'] });
    const never = (view: string, what: string) => { if (!jr.bad.some((b) => b.what === what && b.view === view)) jr.bad.push({ t: Date.now(), view, what }); };
    setInterval(() => {
      const text = document.body.innerText, build = document.querySelector<HTMLElement>('.s-build-panel');
      const view = build ? 'build' : document.querySelector('.s-brief-panel') ? 'brief' : document.querySelector('.s-live-device') ? 'app' : 'other';
      if (document.querySelector('.k-approval[data-kind="plan"][data-state="waiting"]')) never(view, 'the plan approval card shows');
      if (/Approve the plan and build/.test(text)) never(view, 'the words "Approve the plan and build" show');
      if (/Plan ready/.test(text)) never(view, 'the words "Plan ready" show');
      if (build && /Ready to build/.test(build.innerText)) never(view, 'the words "Ready to build" show on the Build view');
      const clock = document.querySelector<HTMLElement>('.s-build-state__run .s-build-clock');
      if (clock && clock.checkVisibility() && jr.clock.at(-1)?.[1] !== clock.textContent) jr.clock.push([Date.now(), clock.textContent ?? '']);
    }, 300);
  });
}
