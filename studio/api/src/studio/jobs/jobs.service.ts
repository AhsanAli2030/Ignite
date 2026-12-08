import { BadRequestException, Injectable, Logger, NotFoundException, type OnApplicationShutdown } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Prisma, type BuildJob, type JobKind, type Project as ProjectRow } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AssetsService, assetKeys } from '../assets.service';
import { approveBrief } from '../brief-write';
import { GEN, GEN_SITES, SITE_SPECS, SPECS, claudeAuth, jobDir } from '../paths';
import { listening } from '../proc';
import { ProjectsService, assertWritable } from '../projects.service';
import { checkSiteUrl, hostOf } from '../site/source-url';
import { SiteService, siteOneRun } from '../site/site.service';
import {
  APPROVE_AT, LOOK_REQUEST, MAP_REQUEST, SITE_APPROVE_AT, briefReady, briefSchema, cleanSpecTitle, coverage, defaultSendTo, demoKey, isBlocked, lateAsk, lint, lookKey, partsSentence, siteBriefSchema, siteCoverage, siteLint, siteLookKey, siteMapKey,
  type Brief, type JobEvent, type LiveEvent, type LiveJobEvent, type Note, type SiteAsset, type StoredJobEvent, type Target,
} from '../shared';
import { foundOn, withSources } from '../target';
import { UsageService } from '../usage.service';
import { resumeInfo, simplifiedOf } from './stop-reason';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
/** What a job is billed to: the key only when the Builder bills it; `interview-key` bills the key for the interview alone. */
const billing = () => (claudeAuth() === 'api-key' ? 'api-key' : 'subscription');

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
 * STUDIO_THROUGH (apps) and STUDIO_SITE_THROUGH (websites): "off" brings back Approve spec, for a Brief built in one run and for a plan
 * that passes (`buildAfterPlan`) alike.
 */
export const throughOn = (kind: 'APP' | 'SITE') => (process.env[kind === 'SITE' ? 'STUDIO_SITE_THROUGH' : 'STUDIO_THROUGH'] ?? 'on').toLowerCase() !== 'off';
/**
 * A Brief built in one run from Approve: its skeleton compiles the data model at once, so the spec needs no review of its
 * own and the Build follows it page by page.
 */
const oneRun = (b: Brief) => b.skeleton === 1 && throughOn('APP');
/**
 * The ports previews are given. Each Studio has its own run, moved by as much as its API's port is: a replica on
 * :23201 hands out 25100 and up, so two Studios on one machine never promise a site the same port.
 */
const previewPorts = () => {
  const shift = Math.max(0, (Number(process.env.PORT) || 3201) - 3201);
  return { from: 5100 + shift, to: 5998 + shift };
};

/** Stored events written together: those emitted within this long go to the database in one insert. */
const SAVE_EVERY_MS = 100;
/** A job's `usage` is stored (and relayed) at most this often: the latest figures, emitted at their time. */
const USAGE_EVERY_MS = 500;
/** The job row's turns and cost follow its `usage` at most this often. */
const JOB_USAGE_EVERY_MS = 1_000;
/** A busy machine can starve the DB pool for a few seconds: these are tried again before giving up. */
const transient = (e: unknown) => /pool timeout|P2024|P2039|P1001|P1017|ECONNRESET|Connection lost/i.test(String((e as Error)?.message ?? e));

type EventRow = { jobId: string; seq: number; type: string; data: Prisma.InputJsonValue; at: Date };
/** An event relayed and not yet in the database: `saved` resolves its emit once it is. */
type Unsaved = { row: EventRow; stored: StoredJobEvent; saved: () => void };

/**
 * Builds as data: the job rows, their append-only event log (seq per job, relayed to SSE subscribers the moment it is
 * emitted, stored in small batches right after), approval into a queued job with reserved ports, retry and queued
 * cancels. Running jobs are driven by WorkerService.
 */
