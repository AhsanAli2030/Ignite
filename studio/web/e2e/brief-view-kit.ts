import type { APIRequestContext, Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * What the Brief view's specs share (brief-view.spec.ts and the shots beside it): Harbour's interview cut after some answers (`asking`), with the brief as
 * those answers left it. The answers are answered here, so no message or brief change reaches the mock store (one copy per server, shared by every spec).
 */
export const MOCK = '/api/mock/studio';
export const PROJECT = /\/api\/mock\/studio\/projects\/harbour$/;
export const BRIEF = /\/api\/mock\/studio\/projects\/harbour\/brief$/;
export const MESSAGES = /\/api\/mock\/studio\/projects\/harbour\/messages$/;
export const EDITS = /\/api\/mock\/studio\/projects\/harbour\/brief\/edits$/;
/** `finished`: the whole interview (these tests cut Harbour's transcript themselves); false: DRAFTING partway, as interview-v2 draws it (see `describe('answer previews')`). */
export const scenario = async (request: APIRequestContext, status: string, finished = true) => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, finished } })).ok()).toBe(true);

export type Effects = (Patch[] | null)[];
export type Msg = { id: string; role: 'STUDIO' | 'PERSON'; text: string; dimension: string | null; suggestions: string[]; label: string | null; about: string | null; effects?: unknown; control?: unknown; focus?: string | null; lead?: string[]; details?: (string | null)[] };
export type Screen = { key: string; title: string; roles: string[]; purpose: string; kind: string };
export type BriefData = { roles: { key: string; label: string; description: string; staff: boolean }[]; rules: { text: string }[]; screens: Screen[]; notifications: { when: string }[] };
export type Patch = { op?: 'remove'; path: string; value?: unknown; match?: string };

export const MY_DAY: Screen = { key: 'myDay', title: 'My day', roles: ['physio'], purpose: 'Today’s patients, in order, and the notes still to write', kind: 'list' };
export const ANSWER_PHYSIO: Patch = { path: 'screens.-', value: MY_DAY };

/** The brief as the first `n` answers left it (interview-v2.html: the 7th adds the rebook rule, the 8th My day, the 9th the text). */
export function cut(b: BriefData, n: number) {
  if (n < 9) { b.rules = b.rules.filter((r) => !/get a text/.test(r.text)); b.notifications = b.notifications.filter((x) => !/booked, moved/.test(x.when)); }
  if (n < 8) b.screens = b.screens.filter((s) => s.key !== 'myDay');
  if (n < 7) { b.rules = b.rules.filter((r) => !/missed appointment/.test(r.text)); b.notifications = b.notifications.filter((x) => !/missed/.test(x.when)); }
}

export type Asking = {
  /** Questions answered: the next one is open. 5: the look (no "Decide for me" of its own), 6: a missed appointment, 7: the physio's first screen. */
  answered: number;
  /** What Studio writes into the brief when it reads the next answer. */
  patch?: Patch;
  /** How long Studio takes to start answering. */
  hold?: number;
  ready?: boolean;
  brief?: (b: BriefData) => void;
  /** The first this many answers never reach Studio (the connection drops). */
  fail?: number;
  /** Studio writes `patch` (it is shown as it comes) but the brief does not take it: the turn ends in the unsaved error, and nothing is stored. */
  unsaved?: boolean;
  /**
   * What the brief view says is left to ask when this many answers are in (`left`): the artifact's count, 9 questions in all, so 6 answered
   * is "About 3 more questions" and each answer takes one off, down to "One more question". 0 when `ready`. A function of the answers
   * sent, as the server's is, so the head follows each refetch.
   */
  left?: (answers: number) => number | undefined;
  /**
   * What Studio does with words written into the brief (`POST /brief/edits`). By default it reads them, records `patch` (shown as it comes;
   * none: it finds nothing to record) and says `edit.done`. `error`: `unsaved` (the brief does not take what was shown), `read` (the
   * interviewer fails), `status` (the request is refused: a 500), `drop` (the connection fails before an answer), `ends` (the stream ends
   * after `patch` with neither `edit.done` nor `error`) or `cut` (the stream is cut mid-way by the server at `cut`, a real dropped socket).
   * An edit is no answer: the transcript, the open question and `left` do not move.
   */
  edit?: { patch?: Patch; error?: 'unsaved' | 'read' | 'status' | 'drop' | 'ends' | 'cut'; hold?: number; cut?: string };
  /** What each answer of the question open at the start would do to the brief (stored on its message, as the server keeps them). */
  effects?: unknown;
  /** The same for the question an answer brings: the stream sends it after `question.done`, and the messages carry it from then on. */
  then?: unknown;
  /** The answer's stream is this server's (`held`): the stub only moves the transcript on, so the question the server sends is the one the page reads next. */
  stream?: string;
};

