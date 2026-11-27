import { test, expect } from '../fixtures';
import type { APIRequestContext } from '@playwright/test';

/** The mock API behind mock mode: every app status of spec §11.4 can be set, and each one reads back as itself. */
const MOCK = '/api/mock/studio';
// the mock's state is one copy per server and these tests change it: they run one after another
test.describe.configure({ mode: 'serial' });

const STATUSES = ['DRAFTING', 'READY', 'SPECCING', 'SPEC_READY', 'SPEC_FAILED', 'BUILDING', 'LIVE', 'STOPPED', 'FAILED', 'ARCHIVED'] as const;

const scenario = (request: APIRequestContext, status: string) => request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status, finished: true, onePlan: true } });
const project = async (request: APIRequestContext) => (await request.get(`${MOCK}/projects/harbour`)).json();
const jobs = async (request: APIRequestContext) => (await request.get(`${MOCK}/projects/harbour/jobs`)).json();

/** The events a job has by now: its stream replays them at once, then waits for more, so read until it goes quiet and hang up. */
async function events(baseURL: string | undefined, id: string): Promise<{ type: string; [k: string]: unknown }[]> {
  const stop = new AbortController();
  const res = await fetch(`${baseURL}${MOCK}/jobs/${id}/events`, { signal: stop.signal });
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    // the first chunk may wait for the route to compile; after it, a quiet moment means the replay is over
    const next = await Promise.race([reader.read(), new Promise<null>((r) => setTimeout(() => r(null), text ? 700 : 15_000))]);
    if (!next || next.done) break;
    text += decoder.decode(next.value, { stream: true });
  }
  stop.abort();
  return [...text.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]));
}

for (const status of STATUSES) {
  test(`_scenario ${status}: the project reads back as ${status}`, async ({ request }) => {
    expect((await scenario(request, status)).ok()).toBe(true);
    const p = await project(request);
    expect(p.status).toBe(status);
    expect(p.slug).toBe('harbour');
    expect(p.kind).toBe('APP');
  });
}

test('_scenario implies the flags the view locks read', async ({ request }) => {
  const flags = async (status: string) => { await scenario(request, status); const p = await project(request); return [p.briefApproved, p.specApproved, !!p.preview]; };
  expect(await flags('DRAFTING')).toEqual([false, false, false]);
  expect(await flags('SPEC_READY')).toEqual([true, false, false]);
  expect(await flags('BUILDING')).toEqual([true, true, false]);
  expect(await flags('LIVE')).toEqual([true, true, true]);
  expect(await flags('ARCHIVED')).toEqual([true, true, true]);
});

test('_scenario refuses what it cannot set', async ({ request }) => {
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'ASLEEP' } })).status()).toBe(400);
  expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'nowhere', status: 'LIVE' } })).status()).toBe(400);
});

test('SPECCING and BUILDING hold half way, with the plan and the pages on the way', async ({ request, baseURL }) => {
  await scenario(request, 'SPECCING');
  const spec = (await jobs(request))[0];
  expect(spec).toMatchObject({ kind: 'SPEC', status: 'RUNNING' });
  const specTypes = (await events(baseURL, spec.id)).map((e) => e.type);
  expect(specTypes).toContain('spec.entity');
  expect(specTypes).not.toContain('done');

  await scenario(request, 'BUILDING');
  const build = (await jobs(request))[0];
  expect(build).toMatchObject({ kind: 'BUILD', status: 'RUNNING' });
  const states = new Map<string, string>();
  for (const e of await events(baseURL, build.id)) if (e.type === 'build.page') states.set(e.id as string, e.state as string);
  expect([...states.keys()]).toEqual(['today', 'my-day', 'appointments', 'patients', 'clinics', 'invoices', 'book', 'sign-in']);
  expect([...states.values()]).toContain('ready');
  expect([...states.values()]).toContain('planned');
});

