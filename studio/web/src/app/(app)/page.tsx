'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, ArrowRight, Check, CornerDownLeft, Globe, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppThumb } from '@/components/studio/app-thumb';
import { SiteThumb } from '@/components/studio/site-thumb';
import { TypewriterLine, useTypewriter } from '@/components/studio/home/typewriter';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import { FromUrl } from '@/components/studio/site/from-url';
import { siteStatusLabel } from '@/components/studio/site/build';
import { Display, Dots, EmptyNote, Eyebrow, Ghost, Kbd, Meter, StatusMark, ago, money } from '@/components/studio/primitives';
import { srcUrl, useCreateProject, useProjects } from '@/lib/studio/api';
import { useAuthStore } from '@/lib/stores';
import type { Project } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';

/** What Studio builds: a full-stack app (sign-ins, data, workflows) or a public website (pages, motion, forms). */
type Kind = 'APP' | 'SITE';
const KINDS: { key: Kind; label: string; icon: typeof Globe; blurb: string }[] = [
  { key: 'APP', label: 'An app', icon: AppWindow, blurb: 'Sign-ins, records and workflows, with demo data.' },
  { key: 'SITE', label: 'A website', icon: Globe, blurb: 'Designed, animated pages that present you, with forms that send email.' },
];

/** How a website starts: with questions, or from a site that exists. */
type Start = 'interview' | 'url';
const STARTS: { key: Start; label: string; blurb: string }[] = [
  { key: 'interview', label: 'Tell Studio about it', blurb: 'Answer a few questions. Add your logo and photos as you go.' },
  { key: 'url', label: 'Start from a website', blurb: 'Give its address and say what to change. Studio reads it and writes the brief.' },
];

const STARTERS: Record<Kind, string[]> = {
  APP: [
    'An intake and case tool for a small legal-aid clinic',
    'Memberships and class bookings for a climbing gym',
    'Purchase requests and approvals for a 200-person company',
  ],
  SITE: [
    'A website for a university school of architecture',
    'A website for a specialty coffee roaster and café',
    'A portfolio for a wedding photographer',
  ],
};
/** What types itself into the empty composer, one idea after another. */
const EXAMPLES: Record<Kind, string[]> = {
  APP: [
    'Memberships and class bookings for a climbing gym',
    'A marketplace where people list pets and buyers reserve them',
    'Purchase requests and approvals for a 200-person company',
    'Rotas, timesheets and holiday requests for a group of cafés',
    'An intake and case tool for a small legal-aid clinic',
    'Room bookings and invoices for a coworking space',
  ],
  SITE: [
    'A website for a specialty coffee roaster and café',
    'A portfolio for a wedding photographer',
    'A site for a boutique architecture studio in Lisbon',
    'A website for a youth football club',
  ],
};
/** The starter cards' drawn miniatures: an accent and a kind of page each. */
const STARTER_LOOK: { accent: string; page: string }[] = [
  { accent: '#2f5d3a', page: 'list' },
  { accent: '#2d4a6b', page: 'calendar' },
  { accent: '#7a2e2e', page: 'dashboard' },
];

const PLACEHOLDER: Record<Kind, string> = {
  APP: 'A booking tool for a chain of physio clinics…',
  SITE: 'A site for a boutique architecture studio in Lisbon…',
};

const STEPS: Record<Kind, [string, string][]> = {
  APP: [
    ['Describe', 'As much detail as you like. Studio writes the brief from it and asks only what it can’t decide — all at once, on one form.'],
    ['Approve', 'What Studio will build, in a few numbers and its own look. Approve it right in the conversation, or open the brief to read it all.'],
    ['Watch it built', 'The data model, the workflows and the look drawn before you, then every page written side by side by a team of agents.'],
    ['Preview', 'A running app with demo data. Ask for changes; each build is a version.'],
  ],
  SITE: [
    ['Describe', 'What the site is for and what it should say. Studio picks film, depth and live 3D to suit it, and asks only what it needs — like where its forms should send.'],
    ['Approve', 'Your site’s name, its design and what it holds, right in the conversation: the design is made while you answer. Or open the brief to read it all.'],
    ['Watch it built', 'Every page written at once by its own writer, each built the moment it is planned, then checked on desktop and phone.'],
    ['Preview', 'The running site. Ask for changes; messages sent through its forms land in an Inbox.'],
  ],
};

