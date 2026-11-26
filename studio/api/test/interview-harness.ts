import { mock } from 'bun:test';
import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Prisma } from '../src/prisma/client';
import { InterviewRuns } from '../src/studio/interview-runs';
import type { InterviewEvent } from '../src/studio/shared';

/**
 * What the interview service tests share (interview-turn.test.ts, interview-edit.test.ts): a hand-made prisma, and the spawn stubbed with
 * what the interviewer prints (the interviewer itself needs Claude). Not a test file. `install()` first, in `beforeAll`: it replaces the
 * spawn and Claude's availability before the services are loaded; Bun does not undo a module mock between files, and no other API test
 * spawns anything. `run.lines` is what every run prints; `run.script`, when set, is what each run prints in turn (an app's read tries twice).
 */
const src = (f: string) => path.resolve(import.meta.dir, '../src/studio', f);

/** What the stubbed interviewer prints, and what it was started with. `hang`: it never ends until it is stopped (a run that takes too long). */
export const run = { lines: [] as object[], script: null as object[][] | null, started: [] as { args: string[]; input: Record<string, unknown>; env?: NodeJS.ProcessEnv }[], chosen: {} as NodeJS.ProcessEnv, problem: null as string | null, hang: false, release: undefined as (() => void) | undefined, feeds: [] as ((l: object) => void)[], killed: 0 };
export const reset = () => Object.assign(run, { lines: [], script: null, started: [], chosen: {}, problem: null, hang: false, release: undefined, feeds: [], killed: 0 });

let InterviewService: typeof import('../src/studio/interview.service').InterviewService;
let ProjectsService: typeof import('../src/studio/projects.service').ProjectsService;
let SiteService: typeof import('../src/studio/site/site.service').SiteService;
let AssetsService: typeof import('../src/studio/assets.service').AssetsService;

export async function install() {
  Logger.overrideLogger(false);   // the services log what they do; a test's output is only its results
  const proc = await import(src('proc'));
  const paths = await import(src('paths'));
  paths.dotenv.file = path.join(tmpdir(), 'studio-no-such-env');   // the real check below reads no .env of the machine's
  const realProblem = paths.claudeProblem;   // taken before the mock: the module's own binding is the mock afterwards
  mock.module(src('proc'), () => ({
    ...proc,
    killGroup: async () => { run.killed++; run.release?.(); },
    spawnGroup: (_cmd: string, args: string[], opts: { onLine?: (l: string) => void; env?: NodeJS.ProcessEnv }) => {
      run.started.push({ args, input: JSON.parse(readFileSync(args[args.indexOf('--input') + 1], 'utf8')), env: opts.env });   // the file is gone when the run ends
      run.feeds.push((l) => opts.onLine?.(JSON.stringify(l)));   // a line the run prints later: run.feeds[n](line) for the nth run
      for (const l of run.script ? run.script[run.started.length - 1] ?? [] : run.lines) opts.onLine?.(JSON.stringify(l));
      return { child: { pid: 1 }, done: run.hang ? new Promise<number>((done) => { run.release = () => done(143); }) : Promise.resolve(0) };
    },
  }));
  mock.module(src('paths'), () => ({ ...paths, claudeProblem: (forInterview?: boolean) => run.problem ?? realProblem(forInterview) }));   // the real check unless a test says what is wrong
  ({ InterviewService } = await import('../src/studio/interview.service'));
  ({ ProjectsService } = await import('../src/studio/projects.service'));
  ({ SiteService } = await import('../src/studio/site/site.service'));
  ({ AssetsService } = await import('../src/studio/assets.service'));
}

const now = new Date('2026-11-07T10:00:00Z');
/** The email of the project's owner, as the hand-made prisma has it. */
export const OWNER_EMAIL = 'owner@bakery.test';
/** A message row; `form`: an app interview's form on it (null for none). */
export const msg = (role: 'STUDIO' | 'PERSON', text: string, i: number, dimension: string | null = role === 'STUDIO' ? 'rules' : null, form: unknown = null) => ({ id: `m${i}`, projectId: 'p1', role, text, dimension, suggestions: [] as string[], label: null as string | null, about: null as string | null, effects: null as unknown, lead: null as unknown, details: null as unknown, control: null as unknown, focus: null as string | null, form, createdAt: new Date(now.getTime() + i) });
export const rule = (text: string) => ({ text, kind: 'validation' as const });