test('the Harbour brief is complete enough to approve, and its plan has the eight pages', async ({ request }) => {
  await scenario(request, 'SPEC_READY');
  const brief = await (await request.get(`${MOCK}/projects/harbour/brief`)).json();
  expect(brief.coverage).toBeGreaterThanOrEqual(85);
  expect(brief.lint).toEqual([]);
  expect(brief.data.roles.map((r: { key: string }) => r.key)).toEqual(['patient', 'frontDesk', 'physio', 'manager']);
  expect(brief.data.screens.map((s: { title: string }) => s.title)).toEqual(['Today', 'My day', 'Appointments', 'Patients', 'Clinics', 'Invoices', 'Book online', 'Sign in']);
  const model = await (await request.get(`${MOCK}/projects/harbour/spec/model`)).json();
  expect(model.entities.map((e: { model: string }) => e.model)).toEqual(['Patient', 'Clinic', 'Appointment', 'Invoice']);
  expect(model.screens.pages.map((p: { path: string }) => p.path)).toEqual(['/today', '/my-day', '/appointments', '/patients', '/clinics', '/invoices', '/book', '/sign-in']);
  await scenario(request, 'DRAFTING');
  expect(await (await request.get(`${MOCK}/projects/harbour/spec/model`)).json()).toBeNull();
});

test('approving the brief builds in one run: the plan, approved as it is made, and its build beside it; an old plan waiting is still approved into a build', async ({ request }) => {
  await scenario(request, 'DRAFTING');
  const approved = await request.post(`${MOCK}/projects/harbour/brief/approve`);
  expect(approved.status()).toBe(201);
  const spec = (await approved.json()).job;
  expect(spec.kind).toBe('SPEC');
  expect(spec.approvedAt).not.toBeNull();
  const jobs = (await (await request.get(`${MOCK}/projects/harbour/jobs`)).json()) as { kind: string; ref: string | null; startedAt: string }[];
  const build = jobs.find((j) => j.kind === 'BUILD')!;
  expect(build.ref).toBe(spec.id);
  expect(build.startedAt).toBe(spec.startedAt);   // the same clock
  const one = await project(request);
  expect(one.status).toBe('BUILDING');
  expect(one.specApproved).toBe(true);

  await scenario(request, 'SPEC_READY');
  const plan = await request.post(`${MOCK}/projects/harbour/spec/approve`);
  expect(plan.status()).toBe(201);
  expect((await plan.json()).job.kind).toBe('BUILD');
  const p = await project(request);
  expect(p.status).toBe('BUILDING');
  expect(p.specApproved).toBe(true);
});

test('a plan edit and a new look are Plan jobs; a live app takes changes, and each can be undone', async ({ request }) => {
  await scenario(request, 'SPEC_READY');
  const fieldsOfPatient = async () => (await (await request.get(`${MOCK}/projects/harbour/spec/model`)).json()).entities.find((e: { model: string }) => e.model === 'Patient').fields;
  expect(await fieldsOfPatient()).not.toHaveProperty('emergencyContact');
  expect((await request.post(`${MOCK}/projects/harbour/spec/edit`, { data: { prompt: 'Keep each patient’s emergency contact' } })).status()).toBe(201);
  expect((await project(request)).status).toBe('SPECCING');
  expect(await fieldsOfPatient()).toHaveProperty('emergencyContact');
  await scenario(request, 'SPEC_READY');
  expect((await request.post(`${MOCK}/projects/harbour/spec/look`)).status()).toBe(201);

  await scenario(request, 'LIVE');
  const change = await request.post(`${MOCK}/projects/harbour/changes`, { data: { prompt: 'Make Check in bigger', page: '/today' } });
  expect(change.status()).toBe(201);
  expect((await project(request)).changing).toBe(true);
  const id = (await change.json()).id;
  await new Promise((r) => setTimeout(r, 400));
  expect((await request.post(`${MOCK}/jobs/${id}/cancel`)).ok()).toBe(true);
  expect((await request.post(`${MOCK}/projects/harbour/changes/${id}/undo`)).status()).toBe(201);
  expect((await request.get(`${MOCK}/projects/harbour/usage`)).ok()).toBe(true);
  expect((await (await request.get(`${MOCK}/jobs/${(await jobs(request)).find((j: { kind: string }) => j.kind === 'BUILD').id}/qa`)).json()).status).toBe('done');
});

