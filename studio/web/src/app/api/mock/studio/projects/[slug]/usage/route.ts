import { mockRoute, notFound, ok } from '../../../_lib';
import { jobsFor, projectRow } from '@/lib/mock/studio/store';
import { isSite, siteJobsFor } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** What the AI spent on a project, from its jobs (the prototype's ledger). */
export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug) && !projectRow(slug)) return notFound('No such project');
  const zero = { costUsd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0, known: 0 };
  const stageOf = (k: string) => (k === 'SPEC' ? 'SPEC' : k === 'BUILD' ? 'BUILD' : k === 'EXPLORE' ? 'EXPLORE' : 'CHANGE') as 'SPEC' | 'BUILD' | 'CHANGE' | 'EXPLORE';
  const jobs = isSite(slug) ? siteJobsFor(slug) : jobsFor(slug);
  const entries = jobs.filter((j) => j.costUsd > 0).map((j) => ({
    id: `use_${j.id}`, at: j.endedAt ?? j.startedAt ?? j.createdAt, stage: stageOf(j.kind), label: `${j.kind === 'SPEC' ? 'Plan' : j.kind === 'BUILD' ? 'Build' : j.kind === 'EXPLORE' ? 'Explore' : 'Change'} #${j.number}`,
    model: j.kind === 'BUILD' ? 'claude-opus-5-5' : 'claude-sonnet-5-5', jobId: j.id, turns: j.turns,
    input: Math.round(j.costUsd * 90_000), output: Math.round(j.costUsd * 9_000), cacheRead: Math.round(j.costUsd * 300_000), cacheWrite: Math.round(j.costUsd * 20_000), costUsd: j.costUsd, tokensKnown: true,
  }));
  const sum = (xs: typeof entries) => xs.reduce((t, e) => ({ costUsd: t.costUsd + e.costUsd, input: t.input + e.input, output: t.output + e.output, cacheRead: t.cacheRead + e.cacheRead, cacheWrite: t.cacheWrite + e.cacheWrite, calls: t.calls + 1, known: t.known + 1 }), { ...zero });
  return ok({
    live: null, total: sum(entries),
    stages: (['EXPLORE', 'SPEC', 'BUILD', 'CHANGE'] as const).map((stage) => ({ stage, ...sum(entries.filter((e) => e.stage === stage)) })).filter((s) => s.calls),
    models: ['claude-opus-5-5', 'claude-sonnet-5-5'].map((model) => ({ model, ...sum(entries.filter((e) => e.model === model)) })).filter((m) => m.calls),
    entries,
  });
});
