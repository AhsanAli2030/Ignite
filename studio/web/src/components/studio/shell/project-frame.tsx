'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useJobs, useProject } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { Display, Eyebrow, Ghost, Meter, StatusMark, ago } from '../primitives';

const TABS = [
  { key: '', label: 'Interview' },
  { key: 'brief', label: 'Brief' },
  { key: 'spec', label: 'Spec' },
  { key: 'build', label: 'Build' },
  { key: 'preview', label: 'Preview' },
] as const;

/** What the project most needs next, as one primary link. */
function NextStep({ slug }: { slug: string }) {
  const path = usePathname();
  const { data: p } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  if (!p) return null;
  const running = jobs?.find((j) => j.status === 'RUNNING');
  const link =
    p.status === 'DRAFTING' ? { href: `/p/${slug}/brief`, label: 'Review the brief' }
    : p.status === 'READY' && !p.lastBuild ? { href: `/p/${slug}/brief`, label: 'Approve and build' }
    : p.status === 'BUILDING' && running ? { href: `/p/${slug}/build/${running.id}`, label: 'Watch the build' }
    : p.status === 'LIVE' ? { href: `/p/${slug}/preview`, label: 'Open the preview' }
    : p.status === 'FAILED' && jobs?.[0] ? { href: `/p/${slug}/build/${jobs[0].id}`, label: 'See what failed' }
    : null;
  // Nothing to suggest when the person is already where the link goes.
  if (!link || path === link.href || (link.href.includes('/build/') && path.startsWith(`/p/${slug}/build/`))) return null;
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
  const section = path.split('/')[3] ?? '';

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
                  <Meter value={p.coverage} tone={p.coverage >= 85 ? 'ok' : 'ink'} label="Brief coverage" />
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
              return (
                <li key={t.key}>
                  <Link
                    href={`/p/${slug}${t.key ? `/${t.key}` : ''}`}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative -mb-px inline-flex h-11 items-center border-b-2 text-sm transition-colors focus-visible:outline-none focus-visible:text-foreground',
                      active ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <div className="py-8 sm:py-10">{children}</div>
    </div>
  );
}
