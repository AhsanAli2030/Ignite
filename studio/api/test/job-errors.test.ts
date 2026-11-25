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
  await svc.stored('j1');
  expect(rows.map((r) => [r.seq, r.type])).toEqual([[1, 'error'], [2, 'done']]);
  expect(rows[0].data.phase).toBe('check');
  expect(again.seq).toBe(1);
});

test('a different error is a new event, and another job’s failure is its own', async () => {
  const { svc, rows } = jobs();
  await svc.emit('j1', { type: 'error', message: 'First', phase: 'check' });
  await svc.emit('j1', { type: 'error', message: 'Second', phase: 'check' });
  await svc.emit('j2', { type: 'error', message: 'First', phase: 'check' });
  await Promise.all([svc.stored('j1'), svc.stored('j2')]);
  expect(rows.map((r) => r.data.message)).toEqual(['First', 'Second', 'First']);
});

test('the same words after something else was stored are another failure: two pages that fail alike are both in the log', async () => {
  const { svc, rows } = jobs();
  await svc.emit('j1', { type: 'error', message: 'The page didn’t pass its check', phase: 'pages' });
  await svc.emit('j1', { type: 'phase', phase: 'check', label: 'Checking' });
  await svc.emit('j1', { type: 'error', message: 'The page didn’t pass its check', phase: 'pages' });
  await svc.stored('j1');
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

/** The event log's timing: relayed at once, stored in batches right after, `usage` held to the latest. */
function batched() {
  const rows: { seq: number; type: string; at: Date }[] = [];
  const inserts: number[] = [];
  const updates: Record<string, unknown>[] = [];
  const prisma = {
    jobEvent: {
      findFirst: async () => null,
      createMany: async ({ data }: { data: (typeof rows)[number][] }) => { inserts.push(data.length); rows.push(...data); },
      findMany: async ({ where }: { where: { seq: { gt: number } } }) => rows.filter((r) => r.seq > where.seq.gt).map((r) => ({ ...r, data: { type: r.type } })),
    },
    buildJob: { update: async ({ data }: { data: Record<string, unknown> }) => { updates.push(data); return {}; } },
  };
  return { svc: new JobsService(prisma as never, {} as never, { settle: async () => undefined } as never, {} as never, {} as never), rows, inserts, updates };
}

test('an event is relayed before it is stored, and a reader between the two still finds it', async () => {
  const { svc, rows } = batched();
  const heard: number[] = [];
  svc.bus.on('j1', (e: { seq: number }) => heard.push(e.seq));
  const t0 = Date.now();
  const first = svc.emit('j1', { type: 'note', text: 'one' });
  await new Promise((r) => setTimeout(r, 5));   // the seq is read once from the database first
  expect(heard).toEqual([1]);
  expect(rows).toEqual([]);
  expect((await svc.eventsAfter('j1', 0)).map((e) => e.seq)).toEqual([1]);
  const stored = await first;
  expect(Date.parse(stored.at)).toBeLessThanOrEqual(t0 + 5);   // `at` is when it was emitted, not when it was stored
  await svc.stored('j1');
  expect(rows.map((r) => r.seq)).toEqual([1]);
});

test('events emitted together are stored in one insert; `done` is stored at once', async () => {
  const { svc, inserts, rows } = batched();
  await svc.emit('j1', { type: 'note', text: 'first' });
  await svc.stored('j1');
  await Promise.all([1, 2, 3].map((i) => svc.emit('j1', { type: 'note', text: `n${i}` })));
  await new Promise((r) => setTimeout(r, 150));
  expect(inserts.at(-1)).toBe(3);
  const t = Date.now();
  await svc.emit('j1', { type: 'done', ok: true, summary: 'ok', gaps: [] });
  expect(Date.now() - t).toBeLessThan(80);
  expect(rows.map((r) => r.type).at(-1)).toBe('done');
});

test('usage is held to the latest, released before done, and the job row gets the last figures on finish', async () => {
  const { svc, rows, updates } = batched();
  const usage = (n: number) => ({ type: 'usage' as const, turns: n, costUsd: n / 10, pending: 0, tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } });
  void svc.emit('j1', usage(1));
  for (let n = 2; n <= 6; n++) void svc.emit('j1', usage(n));
  await svc.emit('j1', { type: 'done', ok: true, summary: 'ok', gaps: [] });
  expect(rows.map((r) => r.type)).toEqual(['usage', 'usage', 'done']);
  await svc.finish('j1', 'PASSED');
  const last = [...updates].reverse().find((u) => 'turns' in u);
  expect(last?.turns).toBe(6);
});
