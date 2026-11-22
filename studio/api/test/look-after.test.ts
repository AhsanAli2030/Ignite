import { describe, expect, test } from 'bun:test';
import { JobsService } from '../src/studio/jobs/jobs.service';
import { ProjectsController } from '../src/studio/projects.controller';
import { briefSchema, demoKey, lookKey, type Brief } from '../src/studio/shared';

/**
 * The look and the demo rows, made as soon as the brief is open for review. The interview's turn (`POST :slug/messages`) asks for them
 * when it ends, with the same `lookAfter` as a brief edit; `prepareLook` queues a LOOK job only when something it is made from changed.
 * Hand-made fakes, no Nest, no database.
 */
const user = { id: 'u1', role: 'USER' } as never;
const project = { id: 'p1', slug: 'harbour', kind: 'APP', archived: false, ownerId: 'u1' };

describe('an interview turn asks for the look when it ends', () => {
  function answerWith(opts: { open: boolean; turn?: () => Promise<unknown>; prepare?: () => Promise<unknown> }) {
    const seen: string[] = [];
    const projects = { find: async () => project, answer: async () => undefined, briefOpen: async () => opts.open };
    const interview = { ready: () => true, turn: async () => { seen.push('turn'); await opts.turn?.(); seen.push('turn ended'); } };
    const jobs = { prepareLook: async (p: { slug: string }) => { seen.push(`look for ${p.slug}`); await opts.prepare?.(); } };
    const runs = { live: () => null, begin: () => ({ emit: () => undefined, end: () => { seen.push('run ended'); } }) };
    const res = { status() {}, setHeader() {}, flushHeaders() {}, on() {}, write() {}, end() {} };
    const c = new ProjectsController(projects as never, interview as never, jobs as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs as never);
    (c as unknown as { log: unknown }).log = { warn: () => undefined };
    return { seen, answer: () => c.answer(user, 'harbour', { text: 'yes' }, {} as never, res as never) };
  }
  // `lookAfter` is let go of, not waited for: the answer does not wait for the look
  const settle = () => new Promise((r) => setTimeout(r, 0));

  test('a turn that leaves the brief open asks for the look once, after the run has ended', async () => {
    const { seen, answer } = answerWith({ open: true });
    await answer();
    await settle();
    expect(seen).toEqual(['turn', 'turn ended', 'run ended', 'look for harbour']);
  });

  test('a brief that is not open for review asks for nothing', async () => {
    const { seen, answer } = answerWith({ open: false });
    await answer();
    await settle();
    expect(seen).toEqual(['turn', 'turn ended', 'run ended']);
  });

  test('a look that cannot be asked for does not fail the answer', async () => {
    const { answer } = answerWith({ open: true, prepare: async () => { throw new Error('the queue is down'); } });
    await answer();
    await settle();
  });
});

describe('prepareLook queues nothing a turn did not change', () => {
  /** A Brief whose look and demo rows were made for it, as the LOOK job leaves it. */
  const made = (skeleton: 0 | 1 = 1): Brief => {
    const b = briefSchema.parse({ app: { name: 'Harbour', oneLiner: 'Boat repairs' }, design: {}, demo: {}, skeleton });
    return briefSchema.parse({
      ...b,
      look: { key: lookKey(b), theme: {}, design: {}, tokens: {}, direction: { seed: {}, seedIds: {}, summary: 'Salt and slate', source: { kind: 'new', text: '' } } },
      demo: { ...b.demo, seed: { key: 'k', briefKey: demoKey(b), catalog: {}, users: {} } },
    });
  };
  const changed = (b: Brief, f: (x: Brief) => void) => { const x = structuredClone(b); f(x); return x; };

  function lookFor(data: Brief, opts: { jobs?: { status: string }[]; slug?: string } = {}) {
    const jobs = opts.jobs ?? [];
    const created: { data: { kind: string; briefVersion: number } }[] = [];
    const prisma = {
      buildJob: {
        count: async () => jobs.length,
        // the busy check asks for a job that is queued or running; the queue asks for the last number
        findFirst: async ({ where }: { where: { status?: { in: string[] } } }) => (where.status ? jobs.find((j) => where.status!.in.includes(j.status)) ?? null : null),
        create: async (a: { data: { kind: string; briefVersion: number } }) => { created.push(a); return a.data; },
      },
    };
    const projects = { latestBrief: async () => ({ version: 2, data }), briefData: (r: { data: unknown }) => briefSchema.parse(r.data) };
    const svc = new JobsService(prisma as never, projects as never, {} as never, {} as never, {} as never);
    return { ask: () => svc.prepareLook({ id: 'p1', slug: opts.slug ?? 'harbourtest', kind: 'APP' }), created };
  }

  test('a look and demo rows that fit the brief: nothing, whatever else the brief says', async () => {
    const b = made();
    for (const turn of [
      b,
      changed(b, (x) => { x.app.oneLiner = 'Repairs for sailing boats, by the hour'; }),   // the words of the app
      changed(b, (x) => { x.context.goals = 'Fewer phone calls'; }),                      // what the person wants
    ]) {
      const { ask, created } = lookFor(turn);
      expect(await ask()).toBeNull();
      expect(created).toEqual([]);
    }
  });

  test('a brief with no skeleton needs the look only', async () => {
    const b = made(0);
    const { ask, created } = lookFor({ ...b, demo: { ...b.demo, seed: undefined } });
    expect(await ask()).toBeNull();
    expect(created).toEqual([]);
  });

  test('what the look or the rows are made from changing queues one LOOK job, for the newest version', async () => {
    const b = made();
    for (const turn of [
      changed(b, (x) => { x.app.name = 'Harbour & Keel'; }),      // the look
      changed(b, (x) => { x.demo.volume = 'large'; }),            // the demo rows
      { ...b, look: undefined } as Brief,                         // no look made yet
    ]) {
      const { ask, created } = lookFor(turn);
      await ask();
      expect(created.map((c) => [c.data.kind, c.data.briefVersion])).toEqual([['LOOK', 2]]);
    }
  });

  test('nothing while a job is queued or running, even for a look that no longer fits', async () => {
    const stale = changed(made(), (x) => { x.app.name = 'Harbour & Keel'; });
    for (const status of ['QUEUED', 'RUNNING']) {
      const { ask, created } = lookFor(stale, { jobs: [{ status }] });
      expect(await ask()).toBeNull();
      expect(created).toEqual([]);
    }
  });

  test('nothing for a name that belongs to another app (its folder is in specs/), unless this project has run before', async () => {
    const stale = changed(made(), (x) => { x.app.name = 'Harbour & Keel'; });
    const other = lookFor(stale, { slug: 'shopcart' });
    expect(await other.ask()).toBeNull();
    expect(other.created).toEqual([]);
    const own = lookFor(stale, { slug: 'shopcart', jobs: [{ status: 'PASSED' }] });
    await own.ask();
    expect(own.created).toHaveLength(1);
  });
});
