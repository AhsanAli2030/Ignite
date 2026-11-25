import { test, expect } from '@playwright/test';
import { draftSlug, frames, openRound, signedIn, type BatchMsg } from './common';
import { REAL_API } from './playwright.config';

/**
 * Task 16R: the interview's streams against the real interviewer (a Claude run each: a little money). The project is
 * `STUDIO_REAL_DRAFT` (an app in plan mode with its round of questions waiting). Checks the shapes the web and the mock rely on: an edit is not an
 * answer (no message); answers are taken at once and read in the background, the read's stream (`interview/events`) has its `brief.patch` before its
 * end, and that end (`questions`, a follow-up round, or `interview.done`) carries the id of the stored message. (The `error` frame is not provoked here: it needs a project with no brief, made through the database; its shape,
 * `{"type":"error","message":"This project has no brief"}`, was read once by hand.)
 */
const SLUG = draftSlug();
const projects = `${REAL_API}/apis/v1/studio/projects`;
const base = `${projects}/${SLUG}`;
type Msg = { id: string; role: string; text: string; label: string | null; about: string | null; suggestions: string[]; effects: unknown[] | null };

test.describe.configure({ mode: 'serial' });

test('an edit written into the brief: patches and coverage, then edit.done; no message is made and the round stays waiting', async ({ request }) => {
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
  expect(await openRound(request, projects, SLUG), 'the round still waits').not.toBeNull();
});

test('answers to the round: 200 with the project at once, then the read streams its patches and ends on the next round or the end, under the stored message id', async ({ request }) => {
  test.setTimeout(8 * 60_000);
  await signedIn(request);
  const round = await openRound(request, projects, SLUG);
  expect(round, 'STUDIO_REAL_DRAFT has a round of questions waiting').not.toBeNull();
  const q = round!.questions[0];
  const answers = q.suggestions[0] ? [{ id: q.id, selected: [q.suggestions[0].label], other: '' }] : [];
  const res = await request.post(`${base}/answers`, { data: { questionsId: round!.id, answers, note: 'Keep it simple.' } });
  expect(res.status()).toBe(200);
  const view = (await res.json()) as { thinking: boolean; interview: string };
  expect([view.thinking, view.interview]).toEqual([true, 'working']);
  // the same round answered twice is refused: the read already holds it
  expect((await request.post(`${base}/answers`, { data: { questionsId: round!.id, answers: [], note: '' } })).status()).toBe(409);
  // the read, as the page follows it: every event so far, then the live ones, then the stream ends with the run
  const events = frames(await (await request.get(`${base}/interview/events`, { timeout: 7 * 60_000 })).text());
  const types = events.map((e) => e.type);
  console.log(types.filter((t, i) => t !== types[i - 1]).join(' '));
  expect(types).toContain('brief.patch');
  const end = events.find((e) => e.type === 'questions' || e.type === 'interview.done')!;
  expect(end, 'the read ends on a follow-up round or the end').toBeDefined();
  for (const [i, t] of types.entries()) if (t === 'brief.patch') expect(i).toBeLessThan(types.indexOf(end.type));
  const after = (await (await request.get(`${base}/messages`)).json()) as BatchMsg[];
  const answered = after.find((m) => m.form?.kind === 'answers' && m.form.questionsId === round!.id);
  expect(answered, 'the answers are stored as a form').toBeDefined();
  const last = after.at(-1)!;
  expect(last.id).toBe(end.id);
  if (end.type === 'questions') {
    expect(end.batch).toBe(2);   // a follow-up: at most one more round
    expect(last.form).toMatchObject({ kind: 'questions', batch: 2 });
  } else {
    expect(last.form).toMatchObject({ kind: 'done' });
  }
});
