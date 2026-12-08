import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { currentMachine, machineScope } from '../machine/machine';
import { MachinesService } from '../machine/machines.service';
import { hostname } from 'node:os';
import { copyFileSync, createWriteStream, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { totalmem } from 'node:os';
import path from 'node:path';
import type { Prisma } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AssetsService, assetKeys } from '../assets.service';
import { writeBriefRow } from '../brief-write';
import { seededLogins } from '../logins';
import { BUILDER_ENTRY, CRAWL, FORMS_WALK, PAGES_ENTRY, REPO, SPECS, SPEC_ENTRY, buildSkipEnv, claudeChildEnv, claudeProblem, jobDir, playwrightEntry } from '../paths';
import { PreviewService, previewUrl } from '../preview.service';
import { killGroup, listening, spawnGroup, type Running } from '../proc';
import { SettingsService, type Limits } from '../settings.service';
import { snapshotSpec, versionAtEnd } from '../spec-versions';
import {
  LOOK_REQUEST, briefSchema, cleanLead, cleanReason, cleanSay, cleanSpecTitle, coverage, demoKey, lookKey,
  type Brief, type JobEvent, type LiveJobEvent, type ModelSpend, type Note, type PhaseKey, type StopKind, type Target, type TokenTotals,
} from '../shared';
import { SiteRun, SiteWorker } from '../site/site-worker';
import { pointedLabel, storedNotes, targetArgs, withSources } from '../target';
import { UsageService } from '../usage.service';
import { JobsService, throughOn } from './jobs.service';
import { fromExit, readStop, resumeInfo, stopInfo, stopReason, stopSummary, type Stop } from './stop-reason';

/**
 * The environment of the QA crawl: this process's (the crawl needs the shell and the browser's place), with the API credentials blanked.
 * The crawl never calls Claude, and the key reaches only a Claude child that is meant to have it.
 */
