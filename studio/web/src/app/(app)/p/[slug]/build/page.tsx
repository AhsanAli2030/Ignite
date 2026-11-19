'use client';

import Link from 'next/link';
import { use } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { PHASES, SITE_BUILD_PHASES } from 'studio-shared';
import { EmptyNote, Ghost, StatusMark, ago, duration, money } from '@/components/studio/primitives';
import { useJobs, useProject } from '@/lib/studio/api';
import { followsSpec } from '@/lib/studio/one-run';

const phaseLabel = (k: string) => [...PHASES, ...SITE_BUILD_PHASES].find((p) => p.key === k)?.label ?? k;

export default function BuildHistoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: all, isLoading, error } = useJobs(slug);
  const { data: project } = useProject(slug);
  // the Build tab lists builds; Spec jobs live on the Spec tab
  const jobs = all?.filter((j) => j.kind === 'BUILD');

  if (isLoading) {
    return <div className="space-y-0">{[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-6 border-t border-border py-5"><Ghost className="h-4 w-10" /><Ghost className="h-4 w-48" /><Ghost className="ml-auto h-4 w-24" /></div>)}</div>;
  }
  if (error) return <EmptyNote title="Builds couldn’t be loaded.">Check that the Studio API is running, then reload the page.</EmptyNote>;
  if (!jobs?.length) {
    return (
      <EmptyNote title="Nothing built yet." action={<Link href={`/p/${slug}/brief`} className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4">Review and approve the brief <ArrowRight className="size-3.5" /></Link>}>
        {project?.kind === 'SITE' ? 'A build starts when you approve the plan. Studio writes the site, then checks every page and form on desktop and phone.' : 'A build starts when you approve the brief. Studio writes the spec, generates the app, seeds demo data and checks it on desktop, phone and dark.'}
      </EmptyNote>
    );
  }

  const running = jobs.find((j) => j.status === 'RUNNING');

  return (
    <div className="space-y-8">
      {running && (
        <Link href={followsSpec(running, all) ? `/p/${slug}/spec` : `/p/${slug}/build/${running.id}`} className="group flex flex-wrap items-center justify-between gap-4 rounded-lg border border-primary/25 bg-primary-soft px-5 py-4 transition-colors hover:border-primary/45">
          <div className="flex items-center gap-4">
            <StatusMark status="RUNNING" label="" />
            <div>
              <p className="studio-display text-[1.25rem] leading-tight">Build <span className="studio-num text-[1.0625rem]">#{running.number}</span> is running.</p>
              <p className="mt-0.5 text-meta text-muted-foreground">{phaseLabel(running.phase)} · {duration(running.startedAt, null)} so far</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-sm text-foreground">Watch it <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
        </Link>
      )}

      <section aria-labelledby="history-h">
        <h2 id="history-h" className="studio-display mb-4 text-[1.5rem] leading-none">Builds</h2>
        <div role="table" aria-label="Build history" className="border-b border-border">
          <div role="row" className="studio-eyebrow hidden grid-cols-[4rem_5rem_9rem_minmax(0,1fr)_6rem_5rem_7rem_1rem] gap-4 border-t border-border-strong py-2.5 sm:grid">
            <span role="columnheader">Build</span><span role="columnheader">Brief</span><span role="columnheader">Status</span><span role="columnheader">Phase</span>
            <span role="columnheader" className="text-right">Took</span><span role="columnheader" className="text-right">Cost</span><span role="columnheader" className="text-right">Started</span><span />
          </div>
          {jobs.map((j) => (
            <Link
              role="row"
              key={j.id}
              href={`/p/${slug}/build/${j.id}`}
              className="group grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-border py-4 transition-colors hover:bg-card/60 focus-visible:bg-card sm:grid-cols-[4rem_5rem_9rem_minmax(0,1fr)_6rem_5rem_7rem_1rem] sm:items-center sm:py-3.5"
            >
              <span role="cell" className="studio-num text-[0.9375rem] text-foreground">#{j.number}<span className="ml-3 font-sans text-meta text-muted-foreground sm:hidden">brief v{j.briefVersion}</span></span>
              <span role="cell" className="studio-num hidden text-sm text-muted-foreground sm:block">v{j.briefVersion}</span>
              <span role="cell" className="justify-self-end sm:justify-self-auto"><StatusMark status={j.status} /></span>
              <span role="cell" className="truncate text-sm text-muted-foreground">{j.status === 'PASSED' ? 'Built and running' : j.status === 'FAILED' ? 'Stopped before it was ready' : j.status === 'CANCELLED' ? 'Stopped by you' : phaseLabel(j.phase)}</span>
              <span role="cell" className="studio-num hidden text-right text-sm sm:block">{duration(j.startedAt, j.endedAt)}</span>
              <span role="cell" className="studio-num hidden text-right text-sm sm:block">{money(j.costUsd)}</span>
              <span role="cell" className="text-right text-meta text-muted-foreground sm:text-sm">
                <span className="studio-num mr-2 text-foreground/80 sm:hidden">{duration(j.startedAt, j.endedAt)} · {money(j.costUsd)} ·</span>{ago(j.startedAt)}
              </span>
              <ChevronRight className="hidden size-3.5 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-foreground sm:block" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