const URL_STEPS: [string, string][] = [
  ['Explore', 'Studio visits the site and gathers its logo, images, words, colours and pages.'],
  ['Brief', 'What it found, with your changes applied. Read it, edit it and approve it.'],
  ['Plan', 'Every page, its words and the look, for you to approve before anything is built.'],
  ['Build', 'Studio writes the site and checks every page and form on desktop and phone.'],
  ['Preview', 'The running site. Ask for changes; messages sent through its forms land in an Inbox.'],
];

/** A website from questions, or from a site that exists. */
function StartChoice({ start, onChange, disabled }: { start: Start; onChange: (s: Start) => void; disabled: boolean }) {
  return (
    <div role="radiogroup" aria-label="How to start the website" className="grid gap-2.5 sm:grid-cols-2">
      {STARTS.map((s) => {
        const on = start === s.key;
        return (
          <button
            key={s.key}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(s.key)}
            onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); onChange(s.key === 'url' ? 'interview' : 'url'); } }}
            className={cn('rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none', on ? 'border-foreground/70 bg-card-raised' : 'border-border bg-card hover:border-border-strong', disabled && !on && 'opacity-40')}
          >
            <span className="flex items-center gap-2 text-[0.9375rem] text-foreground">
              <span className={cn('grid size-3.5 place-items-center rounded-full border', on ? 'border-primary' : 'border-border-strong')} aria-hidden>
                {on && <span className="size-1.5 rounded-full bg-primary" />}
              </span>
              {s.label}
            </span>
            <span className="mt-1.5 block text-meta leading-snug text-muted-foreground">{s.blurb}</span>
          </button>
        );
      })}
    </div>
  );
}

