import { Injectable, Logger } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { BuildJob, Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JobsService } from '../jobs/jobs.service';
import { REPO, SITE_BUILD_ENTRY, SITE_CHANGE_ENTRY, SITE_EXPLORE_ENTRY, SITE_PLAN_ENTRY, claudeChildEnv, claudeProblem, designLibraryEnv, jobDir } from '../paths';
import { PreviewService } from '../preview.service';
import { killGroup, listening, spawnGroup, type Running } from '../proc';
import type { Limits } from '../settings.service';
import { LOOK_REQUEST, emptySiteBrief, exploreResultSchema, siteLookKey, sitePreparedSchema, type ExploreResult, type JobEvent, type LiveJobEvent, type ModelSpend, type PhaseKey, type SiteBrief, type StopKind, type TokenTotals } from '../shared';
import { UsageService } from '../usage.service';
import { SiteService, siteOneRun } from './site.service';
import { restoreSnapshot } from './snapshot';
import { exploreAllow } from './source-url';

/** One website job in flight. WorkerService cancels it through `cancelled`, `reason` and `current`, like an app's. */
export class SiteRun {
  cancelled = false;
  reason = '';
  /** Why it stopped, as WorkerService records it for every kind of run. */
  stopKind: StopKind = 'user';
  current?: Running;
  phase: PhaseKey = 'queued';
  costDone = 0;
  cost = 0;
  turnsDone = 0;
  turns = 0;
  tokensDone: TokenTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  tokens: TokenTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  stderr: string[] = [];
  /** The site's dev server, started as soon as its folder is ready. */
  site?: Promise<void>;
  reply = '';
  briefVersion = 0;
  /** A Plan approved with its Brief (one run): the Build follows it. */
  approved = false;
  /** The one run's Build: the Plan's job folder it follows. */
  follow: string | null = null;
  constructor(
    readonly id: string, readonly projectId: string, readonly slug: string, readonly brief: SiteBrief, readonly webPort: number, readonly limits: Limits,
    readonly kind: 'SPEC' | 'BUILD' | 'CHANGE' | 'EXPLORE' | 'LOOK', readonly number: number, readonly prompt: string | null, readonly ref: string | null, readonly pagePath: string | null,
  ) {}
}

class SiteStop extends Error {
  constructor(message: string, readonly summary?: string) {
    super(message);
  }
}

type Done = { summary: string; webPort?: number; gaps?: string[] };