test('the spec has versions, and its routes answer for a version as the API does', async ({ request }) => {
  const spec = (query = '') => request.get(`${MOCK}/projects/harbour/spec${query}`);
  const file = (path: string, query = '') => request.get(`${MOCK}/projects/harbour/spec/file?path=${encodeURIComponent(path)}${query}`);
  const said = async (res: { json: () => Promise<{ message: string }> }) => (await res.json()).message;
  // Harbour's plan was written, then changed once (the default): two versions, the newest the one the plan is now
  await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPEC_READY' } });
  const both = await (await spec()).json();
  expect(both.versions.map((v: { version: number; kind: string; title: string | null; kept: boolean }) => [v.version, v.kind, v.title, v.kept])).toEqual([[1, 'plan', null, true], [2, 'plan', 'Added an emergency contact', true]]);
  expect(both.versions[1].prompt).toBe('Add an emergency contact for each patient');
  expect(both.version).toBe(2);
  const one = await (await spec('?version=1')).json();
  expect([one.version, one.versions.length]).toEqual([1, 2]);
  const text = async (v: number) => (await (await file('screens.json', `&version=${v}`)).json()).content as string;
  const [first, second] = [await text(1), await text(2)];
  expect(second).toContain('emergencyContact');
  expect(first).not.toContain('emergencyContact');
  expect(first.split('\n').length + 1).toBe(second.split('\n').length);   // one line more: the field in the form
  expect((await (await file('screens.json')).json())).toMatchObject({ version: 2, content: second });   // none is the latest
  // the sentences are the API's
  const none = await spec('?version=9');
  expect([none.status(), await said(none)]).toEqual([404, 'There is no such version.']);
  const word = await spec('?version=two');
  expect([word.status(), await said(word)]).toEqual([400, 'Which version?']);
  const lacks = await file('nothing.md', '&version=1');
  expect([lacks.status(), await said(lacks)]).toEqual([404, 'No such file']);
  expect(both.current).toBeNull();   // nothing has stopped
  // a change that stopped left its files on disk: with no version asked for they are what is read, and `current` says which run
  await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPEC_FAILED' } });
  const stopped = await (await spec()).json();
  expect(stopped.versions).toHaveLength(2);
  expect([stopped.version, stopped.current.kind, stopped.current.prompt]).toEqual([null, 'plan', 'Keep a room for each appointment']);
  expect(await file('screens.json').then((r) => r.json())).toMatchObject({ version: null });
  expect((await (await file('screens.json')).json()).content).toContain('"room"');
  expect((await (await file('screens.json', '&version=2')).json()).content).not.toContain('"room"');   // a version asked for is as it was
  // a running job (the same edit, made again) means no run that stopped: the latest version is read
  expect((await request.post(`${MOCK}/projects/harbour/spec/edit`, { data: { prompt: 'Keep a room for each appointment' } })).ok()).toBe(true);
  const rerun = await (await spec()).json();
  expect([rerun.current, rerun.version]).toEqual([null, 2]);
  await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'LIVE', changes: true } });
  // a plan written, a build, a change: each passed job is a version, in the order they ended
  const live = (await (await spec()).json()).versions as { version: number; kind: string }[];
  expect(live.slice(0, 3).map((v) => v.kind)).toEqual(['plan', 'plan', 'build']);
  expect(live.slice(3).length).toBeGreaterThan(0);
  expect(live.slice(3).every((v) => v.kind === 'change')).toBe(true);
  // a project from before versions were kept: its versions are listed, off, and only the latest can be read (from the spec as it is)
  const old = (await (await request.get(`${MOCK}/projects/tidemark/spec`)).json()).versions as { kept: boolean }[];
  expect(old.map((v) => v.kept)).toEqual([false, false]);
  expect((await request.get(`${MOCK}/projects/tidemark/spec?version=1`)).status()).toBe(404);
  expect((await request.get(`${MOCK}/projects/tidemark/spec?version=2`)).status()).toBe(200);
  await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPEC_READY', onePlan: true } });
  expect((await (await spec()).json()).versions).toHaveLength(1);
});

