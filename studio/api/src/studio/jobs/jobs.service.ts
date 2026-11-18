import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Prisma, type BuildJob, type JobKind } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AssetsService, assetKeys } from '../assets.service';
import { approveBrief } from '../brief-write';
import { GEN, GEN_SITES, SITE_SPECS, SPECS, claudeAuth } from '../paths';
import { listening } from '../proc';
import { ProjectsService, assertWritable } from '../projects.service';
import { SiteService } from '../site/site.service';
import { APPROVE_AT, LOOK_REQUEST, SITE_APPROVE_AT, cleanSpecTitle, coverage, isBlocked, lint, siteCoverage, siteLint, type JobEvent, type LiveEvent, type LiveJobEvent, type Note, type SiteAsset, type StoredJobEvent, type Target } from '../shared';
import { foundOn, withSources } from '../target';
import { UsageService } from '../usage.service';
import { resumeInfo, simplifiedOf } from './stop-reason';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * The `done` of a finished job that never stored one (older data), made from its row: its event stream ends with it, so a page closes on it
 * instead of asking again for as long as it is open.
 */
export function doneFromRow(j: Pick<BuildJob, 'status' | 'error' | 'webPort' | 'apiPort'>): Extract<JobEvent, { type: 'done' }> {
  const ok = j.status === 'PASSED';
  return {
    type: 'done', ok, gaps: [],
    summary: ok ? 'Done.' : j.status === 'CANCELLED' ? 'Cancelled before it finished.' : j.error || 'It stopped before it finished.',
    ...(ok && j.webPort ? { webPort: j.webPort } : {}), ...(ok && j.apiPort ? { apiPort: j.apiPort } : {}),
  };
}
/**
 * The ports previews are given. Each Studio has its own run, moved by as much as its API's port is: a replica on
 * :23201 hands out 25100 and up, so two Studios on one machine never promise a site the same port.
 */
const previewPorts = () => {
  const shift = Math.max(0, (Number(process.env.PORT) || 3201) - 3201);
  return { from: 5100 + shift, to: 5998 + shift };
};

