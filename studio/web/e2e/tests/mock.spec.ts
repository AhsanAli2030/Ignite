import { test, expect } from '../fixtures';
import type { APIRequestContext } from '@playwright/test';

/** The mock API behind mock mode: every app status of spec §11.4 can be set, and each one reads back as itself. */
const MOCK = '/api/mock/studio';
// the mock's state is one copy per server and these tests change it: they run one after another
test.describe.configure({ mode: 'serial' });

const STATUSES = ['DRAFTING', 'READY', 'SPECCING', 'SPEC_READY', 'SPEC_FAILED', 'BUILDING', 'LIVE', 'STOPPED', 'FAILED', 'ARCHIVED'] as const;

const scenario = (request: APIRequestContext, status: string) => request.post(`${MOCK}/_scenario`, { data: { slug: 'harbour', status } });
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

test('approving the brief starts the plan; approving the plan starts the build', async ({ request }) => {
  await scenario(request, 'DRAFTING');
  const approved = await request.post(`${MOCK}/projects/harbour/brief/approve`);
  expect(approved.status()).toBe(201);
  expect((await approved.json()).job.kind).toBe('SPEC');
  expect((await project(request)).status).toBe('SPECCING');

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
