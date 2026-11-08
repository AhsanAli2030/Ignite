import { test, expect } from '@playwright/test';
import { draftSlug, frames, signedIn } from './common';
import { REAL_API } from './playwright.config';

/**
 * Task 16R: the interview's streams against the real interviewer (a Claude run each: a little money). The project is
 * `STUDIO_REAL_DRAFT` (an app with an open question). Checks the shapes the web and the mock rely on: `question.done` carries the id
 * of the stored message, `coverage` and `brief.patch` come before the question, `question.effects` comes after it, an edit is not an
 * answer (no message). (The `error` frame is not provoked here: it needs a project with no brief, made through the database; its shape,
 * `{"type":"error","message":"This project has no brief"}`, was read once by hand.)
 */
const SLUG = draftSlug();
const base = `${REAL_API}/apis/v1/studio/projects/${SLUG}`;
type Msg = { id: string; role: string; text: string; label: string | null; about: string | null; suggestions: string[]; effects: unknown[] | null };

test.describe.configure({ mode: 'serial' });

test('an edit written into the brief: patches and coverage, then edit.done; no message is made and the open question stays', async ({ request }) => {
  await signedIn(request);
  const before = (await (await request.get(`${base}/messages`)).json()) as Msg[];
  const res = await request.post(`${base}/brief/edits`, { data: { text: 'Every prep job needs a title and a due time, and bakers may only tick their own jobs.' } });
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('text/event-stream');
  const events = frames(await res.text());
  console.log(events.map((e) => e.type).join(' '));
  expect(events.at(-1)).toMatchObject({ type: 'edit.done' });
  expect(events.filter((e) => e.type === 'brief.patch').length).toBe(events.at(-1)!.applied as number);
  expect(events.some((e) => e.type === 'question.delta' || e.type === 'question.done')).toBe(false);
  for (const e of events.filter((e) => e.type === 'coverage')) expect(e).toHaveProperty('byDimension');
  const after = (await (await request.get(`${base}/messages`)).json()) as Msg[];
  expect(after.map((m) => m.id)).toEqual(before.map((m) => m.id));
});

test('an answer: patches and coverage first, the question word by word, question.done with the stored id, then the previews', async ({ request }) => {
  await signedIn(request);
  const before = (await (await request.get(`${base}/messages`)).json()) as Msg[];
  const open = before.filter((m) => m.role === 'STUDIO').at(-1)!;
  const res = await request.post(`${base}/messages`, { data: { text: open.suggestions[0] ?? 'Decide for me' } });
  expect(res.status()).toBe(200);
  const events = frames(await res.text());
  const types = events.map((e) => e.type);
  console.log(types.filter((t, i) => t !== types[i - 1]).join(' '));
  const done = events.find((e) => e.type === 'question.done')!;
  expect(done).toBeDefined();
  const after = (await (await request.get(`${base}/messages`)).json()) as Msg[];
  const asked = after.filter((m) => m.role === 'STUDIO').at(-1)!;
  expect(asked.id).toBe(done.id);
  expect(asked.id).not.toBe(open.id);
  expect(asked.text).toBe(events.filter((e) => e.type === 'question.delta').map((e) => e.text).join(''));
  expect(asked.suggestions).toEqual(done.suggestions);
  expect(asked.label ?? '').toBe(done.label ?? '');
  expect(asked.about ?? '').toBe(done.about ?? '');
  expect(types.indexOf('question.done')).toBeGreaterThan(types.lastIndexOf('question.delta'));
  const fx = events.find((e) => e.type === 'question.effects');
  if (fx) {
    expect(types.indexOf('question.effects')).toBeGreaterThan(types.indexOf('question.done'));
    expect(fx.id).toBe(asked.id);
    expect(asked.effects).toEqual(fx.effects as unknown[]);
  }
  // the patches the answer made come before its question
  for (const [i, t] of types.entries()) if (t === 'brief.patch' || t === 'coverage') expect(i).toBeLessThan(types.indexOf('question.delta'));
});
