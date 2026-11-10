import { expect, test } from 'bun:test';
import { JobsService } from '../src/studio/jobs/jobs.service';

/** The events of a job as the log keeps them: a failure the runner and the worker both say, in the same words, is stored once. */
function jobs() {
  const rows: { seq: number; type: string; data: { message?: string; phase?: string } }[] = [];
  const prisma = {
    jobEvent: { findFirst: async () => null, create: async ({ data }: { data: (typeof rows)[number] }) => { rows.push(data); } },
    buildJob: { update: async () => ({}) },
  };
  return { svc: new JobsService(prisma as never, {} as never, { settle: async () => undefined } as never, {} as never, {} as never), rows };
}

test('an error the runner told and the worker tells again is stored once, and the later one is not a new event', async () => {
  const { svc, rows } = jobs();
  await svc.emit('j1', { type: 'error', message: 'Stopped at the $1 cost limit', phase: 'check' });
  const again = await svc.emit('j1', { type: 'error', message: 'Stopped at the $1 cost limit', phase: 'pages' });
  await svc.emit('j1', { type: 'done', ok: false, summary: 'Stopped during “pages”.', gaps: [] });
  expect(rows.map((r) => [r.seq, r.type])).toEqual([[1, 'error'], [2, 'done']]);
  expect(rows[0].data.phase).toBe('check');
  expect(again.seq).toBe(1);
});

test('a different error is a new event, and another job’s failure is its own', async () => {
  const { svc, rows } = jobs();
  await svc.emit('j1', { type: 'error', message: 'First', phase: 'check' });
  await svc.emit('j1', { type: 'error', message: 'Second', phase: 'check' });
  await svc.emit('j2', { type: 'error', message: 'First', phase: 'check' });
  expect(rows.map((r) => r.data.message)).toEqual(['First', 'Second', 'First']);
});

test('the same words after something else was stored are another failure: two pages that fail alike are both in the log', async () => {
  const { svc, rows } = jobs();
  await svc.emit('j1', { type: 'error', message: 'The page didn’t pass its check', phase: 'pages' });
  await svc.emit('j1', { type: 'phase', phase: 'check', label: 'Checking' });
  await svc.emit('j1', { type: 'error', message: 'The page didn’t pass its check', phase: 'pages' });
  expect(rows.map((r) => r.type)).toEqual(['error', 'phase', 'error']);
});

test('a finished job keeps nothing: its entry goes with finish(), and a job that never said done leaves no entry behind', async () => {
  const { svc } = jobs();
  const entries = () => (svc as unknown as { lastError: Map<string, unknown> }).lastError.size;
  await svc.emit('j1', { type: 'error', message: 'Stopped', phase: 'check' });
  await svc.emit('j2', { type: 'error', message: 'Stopped', phase: 'check' });
  expect(entries()).toBe(2);
  await svc.finish('j1', 'FAILED', 'Stopped');   // no `done` was ever stored for it
  expect(entries()).toBe(1);
  await svc.finish('j2', 'CANCELLED');
  expect(entries()).toBe(0);
});