/**
 * Builds as data: the job rows, their append-only event log (seq per job, stored, then broadcast
 * to SSE subscribers), approval into a queued job with reserved ports, retry and queued cancels.
 * Running jobs are driven by WorkerService.
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger('Jobs');
  readonly bus = new EventEmitter();
  private seqs = new Map<string, number>();
  private chains = new Map<string, Promise<unknown>>();
  /** The last `error` stored for each job that has had one, with the seq it got: the same failure told again straight after is stored once. */
  private lastError = new Map<string, { message: string; seq: number }>();

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly usage: UsageService, private readonly sites: SiteService, private readonly assets: AssetsService) {
    this.bus.setMaxListeners(200);
  }

  /* ---------- events ---------- */

  /** Appends an event; serialised per job so seq stays ordered even when lines arrive in bursts. */
  emit(jobId: string, event: JobEvent): Promise<StoredJobEvent> {
    const prev = this.chains.get(jobId) ?? Promise.resolve();
    const next = prev.then(() => this.write(jobId, event));
    this.chains.set(jobId, next.catch(() => undefined));
    return next;
  }

  private async write(jobId: string, event: JobEvent): Promise<StoredJobEvent> {
    // A runner says why it failed and the worker says it again, in the same words and at once (both are forwarded, the runner's phase and the worker's may differ): the log and
    // the Build page have it once. The same words after anything else was stored (another page failing, another round) are another failure.
    if (event.type === 'error') {
      const last = this.lastError.get(jobId);
      if (last && last.message === event.message && last.seq === this.seqs.get(jobId)) return { ...event, seq: last.seq, at: new Date().toISOString() } as StoredJobEvent;
    }
    let seq = this.seqs.get(jobId);
    if (seq === undefined) {
      const last = await this.prisma.jobEvent.findFirst({ where: { jobId }, orderBy: { seq: 'desc' }, select: { seq: true } });
      seq = last?.seq ?? 0;
    }
    seq += 1;
    this.seqs.set(jobId, seq);
    if (event.type === 'error') this.lastError.set(jobId, { message: event.message, seq });
    const at = new Date();
    await this.prisma.jobEvent.create({ data: { jobId, seq, type: event.type, data: event as unknown as Prisma.InputJsonValue, at } });
    const job: Prisma.BuildJobUpdateInput = {};
    if (event.type === 'phase') job.phase = event.phase;
    if (event.type === 'usage') { job.turns = event.turns; job.costUsd = event.costUsd; }
    if (event.type === 'error') job.error = event.message;
    if (event.type === 'spec.title') job.title = cleanSpecTitle(event.title) ?? null;
    if (event.type === 'reply') {
      job.reply = event.text;
      job.needsSpec = event.needsSpec ?? null;
      job.unchanged = event.unchanged ?? false;
      job.title = event.title?.trim().slice(0, 120) || null;
    }
    if (Object.keys(job).length) await this.prisma.buildJob.update({ where: { id: jobId }, data: job });
    const stored = { ...event, seq, at: at.toISOString() } as StoredJobEvent;
    this.bus.emit(jobId, stored);
    return stored;
  }

  /**
   * What an agent is writing right now (a workflow, a page, the look's colours, its reasoning): relayed to whoever
   * watches, on the job's live channel, never stored — a page that connects later sees the next one.
   */
  broadcast(jobId: string, event: LiveJobEvent) {
    this.bus.emit(`${jobId}:live`, { ...event, at: new Date().toISOString() } satisfies LiveEvent);
  }

  async eventsAfter(jobId: string, after: number): Promise<StoredJobEvent[]> {
    const rows = await this.prisma.jobEvent.findMany({ where: { jobId, seq: { gt: after } }, orderBy: { seq: 'asc' } });
    return rows.map((r) => ({ ...(r.data as object), seq: r.seq, at: r.at.toISOString() }) as StoredJobEvent);
  }

  /* ---------- views ---------- */

  /** `stored`: the project's images, when the caller has read them already (a list of jobs reads them once, not once for each job). */
  view(j: BuildJob, slug: string, stored?: SiteAsset[]) {
    const passed = j.status === 'PASSED';
    return {
      id: j.id, number: j.number, projectSlug: slug, briefVersion: j.briefVersion, status: j.status, phase: j.phase,
      kind: j.kind, prompt: j.prompt, approvedAt: iso(j.approvedAt), ref: j.ref, reply: j.reply, needsSpec: j.needsSpec, unchanged: j.unchanged,
      title: j.title, pagePath: j.pagePath,
      // what the person pointed at, and the notes they wrote at parts of the app, as the request had them (checked then)
      target: (j.target as Target | null) ?? null, notes: Array.isArray(j.notes) ? (j.notes as Note[]) : [],
      // a change's attached images, as the store has them now (one removed since reads "Removed image")
      assets: this.assets.forJob({ slug, kind: 'APP' }, assetKeys(j.assets), stored),
      costUsd: Number(j.costUsd), turns: j.turns, billing: j.billing === 'subscription' ? 'subscription' : 'api-key',
      webPort: passed ? j.webPort : null, apiPort: passed ? j.apiPort : null,
      error: j.error, startedAt: iso(j.startedAt), endedAt: iso(j.endedAt), createdAt: j.createdAt.toISOString(),
    };
  }

  async list(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    const rows = await this.prisma.buildJob.findMany({ where: { projectId: p.id }, orderBy: { number: 'desc' } });
    const stored = rows.some((j) => assetKeys(j.assets).length) ? this.assets.list({ slug: p.slug, kind: 'APP' }) : undefined;
    return rows.map((j) => this.view(j, p.slug, stored));
  }

  /** The keys of the images attached to a change that is waiting or running: not in the manifest yet, and about to be. */
  async attachedToRunning(projectId: string): Promise<string[]> {
    const rows = await this.prisma.buildJob.findMany({ where: { projectId, kind: 'CHANGE', status: { in: ['QUEUED', 'RUNNING'] } }, select: { assets: true } });
    return [...new Set(rows.flatMap((r) => assetKeys(r.assets)))];
  }

  /** A job the user may see, with its project's slug. */
  async find(user: AuthUser, id: string) {
    const j = await this.prisma.buildJob.findUnique({ where: { id }, include: { project: true } });
    if (!j || (user.role !== 'ADMIN' && j.project.ownerId !== user.id)) throw new NotFoundException('No such build');
    return j;
  }

  async get(user: AuthUser, id: string) {
    const j = await this.find(user, id);
    // a stopped build: whether it can continue from where it stopped, and what it keeps
    const resume = j.kind === 'BUILD' && (j.status === 'FAILED' || j.status === 'CANCELLED') ? resumeInfo(j, j.project.slug, await this.isLatest(j)) : null;
    // a finished build: the pages it simplified to keep going, until each is redesigned
    const simplified = j.kind === 'BUILD' && j.status === 'PASSED' ? simplifiedOf(j.id, j.project.slug) : [];
    return { ...this.view(j, j.project.slug), resume, simplified };
  }

  /** The project's most recent job: a newer build or a spec edited since makes an older stopped build stale. */
  private async isLatest(j: BuildJob) {
    const last = await this.prisma.buildJob.findFirst({ where: { projectId: j.projectId }, orderBy: { number: 'desc' }, select: { id: true } });
    return last?.id === j.id;
  }

  /* ---------- approve / retry / cancel queued ---------- */

  /** A web/API port pair: the project's own from earlier builds, else the first free pair in the pool. */
  private async ports(projectId: string) {
    const own = await this.prisma.buildJob.findFirst({ where: { projectId }, orderBy: { number: 'desc' } });
    if (own) return { webPort: own.webPort, apiPort: own.apiPort };
    const taken = new Set((await this.prisma.buildJob.findMany({ select: { webPort: true, apiPort: true } })).flatMap((j) => [j.webPort, j.apiPort]));
    const pool = previewPorts();
    for (let web = pool.from; web < pool.to; web += 2) {
      if (taken.has(web) || taken.has(web + 1)) continue;
      if ((await listening(web)) || (await listening(web + 1))) continue;
      return { webPort: web, apiPort: web + 1 };
    }
    throw new BadRequestException(`No free ports left for a preview (${pool.from}–${pool.to})`);
  }

  private async queue(projectId: string, briefVersion: number, kind: JobKind = 'BUILD', prompt?: string | null, ref?: string | null, pagePath?: string | null, assets: string[] = [], target?: Target | null, notes?: Note[]) {
    const ports = await this.ports(projectId);
    const last = await this.prisma.buildJob.findFirst({ where: { projectId }, orderBy: { number: 'desc' }, select: { number: true } });
    return this.prisma.buildJob.create({
      data: { billing: claudeAuth() === 'api-key' ? 'api-key' : 'subscription', projectId, number: (last?.number ?? 0) + 1, briefVersion, kind, prompt: prompt ?? null, ref: ref ?? null, pagePath: pagePath ?? null, ...(assets.length ? { assets } : {}), ...(target ? { target } : {}), ...(notes?.length ? { notes } : {}), ...ports },
    });
  }

  /** The target and the notes as a job stores them: each with `found`, as the plan stands now. Nothing pointed at, nothing read; a read that fails stores them as they came. */
  private async pointed(p: Awaited<ReturnType<ProjectsService['find']>>, target?: Target, notes?: Note[]): Promise<{ target?: Target; notes?: Note[] }> {
    if (!target && !notes?.length) return {};
    return withSources(this.prisma, p, (m) => this.log.warn(m), { target, notes }, (src) => foundOn(src, target, notes));
  }

  private async assertIdle(projectId: string) {
    const busy = await this.prisma.buildJob.findFirst({ where: { projectId, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (!busy) return;
    const site = (await this.prisma.project.findUnique({ where: { id: projectId }, select: { kind: true } }))?.kind === 'SITE';
    throw new BadRequestException(`${busy.kind === 'SPEC' ? (site ? 'The plan' : 'The spec') : `Build #${busy.number}`} is still running`);
  }

  /** The latest Spec job, which the Spec page shows and the person approves. */
  latestSpec(projectId: string) {
    return this.prisma.buildJob.findFirst({ where: { projectId, kind: 'SPEC' }, orderBy: { number: 'desc' } });
  }

  /** A website's brief, approved: its own coverage and lint; the Plan comes next (a SPEC job). */
  private async approveSite(p: Awaited<ReturnType<ProjectsService['find']>>) {
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) throw new NotFoundException('This project has no brief');
    const data = this.sites.briefData(cur, p.slug);
    if (isBlocked(siteLint(data))) throw new BadRequestException('Resolve the blocking items in the brief first');
    if (siteCoverage(data).total < SITE_APPROVE_AT) throw new BadRequestException(`The brief needs at least ${SITE_APPROVE_AT}% coverage before the site can be planned`);
    await this.assertIdle(p.id);
    const first = !(await this.prisma.buildJob.count({ where: { projectId: p.id } }));
    // uploads may already be in site-specs/<slug>: only a generated site, or a plan with no job behind it, is someone else's
    if (first && (existsSync(path.join(GEN_SITES, p.slug)) || existsSync(path.join(SITE_SPECS, p.slug, 'plan.json')))) {
      throw new BadRequestException(`A site called "${p.slug}" already exists in gen-sites/ or site-specs/. Rename the project to build it.`);
    }
    const brief = await approveBrief(this.prisma, cur);
    const job = await this.queue(p.id, brief.version, 'SPEC');
    await this.projects.touch(p.id);
    return { brief: this.sites.briefVersionView(brief, p.slug), job: this.view(job, p.slug) };
  }

  async approve(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    if (p.kind === 'SITE') return this.approveSite(p);
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) throw new NotFoundException('This project has no brief');
    const data = this.projects.briefData(cur);
    if (isBlocked(lint(data))) throw new BadRequestException('Resolve the blocking items in the brief first');
    if (coverage(data).total < APPROVE_AT) throw new BadRequestException(`The brief needs at least ${APPROVE_AT}% coverage before it can be built`);
    await this.assertIdle(p.id);
    const first = !(await this.prisma.buildJob.count({ where: { projectId: p.id } }));
    if (first && (existsSync(path.join(SPECS, slug)) || existsSync(path.join(GEN, slug)))) {
      throw new BadRequestException(`An app called "${slug}" already exists in specs/ or gen-projects/. Rename the project to build it.`);
    }
    const brief = await approveBrief(this.prisma, cur);
    // An approved brief goes to the Spec stage first: the data model and workflows, for the person to approve.
    const job = await this.queue(p.id, brief.version, 'SPEC');
    await this.projects.touch(p.id);
    return { brief: this.projects.briefVersionView(brief), job: this.view(job, p.slug) };
  }

  /** A change to the spec in the person's words: a Spec job that edits the spec on disk. */
  async editSpec(user: AuthUser, slug: string, prompt: string, target?: Target) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const text = prompt.trim();
    if (text.length < 4) throw new BadRequestException('Describe the change you want');
    const brief = await this.prisma.brief.findFirst({ where: { projectId: p.id, approvedAt: { not: null } }, orderBy: { version: 'desc' } });
    if (!brief) throw new BadRequestException('Approve the brief first');
    if (p.kind === 'SITE') {
      if (!this.sites.hasPlan(p.slug)) throw new BadRequestException('There is no plan to change yet');
      if (await this.prisma.buildJob.count({ where: { projectId: p.id, kind: 'BUILD', status: 'PASSED' } })) {
        throw new BadRequestException('This site is built: ask for changes in the Preview, where you can see them land.');
      }
    } else if (!existsSync(path.join(SPECS, p.slug, `${p.slug}.manifest.json`))) throw new BadRequestException('There is no spec to change yet');
    const pointed = await this.pointed(p, target);   // (read before the check that nothing is running: the time between the check and the new job is the shortest it can be)
    await this.assertIdle(p.id);
    const job = await this.queue(p.id, brief.version, 'SPEC', text.slice(0, 4000), null, null, [], pointed.target);
    await this.projects.touch(p.id);
    return this.view(job, p.slug);
  }

  /** "Try another look": a Spec job that designs a new look and leaves the data model as it is. */
  async tryLook(user: AuthUser, slug: string) {
    return this.editSpec(user, slug, LOOK_REQUEST);
  }

  /** Approves the latest spec (it must have passed its checks) and queues the Build from it. */
  async approveSpec(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    await this.assertIdle(p.id);
    const spec = await this.latestSpec(p.id);
    if (!spec) throw new BadRequestException(`There is no ${p.kind === 'SITE' ? 'plan' : 'spec'} yet: approve the brief first`);
    if (spec.status !== 'PASSED') throw new BadRequestException(`The ${p.kind === 'SITE' ? 'plan' : 'spec'} has to pass its checks before it can be approved`);
    const approved = spec.approvedAt ? spec : await this.prisma.buildJob.update({ where: { id: spec.id }, data: { approvedAt: new Date() } });
    const job = await this.queue(p.id, approved.briefVersion, 'BUILD');
    await this.projects.touch(p.id);
    return { spec: this.view(approved, p.slug), job: this.view(job, p.slug) };
  }

  /* ---------- changes from the Preview ---------- */

  /** The latest passed build: changes apply to the app it made. */
  private async liveBuild(projectId: string) {
    const b = await this.prisma.buildJob.findFirst({ where: { projectId, kind: 'BUILD', status: 'PASSED' }, orderBy: { number: 'desc' } });
    if (!b) throw new BadRequestException('Build it before asking for changes');
    return b;
  }

  /**
   * A change in the person's words, applied to the running app (a CHANGE job). `page`: the path of the page they
   * are looking at in the preview, so "this page" means it. `assets`: keys of the project's images that go with it
   * (at most six, each one of the project's, else 422); a website's change takes none, it reads the whole store. `target`, `notes`: what the
   * person pointed at, and what they wrote at parts of the app; with a note the prompt may be empty, and the first note's words stand for it.
   */
  async requestChange(user: AuthUser, slug: string, prompt: string, page?: string, assets?: unknown, target?: Target, notes?: Note[]) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    // a note's words stand for a typed line too short to say anything (a stray key or two)
    const typed = prompt.trim();
    const text = typed.length < 3 && notes?.length ? notes[0].text : typed;
    if (text.length < 3 && !notes?.length) throw new BadRequestException('Describe the change you want');
    // a path in the app, without its query, hash or trailing slashes: no spaces or control characters
    const pagePath = page?.trim().split(/[?#]/)[0].replace(/(.)\/+$/, '$1') || null;
    if (pagePath && !/^\/[^\s\u0000-\u001f]*$/.test(pagePath)) throw new BadRequestException('The page must be a path in the app, like /orders');
    const keys = p.kind === 'SITE' ? [] : this.assets.parseKeys({ slug: p.slug, kind: p.kind }, assets);
    const build = await this.liveBuild(p.id);
    const pointed = await this.pointed(p, target, notes);   // (read before the check that nothing is running: the time between the check and the new job is the shortest it can be)
    await this.assertIdle(p.id);
    const job = await this.queue(p.id, build.briefVersion, 'CHANGE', text.slice(0, 4000), null, pagePath?.slice(0, 190), keys, pointed.target, pointed.notes);
    await this.projects.touch(p.id);
    return this.view(job, p.slug);
  }

  /** Puts the app back as it was before a change (a CHANGE job that restores, without AI). */
  async undoChange(user: AuthUser, slug: string, id: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const change = await this.prisma.buildJob.findFirst({ where: { id, projectId: p.id, kind: 'CHANGE', status: 'PASSED' } });
    if (!change) throw new NotFoundException('No such change');
    const build = await this.liveBuild(p.id);
    await this.assertIdle(p.id);
    const job = await this.queue(p.id, build.briefVersion, 'CHANGE', `Undo: ${change.prompt ?? 'the change'}`.slice(0, 4000), change.id);
    await this.projects.touch(p.id);
    return this.view(job, p.slug);
  }

  /** Runs a job again: a Spec job as itself (the same change, if it was one), a Build from the latest approved brief. */
  async retry(user: AuthUser, id: string) {
    const j = await this.find(user, id);
    assertWritable(j.project);
    // what it pointed at is found again against the plan as it stands now, not as it stood when the job was made (read before the check that nothing is running)
    const pointed = await this.pointed(j.project, (j.target as Target | null) ?? undefined, Array.isArray(j.notes) ? (j.notes as Note[]) : undefined);
    await this.assertIdle(j.projectId);
    const brief = await this.prisma.brief.findFirst({ where: { projectId: j.projectId, approvedAt: { not: null } }, orderBy: { version: 'desc' } });
    if (!brief) throw new BadRequestException('Approve the brief before building');
    // Build again starts over: a BUILD's `ref` means "continue that one", which only Continue from here asks for
    const job = await this.queue(j.projectId, brief.version, j.kind, j.prompt, j.kind === 'BUILD' ? null : j.ref, j.pagePath, assetKeys(j.assets), pointed.target, pointed.notes);
    await this.projects.touch(j.projectId);
    return this.view(job, j.project.slug);
  }

  /**
   * "Continue from here": a new build that keeps what a stopped one had written and checked (its progress, or the
   * manifest it wrote) and writes only what is left, with a fresh budget. Only the project's latest build, on the
   * spec it was built from.
   */
  async continue(user: AuthUser, id: string) {
    const j = await this.find(user, id);
    assertWritable(j.project);
    await this.assertIdle(j.projectId);
    // a website's build keeps every section that is written and unchanged (its writers skip them), so going on is building it
    // again from the plan it was built from: only the project's latest build, that stopped
    if (j.project.kind === 'SITE') {
      if (j.kind !== 'BUILD' || (j.status !== 'FAILED' && j.status !== 'CANCELLED')) throw new BadRequestException('This build didn’t stop');
      if (!(await this.isLatest(j))) throw new BadRequestException('A newer build or a change to the plan came after this one, so it can only be built again.');
    } else {
      const r = resumeInfo(j, j.project.slug, await this.isLatest(j));
      if (!r.ok) throw new BadRequestException(r.why ?? 'This build can’t continue — build again');
    }
    const job = await this.queue(j.projectId, j.briefVersion, 'BUILD', null, j.id);
    await this.projects.touch(j.projectId);
    return this.view(job, j.project.slug);
  }

  /** Ends a job that never started. Running jobs are cancelled through the worker. */
  async finish(jobId: string, status: 'PASSED' | 'FAILED' | 'CANCELLED', error?: string) {
    this.lastError.delete(jobId);
    await this.prisma.buildJob.update({ where: { id: jobId }, data: { status, endedAt: new Date(), ...(error ? { error } : {}) } });
    // a run stopped before it reported its tokens still counts, with the cost it recorded
    await this.usage.settle(jobId, { leftover: true });
  }
}
