import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { UsageEntry } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ModelSpend } from './shared';

export type UsageStage = 'INTERVIEW' | 'EXPLORE' | 'SPEC' | 'BUILD' | 'CHANGE';
export const USAGE_STAGES: UsageStage[] = ['INTERVIEW', 'EXPLORE', 'SPEC', 'BUILD', 'CHANGE'];

/** `known`: how many of the calls reported their tokens (older runs recorded their cost only). */
type Totals = { costUsd: number; input: number; output: number; cacheRead: number; cacheWrite: number; calls: number; known: number };
const ZERO: Totals = { costUsd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0, known: 0 };
const add = (t: Totals, r: UsageEntry): Totals => ({
  costUsd: t.costUsd + Number(r.costUsd),
  input: t.input + r.inputTokens,
  output: t.output + r.outputTokens,
  cacheRead: t.cacheRead + r.cacheReadTokens,
  cacheWrite: t.cacheWrite + r.cacheWriteTokens,
  calls: t.calls + 1,
  known: t.known + (r.tokensKnown ? 1 : 0),
});
const sum = (rows: UsageEntry[]) => rows.reduce(add, ZERO);
const round = (t: Totals): Totals => ({ ...t, costUsd: Math.round(t.costUsd * 10000) / 10000 });

/** A job's runs, as the Usage tab names them ("Build #4 · writer 2", "Spec run #1 · look agent"). */
/** A look designed for the Brief is Spec-stage work. */
const stageOf = (kind: UsageStage | 'LOOK'): UsageStage => (kind === 'LOOK' ? 'SPEC' : kind);

function labelOf(job: { kind: UsageStage | 'LOOK'; number: number; prompt: string | null; project?: { kind: string } }, agent?: string): string {
  if (job.kind === 'LOOK') return `Look for the brief #${job.number}${agent ? ` · ${agent}` : ''}`;
  const quote = (t: string) => `“${t.length > 60 ? `${t.slice(0, 57).trim()}…` : t}”`;
  if (job.kind === 'CHANGE') return job.prompt ? `Change ${quote(job.prompt)}` : 'Change';
  if (job.kind === 'EXPLORE') return `Explore #${job.number}${agent ? ` · ${agent}` : ''}`;
  if (job.kind === 'SPEC') return `${job.project?.kind === 'SITE' ? (job.prompt ? 'Plan change' : 'Plan run') : job.prompt ? 'Spec change' : 'Spec run'} #${job.number}${agent ? ` · ${agent}` : ''}`;
  const part = agent === 'fix' ? 'fix round' : agent === 'review' ? 'visual review' : agent && agent !== 'build' ? agent : '';
  return `Build #${job.number}${part ? ` · ${part}` : ''}`;
}

/**
 * What the AI spent on each project, for its Usage tab: every finished model call — an interview turn,
 * a spec agent, a build, fix or review run, a live change — with its tokens and API-equivalent cost
 * (the Agent SDK's estimate; on a Claude plan nothing is billed per token).
 */
@Injectable()
export class UsageService implements OnModuleInit {
  private readonly log = new Logger('Usage');
  /** The last totals each session reported: a resumed session reports its earlier turns again. */
  private readonly last = new Map<string, ModelSpend[]>();
  /**
   * What the calls still running are estimated to have spent, by job: not in the ledger yet. A call moves from
   * here to the ledger in the same `usage` event, so the project's figure neither counts it twice nor drops it.
   */
  private readonly pending = new Map<string, { projectId: string; usd: number }>();

  constructor(private readonly prisma: PrismaService) {}

  /** Runs that finished before the ledger existed get a row from the cost they recorded. */
  async onModuleInit() {
    const jobs = await this.prisma.buildJob.findMany({ where: { status: { in: ['PASSED', 'FAILED', 'CANCELLED'] }, costUsd: { gt: 0 } }, select: { id: true } });
    let added = 0;
    for (const j of jobs) added += await this.settle(j.id);
    if (added) this.log.log(`rebuilt ${added} usage row${added === 1 ? '' : 's'} from earlier runs`);
  }

  setPending(jobId: string, projectId: string, usd: number) {
    if (usd > 0) this.pending.set(jobId, { projectId, usd });
    else this.pending.delete(jobId);
  }

  clearPending(jobId: string) {
    this.pending.delete(jobId);
  }

  /** The in-flight estimate of a project's running jobs. */
  private pendingOf(projectId: string): number {
    let usd = 0;
    for (const p of this.pending.values()) if (p.projectId === projectId) usd += p.usd;
    return usd;
  }

  /** Records what a finished call spent: per model, only what is new since its session last reported. */
  async record(row: { projectId: string; stage: UsageStage; label: string; jobId?: string; turns?: number }, spend: ModelSpend[], session?: string) {
    const before = session ? this.last.get(session) : undefined;
    if (session) this.last.set(session, spend);
    const fresh = spend
      .map((s) => {
        const b = before?.find((x) => x.model === s.model);
        if (!b || s.costUsd < b.costUsd) return s; // a fresh session, or one that didn't carry its total over
        return { model: s.model, input: s.input - b.input, output: s.output - b.output, cacheRead: s.cacheRead - b.cacheRead, cacheWrite: s.cacheWrite - b.cacheWrite, costUsd: s.costUsd - b.costUsd };
      })
      .filter((s) => s.costUsd > 0 || s.input + s.output + s.cacheRead + s.cacheWrite > 0);
    if (!fresh.length) return;
    await this.prisma.usageEntry.createMany({
      data: fresh.map((s, i) => ({
        projectId: row.projectId,
        stage: row.stage,
        jobId: row.jobId ?? null,
        label: row.label,
        model: s.model,
        turns: i === 0 ? row.turns ?? 0 : 0,
        inputTokens: Math.max(0, Math.round(s.input)),
        outputTokens: Math.max(0, Math.round(s.output)),
        cacheReadTokens: Math.max(0, Math.round(s.cacheRead)),
        cacheWriteTokens: Math.max(0, Math.round(s.cacheWrite)),
        costUsd: Math.max(0, Math.round(s.costUsd * 10000) / 10000),
      })),
    });
  }