/** Harbour cut after `answered` answers; each answer sent gets the transcript's next question back. Returns what was sent. */
export async function asking(page: Page, request: APIRequestContext, o: Asking) {
  const real = (await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as Msg[];
  const kept: Record<number, unknown> = { [2 * o.answered + 1]: o.effects };   // the effects stored on the messages, by their place in the transcript
  const calls = { messages: [] as string[], patch: [] as unknown[], edits: [] as string[], store: (at: number, fx: unknown) => { kept[at] = fx; } };   // `store`: the server has written those effects (the next read of the messages has them)
  const said: Record<number, string> = {};
  let n = o.answered, patched = false, refused = false, edited = false;
  await page.route(PROJECT, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), briefReady: !!o.ready } });
  });
  await page.route(BRIEF, async (route) => {
    if (route.request().method() === 'PATCH') calls.patch.push(route.request().postDataJSON());
    if (refused) await new Promise((r) => setTimeout(r, 900));   // the brief is read again slowly: what was shown live is on the page meanwhile
    const body = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: BriefData; left?: number | null };
    cut(body.data, o.answered);
    const held = (b: BriefData) => (b as unknown as { openQuestions?: unknown[] }).openQuestions?.length ?? 0, had = held(body.data);
    o.brief?.(body.data);
    // the artifact's count, and one more for each question the brief holds open that the fixture does not (the product counts them; a ready brief shows none)
    const left = o.left ? o.left(n) : o.ready ? 0 : Math.max(1, 9 - n) + held(body.data) - had;
    if (left === undefined) delete body.left; else body.left = left;
    if (patched && o.patch?.path === 'screens.-') body.data.screens.push(o.patch.value as Screen);
    const kept = o.edit?.patch;   // what Studio recorded from an edit is in the brief from then on
    if (edited && kept?.path.endsWith('.-')) (body.data as unknown as Record<string, unknown[]>)[kept.path.split('.')[0]].push(kept.value);
    await route.fulfill({ json: body });
  });
  await page.route(EDITS, async (route) => {
    calls.edits.push(route.request().postDataJSON().text as string);
    const e = o.edit ?? {};
    await new Promise((r) => setTimeout(r, e.hold ?? 0));
    if (e.error === 'drop') return route.abort('connectionfailed');
    if (e.error === 'status') return route.fulfill({ status: 500, json: { message: 'Internal server error' } });
    if (e.error === 'cut') return route.continue({ url: e.cut });
    const shown = e.patch ? [{ type: 'brief.patch', ...e.patch }] : [];
    const frames = e.error === 'unsaved' ? [...shown, { type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' }]
      : e.error === 'read' ? [{ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' }]
      : e.error === 'ends' ? shown
      : [...shown, { type: 'edit.done', applied: shown.length }];
    refused = e.error === 'unsaved';   // the brief is read again slowly: what was shown live is on the page meanwhile
    edited = !e.error && shown.length > 0;
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
  });
  await page.route(MESSAGES, async (route) => {
    if (route.request().method() !== 'POST') {
      return route.fulfill({ json: real.slice(0, 2 * n + 2).map((m, i) => ({ ...(said[i] ? { ...m, text: said[i] } : m), effects: kept[i] ?? null })) });
    }
    const text = route.request().postDataJSON().text as string;
    calls.messages.push(text);
    if (calls.messages.length <= (o.fail ?? 0)) return route.abort('connectionfailed');
    await new Promise((r) => setTimeout(r, o.hold ?? 0));
    if (o.unsaved) {
      refused = true;
      const frames = [...(o.patch ? [{ type: 'brief.patch', ...o.patch }] : []), { type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' }];
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
    }
    const next = real[2 * n + 3];
    said[2 * n + 2] = text;
    n++;
    patched = patched || !!o.patch;
    if (o.then) kept[2 * n + 1] = o.then;
    if (o.stream) return route.continue({ url: o.stream });
    const frames = [
      ...(o.patch ? [{ type: 'brief.patch', ...o.patch }] : []),
      ...next.text.split(/(?<= )/).map((w) => ({ type: 'question.delta', text: w })),
      { type: 'question.done', id: next.id, dimension: next.dimension, suggestions: next.suggestions, label: next.label ?? '', about: next.about ?? '', ...(next.control ? { control: next.control } : {}), ...(next.focus ? { focus: next.focus } : {}) },
      ...(o.then ? [{ type: 'question.effects', id: next.id, effects: o.then }] : []),
    ];
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
  });
  return calls;
}

