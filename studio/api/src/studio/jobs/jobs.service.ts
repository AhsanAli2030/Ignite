import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Prisma, type BuildJob, type JobKind } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GEN, GEN_SITES, SITE_SPECS, SPECS, claudeAuth } from '../paths';
import { listening } from '../proc';
import { ProjectsService } from '../projects.service';
import { checkSiteUrl, hostOf } from '../site/source-url';
import { SiteService, siteOneRun } from '../site/site.service';
import { APPROVE_AT, LOOK_REQUEST, SITE_APPROVE_AT, coverage, demoKey, isBlocked, lateAsk, lint, lookKey, partsSentence, siteBriefSchema, siteCoverage, siteLint, siteLookKey, defaultSendTo, type Brief, type JobEvent, type LiveEvent, type LiveJobEvent, type StoredJobEvent } from '../shared';
import { UsageService } from '../usage.service';
import { resumeInfo, simplifiedOf } from './stop-reason';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * A Brief built in one run from Approve: its skeleton compiles the data model at once, so the spec needs no review of its
 * own and the Build follows it page by page. STUDIO_THROUGH=off brings back Approve spec for every app.
 */
const oneRun = (b: Brief) => b.skeleton === 1 && (process.env.STUDIO_THROUGH ?? 'on').toLowerCase() !== 'off';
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
  readonly bus = new EventEmitter();
  private seqs = new Map<string, number>();
  private chains = new Map<string, Promise<unknown>>();
  private queueing: Promise<unknown> = Promise.resolve();

  /** Stops a job, queued or running (set by the WorkerService, which owns the running ones). */
  onCancel?: (jobId: string) => Promise<void>;

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly usage: UsageService, private readonly sites: SiteService) {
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
    let seq = this.seqs.get(jobId);
    if (seq === undefined) {
      const last = await this.prisma.jobEvent.findFirst({ where: { jobId }, orderBy: { seq: 'desc' }, select: { seq: true } });
      seq = last?.seq ?? 0;
    }
    seq += 1;
    this.seqs.set(jobId, seq);
    const at = new Date();
    // A busy machine can starve the DB pool for a few seconds; a lost event write must not take the API (and every
    // running build) down with it: transient pool/connection errors are tried again before giving up.
    for (let attempt = 0; ; attempt++) {
      try {
        await this.prisma.jobEvent.create({ data: { jobId, seq, type: event.type, data: event as unknown as Prisma.InputJsonValue, at } });
        break;
      } catch (e) {
        const transient = /pool timeout|P2024|P2039|P1001|P1017|ECONNRESET|Connection lost/i.test(String((e as Error)?.message ?? e));
        if (!transient || attempt >= 5) throw e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      }
    }
    const job: Prisma.BuildJobUpdateInput = {};
    if (event.type === 'phase') job.phase = event.phase;
    if (event.type === 'usage') { job.turns = event.turns; job.costUsd = event.costUsd; }
    if (event.type === 'error') job.error = event.message;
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

  view(j: BuildJob, slug: string) {
    const passed = j.status === 'PASSED';
    return {
      id: j.id, number: j.number, projectSlug: slug, briefVersion: j.briefVersion, status: j.status, phase: j.phase,
      kind: j.kind, prompt: j.kind === 'EXPLORE' ? null : j.prompt, approvedAt: iso(j.approvedAt), ref: j.ref, reply: j.reply, needsSpec: j.needsSpec, unchanged: j.unchanged,
      title: j.title, pagePath: j.pagePath,
      costUsd: Number(j.costUsd), turns: j.turns, billing: j.billing === 'subscription' ? 'subscription' : 'api-key',
      webPort: passed ? j.webPort : null, apiPort: passed ? j.apiPort : null,
      error: j.error, startedAt: iso(j.startedAt), endedAt: iso(j.endedAt), createdAt: j.createdAt.toISOString(),
    };
  }

  async list(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    const rows = await this.prisma.buildJob.findMany({ where: { projectId: p.id }, orderBy: { number: 'desc' } });
    return rows.map((j) => this.view(j, p.slug));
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
    // a job that serves nothing (reading a site, preparing the Brief's look and demo data) holds no ports of its own
    const own = await this.prisma.buildJob.findFirst({ where: { projectId, kind: { notIn: ['EXPLORE', 'LOOK'] } }, orderBy: { number: 'desc' } });
    if (own) {
      // a port held since a Spec job reserved it, before anything of this project has ever run on it, is someone else's
      // (another Studio on this machine can't see this pool): take another rather than fail the build that needs it
      const built = await this.prisma.buildJob.count({ where: { projectId, kind: 'BUILD' } });
      // a pair another project was also promised (reserved before the queue was one at a time) can't be relied on
      const shared = await this.prisma.buildJob.count({ where: { webPort: own.webPort, projectId: { not: projectId } } });
      if (!shared && (built || !(await listening(own.webPort)))) return { webPort: own.webPort, apiPort: own.apiPort };
    }
    const taken = new Set((await this.prisma.buildJob.findMany({ select: { webPort: true, apiPort: true } })).flatMap((j) => [j.webPort, j.apiPort]));
    const pool = previewPorts();
    for (let web = pool.from; web < pool.to; web += 2) {
      if (taken.has(web) || taken.has(web + 1)) continue;
      if ((await listening(web)) || (await listening(web + 1))) continue;
      return { webPort: web, apiPort: web + 1 };
    }
    throw new BadRequestException(`No free ports left for a preview (${pool.from}–${pool.to})`);
  }

  /** One at a time: two approvals at the same moment would otherwise read the same free ports and share them. */
  private queue(...args: Parameters<JobsService['enqueue']>) {
    const job = this.queueing.then(() => this.enqueue(...args));
    this.queueing = job.catch(() => undefined);
    return job;
  }

  /** `approved`: a Spec approved with its Brief (one run), approved as it is made — the worker never sees it unapproved. */
  private async enqueue(projectId: string, briefVersion: number, kind: JobKind = 'BUILD', prompt?: string | null, ref?: string | null, pagePath?: string | null, approved = false) {
    // reading a site serves nothing: it takes no ports from the pool
    const ports = kind === 'EXPLORE' || kind === 'LOOK' ? { webPort: 0, apiPort: 0 } : await this.ports(projectId);
    const last = await this.prisma.buildJob.findFirst({ where: { projectId }, orderBy: { number: 'desc' }, select: { number: true } });
    return this.prisma.buildJob.create({
      data: { billing: claudeAuth(), projectId, number: (last?.number ?? 0) + 1, briefVersion, kind, prompt: prompt ?? null, ref: ref ?? null, pagePath: pagePath ?? null, ...(approved ? { approvedAt: new Date() } : {}), ...ports },
    });
  }

  private async assertIdle(projectId: string) {
    // the look being designed for the Brief never holds anything up: a Spec waits for it by itself
    const busy = await this.prisma.buildJob.findFirst({ where: { projectId, kind: { not: 'LOOK' }, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (!busy) return;
    const site = (await this.prisma.project.findUnique({ where: { id: projectId }, select: { kind: true } }))?.kind === 'SITE';
    throw new BadRequestException(busy.kind === 'EXPLORE' ? 'Studio is still exploring this site' : `${busy.kind === 'SPEC' ? (site ? 'The plan' : 'The spec') : `Build #${busy.number}`} is still running`);
  }

  assertNotRunning(projectId: string) {
    return this.assertIdle(projectId);
  }

  /** The latest Spec job, which the Spec page shows and the person approves. */
  latestSpec(projectId: string) {
    return this.prisma.buildJob.findFirst({ where: { projectId, kind: 'SPEC' }, orderBy: { number: 'desc' } });
  }

  /** Queues the reading of a site. What it reads travels with the job: the project changes only when a run passes. */
  async startExplore(p: Awaited<ReturnType<ProjectsService['find']>>, input: { url: string; request: string; permission?: { by: string; at: string } }) {
    await this.assertIdle(p.id);
    const brief = await this.projects.latestBrief(p.id);
    if (!brief) throw new NotFoundException('This project has no brief');
    const job = await this.queue(p.id, brief.version, 'EXPLORE', JSON.stringify(input));
    await this.projects.touch(p.id);
    return this.view(job, p.slug);
  }

  /**
   * Explore again: a new address or prompt, or the same ones. Only before the brief is approved. The person's word
   * covers one site, so another site needs it again.
   */
  async exploreAgain(user: AuthUser, p: Awaited<ReturnType<ProjectsService['find']>>, body: { url?: unknown; request?: unknown; permission?: unknown }) {
    if (p.kind !== 'SITE') throw new BadRequestException('This project isn’t a website');
    const cur = await this.projects.latestBrief(p.id);
    const source = cur ? siteBriefSchema.safeParse(cur.data).data?.source : undefined;
    if (!source) throw new BadRequestException('This site was started with the interview');
    if (await this.prisma.brief.count({ where: { projectId: p.id, approvedAt: { not: null } } })) throw new BadRequestException('The brief is approved: change it on the Brief page instead');
    const url = (await checkSiteUrl(typeof body.url === 'string' && body.url.trim() ? body.url : source.url)).toString();
    const changedSite = hostOf(url) !== hostOf(source.url);
    if (changedSite && body.permission !== true) throw new BadRequestException('Confirm that you own this site or have permission to use its content');
    return this.startExplore(p, {
      url,
      request: typeof body.request === 'string' ? body.request.trim().slice(0, 4000) : source.request,
      ...(changedSite ? { permission: { by: user.id, at: new Date().toISOString() } } : {}),
    });
  }

  /** A website's brief, approved: its own coverage and lint; the Plan comes next (a SPEC job). */
  private async approveSite(p: Awaited<ReturnType<ProjectsService['find']>>) {
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) throw new NotFoundException('This project has no brief');
    const data = this.sites.briefData(cur, p.slug);
    if (isBlocked(siteLint(data))) throw new BadRequestException('Resolve the blocking items in the brief first');
    if (siteCoverage(data).total < SITE_APPROVE_AT) throw new BadRequestException(`The brief needs at least ${SITE_APPROVE_AT}% coverage before the site can be planned`);
    await this.assertIdle(p.id);
    const first = !(await this.prisma.buildJob.count({ where: { projectId: p.id, kind: { notIn: ['EXPLORE', 'LOOK'] } } }));
    // uploads may already be in site-specs/<slug>: only a generated site, or a plan with no job behind it, is someone else's
    if (first && (existsSync(path.join(GEN_SITES, p.slug)) || existsSync(path.join(SITE_SPECS, p.slug, 'plan.json')))) {
      throw new BadRequestException(`A site called "${p.slug}" already exists in gen-sites/ or site-specs/. Rename the project to build it.`);
    }
    const through = siteOneRun(data);
    let row = cur;
    if (!cur.approvedAt) {
      // forms the person gave no address for send to the account's email (in Studio they land in the Inbox either way);
      // every site, a site read from an address too: the Brief's lint promises it
      const patches = defaultSendTo(data, await this.sites.ownerEmail(p));
      if (patches.length) row = await this.sites.writeBrief(p, { patches });
    }
    const brief = row.approvedAt ? row : await this.prisma.brief.update({ where: { id: row.id }, data: { approvedAt: new Date() } });
    // one run: the design made in the background is used as it is; when the Brief changed after it, its own job makes it
    // again first, and the Plan follows that job (it never designs a look alongside one)
    if (through) await this.prepareLook(p, { approving: true }).catch(() => null);
    const job = await this.queue(p.id, brief.version, 'SPEC', null, null, null, through);
    await this.projects.touch(p.id);
    return { brief: this.sites.briefVersionView(brief, p.slug), job: this.view(job, p.slug) };
  }

  async approve(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    if (p.kind === 'SITE') return this.approveSite(p);
    await this.projects.briefSettled(p.id); // the interview's last updates, when the question was shown before they were saved
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) throw new NotFoundException('This project has no brief');
    const data = this.projects.briefData(cur);
    if (isBlocked(lint(data))) throw new BadRequestException('Resolve the blocking items in the brief first');
    if (coverage(data).total < APPROVE_AT) throw new BadRequestException(`The brief needs at least ${APPROVE_AT}% coverage before it can be built`);
    await this.assertIdle(p.id);
    // preparing the Brief writes nothing into specs/: only a real run counts as this app's first
    const first = !(await this.prisma.buildJob.count({ where: { projectId: p.id, kind: { not: 'LOOK' } } }));
    if (first && (existsSync(path.join(SPECS, slug)) || existsSync(path.join(GEN, slug)))) {
      throw new BadRequestException(`An app called "${slug}" already exists in specs/ or gen-projects/. Rename the project to build it.`);
    }
    const brief = cur.approvedAt ? cur : await this.prisma.brief.update({ where: { id: cur.id }, data: { approvedAt: new Date() } });
    // the look and the demo rows are the Brief's: when the Brief changed after they were made (or they never were), its
    // own job makes them now, queued before the Spec, which follows it (worker.briefAndPrep) and never designs a look
    // itself. Approve isn't held up by it: the data model, workflows and site map start at once; only the look waits
    await this.prepareLook(p).catch(() => null);
    // An approved brief goes to the Spec stage. A Brief with its skeleton is one run to a working app: the spec is
    // approved with it, and the Build follows the Spec page by page (worker.service). An older one waits for Approve spec.
    const job = await this.queue(p.id, brief.version, 'SPEC', null, null, null, oneRun(data));
    await this.projects.touch(p.id);
    return { brief: this.projects.briefVersionView(brief), job: this.view(job, p.slug) };
  }

  /**
   * A website change that needs a part of the kit (film, depth, live 3D) the site was planned without: refused at once
   * with where to ask for it (the Brief, then a new plan), instead of an edit that can't use what isn't there.
   */
  private async refuseLateAsk(p: { id: string; slug: string; kind: string }, text: string, briefVersion: number, stage: 'plan' | 'built') {
    if (p.kind !== 'SITE' || text === LOOK_REQUEST || text.startsWith('Undo: ')) return;
    const row = await this.prisma.brief.findFirst({ where: { projectId: p.id, version: briefVersion } });
    if (!row) return;
    const late = lateAsk(text, this.sites.briefData(row, p.slug).experience, stage);
    if (!late) return;
    // planned again with it but not built yet: the new plan is the way
    const newer = await this.prisma.brief.findFirst({ where: { projectId: p.id, approvedAt: { not: null }, version: { gt: briefVersion } }, orderBy: { version: 'desc' } });
    if (newer && late.missing.every((x) => this.sites.briefData(newer, p.slug).experience.includes(x))) {
      throw new BadRequestException(`The new plan has ${partsSentence(late.missing)}: approve it on the Plan page, and Studio builds the site with it.`);
    }
    throw new BadRequestException(late.message);
  }

  /**
   * The Build that follows a Spec approved with its Brief (one run): created running, beside it, on the same ports and
   * Brief, linked by `ref`. The worker runs it at once, outside the queue (which would hold it behind its own Spec).
   */
  startCompanion(specId: string) {
    const job = this.queueing.then(async () => {
      const spec = await this.prisma.buildJob.findUniqueOrThrow({ where: { id: specId } });
      const last = await this.prisma.buildJob.findFirst({ where: { projectId: spec.projectId }, orderBy: { number: 'desc' }, select: { number: true } });
      return this.prisma.buildJob.create({
        data: {
          billing: claudeAuth(), projectId: spec.projectId, number: (last?.number ?? 0) + 1, briefVersion: spec.briefVersion, kind: 'BUILD',
          ref: spec.id, status: 'RUNNING', startedAt: new Date(), webPort: spec.webPort, apiPort: spec.apiPort,
        },
      });
    });
    this.queueing = job.catch(() => undefined);
    return job;
  }

  /**
   * The look and the demo data for the Brief, side by side, as soon as the interview is done (the look: a saved design
   * reused when it rates 7/10 or more, else a new one; the demo rows: the Brief's own names, the seed generator's words
   * for the rest, no model), kept in the Brief so Approve finds them ready — and made again at Approve when the Brief
   * changed after them, so the Spec only follows them. Nothing when both still fit the Brief, when one is
   * already being made, or when something else is running; never into another app's spec folder.
   */
  async prepareLook(p: { id: string; slug: string; kind: string }, opts: { another?: boolean; approving?: boolean } = {}) {
    if (p.kind === 'SITE') return this.prepareSiteLook(p, opts);
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) return null;
    const data = this.projects.briefData(cur);
    // nothing to do while the look and the demo rows were both made for the Brief as it is
    if (data.look && data.look.key === lookKey(data) && (data.skeleton !== 1 || data.demo.seed?.briefKey === demoKey(data))) return null;
    if (!(await this.prisma.buildJob.count({ where: { projectId: p.id } })) && (existsSync(path.join(SPECS, p.slug)) || existsSync(path.join(GEN, p.slug)))) return null;
    const active = await this.prisma.buildJob.findFirst({ where: { projectId: p.id, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (active) return null;
    return this.queue(p.id, cur.version, 'LOOK');
  }

  /**
   * A website's design, made while the person is still in the interview or on the Brief (a LOOK job): a saved design
   * that rates 7/10 or more made this organisation's own, else a new design family and its art director, with the film's
   * look or the depth world. Kept in the Brief (`prepared`) while what it depends on (siteLookKey) is unchanged.
   * `another`: the person wants a different one. Never for a site read from an address (it keeps its two steps).
   */
  private async prepareSiteLook(p: { id: string; slug: string }, opts: { another?: boolean; approving?: boolean }) {
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) return null;
    // an approved Brief's design is its run's business (an upload in the Preview, say, makes nothing in the background);
    // Approve itself still has one made when the one prepared no longer fits
    if (cur.approvedAt && !opts.approving) {
      if (opts.another) throw new BadRequestException('This brief is approved: ask for a different look in the Preview instead');
      return null;
    }
    const data = this.sites.briefData(cur, p.slug);
    if (data.source || !siteOneRun(data)) return null;
    if (!opts.another && data.prepared?.key === siteLookKey(data)) return null;
    const first = !(await this.prisma.buildJob.count({ where: { projectId: p.id, kind: { notIn: ['EXPLORE', 'LOOK'] } } }));
    if (first && (existsSync(path.join(GEN_SITES, p.slug)) || existsSync(path.join(SITE_SPECS, p.slug, 'plan.json')))) return null;
    const active = await this.prisma.buildJob.findFirst({ where: { projectId: p.id, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (active) {
      if (opts.another) throw new BadRequestException(active.kind === 'LOOK' ? 'A design is already being made: wait for it, then ask for another' : 'Wait for the run that is going on to finish');
      // at Approve, a design still being made for the Brief as it was before is stopped: a fresh one starts, and the
      // Plan follows that one (otherwise it would wait for a design it can't use)
      const stale = opts.approving && active.kind === 'LOOK' && (await this.sites.lookKeyOf(active, p.slug)) !== siteLookKey(data);
      if (!stale || !this.onCancel) return null;
      await this.onCancel(active.id);
    }
    return this.queue(p.id, cur.version, 'LOOK', opts.another ? LOOK_REQUEST : null);
  }

  /** "Try another look" on a website before it is approved: a new background design, clear of the one shown. */
  async anotherSiteLook(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    if (p.kind !== 'SITE') throw new BadRequestException('This project isn’t a website');
    const job = await this.prepareSiteLook(p, { another: true });
    if (!job) throw new BadRequestException('There is no design to change yet');
    return this.view(job, p.slug);
  }

  /** A change to the spec in the person's words: a Spec job that edits the spec on disk. */
  async editSpec(user: AuthUser, slug: string, prompt: string) {
    const p = await this.projects.find(user, slug);
    const text = prompt.trim();
    if (text.length < 4) throw new BadRequestException('Describe the change you want');
    const brief = await this.prisma.brief.findFirst({ where: { projectId: p.id, approvedAt: { not: null } }, orderBy: { version: 'desc' } });
    if (!brief) throw new BadRequestException('Approve the brief first');
    if (p.kind === 'SITE') {
      if (!this.sites.hasPlan(p.slug)) throw new BadRequestException('There is no plan to change yet');
      if (await this.prisma.buildJob.count({ where: { projectId: p.id, kind: 'BUILD', status: 'PASSED' } })) {
        throw new BadRequestException('This site is built: ask for changes in the Preview, where you can see them land.');
      }
      await this.refuseLateAsk(p, text, brief.version, 'plan');
    } else if (!existsSync(path.join(SPECS, p.slug, `${p.slug}.manifest.json`))) throw new BadRequestException('There is no spec to change yet');
    await this.assertIdle(p.id);
    const job = await this.queue(p.id, brief.version, 'SPEC', text.slice(0, 4000));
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
    await this.assertIdle(p.id);
    const spec = await this.latestSpec(p.id);
    if (!spec) throw new BadRequestException(`There is no ${p.kind === 'SITE' ? 'plan' : 'spec'} yet: approve the brief first`);
    if (spec.status !== 'PASSED') throw new BadRequestException(`The ${p.kind === 'SITE' ? 'plan' : 'spec'} has to pass its checks before it can be approved`);
    // a one run's Plan was approved with its Brief and has its Build already
    if (await this.prisma.buildJob.count({ where: { ref: spec.id, kind: 'BUILD' } })) throw new BadRequestException(`This ${p.kind === 'SITE' ? 'plan' : 'spec'} is already built: build again from the Build tab`);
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
   * are looking at in the preview, so "this page" means it.
   */
  async requestChange(user: AuthUser, slug: string, prompt: string, page?: string) {
    const p = await this.projects.find(user, slug);
    const text = prompt.trim();
    if (text.length < 3) throw new BadRequestException('Describe the change you want');
    // a path in the app, without its query or hash: no spaces or control characters
    const pagePath = page?.trim().split(/[?#]/)[0] || null;
    if (pagePath && !/^\/[^\s\u0000-\u001f]*$/.test(pagePath)) throw new BadRequestException('The page must be a path in the app, like /orders');
    const build = await this.liveBuild(p.id);
    await this.refuseLateAsk(p, text, build.briefVersion, 'built');
    await this.assertIdle(p.id);
    const job = await this.queue(p.id, build.briefVersion, 'CHANGE', text.slice(0, 4000), null, pagePath?.slice(0, 190));
    await this.projects.touch(p.id);
    return this.view(job, p.slug);
  }

  /** Puts the app back as it was before a change (a CHANGE job that restores, without AI). */
  async undoChange(user: AuthUser, slug: string, id: string) {
    const p = await this.projects.find(user, slug);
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
    if (j.kind === 'EXPLORE') return this.exploreAgain(user, j.project, {});
    await this.assertIdle(j.projectId);
    const brief = await this.prisma.brief.findFirst({ where: { projectId: j.projectId, approvedAt: { not: null } }, orderBy: { version: 'desc' } });
    if (!brief) throw new BadRequestException('Approve the brief before building');
    // a website's change that failed for want of a part (asked before this check existed) would only fail again
    if (j.prompt && (j.kind === 'SPEC' || j.kind === 'CHANGE')) await this.refuseLateAsk(j.project, j.prompt, j.kind === 'SPEC' ? brief.version : j.briefVersion, j.kind === 'SPEC' ? 'plan' : 'built');
    // Build again starts over: a BUILD's `ref` means "continue that one", which only Continue from here asks for
    // a one-run Spec again is one run again: approved with its Brief, its Build following it
    const again = j.kind === 'SPEC' && !j.prompt && (j.project.kind === 'SITE' ? siteOneRun(this.sites.briefData(brief, j.project.slug)) : oneRun(this.projects.briefData(brief)));
    const job = await this.queue(j.projectId, brief.version, j.kind, j.prompt, j.kind === 'BUILD' ? null : j.ref, j.pagePath, again);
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
    await this.assertIdle(j.projectId);
    const r = resumeInfo(j, j.project.slug, await this.isLatest(j));
    if (!r.ok) throw new BadRequestException(r.why ?? 'This build can’t continue — build again');
    const job = await this.queue(j.projectId, j.briefVersion, 'BUILD', null, j.id);
    await this.projects.touch(j.projectId);
    return this.view(job, j.project.slug);
  }

  /** Ends a job that never started. Running jobs are cancelled through the worker. */
  async finish(jobId: string, status: 'PASSED' | 'FAILED' | 'CANCELLED', error?: string) {
    await this.prisma.buildJob.update({ where: { id: jobId }, data: { status, endedAt: new Date(), ...(error ? { error } : {}) } });
    // a run stopped before it reported its tokens still counts, with the cost it recorded
    await this.usage.settle(jobId, { leftover: true });
  }
}