test('a passed job’s done says the version it made, as the worker’s does; a job that did not pass says none', async ({ request }) => {
  const done = async (id: string) => {
    const frames = [...(await (await request.get(`${MOCK}/jobs/${id}/events`)).text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]));
    return frames.find((e) => e.type === 'done');
  };
  await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'LIVE' } });   // the plan, its edit, the build
  const versions = (await (await request.get(`${MOCK}/projects/harbour/spec`)).json()).versions as { version: number; jobId: string }[];
  expect(versions.map((v) => v.version)).toEqual([1, 2, 3]);
  for (const v of versions) expect(await done(v.jobId)).toMatchObject({ ok: true, version: v.version });   // the number the list gives it
  await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPEC_FAILED' } });
  const failed = await done('job_harbour_3');
  expect(failed).toMatchObject({ ok: false });
  expect(failed).not.toHaveProperty('version');
  await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'SPEC_READY', onePlan: true } });
});

test('a change that needs data the app does not keep is answered, not made', async ({ request }) => {
  await scenario(request, 'LIVE');
  const id = (await (await request.post(`${MOCK}/projects/harbour/changes`, { data: { prompt: 'Show a patient’s emergency contact', page: '/patients' } })).json()).id;
  await expect.poll(async () => (await (await request.get(`${MOCK}/jobs/${id}`)).json()).status, { timeout: 8000 }).toBe('PASSED');
  const job = await (await request.get(`${MOCK}/jobs/${id}`)).json();
  expect(job).toMatchObject({ kind: 'CHANGE', needsSpec: 'Keep each patient’s emergency contact', unchanged: true, pagePath: '/patients' });
});

test('a stopped build continues from the pages it had made', async ({ request }) => {
  await scenario(request, 'FAILED');
  const failed = (await jobs(request))[0];
  expect(failed.resume).toMatchObject({ ok: true, ready: 7, total: 8 });
  const next = await request.post(`${MOCK}/jobs/${failed.id}/continue`);
  expect(next.status()).toBe(201);
  expect((await next.json()).ref).toBe(failed.id);   // the build it continues, whose pages it keeps
  expect((await project(request)).status).toBe('BUILDING');
});

test('a sleeping app wakes', async ({ request }) => {
  await scenario(request, 'STOPPED');
  expect((await project(request)).preview.awake).toBe(false);
  expect((await request.post(`${MOCK}/projects/harbour/preview/wake`)).ok()).toBe(true);
  const p = await project(request);
  expect(p.status).toBe('LIVE');
  expect(p.preview.awake).toBe(true);
});

test('the LIVE project points at Harbour’s app, and the app answers with its Today page', async ({ request }) => {
  await scenario(request, 'LIVE');
  const p = await project(request);
  expect(p.preview.webUrl).toMatch(/\/api\/mock\/studio\/app-preview\/harbour$/);
  expect(p.preview.logins.map((l: { label: string }) => l.label)).toEqual(['Front desk', 'Physio', 'Operations manager']);
  const res = await request.get(`${MOCK}/app-preview/harbour`);
  expect(res.headers()['content-type']).toContain('text/html');
  const html = await res.text();
  expect(html).toContain('Today at Harbour Quay');
  expect(html).toContain('Amina Yusuf');
  expect(html).toContain('£1,240');
  expect(await (await request.get(`${MOCK}/app-preview/harbour/appointments`)).text()).toContain('Week of 9 November');
  expect((await request.get(`${MOCK}/app-preview/harbour/nowhere`)).status()).toBe(404);
  expect((await request.get(`${MOCK}/app-preview/tidemark`)).status()).toBe(404);
});

