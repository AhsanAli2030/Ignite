/**
 * HTTP checks of Task 20's API changes, against a running Studio API with a seeded database (Task 16's real-API step):
 *
 *   STUDIO_API=http://localhost:3201 bun test ./studio/api/test/task20.e2e.ts
 *
 * It signs in as the seeded admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD` to change them) and makes its own projects. The checks that
 * need Claude (an edit that is really read) run only with `STUDIO_E2E_CLAUDE=1`: they spend a little. The name does not end in
 * `.test.ts`, so `bun test studio/api/test` leaves it out.
 */
import { beforeAll, describe, expect, test } from 'bun:test';

const API = `${process.env.STUDIO_API ?? 'http://localhost:3201'}/apis/v1`;
const withClaude = process.env.STUDIO_E2E_CLAUDE === '1';
let cookie = '';

async function call(path: string, init: RequestInit & { json?: unknown; anonymous?: boolean } = {}) {
  const { json, anonymous, ...rest } = init;
  return fetch(`${API}${path}`, {
    ...rest,
    headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(anonymous ? {} : { cookie }), ...rest.headers },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });
}
const get = async <T>(path: string) => (await (await call(path)).json()) as T;

/** The events of a stream: every `data:` frame. */
async function frames(res: Response): Promise<{ type: string; [k: string]: unknown }[]> {
  return [...(await res.text()).matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]));
}

type Brief = { version: number; left: number | null; approvedAt: string | null; data: { rules: unknown[] } };
type Message = { id: string; role: string; text: string };

/** Waits until Studio has stopped reading for the project's interview (`thinking`), for at most `seconds`. */
async function settled(project: string, seconds: number) {
  for (let i = 0; i < seconds; i++) {
    if ((await get<{ thinking: boolean }>(`/studio/projects/${project}`)).thinking === false) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

let slug = '';
beforeAll(async () => {
  const login = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: process.env.ADMIN_EMAIL ?? 'admin@studio.dev', password: process.env.ADMIN_PASSWORD ?? 'admin123' }) });
  expect(login.ok).toBe(true);
  cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const made = await call('/studio/projects', { method: 'POST', json: { line: 'A booking tool for a climbing gym', depth: 'standard' } });
  expect(made.ok).toBe(true);
  slug = ((await made.json()) as { slug: string }).slug;
  // the app's description is read in the background (plan mode: the whole brief, then its round or its end): wait until it is. A read is
  // tried twice when the first try stops, each try up to 300 s, then its round or its end is saved
  await settled(slug, 620);
}, 650_000);   // bun's own limit for a hook is 5 s

describe('item 1: an app’s brief view has no count of questions left (plan mode)', () => {
  test('an unapproved app brief carries `left` as null: its interview reads the description and asks at most one round', async () => {
    const b = await get<Brief>(`/studio/projects/${slug}/brief`);
    expect(b.approvedAt).toBeNull();
    expect(b).toHaveProperty('left');
    expect(b.left).toBeNull();
  });

  test('PATCH /brief answers with the same view, `left` included', async () => {
    const res = await call(`/studio/projects/${slug}/brief`, { method: 'PATCH', json: { patches: [{ path: 'context.industry', value: 'Sport and leisure' }] } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Brief).left).toBeNull();
  });

  test('the person has said one thing, the description; the project says where its interview stands', async () => {
    const people = (await get<Message[]>(`/studio/projects/${slug}/messages`)).filter((m) => m.role === 'PERSON').length;
    expect(people).toBe(1);   // the one-liner is the only thing the person has said: no answers yet
    const p = await get<{ interview: string | null; interviewError: string | null }>(`/studio/projects/${slug}`);
    expect(['asking', 'done', 'stalled']).toContain(p.interview);   // its round waits, it is done, or the read stalled (Claude not signed in here)
    if (p.interview !== 'stalled') expect(p.interviewError).toBeNull();
  });
});

