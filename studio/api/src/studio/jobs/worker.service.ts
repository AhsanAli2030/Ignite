import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { AssetsService, assetKeys } from '../assets.service';
import { BUILDER_ENTRY, CRAWL, PAGES_ENTRY, REPO, SPECS, SPEC_ENTRY, claudeChildEnv, claudeProblem, jobDir, playwrightEntry } from '../paths';
import { PreviewService } from '../preview.service';
import { killGroup, listening, spawnGroup, waitHttp, type Running } from '../proc';
import { SettingsService, type Limits } from '../settings.service';
import { snapshotSpec, versionAtEnd } from '../spec-versions';
import { LOOK_REQUEST, briefSchema, cleanLead, cleanReason, cleanSay, cleanSpecTitle, type Brief, type JobEvent, type LiveJobEvent, type ModelSpend, type Note, type PhaseKey, type StopKind, type Target, type TokenTotals } from '../shared';
import { SiteRun, SiteWorker } from '../site/site-worker';
import { pointedLabel, storedNotes, targetArgs, withSources } from '../target';
import { UsageService } from '../usage.service';
import { JobsService } from './jobs.service';
import { fromExit, readStop, resumeInfo, stopInfo, stopReason, stopSummary, type Stop } from './stop-reason';

/**
 * The environment of the QA crawl: this process's (the crawl needs the shell and the browser's place), with the API credentials blanked.
 * The crawl never calls Claude, and the key reaches only a Claude child that is meant to have it.
 */
