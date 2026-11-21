import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { seededLogins } from '../logins';
import { BUILDER_ENTRY, CRAWL, PAGES_ENTRY, REPO, SPECS, SPEC_ENTRY, buildSkipEnv, claudeChildEnv, claudeProblem, jobDir, playwrightEntry } from '../paths';
import { PreviewService } from '../preview.service';
import { killGroup, listening, spawnGroup, waitHttp, type Running } from '../proc';
import { SettingsService, type Limits } from '../settings.service';
import { LOOK_REQUEST, briefSchema, demoKey, lookKey, type Brief, type JobEvent, type LiveJobEvent, type ModelSpend, type PhaseKey, type StopKind, type TokenTotals } from '../shared';
import { SiteRun, SiteWorker } from '../site/site-worker';
import { UsageService } from '../usage.service';
import { JobsService } from './jobs.service';
import { fromExit, readStop, resumeInfo, stopSummary } from './stop-reason';

/** One build in flight. */
class Run {
  cancelled = false;
  /** The app was started while the pages were still written (build.live): it needn't be started again. */
  live = false;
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
  ) {}
}

const addTokens = (a: TokenTotals, b: Partial<TokenTotals> | undefined): TokenTotals => ({
  input: a.input + (b?.input ?? 0), output: a.output + (b?.output ?? 0), cacheRead: a.cacheRead + (b?.cacheRead ?? 0), cacheWrite: a.cacheWrite + (b?.cacheWrite ?? 0),
});

class BuildStop extends Error {
  constructor(message: string, readonly summary?: string, readonly kind: StopKind = 'unresolved') {
    super(message);
  }
}