describe('item 9: an edit is its own request and is not an answer', () => {
  test('without a session it is 401', async () => {
    expect((await call(`/studio/projects/${slug}/brief/edits`, { method: 'POST', json: { text: 'x' }, anonymous: true })).status).toBe(401);
  });

  test('an unknown project is 404', async () => {
    expect((await call('/studio/projects/nothere/brief/edits', { method: 'POST', json: { text: 'x' } })).status).toBe(404);
  });

  test('no words, or only spaces, or no text at all: 400 in a sentence, and nothing changes', async () => {
    const before = await get<Message[]>(`/studio/projects/${slug}/messages`);
    for (const body of [{ text: '' }, { text: '   \n ' }, {}, { text: 7 }]) {
      const res = await call(`/studio/projects/${slug}/brief/edits`, { method: 'POST', json: body });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { message: string }).message).toBe('Write the change first');
    }
    expect(await get<Message[]>(`/studio/projects/${slug}/messages`)).toEqual(before);
  });

  test.skipIf(!withClaude)('an edit streams brief.patch events then edit.done, makes no message, and leaves the open question as it was', async () => {
    const before = await get<Message[]>(`/studio/projects/${slug}/messages`);
    const open = [...before].reverse().find((m) => m.role === 'STUDIO');
    const res = await call(`/studio/projects/${slug}/brief/edits`, { method: 'POST', json: { text: 'Every booking needs a name and a phone number.' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const events = await frames(res);
    expect(events.at(-1)?.type).toBe('edit.done');
    expect(events.filter((e) => e.type === 'brief.patch').length).toBe(events.at(-1)?.applied as number);
    expect(events.some((e) => e.type === 'question.delta' || e.type === 'question.done')).toBe(false);
    const after = await get<Message[]>(`/studio/projects/${slug}/messages`);
    expect(after).toEqual(before);   // no row, so the open question is the same one
    expect([...after].reverse().find((m) => m.role === 'STUDIO')?.id).toBe(open?.id);
    if (events.length > 1) expect((await get<Brief>(`/studio/projects/${slug}/brief`)).data.rules.length).toBeGreaterThan(0);
  }, 180_000);

  test.skipIf(!withClaude)('"Take out: …" removes the sentence by its words', async () => {
    const put = await call(`/studio/projects/${slug}/brief`, { method: 'PATCH', json: { patches: [{ path: 'rules.-', value: { text: 'Members never see each other’s bookings', kind: 'permission' } }] } });
    expect(put.ok).toBe(true);
    const had = ((await put.json()) as Brief).data.rules.length;
    const events = await frames(await call(`/studio/projects/${slug}/brief/edits`, { method: 'POST', json: { text: 'Take out: Members never see each other’s bookings' } }));
    expect(events.at(-1)?.type).toBe('edit.done');
    expect((await get<Brief>(`/studio/projects/${slug}/brief`)).data.rules.length).toBeLessThan(had);
  }, 180_000);
});

describe('item 6: open questions are objects, and a question carries what the map says of it', () => {
  type Held = { text: string; label: string; about: string };
  const open = async () => (await get<{ data: { openQuestions: Held[] } }>(`/studio/projects/${slug}/brief`)).data.openQuestions;
  const patch = (patches: unknown[]) => call(`/studio/projects/${slug}/brief`, { method: 'PATCH', json: { patches } });
  /** The questions the brief already holds: the interviewer may have recorded some (its prompts ask it to), and these checks add to them. */
  let start: Held[] = [];
  beforeAll(async () => { start = await open(); });

  test('a question sent as a string is stored and read as an object; one sent as an object keeps its label and its ref', async () => {
    expect((await patch([{ path: 'openQuestions.-', value: 'Who pays the deposit?' }, { path: 'openQuestions.-', value: { text: 'Who hears about changes?', label: 'Who hears?', about: 'page:today' } }])).status).toBe(200);
    expect(await open()).toEqual([...start, { text: 'Who pays the deposit?', label: '', about: '' }, { text: 'Who hears about changes?', label: 'Who hears?', about: 'page:today' }]);
  });

  test('a question with no words is refused (400), and nothing changes', async () => {
    const res = await patch([{ path: 'openQuestions.-', value: { text: '', label: 'x' } }]);
    expect(res.status).toBe(400);
    expect((await open()).length).toBe(start.length + 2);
  });

  test('a question is taken out by its words, and a second removal of it is a 409', async () => {
    expect((await patch([{ op: 'remove', path: `openQuestions.${start.length + 5}`, match: 'Who pays the deposit?' }])).status).toBe(200);   // found where it is
    expect(await open()).toEqual([...start, { text: 'Who hears about changes?', label: 'Who hears?', about: 'page:today' }]);
    expect((await patch([{ op: 'remove', path: `openQuestions.${start.length}`, match: 'Who pays the deposit?' }])).status).toBe(409);
    expect((await patch([{ op: 'remove', path: `openQuestions.${start.length}`, match: 'Who hears about changes?' }])).status).toBe(200);
    expect(await open()).toEqual(start);
  });

  test('every message has a label and a ref, null when it has none', async () => {
    const messages = await get<{ label: string | null; about: string | null }[]>(`/studio/projects/${slug}/messages`);
    expect(messages.length).toBeGreaterThan(0);
    for (const m of messages) {
      expect(m).toHaveProperty('label');
      expect(m).toHaveProperty('about');
      expect(m.label === null || typeof m.label === 'string').toBe(true);
    }
  });
});

// a website's interview asks one question a turn, with answer previews; an app's reads the description and asks at most one round, with none
describe('item 5: a website’s question carries what each of its answers would do, and a pick applies it', () => {
  type Effects = ({ path: string; value?: unknown; op?: string; match?: string }[] | null)[];
  type Msg = { id: string; role: string; text: string; suggestions: string[]; effects: Effects | null };
  let site = '';
  beforeAll(async () => {
    const made = await call('/studio/projects', { method: 'POST', json: { line: 'A website for a climbing gym', kind: 'SITE' } });
    expect(made.ok).toBe(true);
    site = ((await made.json()) as { slug: string }).slug;
    await settled(site, 120);   // its opening question is written in the background
  }, 150_000);
  const send = (body: unknown) => call(`/studio/projects/${site}/messages`, { method: 'POST', json: body });
  const messages = () => get<Msg[]>(`/studio/projects/${site}/messages`);
  const lastQuestion = async () => [...(await messages())].reverse().find((m) => m.role === 'STUDIO')!;

  test('every message carries `effects`: null or a list with one entry (patches or null) per suggestion', async () => {
    for (const m of await messages()) {
      expect(m).toHaveProperty('effects');
      if (m.effects !== null) {
        expect(m.effects).toHaveLength(m.suggestions.length);
        for (const set of m.effects) expect(set === null || (Array.isArray(set) && set.length > 0 && set.every((p) => typeof p.path === 'string'))).toBe(true);
      }
    }
  });

  test.skipIf(!withClaude)('an answer streams its question before the stream ends, then the previews, and a pick applies them', async () => {
    const q = await lastQuestion();
    const text = q.suggestions[0] ?? 'Decide for me';
    const res = await send({ text });
    expect(res.status).toBe(200);
    const events = await frames(res);
    const done = events.findIndex((e) => e.type === 'question.done'), fx = events.findIndex((e) => e.type === 'question.effects');
    expect(done).toBeGreaterThan(-1);
    const asked = await lastQuestion();
    expect(asked.id).not.toBe(q.id);
    if (fx > -1) {   // the model may skip them
      expect(fx).toBeGreaterThan(done);   // the question first
      expect(events[fx].id).toBe(asked.id);
      expect(asked.effects).toEqual(events[fx].effects as Effects);   // stored as sent
      const at = asked.effects!.findIndex(Boolean);
      const brief = await get<Brief>(`/studio/projects/${site}/brief`);
      const pick = await frames(await send({ text: asked.suggestions[at], pick: { message: asked.id, option: at } }));
      // the effects came first, one event per patch, before any question word
      const patches = asked.effects![at]!;
      expect(pick.slice(0, patches.length).every((e) => e.type === 'brief.patch')).toBe(true);
      expect((await get<Brief>(`/studio/projects/${site}/brief`)).version).toBeGreaterThanOrEqual(brief.version);
      expect(pick.some((e) => e.type === 'question.done')).toBe(true);
    }
  }, 300_000);

  test.skipIf(!withClaude)('a pick naming another message is a typed answer: it is read, and the question’s own effects are left as they were', async () => {
    const q = await lastQuestion();
    const res = await send({ text: q.suggestions[0] ?? 'Decide for me', pick: { message: 'not-a-message', option: 0 } });
    expect(res.status).toBe(200);
    await frames(res);
    expect((await messages()).find((m) => m.id === q.id)!.effects).toEqual(q.effects);   // not applied, so not cleared
  }, 180_000);

  test('a malformed pick is ignored, not an error', async () => {
    for (const pick of ['x', 3, { message: 4, option: 'a' }, { message: 'a', option: -1 }, { message: 'a', option: 1.5 }]) {
      const res = await send({ text: '   ', pick });
      expect(res.status).toBe(400);   // the words are checked first, and say so
      expect(((await res.json()) as { message: string }).message).toBe('Write an answer first');
    }
  });
});

describe('item 2: the spec has versions, one for each plan, build and change that passed', () => {
  type Versions = { tree: { path: string; kind: string; children?: unknown[] }[] | null; version: number | null; current: { jobId: string } | null; versions: { version: number; jobId: string; at: string; kind: string; title: string | null; prompt: string | null; kept: boolean }[] };
  const specOf = (project: string, query = '') => call(`/studio/projects/${project}/spec${query}`);
  const fileOf = (project: string, file: string, version?: number) => call(`/studio/projects/${project}/spec/file?path=${encodeURIComponent(file)}${version ? `&version=${version}` : ''}`);
  const said = async (res: Response) => ((await res.json()) as { message: string }).message;

  test('a project that has made nothing: no versions, no tree; every way of asking for one is a sentence', async () => {
    const res = await specOf(slug);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Versions;
    expect(body).toMatchObject({ tree: null, versions: [], version: null, current: null });
    const nope = await specOf(slug, '?version=1');
    expect(nope.status).toBe(404);
    expect(await said(nope)).toBe('There is no such version.');
    const bad = await specOf(slug, '?version=one');
    expect(bad.status).toBe(400);
    expect(await said(bad)).toBe('Which version?');
    expect((await fileOf(slug, 'README.md')).status).toBe(404);
  });

  test('without a session it is 401', async () => {
    expect((await call(`/studio/projects/${slug}/spec`, { anonymous: true })).status).toBe(401);
  });

  // a plan, an edit of it: two jobs that spend real money, one after the other, as long as a plan takes
  test.skipIf(!withClaude)('a plan is version 1, an edit of it version 2, and the same file differs between them', async () => {
    const { BRIEFS } = await import('../../web/src/lib/mock/studio/fixtures');
    const made = await call('/studio/projects', { method: 'POST', json: { line: 'Bookings and billing for a physiotherapy clinic', depth: 'quick' } });
    expect(made.ok).toBe(true);
    const project = ((await made.json()) as { slug: string }).slug;
    const put = await call(`/studio/projects/${project}/brief`, { method: 'PATCH', json: { data: { ...BRIEFS.harbour, app: { ...BRIEFS.harbour.app, slug: project } } } });
    expect(put.ok).toBe(true);
    expect((await call(`/studio/projects/${project}/brief/approve`, { method: 'POST' })).ok).toBe(true);

    const passed = async (count: number) => {
      for (let i = 0; i < 600; i++) {
        const jobs = await get<{ status: string; kind: string; error: string | null }[]>(`/studio/projects/${project}/jobs`);
        expect(jobs.some((j) => j.status === 'FAILED' || j.status === 'CANCELLED')).toBe(false);
        if (jobs.filter((j) => j.status === 'PASSED').length >= count) return;
        await new Promise((r) => setTimeout(r, 3000));
      }
      throw new Error('the job did not pass in 30 minutes');
    };
    await passed(1);
    const first = (await (await specOf(project)).json()) as Versions;
    expect(first.versions.map((v) => [v.version, v.kind, v.kept])).toEqual([[1, 'plan', true]]);
    expect(first.version).toBe(1);
    expect(first.current).toBeNull();   // nothing has stopped

    expect((await call(`/studio/projects/${project}/spec/edit`, { method: 'POST', json: { prompt: 'Keep an emergency contact for each patient' } })).ok).toBe(true);
    await passed(2);
    const both = (await (await specOf(project)).json()) as Versions;
    expect(both.versions.map((v) => [v.version, v.kind, v.kept])).toEqual([[1, 'plan', true], [2, 'plan', true]]);
    expect(both.versions[1].prompt).toBe('Keep an emergency contact for each patient');
    expect(both.versions[1].title === null || typeof both.versions[1].title === 'string').toBe(true);   // the editor names its change; it may not

    const manifest = both.tree!.map((n) => n.path).find((p) => p.endsWith('.manifest.json'))!;
    expect(manifest).toBeDefined();
    const one = (await (await fileOf(project, manifest, 1)).json()) as { content: string; version: number };
    const two = (await (await fileOf(project, manifest, 2)).json()) as { content: string; version: number };
    expect([one.version, two.version]).toEqual([1, 2]);
    expect(one.content).not.toBe(two.content);
    // no version asked for is the latest
    expect(((await (await fileOf(project, manifest)).json()) as { content: string }).content).toBe(two.content);
    // the path guard holds inside a snapshot
    expect((await fileOf(project, '../../README.md', 1)).status).toBe(400);
    expect((await fileOf(project, 'nothing.md', 1)).status).toBe(404);
  }, 3_600_000);
});

describe('item 3: a project’s images, and a change that carries them', () => {
  // a 1×1 PNG
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  type Asset = { key: string; kind: string; label: string; file: string; width?: number; height?: number; url: string };
  const route = (project = slug) => `/studio/projects/${project}/assets`;
  const upload = (name: string, bytes: Buffer, type = 'image/png', project = slug) => {
    const body = new FormData();
    body.set('file', new File([new Uint8Array(bytes)], name, { type }));
    body.set('kind', 'photo');
    return call(route(project), { method: 'POST', body });
  };
  const said = async (res: Response) => ((await res.json()) as { message: string }).message;
  const keys: string[] = [];

  test('without a session it is 401', async () => {
    expect((await call(route(), { anonymous: true })).status).toBe(401);
  });

  test('an upload is 201 with its key and url; the list has it; its bytes come back sandboxed', async () => {
    const res = await upload('clinic-front.png', PNG);
    expect(res.status).toBe(201);
    const a = (await res.json()) as Asset;
    keys.push(a.key);
    expect(a).toMatchObject({ kind: 'photo', label: 'clinic front', width: 1, height: 1, url: `/studio/projects/${slug}/assets/${a.key}` });
    expect(((await get<Asset[]>(route())).map((x) => x.key))).toContain(a.key);
    const bytes = await call(`${route()}/${a.key}`);
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get('content-type')).toBe('image/png');
    expect(bytes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(bytes.headers.get('content-security-policy')).toContain('sandbox');
    expect(Buffer.from(await bytes.arrayBuffer()).equals(PNG)).toBe(true);
  });

  test('a file that only says it is an image is 400, in a sentence', async () => {
    const res = await upload('photo.png', Buffer.from('this is only text, not an image'));
    expect(res.status).toBe(400);
    expect(await said(res)).toBe('Upload a PNG, JPG, WebP, AVIF or SVG image');
  });

  test('a key is never issued twice: the next upload after a removal has a new key', async () => {
    const b = (await (await upload('b.png', PNG)).json()) as Asset;
    expect(b.key).not.toBe(keys[0]);
    expect((await call(`${route()}/${b.key}`, { method: 'DELETE' })).status).toBe(200);
    const c = (await (await upload('c.png', PNG)).json()) as Asset;
    expect(c.key).not.toBe(b.key);
    keys.push(c.key);
  });

  test('the website route is gone: /site/assets is not found', async () => {
    expect((await call(`/studio/projects/${slug}/site/assets`)).status).toBe(404);
  });

  test('a change request with a key that is not an image of the project is 422 and makes no job; seven keys are 400', async () => {
    const before = (await get<unknown[]>(`/studio/projects/${slug}/jobs`)).length;
    const gone = await call(`/studio/projects/${slug}/changes`, { method: 'POST', json: { prompt: 'Put this on Today', assets: [keys[0], 'photo99'] } });
    expect(gone.status).toBe(422);
    expect(await said(gone)).toBe('One of the images is gone. Attach it again.');
    const seven = await call(`/studio/projects/${slug}/changes`, { method: 'POST', json: { prompt: 'Put these on Today', assets: Array.from({ length: 7 }, (_, i) => `photo${i + 1}`) } });
    expect(seven.status).toBe(400);
    expect(await said(seven)).toBe('Attach at most 6 images to one change.');
    expect((await get<unknown[]>(`/studio/projects/${slug}/jobs`)).length).toBe(before);
  });

  test('an image of the project is accepted: with no build yet the sentence is about the build, not the image', async () => {
    const res = await call(`/studio/projects/${slug}/changes`, { method: 'POST', json: { prompt: 'Put this on Today', assets: [keys[0]] } });
    expect(res.status).toBe(400);
    expect(await said(res)).toBe('Build it before asking for changes');
  });

  // needs an app that is built: STUDIO_E2E_BUILT=<slug of a live app of the admin's>. The job it makes is cancelled at once, so nothing is spent.
  const built = process.env.STUDIO_E2E_BUILT;
  test.skipIf(!built)('a change with assets: the job view lists them by label and url, and an image removed after reads “Removed image”', async () => {
    const up = (await (await upload('hero.png', PNG, 'image/png', built)).json()) as Asset;
    const res = await call(`/studio/projects/${built}/changes`, { method: 'POST', json: { prompt: 'Put the hero photo on the home page', assets: [up.key] } });
    expect(res.status).toBe(201);
    const job = (await res.json()) as { id: string; assets: { key: string; label: string; url?: string }[] };
    expect(job.assets).toEqual([{ key: up.key, label: 'hero', url: `/studio/projects/${built}/assets/${up.key}` }]);
    await call(`/studio/jobs/${job.id}/cancel`, { method: 'POST' });
    const listed = (await get<{ id: string; assets: unknown[] }[]>(`/studio/projects/${built}/jobs`)).find((j) => j.id === job.id)!;
    expect(listed.assets).toHaveLength(1);
    expect((await call(`${route(built)}/${up.key}`, { method: 'DELETE' })).status).toBe(200);
    const after = (await get<{ id: string; assets: { label: string; url?: string }[] }[]>(`/studio/projects/${built}/jobs`)).find((j) => j.id === job.id)!;
    expect(after.assets).toEqual([{ key: up.key, label: 'Removed image' }]);
  }, 120_000);

  test('an image comes out of the project; then its bytes are 404', async () => {
    const key = keys[0];
    expect((await call(`${route()}/${key}`, { method: 'DELETE' })).status).toBe(200);
    expect((await call(`${route()}/${key}`)).status).toBe(404);
    expect((await call(`${route()}/${key}`, { method: 'DELETE' })).status).toBe(404);
  });
});