/** App or website: a quiet two-way choice above the composer. */
function KindChoice({ kind, onChange, disabled }: { kind: Kind; onChange: (k: Kind) => void; disabled: boolean }) {
  return (
    <div role="radiogroup" aria-label="What are we building" className="flex flex-wrap gap-2.5">
      {KINDS.map((k) => {
        const on = kind === k.key;
        const Icon = k.icon;
        return (
          <button
            key={k.key}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(k.key)}
            onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); onChange(k.key === 'APP' ? 'SITE' : 'APP'); } }}
            className={cn(
              'group/kind inline-flex min-w-0 flex-1 items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none sm:flex-none sm:basis-[17.5rem]',
              on ? 'border-foreground/70 bg-card-raised' : 'border-border bg-card hover:border-border-strong',
              disabled && !on && 'opacity-40',
            )}
          >
            <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border transition-colors', on ? 'border-primary/40 bg-primary text-primary-foreground' : 'border-border text-muted-foreground group-hover/kind:text-foreground')} aria-hidden>
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[0.9375rem] text-foreground">{k.label}</span>
              <span className="mt-0.5 block text-meta leading-snug text-muted-foreground">{k.blurb}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const FILTERS = [
  { key: 'all', label: 'All', test: (p: Project) => p.status !== 'ARCHIVED' },
  { key: 'progress', label: 'In progress', test: (p: Project) => ['EXPLORING', 'EXPLORE_FAILED', 'DRAFTING', 'READY', 'SPECCING', 'SPEC_READY', 'SPEC_FAILED', 'BUILDING', 'FAILED'].includes(p.status) },
  { key: 'live', label: 'Live', test: (p: Project) => p.status === 'LIVE' },
  { key: 'stopped', label: 'Stopped', test: (p: Project) => p.status === 'STOPPED' },
  { key: 'archived', label: 'Archived', test: (p: Project) => p.status === 'ARCHIVED' },
] as const;

/** The textarea grows with its text up to this height, then scrolls (never before: its scrollbar would sit under Begin). An app's description can be long. */
const COMPOSER_MAX: Record<Kind, number> = { APP: 360, SITE: 192 };
/** Past this many characters a description reads better in the body size than in the display serif. */
const LONG_LINE = 160;

function Composer({ kind, setKind, start: how, setStart }: { kind: Kind; setKind: (k: Kind) => void; start: Start; setStart: (s: Start) => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const create = useCreateProject();
  const [line, setLine] = useState('');
  // Stays true from the click until the interview page replaces this one, so the wait never flickers.
  const [starting, setStarting] = useState(false);
  // what the wait is on: naming the project (the API names it, up to a few seconds), then opening the interview
  const [phase, setPhase] = useState<'naming' | 'opening'>('naming');
  const [focused, setFocused] = useState(false);
  const reduced = useReducedMotion();
  const example = useTypewriter(EXAMPLES[kind], !line && !focused && !starting);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (params.get('new')) ref.current?.focus(); }, [params]);

  const fit = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    const max = COMPOSER_MAX[kind];
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  };

  // set the moment a project is asked for (state would be a render too late for a second click)
  const claimed = useRef(false);
  const start = async (text = line, already = false) => {
    if (text.trim().length < 8 || (!already && claimed.current)) return;
    claimed.current = true;
    setStarting(true);
    setPhase('naming');
    try {
      const p = await create.mutateAsync({ line: text.trim(), kind });
      setPhase('opening');
      router.push(`/p/${p.slug}`);
    } catch (e) {
      claimed.current = false;
      setStarting(false);
      setTyping(false);
      toast.error(e instanceof Error ? e.message : 'Could not start the project');
    }
  };

  const [typing, setTyping] = useState(false);
  const typeIn = async (text: string) => {
    if (claimed.current) return;
    claimed.current = true;
    setTyping(true);
    if (!reduced) {
      for (let i = 2; i < text.length; i += 2) {
        setLine(text.slice(0, i));
        await new Promise((r) => setTimeout(r, 14));
      }
    }
    setLine(text);
    await new Promise((r) => setTimeout(r, reduced ? 0 : 260));
    void start(text, true);
  };

  return (
    <div className="w-full" aria-busy={starting}>
      <div className="mb-6"><KindChoice kind={kind} onChange={(k) => { setKind(k); ref.current?.focus(); }} disabled={starting} /></div>
      {kind === 'SITE' && <div className="mb-6"><StartChoice start={how} onChange={setStart} disabled={starting} /></div>}
      {kind === 'SITE' && how === 'url' ? <FromUrl /> : <>
      <label htmlFor="new-line" className="sr-only">{kind === 'SITE' ? 'Describe the website you want' : 'Describe the software you want to build'}</label>
      <div className={cn('group relative border-b pb-2 transition-colors focus-within:border-foreground', starting ? 'border-border' : 'border-border-strong')}>
        {!line && !focused && !starting && (
          <TypewriterLine text={example} className="studio-display pointer-events-none absolute top-0 left-0 block pr-32 text-[1.5rem] leading-snug text-faint sm:text-[1.75rem]" />
        )}
        <textarea
          id="new-line"
          ref={ref}
          rows={1}
          value={line}
          readOnly={starting}
          onChange={(e) => { setLine(e.target.value); fit(e.target); }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void start(); } }}
          placeholder={focused ? PLACEHOLDER[kind] : ''}
          className={cn(
            'block w-full resize-none overflow-y-hidden bg-transparent pr-32 transition-[opacity,font-size] placeholder:text-faint/80 focus:outline-none',
            kind === 'APP' && line.length > LONG_LINE ? 'text-[1.0625rem] leading-relaxed' : 'studio-display text-[1.5rem] leading-snug sm:text-[1.75rem]',
            starting && 'opacity-60',
          )}
        />
        <button
          type="button"
          onClick={() => void start()}
          disabled={line.trim().length < 8 || starting}
          className={cn(
            'absolute right-0 bottom-3 inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:pointer-events-none',
            starting ? 'disabled:opacity-100' : 'disabled:opacity-30',
          )}
        >
          {starting ? <><Loader2 className="size-3.5 motion-safe:animate-spin" /> Starting</> : <>Begin <ArrowRight className="size-3.5" /></>}
        </button>
        {starting && <div className="studio-sweep absolute inset-x-0 -bottom-px h-px" aria-hidden />}
      </div>
      {starting ? (
        <ol className="studio-rise mt-5 space-y-2 text-meta" role="status" aria-label="Starting the project">
          <li className="flex items-center gap-2.5 text-foreground">
            {phase === 'naming' ? <Dots className="text-primary" /> : <Check className="size-3.5 text-success" />} Naming your project and starting its brief
          </li>
          <li className={cn('flex items-center gap-2.5', phase === 'opening' ? 'text-foreground' : 'text-faint')}>
            {phase === 'opening' ? <Dots className="text-primary" /> : <span className="grid size-3.5 place-items-center"><span className="size-1.5 rounded-full bg-border-strong" /></span>} Opening the interview
          </li>
        </ol>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-meta text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Kbd>Enter</Kbd> to begin{kind === 'APP' && <> · <Kbd>Shift</Kbd><Kbd>Enter</Kbd> new line</>}</span>
          </div>
          <div className="mt-8 space-y-3">
            <p className="text-meta text-muted-foreground">Or start from one of these</p>
            <ul className="grid gap-3 sm:grid-cols-3">
              {STARTERS[kind].map((s, i) => (
                <li key={s} className="studio-rise" style={{ animationDelay: `${120 + i * 70}ms` }}>
                  <button type="button" disabled={typing} onClick={() => void typeIn(s)} className="group block h-full w-full rounded-xl disabled:pointer-events-none disabled:opacity-60 border border-border bg-card p-3 text-left transition-[border-color,transform,box-shadow] duration-200 ease-quiet hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <div className="overflow-hidden rounded-md opacity-80 transition-opacity group-hover:opacity-100">{kind === 'SITE' ? <SiteThumb accent={STARTER_LOOK[i % 3].accent} layout={(['split', 'full', 'type'] as const)[i % 3]} /> : <AppThumb accent={STARTER_LOOK[i % 3].accent} page={STARTER_LOOK[i % 3].page} />}</div>
                    <p className="mt-2.5 text-[0.875rem] leading-snug text-foreground/85">{s}</p>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      </>}
    </div>
  );
}

/** The app's real first page when Studio has a screenshot; the drawn sketch until then (or if it won't load). */
function ProjectThumb({ p, i }: { p: Project; i: number }) {
  const [broken, setBroken] = useState(false);
  if (p.thumb && !broken) {
    return (
      <div className="aspect-[16/10] overflow-hidden rounded-md border border-border bg-card-raised">
        {/* eslint-disable-next-line @next/next/no-img-element -- a session-cookie image from the API, not a static asset */}
        <img src={srcUrl(p.thumb)} alt={`The first page of ${p.name}`} loading="lazy" onError={() => setBroken(true)} className="size-full object-cover object-top" />
      </div>
    );
  }
  return <AppThumb accent={p.accent} page={['dashboard', 'list', 'board', 'calendar', 'record', 'form'][i % 6]} />;
}

function ProjectRow({ p, i }: { p: Project; i: number }) {
  const href = p.status === 'LIVE' || p.status === 'STOPPED' ? `/p/${p.slug}/preview`
    : p.status === 'BUILDING' || p.status === 'FAILED' ? `/p/${p.slug}/build`
    : ['READY', 'SPECCING', 'SPEC_READY', 'SPEC_FAILED'].includes(p.status) ? `/p/${p.slug}/spec`
    : `/p/${p.slug}`;
  return (
    <li className="studio-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
      <Link href={href} className="group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 border-t border-border py-6 transition-colors focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_9rem_8rem_8.5rem]">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.accent }} aria-hidden />
            <h3 className="studio-display truncate text-[1.375rem] leading-tight decoration-1 underline-offset-[6px] group-hover:underline group-focus-visible:underline">{p.name}</h3>
            {p.kind === 'SITE' && <span className="studio-eyebrow shrink-0 rounded border border-border px-1.5 py-px text-[0.625rem]">Website</span>}
          </div>
          {p.oneLiner && <p className="mt-1.5 line-clamp-2 pl-[1.375rem] text-[0.9375rem] leading-relaxed text-muted-foreground">{p.oneLiner}</p>}
        </div>
        <div className="hidden sm:block">
          <StatusMark status={p.status} label={p.kind === 'SITE' ? siteStatusLabel(p.status) : undefined} />
          {p.status === 'STOPPED' && <div className="mt-1 pl-3.5 text-[0.75rem] text-faint">Open to start it</div>}
        </div>
        <div className="hidden text-meta sm:block">
          {p.status === 'DRAFTING' ? (
            <div className="w-28"><div className="mb-1.5 flex justify-between text-muted-foreground"><span>Brief</span><span className="studio-num text-foreground">{p.coverage}%</span></div><Meter value={p.coverage} /></div>
          ) : p.lastBuild ? (
            <span className="text-muted-foreground">Build <span className="studio-num text-foreground">#{p.lastBuild.number}</span> · {p.lastBuild.status === 'RUNNING' ? 'in progress' : ago(p.lastBuild.endedAt)}</span>
          ) : (
            <span className="text-muted-foreground">Not built yet</span>
          )}
          {!!p.costUsd && <div className="mt-1 text-[0.75rem] text-faint"><span className="studio-num">{money(p.costUsd)}</span> spent</div>}
        </div>
        <div className="row-span-2 w-24 justify-self-end sm:row-span-1 sm:w-[8.5rem]">
          <div className={cn('overflow-hidden rounded-md transition-[transform,opacity,filter] duration-200 ease-quiet group-hover:-translate-y-0.5', p.status === 'LIVE' ? 'opacity-100' : p.status === 'STOPPED' ? 'opacity-70 grayscale group-hover:opacity-100 group-hover:grayscale-0' : 'opacity-45 grayscale-[0.4]')}>
            <ProjectThumb p={p} i={i} />
          </div>
        </div>
        <div className="flex items-center gap-3 text-meta sm:hidden"><StatusMark status={p.status} label={p.kind === 'SITE' ? siteStatusLabel(p.status) : undefined} /><span className="text-faint">{ago(p.updatedAt)}</span></div>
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
        <EmptyNote title={filter === 'archived' ? 'Nothing archived.' : filter === 'live' ? 'Nothing is running right now.' : filter === 'stopped' ? 'Nothing is stopped.' : 'No projects yet.'}>
          {filter === 'all' ? 'Describe what you want to build above. Studio writes the brief, asks only what it can’t decide, and builds the app.' : 'Projects appear here as they reach this stage.'}
        </EmptyNote>
      ) : (
        <ul className="border-b border-border">{shown.map((p, i) => <ProjectRow key={p.id} p={p} i={i} />)}</ul>
      )}
    </section>
  );
}

