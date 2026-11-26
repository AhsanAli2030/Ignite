import { describe, expect, test } from 'bun:test';
import { BadRequestException } from '@nestjs/common';
import { JobsService } from '../src/studio/jobs/jobs.service';
import { ProjectsController } from '../src/studio/projects.controller';
import { LOOK_REQUEST, briefSchema, demoKey, lookKey, type Brief } from '../src/studio/shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';

/**
 * The look and the demo rows, made as soon as the brief is open for review. A website's interview turn (`POST :slug/messages`) asks for
 * them when it ends, with the same `lookAfter` as a brief edit; an app's read asks once, the moment it saves the brief (its round is shown,
 * or it is done: `onSaved`), else when it is over. `prepareLook` queues a LOOK job only when something it is made from changed.
 * Hand-made fakes, no Nest, no database.
 */
const user = { id: 'u1', role: 'USER' } as never;
const project = { id: 'p1', slug: 'harbour', kind: 'APP', archived: false, ownerId: 'u1' };
const site = { ...project, kind: 'SITE' };

describe('a website’s read asks for the look the app’s way: once, early at its first round when the round leaves look, motion and voice alone', () => {
  type Ended = { kind: 'questions'; questions: { dimension: string }[] } | { kind: 'done' };
  /** A new website (`POST /projects`, kind SITE) whose read does `read`: it may call `onSaved` with what it delivered, as InterviewService.read does right after it saves the brief. `drafting`/`open`: what the project says of its brief. */
  function readWith(opts: { drafting: boolean; open: boolean; read: (seen: string[], opts: { onSaved?: (e: Ended) => void }) => Promise<unknown>; prepare?: () => Promise<unknown> }) {
    const seen: string[] = [];
    const projects = { create: async () => site, briefDrafting: async () => opts.drafting, briefOpen: async () => opts.open, get: async () => 'the project' };
    const interview = { read: async (_p: unknown, _emit: unknown, _s: unknown, o: { onSaved?: (e: Ended) => void }) => { seen.push('read'); await opts.read(seen, o); seen.push('read ended'); } };
    const jobs = { prepareLook: async (p: { slug: string }) => { seen.push(`look for ${p.slug}`); await opts.prepare?.(); } };
    const runs = { live: () => null, begin: () => ({ emit: () => undefined, end: () => { seen.push('run ended'); } }) };
    const c = new ProjectsController(projects as never, interview as never, jobs as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs as never);
    (c as unknown as { log: unknown }).log = { warn: () => undefined };
    return { seen, create: () => c.create(user, { kind: 'SITE', line: 'A site for a bakery' }) };
  }
  // `lookAfter` is let go of, not waited for: the read does not wait for the look
  const settle = () => new Promise((r) => setTimeout(r, 5));
  const round = (...dimensions: string[]): Ended => ({ kind: 'questions', questions: dimensions.map((dimension) => ({ dimension })) });

  test('a first round that leaves the look, the motion and the voice alone asks for the design when the brief is saved, while the person answers, and not again when the read ends', async () => {
    const { seen, create } = readWith({ drafting: true, open: false, read: async (log, o) => { log.push('saved'); o.onSaved?.(round('pages', 'contact')); await settle(); log.push('round kept'); } });
    await create();
    await settle();
    expect(seen).toEqual(['read', 'saved', 'look for harbour', 'round kept', 'read ended', 'run ended']);
  });

  test('a round that asks about the look, the motion or the voice does not start the design early: it is asked for as an app’s is, only when the brief is open for review', async () => {
    for (const touched of ['look', 'motion', 'voice']) {
      const { seen, create } = readWith({ drafting: true, open: false, read: async (_seen, o) => { o.onSaved?.(round('pages', touched)); } });
      await create();
      await settle();
      expect(seen, touched).toEqual(['read', 'read ended', 'run ended']);   // the brief is only being drafted: nothing yet, the read that writes the plan asks
    }
    const { seen, create } = readWith({ drafting: true, open: true, read: async (_seen, o) => { o.onSaved?.(round('look')); } });
    await create();
    await settle();
    expect(seen).toEqual(['read', 'look for harbour', 'read ended', 'run ended']);   // open for review: asked at once, once
  });

  test('a read that ends the interview asks for the design when it saves the brief if the brief is open for review, once', async () => {
    const { seen, create } = readWith({ drafting: false, open: true, read: async (_seen, o) => { o.onSaved?.({ kind: 'done' }); } });
    await create();
    await settle();
    expect(seen).toEqual(['read', 'look for harbour', 'read ended', 'run ended']);
  });

  test('a read that stalls asks when it is over, if the brief is open then, once; one that is not open asks for nothing', async () => {
    const stalled = async () => { throw new Error('Studio took too long writing the brief. Try again.'); };
    const open = readWith({ drafting: false, open: true, read: stalled });
    await open.create();
    await settle();
    expect(open.seen).toEqual(['read', 'run ended', 'look for harbour']);
    const closed = readWith({ drafting: false, open: false, read: stalled });
    await closed.create();
    await settle();
    expect(closed.seen).toEqual(['read', 'run ended']);
  });

  test('a look that cannot be asked for does not fail the read', async () => {
    const { create } = readWith({ drafting: true, open: true, read: async (_seen, o) => { o.onSaved?.(round('pages')); }, prepare: async () => { throw new Error('the queue is down'); } });
    await create();
    await settle();
  });
});

