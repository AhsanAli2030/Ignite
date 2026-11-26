import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { JobsService } from '../src/studio/jobs/jobs.service';
import { SiteRun, SiteWorker } from '../src/studio/site/site-worker';

/**
 * No plan gate. A plan (a SPEC job) that passes and was not approved with its Brief is approved by the worker and its Build queued
 * (`JobsService.buildAfterPlan`, the code of Approve spec); the one run, a failed plan, a look and a read site never get a second build;
 * a refusal leaves the plan at "Plan ready" with its reason in the log. Hand-made fakes: a list of job rows for the database, no Nest.
 */
type Job = { id: string; projectId: string; number: number; kind: string; status: string; briefVersion: number; approvedAt: Date | null; ref: string | null; prompt: string | null; [k: string]: unknown };
const row = (o: Partial<Job> & Pick<Job, 'id' | 'number' | 'kind' | 'status'>): Job => ({
  projectId: 'p1', briefVersion: 1, approvedAt: null, ref: null, prompt: null,
  createdAt: new Date(), costUsd: 0, turns: 0, billing: 'subscription', assets: null, notes: null, target: null, ...o,
});
const spec = (o: Partial<Job> = {}) => row({ id: 'spec1', number: 1, kind: 'SPEC', status: 'PASSED', ...o });

const has = (j: Job, where: Record<string, unknown> = {}) => Object.entries(where).every(([k, v]) => {
  if (v && typeof v === 'object') {
    const w = v as { in?: unknown[]; not?: unknown };
    return w.in ? w.in.includes(j[k]) : w.not !== undefined ? j[k] !== w.not : true;
  }
  return j[k] === v;
});

function setup(rows: Job[], opts: { kind?: 'APP' | 'SITE'; archived?: boolean; brief?: number; noPorts?: boolean } = {}) {
  const project = { id: 'p1', slug: 'harbour', kind: opts.kind ?? 'APP', archived: !!opts.archived };
  const prisma = {
    buildJob: {
      findUnique: async ({ where }: { where: { id: string } }) => { const j = rows.find((r) => r.id === where.id); return j ? { ...j, project } : null; },
      count: async ({ where }: { where: Record<string, unknown> }) => rows.filter((j) => has(j, where)).length,
      // (a copy, as a database gives one: the code compares a row with what it was before it was updated)
      findFirst: async ({ where }: { where: Record<string, unknown> }) => { const j = rows.filter((r) => has(r, where)).sort((a, b) => b.number - a.number)[0]; return j ? { ...j } : null; },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Job> }) => ({ ...Object.assign(rows.find((r) => r.id === where.id)!, data) }),
    },
    project: { findUnique: async () => ({ kind: project.kind }) },
  };
  const projects = { find: async () => project, latestBrief: async () => ({ version: opts.brief ?? 1 }), touch: async () => undefined };
  const svc = new JobsService(prisma as never, projects as never, {} as never, {} as never, { forJob: () => [] } as never);
  const queued: unknown[][] = [];
  // the queue picks free ports from the pool (it asks the machine which are in use): here it only says what was asked of it
  (svc as unknown as { queue: unknown }).queue = async (...args: unknown[]) => {
    if (opts.noPorts) throw new Error('No free ports left for a preview');
    queued.push(args);
    const job = row({ id: 'build1', number: 9, kind: 'BUILD', status: 'QUEUED', briefVersion: args[1] as number });
    rows.push(job);
    return job;
  };
  const warns: string[] = [];
  (svc as unknown as { log: unknown }).log = { warn: (m: string) => warns.push(m) };
  return { svc, rows, queued, warns };
}