export const crawlEnv = (playwright?: string): NodeJS.ProcessEnv => ({
  // in a sandbox it gets only what it reads: Studio's settings and secrets stay on this computer (childEnv adds the basics)
  ...(currentMachine() ? {} : { ...process.env, ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' }),
  ...(playwright ? { EDGE_PLAYWRIGHT: playwright } : {}),
});

/** The pictures a build launched before taking (build-shots.ts `--owed`), taken after its `done`. */
/**
 * Which part of Studio this process is (Phase 3, deploy/aws): `all` (one process does everything, the default), `web`
 * (serves people, runs no builds) or `worker` (takes jobs from the database queue; many can run on other machines).
 */
export const STUDIO_ROLE = (['web', 'worker'].includes(process.env.STUDIO_ROLE ?? '') ? process.env.STUDIO_ROLE : 'all') as 'all' | 'web' | 'worker';
/** This process's name on the jobs it runs. */
export const WORKER_ID = process.env.STUDIO_WORKER_ID || `${hostname()}-${process.pid}`;
/** How often a worker says it is alive, and how long silence means it is gone. */
const BEAT_MS = 15_000;
const GONE_MS = 90_000;

const SHOTS_ENTRY = path.join(path.dirname(PAGES_ENTRY), 'build-shots.ts');
const OWED_SHOTS = 'shots-owed.json';
/** A launch that didn't wait for the compiler (pages-run COMPILE_AFTER): the parts compiled after its `done`, by GENERATOR_ENTRY. */
const COMPILE_AFTER = 'compile-after.json';
const GENERATOR_ENTRY = path.join(path.dirname(PAGES_ENTRY), 'generator.ts');

/**
 * A log file whose every line starts with the time it came (`HH:MM:SS.mmm `): when a builder said what it said, beside the
 * time its events were stored.
 */
function stampedLog(file: string) {
  const out = createWriteStream(file, { flags: 'a' });
  out.on('error', () => undefined);
  const two = (n: number, w = 2) => String(n).padStart(w, '0');
  return {
    line(l: string) {
      const d = new Date();
      out.write(`${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${two(d.getMilliseconds(), 3)} ${l}\n`);
    },
    end: () => out.end(),
  };
}

/** One build in flight. */
class Run {
  cancelled = false;
  /** The app was started while the pages were still written (build.live, or at data.ready before it): it needn't be started again. */
  live = false;
  /** That start (build.live, or data.ready's), while it runs and once it has answered (or not). */
  starting?: Promise<{ ok: boolean; logTail: string }>;
  /** It was started when the Spec this build follows had loaded the data (data.ready), before the pages asked for it. */
  early = false;
  /** The pages asked for the app (build.live): the live window is told where it is (build.app) once it answers. */
  liveAsked = false;
  /** build.app was told. */
  appTold = false;
  /** The address of each page of the build (its `build.page` events, in the plan's order): a page with a [param] has none of its own. */
  pagePaths = new Map<string, string>();
  /** The pages the running app has (its last `build.inapp`), each with when its version there came in (ms): the newest is shown first. */
  inApp = new Map<string, number>();
  reason = '';
  /** Why it was stopped from outside: the person, a limit, a stall. */
  stopKind: StopKind | null = null;
  current?: Running;
  phase: PhaseKey = 'queued';
  sessionId: string | null = null;
  costDone = 0; // cost of finished builder runs; the live run's own cost is added on top
  cost = 0;
  turnsDone = 0;
  turns = 0;
  tokensDone: TokenTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  tokens: TokenTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  fixRounds = 0;
  stderr: string[] = [];
  /** When the job started running (its minute limit counts from here). */
  readonly startedAt = Date.now();
  /** A change's answer to the person (its `reply` event). */
  reply = '';
  /** A spec edit's closing sentence, in the editor's own words (its `spec.say` event). */
  say = '';
  /** A Build that follows its Spec (one run from Approve): the Spec job's folder, where its progress lands. */
  follow: string | null = null;
  constructor(
    readonly id: string, readonly projectId: string, readonly slug: string, readonly brief: Brief, readonly webPort: number, readonly apiPort: number, readonly limits: Limits,
    readonly kind: 'SPEC' | 'BUILD' | 'CHANGE' | 'LOOK' = 'BUILD', readonly prompt: string | null = null,
    /** A build from an approved spec: the data model, workflows and seed stay as approved. */
    readonly frozen = false,
    /** A CHANGE that undoes another: that change's id. */
    readonly ref: string | null = null,
    /** A CHANGE: the path of the page the person was looking at. */
    readonly pagePath: string | null = null,
    /** A CHANGE: the keys of the project's images attached to the request. */
    readonly assets: string[] = [],
    /** A plan edit or a CHANGE: what the person pointed at, and the notes they wrote at parts of the app. */
    readonly target: Target | null = null,
    readonly notes: Note[] = [],
  ) {}
}

const addTokens = (a: TokenTotals, b: Partial<TokenTotals> | undefined): TokenTotals => ({
  input: a.input + (b?.input ?? 0), output: a.output + (b?.output ?? 0), cacheRead: a.cacheRead + (b?.cacheRead ?? 0), cacheWrite: a.cacheWrite + (b?.cacheWrite ?? 0),
});

class BuildStop extends Error {
  /** `said`: what the run's stop.json gave besides its kind: the page it was stuck on and why its fixer said. */
  constructor(message: string, readonly summary?: string, readonly kind: StopKind = 'unresolved', readonly said: Pick<Stop, 'page' | 'reason'> = {}) {
    super(message);
  }
}

const ANSI = /\u001b\[[0-9;]*m/g;
/** A machine with this much memory or less makes room before a build (makeRoom): other apps' idle previews are stopped. */
const LOW_MEMORY = 16 * 1024 ** 3;
/** How long since someone last read a project before its preview counts as idle for that. */
const ROOM_IDLE_MS = 2 * 60_000;
/** What of a live app's website is asked for to know it answers: a small file its dev server serves at once (the live window asks the same). */
const ANSWER_ROUTE = '/favicon.ico';
/** How many of the pages the live window shows first are opened once as it is told where the app is (warmLive). */
const LIVE_WARM = 6;
/** A complex app's main journeys played through its screens after Ready (qa.json's `journeys`). */
type JourneyResult = { passed?: number; failed?: number; failing?: string[]; error?: string; seconds?: number };
/** Builder and spec-runner events stored and relayed as they are (`usage`, `session`, `done` are handled apart). */
const FORWARD = new Set([
  'phase', 'note', 'file', 'gate', 'screenshot', 'error', 'activity', 'lane', 'build.plan', 'build.lead', 'build.design', 'build.page', 'build.shot', 'build.inapp', 'build.agent', 'reply',
  'spec.base', 'spec.plan', 'spec.snapshot', 'spec.roles', 'spec.entity', 'spec.workflow', 'spec.seed', 'spec.issue', 'spec.check', 'spec.look',
  'spec.screens', 'spec.direction', 'spec.title', 'spec.say',
  // the app's database, step by step, as the Spec loads it (the Build plays "Database is being created" from it)
  'spec.db',
  // a change from the Preview: the agent's steps and words, the app catching up, the pictures before and after
  'step', 'say', 'live', 'change.shot',
]);
/** What an agent is writing right now: relayed to the open pages, never stored. */
const LIVE = new Set(['spec.draft', 'spec.thinking', 'build.draft', 'change.thinking']);
/** A Builder run that prints nothing (not even its streaming heartbeat) for this long has stalled. */
const STALL_MS = 12 * 60_000;
/** The page writers' exit code for a change they can't make (no screens plan, or an app the checker already refuses): the Builder makes it. */
const NOT_MINE = 3;
/** How many earlier exchanges of the Preview's chat a change is told (history.json). */
const HISTORY = 8;

/**
 * Runs queued builds (spec §11): the builder (a Claude Agent SDK session) writes the manifest,
 * workflows and seed and passes app:check and app:create; then Studio starts the app on its ports.
 * Once web and API answer, the build is complete and the app stays up as the project's preview.
 * An app that doesn't start goes back to the same session with its log (fix rounds).
 */
@Injectable()
export class WorkerService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Worker');
  private readonly runs = new Map<string, Run | SiteRun>();
  private timer?: NodeJS.Timeout;
  private beat?: NodeJS.Timeout;
  private polling = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly preview: PreviewService,
    private readonly settings: SettingsService,
    private readonly usage: UsageService,
    private readonly sites: SiteWorker,
    private readonly assets: AssetsService,
    private readonly machines: MachinesService,
  ) {}

  /**
   * A job's work, on its project's machine when jobs run in sandboxes (STUDIO_RUNNER=e2b, machine/machines.service.ts): every
   * process it starts runs there. The machine is let go when the work ends, with whether the job passed.
   */
  private async onMachine(slug: string, jobId: string, work: () => Promise<unknown>): Promise<void> {
    const m = await this.machines.acquire(slug, jobId);
    try {
      await (m ? machineScope.run(m, work) : work());
    } finally {
      if (m) {
        const row = await this.prisma.buildJob.findUnique({ where: { id: jobId }, select: { status: true } }).catch(() => null);
        await this.machines.release(slug, { ok: row?.status === 'PASSED' });
      }
    }
  }

  /** Work that outlives its job's own promise (a companion run, the checks after done): holds the job's machine while it runs. */
  private held<T>(slug: string, work: Promise<T>, jobId?: string): Promise<T> {
    if (!currentMachine() || !this.machines.retain(slug, jobId)) return work;
    return work.finally(async () => {
      const row = jobId ? await this.prisma.buildJob.findUnique({ where: { id: jobId }, select: { status: true } }).catch(() => null) : null;
      await this.machines.release(slug, { ok: row?.status === 'PASSED' });
    });
  }

  async onModuleInit() {
    // a website's one-run Build is started by its Plan, beside the queue: it is a run like any other here
    this.sites.onCompanion = (run, done) => { this.runs.set(run.id, run); void this.held(run.slug, done.finally(() => this.runs.delete(run.id)), run.id); };
    this.jobs.onCancel = (id, reason) => this.cancel(id, reason);
    // (a job queued starts now, not up to two seconds later at the next poll: Approve's Plan and Build at once)
    this.jobs.onQueued = () => { setTimeout(() => void this.poll(), 50); };
    // A web process runs no builds: it only serves (and finds the jobs of workers that stopped, below).
    if (STUDIO_ROLE === 'web') {
      this.timer = setInterval(() => void this.closeStale(false), 60_000);
      return;
    }
    await this.closeStale(true);
    this.beat = setInterval(() => void this.heartbeat(), BEAT_MS);
    this.timer = setInterval(() => void this.poll(), 2000);
  }

  /**
   * A build can't survive the process that drove it: close the RUNNING jobs that were this process's (at its start: `mine`),
   * had no owner (from before workers), or whose worker stopped beating. Never another live worker's.
   */
  private async closeStale(mine: boolean) {
    const gone = new Date(Date.now() - GONE_MS);
    const stale = await this.prisma.buildJob.findMany({
      where: { status: 'RUNNING', OR: [...(mine ? [{ workerId: WORKER_ID }, { workerId: null }] : []), { heartbeatAt: { lt: gone } }] },
      include: { project: { select: { kind: true } } },
    });
    for (const j of stale) {
      // a look prepared for a Brief (an app's or a website's) is made again when the brief changes, or at Approve
      if ((j.project.kind === 'SITE' && j.kind !== 'EXPLORE') || j.kind === 'LOOK') {
        // a website keeps what it wrote: running it again picks it up (finished sections, pages already planned)
        const said = j.kind === 'LOOK' ? (j.prompt === LOOK_REQUEST ? 'Studio restarted while another look was being made. The brief keeps the look it has.' : 'Studio restarted while the design was being made. It is made again when the brief changes, or at Approve.') : 'Stopped: Studio restarted while this ran. Run it again: what was already written is kept.';
        await this.jobs.emit(j.id, { type: 'error', message: 'The API restarted during this run', phase: (j.phase as PhaseKey) ?? 'queued' });
        await this.jobs.emit(j.id, { type: 'done', ok: false, summary: said, gaps: [] });
        await this.jobs.finish(j.id, 'FAILED', 'The API restarted during this run');
        continue;
      }
      if (j.kind === 'EXPLORE') {
        const said = 'Studio restarted while reading this site, and nothing was saved. Try again.';
        await this.jobs.finish(j.id, 'FAILED', said);
        await this.jobs.emit(j.id, { type: 'error', message: said, phase: (j.phase as PhaseKey) ?? 'queued' });
        await this.jobs.emit(j.id, { type: 'done', ok: false, summary: said, gaps: [] });
        continue;
      }
      await this.jobs.emit(j.id, { type: 'error', message: 'The API restarted during this build', phase: (j.phase as PhaseKey) ?? 'queued' });
      // what it had accepted is kept: it can continue from there (resumeInfo reads it once the job is FAILED)
      const r = j.kind === 'BUILD' ? resumeInfo({ ...j, status: 'FAILED' }, (await this.prisma.project.findUnique({ where: { id: j.projectId } }))?.slug ?? '', true) : null;
      await this.jobs.emit(j.id, {
        type: 'done', ok: false, gaps: [],
        summary: r ? stopSummary('restart', r, { costUsd: 0, minutes: 0 }) : 'Stopped: the Studio API restarted while this build ran. Build again to retry.',
        ...(r ? { stop: { kind: 'restart' as const, resumable: r.ok, ready: r.ready, total: r.total, reason: stopReason('restart', { costUsd: 0, minutes: 0 }) } } : {}),
      });
      await this.jobs.finish(j.id, 'FAILED', 'The API restarted during this build');
    }
  }

  /** This worker is alive: its jobs' heartbeat moves on, and a stop asked elsewhere (cancelRequest) is acted on. */
  private async heartbeat() {
    const ids = [...this.runs.keys()];
    if (!ids.length) return;
    try {
      await this.prisma.buildJob.updateMany({ where: { id: { in: ids }, status: 'RUNNING' }, data: { heartbeatAt: new Date(), workerId: WORKER_ID } });
      const asked = await this.prisma.buildJob.findMany({ where: { id: { in: ids }, cancelRequest: { not: null } }, select: { id: true, cancelRequest: true } });
      for (const a of asked) {
        const run = this.runs.get(a.id);
        if (run) this.stop(run, a.cancelRequest ?? 'Cancelled by you', 'user');
      }
    } catch (e) {
      this.log.warn(`heartbeat failed: ${(e as Error).message}`);
    }
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    clearInterval(this.beat);
    await Promise.all([...this.runs.values()].map(async (r) => { r.cancelled = true; await killGroup(r.current?.child.pid, 2000); }));
  }

  /* ---------- queue ---------- */

  private async poll() {
    if (this.polling) return;
    this.polling = true;
    try {
      const { concurrency } = await this.settings.limits();
      while (this.runs.size < concurrency) {
        const next = await this.prisma.buildJob.findFirst({ where: { status: 'QUEUED' }, orderBy: { createdAt: 'asc' }, include: { project: true } });
        if (!next) break;
        const claimed = await this.prisma.buildJob.updateMany({ where: { id: next.id, status: 'QUEUED' }, data: { status: 'RUNNING', startedAt: new Date(), workerId: WORKER_ID, heartbeatAt: new Date() } });
        if (claimed.count !== 1) continue;
        // a website runs its own pipeline: nothing of an app's (its Brief, its Spec) applies to it
        if (next.project.kind === 'SITE') await this.startSite(next);
        else await this.startApp(next);
      }
      // a Plan or a Spec never waits behind the look being made for its own Brief (a LOOK job, a website's or an app's): it
      // starts beside it and follows it (an app's Spec through briefAndPrep), even at concurrency 1, so Approve never waits for
      // the look. A LOOK being stopped lends nothing: it is gone in a moment, and its slot with it. An app's change to its plan
      // (a Spec with a prompt) follows no look: it waits its turn, and is left out of the search itself, so one waiting there
      // never keeps the slot from a Plan or a Spec queued after it
      const designing = [...this.runs.values()].filter((r) => r.kind === 'LOOK' && !r.cancelled).map((r) => r.projectId);
      if (designing.length && this.runs.size >= concurrency) {
        const lent = await this.prisma.buildJob.findFirst({
          where: { status: 'QUEUED', kind: 'SPEC', projectId: { in: designing }, OR: [{ project: { kind: 'SITE' } }, { prompt: null }] },
          orderBy: { createdAt: 'asc' }, include: { project: true },
        });
        if (lent) {
          const claimed = await this.prisma.buildJob.updateMany({ where: { id: lent.id, status: 'QUEUED' }, data: { status: 'RUNNING', startedAt: new Date(), workerId: WORKER_ID, heartbeatAt: new Date() } });
          if (claimed.count === 1) {
            if (lent.project.kind === 'SITE') await this.startSite(lent);
            else await this.startApp(lent);
          }
        }
      }
    } catch (e) {
      this.log.error(`poll failed: ${(e as Error).message}`);
    } finally {
      this.polling = false;
    }
  }

  private async startSite(next: Parameters<SiteWorker['begin']>[0]) {
    if (next.kind === 'SPEC' || next.kind === 'BUILD') await this.makeRoom({ slug: next.project.slug });
    void this.onMachine(next.project.slug, next.id, async () => {
      const run = await this.sites.begin(next, await this.settings.limits());
      this.runs.set(next.id, run);
      await this.sites.execute(run).finally(() => this.runs.delete(next.id));
    }).catch((e) => this.log.error(`${next.project.slug}: ${(e as Error).message}`));
  }

  /**
   * An app's job, once it is claimed: its run, made from the Brief version it was queued for (a Build from an approved spec keeps
   * the data model, workflows and seed as approved), started. From the queue, or beside the look its Spec follows (poll).
   */
  private async startApp(next: Prisma.BuildJobGetPayload<{ include: { project: true } }>) {
    const brief = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: next.projectId, version: next.briefVersion } } });
    const limits = await this.settings.limits();
    const frozen = next.kind !== 'SPEC' && !!(await this.prisma.buildJob.findFirst({ where: { projectId: next.projectId, kind: 'SPEC', approvedAt: { not: null } } }));
    const run = new Run(next.id, next.projectId, next.project.slug, briefSchema.parse(brief?.data ?? {}), next.webPort, next.apiPort, limits, next.kind as Exclude<typeof next.kind, 'EXPLORE'>, next.prompt, frozen, next.ref, next.pagePath, assetKeys(next.assets), next.target as Target | null, storedNotes(next.notes));
    this.runs.set(next.id, run);
    if (next.kind === 'SPEC' || next.kind === 'BUILD') await this.makeRoom(run);
    void this.onMachine(run.slug, next.id, () => this.execute(run).finally(() => this.runs.delete(next.id)))
      .catch((e) => this.log.error(`${run.slug}: ${(e as Error).message}`));
  }

  /** Apps whose build is over but still worked on behind it (its last pictures and compile check, then every page opened as every role): their previews are in use. */
  private readonly finishing = new Set<string>();

  /**
   * A build starts on a machine with little memory (16 GB or less): the previews of other apps that nobody has looked at for a couple of minutes
   * are stopped first. Each is a dev server and an API (1–1.5 GB), and a build needs that room: with two left running and the machine swapping,
   * a build's data took 2.5 minutes to load instead of 20 s and its pages compiled ten times slower (measured 2026-11-26). They start again when
   * someone opens them (Wake). Left alone: this build's own app, an app another job is working on, one still being checked after its build, and
   * one a person has open (reading a project keeps its preview seen).
   */
  private async makeRoom(run: Pick<Run, 'slug'>) {
    if (totalmem() > LOW_MEMORY) return;
    const working = new Set([...this.runs.values()].map((r) => r.slug));
    for (const p of this.preview.list()) {
      if (p.slug === run.slug || working.has(p.slug) || this.finishing.has(p.slug) || Date.now() - p.lastSeen < ROOM_IDLE_MS) continue;
      this.log.log(`${run.slug}: its build starts, so ${p.slug}'s idle preview is stopped to make room`);
      await this.preview.stop(p.slug).catch(() => undefined);
      this.preview.dropCache(p.slug);
    }
  }

  /**
   * Cancels a running build (kills what it started) or a queued one. `reason`: when Studio stops it, not the person (Approve stopping
   * a look made for an earlier Brief), what its log says instead of "Cancelled by you".
   */
  async cancel(jobId: string, reason = 'Cancelled by you') {
    const run = this.runs.get(jobId);
    if (run) {
      this.stop(run, reason, 'user');
      return;
    }
    const j = await this.prisma.buildJob.findUnique({ where: { id: jobId } });
    if (j?.status === 'RUNNING') {
      // running in another process (a worker): it stops it at its next beat, and tells the stream itself
      await this.prisma.buildJob.update({ where: { id: jobId }, data: { cancelRequest: reason } });
      return;
    }
    if (j?.status === 'QUEUED') {
      await this.jobs.emit(jobId, { type: 'error', message: reason, phase: 'queued' });
      await this.jobs.emit(jobId, { type: 'done', ok: false, summary: 'Cancelled before it started.', gaps: [] });
      await this.jobs.finish(jobId, 'CANCELLED', reason);
    }
  }

  private stop(run: Run | SiteRun, reason: string, kind: StopKind = 'user') {
    if (run.cancelled) return;
    run.cancelled = true;
    run.reason = reason;
    run.stopKind = kind;
    void killGroup(run.current?.child.pid);
  }

  /* ---------- one build ---------- */

  private emit(run: Run, e: JobEvent) {
    if (e.type === 'phase') run.phase = e.phase;
    return this.jobs.emit(run.id, e);
  }

  private phase(run: Run, phase: PhaseKey, label: string) {
    return this.emit(run, { type: 'phase', phase, label });
  }

  private async execute(run: Run) {
    // (an app packed down while idle has its code made again before anything works on it; a failure shows in the job's own steps)
    if (!currentMachine()) await this.preview.unpackFirst(run.slug).catch((e: Error) => this.log.warn(e.message));
    if (run.kind === 'SPEC') return this.executeSpec(run);
    if (run.kind === 'LOOK') return this.executeLook(run);
    if (run.kind === 'CHANGE') return this.executeChange(run);
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`, 'time'), run.limits.minutes * 60_000);
    try {
      const problem = claudeProblem();
      if (problem) throw new BuildStop(problem, 'Not started: Claude access isn’t set up.', 'setup');
      // a plan that never finished has no data model to build from (a Build following its Spec waits for it itself)
      if (!run.follow && run.frozen) {
        const plan = await this.prisma.buildJob.findFirst({ where: { projectId: run.projectId, kind: 'SPEC', prompt: null }, orderBy: { number: 'desc' }, select: { status: true } });
        if (plan && plan.status !== 'PASSED') throw new BuildStop('The spec didn’t finish: run it again before building.', undefined, 'spec');
      }
      if (!existsSync(BUILDER_ENTRY)) throw new BuildStop('The builder (studio/builder/src/builder.ts) is not installed.');
      writeFileSync(path.join(jobDir(run.id), 'brief.json'), JSON.stringify(run.brief, null, 2));

      // an approved spec with its look: the page writers, several at once, each page checked as it lands — or, continuing
      // a stopped build (`ref`), only what it hadn't finished. Following its Spec (one run), the writers start while the
      // Spec still works: each page the moment its map is ready
      const pages = !!run.follow || this.writesPages(run);
      const extra = pages ? [...(run.follow ? ['--follow', run.follow] : []), ...(await this.continueArgs(run))] : [];
      await this.builder(run, 'build', undefined, pages ? PAGES_ENTRY : BUILDER_ENTRY, extra);
      // the version this job makes, looked up beside the app's check (it is told on `done`)
      const versionAt = this.versionOf(run);
      // app:create may have laid the project down again: the person's images go back into it before the app starts
      this.assets.syncAppMedia(run.slug);
      // the app the build started while its pages were written (build.live) and that is still starting: `done` doesn't wait for
      // its first answer (the live window waits for build.app); it is told after done (afterStart), a failure as a QA issue
      const starting = pages && run.live && !!run.starting && this.preview.isRunning(run.slug) ? run.starting : undefined;
      const answered = starting ? await Promise.race([starting.then((r) => r.ok), new Promise<null>((r) => setTimeout(() => r(null), 300))]) : null;
      const later = !!starting && answered === null;
      if (later || answered === true) {
        await this.phase(run, 'start', 'Starting the app');
        // answering already (it answered its start): told at once, without asking it again
        if (answered === true) {
          // (an app started at data.ready whose pages never asked for it is welcomed now: its picture, its pages warmed)
          this.preview.welcome(run.slug);
          await this.emit(run, { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 0, detail: `Web on :${run.webPort} · API on :${run.apiPort}` });
          await this.emit(run, { type: 'note', text: `Running — web on :${run.webPort}, API on :${run.apiPort}` });
        }
      } else await this.verify(run);
      // a complex app's main journeys are played through its screens after Ready, in the background check below
      // (they still run, and what they find is shown on the Build page; they no longer hold the app back)

      // the spec as built is this build's version, kept before `done` so a page that reads the versions on `done` finds it
      snapshotSpec(run.slug, jobDir(run.id));
      const version = await versionAt;
      await this.phase(run, 'done', 'Done');
      // a build of pages: its last pictures, its compile check and (if it is still starting) its app's first answer follow
      // `done`, told on the same stream until `late.done`
      if (pages) this.late.add(run.id);
      await this.emit(run, { type: 'done', ok: true, summary: this.summary(run), webPort: run.webPort, apiPort: run.apiPort, gaps: this.gaps(run.slug), ...(version ? { version } : {}), ...(pages ? { late: true } : {}) });
      await this.jobs.finish(run.id, 'PASSED');
      this.machines.prepare(run.slug);   // (in a sandbox: its copy for the browser is made from now, beside the last pictures)
      this.preview.touch(run.slug);
      // ready now; the app's first answer, the pages the launch didn't wait to photograph and the compile check, then the main
      // journeys played and every page opened as every role, in the background, for the Build page to show
      if (pages) {
        this.finishing.add(run.slug);
        void this.held(run.slug, Promise.all([(later ? this.afterStart(run) : Promise.resolve(true)).then((up) => (up ? this.lateShots(run) : undefined)), this.lateCompile(run)])
          .catch((e: Error) => this.log.warn(`after done ${run.id}: ${e.message}`))
          .then(() => this.jobs.emit(run.id, { type: 'late.done' }))
          .catch(() => undefined)
          .finally(() => this.late.delete(run.id))
          // (in a sandbox the app can't be opened until these end and it is prepared for the browser: with quality checks off,
          // the crawl and the journeys are left out there)
          .then(() => (currentMachine() && process.env.STUDIO_QUALITY === 'off' ? undefined : this.qa(run)))
          .finally(() => this.finishing.delete(run.slug)));
      }
    } catch (e) {
      const cancelled = run.cancelled && run.reason === 'Cancelled by you';
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      // why it stopped, honestly, and whether it can continue from here (what it accepted is kept in its job folder)
      const kind: StopKind = run.cancelled ? (run.stopKind ?? 'user') : e instanceof BuildStop ? e.kind : 'crash';
      // a Build that follows its Spec (one run) ends the run: a Spec still at work stops with it (Build again starts both)
      const spec = run.follow && run.ref ? this.runs.get(run.ref) : undefined;
      if (spec instanceof Run && spec.current && !spec.cancelled) this.stop(spec, cancelled ? 'Cancelled by you' : `The pages stopped: ${message.slice(0, 200)}`, kind);
      const r = resumeInfo({ id: run.id, kind: 'BUILD', status: cancelled ? 'CANCELLED' : 'FAILED', startedAt: new Date(run.startedAt) }, run.slug, true);
      await this.emit(run, {
        type: 'done', ok: false, gaps: [],
        summary: kind === 'setup' && e instanceof BuildStop && e.summary ? e.summary : stopSummary(kind, r, run.limits),
        // its reason comes from the kind and the limits, or from what the run itself said it was stuck on
        stop: stopInfo(kind, r, run.limits, message, e instanceof BuildStop ? e.said : {}),
      });
      await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
      await this.preview.stop(run.slug);
    } finally {
      clearTimeout(deadline);
      this.usage.clearPending(run.id);
    }
  }

  /**
   * The version this job makes once it passes (its `done` says so, so what reads "That’s version 4." has the number from the first frame): the
   * rank it would have among the project's passed jobs had it ended now. A read that fails leaves it out; the page then looks it up in the list.
   */
  private async versionOf(run: Run): Promise<number | undefined> {
    try {
      return versionAtEnd(await this.prisma.buildJob.findMany({ where: { projectId: run.projectId } }), run.id);
    } catch (e) {
      this.log.warn(`no version for job ${run.id}: ${(e as Error).message}`);
      return undefined;
    }
  }

  /** A BUILD that continues a stopped one (`ref`): the page writers start from what that build had accepted. */
  private async continueArgs(run: Run): Promise<string[]> {
    if (!run.ref) return [];
    const ref = await this.prisma.buildJob.findUnique({ where: { id: run.ref } });
    if (!ref || ref.kind !== 'BUILD') return [];
    const r = resumeInfo(ref, run.slug, true);
    if (!r.ok) {
      await this.emit(run, { type: 'note', text: `Nothing could be kept from build #${ref.number}: ${r.why ?? 'building every page'}` });
      return [];
    }
    await this.emit(run, { type: 'note', text: `Continuing build #${ref.number} — ${r.ready} of ${r.total} pages already written` });
    return ['--resume-from', jobDir(ref.id), ...(r.fromManifest ? ['--resume-manifest'] : [])];
  }

  /** A build of an approved spec that has its look: written by the page writers (pages-run), not one session. */
  private writesPages(run: Run): boolean {
    if (!run.frozen) return false;
    try {
      return !!JSON.parse(readFileSync(path.join(SPECS, run.slug, `${run.slug}.manifest.json`), 'utf8'))?.frontend?.design;
    } catch {
      return false;
    }
  }

  /* ---------- a Spec job: schema + workflows agents in parallel, seeded and checked ---------- */

  private async executeSpec(run: Run) {
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`, 'time'), run.limits.minutes * 60_000);
    try {
      const problem = claudeProblem();
      if (problem) throw new BuildStop(problem, 'Not started: Claude access isn’t set up.', 'setup');
      const dir = jobDir(run.id);
      // never waits: the Brief as it is now (with its look and demo rows when they are ready), and the job still making
      // them, which the Spec follows lane by lane while everything else starts at once
      const { brief, prep } = run.prompt ? { brief: run.brief, prep: null } : await this.briefAndPrep(run);
      writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(brief, null, 2));
      // approved with its Brief: one run — the Build follows this Spec from its first second, page by page
      const oneRun = !run.prompt && !!(await this.prisma.buildJob.findUnique({ where: { id: run.id }, select: { approvedAt: true } }))?.approvedAt;
      const args = [
        SPEC_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', path.join(dir, 'brief.json'), '--dir', dir,
        '--web-port', String(run.webPort), '--api-port', String(run.apiPort), '--max-cost', String(Math.max(1, run.limits.costUsd)),
        ...(prep ? ['--prep', prep] : []),
        ...(oneRun ? ['--through'] : []),
      ];
      if (run.prompt === LOOK_REQUEST) args.push('--mode', 'look');
      else if (run.prompt) {
        writeFileSync(path.join(dir, 'change.md'), run.prompt);
        args.push('--mode', 'edit', '--prompt', path.join(dir, 'change.md'), ...(await this.pointed(run)));
      }
      if (oneRun) await this.startCompanion(run, brief, dir);
      run.stderr = [];
      run.current = spawnGroup('bun', args, {
        cwd: REPO,
        log: path.join(dir, 'spec.log'),
        env: { ...claudeChildEnv(), ...(await this.settings.lookEnv()), ...(await this.ownerEnv(run)) },   // "saved looks only" (Settings) reaches the look half; the owner, whose earlier apps the design avoids first
        onLine: (line) => void this.builderLine(run, line),
        onErrLine: (line) => { run.stderr.push(line); if (run.stderr.length > 60) run.stderr.shift(); },
      });
      await this.prisma.buildJob.update({ where: { id: run.id }, data: { pid: run.current.child.pid ?? null } });
      const code = await run.current.done;
      run.current = undefined;
      if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
      if (code !== 0) {
        const tail = run.stderr.map((l) => l.replace(ANSI, '')).filter(Boolean).slice(-3).join(' · ');
        throw new BuildStop(code === 2 ? 'The spec still has problems after its fix rounds.' : `The spec run stopped unexpectedly (exit ${code})${tail ? `: ${tail}` : '.'}`,
          code === 2 ? 'Stopped: the checker still finds problems. Ask for a change, or build the spec again.' : undefined);
      }
      snapshotSpec(run.slug, dir);   // this plan is a version of the spec, kept before `done` (see the build's), and before its Build goes on
      // its Build goes on at once: what it waits for is on disk, not in the job's rows
      this.endSpec(run, true);
      const version = await this.versionOf(run);
      await this.emit(run, {
        type: 'done', ok: true, gaps: [], ...(version ? { version } : {}),
        summary: run.prompt ? run.say || 'The change is in the spec, checked and seeded.'
          : oneRun ? 'The data model, workflows, look, demo data and site map are ready and checked; the pages are being built from them.'
          : throughOn('APP') ? 'The data model and workflows are written, checked and seeded. The pages are built from them next.'
          : 'The data model and workflows are written, checked and seeded. Review them, then approve the spec to build the app.',
      });
      await this.jobs.finish(run.id, 'PASSED');
      // no plan gate: a spec that was not approved with its Brief (no skeleton, or a change in words) is built now
      await this.jobs.buildAfterPlan(run.id);
    } catch (e) {
      const cancelled = run.cancelled && run.reason === 'Cancelled by you';
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      // its Build stops at once, before the rows are written (a slow database never keeps it waiting)
      this.endSpec(run, false, message);
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      await this.emit(run, { type: 'done', ok: false, summary: e instanceof BuildStop && e.summary ? e.summary : cancelled ? 'Cancelled before it finished.' : `Stopped during “${run.phase}”.`, gaps: [] });
      await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
    } finally {
      clearTimeout(deadline);
      this.usage.clearPending(run.id);
    }
  }

  /**
   * The Build of a one-run Spec: created running (on the Spec's ports and Brief, `ref` = the Spec) and started at once,
   * outside the queue, following the Spec's folder — its pages are written as their maps land, and the app is
   * generated after the Spec ends. A Build that can't be made leaves the Spec as it is: it is built when it passes (jobs.buildAfterPlan).
   */
  private async startCompanion(spec: Run, brief: Brief, dir: string): Promise<void> {
    try {
      const row = await this.jobs.startCompanion(spec.id);
      const b = new Run(row.id, spec.projectId, spec.slug, brief, row.webPort, row.apiPort, await this.settings.limits(), 'BUILD', null, true, spec.id, null);
      b.follow = dir;
      this.runs.set(row.id, b);
      void this.held(spec.slug, this.execute(b).finally(() => this.runs.delete(row.id)), row.id);
      await this.emit(spec, { type: 'note', text: `Build #${row.number} follows this run: each page is written as soon as its map is ready` });
    } catch (e) {
      this.log.warn(`the build of ${spec.slug} couldn't start beside its spec: ${(e as Error).message}`);
    }
  }

  /**
   * A one-run Spec has loaded the app's data (`spec.db` ready: data.ready is on disk, and nothing after it touches the app's folder
   * or its ports): its Build's app is started now, on the same ports. Its pages ask for it (build.live) only once the look and the
   * site map are made and the first of them are generated, 40–60 s later: by then nest has compiled the API, and the app answers
   * as soon as they are in it, so each ready page is photographed from the start.
   */
  private startEarly(spec: Run) {
    const b = [...this.runs.values()].find((r): r is Run => r instanceof Run && r.kind === 'BUILD' && r.ref === spec.id && !!r.follow);
    if (!b || b.cancelled || b.live || b.webPort !== spec.webPort || b.apiPort !== spec.apiPort) return;
    this.log.log(`${b.slug}: the data is loaded, so build ${b.id}'s app starts now, before its pages ask for it`);
    this.startLive(b, 'early');
  }

  /**
   * The app run while the pages are written, on the build's ports (`run.starting`): `early` when the data was loaded, before the
   * pages asked for it (it is not welcomed yet, nor shown); `asked` on build.live; `reuse` on build.live when the early start had
   * answered (kept if it still answers, else started again). Shown in the live window (build.app) once the pages have asked for it.
   */
  private startLive(run: Run, how: 'early' | 'asked' | 'reuse') {
    run.live = true;
    if (how === 'early') run.early = true;
    // (shown while its pages are written: it answers once its API does and its website serves a small file, ANSWER_ROUTE, not once its
    // home page is compiled, a minute on a busy machine (the early start too: the pages' build.live waits for it, and its home page is
    // written again by the build's first round anyway); its picture and the warm-up of every page wait for the build's end: welcome)
    const live = { welcome: false, answer: ANSWER_ROUTE };
    const opts = how === 'reuse' ? { reuse: 4 * 60_000, ...live } : live;
    const starting: Promise<{ ok: boolean; logTail: string }> = this.preview
      .start(run.slug, run.webPort, run.apiPort, { stop: () => run.cancelled, ...opts })
      .then(async (r) => {
        if (run.starting === starting) run.live = r.ok;
        if (r.ok && how !== 'early' && run.liveAsked) await this.tellApp(run);
        return r;
      })
      .catch((e: Error) => {
        if (run.starting === starting) run.live = false;
        return { ok: false, logTail: e.message };
      });
    run.starting = starting;
  }

  /**
   * The app answers with the pages in it: the Build page is told where it is (build.app, once), to show each ready page in the running app,
   * by the name Studio is opened by (a frame of another name keeps no session cookie), signed in as one of its demo people; then the first
   * pages it will show are opened once (warmLive). Its picture for the project list and every page's warm-up come after the build (welcome).
   */
  private async tellApp(run: Run) {
    if (run.appTold || run.cancelled) return;
    run.appTold = true;
    await this.emit(run, { type: 'build.app', webUrl: previewUrl(run.webPort, run.slug), logins: seededLogins(run.slug) })
      .catch((e: Error) => this.log.warn(`build.app for ${run.id}: ${e.message}`));
    this.warmLive(run);
  }

  /**
   * The pages the live window shows first, opened once the moment it is told where the app is: the newest the app has first (the window follows
   * the newest; pages that came in together, the plan's last first, as it picks them), LIVE_WARM of them, two at a time, so a page's first compile
   * is under way before the window asks for it and its "Opening …" cover is short. The photographer starts on the newest at the same time (the
   * dev server compiles a page once for both). A page with a [param] has no one address: left to the pictures, as the rest are.
   */
  private warmLive(run: Run) {
    const order = [...run.pagePaths.keys()];
    const paths = [...run.inApp]
      .map(([id, at]) => ({ at, i: order.indexOf(id), path: run.pagePaths.get(id) }))
      .filter((x): x is { at: number; i: number; path: string } => !!x.path && x.path.startsWith('/') && !x.path.includes('['))
      .sort((a, b) => b.at - a.at || b.i - a.i)
      .slice(0, LIVE_WARM)
      .map((x) => x.path);
    if (!paths.length) return;
    const t0 = Date.now();
    void this.preview.warmPaths(run.slug, paths, 2).then(() => this.log.log(`${run.slug}: the live window's first ${paths.length} page${paths.length === 1 ? '' : 's'} opened once in ${((Date.now() - t0) / 1000).toFixed(1)} s`));
  }

  /**
   * A one-run Spec has ended: its Build reads `spec.end` (it generates the app only after it), and one that failed or
   * was stopped ends its Build too.
   */
  private endSpec(spec: Run, ok: boolean, reason?: string) {
    const file = path.join(jobDir(spec.id), 'spec.end');
    // said once: a row that fails to save after a passed Spec never turns it into a stopped one under its Build
    if (existsSync(file)) return;
    try {
      writeFileSync(file, `${JSON.stringify({ ok, ...(reason ? { reason: reason.slice(0, 300) } : {}), at: new Date().toISOString() })}\n`);
    } catch { /* the folder is gone */ }
    if (ok) return;
    const build = [...this.runs.values()].find((r) => r instanceof Run && r.kind === 'BUILD' && r.ref === spec.id);
    if (build instanceof Run) this.stop(build, spec.cancelled && spec.reason === 'Cancelled by you' ? 'Cancelled by you' : `The data side stopped: ${(reason ?? 'see the spec').slice(0, 200)}`, spec.stopKind ?? 'unresolved');
  }

  /**
   * The Brief this spec is written from, with its look and demo rows when they are ready, and the job still preparing
   * them (a running LOOK job), which the Spec follows lane by lane instead of waiting for it. The newest such job: one
   * queued after another (the Brief changed while the first was made) is the one made for the Brief as it is.
   */
  private async briefAndPrep(run: Run): Promise<{ brief: Brief; prep: string | null }> {
    const row = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: run.projectId, version: (await this.prisma.buildJob.findUnique({ where: { id: run.id }, select: { briefVersion: true } }))!.briefVersion } } });
    const brief = row ? briefSchema.parse(row.data) : run.brief;
    const prep = await this.prisma.buildJob.findFirst({ where: { projectId: run.projectId, kind: 'LOOK', status: { in: ['QUEUED', 'RUNNING'] } }, orderBy: { createdAt: 'desc' } });
    if (!prep) return { brief, prep: null };
    // one that hasn't started does nothing the Spec can't do itself, at once
    if (prep.status === 'QUEUED') { await this.cancel(prep.id); return { brief, prep: null }; }
    // one being stopped (Approve stops a look made for another look than the Brief's) makes nothing more: the Spec makes it all itself
    if (this.runs.get(prep.id)?.cancelled) return { brief, prep: null };
    return { brief, prep: jobDir(prep.id) };
  }

  /* ---------- a LOOK: the app's look, designed for its Brief before Approve ---------- */

  /**
   * `LOOK_REQUEST` as the prompt: the person asked for another look ("Try another look" on the brief's card). The run designs a look clear of the one the Brief has
   * (`--another`) and makes the demo rows only if they no longer fit; a run that fails leaves the look the Brief has.
   */
  /** Who the project belongs to (STUDIO_OWNER): a design avoids that person's own earlier apps before anyone else's. */
  private async ownerEnv(run: Run): Promise<Record<string, string>> {
    const p = await this.prisma.project.findUnique({ where: { id: run.projectId }, select: { ownerId: true } }).catch(() => null);
    return p?.ownerId ? { STUDIO_OWNER: p.ownerId } : {};
  }

  private async executeLook(run: Run) {
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`, 'time'), run.limits.minutes * 60_000);
    const another = run.prompt === LOOK_REQUEST;
    // only a look that was made is made again when the Brief changed under it: a failed one is the Spec's to design
    let passed = false;
    try {
      const problem = claudeProblem();
      if (problem) throw new BuildStop(problem, 'Not started: Claude access isn’t set up.', 'setup');
      const dir = jobDir(run.id);
      writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(run.brief, null, 2));
      run.stderr = [];
      run.current = spawnGroup('bun', [
        SPEC_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', path.join(dir, 'brief.json'), '--dir', dir,
        '--web-port', String(run.webPort), '--api-port', String(run.apiPort), '--max-cost', String(Math.max(1, run.limits.costUsd)), '--mode', 'prelook',
        ...(another ? ['--another'] : []),
      ], {
        cwd: REPO,
        log: path.join(dir, 'look.log'),
        env: { ...claudeChildEnv(), ...(await this.settings.lookEnv()), ...(await this.ownerEnv(run)) },
        onLine: (line) => void this.builderLine(run, line),
        onErrLine: (line) => { run.stderr.push(line); if (run.stderr.length > 60) run.stderr.shift(); },
      });
      await this.prisma.buildJob.update({ where: { id: run.id }, data: { pid: run.current.child.pid ?? null } });
      const code = await run.current.done;
      run.current = undefined;
      if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
      // the look and the demo rows, whichever were made: each goes into the Brief it was made for (and any later draft). The rows
      // carry the generator's data check of the data model they were made for (`checked`), when it could run
      const read = (name: string) => (existsSync(path.join(dir, name)) ? (JSON.parse(readFileSync(path.join(dir, name), 'utf8')) as Record<string, unknown>) : null);
      const look = read('look.out.json');
      const seed = read('demo.out.json');
      if (code !== 0 || (!look && !seed)) {
        const tail = run.stderr.map((l) => l.replace(ANSI, '')).filter(Boolean).slice(-3).join(' · ');
        throw new BuildStop(`The brief couldn’t be prepared (exit ${code})${tail ? `: ${tail}` : '.'}`, another ? 'No other look was made: the brief keeps the look it has.' : 'Not prepared yet: the Spec stage will make the look and the demo data.');
      }
      const rows = await this.prisma.brief.findMany({ where: { projectId: run.projectId, version: { gte: (await this.prisma.buildJob.findUnique({ where: { id: run.id }, select: { briefVersion: true } }))!.briefVersion } }, select: { id: true } });
      for (const { id } of rows) {
        // only into a Brief they were made for, as it is when they land (through the guarded writer: an edit made meanwhile is
        // built on, never undone); one that changed since (answers came in) gets its own from the next job
        await writeBriefRow(this.prisma, id, (row) => {
          const data = row.data as Record<string, unknown> & { demo?: Record<string, unknown> };
          const parsed = briefSchema.parse(data);
          const fitsLook = !!look && look.key === lookKey(parsed);
          const fitsSeed = !!seed && seed.briefKey === demoKey(parsed);
          if (!fitsLook && !fitsSeed) return null;
          const next = briefSchema.parse({ ...data, ...(fitsLook ? { look } : {}), ...(fitsSeed ? { demo: { ...(data.demo ?? {}), seed } } : {}) });
          return { json: next as unknown as Prisma.InputJsonValue, coverage: coverage(next).total };
        });
      }
      const made = [look ? 'the look' : '', seed ? 'the demo data' : ''].filter(Boolean).join(' and ');
      await this.emit(run, { type: 'done', ok: true, summary: `${made.charAt(0).toUpperCase()}${made.slice(1)} ${look && seed ? 'are' : 'is'} ready in the brief.`, gaps: [] });
      await this.jobs.finish(run.id, 'PASSED');
      passed = true;
    } catch (e) {
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      await this.emit(run, { type: 'done', ok: false, summary: e instanceof BuildStop && e.summary ? e.summary : another ? 'No other look was made: the brief keeps the look it has.' : 'No look yet: the Spec stage will design it.', gaps: [] });
      // stopped on purpose (by the person, or by Approve for an earlier Brief: `cancel` with its own words) is cancelled; a limit is a failure
      await this.jobs.finish(run.id, run.cancelled && run.stopKind === 'user' ? 'CANCELLED' : 'FAILED', message);
    } finally {
      clearTimeout(deadline);
      this.usage.clearPending(run.id);
      // a Spec following this job knows it is over, whatever it made
      try { writeFileSync(path.join(jobDir(run.id), 'prep.end'), new Date().toISOString()); } catch { /* the folder is gone */ }
      // the Brief may have changed while it worked (answers came in): what no longer fits is made again — after a look
      // that was made only, so one that keeps failing never queues itself again and again
      if (passed) void this.jobs.prepareLook({ id: run.projectId, slug: run.slug, kind: 'APP' }).catch((e) => this.log.warn(`brief prep for ${run.slug}: ${(e as Error).message}`));
    }
  }

  /* ---------- a CHANGE: the person's request, applied to the running app ---------- */

  /** Regenerates the app from the spec on disk (no seed: the running app keeps its data and reloads). */
  private async regenerate(run: Run): Promise<boolean> {
    const proc = spawnGroup('bun', ['run', 'app:gen', run.slug], { cwd: REPO, log: path.join(jobDir(run.id), 'gen.log') });
    run.current = proc;
    const code = await proc.done;
    run.current = undefined;
    return code === 0;
  }

  /**
   * Applies a change (or undoes one) without stopping the preview: the runner edits the spec and runs app:gen
   * without --seed (while it works, too), and the app's dev servers reload by themselves. The manifest is saved
   * first, so an undo can put it back, and a change that fails or is stopped leaves the app as it was: the spec put
   * back and the app generated from it again.
   */
  private async executeChange(run: Run) {
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`, 'time'), run.limits.minutes * 60_000);
    const dir = jobDir(run.id);
    const manifest = path.join(SPECS, run.slug, `${run.slug}.manifest.json`);
    const before = path.join(dir, 'manifest.before.json');
    // the generated app may have changed: an undo regenerates it, and a change regenerates it as it works
    let touched = false;
    try {
      if (!existsSync(manifest)) throw new BuildStop('This app has no spec to change.');
      // the project's images are in the app's public/media before the agent names one, and while the app reloads with the change
      this.assets.syncAppMedia(run.slug);
      copyFileSync(manifest, before);
      writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(run.brief, null, 2));
      // a sandbox has no app running yet (here its preview is up already): started first, for the pictures before and after
      if (currentMachine()) await this.preview.start(run.slug, run.webPort, run.apiPort, { welcome: false, snap: false, stop: () => run.cancelled });
      if (run.ref) {
        const saved = path.join(jobDir(run.ref), 'manifest.before.json');
        if (!existsSync(saved)) throw new BuildStop('That change can’t be undone any more.');
        await this.phase(run, 'seed', 'Putting it back');
        await this.emit(run, { type: 'activity', text: 'Putting the app back as it was' });
        copyFileSync(saved, manifest);
        touched = true;
        if (!(await this.regenerate(run))) throw new BuildStop('The app could not be put back.');
        run.reply = 'Done — the app is back to how it was before that change.';
        await this.emit(run, { type: 'reply', text: run.reply });
      } else {
        const problem = claudeProblem();
        if (problem) throw new BuildStop(problem, 'Not started: Claude access isn’t set up.', 'setup');
        // the page the person is looking at, and the conversation so far
        const context = await this.changeContext(run);
        touched = true;
        // an app the page writers built: one agent makes any change on screen, from the build's own (cached) prompt;
        // an app it can't change (no screens plan, or the checker already refuses it) goes to the Builder
        const routed = this.pagesBuilt(run.slug) ? await this.builder(run, 'change', run.prompt ?? '', PAGES_ENTRY, context) : NOT_MINE;
        if (routed === NOT_MINE) await this.builder(run, 'change', run.prompt ?? '', BUILDER_ENTRY, context);
      }
      // the preview should be answering with the change; start it if it isn't
      if (!(await listening(run.webPort))) await this.preview.start(run.slug, run.webPort, run.apiPort);
      void this.preview.snap(run.slug, run.webPort);
      snapshotSpec(run.slug, dir);   // the spec with this change (or put back) is a version of it, kept before `done`
      const version = await this.versionOf(run);
      await this.phase(run, 'done', 'Done');
      await this.emit(run, { type: 'done', ok: true, summary: run.reply || 'The change is live.', gaps: [], ...(version ? { version } : {}) });
      await this.jobs.finish(run.id, 'PASSED');
      this.machines.prepare(run.slug);
    } catch (e) {
      // a change that didn't make it leaves the spec as it was
      const restored = existsSync(before);
      if (restored) copyFileSync(before, manifest);
      const cancelled = run.cancelled && run.reason === 'Cancelled by you';
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      // ...and the code generated while it worked, so the app isn't left half-changed
      if (restored && touched) {
        await this.emit(run, { type: 'activity', text: 'Putting the app back as it was' });
        const ok = await this.regenerate(run).catch(() => false);
        if (!ok) this.log.warn(`${run.slug}: the app could not be regenerated after a change stopped (job ${run.id}); see gen.log`);
      }
      await this.emit(run, { type: 'done', ok: false, summary: cancelled ? 'Stopped before it finished — the app is as it was.' : 'The change didn’t make it — the app is as it was.', gaps: [] });
      await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
    } finally {
      clearTimeout(deadline);
      this.usage.clearPending(run.id);
    }
  }

  /** What the run was pointed at, resolved against the plan as it stands now and written to the job folder (`--target <file>`); nothing when it was pointed at nothing, or when it cannot be read. */
  private pointed(run: Run): Promise<string[]> {
    if (!run.target && !run.notes.length) return Promise.resolve([]);
    return withSources(this.prisma, { id: run.projectId, kind: 'APP', slug: run.slug }, (m) => this.log.warn(m), [], (src) => targetArgs(src, jobDir(run.id), run.target, run.notes));
  }

  /**
   * A change's context for its runner: the page the person is looking at (--page), what they pointed at (--target), the images attached to the request (--assets: the
   * file `assets.json` in the job folder, only the images still in the store) and the conversation so far (--history).
   */
  private async changeContext(run: Run): Promise<string[]> {
    const args = [...(run.pagePath ? ['--page', run.pagePath] : []), ...(await this.pointed(run))];
    const attached = this.assets.writeContext({ slug: run.slug, kind: 'APP' }, run.assets, jobDir(run.id));
    if (attached) args.push('--assets', attached);
    try {
      const items = await this.history(run);
      if (items.length) {
        const file = path.join(jobDir(run.id), 'history.json');
        writeFileSync(file, JSON.stringify(items, null, 2));
        args.push('--history', file);
      }
    } catch (e) {
      this.log.warn(`no history for change ${run.id}: ${(e as Error).message}`);
    }
    return args;
  }

  /**
   * The Preview's chat before this change: the project's earlier changes (not the undos), oldest first, the last
   * HISTORY of them — what was asked, the answer, the title, and how it ended. An undo puts the app back as it was
   * before its change, so that change and every later one before the undo are undone.
   */
  private async history(run: Run) {
    const me = await this.prisma.buildJob.findUnique({ where: { id: run.id }, select: { number: true } });
    if (!me) return [];
    const rows = await this.prisma.buildJob.findMany({
      where: { projectId: run.projectId, kind: 'CHANGE', number: { lt: me.number }, status: { in: ['PASSED', 'FAILED', 'CANCELLED'] } },
      orderBy: { number: 'asc' },
      select: { id: true, number: true, prompt: true, reply: true, title: true, status: true, needsSpec: true, unchanged: true, ref: true, assets: true, target: true, notes: true },
    });
    const stored = rows.some((r) => assetKeys(r.assets).length) ? this.assets.list({ slug: run.slug, kind: 'APP' }) : undefined;   // read once for every request
    const numberOf = new Map(rows.map((r) => [r.id, r.number]));
    const undos = rows.filter((r) => r.ref && r.status === 'PASSED').map((r) => ({ from: numberOf.get(r.ref!) ?? Infinity, at: r.number }));
    const undone = (n: number) => undos.some((u) => n >= u.from && n < u.at);
    return rows.filter((r) => !r.ref).slice(-HISTORY).map((r) => ({
      asked: r.prompt ?? '',
      // what it was about: the label of what the person pointed at, or how many notes they wrote
      ...(pointedLabel(r) ? { target: pointedLabel(r) } : {}),
      // what each request attached, by the labels of the images still in the store
      images: this.assets.forJob({ slug: run.slug, kind: 'APP' }, assetKeys(r.assets), stored).filter((a) => a.url).map((a) => a.label),
      answered: r.reply ?? '',
      ...(r.title ? { title: r.title } : {}),
      outcome: r.status === 'FAILED' ? 'failed'
        : r.status === 'CANCELLED' ? 'cancelled'
        : r.needsSpec ? 'needs-data'
        : r.unchanged ? 'answered'
        : undone(r.number) ? 'undone'
        : 'applied',
    }));
  }

  /* ---------- the builder (Claude Agent SDK session) ---------- */

  /**
   * After a build is ready: every page opened as anonymous and as every demo account (tools/modctl/test/app/crawl.ts)
   * for what a person would trip over — a server error, a console error, a page that never loads, NaN or undefined
   * on screen, a role shown what it may not see. The result is the job's qa.json (GET /studio/jobs/:id/qa); nothing
   * is changed unless the person asks.
   */
  private async qa(run: Run) {
    const file = path.join(jobDir(run.id), 'qa.json');
    const started = Date.now();
    const lines: string[] = [];
    let journeys: JourneyResult | undefined;
    try {
      // first a complex app's main journeys, through its real screens (they used to hold Ready back)
      writeFileSync(file, JSON.stringify({ status: 'running', step: 'journeys', startedAt: new Date(started).toISOString() }));
      journeys = await this.proveJourneys(run).catch((e: Error) => ({ error: e.message.slice(0, 300) }) as JourneyResult);
      writeFileSync(file, JSON.stringify({ status: 'running', step: 'pages', startedAt: new Date(started).toISOString(), ...(journeys ? { journeys } : {}) }));
      const pw = playwrightEntry();
      let code = 0;
      // signed in as every seeded person too (the app's sign-in page lists no one), then as a visitor on a desktop, on a phone and in dark mode
      const logins = seededLogins(run.slug).map((l) => `--login=${l.email}:${l.password}`);
      const crawl = (extra: string[]) =>
        spawnGroup('bun', [CRAWL, run.slug, `--web=http://localhost:${run.webPort}`, `--api=http://localhost:${run.apiPort}`, ...logins, ...extra], {
          cwd: path.join(REPO, 'tools', 'modctl'),
          env: crawlEnv(pw),
          log: path.join(jobDir(run.id), 'qa.log'),
          onLine: (l) => lines.push(l.replace(ANSI, '')),
        }).done;
      // one pass after another: run side by side, the passes fight over the same accounts and dev server (measured: the
      // phone and dark passes together took 521 s and 547 s against about 46 s each alone)
      for (const extra of [[], ['--mobile'], ['--dark']]) code = (await crawl(extra)) || code;
      // "  ✗ <who> <page> <what>" (! for a warning), then "✓|✗ crawl <app>: N page visits, …"
      const issues = lines
        .map((l) => /^\s+([✗!])\s+(\S+)\s+(\S+)\s+(.+)$/.exec(l))
        .filter((m): m is RegExpExecArray => !!m)
        .map((m) => ({ level: m[1] === '✗' ? 'error' : 'warn', who: m[2], page: m[3], what: m[4].trim() }));
      // every form and wizard that makes something, filled in and sent as each seeded person (nothing saved: --dry). A page
      // that loads but can't be used (a booking stuck on its first step) is what the crawl never saw.
      writeFileSync(file, JSON.stringify({ status: 'running', step: 'forms', startedAt: new Date(started).toISOString(), ...(journeys ? { journeys } : {}) }));
      const formsFile = path.join(jobDir(run.id), 'forms.json');
      await spawnGroup('bun', [FORMS_WALK, run.slug, `--web=http://localhost:${run.webPort}`, `--api=http://localhost:${run.apiPort}`, ...logins, '--dry', `--out=${formsFile}`], {
        cwd: path.join(REPO, 'tools', 'modctl'),
        env: crawlEnv(pw),
        log: path.join(jobDir(run.id), 'forms.log'),
      }).done.catch(() => 1);
      let forms: { walked: number; sent: number; broken: number; results: { who: string; page: string; level: string; what: string }[] } | undefined;
      try { forms = JSON.parse(readFileSync(formsFile, 'utf8')); } catch { /* the walk wrote nothing */ }
      for (const r of forms?.results ?? []) if (r.level === 'error') issues.push({ level: 'error', who: r.who, page: r.page, what: `can't be sent: ${r.what}` });
      // the compile after a launch that didn't wait for it (lateCompile), and an app that didn't start after it (afterStart)
      issues.unshift(...this.compileIssues(run), ...this.startIssues(run));
      const visits = lines.filter((l) => / page visits, /.test(l)).reduce((n, l) => n + Number(/(\d+) page visits/.exec(l)?.[1] ?? 0), 0);
      writeFileSync(file, JSON.stringify({ status: visits || !code ? 'done' : 'failed', visits, issues, seconds: Math.round((Date.now() - started) / 1000), ...(journeys ? { journeys } : {}), ...(forms ? { forms: { walked: forms.walked, sent: forms.sent, broken: forms.broken } } : {}) }));
    } catch (e) {
      writeFileSync(file, JSON.stringify({ status: 'failed', error: (e as Error).message.slice(0, 300), ...(journeys ? { journeys } : {}) }));
    }
  }

  /** Jobs whose `done` said `late`: what follows it is still being done (their stream stays open). */
  private readonly late = new Set<string>();
  lateRunning(jobId: string): boolean {
    return this.late.has(jobId);
  }

  /**
   * The app a build launched while it was still starting (build.live): its first answer, told after `done` as the run gate is
   * told before it; one that doesn't start is said, and is a QA issue (start.json, read by qa()). True when it answers.
   */
  private async afterStart(run: Run): Promise<boolean> {
    const r = (await run.starting) ?? { ok: false, logTail: '' };
    if (r.ok) this.preview.welcome(run.slug);
    await this.jobs.emit(run.id, r.ok
      ? { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 0, detail: `Web on :${run.webPort} · API on :${run.apiPort}` }
      : { type: 'gate', gate: 'run', ok: false, errors: 1, warnings: 0, detail: `The app didn’t answer on :${run.webPort} / :${run.apiPort}` });
    await this.jobs.emit(run.id, { type: 'note', text: r.ok ? `Running — web on :${run.webPort}, API on :${run.apiPort}` : 'The app didn’t start after the build: open it again from the project to try once more' });
    if (!r.ok) writeFileSync(path.join(jobDir(run.id), 'start.json'), JSON.stringify({ ok: false, logTail: r.logTail.slice(-2000) }));
    return r.ok;
  }

  /**
   * The pages a build launched before it had photographed them (pages-run hands them on in shots-owed.json): taken now, in
   * the running app, each told as a build.shot like those taken while the pages were written. Never holds anything up.
   */
  private async lateShots(run: Run) {
    const file = path.join(jobDir(run.id), OWED_SHOTS);
    if (!existsSync(file) || !existsSync(SHOTS_ENTRY)) return;
    try {
      if (!(JSON.parse(readFileSync(file, 'utf8')) as { pages?: unknown[] }).pages?.length) return;
      const log = stampedLog(path.join(jobDir(run.id), 'builder.log'));
      log.line(`late shots: started after done`);
      const proc = spawnGroup('bun', [SHOTS_ENTRY, '--owed', file], {
        cwd: REPO,
        onLine: (line) => {
          log.line(line);
          try {
            const e = JSON.parse(line) as JobEvent;
            if (e?.type === 'build.shot') void this.jobs.emit(run.id, e).catch(() => undefined);
          } catch { /* plain output */ }
        },
        onErrLine: (line) => log.line(line),
      });
      const timer = setTimeout(() => void killGroup(proc.child.pid, 2000), 360_000);   // (the late pictures take three rounds of at most 300 s: build-shots.ts takeOwed)
      await proc.done;
      clearTimeout(timer);
      log.end();
    } catch (e) {
      this.log.warn(`late shots for ${run.id}: ${(e as Error).message}`);
    }
  }

  /**
   * The web code as the build wrote it last, compiled after a launch that didn't wait for the compiler (COMPILE_AFTER): its
   * errors go into the job's QA (compile.json, read by qa()), as a problem a person would trip over. Never holds anything up.
   */
  private async lateCompile(run: Run) {
    const dir = jobDir(run.id);
    const file = path.join(dir, COMPILE_AFTER);
    if (!existsSync(file) || !existsSync(GENERATOR_ENTRY)) return;
    const log = stampedLog(path.join(dir, 'builder.log'));
    try {
      const { slug, parts } = JSON.parse(readFileSync(file, 'utf8')) as { slug: string; parts: string[] };
      let result: { errors: string[]; timedOut: string[]; seconds: number } | null = null;
      const proc = spawnGroup('bun', [GENERATOR_ENTRY, '--typecheck', slug, '--parts', parts.join(',')], {
        cwd: REPO,
        onLine: (line) => {
          try {
            const e = JSON.parse(line) as { type?: string; errors: string[]; timedOut: string[]; seconds: number };
            if (e?.type === 'compile') result = e;
          } catch { /* plain output */ }
        },
        onErrLine: (line) => log.line(line),
      });
      await proc.done;
      const r = result as { errors: string[]; timedOut: string[]; seconds: number } | null;
      log.line(`type check after the launch: ${r ? `${r.errors.length} error${r.errors.length === 1 ? '' : 's'} in ${r.seconds} s${r.timedOut.length ? ` (${r.timedOut.join(', ')} timed out)` : ''}` : 'it gave no verdict'}`);
      for (const e of r?.errors.slice(0, 40) ?? []) log.line(`type error: ${e}`);
      writeFileSync(path.join(dir, 'compile.json'), JSON.stringify(r ?? { errors: [], timedOut: parts, seconds: 0 }));
    } catch (e) {
      log.line(`type check after the launch: ${(e as Error).message}`);
    } finally {
      log.end();
    }
  }

  /** The app that didn't start after the launch (afterStart), as a QA issue. */
  private startIssues(run: Run): { level: string; who: string; page: string; what: string }[] {
    try {
      const r = JSON.parse(readFileSync(path.join(jobDir(run.id), 'start.json'), 'utf8')) as { ok: boolean; logTail?: string };
      const tail = (r.logTail ?? '').split('\n').filter(Boolean).slice(-2).join(' · ');
      return r.ok ? [] : [{ level: 'error', who: 'app', page: '/', what: `the app didn't start after the build${tail ? `: ${tail.slice(0, 300)}` : ''}` }];
    } catch {
      return [];
    }
  }

  /** The errors of the compile after the launch (lateCompile), as QA issues: by the page whose generated code holds each. */
  private compileIssues(run: Run): { level: string; who: string; page: string; what: string }[] {
    try {
      const r = JSON.parse(readFileSync(path.join(jobDir(run.id), 'compile.json'), 'utf8')) as { errors?: string[] };
      return (r.errors ?? []).map((e) => {
        const page = /views\/pages\/([^/(]+)\.tsx\(/.exec(e)?.[1] ?? e.split('(')[0];
        return { level: 'error', who: 'compiler', page, what: `its generated code doesn't compile: ${e.replace(/^.*?error (TS\d+): /, '$1 ').slice(0, 300)}` };
      });
    } catch {
      return [];
    }
  }

  /** An app the page writers built (pages-run): its spec has a look and a screens plan, and its pages exist. */
  private pagesBuilt(slug: string): boolean {
    try {
      const m = JSON.parse(readFileSync(path.join(SPECS, slug, `${slug}.manifest.json`), 'utf8'));
      return !!m?.frontend?.design && !!m.frontend.pages?.length && existsSync(path.join(SPECS, slug, 'screens.json'));
    } catch {
      return false;
    }
  }

  /**
   * One builder process: the Builder (one Agent SDK session; also every fix round and change) or, for an
   * approved spec with its look, the page writers (`entry` PAGES_ENTRY), who also make changes. Either way its
   * usage adds to the job's. `context`: a change's --page and --history. Resolves 0, or NOT_MINE: a change the page
   * writers leave to the Builder.
   */
  private async builder(run: Run, mode: 'build' | 'fix' | 'review' | 'change', feedback?: string, entry = BUILDER_ENTRY, context: string[] = []): Promise<number> {
    if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
    // app:create / app:gen --seed start their own API on the manifest's port to replay the demo
    // scenarios, so the preview must not hold it during a builder run. A change runs app:gen without
    // --seed: the preview keeps running and reloads with it. (Nor is the build's own app stopped, started
    // when its Spec loaded the data: the page writers generate without --seed.)
    if (mode !== 'change' && !run.live) await this.preview.stop(run.slug);
    const dir = jobDir(run.id);
    const remaining = Math.max(0.5, run.limits.costUsd - run.cost);
    const args = entry === PAGES_ENTRY
      ? [PAGES_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', path.join(dir, 'brief.json'), '--dir', dir,
        '--web-port', String(run.webPort), '--api-port', String(run.apiPort), '--max-cost', remaining.toFixed(2), ...(mode === 'change' ? ['--mode', mode] : [])]
      : [
        BUILDER_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', path.join(dir, 'brief.json'),
        '--web-port', String(run.webPort), '--api-port', String(run.apiPort), '--mode', mode,
        '--max-turns', String(Math.max(10, run.limits.turns - run.turns)), '--max-cost', remaining.toFixed(2),
      ];
    if (run.frozen && entry !== PAGES_ENTRY) args.push('--frozen');
    if (mode !== 'build') {
      const file = path.join(dir, `${mode}-${Date.now()}.md`);
      writeFileSync(file, feedback ?? '');
      args.push('--feedback', file);
      // a session to resume only when one Builder session made the app (the page writers' are never resumed)
      if (run.sessionId && mode !== 'change') args.push('--resume', run.sessionId);
    }
    if (mode === 'change' || (mode === 'build' && entry === PAGES_ENTRY)) args.push(...context);
    run.stderr = [];
    let lastOutput = Date.now();
    // a picture list left by an earlier run of this job is not this run's
    if (entry === PAGES_ENTRY && mode === 'build') rmSync(path.join(dir, OWED_SHOTS), { force: true });
    // every line with the time it came (stdout's events and stderr's lines alike)
    const log = stampedLog(path.join(dir, 'builder.log'));
    run.current = spawnGroup('bun', args, {
      cwd: REPO,
      env: { ...claudeChildEnv(), ...buildSkipEnv(), ...(await this.ownerEnv(run)) }, // the subscription by default: no API key reaches the Builder; STUDIO_LIVE / STUDIO_QUALITY / STUDIO_TYPEWATCH pass on
      onLine: (line) => { lastOutput = Date.now(); log.line(line); void this.builderLine(run, line); },
      onErrLine: (line) => { lastOutput = Date.now(); log.line(line); run.stderr.push(line); if (run.stderr.length > 60) run.stderr.shift(); },
    });
    void run.current.done.finally(() => log.end());
    await this.prisma.buildJob.update({ where: { id: run.id }, data: { pid: run.current.child.pid ?? null } });
    // The Builder prints a heartbeat while Claude streams; total silence means the model stopped
    // answering — on a Claude plan, usually because its usage limit was reached.
    const watchdog = setInterval(() => {
      if (Date.now() - lastOutput > STALL_MS) {
        this.stop(run, `Claude stopped answering for ${STALL_MS / 60_000} minutes — your Claude plan’s usage limit has probably been reached. Continue once it resets.`, 'stall');
      }
    }, 30_000);
    const pid = run.current.child.pid;
    const code = await run.current.done;
    clearInterval(watchdog);
    run.current = undefined;
    // a change that ended badly may leave an app:gen it started (its live update) still running: stop it before the
    // app is put back
    if (code !== 0 && mode === 'change') await killGroup(pid, 2000);
    run.costDone = run.cost;
    run.turnsDone = run.turns;
    run.tokensDone = run.tokens;
    this.usage.clearPending(run.id);
    if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
    if (code === 0) return 0;
    if (code === NOT_MINE && entry === PAGES_ENTRY && mode === 'change') return NOT_MINE;
    const tail = run.stderr.map((l) => l.replace(ANSI, '')).filter(Boolean).slice(-4).join(' · ');
    // what the run said about its stop (stop.json) before what its exit code suggests
    const said = readStop(dir) ?? fromExit(code, tail);
    throw new BuildStop(said.detail ? `${said.message} — ${said.detail}` : said.message, undefined, said.kind, { page: said.page, reason: said.reason });
  }

  private async builderLine(run: Run, line: string) {
    let e: ((JobEvent | LiveJobEvent) & Record<string, unknown>) | { type: 'session'; id: string };
    try {
      e = JSON.parse(line);
    } catch {
      return; // plain output: it is in builder.log
    }
    if (!e || typeof e !== 'object' || typeof e.type !== 'string') return;
    if (e.type === 'session') {
      run.sessionId = String((e as { id: string }).id);
      await this.prisma.buildJob.update({ where: { id: run.id }, data: { sessionId: run.sessionId } });
      return;
    }
    if (e.type === 'done') return; // the worker decides when a build is done
    // what the live window shows first (warmLive): each page's address, and the pages the running app has, newest first
    if (e.type === 'build.page') {
      const p = e as { op?: string; id?: string; path?: unknown };
      if (p.op === 'remove' && p.id) run.pagePaths.delete(p.id);
      else if (p.id && typeof p.path === 'string') run.pagePaths.set(p.id, p.path);
    }
    if (e.type === 'build.inapp') {
      const { pages = [], fresh = [] } = e as { pages?: string[]; fresh?: string[] };
      const now = Date.now(), renewed = new Set(fresh), next = new Map<string, number>();
      for (const id of pages) next.set(id, !renewed.has(id) && run.inApp.has(id) ? run.inApp.get(id)! : now);
      run.inApp = next;
    }
    // a one-run Spec has loaded the app's data: its Build's app starts now, while the look and the site map are still made
    if (e.type === 'spec.db' && run.kind === 'SPEC' && (e as { step?: string }).step === 'ready') this.startEarly(run);
    if (e.type === 'build.live') {
      // the page writers want the app running while the rest of the pages are written (each ready page photographed)
      run.liveAsked = true;
      const early = run.live && run.early ? run.starting : undefined;
      if (!early) {
        if (!run.live) this.startLive(run, 'asked');
      } else {
        // started when the data was loaded: once that start is over, kept if it answers (it may have stopped since), else started again
        void early.then((r) => {
          if (!run.cancelled && run.starting === early) this.startLive(run, r.ok ? 'reuse' : 'asked');
        });
      }
      return;
    }
    if (e.type === 'reply') run.reply = String((e as { text?: string }).text ?? '');
    if (e.type === 'usage') {
      // a call that finished: what it spent, into the project's usage
      const u = e as { spend?: ModelSpend[]; session?: string; agent?: string; turns?: number; pending?: number; tokens?: TokenTotals };
      if (u.spend?.length) await this.usage.fromJob(run.id, u).catch((err) => this.log.warn(`usage not recorded: ${(err as Error).message}`));
      // what the calls still running have spent, so the project's figure moves while they run
      this.usage.setPending(run.id, run.projectId, Number(u.pending ?? 0));
      // Each builder process reports its own totals; add the runs already finished.
      run.turns = run.turnsDone + Number(e.turns ?? 0);
      run.cost = run.costDone + Number(e.costUsd ?? 0);
      run.tokens = addTokens(run.tokensDone, u.tokens);
      await this.emit(run, { type: 'usage', turns: run.turns, costUsd: Math.round(run.cost * 100) / 100, pending: Math.round(Number(u.pending ?? 0) * 100) / 100, tokens: run.tokens });
      if (run.cost > run.limits.costUsd) this.stop(run, `Stopped at the $${run.limits.costUsd} cost limit`, 'cost');
      return;
    }
    if (LIVE.has(e.type)) return this.jobs.broadcast(run.id, e as LiveJobEvent);
    if (!FORWARD.has(e.type)) return;
    // the words a person reads on the Build page are cut here, whatever the builder sent: a fixer's reason for a failed page
    if (e.type === 'build.page' && 'reason' in e) e = { ...e, reason: cleanReason(e.reason) };
    if (e.type === 'spec.say') {   // the editor's closing sentence: cleaned as a website plan's line is, kept for the edit's `done`
      const text = cleanSay(e.text);
      if (!text) return;
      run.say = text;
      e = { type: 'spec.say', text };
    }
    if (e.type === 'spec.title') {   // the name of a spec edit's version, cut as a title is
      const title = cleanSpecTitle(e.title);
      if (!title) return;
      e = { type: 'spec.title', title };
    }
    if (e.type === 'build.lead') {   // the page it begins with must name one; its reason is read as every reason is
      const lead = cleanLead(e);
      if (!lead) return;
      e = { type: 'build.lead', ...lead };
    }
    await this.emit(run, e as JobEvent);
  }

  /* ---------- start the app, with fix rounds ---------- */

  private async verify(run: Run) {
    for (;;) {
      if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
      await this.phase(run, 'start', 'Starting the app');
      // an app the build already started while the pages were written (build.live, or when its data was loaded) is kept when it
      // answers within 20 s, not restarted
      const reuse = run.live && this.preview.isRunning(run.slug);
      run.live = false;
      const started = await this.preview.start(run.slug, run.webPort, run.apiPort, { stop: () => run.cancelled, ...(reuse ? { reuse: 20_000 } : {}) });
      if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
      let problems: string[] = [];
      if (!started.ok) {
        await this.emit(run, { type: 'gate', gate: 'run', ok: false, errors: 1, warnings: 0, detail: `The app didn’t answer on :${run.webPort} / :${run.apiPort}` });
        await this.emit(run, { type: 'note', text: 'The app didn’t start; sending its log back to the builder' });
        problems = ['The generated app did not start (web and API must answer). The end of its dev log:', started.logTail];
      } else {
        // Running on its ports = done: it stays up as the project's preview (its home page is photographed
        // in the background for the Build page's ready card and the project list)
        await this.emit(run, { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 0, detail: `Web on :${run.webPort} · API on :${run.apiPort}` });
        await this.emit(run, { type: 'note', text: `Running — web on :${run.webPort}, API on :${run.apiPort}` });
      }
      if (!problems.length) return;
      if (run.fixRounds >= run.limits.gateRounds) {
        throw new BuildStop(`The checks still fail after ${run.fixRounds} fix round${run.fixRounds === 1 ? '' : 's'}: ${problems.slice(0, 3).join(' · ').slice(0, 600)}`, `Stopped after ${run.fixRounds} fix rounds.`);
      }
      run.fixRounds += 1;
      await this.prisma.buildJob.update({ where: { id: run.id }, data: { fixRounds: run.fixRounds } });
      await this.emit(run, { type: 'note', text: `Round ${run.fixRounds} of ${run.limits.gateRounds}: sending ${problems.length} line${problems.length === 1 ? '' : 's'} of findings back to the builder` });
      await this.preview.stop(run.slug);
      await this.builder(run, 'fix', problems.join('\n'));
    }
  }

  /* ---------- results ---------- */

  private summary(run: Run) {
    const b = run.brief;
    const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;
    return `Built and running. ${n(b.screens.length, 'screen')}, ${n(b.records.length, 'record')}, ${n(b.lifecycles.length, 'lifecycle')}${run.fixRounds ? `; passed after ${n(run.fixRounds, 'fix round')}` : ''}. Running on :${run.webPort}.`;
  }

  /**
   * A complex app's main journeys, through its real screens against a throwaway database: what the page writers wired up
   * either does what the rules say or is listed as not working. It doesn't stop the person getting their app.
   */
  private async proveJourneys(run: Run): Promise<JourneyResult | undefined> {
    const file = path.join(SPECS, run.slug, 'proof.json');
    const proof = (() => {
      try {
        return JSON.parse(readFileSync(file, 'utf8')) as { tier?: string } & Record<string, unknown>;
      } catch {
        return null;
      }
    })();
    if (proof?.tier !== 'complex') return undefined;
    const started = Date.now();
    const out = path.join(jobDir(run.id), 'proof-browser.json');
    const pw = playwrightEntry();
    const lines: string[] = [];
    const test = spawnGroup('bun', ['src/cli.ts', 'app:test', run.slug, '--fresh', `--browser=http://localhost:${run.webPort}`, `--out=${out}`], {
      cwd: path.join(REPO, 'tools', 'modctl'),
      env: crawlEnv(pw),   // as the crawl: it never calls Claude, so it never gets the key
      log: path.join(jobDir(run.id), 'proof.log'),
      onLine: (l) => lines.push(l.replace(ANSI, '')),
    });
    await test.done;
    let browser: { passed: number; failed: number; results: { id: string; name: string; ok: boolean; error?: string }[] } | null = null;
    try {
      browser = JSON.parse(readFileSync(out, 'utf8'));
    } catch {
      this.log.warn(`browser proof wrote no results for ${run.slug}: ${lines.slice(-3).join(' | ')}`);
    }
    writeFileSync(file, `${JSON.stringify({ ...proof, browser: browser ?? { error: lines.slice(-3).join(' ').slice(0, 400) } }, null, 2)}\n`);
    const seconds = Math.round((Date.now() - started) / 1000);
    if (!browser) return { error: lines.slice(-3).join(' ').slice(0, 300) || 'no results', seconds };
    return { passed: browser.passed, failed: browser.failed, failing: browser.results.filter((r) => !r.ok).map((r) => r.name).slice(0, 20), seconds };
  }

  /** What isn't proven or can't be done, read from what the build wrote down; else the older list in elements.md. */
  private gaps(slug: string): string[] {
    try {
      const p = JSON.parse(readFileSync(path.join(SPECS, slug, 'proof.json'), 'utf8')) as {
        gaps?: { need: string; why: string }[];
        unproven?: { message: string }[];
        browser?: { results?: { name: string; ok: boolean }[]; error?: string };
      };
      const list = [
        // the build's own (a component no page holds, a simplified page) say it all in `need`
        ...(p.gaps ?? []).map((g) => (g.why.startsWith('build:') ? `Not built: ${g.need}` : `Can't do yet: ${g.need} (${g.why})`)),
        ...(p.unproven ?? []).map((u) => `Not proven: ${u.message}`),
        ...(p.browser?.results ?? []).filter((r) => !r.ok).map((r) => `Doesn't work on screen yet: ${r.name}`),
        ...(p.browser?.error ? [`The main journeys could not be played: ${p.browser.error}`] : []),
      ];
      if (list.length) return list.map((x) => x.slice(0, 240)).slice(0, 20);
    } catch {
      /* no proof yet: an older app */
    }
    try {
      const md = readFileSync(path.join(SPECS, slug, 'elements.md'), 'utf8');
      return md
        .split('\n')
        .map((l) => /^\|\s*([CD]\d+)\s*\|\s*([^|]+)\|\s*([^|]*)\|?/.exec(l))
        .filter((m): m is RegExpExecArray => !!m)
        .map((m) => `${m[1]} ${m[2].replace(/[`*]/g, '').trim()}${m[3].trim() ? ` — ${m[3].replace(/[`*]/g, '').trim()}` : ''}`.slice(0, 160))
        .slice(0, 8);
    } catch {
      return [];
    }
  }
}
