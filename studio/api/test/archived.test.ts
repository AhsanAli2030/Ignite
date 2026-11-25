import { expect, test } from 'bun:test';
import { ProjectsController } from '../src/studio/projects.controller';
import { JobsService } from '../src/studio/jobs/jobs.service';

/** An archived project is read-only on the server: every route that writes to a project answers 409 "This project is archived."; the same routes work on a live one. */
const user = { id: 'u1', role: 'USER' } as never;
const row = (archived: boolean) => ({ id: 'p1', slug: 'harbour', kind: 'APP', archived, ownerId: 'u1' });
const ARCHIVED = 'This project is archived.';

function controller(p: ReturnType<typeof row>) {
  const projects = { find: async () => p, patchBrief: async () => 'patched' };
  const store = { add: () => 'added', patch: () => 'patched', remove: () => 'removed' };
  const jobs = { attachedToRunning: async () => [] };
  return new ProjectsController(projects as never, { ready: () => true } as never, jobs as never, {} as never, {} as never, {} as never, {} as never, {} as never, store as never);
}
const writes: [string, (c: ProjectsController) => unknown][] = [
  ['an answer', (c) => c.answer(user, 'harbour', { text: 'yes' }, {} as never, {} as never)],
  ['the answers to a round', (c) => c.answers(user, 'harbour', { questionsId: 'm1', answers: [] })],
  ['Try again', (c) => c.retryInterview(user, 'harbour')],
  ['a brief edit', (c) => c.edit(user, 'harbour', { text: 'yes' }, {} as never)],
  ['a brief patch', (c) => c.patchBrief(user, 'harbour', { patches: [] })],
  ['an upload', (c) => c.addAsset(user, 'harbour', undefined, {})],
  ['an image’s words', (c) => c.patchAsset(user, 'harbour', 'photo1', {})],
  ['an image taken out', (c) => c.removeAsset(user, 'harbour', 'photo1')],
];

for (const [what, run] of writes) {
  test(`${what} on an archived project is 409, before anything is read or written`, async () => {
    const e = await Promise.resolve().then(() => run(controller(row(true)))).then(() => null, (x: Error & { getStatus(): number }) => x);
    expect([e?.getStatus(), e?.message]).toEqual([409, ARCHIVED]);
  });
}

test('on a live project the same routes get past the guard', async () => {
  const c = controller(row(false));
  expect(await c.patchBrief(user, 'harbour', { patches: [] })).toBe('patched');
  expect(await c.addAsset(user, 'harbour', undefined, {})).toBe('added');
  expect(await c.patchAsset(user, 'harbour', 'photo1', {})).toBe('patched');
  expect(await c.removeAsset(user, 'harbour', 'photo1')).toBe('removed');
  // an answer and an edit with no words are refused for that, and answers that don't fit for that, which is after the guard
  expect(await c.answer(user, 'harbour', {}, {} as never, {} as never).catch((e: Error) => e.message)).toBe('Write an answer first');
  expect(await c.edit(user, 'harbour', {}, {} as never).catch((e: Error) => e.message)).toBe('Write the change first');
  expect(await c.answers(user, 'harbour', {}).catch((e: Error) => e.message)).toBe('Those answers don’t fit the questions');
});

test('the jobs that write: approving, editing or changing the plan, asking for a change, undoing one, retrying and continuing are 409 on an archived project', async () => {
  const p = row(true);
  const prisma = { buildJob: { findUnique: async () => ({ id: 'j1', projectId: 'p1', kind: 'BUILD', project: p }) } };
  const jobs = new JobsService(prisma as never, { find: async () => p } as never, {} as never, {} as never, {} as never);
  const calls: [string, () => Promise<unknown>][] = [
    ['approve the brief', () => jobs.approve(user, 'harbour')],
    ['edit the plan', () => jobs.editSpec(user, 'harbour', 'Add a page')],
    ['another look', () => jobs.tryLook(user, 'harbour')],
    ['approve the plan', () => jobs.approveSpec(user, 'harbour')],
    ['ask for a change', () => jobs.requestChange(user, 'harbour', 'Make it blue')],
    ['undo a change', () => jobs.undoChange(user, 'harbour', 'j2')],
    ['retry', () => jobs.retry(user, 'j1')],
    ['continue', () => jobs.continue(user, 'j1')],
  ];
  for (const [what, run] of calls) {
    const e = await run().then(() => null, (x: Error & { getStatus(): number }) => x);
    expect([what, e?.getStatus(), e?.message]).toEqual([what, 409, ARCHIVED]);
  }
});