const ANSI = /\u001b\[[0-9;]*m/g;
/** The site runners' events, stored and relayed as they are (`usage`, `done` are handled apart). */
const FORWARD = new Set(['phase', 'note', 'error', 'activity', 'build.agent', 'reply', 'spec.check', 'site.plan', 'site.look', 'site.page', 'site.gate', 'site.section', 'step', 'say', 'live', 'change.shot', 'site.visit', 'site.found', 'site.brief']);
const LIVE = new Set(['change.thinking', 'site.thinking', 'site.draft']);
/** A runner that prints nothing (not even its streaming heartbeat) for this long has stalled. */
const STALL_MS = 12 * 60_000;
const HISTORY = 8;

const addTokens = (a: TokenTotals, b: Partial<TokenTotals> | undefined): TokenTotals => ({
  input: a.input + (b?.input ?? 0), output: a.output + (b?.output ?? 0), cacheRead: a.cacheRead + (b?.cacheRead ?? 0), cacheWrite: a.cacheWrite + (b?.cacheWrite ?? 0),
});

/**
 * Runs a website's jobs. SPEC: the Plan. BUILD: the writers and checks, then the site started and every page and
 * form visited, with fix rounds. CHANGE: a change from the Preview, or an undo. The runners (studio/builder/src/site)
 * are spawned like an app's and report the same way; nothing here touches an app's job.
 */
@Injectable()
export class SiteWorker {
  private readonly log = new Logger('SiteWorker');

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly preview: PreviewService,
    private readonly usage: UsageService,
    private readonly sites: SiteService,
  ) {}

  async begin(next: BuildJob & { project: ProjectRow }, limits: Limits) {
    const row = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: next.projectId, version: next.briefVersion } } });
    const brief = row ? this.sites.briefData(row, next.project.slug) : emptySiteBrief();
    const run = new SiteRun(next.id, next.projectId, next.project.slug, brief, next.webPort, limits, next.kind, next.number, next.prompt, next.ref, next.pagePath);
    run.briefVersion = next.briefVersion;
    // approved before it started: a Plan approved with its Brief, not one approved after it passed
    run.approved = !!next.approvedAt && !next.prompt && (!next.startedAt || next.approvedAt <= next.startedAt);
    return run;
  }

  /** The runs in flight, so a one run's Plan and Build can stop each other. */
  private readonly active = new Map<string, SiteRun>();
  /** WorkerService's hook: a one run's Build is a run like any other (cancel and shutdown reach it). */
  onCompanion?: (run: SiteRun, done: Promise<void>) => void;

  execute(run: SiteRun) {
    this.active.set(run.id, run);
    const body = run.kind === 'EXPLORE' ? this.guarded(run, () => this.explore(run))
      : run.kind === 'LOOK' ? this.guarded(run, () => this.prepare(run)).then(() => this.afterLook(run))
      : run.kind === 'SPEC' ? this.guarded(run, () => this.plan(run))
      : run.kind === 'CHANGE' ? this.guarded(run, () => (run.ref ? this.undo(run) : this.change(run)), () => this.fellBack(run))
      : this.guarded(run, () => this.build(run), () => this.preview.stop(run.slug));
    return body.finally(() => this.active.delete(run.id));
  }

  private stop(run: SiteRun, reason: string) {
    if (run.cancelled) return;
    run.cancelled = true;
    run.reason = reason;
    void killGroup(run.current?.child.pid);
  }

  private emit(run: SiteRun, e: JobEvent) {
    if (e.type === 'phase') run.phase = e.phase;
    return this.jobs.emit(run.id, e);
  }

  private phase(run: SiteRun, phase: PhaseKey, label: string) {
    return this.emit(run, { type: 'phase', phase, label });
  }

  /** A job from start to finish: its time limit, its result, and the same ending whatever stopped it. */
  private async guarded(run: SiteRun, body: () => Promise<Done>, onFail?: () => unknown) {
    const deadline = setTimeout(() => this.stop(run, run.kind === 'EXPLORE' ? `This took longer than the ${run.limits.minutes}-minute limit in Settings, and nothing was saved. Raise it there and try again, or use the interview instead.` : `Stopped at the ${run.limits.minutes}-minute limit`), run.limits.minutes * 60_000);
    try {
      if (!run.ref) {
        const problem = claudeProblem();
        if (problem) throw new SiteStop(problem, 'Not started: Claude access isn’t set up.');
      }
      const r = await body();
      // a page refetches when it hears `done`: for a read site, the job must already say what it ended as
      if (run.kind === 'EXPLORE') await this.jobs.finish(run.id, 'PASSED');
      await this.emit(run, { type: 'done', ok: true, summary: r.summary, ...(r.webPort ? { webPort: r.webPort } : {}), gaps: r.gaps ?? [] });
      if (run.kind !== 'EXPLORE') await this.jobs.finish(run.id, 'PASSED');
    } catch (e) {
      const cancelled = run.cancelled && run.reason === 'Cancelled by you';
      const message = run.cancelled ? run.reason : e instanceof SiteStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof SiteStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await Promise.resolve(onFail?.()).catch((err) => this.log.warn(`${run.slug}: ${(err as Error).message}`));
      if (run.kind === 'EXPLORE') await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
      await this.emit(run, { type: 'error', message, phase: run.phase });
      await this.emit(run, { type: 'done', ok: false, summary: e instanceof SiteStop && e.summary ? e.summary : cancelled ? 'Cancelled before it finished.' : `Stopped during “${run.phase}”.`, gaps: [] });
      if (run.kind !== 'EXPLORE') await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
    } finally {
      clearTimeout(deadline);
      this.usage.clearPending(run.id);
    }
  }

  /* ---------- a runner process ---------- */

  private async runner(run: SiteRun, args: string[], logName: string, gaveUp: string) {
    if (run.cancelled) throw new SiteStop(run.reason);
    run.stderr = [];
    let last = Date.now();
    run.current = spawnGroup('bun', args, {
      cwd: REPO,
      log: path.join(jobDir(run.id), logName),
      env: { ...claudeChildEnv(), ...designLibraryEnv(), ...(process.env.STUDIO_CHROME ? { STUDIO_CHROME: process.env.STUDIO_CHROME } : {}), ...Object.fromEntries((['PIXABAY_API_KEY', 'PEXELS_API_KEY', 'SKETCHFAB_API_TOKEN', 'MESHY_API_KEY'] as const).filter((k) => process.env[k]).map((k) => [k, process.env[k]])) },
      // a line the database won't take must never take the API down with it
      onLine: (line) => { last = Date.now(); void this.line(run, line).catch((e) => this.log.warn(`${run.slug}: a line was dropped: ${(e as Error).message}`)); },
      onErrLine: (line) => { last = Date.now(); run.stderr.push(line); if (run.stderr.length > 60) run.stderr.shift(); },
    });
    await this.prisma.buildJob.update({ where: { id: run.id }, data: { pid: run.current.child.pid ?? null } });
    const watchdog = setInterval(() => {
      if (Date.now() - last > STALL_MS) this.stop(run, `Claude stopped answering for ${STALL_MS / 60_000} minutes — your Claude plan’s usage limit has probably been reached. Try again once it resets.`);
    }, 30_000);
    const code = await this.exited(run, run.current);
    clearInterval(watchdog);
    run.current = undefined;
    run.costDone = run.cost;
    run.turnsDone = run.turns;
    run.tokensDone = run.tokens;
    this.usage.clearPending(run.id);
    if (run.cancelled) throw new SiteStop(run.reason);
    if (code === 0) return;
    const tail = run.stderr.map((l) => l.replace(ANSI, '')).filter(Boolean).slice(-3).join(' · ');
    if (code === 2) throw new SiteStop(`${gaveUp}${tail ? `: ${tail}` : '.'}`.slice(0, 900), gaveUp);
    throw new SiteStop(`The run stopped unexpectedly (exit ${code})${tail ? `: ${tail}` : '.'}`.slice(0, 900));
  }

  /**
   * The runner's end. `done` waits for its output to close, which something it left behind can hold open for minutes
   * after the work is finished, so once it has exited it gets a moment to flush, and what is left is cleared away.
   */
  private async exited(run: SiteRun, r: Running): Promise<number> {
    let gone!: (code: number) => void;
    const after = new Promise<number>((resolve) => { gone = resolve; });
    r.child.once('exit', (code, signal) => {
      setTimeout(() => {
        const pid = r.child.pid;
        if (pid && r.child.stdout && !r.child.stdout.destroyed) {
          let who = '';
          try { who = execFileSync('pgrep', ['-g', String(pid), '-fl'], { encoding: 'utf8' }); } catch { /* nothing left in its group */ }
          this.log.warn(`${run.slug}: the runner exited but its output stayed open. Still in its group: ${who.slice(0, 800) || 'nothing'}`);
          void killGroup(pid);
        }
        gone(code ?? (signal ? 143 : 1));
      }, 1500);
    });
    return Promise.race([r.done, after]);
  }

  private async line(run: SiteRun, line: string) {
    let e: (JobEvent | LiveJobEvent) & Record<string, unknown>;
    try {
      e = JSON.parse(line);
    } catch {
      return; // plain output: it is in the log
    }
    if (!e || typeof e !== 'object' || typeof e.type !== 'string' || e.type === 'done') return;
    if (e.type === 'reply') run.reply = String((e as { text?: string }).text ?? '');
    // what a page loads as a picture can only be one of this job's own
    if (e.type === 'site.visit' || e.type === 'site.found') {
      const pic = (e as { shot?: unknown; thumb?: unknown }).shot ?? (e as { thumb?: unknown }).thumb;
      if (pic !== undefined && !(typeof pic === 'string' && pic.startsWith(`/studio/jobs/${run.id}/shots/page-`) && /^[A-Za-z0-9_-]+\.(png|jpg)$/.test(pic.split('/').pop() ?? ''))) return;
    }
    if ((e.type as string) === 'site.scaffolded') { run.site ??= this.startLive(run); return; }
    if (e.type === 'usage') {
      const u = e as { spend?: ModelSpend[]; session?: string; agent?: string; turns?: number; pending?: number; tokens?: TokenTotals };
      if (u.spend?.length) await this.usage.fromJob(run.id, u).catch((err) => this.log.warn(`usage not recorded: ${(err as Error).message}`));
      this.usage.setPending(run.id, run.projectId, Number(u.pending ?? 0));
      run.turns = run.turnsDone + Number(e.turns ?? 0);
      run.cost = run.costDone + Number(e.costUsd ?? 0);
      run.tokens = addTokens(run.tokensDone, u.tokens);
      await this.emit(run, { type: 'usage', turns: run.turns, costUsd: Math.round(run.cost * 100) / 100, pending: Math.round(Number(u.pending ?? 0) * 100) / 100, tokens: run.tokens });
      if (run.cost > run.limits.costUsd) this.stop(run, run.kind === 'EXPLORE' ? `This passed the $${run.limits.costUsd} cost limit in Settings, and nothing was saved. Raise it there and try again, or use the interview instead.` : `Stopped at the $${run.limits.costUsd} cost limit`);
      return;
    }
    if (LIVE.has(e.type)) return this.jobs.broadcast(run.id, e as LiveJobEvent);
    if (FORWARD.has(e.type)) await this.emit(run, e as JobEvent);
  }

  private remaining(run: SiteRun) {
    return Math.max(0.5, run.limits.costUsd - run.cost).toFixed(2);
  }

  /* ---------- reading a site: only a run that passes changes the project ---------- */

  private async explore(run: SiteRun): Promise<Done> {
    const dir = jobDir(run.id);
    mkdirSync(dir, { recursive: true });
    const failed = "Something went wrong while Studio was reading the site, and nothing was saved. Try again, or use the interview instead.";
    const input = JSON.parse(run.prompt ?? '{}') as { url: string; request: string; permission?: { by: string; at: string } };
    const requestFile = path.join(dir, 'request.md');
    writeFileSync(requestFile, input.request ?? '');
    const allow = exploreAllow();
    const args = [SITE_EXPLORE_ENTRY, '--job', run.id, '--slug', run.slug, '--dir', dir, '--url', input.url, '--request', requestFile, '--depth', run.brief.context.depth, '--max-cost', this.remaining(run), ...(allow.length ? ['--allow', allow.join(',')] : [])];
    const result = (): ExploreResult | null => {
      try { return exploreResultSchema.parse(JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8'))); } catch { return null; }
    };
    try {
      await this.runner(run, args, 'explore.log', failed);
    } catch (e) {
      if (run.cancelled) throw e;
      const r = result();
      this.log.warn(`${run.slug}: exploring stopped: ${(e as Error).message}`);
      const said = r && r.ok === false ? r.message : failed;
      throw new SiteStop(said, said);
    }
    const r = result();
    if (!r || r.ok !== true) { this.log.warn(`${run.slug}: no usable result.json`); throw new SiteStop(failed, failed); }
    if (run.cancelled) throw new SiteStop(run.reason);
    const project = await this.prisma.project.findUniqueOrThrow({ where: { id: run.projectId } });
    try {
      await this.sites.saveExplored(project, dir, r, input);
    } catch (e) {
      this.log.error(`${run.slug}: the save failed: ${(e as Error).stack ?? e}`);
      throw new SiteStop(failed, failed);
    }
    await this.phase(run, 'done', 'Done');
    return { summary: 'The brief is ready for you to review.' };
  }

  /* ---------- the design, made before Approve (a LOOK job) ---------- */

  /**
   * The design for the Brief as it is (plan-run --mode prelook, in this job's own prep folder): the library judge and a
   * tailor, or an inventor and an art director, with the film's look or the depth world. Kept in every Brief version it
   * still fits. `prep.end` says it is over, whatever happened: a Plan following it stops waiting.
   */
  private async prepare(run: SiteRun): Promise<Done> {
    const dir = jobDir(run.id);
    mkdirSync(dir, { recursive: true });
    const brief = path.join(dir, 'brief.json');
    writeFileSync(brief, JSON.stringify(run.brief, null, 2));
    const another = run.prompt === LOOK_REQUEST;
    const before = another ? await this.lastPrep(run) : null;
    const args = [SITE_PLAN_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', brief, '--dir', dir, '--mode', 'prelook', '--spec-root', path.join(dir, 'prep'), '--max-cost', this.remaining(run), ...(another ? ['--another'] : []), ...(before ? ['--from-prep', before] : [])];
    try {
      await this.runner(run, args, 'look.log', 'The design didn’t pass its checks');
    } finally {
      writeFileSync(path.join(dir, 'prep.end'), new Date().toISOString());
    }
    let out: unknown = null;
    try { out = JSON.parse(readFileSync(path.join(dir, 'look.out.json'), 'utf8')); } catch { /* none */ }
    const parsed = sitePreparedSchema.omit({ jobId: true, at: true }).safeParse(out);
    if (!parsed.success) throw new SiteStop('The design wasn’t made.');
    const n = await this.sites.mergePrepared(run.projectId, run.slug, run.briefVersion, { ...parsed.data, jobId: run.id, at: new Date().toISOString() });
    return { summary: n ? `The design is ready: ${parsed.data.look.summary}` : 'The design is ready, for an earlier version of the brief.' };
  }

  /** The earlier background design this one moves on from ("another look"): its prep folder. */
  private async lastPrep(run: SiteRun): Promise<string | null> {
    const prev = await this.prisma.buildJob.findFirst({ where: { projectId: run.projectId, kind: 'LOOK', status: 'PASSED', id: { not: run.id } }, orderBy: { number: 'desc' } });
    const dir = prev ? path.join(jobDir(prev.id), 'prep') : null;
    return dir && existsSync(dir) ? dir : null;
  }

  /** A design that passed while the Brief moved on: the newest version gets its own (a failed one never loops). */
  private async afterLook(run: SiteRun) {
    const row = await this.prisma.buildJob.findUnique({ where: { id: run.id } });
    if (row?.status !== 'PASSED') return;
    const project = await this.prisma.project.findUnique({ where: { id: run.projectId } });
    if (project) await this.jobs.prepareLook(project).catch((e) => this.log.warn(`${run.slug}: the next design wasn't queued: ${(e as Error).message}`));
  }

  /* ---------- the Plan ---------- */

  /**
   * The background design a one run's Plan uses: a LOOK of this project still at work on this Brief's design, else the
   * one the Brief keeps (when it still fits). Null: the Plan designs here.
   */
  private async prepFor(run: SiteRun): Promise<string | null> {
    const key = siteLookKey(run.brief);
    // a design still being made counts only when it is made for this Brief: one for the Brief as it was is no use here
    const working = await this.prisma.buildJob.findMany({ where: { projectId: run.projectId, kind: 'LOOK', status: { in: ['QUEUED', 'RUNNING'] } }, orderBy: { number: 'desc' } });
    for (const j of working) if ((await this.sites.lookKeyOf(j, run.slug)) === key) return jobDir(j.id);
    const p = run.brief.prepared;
    if (p && p.key === key && existsSync(path.join(jobDir(p.jobId), 'look.out.json'))) return jobDir(p.jobId);
    return null;
  }

  /** The Build of a one run: created running beside its Plan, on the same ports, following its job folder. */
  private async startCompanion(spec: SiteRun): Promise<SiteRun> {
    const job = await this.jobs.startCompanion(spec.id);
    const project = await this.prisma.project.findUniqueOrThrow({ where: { id: spec.projectId } });
    const run = await this.begin({ ...job, project }, spec.limits);
    run.follow = jobDir(spec.id);
    const done = this.execute(run);
    this.onCompanion?.(run, done);
    return run;
  }

  private async plan(run: SiteRun): Promise<Done> {
    const dir = jobDir(run.id);
    const brief = path.join(dir, 'brief.json');
    writeFileSync(brief, JSON.stringify(run.brief, null, 2));
    const args = [SITE_PLAN_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', brief, '--dir', dir, '--max-cost', this.remaining(run)];
    const through = !run.prompt && run.approved && siteOneRun(run.brief);
    let companion: SiteRun | null = null;
    if (run.prompt === LOOK_REQUEST) args.push('--mode', 'look');
    else if (run.prompt) {
      const file = path.join(dir, 'change.md');
      writeFileSync(file, run.prompt);
      args.push('--mode', 'edit', '--prompt', file);
    } else if (through) {
      args.push('--through');
      const prep = await this.prepFor(run);
      if (prep) args.push('--prep', prep);
      companion = await this.startCompanion(run);
    }
    let ok = false;
    try {
      await this.runner(run, args, 'plan.log', 'The plan still has problems after its fix rounds');
      ok = true;
    } finally {
      // the Build follows this file: a Plan that stopped stops its Build too
      if (through) {
        writeFileSync(path.join(dir, 'spec.end'), JSON.stringify({ ok, ...(ok ? {} : { reason: run.reason || 'the plan stopped' }), at: new Date().toISOString() }));
        if (!ok && companion) this.stop(companion, `The plan stopped${run.reason ? `: ${run.reason}` : ''}, so the build stops too.`);
      }
    }
    return { summary: through ? 'Every page is planned; the build follows it.' : run.prompt ? 'The change is in the plan, and it passes its checks.' : 'The pages, their words and the look are ready. Review them, then approve the plan to build the site.' };
  }

  /* ---------- the Build: the site runs from its first seconds, and the runner writes and checks it ---------- */

  /** The real site, up while it is written: the Build page shows it filling in. It not starting ends the build. */
  private async startLive(run: SiteRun) {
    const started = await this.preview.startSite(run.slug, run.webPort, { stop: () => run.cancelled, snap: false });
    if (run.cancelled) return;
    if (!started.ok) return this.stop(run, `The site didn’t start. ${started.logTail.split('\n').filter(Boolean).slice(-2).join(' ')}`.slice(0, 900));
    await this.emit(run, { type: 'site.live', url: `http://localhost:${run.webPort}` });
  }

  private async build(run: SiteRun): Promise<Done> {
    await this.preview.stop(run.slug);
    const dir = jobDir(run.id);
    writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(run.brief, null, 2));
    try {
      await this.runner(run, [SITE_BUILD_ENTRY, '--job', run.id, '--slug', run.slug, '--dir', dir, '--web-port', String(run.webPort), '--max-cost', this.remaining(run), '--rounds', String(run.limits.gateRounds), ...(run.follow ? ['--follow', run.follow] : [])], 'build.log', 'The site still has problems after its fix rounds');
    } catch (e) {
      // a one run's Build that failed stops its Plan: nothing would build what it plans
      const spec = run.ref ? this.active.get(run.ref) : undefined;
      if (spec && spec.kind === 'SPEC') this.stop(spec, 'The build stopped, so the plan stops too.');
      throw e;
    }
    await run.site;
    if (run.cancelled) throw new SiteStop(run.reason);
    const { gaps, fixRounds } = JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8')) as { gaps: string[]; fixRounds: number };
    if (fixRounds) await this.prisma.buildJob.update({ where: { id: run.id }, data: { fixRounds } });
    await this.ensureRunning(run);
    await this.phase(run, 'done', 'Ready');
    this.preview.touch(run.slug);
    void this.preview.snap(run.slug, run.webPort);
    const plan = this.sites.plan(run.slug);
    const n = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
    return {
      summary: `${n(plan?.pages.length ?? 0, 'page')} and ${n(plan?.forms.length ?? 0, 'form')}, checked on desktop and phone${gaps.length ? `; ${n(gaps.length, 'thing')} left to look at` : ''}${fixRounds ? `, after ${n(fixRounds, 'fix round')}` : ''}.`,
      webPort: run.webPort,
      gaps,
    };
  }

  /* ---------- a change, and its undo ---------- */

  private async ensureRunning(run: SiteRun) {
    if (await listening(run.webPort)) return;
    const r = await this.preview.startSite(run.slug, run.webPort, { stop: () => run.cancelled });
    if (!r.ok && !run.cancelled) throw new SiteStop(`The site didn’t start. ${r.logTail.split('\n').filter(Boolean).slice(-2).join(' ')}`.slice(0, 600));
  }

  private async change(run: SiteRun): Promise<Done> {
    const dir = jobDir(run.id);
    await this.ensureRunning(run);
    const request = path.join(dir, 'change.md');
    writeFileSync(request, run.prompt ?? '');
    const args = [SITE_CHANGE_ENTRY, '--job', run.id, '--slug', run.slug, '--dir', dir, '--web-port', String(run.webPort), '--max-cost', this.remaining(run), '--feedback', request];
    if (run.pagePath) args.push('--page', run.pagePath);
    const earlier = await this.prisma.buildJob.findMany({ where: { projectId: run.projectId, kind: 'CHANGE', status: 'PASSED', ref: null, number: { lt: run.number } }, orderBy: { number: 'desc' }, take: HISTORY, select: { prompt: true, reply: true } });
    if (earlier.length) {
      const file = path.join(dir, 'history.json');
      writeFileSync(file, JSON.stringify(earlier.reverse().map((e) => ({ ask: e.prompt ?? '', reply: e.reply ?? '' })), null, 2));
      args.push('--history', file);
    }
    await this.runner(run, args, 'change.log', 'The change didn’t pass its checks');
    await this.ensureRunning(run);
    void this.preview.snap(run.slug, run.webPort);
    await this.phase(run, 'done', 'Done');
    return { summary: run.reply || 'The change is live.' };
  }

  /** A change that didn't make it leaves the site as it was. */
  private fellBack(run: SiteRun) {
    if (run.ref) return;
    const n = restoreSnapshot(jobDir(run.id));
    if (n) return this.emit(run, { type: 'live', pages: ['*'] });
  }

  /**
   * Puts the site back as it was before a change, without AI: every change made since that one, newest first, then
   * the change itself. What this overwrites is saved too, so an older undo can walk back through this one.
   */
  private async undo(run: SiteRun): Promise<Done> {
    const target = await this.prisma.buildJob.findUnique({ where: { id: run.ref! }, select: { number: true } });
    if (!target) throw new SiteStop('That change isn’t there any more.');
    await this.emit(run, { type: 'step', id: 'restore', verb: 'update', label: 'Putting the site back', state: 'run' });
    const since = await this.prisma.buildJob.findMany({ where: { projectId: run.projectId, kind: 'CHANGE', status: 'PASSED', number: { gte: target.number, lt: run.number } }, orderBy: { number: 'desc' }, select: { id: true } });
    const dir = jobDir(run.id);
    let files = 0;
    for (const j of since) {
      if (!existsSync(path.join(jobDir(j.id), 'touched.json'))) continue;
      files += restoreSnapshot(jobDir(j.id), dir);
    }
    if (!files) throw new SiteStop('That change can’t be undone any more.');
    await this.emit(run, { type: 'step', id: 'restore', verb: 'update', label: 'Putting the site back', state: 'ok' });
    await this.ensureRunning(run);
    await this.emit(run, { type: 'live', pages: ['*'] });
    void this.preview.snap(run.slug, run.webPort);
    run.reply = 'Done — the site is back to how it was before that change.';
    await this.emit(run, { type: 'reply', text: run.reply });
    await this.phase(run, 'done', 'Done');
    return { summary: run.reply };
  }
}