export default function ProjectsPage() {
  const { user } = useAuthStore();
  const [kind, setKind] = useState<Kind>('APP');
  const [start, setStart] = useState<Start>('interview');
  const fromUrl = kind === 'SITE' && start === 'url';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pt-12 pb-24 sm:px-8 sm:pt-20">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-16">
        <div className="max-w-3xl space-y-8">
          <Eyebrow>{greeting}{user?.firstName ? `, ${user.firstName}` : ''}</Eyebrow>
          <Display size="lg">What are we building?</Display>
          <Suspense><Composer kind={kind} setKind={setKind} start={start} setStart={setStart} /></Suspense>
        </div>
        <aside className="hidden self-end border-l border-border pl-8 text-[0.9375rem] leading-relaxed text-muted-foreground lg:block">
          <ol className="space-y-4">
            {(fromUrl ? URL_STEPS : STEPS[kind]).map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[1.5rem_1fr] gap-2">
                <span className="studio-num pt-0.5 text-meta text-faint">{i + 1}</span>
                <span><span className="text-foreground">{t}.</span> {d}</span>
              </li>
            ))}
          </ol>
          <p className="mt-6 flex items-center gap-1.5 text-meta text-faint"><CornerDownLeft className="size-3" /> {fromUrl ? 'A few minutes to explore, then about 10 minutes to plan and build.' : kind === 'SITE' ? 'At most one short form, then about 3 to 5 minutes from Approve to a running site.' : 'Often no questions at all, at most one short form, then about 5 to 10 minutes to build.'}</p>
        </aside>
      </div>
      <ProjectIndex />
    </div>
  );
}
