import { beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { InterviewError, interviewErrorEvent } from '../src/studio/interview-error';
import { briefSchema, emptyBrief, emptySiteBrief, type InterviewEvent } from '../src/studio/shared';

/**
 * An edit the person wrote into the brief (`InterviewService.edit`, and the website's): it runs the interviewer in `--mode edit`,
 * relays its patches, saves them through writeBrief and ends with `edit.done`. It is not an answer: no message is made. On plain
 * inputs: a hand-made prisma, and the spawn stubbed with what the interviewer prints (the interviewer itself needs Claude).
 */
const src = (f: string) => path.resolve(import.meta.dir, '../src/studio', f);

/** What the stubbed interviewer prints, and what it was started with. */
const run = { lines: [] as object[], started: [] as { args: string[]; input: Record<string, unknown> }[], problem: null as string | null, hang: false };

let InterviewService: typeof import('../src/studio/interview.service').InterviewService;
let SiteInterviewService: typeof import('../src/studio/site/site-interview.service').SiteInterviewService;
let ProjectsService: typeof import('../src/studio/projects.service').ProjectsService;
let SiteService: typeof import('../src/studio/site/site.service').SiteService;

beforeAll(async () => {
  Logger.overrideLogger(false);   // the services log what they do; a test's output is only its results
  const proc = await import(src('proc'));
  const paths = await import(src('paths'));
  mock.module(src('proc'), () => ({
    ...proc,
    killGroup: async () => undefined,
    spawnGroup: (_cmd: string, args: string[], opts: { onLine?: (l: string) => void }) => {
      run.started.push({ args, input: JSON.parse(readFileSync(args[args.indexOf('--input') + 1], 'utf8')) });   // the file is gone when the run ends
      for (const l of run.lines) opts.onLine?.(JSON.stringify(l));
      return { child: { pid: 1 }, done: Promise.resolve(0) };
    },
  }));
  mock.module(src('paths'), () => ({ ...paths, claudeProblem: () => run.problem }));
  ({ InterviewService } = await import('../src/studio/interview.service'));
  ({ SiteInterviewService } = await import('../src/studio/site/site-interview.service'));
  ({ ProjectsService } = await import('../src/studio/projects.service'));
  ({ SiteService } = await import('../src/studio/site/site.service'));
});

const now = new Date('2026-11-07T10:00:00Z');
const msg = (role: 'STUDIO' | 'PERSON', text: string, i: number) => ({ id: `m${i}`, projectId: 'p1', role, text, dimension: role === 'STUDIO' ? 'rules' : null, suggestions: [], createdAt: new Date(now.getTime() + i) });
const rule = (text: string) => ({ text, kind: 'validation' as const });

/** A project's rows and its one brief row; `prisma` honours `rev` as the database does. `created`: every message written (there should be none). */
function world(kind: 'APP' | 'SITE', rows: ReturnType<typeof msg>[], data: unknown) {
  const w = {
    rows, created: [] as unknown[], usage: [] as { label: string }[], projectUpdates: [] as unknown[],
    brief: { id: 'b1', projectId: 'p1', version: 1, data, coverage: 0, rev: 0, approvedAt: null as Date | null, createdAt: now },
  };
  const prisma = {
    message: { findMany: async () => w.rows, create: async (a: unknown) => { w.created.push(a); return msg('STUDIO', 'never', 99); } },
    brief: {
      findFirst: async () => structuredClone(w.brief),
      updateMany: async ({ where, data: d }: { where: { id: string; rev: number }; data: { data: unknown; coverage: number } }) => {
        if (where.rev !== w.brief.rev) return { count: 0 };
        Object.assign(w.brief, { data: d.data, coverage: d.coverage, rev: w.brief.rev + 1 });
        return { count: 1 };
      },
    },
    project: { update: async (a: unknown) => { w.projectUpdates.push(a); } },
  };
  const usage = { record: async (a: { label: string }) => { w.usage.push(a); } };
  const projects = new ProjectsService(prisma as never, {} as never, usage as never);
  const sites = new SiteService(prisma as never, projects);
  const project = { id: 'p1', slug: kind === 'APP' ? 'editapp' : 'editsite', name: 'P', oneLiner: 'one line', kind } as never;
  const svc = () => (kind === 'APP' ? new InterviewService(prisma as never, projects, usage as never) : new SiteInterviewService(prisma as never, projects, sites, usage as never));
  return Object.assign(w, { project, svc });
}

const events = () => { const got: InterviewEvent[] = []; return { got, emit: (e: InterviewEvent) => { got.push(e); } }; };
const asked = [msg('PERSON', 'Bookings for six clinics', 0), msg('STUDIO', 'Who uses it?', 1), msg('PERSON', 'Front desk and physios', 2), msg('STUDIO', 'What must never happen?', 3)];

beforeEach(() => { run.lines = []; run.started = []; run.problem = null; });

describe('InterviewService.edit', () => {
  const brief = () => ({ ...emptyBrief(), rules: [rule('A'), rule('B')] });
  const setC = { type: 'brief.patch', path: 'rules.-', value: rule('C') };
  const takeOutA = { type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'A' };

  test('runs the interviewer in edit mode with the words and the open question, relays what it records and ends with edit.done', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, takeOutA, { type: 'coverage', total: 12, byDimension: {}, weakest: null }, { type: 'usage', turns: 2, costUsd: 0.01, spend: [] }];
    const { got, emit } = events();
    await w.svc().edit(w.project, 'C is a rule too', emit);
    expect(run.started).toHaveLength(1);
    expect(run.started[0].args).toContain('--mode');
    expect(run.started[0].args[run.started[0].args.indexOf('--mode') + 1]).toBe('edit');
    expect(run.started[0].input).toMatchObject({ edit: 'C is a rule too', open: 'What must never happen?', version: 1 });
    expect((run.started[0].input.transcript as unknown[])).toHaveLength(4);   // the whole conversation, none of it changed
    expect(got.map((e) => e.type)).toEqual(['brief.patch', 'brief.patch', 'coverage', 'edit.done']);
    expect(got[1]).toEqual({ type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'A' });   // a removal is relayed as one
    expect(got[3]).toEqual({ type: 'edit.done', applied: 2 });
  });

  test('is not an answer: no message of any kind is created, and the conversation is read as it was', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC];
    await w.svc().edit(w.project, 'C is a rule too', events().emit);
    expect(w.created).toEqual([]);
  });

  test('saves the patches through writeBrief: set and removal both land, once, and the brief’s rev moves by one', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, takeOutA];
    await w.svc().edit(w.project, 'C is a rule too, take out A', events().emit);
    expect(briefSchema.parse(w.brief.data).rules.map((r) => r.text)).toEqual(['B', 'C']);
    expect(w.brief.rev).toBe(1);
    expect(w.projectUpdates).toHaveLength(1);
  });

  test('the usage is recorded as a brief edit', async () => {
    const w = world('APP', asked, brief());
    run.lines = [{ type: 'usage', turns: 2, costUsd: 0.01, spend: [{ model: 'm', inputTokens: 1, outputTokens: 1 }] }];
    await w.svc().edit(w.project, 'x', events().emit);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.usage.map((u) => u.label)).toEqual(['Interview · brief edit']);
  });

  test('the open question is null when the person spoke last (nothing is waiting)', async () => {
    const w = world('APP', [...asked, msg('PERSON', 'Never double book', 4)], brief());
    await w.svc().edit(w.project, 'x', events().emit);
    expect(run.started[0].input.open).toBeNull();
  });

  test('words that decide nothing: edit.done with 0 applied, nothing written', async () => {
    const w = world('APP', asked, brief());
    const { got, emit } = events();
    await w.svc().edit(w.project, 'hm', emit);
    expect(got).toEqual([{ type: 'edit.done', applied: 0 }]);
    expect(w.brief.rev).toBe(0);
  });

  test('a run that failed with nothing recorded is an error, not a quiet edit.done', async () => {
    const w = world('APP', asked, brief());
    run.lines = [{ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' }];
    const { got, emit } = events();
    const err = await w.svc().edit(w.project, 'x', emit).catch((e) => e);
    expect(err).toBeInstanceOf(InterviewError);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'The interviewer stopped before it read the change. Try the change again.' });
    expect(got.some((e) => e.type === 'edit.done')).toBe(false);
  });

  test('a run that failed after it recorded something keeps what it recorded', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, { type: 'error', message: 'late' }];
    const { got, emit } = events();
    await w.svc().edit(w.project, 'x', emit);
    expect(got.at(-1)).toEqual({ type: 'edit.done', applied: 1 });
    expect(briefSchema.parse(w.brief.data).rules).toHaveLength(3);
  });

  test('patches the brief will not take (a removal of words that are gone) are the unsaved error, and nothing is half saved', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC, { type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'Words nobody wrote' }];
    const { got, emit } = events();
    const err = await w.svc().edit(w.project, 'x', emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Studio couldn’t save that to the brief.', code: 'unsaved' });
    expect(got.some((e) => e.type === 'edit.done')).toBe(false);
    expect(briefSchema.parse(w.brief.data).rules.map((r) => r.text)).toEqual(['A', 'B']);
  });

  test('Claude not available: the sentence, and nothing is run', async () => {
    const w = world('APP', asked, brief());
    run.problem = 'Claude Code isn’t signed in on this machine.';
    const err = await w.svc().edit(w.project, 'x', events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'Claude Code isn’t signed in on this machine.' });
    expect(run.started).toEqual([]);
  });

  test('a signal that is already aborted ends it as cancelled, saving nothing', async () => {
    const w = world('APP', asked, brief());
    run.lines = [setC];
    const ctrl = new AbortController();
    ctrl.abort();
    const err = await w.svc().edit(w.project, 'x', events().emit, ctrl.signal).catch((e) => e);
    expect(err).toBeInstanceOf(InterviewError);
    expect(err.message).toBe('The change was cancelled.');
    expect(w.brief.rev).toBe(0);
  });
});

