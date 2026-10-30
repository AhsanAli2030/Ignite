'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CornerDownLeft } from 'lucide-react';
import { toast } from 'sonner';
import { AppThumb } from '@/components/studio/app-thumb';
import { Display, EmptyNote, Eyebrow, Ghost, Kbd, Meter, StatusMark, ago } from '@/components/studio/primitives';
import { useCreateProject, useProjects } from '@/lib/studio/api';
import { useAuthStore } from '@/lib/stores';
import type { Project } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';

const STARTERS = [
  'An intake and case tool for a small legal-aid clinic',
  'Memberships and class bookings for a climbing gym',
  'Purchase requests and approvals for a 200-person company',
];

const FILTERS = [
  { key: 'all', label: 'All', test: (p: Project) => p.status !== 'ARCHIVED' },
  { key: 'progress', label: 'In progress', test: (p: Project) => ['DRAFTING', 'READY', 'BUILDING', 'FAILED'].includes(p.status) },
  { key: 'live', label: 'Live', test: (p: Project) => p.status === 'LIVE' },
  { key: 'archived', label: 'Archived', test: (p: Project) => p.status === 'ARCHIVED' },
] as const;

function Composer() {
  const params = useSearchParams();
  const router = useRouter();
  const create = useCreateProject();
  const [line, setLine] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (params.get('new')) ref.current?.focus(); }, [params]);

  const start = async (text = line) => {
    if (text.trim().length < 8 || create.isPending) return;
    try {
      const p = await create.mutateAsync(text.trim());
      router.push(`/p/${p.slug}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not start the project');
    }
  };

  return (
    <div className="w-full">
      <label htmlFor="new-line" className="sr-only">Describe the software you want to build</label>
      <div className="group relative border-b border-border-strong pb-2 transition-colors focus-within:border-foreground">
        <textarea
          id="new-line"
          ref={ref}
          rows={1}
          value={line}
          onChange={(e) => { setLine(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); start(); } }}
          placeholder="A booking tool for a chain of physio clinics, with deposits online…"
          className="studio-display block max-h-48 w-full resize-none bg-transparent pr-28 text-[1.5rem] leading-snug placeholder:text-faint/80 focus:outline-none sm:text-[1.75rem]"
        />
        <button
          type="button"
          onClick={() => start()}
          disabled={line.trim().length < 8 || create.isPending}
          className="absolute right-0 bottom-3 inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:pointer-events-none disabled:opacity-30"
        >
          {create.isPending ? 'Starting…' : 'Begin'} <ArrowRight className="size-3.5" />
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-meta text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><Kbd>Enter</Kbd> to begin the interview</span>
        <span className="hidden text-border-strong sm:inline">·</span>
        <span>Or start from</span>
        {STARTERS.map((s) => (
          <button key={s} type="button" onClick={() => { setLine(s); start(s); }} className="text-foreground/80 underline decoration-border-strong underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground">
            {s.replace(/^(An?|The) /, '').replace(/ for .*$/, '').toLowerCase()}
          </button>
        ))}
      </div>
    </div>
  );
}

function ProjectRow({ p, i }: { p: Project; i: number }) {
  const href = p.status === 'LIVE' ? `/p/${p.slug}/preview` : p.status === 'BUILDING' || p.status === 'FAILED' ? `/p/${p.slug}/build` : `/p/${p.slug}`;
  return (
    <li className="studio-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
      <Link href={href} className="group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 border-t border-border py-6 transition-colors focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_9rem_8rem_8.5rem]">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.accent }} aria-hidden />
            <h3 className="studio-display truncate text-[1.375rem] leading-tight decoration-1 underline-offset-[6px] group-hover:underline group-focus-visible:underline">{p.name}</h3>
          </div>
          {p.oneLiner && <p className="mt-1.5 line-clamp-2 pl-[1.375rem] text-[0.9375rem] leading-relaxed text-muted-foreground">{p.oneLiner}</p>}
        </div>
        <div className="hidden sm:block"><StatusMark status={p.status} /></div>
        <div className="hidden text-meta sm:block">
          {p.status === 'DRAFTING' ? (
            <div className="w-28"><div className="mb-1.5 flex justify-between text-muted-foreground"><span>Brief</span><span className="studio-num text-foreground">{p.coverage}%</span></div><Meter value={p.coverage} /></div>
          ) : p.lastBuild ? (
            <span className="text-muted-foreground">Build <span className="studio-num text-foreground">#{p.lastBuild.number}</span> · {p.lastBuild.status === 'RUNNING' ? 'in progress' : ago(p.lastBuild.endedAt)}</span>
          ) : (
            <span className="text-muted-foreground">Not built yet</span>
          )}
        </div>
        <div className="row-span-2 w-24 justify-self-end sm:row-span-1 sm:w-[8.5rem]">
          <div className={cn('overflow-hidden rounded-md transition-[transform,opacity] duration-200 ease-quiet group-hover:-translate-y-0.5', p.status === 'LIVE' ? 'opacity-100' : 'opacity-45 grayscale-[0.4]')}>
            <AppThumb accent={p.accent} page={['dashboard', 'list', 'board', 'calendar', 'record', 'form'][i % 6]} />
          </div>
        </div>
        <div className="flex items-center gap-3 text-meta sm:hidden"><StatusMark status={p.status} /><span className="text-faint">{ago(p.updatedAt)}</span></div>
      </Link>
    </li>
  );
}

function ProjectIndex() {
  const { data, isLoading, error } = useProjects();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');
  const shown = useMemo(() => (data ?? []).filter(FILTERS.find((f) => f.key === filter)!.test), [data, filter]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, (data ?? []).filter(f.test).length])), [data]);

  return (
    <section aria-labelledby="projects-h" className="mt-20">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4">
        <h2 id="projects-h" className="studio-display text-[1.75rem] leading-none">Projects</h2>
        <div role="tablist" aria-label="Filter projects" className="flex gap-5 text-sm">
          {FILTERS.map((f) => (
            <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)} className={cn('inline-flex items-baseline gap-1.5 transition-colors', filter === f.key ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              {f.label}<span className="studio-num text-[0.6875rem] text-faint">{counts[f.key] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      {isLoading ? (
        <ul>{[0, 1, 2, 3].map((i) => <li key={i} className="flex items-center gap-6 border-t border-border py-7"><div className="flex-1 space-y-2"><Ghost className="h-6 w-56" /><Ghost className="h-4 w-96 max-w-full" /></div><Ghost className="hidden h-16 w-32 sm:block" /></li>)}</ul>
      ) : error ? (
        <EmptyNote title="Projects couldn’t be loaded.">Check that the Studio API is running, then reload the page.</EmptyNote>
      ) : shown.length === 0 ? (
        <EmptyNote title={filter === 'archived' ? 'Nothing archived.' : filter === 'live' ? 'Nothing is live yet.' : 'No projects yet.'}>
          {filter === 'all' ? 'Describe what you want to build above. Studio will interview you, write the brief and build the app.' : 'Projects appear here as they reach this stage.'}
        </EmptyNote>
      ) : (
        <ul className="border-b border-border">{shown.map((p, i) => <ProjectRow key={p.id} p={p} i={i} />)}</ul>
      )}
    </section>
  );
}

export default function ProjectsPage() {
  const { user } = useAuthStore();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pt-12 pb-24 sm:px-8 sm:pt-20">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-16">
        <div className="max-w-3xl space-y-8">
          <Eyebrow>{greeting}{user?.firstName ? `, ${user.firstName}` : ''}</Eyebrow>
          <Display size="lg">What are we building?</Display>
          <Suspense><Composer /></Suspense>
        </div>
        <aside className="hidden self-end border-l border-border pl-8 text-[0.9375rem] leading-relaxed text-muted-foreground lg:block">
          <ol className="space-y-4">
            {[
              ['Interview', 'One question at a time. Answer in your own words, or pick a suggestion.'],
              ['Brief', 'A document you can read, edit and approve.'],
              ['Build', 'Studio writes the spec and the app, then checks it on desktop, phone and dark.'],
              ['Preview', 'A running app with demo data. Ask for changes; each build is a version.'],
            ].map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[1.5rem_1fr] gap-2">
                <span className="studio-num pt-0.5 text-meta text-faint">{i + 1}</span>
                <span><span className="text-foreground">{t}.</span> {d}</span>
              </li>
            ))}
          </ol>
          <p className="mt-6 flex items-center gap-1.5 text-meta text-faint"><CornerDownLeft className="size-3" /> Usually 10–15 questions, then about 20 minutes to build.</p>
        </aside>
      </div>
      <ProjectIndex />
    </div>
  );
}
