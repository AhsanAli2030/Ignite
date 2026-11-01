import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { UsageEntry } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ModelSpend } from './shared';

export type UsageStage = 'INTERVIEW' | 'SPEC' | 'BUILD' | 'CHANGE';
export const USAGE_STAGES: UsageStage[] = ['INTERVIEW', 'SPEC', 'BUILD', 'CHANGE'];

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

/** A job's runs, as the Usage tab names them. */
function labelOf(job: { kind: UsageStage; number: number; prompt: string | null }, agent?: string): string {
  const quote = (t: string) => `“${t.length > 60 ? `${t.slice(0, 57).trim()}…` : t}”`;
  if (job.kind === 'CHANGE') return job.prompt ? `Change ${quote(job.prompt)}` : 'Change';
  if (job.kind === 'SPEC') return `${job.prompt ? 'Spec change' : 'Spec run'} #${job.number}${agent ? ` · ${agent}` : ''}`;
  return `Build #${job.number}${agent === 'fix' ? ' · fix round' : agent === 'review' ? ' · visual review' : ''}`;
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

  constructor(private readonly prisma: PrismaService) {}

  /** Runs that finished before the ledger existed get a row from the cost they recorded. */
  async onModuleInit() {
    const jobs = await this.prisma.buildJob.findMany({ where: { status: { in: ['PASSED', 'FAILED', 'CANCELLED'] }, costUsd: { gt: 0 } }, select: { id: true } });
    let added = 0;
    for (const j of jobs) added += await this.settle(j.id);
    if (added) this.log.log(`rebuilt ${added} usage row${added === 1 ? '' : 's'} from earlier runs`);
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
    const job = await this.prisma.buildJob.findUnique({ where: { id: jobId }, select: { projectId: true, kind: true, number: true, prompt: true } });
    if (!job) return;
    await this.record({ projectId: job.projectId, stage: job.kind, jobId, label: labelOf(job, e.agent), turns: job.kind === 'SPEC' ? 0 : e.turns }, e.spend, e.session);
  }

  /**
   * A finished job whose calls never reported their tokens (stopped before the end, or run before the
   * ledger) still counts: one row with the cost it recorded. Returns how many rows it added.
   */
  async settle(jobId: string): Promise<number> {
    const job = await this.prisma.buildJob.findUnique({ where: { id: jobId }, select: { projectId: true, kind: true, number: true, prompt: true, costUsd: true, turns: true, endedAt: true, createdAt: true } });
    if (!job || Number(job.costUsd) <= 0) return 0;
    if (await this.prisma.usageEntry.count({ where: { jobId } })) return 0;
    await this.prisma.usageEntry.create({
      data: {
        projectId: job.projectId, stage: job.kind, jobId, label: labelOf(job), model: '', turns: job.turns,
        costUsd: job.costUsd, tokensKnown: false, createdAt: job.endedAt ?? job.createdAt,
      },
    });
    return 1;
  }

  /** The Usage tab: totals, by stage and by model, and every call, newest first. */
  async forProject(projectId: string) {
    const rows = await this.prisma.usageEntry.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' } });
    const models = [...new Set(rows.map((r) => r.model))];
    return {
      total: round(sum(rows)),
      stages: USAGE_STAGES.map((stage) => ({ stage, ...round(sum(rows.filter((r) => r.stage === stage))) })),
      models: models.map((model) => ({ model, ...round(sum(rows.filter((r) => r.model === model))) })).sort((a, b) => b.costUsd - a.costUsd),
      entries: rows.reverse().map((r) => ({
        id: r.id, at: r.createdAt.toISOString(), stage: r.stage, label: r.label, model: r.model, jobId: r.jobId, turns: r.turns,
        input: r.inputTokens, output: r.outputTokens, cacheRead: r.cacheReadTokens, cacheWrite: r.cacheWriteTokens,
        costUsd: Number(r.costUsd), tokensKnown: r.tokensKnown,
      })),
    };
  }

  /** Each project's API-equivalent total, for the project list. */
  async totals(projectIds: string[]): Promise<Map<string, number>> {
    if (!projectIds.length) return new Map();
    const g = await this.prisma.usageEntry.groupBy({ by: ['projectId'], where: { projectId: { in: projectIds } }, _sum: { costUsd: true } });
    return new Map(g.map((r) => [r.projectId, Math.round(Number(r._sum.costUsd ?? 0) * 100) / 100]));
  }
}