test('the app preview draws in a page with Harbour’s own look', async ({ page }) => {
  await page.goto(`${MOCK}/app-preview/harbour`);
  await expect(page.getByText('Today at Harbour Quay')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Appointments' })).toHaveAttribute('href', `${MOCK}/app-preview/harbour/appointments`);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(246, 248, 247)');
});

/* ---------- an app's interview in plan mode: the mock says what the API says (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C3) ---------- */

type Ev = { type: string; id?: string; path?: string; value?: unknown; index?: number; header?: string; questions?: { id: string }[]; ready?: boolean; summary?: string; applied?: number };
type Said = { id: string; role: string; text: string; form?: { kind: string; questions?: { id: string; header: string; control: { kind: string } }[]; answers?: unknown[]; decided?: string[]; ready?: boolean } | null };
const said = async (request: APIRequestContext, slug = 'harbour') => (await (await request.get(`${MOCK}/projects/${slug}/messages`)).json()) as Said[];
const forms = async (request: APIRequestContext, slug = 'harbour') => (await said(request, slug)).map((m) => m.form?.kind ?? null);
/** A run's events, read to the end of its stream (a POST's own, or `interview/events`, which ends with the run). */
const streamOf = async (res: { text(): Promise<string> }) => [...(await res.text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]) as Ev);
const rules = async (request: APIRequestContext) => ((await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: { rules: { text: string }[] } }).data.rules.map((r) => r.text);
const interviewAt = (request: APIRequestContext, data: object) => request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING', ...data } });
const ASKING = 'Answer Studio’s questions first, or let Studio decide.';