@Injectable()
export class JobsService implements OnApplicationShutdown {
  private readonly log = new Logger('Jobs');
  readonly bus = new EventEmitter();
  private seqs = new Map<string, number>();
  /** A job whose last seq is being read from the database: its events wait for it, in the order they came. */
  private loading = new Map<string, Promise<unknown>>();
  /** Events relayed but not stored yet, by job: a page that connects meanwhile reads them from here (eventsAfter). */
  private unsaved = new Map<string, Unsaved[]>();
  /** Each job's store in progress: one batch at a time, in order. */
  private saving = new Map<string, Promise<void>>();
  private saveTimer: NodeJS.Timeout | null = null;
  /** The job row's columns that follow its events (phase, error, title, reply, turns and cost), not written yet. */
  private jobPatch = new Map<string, Prisma.BuildJobUpdateInput>();
  private patchAt = new Map<string, number>();
  private patchTimer = new Map<string, NodeJS.Timeout>();
  /** When each job's `usage` was last emitted, and the latest one held back since (with its emit time and who waits on it). */
  private usageAt = new Map<string, number>();
  private usageHeld = new Map<string, { event: JobEvent; at: Date; waiters: ((e: StoredJobEvent) => void)[]; timer: NodeJS.Timeout }>();
  /** The last `error` stored for each job that has had one, with the seq it got: the same failure told again straight after is stored once. */
  private lastError = new Map<string, { message: string; seq: number }>();
  private queueing: Promise<unknown> = Promise.resolve();

