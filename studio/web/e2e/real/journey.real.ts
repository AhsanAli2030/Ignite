import { test, expect as base, type Page } from '@playwright/test';
import http from 'node:http';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { SIGNED_IN } from '../fixtures';
import { OUT, shot, signIn } from './common';
import { REAL_API, REAL_URL } from './playwright.config';

/**
 * The whole journey, once, as a person walks it (Brief to Build: no Plan step): a sentence on Home, the interview in plan mode (Studio reads it, asks at
 * most two rounds of questions on one tabbed card each: the first answer of the first question picked, Studio's picks kept), the brief's card (what Studio
 * decided, what is ready for the build), a change asked for in words, "Approve and build", the one map that shows the plan and the build, the live app, the App view.
 * Real money: a real interview, a change, a look, a plan and a build (about $3 to $4). Run it once on purpose, from studio/web/e2e:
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
/** Rounds of questions an app's interview asks at most (shared/interview.ts MAX_ROUNDS). */
const MAX_ROUNDS = 2;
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

    // ---------------------------------------------------------------- 2. the interview, in plan mode
    // Studio reads the sentence (the plan's line: Reading your idea), then asks at most MAX_ROUNDS rounds, each in the question box docked over the composer (one
    // question at a time, a summary after the last), and writes the plan; the film plays the app on the canvas meanwhile (intro, modules, roles, then the
    // workflows). A person picks the first answer of the first question, keeps Studio's picks on the rest, and sends from the summary. No question at all is fine
    // when the sentence said everything.
    const thread = page.locator('.s-thread');
    const roundCard = page.locator('.s-dock .k-batch:not([data-arriving])');
    const peek = () => page.evaluate(() => {
      const th = document.querySelector('.s-thread');
      const box = document.querySelector('.s-dock .k-batch');
      const name = box?.getAttribute('aria-label') ?? '';
      return {
        round: box && !box.hasAttribute('data-arriving') ? name : null,
        tabs: [...(box?.querySelectorAll('.k-batch__step') ?? [])].map((t) => t.getAttribute('title') ?? ''),
        locked: !!box?.hasAttribute('data-locked'),
        think: th?.querySelector('.k-msg__think[data-state="live"]')?.textContent ?? null,
        card: !!document.querySelector('.s-brief-approve:not([data-held])'),
        steps: document.querySelector('[data-plan-steps] .k-planline__words')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        toast: [...document.querySelectorAll('.k-toast[role="alert"]')].map((e) => e.textContent ?? '').join(' | '),
        closing: [...(th?.querySelectorAll('.k-msg__text') ?? [])].at(-1)?.textContent?.trim() ?? '',
      };
    });
    const fatal = (what: string): never => {
      out.transcript = transcript;
      throw new Error(`${what}\ntranscript:\n${transcript.map((t) => `  ${t.n}. (${t.secs} s, ${t.control}) ${t.question}\n     -> ${t.answer}`).join('\n')}`);
    };

    /** The round on screen answered as a person would: the first answer of the first question picked (Studio's pick on a question with no rows), the rest kept, then Send answers on the summary. */
    async function answerRound(n: number, took: number): Promise<void> {
      const count = await roundCard.locator('.k-batch__step').count();
      for (let i = 0; i < count; i++) {
        const q = (await roundCard.locator('.k-batch__q').first().innerText().catch(() => '')).trim();
        const radios = roundCard.locator('.k-batch__opt[role="radio"]');
        const rec = roundCard.locator('.k-batch__opt:has(.k-batch__rec) .k-batch__optlabel');
        let answer = `Studio’s pick: ${(await rec.count() ? (await rec.allInnerTexts()).map((t) => t.replace(/\s*Recommended$/, '')).join(', ') : (await roundCard.locator('.k-batch__pick').innerText().catch(() => '')).replace(/^Recommended:\s*/, ''))}`;
        let control = 'kept';
        if (i === 0 && n === 1 && (await radios.count())) {
          answer = (await radios.first().locator('.k-batch__optlabel').innerText()).replace(/\s*Recommended$/, '').trim();
          control = 'picked';
          await radios.first().click();   // a pick-one's press is its answer: the box moves on by itself
          await expect(roundCard.locator('.k-batch__step').nth(Math.min(i + 1, count - 1))).toHaveAttribute('data-s', i + 1 < count ? 'now' : 'done');
        } else {
          await roundCard.getByRole('button', { name: /^Next/ }).click();
        }
        transcript.push({ n: transcript.length + 1, question: `[round ${n}] ${q}`, secs: i === 0 ? took : 0, control, answer });
        console.log(`   ${q} -> ${control}: ${answer}`);
      }
      await expect(roundCard.locator('.k-batch__now')).toHaveText('Review your answers');   // the summary: every answer, Studio's picks marked
      await expect(roundCard.locator('.k-batch__review').last()).toBeVisible();
      await shot(page, `journey-02-round-${n}-review`);
      await roundCard.getByRole('button', { name: /Send answers/ }).click();
    }

    /** The film on the canvas, as it should be once the plan is written: the app's scene, its modules and its roles, and the workflows' lanes. */
    async function checkFilm(step: string): Promise<void> {
      const brief = (await call<{ data: Brief & { modules?: unknown[] } }>(page, `/projects/${slug}/brief`)).body?.data;
      if (!brief) return;
      const canvas = page.locator('.s-brief-canvas');
      await soft(step, () => expect(canvas.locator('[data-key="intro"]').first()).toBeAttached({ timeout: 15_000 }));
      if (brief.roles.length) await soft(step, () => expect(canvas.locator('[data-key^="role:"]').first()).toBeAttached({ timeout: 15_000 }));
      await soft(step, () => expect(canvas.locator('[data-key^="module:"]').first()).toBeAttached({ timeout: 15_000 }));
    }

    await test.step('2 the interview in plan mode: the read, at most two rounds, the plan written', async () => {
      let since = tStart;
      let rounds = 0;
      let firstSteps = '';
      for (;;) {
        let closed = 0;
        const s = await until(`round ${rounds + 1} (or the end of the interview)`, WAIT.question, async () => {
          const s = await peek();
          if (s.toast) fatal(`A toast says: ${s.toast}`);
          if (!firstSteps && s.steps) firstSteps = s.steps;
          if (s.round && !s.locked) return { ...s, end: false };
          // no round, Studio is not reading, and the card waits: the interview is over (twice running, so the gap between a send and the read is not taken for it)
          if (!s.round && !s.think && s.card) { if (++closed >= 2) return { ...s, end: true }; } else closed = 0;
          return false;
        }).catch((e) => { if (/\ntranscript:/.test(String(e.message))) throw e; return fatal(String(e.message ?? e)); });
        const took = secs(Date.now() - since);
        if (s.end) {
          console.log(`the interview is over after ${rounds} round(s), ${transcript.length} question(s) (${took} s): "${s.closing.slice(0, 120)}"`);
          console.log(`the plan's steps: ${s.steps}`);
          out.closing = s.closing;
          out.steps = s.steps;
          await shot(page, 'journey-02-end');
          break;
        }
        rounds++;
        if (rounds > MAX_ROUNDS) fatal(`A round of questions came after ${MAX_ROUNDS} rounds (${s.tabs.join(', ')})`);
        if (rounds > 1 && s.round !== 'A few follow-up questions') problem('interview', `round ${rounds} is not titled as a follow-up (“${s.round}”)`);
        console.log(`round ${rounds} (${took} s): ${s.tabs.join(', ')} · steps ${s.steps}`);
        if (rounds === 1) await checkFilm('the film while Studio asks');
        await shot(page, `journey-02-round-${rounds}`);
        await answerRound(rounds, took);
        since = Date.now();
      }
      if (!/^Reading your idea/.test(firstSteps)) problem('interview', `the plan's steps did not start at Reading your idea: "${firstSteps}"`);
      await checkFilm('the film once the plan is written');
      out.transcript = transcript;
      out.rounds = rounds;
      out.questions = transcript.length;
      out.interviewSecs = secs(Date.now() - tStart);
    });
    phase = 'brief';

    // ---------------------------------------------------------------- 3. the brief is whole
    // An app's brief is not in the chat (one line says the plan is ready) and shows no look (no swatches, no "Try another look": the look is made in the
    // background and shown by the Build's Look scene); Approve and build is in the canvas head, and what Studio decided is at the top of the brief's drawer.
    const card = page.locator('.s-thread .k-msg__text').filter({ hasText: 'Your plan is ready' });
    const approve = page.locator('.s-brief-approve');
    const looks = async (): Promise<Job[]> => ((await call<Job[]>(page, `/projects/${slug}/jobs`)).body ?? []).filter((j) => j.kind === 'LOOK').sort((a, b) => a.number - b.number);
    let tReady = Date.now();

    await test.step('3 the brief is whole: one line in the chat, Approve in the canvas head, what Studio decided in the brief', async () => {
      await expect(card).toBeVisible({ timeout: 30_000 });
      await expect(approve).toBeVisible();
      tReady = Date.now();
      if (await page.locator('.s-thread .k-approval:not([data-state="done"])').count()) problem('brief card', 'the brief is still a card in the chat');
      const brief = (await call<{ data: Brief }>(page, `/projects/${slug}/brief`)).body.data;
      out.facts = { people: brief.roles.length, things: brief.records.length, pages: brief.screens.length };
      const decided = await page.locator('.s-brief-decided li').allInnerTexts();
      console.log(`Studio decided: ${decided.join(' | ') || '(nothing)'}`);
      out.decided = decided;
      if (await page.locator('.k-briefsection__chip, .k-briefsection__swatch').count()) problem('brief', 'an app’s brief shows the look’s swatches');
      if (await page.getByRole('button', { name: 'Try another look' }).count()) problem('brief', 'an app’s brief offers Try another look');
      await shot(page, 'journey-03-ready');
      // the look and the demo data are made in the background, by the look job
      await until('the look and the demo data to be made', WAIT.look, async () => (await looks()).some((j) => j.status === 'PASSED') || null)
        .catch(async () => problem('ready for the build', `the look job has not passed: ${(await looks()).map((j) => j.status).join(', ')}`));
      out.lookSecs = secs(Date.now() - tReady);
      out.lookJobSecs = secsOf((await looks())[0]);
      console.log(`the look: ${out.lookSecs} s after the plan was ready, the look job ${out.lookJobSecs} s`);
      await shot(page, 'journey-03-prepared');
    });

    // ---------------------------------------------------------------- 4. a change asked for in words
    await test.step('4 a change in words: the person’s words, Studio’s reply, Approve back', async () => {
      const composer = page.getByRole('textbox', { name: 'Message', exact: true });
      const before = await thread.locator('.k-msg').count();
      const tAsk = Date.now();
      await composer.fill('Give the manager a report of the week’s bookings.');
      await composer.press('Enter');
      await expect(thread.locator('.k-msg').filter({ hasText: 'report of the week’s bookings' }).first()).toBeVisible({ timeout: 15_000 });
      await shot(page, 'journey-04-change');
      // Studio's reply (Done, and what changed) comes under the words, and Approve can be pressed again
      await until('Studio’s reply to the change', WAIT.question, async () => ((await thread.locator('.k-msg').count()) >= before + 2 && !(await page.locator('.s-thread .k-msg__think[data-state="live"]').count())) || null)
        .catch((e) => fatal(String(e.message ?? e)));
      out.changeSecs = secs(Date.now() - tAsk);
      console.log(`the change: ${out.changeSecs} s`);
      await expect(card).toBeVisible({ timeout: 30_000 });
      await expect(approve).not.toHaveAttribute('aria-disabled', 'true', { timeout: WAIT.look });
      await shot(page, 'journey-04-changed');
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
    const turns = transcript.map((t) => t.secs).filter((t) => t > 0);   // a round's wait, on its first question
    const row = (k: string, v: unknown) => console.log(`  ${k.padEnd(26)}${v ?? 'n/a'}`);
    console.log('\n  THE JOURNEY');
    row('project', slug);
    row('rounds', out.rounds);
    row('questions', out.questions);
    row('seconds a round', turns.length ? `avg ${secs((turns.reduce((a, b) => a + b, 0) / turns.length) * 1000)} (min ${Math.min(...turns)}, max ${Math.max(...turns)})` : null);
    row('ready for the build (s)', `${out.lookSecs ?? 'n/a'} on the card, look job ${out.lookJobSecs ?? 'n/a'}`);
    row('a change in words (s)', out.changeSecs);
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
