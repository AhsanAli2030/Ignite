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

/* ---------- answer previews (item 5): the mock says what the API says ---------- */

type Ev = { type: string; id?: string; path?: string; value?: unknown; effects?: unknown };
type Said = { id: string; role: string; text: string; suggestions: string[]; effects: ({ path: string; value?: unknown }[] | null)[] | null };
const said = async (request: APIRequestContext) => (await (await request.get(`${MOCK}/projects/harbour/messages`)).json()) as Said[];
const turn = async (request: APIRequestContext, body: object) => [...(await (await request.post(`${MOCK}/projects/harbour/messages`, { data: body })).text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]) as Ev);
const rules = async (request: APIRequestContext) => ((await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { data: { rules: { text: string }[] } }).data.rules.map((r) => r.text);

test.describe('answer previews', () => {
  test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });   // the whole interview again: the other specs start from it
  test('DRAFTING is the interview partway, and `finished` the whole of it', async ({ request }) => {
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING' } })).ok()).toBe(true);
    const mid = await said(request), brief = (await (await request.get(`${MOCK}/projects/harbour/brief`)).json()) as { left: number; data: { openQuestions: { label: string; about: string }[]; screens: unknown[] } };
    expect(mid).toHaveLength(15);   // with interview-v2's recap line before the seventh question
    expect(mid.at(-1)!.effects).toHaveLength(3);   // one set for each of its three answers ("Decide for me" is the page's own row now, not a stored answer)
    expect(mid.slice(0, -1).every((m) => m.effects === null)).toBe(true);
    expect(brief.left).toBe(6);   // not a stub: what is left to cover, and never fewer than the questions the scripted interview still has (six, from here)
    expect(brief.data.openQuestions.map((q) => [q.label, q.about])).toEqual([['Who hears about changes?', 'page:appointments'], ['Their first screen?', 'page:patients']]);
    expect(((await project(request)) as { briefReady: boolean }).briefReady).toBe(false);

    await scenario(request, 'DRAFTING');   // this file's helper asks for the finished one
    const whole = await said(request);
    expect(whole).toHaveLength(20);
    expect(whole.at(-1)!.suggestions).toEqual([]);   // the closing line
    expect(whole.every((m) => m.effects === null)).toBe(true);
    expect(((await project(request)) as { briefReady: boolean }).briefReady).toBe(true);
  });

  test('an answer’s stream says the question, then its previews (`question.effects`), stored on the message and readable on the next read', async ({ request }) => {
    await scenario(request, 'DRAFTING');
    const events = await turn(request, { text: 'Patients, appointments and invoices' });
    const done = events.findIndex((e) => e.type === 'question.done'), fx = events.findIndex((e) => e.type === 'question.effects');
    expect(fx).toBeGreaterThan(done);
    expect(events[fx].id).toBe(events[done].id);
    expect((await said(request)).find((m) => m.id === events[done].id)!.effects).toEqual(events[fx].effects);
  });

  test('a pick applies the stored effects at once, before the answer is read, once, and uses them up', async ({ request }) => {
    await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING' } });
    const asked = (await said(request)).at(-1)!;
    expect(asked.suggestions[0]).toBe('Ask them to rebook');
    const events = await turn(request, { text: 'Ask them to rebook', pick: { message: asked.id, option: 0 } });
    // the effects' patch comes first, said as saved (the brief has it already), before anything of the question
    expect(events[0]).toMatchObject({ type: 'brief.patch', path: 'rules.-', saved: true, value: { text: 'A missed appointment texts the patient open times that week', kind: 'automation' } });
    expect(events.findIndex((e) => e.type === 'question.done')).toBeGreaterThan(0);
    expect((await rules(request)).filter((t) => /missed appointment/.test(t))).toEqual(['A missed appointment texts the patient open times that week']);   // once: the answer made no second rule
    expect((await said(request)).find((m) => m.id === asked.id)!.effects).toBeNull();   // used up
    // the same pick again (a retry) is typed now: no effects left to apply
    const again = await turn(request, { text: 'Ask them to rebook', pick: { message: asked.id, option: 0 } });
    expect(again.some((e) => e.type === 'brief.patch' && e.path === 'rules.-' && (e.value as { text: string }).text.startsWith('A missed appointment texts'))).toBe(false);
  });

  test('a pick that is not what it says is the answer typed: the message is not the latest, the words are not the suggestion, or the option is not one', async ({ request }) => {
    const bads = [
      () => ({ text: 'Ask them to rebook', pick: { message: 'msg_harbour_3', option: 0 } }),          // the message is not the latest
      (id: string) => ({ text: 'Something else', pick: { message: id, option: 0 } }),                   // the words are not the suggestion
      (id: string) => ({ text: 'Ask them to rebook', pick: { message: id, option: 9 } }),               // the option is not one
      () => ({ text: 'Ask them to rebook', pick: 'x' }),                                                 // not a pick at all
      (id: string) => ({ text: 'Decide for me', pick: { message: id, option: 2 } }),                    // the words are not that suggestion
    ];
    for (const bad of bads) {
      await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING' } });
      const asked = (await said(request)).at(-1)!;
      const events = await turn(request, bad(asked.id));
      // nothing is applied as a pick: no patch is said as saved (words that are an answer's own are read by the interviewer, which records them the ordinary way)
      expect(events.some((e) => e.type === 'brief.patch' && (e as { saved?: boolean }).saved === true)).toBe(false);
      expect((await said(request)).find((m) => m.id === asked.id)!.effects).not.toBeNull();   // and not used up
      expect(events.at(-1)!.type === 'question.effects' || events.some((e) => e.type === 'question.done')).toBe(true);   // the turn went on
    }
  });
});

/* ---------- the closing line is for a brief that can be approved ---------- */

test.describe('the interview below the approval line', () => {
  test.afterAll(async ({ request }) => { await scenario(request, 'DRAFTING'); });
  const wraps = (m: Said) => m.suggestions.includes('Review the brief') || /ready to (review|approve|plan)|covers everything/i.test(m.text);
  test('keeps asking: partway it is a question with answers and no closing words; after any answer a closing line comes only with a brief that is ready', async ({ request }) => {
    expect((await request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status: 'DRAFTING' } })).ok()).toBe(true);
    const state = async () => (await project(request)) as { briefReady: boolean; coverage: number };
    const start = await state();
    expect(start.briefReady).toBe(false);
    expect(start.coverage).toBeLessThan(85);
    const open = (await said(request)).at(-1)!;
    expect(wraps(open)).toBe(false);
    expect(open.suggestions.length).toBeGreaterThan(0);
    for (const text of ['Patients, appointments and invoices', 'Admins and members', 'Only managers approve']) {
      await turn(request, { text });
      if (wraps((await said(request)).at(-1)!)) expect((await state()).briefReady).toBe(true);
    }

    await scenario(request, 'DRAFTING');   // the finished interview: its closing line, and a brief that can be approved
    const end = await state();
    expect(end.briefReady).toBe(true);
    expect(end.coverage).toBeGreaterThanOrEqual(85);
    expect(wraps((await said(request)).at(-1)!)).toBe(true);
  });
});