  /**
   * Stops a job, queued or running (set by the WorkerService, which owns the running ones). `reason`: what the job's log says stopped
   * it when Studio did, not the person (who reads "Cancelled by you"): Approve stopping a look made for an earlier Brief. A look
   * stopped so still ends as cancelled.
   */
  onCancel?: (jobId: string, reason?: string) => Promise<void>;
  /** A job was queued (set by the WorkerService): it looks for work at once rather than at its next poll. */
  onQueued?: () => void;

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService, private readonly usage: UsageService, private readonly sites: SiteService, private readonly assets: AssetsService) {
    this.bus.setMaxListeners(200);
  }

  async onApplicationShutdown() {
    for (const jobId of [...this.usageHeld.keys()]) this.releaseUsage(jobId);
    await Promise.all([...new Set([...this.unsaved.keys(), ...this.jobPatch.keys()])].map((jobId) => this.flush(jobId, true)));
  }

  /* ---------- events ---------- */

  /**
   * Appends an event: its seq and time (`at`, now) are given at once and it is relayed to whoever watches at once; it is stored
   * with whatever else comes within SAVE_EVERY_MS (`done` and `error` at once). The promise resolves once it has its seq and
   * was relayed (a page reading the log meanwhile gets it from memory: eventsAfter) — a `done` only once it is stored, and
   * finish() stores whatever is left. Seq stays ordered per job however lines arrive. `usage` is held to one every
   * USAGE_EVERY_MS (the latest), released before an end.
   */
  emit(jobId: string, event: JobEvent): Promise<StoredJobEvent> {
    if (event.type === 'usage') return this.throttleUsage(jobId, event);
    // the last figures before the end, so they are stored before it
    if (event.type === 'done' || event.type === 'error') this.releaseUsage(jobId);
    return this.put(jobId, event, new Date());
  }

  private put(jobId: string, event: JobEvent, at: Date): Promise<StoredJobEvent> {
    const before = this.loading.get(jobId);
    if (!before && this.seqs.has(jobId)) return this.place(jobId, event, at);
    // the next event waits for this one to be placed (its seq), not stored: `saved` is wrapped so the chain doesn't wait on it
    // (read again if an earlier read failed: loadSeq is nothing once the seq is known)
    const placed = (before ? before.then(() => this.loadSeq(jobId)) : this.loadSeq(jobId)).then(() => ({ saved: this.place(jobId, event, at) }));
    const tail = placed.catch(() => undefined);
    this.loading.set(jobId, tail);
    void tail.then(() => { if (this.loading.get(jobId) === tail) this.loading.delete(jobId); });
    return placed.then((p) => p.saved);
  }

  private async loadSeq(jobId: string) {
    if (this.seqs.has(jobId)) return;
    const last = await this.prisma.jobEvent.findFirst({ where: { jobId }, orderBy: { seq: 'desc' }, select: { seq: true } });
    if (!this.seqs.has(jobId)) this.seqs.set(jobId, last?.seq ?? 0);
  }

  /** The event's seq, relayed now, queued to be stored. */
  private place(jobId: string, event: JobEvent, at: Date): Promise<StoredJobEvent> {
    // A runner says why it failed and the worker says it again, in the same words and at once (both are forwarded, the runner's phase and the worker's may differ): the log and
    // the Build page have it once. The same words after anything else was stored (another page failing, another round) are another failure.
    if (event.type === 'error') {
      const last = this.lastError.get(jobId);
      if (last && last.message === event.message && last.seq === this.seqs.get(jobId)) return Promise.resolve({ ...event, seq: last.seq, at: at.toISOString() } as StoredJobEvent);
    }
    const seq = (this.seqs.get(jobId) ?? 0) + 1;
    this.seqs.set(jobId, seq);
    if (event.type === 'error') this.lastError.set(jobId, { message: event.message, seq });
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
    if (Object.keys(job).length) this.jobPatch.set(jobId, { ...this.jobPatch.get(jobId), ...job });
    const stored = { ...event, seq, at: at.toISOString() } as StoredJobEvent;
    const saved = new Promise<StoredJobEvent>((resolve) => {
      const list = this.unsaved.get(jobId) ?? [];
      list.push({ row: { jobId, seq, type: event.type, data: event as unknown as Prisma.InputJsonValue, at }, stored, saved: () => resolve(stored) });
      this.unsaved.set(jobId, list);
    });
    // relayed first: the page sees it now, not after the database has it
    this.bus.emit(jobId, stored);
    if (event.type === 'done' || event.type === 'error') void this.flush(jobId);
    else this.saveTimer ??= setTimeout(() => { this.saveTimer = null; for (const id of [...this.unsaved.keys()]) void this.flush(id); }, SAVE_EVERY_MS);
    return event.type === 'done' ? saved : Promise.resolve(stored);
  }

  /** Everything the job has emitted so far, stored (with its row's columns). */
  stored(jobId: string): Promise<void> {
    this.releaseUsage(jobId);
    return (this.loading.get(jobId) ?? Promise.resolve()).then(() => this.flush(jobId, true));
  }

  /** Stores what the job has waiting (one batch at a time) and its row's columns; `force`: turns and cost too, however soon. */
  private flush(jobId: string, force = false): Promise<void> {
    const next = (this.saving.get(jobId) ?? Promise.resolve()).then(() => this.save(jobId, force));
    this.saving.set(jobId, next);
    void next.then(() => { if (this.saving.get(jobId) === next) this.saving.delete(jobId); });
    return next;
  }

  private async save(jobId: string, force: boolean) {
    const batch = [...(this.unsaved.get(jobId) ?? [])];
    if (batch.length) {
      for (let attempt = 0; ; attempt++) {
        try {
          const rows = batch.map((u) => u.row);
          if (this.prisma.jobEvent.createMany) await this.prisma.jobEvent.createMany({ data: rows, skipDuplicates: true });
          else for (const data of rows) await this.prisma.jobEvent.create({ data });
          break;
        } catch (e) {
          if (!transient(e) || attempt >= 5) {
            // relayed already: a page open now has it; one that connects later won't
            this.log.error(`job ${jobId}: events ${batch[0].row.seq}–${batch[batch.length - 1].row.seq} not stored: ${(e as Error).message}`);
            break;
          }
          await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        }
      }
      // off the waiting list only once stored: a reader between the relay and now finds them in memory
      const rest = (this.unsaved.get(jobId) ?? []).filter((u) => !batch.includes(u));
      if (rest.length) this.unsaved.set(jobId, rest);
      else this.unsaved.delete(jobId);
    }
    await this.savePatch(jobId, force);
    for (const u of batch) u.saved();
  }

  /** The job row's columns: at once, except a change of turns and cost alone (at most once every JOB_USAGE_EVERY_MS, unless `force`). */
  private async savePatch(jobId: string, force: boolean) {
    const patch = this.jobPatch.get(jobId);
    if (!patch) return;
    const usageOnly = Object.keys(patch).every((k) => k === 'turns' || k === 'costUsd');
    const wait = JOB_USAGE_EVERY_MS - (Date.now() - (this.patchAt.get(jobId) ?? 0));
    if (usageOnly && !force && wait > 0) {
      if (!this.patchTimer.has(jobId)) {
        const t = setTimeout(() => { this.patchTimer.delete(jobId); void this.flush(jobId); }, wait);
        t.unref?.();
        this.patchTimer.set(jobId, t);
      }
      return;
    }
    this.jobPatch.delete(jobId);
    clearTimeout(this.patchTimer.get(jobId));
    this.patchTimer.delete(jobId);
    if (usageOnly) this.patchAt.set(jobId, Date.now());
    try {
      await this.prisma.buildJob.update({ where: { id: jobId }, data: patch });
    } catch (e) {
      this.log.warn(`job ${jobId}: its row not updated (${Object.keys(patch).join(', ')}): ${(e as Error).message}`);
    }
  }

  /** `usage` at most once every USAGE_EVERY_MS: the first at once, then the latest when the time is up. */
  private throttleUsage(jobId: string, event: JobEvent): Promise<StoredJobEvent> {
    const at = new Date();
    const held = this.usageHeld.get(jobId);
    const since = at.getTime() - (this.usageAt.get(jobId) ?? 0);
    if (!held && since >= USAGE_EVERY_MS) {
      this.usageAt.set(jobId, at.getTime());
      return this.put(jobId, event, at);
    }
    return new Promise((resolve) => {
      if (held) {
        held.event = event;
        held.at = at;
        held.waiters.push(resolve);
        return;
      }
      const timer = setTimeout(() => this.releaseUsage(jobId), Math.max(0, USAGE_EVERY_MS - since));
      timer.unref?.();
      this.usageHeld.set(jobId, { event, at, waiters: [resolve], timer });
    });
  }

  /** The `usage` held back, emitted now (with the time it came). */
  private releaseUsage(jobId: string) {
    const held = this.usageHeld.get(jobId);
    if (!held) return;
    clearTimeout(held.timer);
    this.usageHeld.delete(jobId);
    this.usageAt.set(jobId, Date.now());
    const told = (e: StoredJobEvent) => { for (const w of held.waiters) w(e); };
    this.put(jobId, held.event, held.at).then(told, () => told({ ...held.event, seq: this.seqs.get(jobId) ?? 0, at: held.at.toISOString() } as StoredJobEvent));
  }

  /**
   * What an agent is writing right now (a workflow, a page, the look's colours, its reasoning): relayed to whoever
   * watches, on the job's live channel, never stored — a page that connects later sees the next one.
   */
  broadcast(jobId: string, event: LiveJobEvent) {
    this.bus.emit(`${jobId}:live`, { ...event, at: new Date().toISOString() } satisfies LiveEvent);
  }

  /** Stored events after `after`, with those relayed and not stored yet (read before the database, so none falls between). */
  async eventsAfter(jobId: string, after: number): Promise<StoredJobEvent[]> {
    const waiting = (this.unsaved.get(jobId) ?? []).filter((u) => u.stored.seq > after).map((u) => u.stored);
    const rows = await this.prisma.jobEvent.findMany({ where: { jobId, seq: { gt: after } }, orderBy: { seq: 'asc' } });
    const all = new Map<number, StoredJobEvent>(rows.map((r) => [r.seq, { ...(r.data as object), seq: r.seq, at: r.at.toISOString() } as StoredJobEvent]));
    for (const e of waiting) if (!all.has(e.seq)) all.set(e.seq, e);
    return [...all.values()].sort((a, b) => a.seq - b.seq);
  }

  /* ---------- views ---------- */

  /** `stored`: the project's images, when the caller has read them already (a list of jobs reads them once, not once for each job). */
  view(j: BuildJob, slug: string, stored?: SiteAsset[]) {
    const passed = j.status === 'PASSED';
    return {
      id: j.id, number: j.number, projectSlug: slug, briefVersion: j.briefVersion, status: j.status, phase: j.phase,
      kind: j.kind, prompt: j.kind === 'EXPLORE' ? null : j.prompt, approvedAt: iso(j.approvedAt), ref: j.ref, reply: j.reply, needsSpec: j.needsSpec, unchanged: j.unchanged,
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

  /** The project's most recent job: a newer build or a spec edited since makes an older stopped build stale (a look prepared, or a site read, does not). */
  private async isLatest(j: BuildJob) {
    const last = await this.prisma.buildJob.findFirst({ where: { projectId: j.projectId, kind: { notIn: ['EXPLORE', 'LOOK'] } }, orderBy: { number: 'desc' }, select: { id: true } });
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
    // every pair has been promised to some project. Nothing is given back when a project is archived or left alone, so
    // after a few hundred projects the pool is full: take the pair of a project that isn't running — an archived one
    // first, then the one touched longest ago. That project, when built again, sees the pair is shared and takes another.
    const idle = await this.prisma.buildJob.findMany({
      where: { projectId: { not: projectId }, webPort: { gte: pool.from, lt: pool.to } },
      select: { webPort: true, apiPort: true, project: { select: { archived: true, updatedAt: true } } },
    });
    const byPair = new Map<number, { apiPort: number; archived: boolean; at: number }>();
    for (const j of idle) {
      const had = byPair.get(j.webPort);
      const at = j.project.updatedAt.getTime();
      // a pair several projects hold is as busy as its most recent, and archived only if all of them are
      byPair.set(j.webPort, { apiPort: j.apiPort, archived: (had?.archived ?? true) && j.project.archived, at: Math.max(had?.at ?? 0, at) });
    }
    const order = [...byPair.entries()].sort((a, b) => Number(b[1].archived) - Number(a[1].archived) || a[1].at - b[1].at);
    for (const [web, p] of order) {
      if ((await listening(web)) || (await listening(p.apiPort))) continue;
      return { webPort: web, apiPort: p.apiPort };
    }
    throw new BadRequestException(`No free ports left for a preview (${pool.from}–${pool.to})`);
  }

  /** One at a time: two approvals at the same moment would otherwise read the same free ports and share them. */
  private queue(...args: Parameters<JobsService['enqueue']>) {
    const job = this.queueing.then(() => this.enqueue(...args));
    this.queueing = job.catch(() => undefined);
    void job.then(() => this.onQueued?.(), () => undefined);
    return job;
  }

  /** `approved`: a Spec approved with its Brief (one run), approved as it is made — the worker never sees it unapproved. */
  private async enqueue(projectId: string, briefVersion: number, kind: JobKind = 'BUILD', prompt?: string | null, ref?: string | null, pagePath?: string | null, assets: string[] = [], target?: Target | null, notes?: Note[], approved = false) {
    // reading a site, or preparing a Brief's look, serves nothing: it takes no ports from the pool
    const ports = kind === 'EXPLORE' || kind === 'LOOK' ? { webPort: 0, apiPort: 0 } : await this.ports(projectId);
    const last = await this.prisma.buildJob.findFirst({ where: { projectId }, orderBy: { number: 'desc' }, select: { number: true } });
    return this.prisma.buildJob.create({
      data: { billing: billing(), projectId, number: (last?.number ?? 0) + 1, briefVersion, kind, prompt: prompt ?? null, ref: ref ?? null, pagePath: pagePath ?? null, ...(assets.length ? { assets } : {}), ...(target ? { target } : {}), ...(notes?.length ? { notes } : {}), ...(approved ? { approvedAt: new Date() } : {}), ...ports },
    });
  }

  /** The target and the notes as a job stores them: each with `found`, as the plan stands now. Nothing pointed at, nothing read; a read that fails stores them as they came. */
  private async pointed(p: Awaited<ReturnType<ProjectsService['find']>>, target?: Target, notes?: Note[]): Promise<{ target?: Target; notes?: Note[] }> {
    if (!target && !notes?.length) return {};
    return withSources(this.prisma, p, (m) => this.log.warn(m), { target, notes }, (src) => foundOn(src, target, notes));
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
    await this.sites.settleKit(p);   // the kit as the person's words ask for it, before the brief is checked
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
    const brief = await approveBrief(this.prisma, row);
    // one run: the design made in the background is used as it is; when the Brief changed after it, its own job makes it
    // again first, and the Plan follows that job (it never designs a look alongside one)
    if (through) await this.prepareLook(p, { approving: true }).catch(() => null);
    const job = await this.queue(p.id, brief.version, 'SPEC', null, null, null, [], null, [], through);
    await this.projects.touch(p.id);
    return { brief: this.sites.briefVersionView(brief, p.slug), job: this.view(job, p.slug) };
  }

  async approve(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    if (p.kind === 'SITE') return this.approveSite(p);
    await this.assertLookSettled(p.id);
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
    const brief = await approveBrief(this.prisma, cur);
    // the look and the demo rows are the Brief's: when the Brief changed after they were made (or they never were), its
    // own job makes them now, queued before the Spec, which starts beside it and follows it (worker.briefAndPrep). A look
    // still being made for another look (the answers changed the app's name, its industry, its public site or its design) is
    // stopped instead, and none is queued in its place: the Spec designs the look itself. One still being made for this look
    // is followed, whatever the answers changed in the data: the Spec makes the demo rows again itself, in seconds, when the
    // data model moved under them. Approve isn't held up by either: the data model, workflows and site map start at once;
    // only the look waits
    await this.prepareLook(p, { approving: true }).catch(() => null);
    // An approved brief goes to the Spec stage. A Brief with its skeleton is one run to a working app: the spec is
    // approved with it, and the Build follows the Spec page by page (worker.service). One without is built when its spec passes (buildAfterPlan).
    const job = await this.queue(p.id, brief.version, 'SPEC', null, null, null, [], null, [], oneRun(data));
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
      throw new BadRequestException(`The new plan has ${partsSentence(late.missing)}, and Studio builds the site with it. Ask again once it is built.`);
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
          billing: billing(), projectId: spec.projectId, number: (last?.number ?? 0) + 1, briefVersion: spec.briefVersion, kind: 'BUILD',
          ref: spec.id, status: 'RUNNING', startedAt: new Date(), webPort: spec.webPort, apiPort: spec.apiPort,
        },
      });
    });
    this.queueing = job.catch(() => undefined);
    return job;
  }

  /**
   * The look and the demo data for the Brief, side by side, as soon as the interview has written the Brief (the look: a saved design
   * reused when it rates 7/10 or more, else a new one; the demo rows: the Brief's own names, the seed generator's words
   * for the rest, no model; and the generator's check of the data model they were made for), kept in the Brief so Approve finds
   * them ready — and made again at Approve when the Brief changed after them, so the Spec only follows them. Nothing when both
   * still fit the Brief, when one is already being made, or when something else is running; never into another app's spec folder.
   * `approving` (Approve): a look still being made for another look key than the Brief's (`prepFits`) is stopped, and none is queued
   * in its place: a fresh one would only start beside the Spec, which then designs the look and makes the demo rows itself.
   * `another`: the person wants a different look, made before Approve and only for a look that fits the Brief as it is (the demo rows are left as they are): refused in words
   * while the Brief is not open for review, is approved, or a job of the project is queued or running, and when there is no look yet to be different from.
   */
  async prepareLook(p: ProjectRow | { id: string; slug: string; kind: 'APP' }, opts: { another?: boolean; approving?: boolean } = {}) {
    if (p.kind === 'SITE') return this.prepareSiteLook(p, opts);
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) return null;
    const data = this.projects.briefData(cur);
    if (opts.approving && (await this.stopStaleLook(p.id, data))) return null;
    const fits = !!data.look && data.look.key === lookKey(data);
    if (opts.another) {
      if (cur.approvedAt) throw new BadRequestException('This brief is approved: ask for a different look in the Preview instead');
      if (!briefReady(data)) throw new BadRequestException('The brief isn’t ready to review yet');
    } else if (fits && (data.skeleton !== 1 || data.demo.seed?.briefKey === demoKey(data))) return null;   // nothing to do while the look and the demo rows were both made for the Brief as it is
    if (!(await this.prisma.buildJob.count({ where: { projectId: p.id } })) && (existsSync(path.join(SPECS, p.slug)) || existsSync(path.join(GEN, p.slug)))) return null;
    const active = await this.prisma.buildJob.findFirst({ where: { projectId: p.id, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (active) {
      if (opts.another) throw new BadRequestException(active.kind === 'LOOK' ? 'A look is already being made: wait for it, then ask for another' : 'Wait for the run that is going on to finish');
      return null;
    }
    if (opts.another && !fits) throw new BadRequestException('There is no look to change yet');
    return this.queue(p.id, cur.version, 'LOOK', opts.another ? LOOK_REQUEST : null);
  }

  /**
   * At Approve: the look being made in the background for an app's Brief (a LOOK job; "another look" holds Approve up before it gets
   * here), when it is being made for another look than the Brief's (the answers changed the app's name, its industry, its public site
   * or its design: what the look is made from). It is stopped, and true says so: nothing is queued in its place (a Spec without a look
   * to follow designs it itself, and makes the demo rows itself). False when there is none, or its look fits: the Spec follows it.
   */
  private async stopStaleLook(projectId: string, data: Brief): Promise<boolean> {
    if (!this.onCancel) return false;
    const look = await this.prisma.buildJob.findFirst({ where: { projectId, kind: 'LOOK', status: { in: ['QUEUED', 'RUNNING'] } }, orderBy: { createdAt: 'desc' } });
    if (!look || look.prompt === LOOK_REQUEST || this.prepFits(look.id, data)) return false;
    await this.onCancel(look.id, 'Stopped at Approve: it was made for an earlier version of the brief');
    return true;
  }

  /**
   * Whether the look a LOOK job is making fits this Brief: the copy of the Brief it was started with (`brief.json` in its folder) has
   * the same lookKey. Only the look counts: its demo rows, when the data changed since (another demoKey), cost a Spec that follows the
   * job a few seconds to make again (it refuses rows made for another data model), while stopping the job would cost the look, a
   * minute of designing it again. Brief rows of one version are written over in place, so the job's row can't tell which Brief it was
   * made for; its folder can (as the website's `lookKeyOf` reads it). A job whose copy can't be read fits: one that hasn't started
   * writes it when it starts, from the Brief as it is then.
   */
  private prepFits(jobId: string, data: Brief): boolean {
    let made: Brief;
    try {
      made = briefSchema.parse(JSON.parse(readFileSync(path.join(jobDir(jobId), 'brief.json'), 'utf8')));
    } catch {
      return true;
    }
    return lookKey(made) === lookKey(data);
  }

  /**
   * A website's design, made while the person is still in the interview or on the Brief (a LOOK job): a saved design
   * that rates 7/10 or more made this organisation's own, else a new design family and its art director, with the film's
   * look or the depth world. Kept in the Brief (`prepared`) while what it depends on (siteLookKey) is unchanged.
   * `another`: the person wants a different one. Never for a site read from an address (it keeps its two steps).
   */
  private async prepareSiteLook(p: ProjectRow, opts: { another?: boolean; approving?: boolean }) {
    // the design is made for the kit the person's words ask for (an approved brief is left as it is); the kit's default only once the interview is over
    await this.sites.settleKit(p, { final: opts.approving || (await this.projects.briefOpen(p)) });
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
    // the site map is planned with the design once the interview is over (not at Approve: its Plan takes the pages as they are, and the depth pictures and
    // film clips made for them). Live 3D too: its models are a library's own, taken as they are. STUDIO_SITE_PREP=design keeps the design alone
    const mapWanted = !opts.another && !opts.approving && process.env.STUDIO_SITE_PREP !== 'design' && (await this.projects.briefOpen(p));
    if (!opts.another && data.prepared?.key === siteLookKey(data)) {
      // the design fits: its site map too, or one is planned on it now
      if (!mapWanted || data.prepared.map?.key === siteMapKey(data)) return null;
    }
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
    return this.queue(p.id, cur.version, 'LOOK', opts.another ? LOOK_REQUEST : mapWanted ? MAP_REQUEST : null);
  }

  /** "Try another look" before the brief is approved (an app's, or a website's design): a new look made in the background, clear of the one shown. */
  async anotherLook(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    assertWritable(p);
    const job = await this.prepareLook(p, { another: true });
    if (!job) throw new BadRequestException(p.kind === 'SITE' ? 'There is no design to change yet' : 'There is no look to change yet');
    return this.view(job, p.slug);
  }

  /** The look an app is given is the one its Brief has when Approve is pressed: while the person's other look is being made, the Spec would use the old one, so Approve waits for it. */
  private async assertLookSettled(projectId: string) {
    if (await this.prisma.buildJob.findFirst({ where: { projectId, kind: 'LOOK', prompt: LOOK_REQUEST, status: { in: ['QUEUED', 'RUNNING'] } } })) {
      throw new BadRequestException('Another look is being made: approve when it is ready');
    }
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
      await this.refuseLateAsk(p, text, brief.version, 'plan');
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

  /** Approves the latest spec (it must have passed its checks) and queues the Build from it: the route of a project that waits at "Plan ready". */
  async approveSpec(user: AuthUser, slug: string) {
    return this.buildFromSpec(await this.projects.find(user, slug));
  }

  /**
   * No plan gate: a plan (a SPEC job) that has just passed and was not approved with its Brief is approved by the worker and its Build
   * queued, as Approve spec would (`buildFromSpec`). A Brief with its skeleton does not come here: its Build follows its plan already.
   * STUDIO_THROUGH=off (an app) and STUDIO_SITE_THROUGH=off (a website) keep the wait. Never throws and never leaves a job half done:
   * a refusal is logged with its reason, and the plan waits at "Plan ready", where Approve spec still works.
   */
  async buildAfterPlan(specId: string) {
    let name = specId;
    try {
      const spec = await this.prisma.buildJob.findUnique({ where: { id: specId }, include: { project: true } });
      if (!spec || spec.kind !== 'SPEC' || spec.status !== 'PASSED' || !throughOn(spec.project.kind)) return;
      name = spec.project.slug;
      // the one run's Build is made beside its plan (startCompanion), and follows it: a second one would build the app twice
      if (await this.prisma.buildJob.count({ where: { ref: spec.id, kind: 'BUILD' } })) return;
      await this.buildFromSpec(spec.project, spec.id);
    } catch (e) {
      this.log.warn(`${name}: no build was started after the plan, so it waits for Approve: ${(e as Error).message}`);
    }
  }

  /**
   * The Build of the latest passed spec. `after`: the spec the worker has just seen pass: refused unless it is still the newest and the
   * Brief it was made from is still the project's latest (a Brief changed since is approved again, and planned again).
   */
  private async buildFromSpec(p: ProjectRow, after?: string) {
    assertWritable(p);
    await this.assertIdle(p.id);
    const spec = await this.latestSpec(p.id);
    if (!spec) throw new BadRequestException(`There is no ${p.kind === 'SITE' ? 'plan' : 'spec'} yet: approve the brief first`);
    if (spec.status !== 'PASSED') throw new BadRequestException(`The ${p.kind === 'SITE' ? 'plan' : 'spec'} has to pass its checks before it can be approved`);
    if (after && spec.id !== after) throw new BadRequestException('A newer plan came after this one');
    if (after && (await this.projects.latestBrief(p.id))?.version !== spec.briefVersion) throw new BadRequestException('The brief changed after this plan was made');
    // a one run's Plan was approved with its Brief and has its Build already
    if (await this.prisma.buildJob.count({ where: { ref: spec.id, kind: 'BUILD' } })) throw new BadRequestException(`This ${p.kind === 'SITE' ? 'plan' : 'spec'} is already built: build again from the Build tab`);
    // approved first: the Build is frozen to an approved spec when the worker picks it up
    const approved = spec.approvedAt ? spec : await this.prisma.buildJob.update({ where: { id: spec.id }, data: { approvedAt: new Date() } });
    try {
      const job = await this.queue(p.id, approved.briefVersion, 'BUILD');
      await this.projects.touch(p.id);
      return { spec: this.view(approved, p.slug), job: this.view(job, p.slug) };
    } catch (e) {
      // no build was made (no free ports, say): the plan is as it was, waiting at "Plan ready"
      if (!spec.approvedAt) await this.prisma.buildJob.update({ where: { id: spec.id }, data: { approvedAt: null } }).catch(() => undefined);
      throw e;
    }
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
    await this.refuseLateAsk(p, text, build.briefVersion, 'built');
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

  /** For an app's Build: the project's latest plan (a Spec that is not a change), when it stopped without passing. */
  private async unfinishedPlan(j: { kind: string; projectId: string; project: { kind: string } }) {
    if (j.kind !== 'BUILD' || j.project.kind === 'SITE') return null;
    const plan = await this.prisma.buildJob.findFirst({ where: { projectId: j.projectId, kind: 'SPEC', prompt: null }, orderBy: { number: 'desc' } });
    return plan && (plan.status === 'FAILED' || plan.status === 'CANCELLED') ? plan : null;
  }

  /** Runs a job again: a Spec job as itself (the same change, if it was one), a Build from the latest approved brief. */
  async retry(user: AuthUser, id: string) {
    let j = await this.find(user, id);
    assertWritable(j.project);
    // an app's Build again when its plan never finished is the plan again (and, in one run, its Build with it): a Build
    // alone would have no data model to build from
    const plan = await this.unfinishedPlan(j);
    if (plan) j = { ...plan, project: j.project };
    if (j.kind === 'EXPLORE') return this.exploreAgain(user, j.project, {});
    // a look that failed is made again for the Brief as it is now (nothing when it still fits, or one is being made)
    if (j.kind === 'LOOK') {
      const look = await this.prepareLook(j.project);
      if (!look) throw new BadRequestException('The look is ready, or being made');
      return this.view(look, j.project.slug);
    }
    // what it pointed at is found again against the plan as it stands now, not as it stood when the job was made (read before the check that nothing is running)
    const pointed = await this.pointed(j.project, (j.target as Target | null) ?? undefined, Array.isArray(j.notes) ? (j.notes as Note[]) : undefined);
    await this.assertIdle(j.projectId);
    const brief = await this.prisma.brief.findFirst({ where: { projectId: j.projectId, approvedAt: { not: null } }, orderBy: { version: 'desc' } });
    if (!brief) throw new BadRequestException('Approve the brief before building');
    // a website's change that failed for want of a part (asked before this check existed) would only fail again
    if (j.prompt && (j.kind === 'SPEC' || j.kind === 'CHANGE')) await this.refuseLateAsk(j.project, j.prompt, j.kind === 'SPEC' ? brief.version : j.briefVersion, j.kind === 'SPEC' ? 'plan' : 'built');
    // Build again starts over: a BUILD's `ref` means "continue that one", which only Continue from here asks for
    // a one-run Spec again is one run again: approved with its Brief, its Build following it
    const again = j.kind === 'SPEC' && !j.prompt && (j.project.kind === 'SITE' ? siteOneRun(this.sites.briefData(brief, j.project.slug)) : oneRun(this.projects.briefData(brief)));
    const job = await this.queue(j.projectId, brief.version, j.kind, j.prompt, j.kind === 'BUILD' ? null : j.ref, j.pagePath, assetKeys(j.assets), pointed.target, pointed.notes, again);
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
    if (await this.unfinishedPlan(j)) return this.retry(user, id);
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
    // nothing it told is left unstored: the last usage held back, the events waiting, its row's turns and cost
    this.releaseUsage(jobId);
    await this.loading.get(jobId);
    await this.flush(jobId, true);
    this.usageAt.delete(jobId);
    this.patchAt.delete(jobId);
    await this.prisma.buildJob.update({ where: { id: jobId }, data: { status, endedAt: new Date(), ...(error ? { error } : {}) } });
    // a run stopped before it reported its tokens still counts, with the cost it recorded
    await this.usage.settle(jobId, { leftover: true });
  }
}
