import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Prisma, type BuildJob } from '../../prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GEN, SPECS, claudeAuth } from '../paths';
import { listening } from '../proc';
import { ProjectsService } from '../projects.service';
import { APPROVE_AT, coverage, isBlocked, lint, type JobEvent, type StoredJobEvent } from '../shared';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const PORTS = { from: 5100, to: 5998 };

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

  constructor(private readonly prisma: PrismaService, private readonly projects: ProjectsService) {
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
    await this.prisma.jobEvent.create({ data: { jobId, seq, type: event.type, data: event as unknown as Prisma.InputJsonValue, at } });
    const job: Prisma.BuildJobUpdateInput = {};
    if (event.type === 'phase') job.phase = event.phase;
    if (event.type === 'usage') { job.turns = event.turns; job.costUsd = event.costUsd; }
    if (event.type === 'error') job.error = event.message;
    if (Object.keys(job).length) await this.prisma.buildJob.update({ where: { id: jobId }, data: job });
    const stored = { ...event, seq, at: at.toISOString() } as StoredJobEvent;
    this.bus.emit(jobId, stored);
    return stored;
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
    return this.view(j, j.project.slug);
  }

  /* ---------- approve / retry / cancel queued ---------- */

  /** A web/API port pair: the project's own from earlier builds, else the first free pair in the pool. */
  private async ports(projectId: string) {
    const own = await this.prisma.buildJob.findFirst({ where: { projectId }, orderBy: { number: 'desc' } });
    if (own) return { webPort: own.webPort, apiPort: own.apiPort };
    const taken = new Set((await this.prisma.buildJob.findMany({ select: { webPort: true, apiPort: true } })).flatMap((j) => [j.webPort, j.apiPort]));
    for (let web = PORTS.from; web < PORTS.to; web += 2) {
      if (taken.has(web) || taken.has(web + 1)) continue;
      if ((await listening(web)) || (await listening(web + 1))) continue;
      return { webPort: web, apiPort: web + 1 };
    }
    throw new BadRequestException('No free ports left for a preview (5100–5998)');
  }

  private async queue(projectId: string, briefVersion: number) {
    const ports = await this.ports(projectId);
    const last = await this.prisma.buildJob.findFirst({ where: { projectId }, orderBy: { number: 'desc' }, select: { number: true } });
    return this.prisma.buildJob.create({ data: { billing: claudeAuth(), projectId, number: (last?.number ?? 0) + 1, briefVersion, ...ports } });
  }

  async approve(user: AuthUser, slug: string) {
    const p = await this.projects.find(user, slug);
    const cur = await this.projects.latestBrief(p.id);
    if (!cur) throw new NotFoundException('This project has no brief');
    const data = this.projects.briefData(cur);
    if (isBlocked(lint(data))) throw new BadRequestException('Resolve the blocking items in the brief first');
    if (coverage(data).total < APPROVE_AT) throw new BadRequestException(`The brief needs at least ${APPROVE_AT}% coverage before it can be built`);
    const busy = await this.prisma.buildJob.findFirst({ where: { projectId: p.id, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (busy) throw new BadRequestException(`Build #${busy.number} is still running`);
    const first = !(await this.prisma.buildJob.count({ where: { projectId: p.id } }));
    if (first && (existsSync(path.join(SPECS, slug)) || existsSync(path.join(GEN, slug)))) {
      throw new BadRequestException(`An app called "${slug}" already exists in specs/ or gen-projects/. Rename the project to build it.`);
    }
    const brief = cur.approvedAt ? cur : await this.prisma.brief.update({ where: { id: cur.id }, data: { approvedAt: new Date() } });
    const job = await this.queue(p.id, brief.version);
    await this.projects.touch(p.id);
    return { brief: this.projects.briefVersionView(brief), job: this.view(job, p.slug) };
  }

  /** A new build of the latest approved brief. */
  async retry(user: AuthUser, id: string) {
    const j = await this.find(user, id);
    const busy = await this.prisma.buildJob.findFirst({ where: { projectId: j.projectId, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (busy) throw new BadRequestException(`Build #${busy.number} is still running`);
    const brief = await this.prisma.brief.findFirst({ where: { projectId: j.projectId, approvedAt: { not: null } }, orderBy: { version: 'desc' } });
    if (!brief) throw new BadRequestException('Approve the brief before building');
    const job = await this.queue(j.projectId, brief.version);
    await this.projects.touch(j.projectId);
    return this.view(job, j.project.slug);
  }

  /** Ends a job that never started. Running jobs are cancelled through the worker. */
  async finish(jobId: string, status: 'PASSED' | 'FAILED' | 'CANCELLED', error?: string) {
    await this.prisma.buildJob.update({ where: { id: jobId }, data: { status, endedAt: new Date(), ...(error ? { error } : {}) } });
  }
}