  /** A Spec, Build or Change job's call, named for its job (`agent`: the spec agent, or the builder's mode). */
  async fromJob(jobId: string, e: { spend?: ModelSpend[]; session?: string; agent?: string; turns?: number }) {
    if (!e.spend?.length) return;
    const job = await this.prisma.buildJob.findUnique({ where: { id: jobId }, select: { projectId: true, kind: true, number: true, prompt: true, project: { select: { kind: true } } } });
    if (!job) return;
    await this.record({ projectId: job.projectId, stage: stageOf(job.kind), jobId, label: labelOf(job, e.agent), turns: job.kind === 'SPEC' || job.kind === 'EXPLORE' ? 0 : e.turns }, e.spend, e.session);
  }

  /**
   * A finished job whose calls never reported their tokens (stopped before the end, or run before the ledger)
   * still counts: one row with the cost it recorded. `leftover` (a job ending now): calls that were stopped
   * mid-way — several agents work at once — count too, as one row for what the job spent beyond its rows.
   * Returns how many rows it added.
   */
  async settle(jobId: string, opts: { leftover?: boolean } = {}): Promise<number> {
    this.pending.delete(jobId);
    const job = await this.prisma.buildJob.findUnique({ where: { id: jobId }, select: { projectId: true, kind: true, number: true, prompt: true, costUsd: true, turns: true, endedAt: true, createdAt: true } });
    if (!job || Number(job.costUsd) <= 0) return 0;
    const rows = await this.prisma.usageEntry.aggregate({ where: { jobId }, _count: true, _sum: { costUsd: true } });
    const missing = Number(job.costUsd) - Number(rows._sum.costUsd ?? 0);
    if (rows._count && !(opts.leftover && missing >= 0.005)) return 0;
    await this.prisma.usageEntry.create({
      data: {
        projectId: job.projectId, stage: stageOf(job.kind), jobId, label: rows._count ? `${labelOf(job)} · stopped mid-call` : labelOf(job), model: '', turns: rows._count ? 0 : job.turns,
        costUsd: rows._count ? Math.round(missing * 10000) / 10000 : job.costUsd, tokensKnown: false, createdAt: job.endedAt ?? job.createdAt,
      },
    });
    return 1;
  }

  /** The Usage tab: totals, by stage and by model, and every call, newest first; `live`: what is running now. */
  async forProject(projectId: string) {
    const rows = await this.prisma.usageEntry.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' } });
    const models = [...new Set(rows.map((r) => r.model))];
    const runningJobs = [...this.pending.entries()].filter(([, p]) => p.projectId === projectId);
    const jobs = runningJobs.length ? await this.prisma.buildJob.findMany({ where: { id: { in: runningJobs.map(([id]) => id) } }, select: { id: true, kind: true, number: true, prompt: true } }) : [];
    return {
      live: runningJobs.length
        ? { costUsd: Math.round(this.pendingOf(projectId) * 10000) / 10000, label: jobs.map((j) => labelOf(j)).join(' · ') || 'Running now' }
        : null,
      total: round(sum(rows)),
      // a website has one start or the other, and an app's tab stays as it always was
      stages: USAGE_STAGES.filter((stage) => {
        const has = (s: UsageStage) => rows.some((r) => r.stage === s);
        if (stage === 'EXPLORE') return has('EXPLORE');
        return !(stage === 'INTERVIEW' && !has('INTERVIEW') && has('EXPLORE'));
      }).map((stage) => ({ stage, ...round(sum(rows.filter((r) => r.stage === stage))) })),
      models: models.map((model) => ({ model, ...round(sum(rows.filter((r) => r.model === model))) })).sort((a, b) => b.costUsd - a.costUsd),
      entries: rows.reverse().map((r) => ({
        id: r.id, at: r.createdAt.toISOString(), stage: r.stage, label: r.label, model: r.model, jobId: r.jobId, turns: r.turns,
        input: r.inputTokens, output: r.outputTokens, cacheRead: r.cacheReadTokens, cacheWrite: r.cacheWriteTokens,
        costUsd: Number(r.costUsd), tokensKnown: r.tokensKnown,
      })),
    };
  }

  /** Each project's API-equivalent total, for the project list and its header: the ledger and what is running now. */
  async totals(projectIds: string[]): Promise<Map<string, number>> {
    if (!projectIds.length) return new Map();
    const g = await this.prisma.usageEntry.groupBy({ by: ['projectId'], where: { projectId: { in: projectIds } }, _sum: { costUsd: true } });
    const ledger = new Map(g.map((r) => [r.projectId, Number(r._sum.costUsd ?? 0)]));
    return new Map(projectIds.map((id) => [id, Math.round(((ledger.get(id) ?? 0) + this.pendingOf(id)) * 100) / 100]));
  }
}