test.describe('an app’s interview in plan mode', () => {
  test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });   // the whole interview again: the other specs start from it

  test('DRAFTING is the round waiting (Studio asks first, then plans: the brief is only what it understood, the app, its parts and its people); `finished` is the interview done', async ({ request }) => {
    expect((await interviewAt(request, {})).ok()).toBe(true);
    const asking = await said(request);
    expect(asking.map((m) => [m.role, m.form?.kind ?? null])).toEqual([['PERSON', null], ['STUDIO', 'questions']]);
    expect(asking[1].form!.questions!.map((q) => [q.id, q.header, q.control.kind])).toEqual([['missed', 'Missed visits', 'choice'], ['length', 'First visit', 'number'], ['notify', 'Who hears', 'multi']]);
    const brief = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { left: number | null; coverage: number; data: { app: { name: string }; modules: { label: string }[]; roles: unknown[]; records: unknown[]; lifecycles: unknown[]; screens: unknown[] } };
    expect(brief.left).toBeNull();   // an app's interview counts no questions left: its round is on its message
    expect(brief.data.app.name).toBe('Harbour Clinics');
    expect(brief.data.modules.map((m) => m.label)).toEqual(['Bookings', 'Clinics', 'Billing']);
    expect(brief.data.roles).toHaveLength(4);
    expect([brief.data.records.length, brief.data.lifecycles.length, brief.data.screens.length], 'the plan waits for the answers').toEqual([0, 0, 0]);
    expect(brief.coverage).toBeLessThan(85);
    let p = await project(request);
    expect([p.interview, p.briefReady, p.thinking]).toEqual(['asking', false, false]);

    await scenario(request, 'DRAFTING');   // this file's helper asks for the finished one
    expect(await forms(request)).toEqual([null, 'questions', 'answers', 'done']);
    const done = (await said(request)).at(-1)!;
    expect(done.form!.ready).toBe(true);
    expect(done.form!.decided!.length).toBeGreaterThan(0);
    p = await project(request);
    expect([p.interview, p.briefReady]).toEqual(['done', true]);
    // and any other status has the interview done
    await scenario(request, 'SPEC_READY');
    expect((await project(request)).interview).toBe('done');
  });

  test('a new app is read in plan mode: Studio reads its description in the background, writes the brief and asks its round; the project says where its interview stands', async ({ request }) => {
    const created = await request.post(`${MOCK}/projects`, { data: { line: 'Bookings for dog groomers' } });
    expect(created.status()).toBe(201);
    const p = (await created.json()) as { slug: string; thinking: boolean; interview: string };
    try {
      expect([p.thinking, p.interview]).toEqual([true, 'reading']);
      const events = await streamOf(await request.get(`${MOCK}/projects/${p.slug}/interview/events`));   // followed from its start, to its end
      const types = events.map((e) => e.type);
      for (const t of ['interview.thinking', 'say', 'interview.writing', 'noted', 'brief.patch', 'coverage', 'question', 'questions']) expect(types, t).toContain(t);
      expect(types.indexOf('say')).toBeLessThan(types.indexOf('brief.patch'));   // the read-back first
      expect(types.lastIndexOf('brief.patch')).toBeLessThan(types.indexOf('question'));   // then the brief, then the round as it is written
      expect(events.filter((e) => e.type === 'interview.writing').map((e) => e.path)).toContain('ask_batch');
      const round = events.find((e) => e.type === 'questions')!;
      expect(round.questions!.map((q) => q.id)).toEqual(['signOff', 'reminders']);
      expect(events.filter((e) => e.type === 'question').map((e) => e.header)).toEqual(['Sign-off', 'Reminders']);
      const messages = await said(request, p.slug);
      expect(messages.map((m) => m.form?.kind ?? null)).toEqual([null, 'questions']);
      expect(messages[1].id).toBe(round.id);   // the round's event names the message that keeps it
      const after = (await (await request.get(`${MOCK}/projects/${p.slug}`)).json()) as { thinking: boolean; interview: string; briefReady: boolean };
      expect([after.thinking, after.interview, after.briefReady]).toEqual([false, 'asking', false]);
    } finally {
      await request.post(`${MOCK}/_scenario`, { data: { slug: p.slug, forget: true } });
    }
  });

  test('the round’s answers are kept and read in the background: Studio reads them (working), then the interview is done; what was changed is written in place of Studio’s pick, and the same round cannot be answered twice', async ({ request }) => {
    expect((await interviewAt(request, {})).ok()).toBe(true);
    const round = (await said(request)).at(-1)!;
    const sent = await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: round.id, answers: [{ id: 'missed', selected: ['Charge a £20 fee'], other: '' }, { id: 'nothing', selected: ['x'] }], note: '' } });
    expect(sent.status()).toBe(200);
    const working = (await sent.json()) as { thinking: boolean; interview: string };
    expect([working.thinking, working.interview]).toEqual([true, 'working']);
    const answers = (await said(request)).at(-1)!;
    expect(answers.role).toBe('PERSON');
    expect(answers.form).toMatchObject({ kind: 'answers', questionsId: round.id, answers: [{ id: 'missed', selected: ['Charge a £20 fee'], other: '' }] });   // kept to the round's own questions
    expect(answers.text).toBe('Missed visits: Charge a £20 fee\nFirst visit: Studio’s pick (45 minutes)\nWho hears: Studio’s pick (The patient, The physio)');
    await expect.poll(async () => (await project(request)).interview, { timeout: 15_000 }).toBe('done');
    expect(await forms(request)).toEqual([null, 'questions', 'answers', 'done']);
    const now = await rules(request);
    expect(now).toContain('A missed appointment adds £20 to the patient’s next invoice');
    expect(now).not.toContain('A missed appointment texts the patient open times that week');
    expect((await project(request)).briefReady).toBe(true);
    const again = await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: round.id, answers: [] } });
    expect([again.status(), (await again.json()).message]).toEqual([409, 'These questions were already answered. Reload the page.']);
  });

  test('`followUp`: the first round’s answers write the plan and ask a follow-up round of two (batch 2); its answers always end the interview, and a third round is never asked', async ({ request }) => {
    expect((await interviewAt(request, { followUp: true })).ok()).toBe(true);
    const first = (await said(request)).at(-1)!;
    expect((await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: first.id, answers: [], note: '' } })).status()).toBe(200);
    await expect.poll(async () => (await project(request)).interview, { timeout: 15_000 }).toBe('asking');
    expect(await forms(request)).toEqual([null, 'questions', 'answers', 'questions']);
    const second = (await said(request)).at(-1)! as Said & { form: { batch?: number } };
    expect(second.form.batch).toBe(2);
    expect(second.form.questions!.map((q) => q.id)).toEqual(['signIn', 'look']);
    const plan = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: { records: unknown[]; lifecycles: unknown[] } };
    expect(plan.data.records.length, 'the plan is written before the follow-up').toBeGreaterThan(0);
    expect((await project(request)).briefReady).toBe(false);   // asking: Approve waits for the follow-up
    const sent = await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: second.id, answers: [{ id: 'look', selected: ['Warm and friendly'], other: '' }], note: '' } });
    expect(sent.status()).toBe(200);
    await expect.poll(async () => (await project(request)).interview, { timeout: 15_000 }).toBe('done');
    expect(await forms(request)).toEqual([null, 'questions', 'answers', 'questions', 'answers', 'done']);
    const design = ((await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: { design: { direction: string } } }).data.design.direction;
    expect(design).toMatch(/^Warm and friendly/);
    expect((await project(request)).briefReady).toBe(true);
    // either round's id is spent
    for (const id of [first.id, second.id]) expect((await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: id, answers: [] } })).status()).toBe(409);
  });

  test('what a round may not be sent: answers that do not fit (400), another round (409), another project’s round (409), a project that is not there (404)', async ({ request }) => {
    expect((await interviewAt(request, {})).ok()).toBe(true);
    const id = (await said(request)).at(-1)!.id;
    expect((await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: '', answers: [] } })).status()).toBe(400);
    expect((await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: id, answers: 'all of them' } })).status()).toBe(400);
    expect((await request.post(`${MOCK}/projects/harbour/answers`, { data: { questionsId: 'another', answers: [] } })).status()).toBe(409);
    expect((await request.post(`${MOCK}/projects/marrowgrain/answers`, { data: { questionsId: id, answers: [] } })).status()).toBe(409);   // a website from the interview takes answers too, to its own round
    expect((await request.post(`${MOCK}/projects/nothing-here/answers`, { data: { questionsId: id, answers: [] } })).status()).toBe(404);
    expect((await project(request)).interview).toBe('asking');   // nothing was kept
  });

  test('while the round waits, words and Approve are refused in one sentence; once the interview is done, words are a change: Studio’s reply follows them, and nothing is asked', async ({ request }) => {
    expect((await interviewAt(request, {})).ok()).toBe(true);
    for (const res of [await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Add a waiting list' } }), await request.post(`${MOCK}/projects/harbour/brief/approve`)]) {
      expect([res.status(), (await res.json()).message]).toEqual([409, ASKING]);
    }
    expect((await interviewAt(request, { interview: 'done' })).ok()).toBe(true);
    const before = (await said(request)).length;
    const events = await streamOf(await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'Patients can bring a friend' } }));
    const types = events.map((e) => e.type);
    expect(types).toContain('noted');
    expect(types.at(-1)).toBe('edit.done');
    expect(types).not.toContain('questions');
    expect(types).not.toContain('question.done');
    expect(events.find((e) => e.type === 'brief.patch')).toMatchObject({ path: 'rules.-', value: { text: 'Patients can bring a friend' } });
    const after = await said(request);
    expect(after.length).toBe(before + 2);
    expect(after.slice(-2).map((m) => [m.role, m.text, m.form ?? null])).toEqual([['PERSON', 'Patients can bring a friend', null], ['STUDIO', 'Done.\nRule: Patients can bring a friend', null]]);
    expect((await project(request)).interview).toBe('done');
    // an approved brief takes no words here: they go to the plan or the app
    await scenario(request, 'SPEC_READY');
    const approved = await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'One more thing' } });
    expect([approved.status(), (await approved.json()).message]).toEqual([409, 'The brief is approved: ask for changes to the plan or the app.']);
  });

  test('a stalled read says why; Try again reads again (and only then); words sent to a stalled interview are read with the rest', async ({ request }) => {
    expect((await interviewAt(request, { interview: 'stalled' })).ok()).toBe(true);
    let p = await project(request);
    expect([p.interview, p.interviewError, p.briefReady]).toEqual(['stalled', 'Studio took too long writing the brief. Try again.', false]);
    const retried = await request.post(`${MOCK}/projects/harbour/interview/retry`);
    expect(retried.status()).toBe(200);
    expect(((await retried.json()) as { thinking: boolean }).thinking).toBe(true);
    await expect.poll(async () => (await project(request)).interview, { timeout: 15_000 }).toBe('asking');
    expect((await project(request)).interviewError).toBeNull();
    const again = await request.post(`${MOCK}/projects/harbour/interview/retry`);
    expect([again.status(), (await again.json()).message]).toEqual([409, 'Nothing is waiting to be tried again.']);
    expect((await request.post(`${MOCK}/projects/marrowgrain/interview/retry`)).status()).toBe(409);   // a website's approved brief: nothing waits to be tried again
    // words added while it is stalled: kept, and a read streamed to the request that sent them
    expect((await interviewAt(request, { interview: 'stalled' })).ok()).toBe(true);
    const events = await streamOf(await request.post(`${MOCK}/projects/harbour/messages`, { data: { text: 'We also do sports massage' } }));
    expect(events.map((e) => e.type)).toContain('questions');
    expect((await said(request)).map((m) => [m.role, m.form?.kind ?? null])).toEqual([['PERSON', null], ['PERSON', null], ['STUDIO', 'questions']]);
    p = await project(request);
    expect(p.interview).toBe('asking');
  });

  test('a read that stops says so in its stream and leaves the interview stalled, with what it had written saved', async ({ request }) => {
    expect((await interviewAt(request, { interview: 'reading', fail: true })).ok()).toBe(true);
    expect((await project(request)).thinking).toBe(true);
    const events = await streamOf(await request.get(`${MOCK}/projects/harbour/interview/events`));
    expect(events.at(-1)).toEqual({ type: 'error', message: 'Studio took too long writing the brief. Try again.' });
    const p = await project(request);
    expect([p.thinking, p.interview, p.interviewError]).toEqual([false, 'stalled', 'Studio took too long writing the brief. Try again.']);
    const brief = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: { modules: unknown[]; records: unknown[] } };
    expect(brief.data.modules.length).toBeGreaterThan(0);   // its first write, the parts and the people, was saved
    expect(brief.data.records).toEqual([]);
  });

  test('an interview from before plan mode reads as legacy, and Finish the brief wraps it up in one read', async ({ request }) => {
    try {
      const p = await (await request.get(`${MOCK}/projects/fieldnote`)).json() as { interview: string };
      expect(p.interview).toBe('legacy');
      expect((await request.post(`${MOCK}/projects/fieldnote/interview/retry`)).status()).toBe(200);
      await expect.poll(async () => ((await (await request.get(`${MOCK}/projects/fieldnote`)).json()) as { interview: string }).interview, { timeout: 15_000 }).toBe('done');
      expect(((await (await request.get(`${MOCK}/projects/fieldnote`)).json()) as { briefReady: boolean }).briefReady).toBe(true);
      expect((await said(request, 'fieldnote')).at(-1)!.form?.kind).toBe('done');
    } finally {
      await request.post(`${MOCK}/_scenario`, { data: { reset: true } });   // the read is in the mock's copy of Fieldnote: every project back as the seed has it
    }
  });
});