export const crawlEnv = (playwright?: string): NodeJS.ProcessEnv => ({ ...process.env, ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', ...(playwright ? { EDGE_PLAYWRIGHT: playwright } : {}) });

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
  /** A spec edit's closing sentence, in the editor's own words (its `spec.say` event). */
  say = '';
  constructor(
    readonly id: string, readonly projectId: string, readonly slug: string, readonly brief: Brief, readonly webPort: number, readonly apiPort: number, readonly limits: Limits,
    readonly kind: 'SPEC' | 'BUILD' | 'CHANGE' = 'BUILD', readonly prompt: string | null = null,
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
/** Builder and spec-runner events stored and relayed as they are (`usage`, `session`, `done` are handled apart). */
const FORWARD = new Set([
  'phase', 'note', 'file', 'gate', 'screenshot', 'error', 'activity', 'lane', 'build.plan', 'build.lead', 'build.design', 'build.page', 'build.shot', 'build.agent', 'reply',
  'spec.base', 'spec.plan', 'spec.snapshot', 'spec.roles', 'spec.entity', 'spec.workflow', 'spec.seed', 'spec.issue', 'spec.check', 'spec.look',
  'spec.screens', 'spec.direction', 'spec.title', 'spec.say',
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
    private readonly assets: AssetsService,
  ) {}

  async onModuleInit() {
    // A build can't survive the API that drove it: close any left RUNNING.
    const stale = await this.prisma.buildJob.findMany({ where: { status: 'RUNNING' } });
    for (const j of stale) {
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
          const run = await this.sites.begin(next, await this.settings.limits());
          this.runs.set(next.id, run);
          void this.sites.execute(run).finally(() => this.runs.delete(next.id));
          continue;
        }
        const brief = await this.prisma.brief.findUnique({ where: { projectId_version: { projectId: next.projectId, version: next.briefVersion } } });
        const limits = await this.settings.limits();
        const frozen = next.kind !== 'SPEC' && !!(await this.prisma.buildJob.findFirst({ where: { projectId: next.projectId, kind: 'SPEC', approvedAt: { not: null } } }));
        const run = new Run(next.id, next.projectId, next.project.slug, briefSchema.parse(brief?.data ?? {}), next.webPort, next.apiPort, limits, next.kind, next.prompt, frozen, next.ref, next.pagePath, assetKeys(next.assets), next.target as Target | null, storedNotes(next.notes));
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
    if (run.kind === 'CHANGE') return this.executeChange(run);
    const deadline = setTimeout(() => this.stop(run, `Stopped at the ${run.limits.minutes}-minute limit`, 'time'), run.limits.minutes * 60_000);
    try {
      const problem = claudeProblem();
      if (problem) throw new BuildStop(problem, 'Not started: Claude access isn’t set up.', 'setup');
      if (!existsSync(BUILDER_ENTRY)) throw new BuildStop('The builder (studio/builder/src/builder.ts) is not installed.');
      writeFileSync(path.join(jobDir(run.id), 'brief.json'), JSON.stringify(run.brief, null, 2));

      // an approved spec with its look: the page writers, several at once, each page checked as it lands — or, continuing
      // a stopped build (`ref`), only what it hadn't finished
      const pages = this.writesPages(run);
      await this.builder(run, 'build', undefined, pages ? PAGES_ENTRY : BUILDER_ENTRY, pages ? await this.continueArgs(run) : []);
      // app:create may have laid the project down again: the person's images go back into it before the app starts
      this.assets.syncAppMedia(run.slug);
      await this.verify(run);

      // the spec as built is this build's version, kept before `done` so a page that reads the versions on `done` finds it
      snapshotSpec(run.slug, jobDir(run.id));
      const version = await this.versionOf(run);
      await this.phase(run, 'done', 'Done');
      await this.emit(run, { type: 'done', ok: true, summary: this.summary(run), webPort: run.webPort, apiPort: run.apiPort, gaps: this.gaps(run.slug), ...(version ? { version } : {}) });
      await this.jobs.finish(run.id, 'PASSED');
      this.preview.touch(run.slug);
      // ready now; every page is opened as every role in the background, for the Build page to show
      if (this.writesPages(run)) void this.qa(run);
    } catch (e) {
      const cancelled = run.cancelled && run.reason === 'Cancelled by you';
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      // why it stopped, honestly, and whether it can continue from here (what it accepted is kept in its job folder)
      const kind: StopKind = run.cancelled ? (run.stopKind ?? 'user') : e instanceof BuildStop ? e.kind : 'crash';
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
      writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(run.brief, null, 2));
      const args = [
        SPEC_ENTRY, '--job', run.id, '--slug', run.slug, '--brief', path.join(dir, 'brief.json'), '--dir', dir,
        '--web-port', String(run.webPort), '--api-port', String(run.apiPort), '--max-cost', String(Math.max(1, run.limits.costUsd)),
      ];
      if (run.prompt === LOOK_REQUEST) args.push('--mode', 'look');
      else if (run.prompt) {
        writeFileSync(path.join(dir, 'change.md'), run.prompt);
        args.push('--mode', 'edit', '--prompt', path.join(dir, 'change.md'), ...(await this.pointed(run)));
      }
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
      snapshotSpec(run.slug, dir);   // this plan is a version of the spec, kept before `done` (see the build's)
      const version = await this.versionOf(run);
      await this.emit(run, { type: 'done', ok: true, summary: run.prompt ? run.say || 'The change is in the spec, checked and seeded.' : 'The data model and workflows are written, checked and seeded. Review them, then approve the spec to build the app.', gaps: [], ...(version ? { version } : {}) });
      await this.jobs.finish(run.id, 'PASSED');
    } catch (e) {
      const cancelled = run.cancelled && run.reason === 'Cancelled by you';
      const message = run.cancelled ? run.reason : e instanceof BuildStop ? e.message : `Studio hit an unexpected error: ${(e as Error).message}`;
      if (!(e instanceof BuildStop) && !run.cancelled) this.log.error((e as Error).stack ?? String(e));
      await this.emit(run, { type: 'error', message, phase: run.phase });
      await this.emit(run, { type: 'done', ok: false, summary: e instanceof BuildStop && e.summary ? e.summary : cancelled ? 'Cancelled before it finished.' : `Stopped during “${run.phase}”.`, gaps: [] });
      await this.jobs.finish(run.id, cancelled ? 'CANCELLED' : 'FAILED', message);
    } finally {
      clearTimeout(deadline);
      this.usage.clearPending(run.id);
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
    writeFileSync(file, JSON.stringify({ status: 'running', startedAt: new Date(started).toISOString() }));
    const lines: string[] = [];
    try {
      const pw = playwrightEntry();
      const crawl = spawnGroup('bun', [CRAWL, run.slug, `--web=http://localhost:${run.webPort}`, `--api=http://localhost:${run.apiPort}`], {
        cwd: path.join(REPO, 'tools', 'modctl'),
        env: crawlEnv(pw),
        log: path.join(jobDir(run.id), 'qa.log'),
        onLine: (l) => lines.push(l.replace(ANSI, '')),
      });
      const code = await crawl.done;
      // "  ✗ <who> <page> <what>" (! for a warning), then "✓|✗ crawl <app>: N page visits, …"
      const issues = lines
        .map((l) => /^\s+([✗!])\s+(\S+)\s+(\S+)\s+(.+)$/.exec(l))
        .filter((m): m is RegExpExecArray => !!m)
        .map((m) => ({ level: m[1] === '✗' ? 'error' : 'warn', who: m[2], page: m[3], what: m[4].trim() }));
      const visits = Number(/(\d+) page visits/.exec(lines.find((l) => / page visits, /.test(l)) ?? '')?.[1] ?? 0);
      writeFileSync(file, JSON.stringify({ status: visits || !code ? 'done' : 'failed', visits, issues, seconds: Math.round((Date.now() - started) / 1000) }));
    } catch (e) {
      writeFileSync(file, JSON.stringify({ status: 'failed', error: (e as Error).message.slice(0, 300) }));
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
      env: claudeChildEnv(), // the subscription by default: no API key reaches the Builder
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
    if (e.type === 'build.live') {
      // the page writers want the app running while the rest of the pages are written (each ready page photographed)
      if (!run.live) {
        run.live = true;
        void this.preview.start(run.slug, run.webPort, run.apiPort, { stop: () => run.cancelled }).then((r) => { run.live = r.ok; }).catch(() => { run.live = false; });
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