const KEYS = ['STUDIO_THROUGH', 'STUDIO_SITE_THROUGH'] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => { for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; } });
afterEach(() => { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

describe('a passed plan builds by itself', () => {
  test('an app Brief without a skeleton: the plan is approved and its Build queued for its Brief version', async () => {
    const { svc, rows, queued, warns } = setup([spec({ briefVersion: 3 })], { brief: 3 });
    await svc.buildAfterPlan('spec1');
    expect(rows[0].approvedAt).toBeInstanceOf(Date);
    expect(queued).toEqual([['p1', 3, 'BUILD']]);
    expect(warns).toEqual([]);
  });

  test('a plan changed in words is built too', async () => {
    const { svc, rows, queued } = setup([spec({ prompt: 'Add a page for refunds' })]);
    await svc.buildAfterPlan('spec1');
    expect(rows[0].approvedAt).toBeInstanceOf(Date);
    expect(queued).toHaveLength(1);
  });

  test('a website’s plan that did not run through is built too', async () => {
    const { svc, queued } = setup([spec()], { kind: 'SITE' });
    await svc.buildAfterPlan('spec1');
    expect(queued).toEqual([['p1', 1, 'BUILD']]);
  });

  test('the one run: a plan approved with its Brief that has its Build beside it gets no second build', async () => {
    const { svc, rows, queued, warns } = setup([spec({ approvedAt: new Date(0) }), row({ id: 'b0', number: 2, kind: 'BUILD', status: 'RUNNING', ref: 'spec1' })]);
    await svc.buildAfterPlan('spec1');
    expect(queued).toEqual([]);
    expect(rows[0].approvedAt).toEqual(new Date(0));
    expect(warns).toEqual([]);   // not a refusal: there is nothing to do
  });

  test('the one run whose Build could not be made beside it (no companion row): the plan is built as it is, still approved', async () => {
    const { svc, rows, queued } = setup([spec({ approvedAt: new Date(0) })]);
    await svc.buildAfterPlan('spec1');
    expect(queued).toHaveLength(1);
    expect(rows[0].approvedAt).toEqual(new Date(0));
  });

  test('STUDIO_THROUGH=off keeps an app’s wait, and STUDIO_SITE_THROUGH=off a website’s, each only for its own', async () => {
    process.env.STUDIO_THROUGH = 'off';
    const app = setup([spec()]);
    await app.svc.buildAfterPlan('spec1');
    expect([app.queued, app.rows[0].approvedAt, app.warns]).toEqual([[], null, []]);
    const site = setup([spec()], { kind: 'SITE' });
    await site.svc.buildAfterPlan('spec1');
    expect(site.queued).toHaveLength(1);   // the app's flag is not the website's

    delete process.env.STUDIO_THROUGH;
    process.env.STUDIO_SITE_THROUGH = 'OFF';
    const site2 = setup([spec()], { kind: 'SITE' });
    await site2.svc.buildAfterPlan('spec1');
    expect([site2.queued, site2.rows[0].approvedAt]).toEqual([[], null]);
    const app2 = setup([spec()]);
    await app2.svc.buildAfterPlan('spec1');
    expect(app2.queued).toHaveLength(1);
  });

  test('a plan that failed or was stopped never builds, and neither does a look, a read site, a build or a change', async () => {
    for (const status of ['FAILED', 'CANCELLED', 'RUNNING']) {
      const { svc, queued } = setup([spec({ status })]);
      await svc.buildAfterPlan('spec1');
      expect([status, queued]).toEqual([status, []]);
    }
    for (const kind of ['LOOK', 'EXPLORE', 'BUILD', 'CHANGE']) {
      const { svc, queued, rows } = setup([spec({ id: 'other', kind, status: 'PASSED' })]);
      await svc.buildAfterPlan('other');
      expect([kind, queued, rows[0].approvedAt]).toEqual([kind, [], null]);
    }
  });

  test('a job that is not there is no error', async () => {
    const { svc, queued, warns } = setup([]);
    await svc.buildAfterPlan('nope');
    expect([queued, warns]).toEqual([[], []]);
  });
});

describe('a refusal leaves the plan at "Plan ready"', () => {
  const refused = async (rows: Job[], opts: Parameters<typeof setup>[1], why: RegExp) => {
    const s = setup(rows, opts);
    await s.svc.buildAfterPlan('spec1');   // never throws
    expect(s.queued).toEqual([]);
    expect(s.rows.find((r) => r.id === 'spec1')!.approvedAt).toBeNull();
    expect(s.warns).toHaveLength(1);
    expect(s.warns[0]).toMatch(why);
    expect(s.warns[0]).toContain('harbour');
    return s;
  };

  test('an archived project', () => refused([spec()], { archived: true }, /archived/));
  test('something else still running', () => refused([spec(), row({ id: 'c1', number: 2, kind: 'CHANGE', status: 'RUNNING' })], {}, /still running/));
  test('a newer plan after this one', () => refused([spec(), spec({ id: 'spec2', number: 2 })], {}, /newer plan/));
  test('a Brief that changed after the plan was made', () => refused([spec({ briefVersion: 1 })], { brief: 2 }, /brief changed/));

  test('a build that could not be queued (no free ports) takes its approval back, so the plan is as it was', async () => {
    await refused([spec()], { noPorts: true }, /No free ports/);
  });

  test('the look being made is no reason to wait', async () => {
    const { svc, queued } = setup([spec(), row({ id: 'l1', number: 2, kind: 'LOOK', status: 'RUNNING' })]);
    await svc.buildAfterPlan('spec1');
    expect(queued).toHaveLength(1);
  });
});

describe('Approve spec, the route, still works for a plan that waited', () => {
  const user = { id: 'u1', role: 'USER' } as never;

  test('it approves the waiting plan and queues its Build, whatever the flag says', async () => {
    process.env.STUDIO_THROUGH = 'off';
    const { svc, rows, queued } = setup([spec()]);
    const r = await svc.approveSpec(user, 'harbour');
    expect(rows[0].approvedAt).toBeInstanceOf(Date);
    expect(queued).toEqual([['p1', 1, 'BUILD']]);
    expect(r.spec.approvedAt).not.toBeNull();
    expect(r.job.kind).toBe('BUILD');
  });

  test('it still says so when a plan is already built, and when it has not passed', async () => {
    const built = setup([spec({ approvedAt: new Date(0) }), row({ id: 'b0', number: 2, kind: 'BUILD', status: 'PASSED', ref: 'spec1' })]);
    expect(await built.svc.approveSpec(user, 'harbour').catch((e: Error) => e.message)).toMatch(/already built/);
    const failed = setup([spec({ status: 'FAILED' })]);
    expect(await failed.svc.approveSpec(user, 'harbour').catch((e: Error) => e.message)).toMatch(/pass its checks/);
  });

  test('an archived project is 409 on the route as before', async () => {
    const { svc } = setup([spec()], { archived: true });
    const e = await svc.approveSpec(user, 'harbour').catch((x: Error & { getStatus(): number }) => x);
    expect((e as { getStatus(): number }).getStatus()).toBe(409);
  });
});

describe('a website’s worker asks for the build when its plan passes', () => {
  const limits = { turns: 120, costUsd: 12, minutes: 45, gateRounds: 3, review: false };
  const log: string[] = [];
  const worker = () => Object.assign(new SiteWorker(
    {} as never,
    { emit: async () => undefined, finish: async (_id: string, status: string) => { log.push(`finish ${status}`); }, buildAfterPlan: async (id: string) => { log.push(`buildAfterPlan ${id}`); } } as never,
    {} as never,
    { clearPending: () => undefined } as never,
    {} as never,
    { lookEnv: async () => ({}) } as never,
  ), { log: { error: () => undefined, warn: () => undefined } }) as unknown as { guarded: (r: SiteRun, body: () => Promise<{ summary: string }>) => Promise<void> };
  const run = (kind: 'SPEC' | 'BUILD' | 'CHANGE' | 'LOOK' | 'EXPLORE') => new SiteRun('job1', 'p1', 'site1', {} as never, 5999, limits, kind, 1, null, null, null);
  const auth = process.env.STUDIO_CLAUDE_AUTH;
  beforeEach(() => { log.length = 0; process.env.STUDIO_CLAUDE_AUTH = 'subscription'; });
  afterEach(() => { if (auth === undefined) delete process.env.STUDIO_CLAUDE_AUTH; else process.env.STUDIO_CLAUDE_AUTH = auth; });

  test('after the plan is settled as passed, and for a plan only', async () => {
    await worker().guarded(run('SPEC'), async () => ({ summary: 'ok' }));
    expect(log).toEqual(['finish PASSED', 'buildAfterPlan job1']);
    for (const kind of ['BUILD', 'CHANGE', 'LOOK', 'EXPLORE'] as const) {
      log.length = 0;
      await worker().guarded(run(kind), async () => ({ summary: 'ok' }));
      expect(log.some((l) => l.startsWith('buildAfterPlan'))).toBe(false);
    }
  });

  test('a plan that fails asks for nothing', async () => {
    await worker().guarded(run('SPEC'), async () => { throw new Error('the plan broke'); });
    expect(log).toEqual(['finish FAILED']);
  });
});