describe('SiteInterviewService.edit', () => {
  const brief = () => ({ ...emptySiteBrief(), openQuestions: ['Who pays?', 'When?'] });

  test('the same: edit mode, a set and a removal saved, no message, edit.done', async () => {
    const w = world('SITE', asked, brief());
    run.lines = [{ type: 'brief.patch', path: 'motion.ideas.-', value: 'Sections fade up' }, { type: 'brief.patch', op: 'remove', path: 'openQuestions.0', match: 'Who pays?' }];
    const { got, emit } = events();
    await w.svc().edit(w.project, 'fade the sections up; take out who pays', emit);
    expect(run.started[0].args.slice(-2)).toEqual(['--mode', 'edit']);
    expect(run.started[0].input).toMatchObject({ edit: 'fade the sections up; take out who pays', open: 'What must never happen?' });
    expect(got.map((e) => e.type)).toEqual(['brief.patch', 'brief.patch', 'edit.done']);
    const saved = w.brief.data as { motion: { ideas: string[] }; openQuestions: string[] };
    expect(saved.motion.ideas).toEqual(['Sections fade up']);
    expect(saved.openQuestions).toEqual(['When?']);
    expect(w.created).toEqual([]);
  });

  test('a run that recorded nothing and failed is an error', async () => {
    const w = world('SITE', asked, brief());
    run.lines = [{ type: 'error', message: 'nope' }];
    const err = await w.svc().edit(w.project, 'x', events().emit).catch((e) => e);
    expect(interviewErrorEvent(err)).toEqual({ type: 'error', message: 'nope' });
  });
});
