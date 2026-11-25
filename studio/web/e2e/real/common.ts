import { expect, type Page, type Response } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { REAL_API } from './playwright.config';

export const OUT = path.join(import.meta.dirname, '..', 'out');
mkdirSync(OUT, { recursive: true });
export const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `real-${name}.png`) });

export const ADMIN = { email: 'admin@studio.dev', password: 'admin123' };

/** Signs in through the form with the Admin quick button, as a person would. */
export async function signIn(page: Page, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login');
  await page.getByRole('button', { name: 'Sign in as Admin' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

/** A call to the API from the test itself, with the browser's cookies. */
export async function api<T = unknown>(page: Page, p: string, init: { method?: string; json?: unknown } = {}): Promise<{ status: number; body: T }> {
  const res = await page.context().request.fetch(`${REAL_API}/apis/v1${p}`, {
    method: init.method ?? 'GET',
    ...(init.json !== undefined ? { data: init.json, headers: { 'content-type': 'application/json' } } : {}),
  });
  return { status: res.status(), body: (await res.json().catch(() => null)) as T };
}

export const cookies = async (page: Page) => Object.fromEntries((await page.context().cookies([REAL_API, `${REAL_API}/apis/v1/auth`])).map((c) => [c.name, c.value]));

/** Every API response the page gets, as `METHOD path status`. */
export function traffic(page: Page) {
  const seen: string[] = [];
  page.on('response', (r: Response) => {
    if (r.url().startsWith(REAL_API)) seen.push(`${r.request().method()} ${new URL(r.url()).pathname.replace('/apis/v1', '')} ${r.status()}`);
  });
  return seen;
}

export { expect };

/** A signed-in API client (the `request` fixture with the Admin's cookies): for the checks that need no page. */
export async function signedIn(request: import('@playwright/test').APIRequestContext) {
  const res = await request.post(`${REAL_API}/apis/v1/auth/login`, { data: ADMIN });
  expect(res.ok()).toBe(true);
}

/** The frames of an event stream's body. */
export const frames = (body: string): { type: string; [k: string]: unknown }[] => [...body.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]));

export type JobRow = { id: string; number: number; kind: 'SPEC' | 'BUILD' | 'CHANGE'; status: string; phase: string; costUsd: number; error: string | null; ref: string | null; reply: string | null };

/** Waits for the project's newest job (the API lists newest first), or the newest one `which` accepts, to end, screenshotting now and then; returns it. A job that is not there yet is waited for. */
export async function untilJobEnds(page: Page, slug: string, name: string, every = 20_000, which: (j: JobRow) => boolean = () => true): Promise<JobRow> {
  const t0 = Date.now();
  for (let n = 0; ; n++) {
    await page.waitForTimeout(every);
    const j = (await api<JobRow[]>(page, `/studio/projects/${slug}/jobs`)).body.find(which);
    console.log(j ? `${Math.round((Date.now() - t0) / 1000)}s #${j.number} ${j.kind} ${j.status} ${j.phase} cost ${j.costUsd} ${j.error ?? ''}` : `${Math.round((Date.now() - t0) / 1000)}s no ${name} job yet`);
    if (n % 3 === 0) await shot(page, `${name}-${String(n).padStart(2, '0')}`);
    if (j && ['PASSED', 'FAILED', 'CANCELLED'].includes(j.status)) { await shot(page, `${name}-end`); return j; }
  }
}

/** The slug `app-setup.real.ts` wrote (`STUDIO_REAL_KIND=SITE`: the website's), or the one in `env` ("STUDIO_REAL_SLUG=…"). */
export function slugOf(kind: 'APP' | 'SITE' = 'APP', env = process.env.STUDIO_REAL_SLUG): string {
  if (env) return env;
  return JSON.parse(readFileSync(path.join(OUT, kind === 'SITE' ? 'real-site.json' : 'real-app.json'), 'utf8')).slug;
}

/** An app that is still being interviewed (an unapproved brief, its round of questions waiting): `STUDIO_REAL_DRAFT`, which the specs that write to a brief and answer questions need. */
export function draftSlug(): string {
  const slug = process.env.STUDIO_REAL_DRAFT;
  if (!slug) throw new Error('Set STUDIO_REAL_DRAFT to the slug of an app whose round of questions waits (a new app, once Studio has read its line and asked).');
  return slug;
}

/* ---------- an app's interview in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C3) ---------- */

/** Rounds of questions an app's interview asks at most: the first, and one follow-up (shared/interview.ts MAX_ROUNDS). */
export const MAX_ROUNDS = 2;
export type BatchQuestion = { id: string; header: string; question: string; about: string; suggestions: { label: string; detail?: string }[]; pick: number | null; control?: { kind?: string } };
export type BatchMsg = { id: string; role: string; text: string; form?: { kind: 'questions'; batch: number; recap: string; questions: BatchQuestion[] } | { kind: 'answers'; batch: number; questionsId: string } | { kind: 'done'; summary: string; decided: string[]; ready: boolean } | null };
type InterviewView = { thinking: boolean; interview: 'reading' | 'asking' | 'working' | 'done' | 'stalled' | 'legacy' | null; interviewError: string | null; briefReady: boolean };

/** Waits while Studio reads (the description, or a round's answers): the project's `interview` once it is not `reading` or `working`. A stalled read throws its reason. */
export async function untilInterview(request: import('@playwright/test').APIRequestContext, api: string, slug: string, ms = 6 * 60_000): Promise<InterviewView> {
  const t0 = Date.now();
  for (;;) {
    const v = (await (await request.get(`${api}/${slug}`)).json()) as InterviewView;
    if (v.interview === 'stalled') throw new Error(`the interview stalled: ${v.interviewError ?? '(no reason)'}`);
    if (!v.thinking && v.interview !== 'reading' && v.interview !== 'working') return v;
    if (Date.now() - t0 > ms) throw new Error(`Studio was still reading after ${Math.round(ms / 1000)} s (interview ${v.interview})`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** The round waiting for its answers (the newest questions form with no answers form after it), or null. */
export async function openRound(request: import('@playwright/test').APIRequestContext, api: string, slug: string) {
  const msgs = (await (await request.get(`${api}/${slug}/messages`)).json()) as BatchMsg[];
  const at = msgs.findLastIndex((m) => m.form?.kind === 'questions');
  if (at < 0 || msgs.slice(at + 1).some((m) => m.form?.kind === 'answers')) return null;
  const f = msgs[at].form as Extract<NonNullable<BatchMsg['form']>, { kind: 'questions' }>;
  return { id: msgs[at].id, batch: f.batch, recap: f.recap, questions: f.questions };
}

/**
 * An app's interview to its end through the API, as the card sends it: each round (at most MAX_ROUNDS) answered with Studio's picks kept, except `pick`'s choice
 * on the first question (`first`: that question's first answer, picked by the person, so an answer that is not Studio's own is read too). Returns the rounds, in order.
 */
export async function answerRounds(request: import('@playwright/test').APIRequestContext, api: string, slug: string, pick: 'studio' | 'first' = 'studio') {
  const rounds: NonNullable<Awaited<ReturnType<typeof openRound>>>[] = [];
  for (;;) {
    const v = await untilInterview(request, api, slug);
    if (v.interview !== 'asking') return { rounds, end: v };
    const round = await openRound(request, api, slug);
    expect(round, 'the interview is asking: a round waits').not.toBeNull();
    rounds.push(round!);
    expect(rounds.length, `no more than ${MAX_ROUNDS} rounds`).toBeLessThanOrEqual(MAX_ROUNDS);
    const q = round!.questions[0];
    const answers = pick === 'first' && q?.suggestions[0] && (q.control?.kind === 'choice' || q.control?.kind === 'confirm') ? [{ id: q.id, selected: [q.suggestions[0].label], other: '' }] : [];
    const res = await request.post(`${api}/${slug}/answers`, { data: { questionsId: round!.id, answers, note: '' } });
    expect(res.status(), `POST answers (round ${round!.batch})`).toBe(200);
    console.log(`round ${round!.batch}: ${round!.questions.map((x) => x.header).join(', ')}${answers.length ? ` (picked “${answers[0].selected[0]}”)` : ' (Studio’s picks)'}`);
  }
}