const ANSI = /\u001b\[[0-9;]*m/g;
/** A complex app's main journeys played through its screens after Ready (qa.json's `journeys`). */
type JourneyResult = { passed?: number; failed?: number; failing?: string[]; error?: string; seconds?: number };
/** Builder and spec-runner events stored and relayed as they are (`usage`, `session`, `done` are handled apart). */
const FORWARD = new Set([
  'phase', 'note', 'file', 'gate', 'screenshot', 'error', 'activity', 'lane', 'build.plan', 'build.design', 'build.page', 'build.shot', 'build.agent', 'reply',
  'spec.base', 'spec.plan', 'spec.snapshot', 'spec.roles', 'spec.entity', 'spec.workflow', 'spec.seed', 'spec.issue', 'spec.check', 'spec.look',
  'spec.screens', 'spec.direction',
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
  private polling = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly preview: PreviewService,
    private readonly settings: SettingsService,
    private readonly usage: UsageService,
    private readonly sites: SiteWorker,
  ) {}

  async onModuleInit() {
    // a website's one-run Build is started by its Plan, beside the queue: it is a run like any other here
    this.sites.onCompanion = (run, done) => { this.runs.set(run.id, run); void done.finally(() => this.runs.delete(run.id)); };
    this.jobs.onCancel = (id) => this.cancel(id);
    // A build can't survive the API that drove it: close any left RUNNING.
    const stale = await this.prisma.buildJob.findMany({ where: { status: 'RUNNING' }, include: { project: { select: { kind: true } } } });
    for (const j of stale) {
      if (j.project.kind === 'SITE' && j.kind !== 'EXPLORE') {
        // a website keeps what it wrote: running it again picks it up (finished sections, pages already planned)
        const said = j.kind === 'LOOK' ? 'Studio restarted while the design was being made. It is made again when the brief changes, or at Approve.' : 'Stopped: Studio restarted while this ran. Run it again: what was already written is kept.';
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
        ...(r ? { stop: { kind: 'restart' as const, resumable: r.ok, ready: r.ready, total: r.total } } : {}),
      });
      await this.jobs.finish(j.id, 'FAILED', 'The API restarted during this build');
    }
    this.timer = setInterval(() => void this.poll(), 2000);
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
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
        const claimed = await this.prisma.buildJob.updateMany({ where: { id: next.id, status: 'QUEUED' }, data: { status: 'RUNNING', startedAt: new Date() } });
        if (claimed.count !== 1) continue;
        // a website runs its own pipeline: nothing below (an app's Brief, its Spec) applies to it
        if (next.project.kind === 'SITE') {
          await this.startSite(next);
          continue;
        }
        const brief = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: next.projectId, version: next.briefVersion } } });
        const limits = await this.settings.limits();
        const frozen = next.kind !== 'SPEC' && !!(await this.prisma.buildJob.findFirst({ where: { projectId: next.projectId, kind: 'SPEC', approvedAt: { not: null } } }));
        const run = new Run(next.id, next.projectId, next.project.slug, briefSchema.parse(brief?.data ?? {}), next.webPort, next.apiPort, limits, next.kind as Exclude<typeof next.kind, 'EXPLORE'>, next.prompt, frozen, next.ref, next.pagePath);
        this.runs.set(next.id, run);
        void this.execute(run).finally(() => this.runs.delete(next.id));
      }
      // a website's Plan never waits behind its own design: it starts beside the LOOK it follows, even at concurrency 1
      const designing = [...this.runs.values()].filter((r): r is SiteRun => r instanceof SiteRun && r.kind === 'LOOK').map((r) => r.projectId);
      if (designing.length && this.runs.size >= concurrency) {
        const lent = await this.prisma.buildJob.findFirst({ where: { status: 'QUEUED', kind: 'SPEC', projectId: { in: designing } }, orderBy: { createdAt: 'asc' }, include: { project: true } });
        if (lent?.project.kind === 'SITE') {
          const claimed = await this.prisma.buildJob.updateMany({ where: { id: lent.id, status: 'QUEUED' }, data: { status: 'RUNNING', startedAt: new Date() } });
          if (claimed.count === 1) await this.startSite(lent);
        }
      }
    } catch (e) {
      this.log.error(`poll failed: ${(e as Error).message}`);
    } finally {
      this.polling = false;
    }
  }

  private async startSite(next: Parameters<SiteWorker['begin']>[0]) {
    const run = await this.sites.begin(next, await this.settings.limits());
    this.runs.set(next.id, run);
    void this.sites.execute(run).finally(() => this.runs.delete(next.id));
  }

  /** Cancels a running build (kills what it started) or a queued one. */
  async cancel(jobId: string) {
    const run = this.runs.get(jobId);
    if (run) {
      this.stop(run, 'Cancelled by you', 'user');
      return;
    }
    const j = await this.prisma.buildJob.findUnique({ where: { id: jobId } });
    if (j?.status === 'QUEUED') {
      await this.jobs.emit(jobId, { type: 'error', message: 'Cancelled by you', phase: 'queued' });
      await this.jobs.emit(jobId, { type: 'done', ok: false, summary: 'Cancelled before it started.', gaps: [] });
      await this.jobs.finish(jobId, 'CANCELLED', 'Cancelled by you');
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
    if (run.kind === 'SPEC') return this.executeSpec(run);
    if (run.kind === 'LOOK') return this.executeLook(run);
    if (run.kind === 'CHANGE') return this.executeChange(run);
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`, 'time'), run.limits.minutes * 60_000);
    try {
      const problem = claudeProblem();
      if (problem) throw new BuildStop(problem, 'Not started: Claude access isn’t set up.', 'setup');
      if (!existsSync(BUILDER_ENTRY)) throw new BuildStop('The builder (studio/builder/src/builder.ts) is not installed.');
      writeFileSync(path.join(jobDir(run.id), 'brief.json'), JSON.stringify(run.brief, null, 2));

      // an approved spec with its look: the page writers, several at once, each page checked as it lands — or, continuing
      // a stopped build (`ref`), only what it hadn't finished. Following its Spec (one run), the writers start while the
      // Spec still works: each page the moment its map is ready
      const pages = !!run.follow || this.writesPages(run);
      const extra = pages ? [...(run.follow ? ['--follow', run.follow] : []), ...(await this.continueArgs(run))] : [];
      await this.builder(run, 'build', undefined, pages ? PAGES_ENTRY : BUILDER_ENTRY, extra);
      await this.verify(run);
      // a complex app's main journeys are played through its screens after Ready, in the background check below
      // (they still run, and what they find is shown on the Build page; they no longer hold the app back)

      await this.phase(run, 'done', 'Done');
      await this.emit(run, { type: 'done', ok: true, summary: this.summary(run), webPort: run.webPort, apiPort: run.apiPort, gaps: this.gaps(run.slug) });
      await this.jobs.finish(run.id, 'PASSED');
      this.preview.touch(run.slug);
      // ready now; the main journeys played and every page opened as every role in the background, for the Build page to show
      if (pages) void this.qa(run);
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
        stop: { kind, resumable: r.ok, ready: r.ready, total: r.total, detail: message.slice(0, 600) },
      });
      await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
      await this.preview.stop(run.slug);
    } finally {
      clearTimeout(deadline);
      this.usage.clearPending(run.id);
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
        args.push('--mode', 'edit', '--prompt', path.join(dir, 'change.md'));
      }
      if (oneRun) await this.startCompanion(run, brief, dir);
      run.stderr = [];
      run.current = spawnGroup('bun', args, {
        cwd: REPO,
        log: path.join(dir, 'spec.log'),
        env: claudeChildEnv(),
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
      // its Build goes on at once: what it waits for is on disk, not in the job's rows
      this.endSpec(run, true);
      await this.emit(run, {
        type: 'done', ok: true, gaps: [],
        summary: run.prompt ? 'The change is in the spec, checked and seeded.'
          : oneRun ? 'The data model, workflows, look, demo data and site map are ready and checked; the pages are being built from them.'
          : 'The data model and workflows are written, checked and seeded. Review them, then approve the spec to build the app.',
      });
      await this.jobs.finish(run.id, 'PASSED');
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
   * generated after the Spec ends. A Build that can't be made leaves the Spec as it is (it can still be approved).
   */
  private async startCompanion(spec: Run, brief: Brief, dir: string): Promise<void> {
    try {
      const row = await this.jobs.startCompanion(spec.id);
      const b = new Run(row.id, spec.projectId, spec.slug, brief, row.webPort, row.apiPort, await this.settings.limits(), 'BUILD', null, true, spec.id, null);
      b.follow = dir;
      this.runs.set(row.id, b);
      void this.execute(b).finally(() => this.runs.delete(row.id));
      await this.emit(spec, { type: 'note', text: `Build #${row.number} follows this run: each page is written as soon as its map is ready` });
    } catch (e) {
      this.log.warn(`the build of ${spec.slug} couldn't start beside its spec: ${(e as Error).message}`);
    }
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
   * them (a running LOOK job), which the Spec follows lane by lane instead of waiting for it.
   */
  private async briefAndPrep(run: Run): Promise<{ brief: Brief; prep: string | null }> {
    const row = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: run.projectId, version: (await this.prisma.buildJob.findUnique({ where: { id: run.id }, select: { briefVersion: true } }))!.briefVersion } } });
    const brief = row ? briefSchema.parse(row.data) : run.brief;
    const prep = await this.prisma.buildJob.findFirst({ where: { projectId: run.projectId, kind: 'LOOK', status: { in: ['QUEUED', 'RUNNING'] } } });
    if (!prep) return { brief, prep: null };
    // one that hasn't started does nothing the Spec can't do itself, at once
    if (prep.status === 'QUEUED') { await this.cancel(prep.id); return { brief, prep: null }; }
    return { brief, prep: jobDir(prep.id) };
  }

  /* ---------- a LOOK: the app's look, designed for its Brief before Approve ---------- */

  private async executeLook(run: Run) {
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`, 'time'), run.limits.minutes * 60_000);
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
      ], {
        cwd: REPO,
        log: path.join(dir, 'look.log'),
        env: claudeChildEnv(),
        onLine: (line) => void this.builderLine(run, line),
        onErrLine: (line) => { run.stderr.push(line); if (run.stderr.length > 60) run.stderr.shift(); },
      });
      await this.prisma.buildJob.update({ where: { id: run.id }, data: { pid: run.current.child.pid ?? null } });
      const code = await run.current.done;
      run.current = undefined;
      if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
      // the look and the demo rows, whichever were made: each goes into the Brief it was made for (and any later draft)
      const read = (name: string) => (existsSync(path.join(dir, name)) ? (JSON.parse(readFileSync(path.join(dir, name), 'utf8')) as Record<string, unknown>) : null);
      const look = read('look.out.json');
      const seed = read('demo.out.json');
      if (code !== 0 || (!look && !seed)) {
        const tail = run.stderr.map((l) => l.replace(ANSI, '')).filter(Boolean).slice(-3).join(' · ');
        throw new BuildStop(`The brief couldn’t be prepared (exit ${code})${tail ? `: ${tail}` : '.'}`, 'Not prepared yet: the Spec stage will make the look and the demo data.');
      }
      const rows = await this.prisma.brief.findMany({ where: { projectId: run.projectId, version: { gte: (await this.prisma.buildJob.findUnique({ where: { id: run.id }, select: { briefVersion: true } }))!.briefVersion } } });
      for (const row of rows) {
        const data = row.data as Record<string, unknown> & { demo?: Record<string, unknown> };
        // only into a Brief they were made for: one that changed since (answers came in) gets its own from the next job
        const parsed = briefSchema.parse(data);
        const fitsLook = !!look && look.key === lookKey(parsed);
        const fitsSeed = !!seed && seed.briefKey === demoKey(parsed);
        if (!fitsLook && !fitsSeed) continue;
        await this.prisma.brief.update({ where: { id: row.id }, data: { data: { ...data, ...(fitsLook ? { look } : {}), ...(fitsSeed ? { demo: { ...(data.demo ?? {}), seed } } : {}) } as never } });
      }
      const made = [look ? 'the look' : '', seed ? 'the demo data' : ''].filter(Boolean).join(' and ');
      await this.emit(run, { type: 'done', ok: true, summary: `${made.charAt(0).toUpperCase()}${made.slice(1)} ${look && seed ? 'are' : 'is'} ready in the brief.`, gaps: [] });
      await this.jobs.finish(run.id, 'PASSED');
      passed = true;
    } catch (e) {
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      await this.emit(run, { type: 'done', ok: false, summary: e instanceof BuildStop && e.summary ? e.summary : 'No look yet: the Spec stage will design it.', gaps: [] });
      await this.jobs.finish(run.id, run.cancelled && run.reason === 'Cancelled by you' ? 'CANCELLED' : 'FAILED', message);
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
      copyFileSync(manifest, before);
      writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(run.brief, null, 2));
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
      await this.phase(run, 'done', 'Done');
      await this.emit(run, { type: 'done', ok: true, summary: run.reply || 'The change is live.', gaps: [] });
      await this.jobs.finish(run.id, 'PASSED');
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

  /** A change's context for its runner: the page the person is looking at (--page), the conversation so far (--history). */
  private async changeContext(run: Run): Promise<string[]> {
    const args = run.pagePath ? ['--page', run.pagePath] : [];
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
      select: { id: true, number: true, prompt: true, reply: true, title: true, status: true, needsSpec: true, unchanged: true, ref: true },
    });
    const numberOf = new Map(rows.map((r) => [r.id, r.number]));
    const undos = rows.filter((r) => r.ref && r.status === 'PASSED').map((r) => ({ from: numberOf.get(r.ref!) ?? Infinity, at: r.number }));
    const undone = (n: number) => undos.some((u) => n >= u.from && n < u.at);
    return rows.filter((r) => !r.ref).slice(-HISTORY).map((r) => ({
      asked: r.prompt ?? '',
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
          env: { ...process.env, ...(pw ? { EDGE_PLAYWRIGHT: pw } : {}) },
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
      const visits = lines.filter((l) => / page visits, /.test(l)).reduce((n, l) => n + Number(/(\d+) page visits/.exec(l)?.[1] ?? 0), 0);
      writeFileSync(file, JSON.stringify({ status: visits || !code ? 'done' : 'failed', visits, issues, seconds: Math.round((Date.now() - started) / 1000), ...(journeys ? { journeys } : {}) }));
    } catch (e) {
      writeFileSync(file, JSON.stringify({ status: 'failed', error: (e as Error).message.slice(0, 300), ...(journeys ? { journeys } : {}) }));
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
    // --seed: the preview keeps running and reloads with it.
    if (mode !== 'change') await this.preview.stop(run.slug);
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
    run.current = spawnGroup('bun', args, {
      cwd: REPO,
      log: path.join(dir, 'builder.log'),
      env: { ...claudeChildEnv(), ...buildSkipEnv() }, // the subscription by default: no API key reaches the Builder; STUDIO_LIVE / STUDIO_QUALITY pass on
      onLine: (line) => { lastOutput = Date.now(); void this.builderLine(run, line); },
      onErrLine: (line) => { lastOutput = Date.now(); run.stderr.push(line); if (run.stderr.length > 60) run.stderr.shift(); },
    });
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
    throw new BuildStop(said.detail ? `${said.message} — ${said.detail}` : said.message, undefined, said.kind);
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
    if (e.type === 'build.live') {
      // the page writers want the app running while the rest of the pages are written (each ready page photographed)
      if (!run.live) {
        run.live = true;
        void this.preview
          .start(run.slug, run.webPort, run.apiPort, { stop: () => run.cancelled })
          .then(async (r) => {
            run.live = r.ok;
            // the Build page links each ready page to the running app
            if (r.ok) await this.emit(run, { type: 'build.app', webUrl: `http://localhost:${run.webPort}` });
          })
          .catch(() => { run.live = false; });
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
    if (FORWARD.has(e.type)) await this.emit(run, e as JobEvent);
  }

  /* ---------- start the app, with fix rounds ---------- */

  private async verify(run: Run) {
    for (;;) {
      if (run.cancelled) throw new BuildStop(run.reason, undefined, run.stopKind ?? 'user');
      await this.phase(run, 'start', 'Starting the app');
      // an app the build already started while the pages were written (build.live) is only looked at, not restarted
      const already = run.live && this.preview.isRunning(run.slug) && (await waitHttp(`http://localhost:${run.apiPort}/apis/v1/health`, 20_000)) && (await waitHttp(`http://localhost:${run.webPort}/`, 20_000));
      run.live = false;
      const started = already ? { ok: true, logTail: '' } : await this.preview.start(run.slug, run.webPort, run.apiPort, { stop: () => run.cancelled });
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
      env: { ...process.env, ...(pw ? { EDGE_PLAYWRIGHT: pw } : {}) },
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
