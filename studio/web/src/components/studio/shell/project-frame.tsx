'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowUpRight, Lock } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Project } from '@/lib/mock/studio/schemas';
import { SITE_APPROVE_AT } from 'studio-shared';
import { isWorking, useJobs, useProject } from '@/lib/studio/api';
import { viewHref, viewLocks, type View } from '@/lib/studio/views';
import { cn } from '@/lib/utils';
import { Display, EmptyNote, Eyebrow, Ghost, Meter, StatusMark, ago, money } from '../primitives';

const TABS = [
  { key: '', label: 'Interview' },
  { key: 'brief', label: 'Brief' },
  { key: 'spec', label: 'Spec' },
  { key: 'build', label: 'Build' },
  { key: 'preview', label: 'Preview' },
  { key: 'usage', label: 'Usage' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

/** Why a tab is closed, or null when it is open: the view it opens, asked of views.ts. */
const TAB_VIEW = { spec: 'plan', build: 'build', preview: 'app' } as const;
const lockOf = (p: Project, tab: TabKey): string | null => (tab in TAB_VIEW ? viewLocks(p)[TAB_VIEW[tab as keyof typeof TAB_VIEW]] ?? null : null);

/** What the project most needs next, as one primary link. */
function NextStep({ slug }: { slug: string }) {
  const path = usePathname();
  const { data: p } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  if (!p) return null;
  const builds = jobs?.filter((j) => j.kind === 'BUILD');
  const running = builds?.find((j) => j.status === 'RUNNING');
  const to = (v: View, label: string, job?: string) => ({ href: viewHref(slug, v, { job }), label });
  const link =
    p.status === 'DRAFTING' ? (p.briefReady ? to('brief', 'Review the brief') : null)
    : p.status === 'READY' ? to('plan', 'Open the plan')
    : p.status === 'SPECCING' ? to('plan', 'Watch the plan')
    : p.status === 'SPEC_READY' ? to('plan', 'Review the plan')
    : p.status === 'SPEC_FAILED' ? to('plan', 'See what the plan needs')
    : p.status === 'BUILDING' && running ? to('build', 'Watch the build', running.id)
    : p.status === 'LIVE' || p.status === 'STOPPED' ? to('app', 'Open the preview')
    : p.status === 'FAILED' && builds?.[0] ? to('build', 'See what failed', builds[0].id)
    : null;
  // Nothing to suggest when the person is already where the link goes.
  if (!link || path === link.href.split('?')[0]) return null;
  return (
    <Link
      href={link.href}
      className="group inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground transition-colors hover:bg-primary-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {link.label}
      <ArrowUpRight className="size-3.5 transition-transform duration-150 group-hover:-translate-y-px group-hover:translate-x-px" />
    </Link>
  );
}

export function ProjectFrame({ slug, children }: { slug: string; children: ReactNode }) {
  const { data: p, isLoading, error } = useProject(slug);
  const path = usePathname();
  const section = (path.split('/')[3] ?? '') as TabKey;
  const locked = p ? lockOf(p, section) : null;

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-8">
      <div className="flex flex-col gap-5 pt-8 pb-0 sm:pt-12">
        {isLoading ? (
          <div className="space-y-3"><Ghost className="h-3 w-40" /><Ghost className="h-10 w-80" /><Ghost className="h-4 w-96 max-w-full" /></div>
        ) : error || !p ? (
          <div className="py-10"><Display size="sm">This project isn’t here.</Display><p className="mt-2 text-muted-foreground">It may have been removed, or the link is wrong. <Link className="text-foreground underline underline-offset-4" href="/">See all projects</Link>.</p></div>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {p.kind === 'SITE' && <span className="studio-eyebrow rounded border border-border px-1.5 py-px">Website</span>}
                <Eyebrow>Brief v{p.briefVersion}</Eyebrow>
                <StatusMark status={p.status} />
                <span className="text-meta text-faint">Updated {ago(p.updatedAt)}</span>
              </div>
              <Display size="md">{p.name}</Display>
              {p.oneLiner && <p className="max-w-2xl text-[1.0625rem] leading-relaxed text-muted-foreground text-pretty">{p.oneLiner}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-5">
              {p.status === 'DRAFTING' && (
                <div className="w-40">
                  <div className="mb-1.5 flex items-baseline justify-between text-meta"><span className="text-muted-foreground">Coverage</span><span className="studio-num">{p.coverage}%</span></div>
                  <Meter value={p.coverage} tone={p.coverage >= (p.kind === 'SITE' ? SITE_APPROVE_AT : 85) ? 'ok' : 'ink'} label="Brief coverage" />
                </div>
              )}
              <NextStep slug={slug} />
            </div>
          </div>
        )}
        <nav aria-label="Project" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex min-w-max gap-6 border-b border-border">
            {TABS.map((t) => {
              const active = section === t.key;
              const lock = p ? lockOf(p, t.key) : null;
              const label = t.key === 'spec' && p?.kind === 'SITE' ? 'Plan' : t.label;
              if (lock && !active) {
                return (
                  <li key={t.key}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span aria-disabled="true" tabIndex={0} className="relative -mb-px inline-flex h-11 cursor-not-allowed items-center gap-1.5 border-b-2 border-transparent text-sm text-faint focus-visible:outline-none">
                          <Lock className="size-3" aria-hidden /> {label}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="bottom" className="max-w-64">{lock}</TooltipContent>
                    </Tooltip>
                  </li>
                );
              }
              // Usage isn't a stage: it sits apart, at the end, with what the project has spent so far
              const usage = t.key === 'usage';
              return (
                <li key={t.key} className={usage ? 'ml-auto' : undefined}>
                  <Link
                    href={`/p/${slug}${t.key ? `/${t.key}` : ''}`}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative -mb-px inline-flex h-11 items-center gap-2 border-b-2 text-sm transition-colors focus-visible:outline-none focus-visible:text-foreground',
                      active ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                    {usage && !!p?.costUsd && (
                      <span className="studio-num flex items-center gap-1.5 text-[0.75rem] text-faint" title={isWorking(p) ? 'Spending now: the figure moves as the agents work' : undefined}>
                        {isWorking(p) && (
                          <span className="relative flex size-1.5" aria-hidden>
                            <span className="absolute inset-0 rounded-full bg-primary opacity-60 motion-safe:animate-ping" />
                            <span className="relative size-1.5 rounded-full bg-primary" />
                          </span>
                        )}
                        {money(p.costUsd)}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <div className="py-8 sm:py-10">
        {/* a locked stage opened by its address: say why, instead of a half-empty page */}
        {locked ? (
          <EmptyNote title="This step isn’t open yet." action={<Link href={`/p/${slug}`} className="text-sm underline underline-offset-4">Back to the interview</Link>}>{locked}</EmptyNote>
        ) : children}
      </div>
    </div>
  );
}
