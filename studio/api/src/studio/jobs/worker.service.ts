import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { BUILDER_ENTRY, REPO, SPECS, claudeChildEnv, claudeProblem, jobDir } from '../paths';
import { PreviewService } from '../preview.service';
import { killGroup, spawnGroup, type Running } from '../proc';
import { SettingsService, type Limits } from '../settings.service';
import { briefSchema, type Brief, type JobEvent, type PhaseKey } from '../shared';
import { JobsService } from './jobs.service';

/** One build in flight. */
class Run {
  cancelled = false;
  reason = '';
  current?: Running;
  phase: PhaseKey = 'queued';
  sessionId: string | null = null;
  costDone = 0; // cost of finished builder runs; the live run's own cost is added on top
  cost = 0;
  turnsDone = 0;
  turns = 0;
  fixRounds = 0;
  stderr: string[] = [];
  constructor(readonly id: string, readonly slug: string, readonly brief: Brief, readonly webPort: number, readonly apiPort: number, readonly limits: Limits) {}
}

class BuildStop extends Error {
  constructor(message: string, readonly summary?: string) {
    super(message);
  }
}

const ANSI = /\u001b\[[0-9;]*m/g;
/** A Builder run that prints nothing (not even its streaming heartbeat) for this long has stalled. */
const STALL_MS = 12 * 60_000;

/**
 * Runs queued builds (spec §11): the builder (a Claude Agent SDK session) writes the manifest,
 * workflows and seed and passes app:check and app:create; then Studio starts the app on its ports.
 * Once web and API answer, the build is complete and the app stays up as the project's preview.
 * An app that doesn't start goes back to the same session with its log (fix rounds).
 */
@Injectable()
export class WorkerService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Worker');
  private readonly runs = new Map<string, Run>();
  private timer?: NodeJS.Timeout;
  private polling = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly preview: PreviewService,
    private readonly settings: SettingsService,
  ) {}

  async onModuleInit() {
    // A build can't survive the API that drove it: close any left RUNNING.
    const stale = await this.prisma.buildJob.findMany({ where: { status: 'RUNNING' } });
    for (const j of stale) {
      await this.jobs.emit(j.id, { type: 'error', message: 'The API restarted during this build', phase: (j.phase as PhaseKey) ?? 'queued' });
      await this.jobs.emit(j.id, { type: 'done', ok: false, summary: 'Stopped: the Studio API restarted while this build ran. Build again to retry.', gaps: [] });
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
        const brief = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: next.projectId, version: next.briefVersion } } });
        const limits = await this.settings.limits();
        const run = new Run(next.id, next.project.slug, briefSchema.parse(brief?.data ?? {}), next.webPort, next.apiPort, limits);
        this.runs.set(next.id, run);
        void this.execute(run).finally(() => this.runs.delete(next.id));
      }
    } catch (e) {
      this.log.error(`poll failed: ${(e as Error).message}`);
    } finally {
      this.polling = false;
    }
  }

  /** Cancels a running build (kills what it started) or a queued one. */
  async cancel(jobId: string) {
    const run = this.runs.get(jobId);
    if (run) {
      this.stop(run, 'Cancelled by you');
      return;
    }
    const j = await this.prisma.buildJob.findUnique({ where: { id: jobId } });
    if (j?.status === 'QUEUED') {
      await this.jobs.emit(jobId, { type: 'error', message: 'Cancelled by you', phase: 'queued' });
      await this.jobs.emit(jobId, { type: 'done', ok: false, summary: 'Cancelled before it started.', gaps: [] });
      await this.jobs.finish(jobId, 'CANCELLED', 'Cancelled by you');
    }
  }

  private stop(run: Run, reason: string) {
    if (run.cancelled) return;
    run.cancelled = true;
    run.reason = reason;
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
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`), run.limits.minutes * 60_000);
    try {
      const problem = claudeProblem();
      if (problem) throw new BuildStop(problem, 'Not started: Claude access isn’t set up.');
      if (!existsSync(BUILDER_ENTRY)) throw new BuildStop('The builder (studio/builder/src/builder.ts) is not installed.');
      writeFileSync(path.join(jobDir(run.id), 'brief.json'), JSON.stringify(run.brief, null, 2));

      await this.builder(run, 'build');
      await this.verify(run);

      await this.phase(run, 'done', 'Done');
      await this.emit(run, { type: 'done', ok: true, summary: this.summary(run), webPort: run.webPort, apiPort: run.apiPort, gaps: this.gaps(run.slug) });
      await this.jobs.finish(run.id, 'PASSED');
      this.preview.touch(run.slug);
    } catch (e) {
      const cancelled = run.cancelled && run.reason === 'Cancelled by you';
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      await this.emit(run, { type: 'done', ok: false, summary: e instanceof BuildStop && e.summary ? e.summary : cancelled ? 'Cancelled before it finished.' : `Stopped during “${run.phase}”.`, gaps: [] });
      await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
      await this.preview.stop(run.slug);
    } finally {
      clearTimeout(deadline);
    }
  }

  /* ---------- the builder (Claude Agent SDK session) ---------- */

  private async builder(run: Run, mode: 'build' | 'fix' | 'review', feedback?: string) {
    if (run.cancelled) throw new BuildStop(run.reason);
    // app:create / app:gen --seed start their own API on the manifest's port to replay the demo
    // scenarios, so the preview must not hold it during a builder run.
    await this.preview.stop(run.slug);
    const dir = jobDir(run.id);
    const remaining = Math.max(0.5, run.limits.costUsd - run.cost);
    const args = [
      BUILDER_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', path.join(dir, 'brief.json'),
      '--web-port', String(run.webPort), '--api-port', String(run.apiPort), '--mode', mode,
      '--max-turns', String(Math.max(10, run.limits.turns - run.turns)), '--max-cost', remaining.toFixed(2),
    ];
    if (mode !== 'build') {
      const file = path.join(dir, `${mode}-${Date.now()}.md`);
      writeFileSync(file, feedback ?? '');
      args.push('--feedback', file);
      if (run.sessionId) args.push('--resume', run.sessionId);
    }
    run.stderr = [];
    let lastOutput = Date.now();
    run.current = spawnGroup('bun', args, {
      cwd: REPO,
      log: path.join(dir, 'builder.log'),
      env: claudeChildEnv(), // the subscription by default: no API key reaches the Builder
      onLine: (line) => { lastOutput = Date.now(); void this.builderLine(run, line); },
      onErrLine: (line) => { lastOutput = Date.now(); run.stderr.push(line); if (run.stderr.length > 60) run.stderr.shift(); },
    });
    await this.prisma.buildJob.update({ where: { id: run.id }, data: { pid: run.current.child.pid ?? null } });
    // The Builder prints a heartbeat while Claude streams; total silence means the model stopped
    // answering — on a Claude plan, usually because its usage limit was reached.
    const watchdog = setInterval(() => {
      if (Date.now() - lastOutput > STALL_MS) {
        this.stop(run, `Claude stopped answering for ${STALL_MS / 60_000} minutes — your Claude plan’s usage limit has probably been reached. Build again once it resets.`);
      }
    }, 30_000);
    const code = await run.current.done;
    clearInterval(watchdog);
    run.current = undefined;
    run.costDone = run.cost;
    run.turnsDone = run.turns;
    if (run.cancelled) throw new BuildStop(run.reason);
    if (code === 0) return;
    const tail = run.stderr.map((l) => l.replace(ANSI, '')).filter(Boolean).slice(-4).join(' · ');
    if (code === 2) throw new BuildStop(`The builder stopped at its limits before the checks passed${tail ? `: ${tail}` : '.'}`, 'Stopped: the builder ran out of turns, budget or rounds.');
    throw new BuildStop(`The builder stopped unexpectedly (exit ${code})${tail ? `: ${tail}` : '.'}`);
  }

  private async builderLine(run: Run, line: string) {
    let e: (JobEvent & Record<string, unknown>) | { type: 'session'; id: string };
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
    if (e.type === 'usage') {
      // Each builder process reports its own session totals; add the runs already finished.
      run.turns = run.turnsDone + Number(e.turns ?? 0);
      run.cost = run.costDone + Number(e.costUsd ?? 0);
      await this.emit(run, { type: 'usage', turns: run.turns, costUsd: Math.round(run.cost * 100) / 100 });
      if (run.cost > run.limits.costUsd) this.stop(run, `Stopped at the $${run.limits.costUsd} cost limit`);
      return;
    }
    if (['phase', 'note', 'file', 'gate', 'screenshot', 'error', 'activity'].includes(e.type)) await this.emit(run, e as JobEvent);
  }

  /* ---------- start the app, with fix rounds ---------- */

  private async verify(run: Run) {
    for (;;) {
      if (run.cancelled) throw new BuildStop(run.reason);
      await this.phase(run, 'start', 'Starting the app');
      const started = await this.preview.start(run.slug, run.webPort, run.apiPort, { stop: () => run.cancelled });
      if (run.cancelled) throw new BuildStop(run.reason);
      let problems: string[] = [];
      if (!started.ok) {
        await this.emit(run, { type: 'gate', gate: 'run', ok: false, errors: 1, warnings: 0, detail: `The app didn’t answer on :${run.webPort} / :${run.apiPort}` });
        await this.emit(run, { type: 'note', text: 'The app didn’t start; sending its log back to the builder' });
        problems = ['The generated app did not start (web and API must answer). The end of its dev log:', started.logTail];
      } else {
        // Running on its ports = done: it stays up as the project's preview.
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
      await this.builder(run, 'fix', ['The generated app failed to start. Fix the spec (never the generated code), regenerate with `bun run app:gen ' + run.slug + ' --seed`, and make sure `bun run app:check ' + run.slug + '` is clean.', '', ...problems].join('\n'));
    }
  }

  /* ---------- results ---------- */

  private summary(run: Run) {
    const b = run.brief;
    const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;
    return `Built and running. ${n(b.screens.length, 'screen')}, ${n(b.records.length, 'record')}, ${n(b.lifecycles.length, 'lifecycle')}${run.fixRounds ? `; passed after ${n(run.fixRounds, 'fix round')}` : ''}. Running on :${run.webPort}.`;
  }

  /** The kit gaps the builder listed in specs/<slug>/elements.md (rows like "| C12 | `periodPicker` | …"). */
  private gaps(slug: string): string[] {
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
