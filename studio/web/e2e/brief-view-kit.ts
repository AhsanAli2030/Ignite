import type { APIRequestContext, Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * What the Brief view's specs share (brief-view.spec.ts and the shots beside it): Harbour in its plan-mode interview (the mock's `_scenario`: its round of three
 * questions waiting, or the interview done), with the brief's writes answered here (`stubbed`), so no sentence a test writes reaches the mock store (one copy per
 * server, shared by every spec).
 */
export const MOCK = '/api/mock/studio';
export const PROJECT = /\/api\/mock\/studio\/projects\/harbour$/;
export const BRIEF = /\/api\/mock\/studio\/projects\/harbour\/brief$/;
export const MESSAGES = /\/api\/mock\/studio\/projects\/harbour\/messages$/;
export const EDITS = /\/api\/mock\/studio\/projects\/harbour\/brief\/edits$/;
/** `finished`: the interview done (the whole brief, the approval card); false: its round waiting (the brief is what Studio understood before it asks: the app, its parts, its people). */
export const scenario = async (request: APIRequestContext, status: string, finished = true) => expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, finished } })).ok()).toBe(true);

/** `path` with the brief's drawer open: `sheet=brief` added to its query (after `?`, or `&` when it has one). */
export const withBrief = (path: string) => `${path}${path.includes('?') ? '&' : '?'}sheet=brief`;
/**
 * An app's brief is a drawer over its canvas, closed until it is asked for (views/brief-drawer.tsx): a test that points at, writes in or looks at a sentence
 * opens it first. With `path`, the page is opened there with the drawer open (`withBrief`); without, the head's Brief button opens it on the page as it is.
 * Its sentences are in the page either way: a test that only reads their words needs neither.
 */
export async function readBrief(page: Page, path?: string) {
  const toggle = page.locator('.k-briefpanel__head .s-brief-toggle');
  if (path) await page.goto(withBrief(path));
  else if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#s-brief-drawer')).toBeVisible();
}

export type Patch = { op?: 'remove'; path: string; value?: unknown; match?: string };
export type Screen = { key: string; title: string; roles: string[]; purpose: string; kind: string };
export type Role = { key: string; label: string; description: string; staff: boolean; landsOn?: string };
export type BriefData = { roles: Role[]; rules: { text: string }[]; screens: Screen[]; notifications: { when: string }[] };

export const MY_DAY: Screen = { key: 'myDay', title: 'My day', roles: ['physio'], purpose: 'Today’s patients, in order, and the notes still to write', kind: 'list' };
/** A screen Studio writes: an app's film does not draw screens (the site map is the Build's), so it is only a sentence of the brief. */
export const ANSWER_PHYSIO: Patch = { path: 'screens.-', value: MY_DAY };
/** Someone new Studio writes in: the film draws them, a card in "Who uses it" (`role:receptionist`), and the brief a sentence (`role-receptionist`). */
export const RECEPTIONIST: Role = { key: 'receptionist', label: 'Receptionist', description: 'Answers the phones at one clinic', staff: true, landsOn: 'today' };
export const ADD_RECEPTIONIST: Patch = { path: 'roles.-', value: RECEPTIONIST };

export const ANSWERS = /\/api\/mock\/studio\/projects\/harbour\/answers$/;

export type Stubs = {
  /** Changes the brief the page reads (each read, from now on). */
  brief?: (b: BriefData) => void;
  /** The project's `briefReady`, whatever the mock says. */
  ready?: boolean;
  /**
   * The round's answers (`POST /answers`): the first `fail` never reach Studio (the connection drops); each is held `hold` ms; `status` refuses them with that
   * status (the server's words `message`). Otherwise they go on to the mock, whose read of them writes the plan.
   */
  answers?: { fail?: number; hold?: number; status?: number; message?: string };
  /**
   * What Studio does with words written into the brief (`POST /brief/edits`). By default it reads them, records `patch` (shown as it comes;
   * none: it finds nothing to record) and says `edit.done`. `error`: `unsaved` (the brief does not take what was shown), `read` (the
   * interviewer fails), `status` (the request is refused: a 500), `drop` (the connection fails before an answer), `ends` (the stream ends
   * after `patch` with neither `edit.done` nor `error`) or `cut` (the stream is cut mid-way by the server at `cut`, a real dropped socket).
   * `stream`: the edit's stream is that server's (`held`: it is held open until the test lets it go). An edit is no answer: the conversation does not move.
   */
  edit?: { patch?: Patch; error?: 'unsaved' | 'read' | 'status' | 'drop' | 'ends' | 'cut'; hold?: number; cut?: string; stream?: string };
};

/**
 * Harbour as the mock has it, with the brief's writes answered here (so no sentence written in a test reaches the mock store, one copy per server, shared by every
 * spec): a PATCH is recorded and answered with the brief as it is; an edit (`POST /brief/edits`) is answered as `edit` says, and what it recorded is in the
 * brief from then on; the round's answers are recorded and go on to the mock unless `answers` says otherwise. Returns what was sent.
 */
export async function stubbed(page: Page, request: APIRequestContext, o: Stubs = {}) {
  const calls = { patch: [] as unknown[], edits: [] as string[], answers: [] as { questionsId: string; answers: { id: string; selected: string[]; other: string }[]; note: string }[] };
  let refused = false, edited = false;
  if (o.ready !== undefined) {
    await page.route(PROJECT, async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: { ...(await res.json()), briefReady: o.ready } });
    });
  }
  await page.route(BRIEF, async (route) => {
    if (route.request().method() === 'PATCH') calls.patch.push(route.request().postDataJSON());
    if (refused) await new Promise((r) => setTimeout(r, 900));   // the brief is read again slowly: what was shown live is on the page meanwhile
    const body = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: BriefData };
    o.brief?.(body.data);
    const kept = o.edit?.patch;   // what Studio recorded from an edit is in the brief from then on
    if (edited && kept?.path.endsWith('.-')) (body.data as unknown as Record<string, unknown[]>)[kept.path.split('.')[0]].push(kept.value);
    await route.fulfill({ json: body });
  });
  await page.route(EDITS, async (route) => {
    calls.edits.push(route.request().postDataJSON().text as string);
    const e = o.edit ?? {};
    await new Promise((r) => setTimeout(r, e.hold ?? 0));
    if (e.stream) return route.continue({ url: e.stream });
    if (e.error === 'drop') return route.abort('connectionfailed');
    if (e.error === 'status') return route.fulfill({ status: 500, json: { message: 'Internal server error' } });
    if (e.error === 'cut') return route.continue({ url: e.cut });
    const shown = e.patch ? [{ type: 'brief.patch', ...e.patch }] : [];
    const frames = e.error === 'unsaved' ? [...shown, { type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' }]
      : e.error === 'read' ? [{ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' }]
      : e.error === 'ends' ? shown
      : [...shown, { type: 'edit.done', applied: shown.length }];
    refused = e.error === 'unsaved';
    edited = !e.error && shown.length > 0;
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('') });
  });
  await page.route(ANSWERS, async (route) => {
    calls.answers.push(route.request().postDataJSON());
    const a = o.answers ?? {};
    if (calls.answers.length <= (a.fail ?? 0)) return route.abort('connectionfailed');
    await new Promise((r) => setTimeout(r, a.hold ?? 0));
    if (a.status) return route.fulfill({ status: a.status, json: { message: a.message ?? 'Something went wrong' } });
    await route.fallback();
  });
  return calls;
}