/** A project's rows and its one brief row; `prisma` honours `rev` as the database does. `created`: every message written. */
export function world(kind: 'APP' | 'SITE', rows: ReturnType<typeof msg>[], data: unknown) {
  const w = {
    rows, created: [] as { role: string; text: string; dimension?: string | null; suggestions?: string[]; label?: string | null; about?: string | null; lead?: unknown; details?: unknown; control?: unknown; focus?: string; form?: unknown }[], usage: [] as { label: string }[], projectUpdates: [] as unknown[],
    /** What was written to a message after it was made: its effects, by message id (null: cleared). */
    effects: {} as Record<string, unknown>,
    /** The database refuses to store a question's effects (clearing them still works). */
    failStoring: false,
    brief: { id: 'b1', projectId: 'p1', version: 1, data, coverage: 0, rev: 0, approvedAt: null as Date | null, createdAt: now },
  };
  const prisma = {
    message: {
      findMany: async () => w.rows,
      create: async ({ data: d }: { data: { role: 'STUDIO' | 'PERSON'; text: string; dimension?: string | null; suggestions?: string[]; label?: string | null; about?: string | null; lead?: unknown; details?: unknown; control?: unknown; focus?: string; form?: unknown } }) => { w.created.push({ role: d.role, text: d.text, dimension: d.dimension, suggestions: d.suggestions, label: d.label, about: d.about, lead: d.lead, details: d.details, control: d.control, focus: d.focus, form: d.form }); return { ...msg(d.role, d.text, 98 + w.created.length, d.dimension ?? null, d.form ?? null), suggestions: d.suggestions ?? [], label: d.label ?? null, about: d.about ?? null, control: d.control ?? null, focus: d.focus ?? null }; },
      update: async ({ where, data: d }: { where: { id: string }; data: { effects: unknown } }) => { if (w.failStoring && d.effects !== Prisma.DbNull) throw new Error('the database is not there'); w.effects[where.id] = d.effects === Prisma.DbNull ? null : d.effects; },
    },
    brief: {
      findFirst: async () => structuredClone(w.brief),
      updateMany: async ({ where, data: d }: { where: { id: string; rev: number }; data: { data: unknown; coverage: number } }) => {
        if (where.rev !== w.brief.rev) return { count: 0 };
        Object.assign(w.brief, { data: d.data, coverage: d.coverage, rev: w.brief.rev + 1 });
        return { count: 1 };
      },
    },
    project: { update: async (a: unknown) => { w.projectUpdates.push(a); } },
    user: { findUnique: async () => ({ email: OWNER_EMAIL }) },   // the owner's email: `SiteService.ownerEmail`, what a website's typed email tab starts with
  };
  const usage = { record: async (a: { label: string }) => { w.usage.push(a); } };
  const settings = { interviewEnv: async () => run.chosen };   // what Settings chose for the interview: a test sets run.chosen
  const projects = new ProjectsService(prisma as never, {} as never, usage as never, new InterviewRuns());
  const sites = new SiteService(prisma as never, projects, new AssetsService());
  const project = { id: 'p1', slug: kind === 'APP' ? 'editapp' : 'editsite', name: 'P', oneLiner: 'one line', kind, ownerId: 'u1' } as never;
  /** The service under test; `limitMs` shortens how long a run may take (an edit's and each try of a read). */
  const svc = (limitMs?: number) => {
    const s = new InterviewService(prisma as never, projects, usage as never, settings as never, sites);   // one service for both kinds (`kindOf`); the real SiteService over the same prisma reads and writes a website's brief
    return limitMs ? Object.assign(s, { limitMs, readLimitMs: limitMs }) : s;
  };
  /** The interview service, for a read: the same as `svc()` (kept for the app's tests). */
  const app = (limitMs?: number) => svc(limitMs);
  return Object.assign(w, { project, svc, app, projects });
}

export const events = () => { const got: InterviewEvent[] = []; return { got, emit: (e: InterviewEvent) => { got.push(e); } }; };
export const asked = [msg('PERSON', 'Bookings for six clinics', 0), msg('STUDIO', 'Who uses it?', 1), msg('PERSON', 'Front desk and physios', 2), msg('STUDIO', 'What must never happen?', 3)];