describe('an app’s read asks for the look once: when it saves the brief, else when it is over', () => {
  /** A new app (`POST /projects`) whose read does `read`: it may call `onSaved`, as InterviewService.read does right after it saves the brief. */
  function readWith(read: (seen: string[], opts: { onSaved?: () => void }) => Promise<unknown>) {
    const seen: string[] = [];
    const projects = { create: async () => project, briefOpen: async () => true, get: async () => 'the project' };
    const interview = { read: async (_p: unknown, _emit: unknown, _s: unknown, opts: { onSaved?: () => void }) => { seen.push('read'); await read(seen, opts); seen.push('read ended'); } };
    const jobs = { prepareLook: async (p: { slug: string }) => { seen.push(`look for ${p.slug}`); } };
    const runs = { live: () => null, begin: () => ({ emit: () => undefined, end: () => { seen.push('run ended'); } }) };
    const c = new ProjectsController(projects as never, interview as never, jobs as never, {} as never, {} as never, {} as never, {} as never, {} as never, runs as never);
    (c as unknown as { log: unknown }).log = { warn: () => undefined };
    return { seen, create: () => c.create(user, { line: 'Bookings for six clinics' }) };
  }
  const settle = () => new Promise((r) => setTimeout(r, 5));

  test('a read that delivers asks for the look the moment it saves the brief (the round is shown while it is made), and not again when it ends', async () => {
    const { seen, create } = readWith(async (seen, opts) => { seen.push('saved'); opts.onSaved?.(); await settle(); seen.push('round kept'); });
    await create();
    await settle();
    expect(seen).toEqual(['read', 'saved', 'look for harbour', 'round kept', 'read ended', 'run ended']);
  });

  test('a read that stalls asks for the look when it is over, once', async () => {
    const { seen, create } = readWith(async () => { throw new Error('Studio took too long writing the brief. Try again.'); });
    await create();
    await settle();
    expect(seen).toEqual(['read', 'run ended', 'look for harbour']);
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

describe('another look before Approve', () => {
  /** Harbour's finished brief with a look made for it, as the LOOK job leaves it (the demo rows are not what this is about). */
  const made = (): Brief => {
    const b = briefSchema.parse(BRIEFS.harbour);
    return briefSchema.parse({ ...b, look: { key: lookKey(b), theme: {}, design: {}, tokens: {}, direction: { seed: {}, seedIds: {}, summary: 'Salt and slate', source: { kind: 'new', text: '' } } } });
  };
  const changed = (b: Brief, f: (x: Brief) => void) => { const x = structuredClone(b); f(x); return x; };
  type Job = { kind: string; status: string; prompt?: string | null };

  /** A service over hand-made rows: the busy checks honour the kind, the prompt and the statuses asked for, as the database does. */
  function service(data: Brief, opts: { jobs?: Job[]; approved?: boolean; kind?: 'APP' | 'SITE' } = {}) {
    const jobs = opts.jobs ?? [];
    const created: { data: { kind: string; briefVersion: number; prompt: string | null } }[] = [];
    const prisma = {
      buildJob: {
        count: async () => jobs.length,
        findFirst: async ({ where }: { where: { kind?: string; prompt?: string; status?: { in: string[] } } }) => (where.status
          ? jobs.find((j) => where.status!.in.includes(j.status) && (!where.kind || j.kind === where.kind) && (where.prompt === undefined || j.prompt === where.prompt)) ?? null
          : null),
        create: async (a: { data: { kind: string; briefVersion: number; prompt: string | null } }) => {
          created.push(a);
          return { id: 'j9', number: 4, status: 'QUEUED', phase: 'queued', createdAt: new Date(), costUsd: 0, turns: 0, billing: 'api-key', ...a.data };
        },
      },
    };
    const project = { id: 'p1', slug: 'harbourtest', kind: opts.kind ?? 'APP', archived: false, ownerId: 'u1' };
    const projects = {
      find: async () => project,
      latestBrief: async () => ({ version: 2, data, approvedAt: opts.approved ? new Date() : null }),
      briefData: (r: { data: unknown }) => briefSchema.parse(r.data),
    };
    const svc = new JobsService(prisma as never, projects as never, {} as never, {} as never, { forJob: () => [] } as never);
    return { svc, created, anotherLook: () => svc.anotherLook(user, 'harbourtest'), approve: () => svc.approve(user, 'harbourtest') };
  }
  const refused = async (run: () => Promise<unknown>) => run().then(() => null, (e) => (e instanceof BadRequestException ? e.message : Promise.reject(e)));

  test('a look that fits an open brief queues one LOOK job marked as another, for the newest version, and answers it', async () => {
    const { anotherLook, created } = service(made());
    const job = await anotherLook();
    expect(created.map((c) => [c.data.kind, c.data.briefVersion, c.data.prompt])).toEqual([['LOOK', 2, LOOK_REQUEST]]);
    expect([job.kind, job.prompt, job.status]).toEqual(['LOOK', LOOK_REQUEST, 'QUEUED']);
  });

  test('demo rows that do not fit make no difference to asking: it is only about the look', async () => {
    const stale = changed(made(), (x) => { x.demo.volume = 'large'; });
    const { anotherLook, created } = service(stale);
    await anotherLook();
    expect(created).toHaveLength(1);
  });

  test('it is refused in words, and queues nothing: an approved brief, one not open for review, a job in the way, a look that is not there or not this brief\'s', async () => {
    const cases: [string, Brief, Parameters<typeof service>[1], RegExp][] = [
      ['approved', made(), { approved: true }, /approved/],
      ['not open for review', briefSchema.parse({ app: { name: 'Harbour', oneLiner: 'Clinics' }, design: {}, demo: {}, look: made().look }), {}, /isn’t ready to review/],
      ['a look being made', made(), { jobs: [{ kind: 'LOOK', status: 'RUNNING' }] }, /already being made/],
      ['a look waiting to start', made(), { jobs: [{ kind: 'LOOK', status: 'QUEUED' }] }, /already being made/],
      ['the first look being made', { ...made(), look: undefined } as Brief, { jobs: [{ kind: 'LOOK', status: 'RUNNING' }] }, /already being made/],
      ['a run going on', made(), { jobs: [{ kind: 'SPEC', status: 'RUNNING' }] }, /run that is going on/],
      ['no look yet', { ...made(), look: undefined } as Brief, {}, /no look to change/],
      ['a look made for an earlier brief', changed(made(), (x) => { x.app.name = 'Harbour & Keel'; }), {}, /no look to change/],
    ];
    for (const [name, data, opts, said] of cases) {
      const { anotherLook, created } = service(data, opts);
      const why = await refused(anotherLook);
      expect(why, name).toMatch(said);
      expect(created, name).toEqual([]);
    }
  });

  test('a website goes the same way: its own design is what is asked for, and its own sentence says there is none', async () => {
    const { svc } = service(made(), { kind: 'SITE' });
    const seen: unknown[] = [];
    svc.prepareLook = (async (_p: unknown, o: unknown) => { seen.push(o); return null; }) as never;
    expect(await refused(() => svc.anotherLook(user, 'harbourtest'))).toMatch(/no design to change/);
    expect(seen).toEqual([{ another: true }]);
  });

  test('Approve waits while the look asked for is being made (the Spec would use the old one), and not for any other look', async () => {
    for (const status of ['QUEUED', 'RUNNING']) {
      const { approve, created } = service(made(), { jobs: [{ kind: 'LOOK', status, prompt: LOOK_REQUEST }] });
      expect(await refused(approve), status).toMatch(/Another look is being made/);
      expect(created).toEqual([]);
    }
    // the look made for the brief itself never holds Approve up (the Spec follows it by itself): it gets past this check, and meets the next
    const plain = service(made(), { jobs: [{ kind: 'LOOK', status: 'RUNNING', prompt: null }] });
    const rest = await refused(plain.approve).catch((e) => String(e));
    expect(rest ?? '').not.toMatch(/Another look/);
  });
});
