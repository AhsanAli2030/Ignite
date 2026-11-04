'use client';

/**
 * A website's Build, live: the real site beside its parts, skeletons turning into finished sections as each writer's
 * file lands. Every page's tile lists its sections as they are written, checked and fixed; then the final checks run
 * at once: the code type-checks, the production build passes, every page opens cleanly on desktop and phone, every
 * form sends. A build from before the parallel writers still reads correctly, with its lanes and old phases.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, Check, Code2, FileCheck2, Globe, Mail, Monitor, PanelTop, RotateCcw, Smartphone, Wrench, X } from 'lucide-react';
import { toast } from 'sonner';
import { SITE_BUILD_PHASES, type PhaseKey, type SiteGateKey, type SitePageState, type SiteSectionState, type StoredJobEvent } from 'studio-shared';
import { AgentLanes } from '@/components/studio/agent-lanes';
import { buildActivity } from '@/components/studio/avatar/activity';
import { AgentAvatar } from '@/components/studio/avatar/agent-avatar';
import { AgentStage } from '@/components/studio/avatar/agent-stage';
import type { Of, PhaseState, PhaseView } from '@/components/studio/build/describe';
import { PhaseTimeline } from '@/components/studio/build/phase-timeline';
import { EmptyNote, Eyebrow, Ghost, StatusMark, duration, money } from '@/components/studio/primitives';
import { keys, srcUrl, subscribeJob, useJob, useJobAction, useProject } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

const GATES: { key: SiteGateKey; label: string; what: string; icon: typeof Code2 }[] = [
  { key: 'types', label: 'Types', what: 'The code type-checks', icon: Code2 },
  { key: 'bundle', label: 'Production build', what: 'It builds for the web', icon: FileCheck2 },
  { key: 'pages', label: 'Pages', what: 'Every page opens cleanly on desktop and phone', icon: Globe },
  { key: 'forms', label: 'Forms', what: 'Every form sends', icon: Mail },
];
const STATE_WORD: Record<SitePageState, string> = { planned: 'Planned', writing: 'Writing', checked: 'Written and checked', fixing: 'Being fixed', failed: 'Needs a fix', visited: 'Visited' };
const SECTION_WORD: Record<SiteSectionState, string> = { queued: 'Queued', writing: 'Writing', checking: 'Checking', fixing: 'Fixing', ready: 'Ready', failed: 'Left to the final checks' };
/** The phases of a build from before the parallel writers, read as today's. */
const OLD_PHASE: Record<string, PhaseKey> = { chrome: 'pages', bundle: 'check', start: 'check', crawl: 'check' };

type SectionTile = { id: string; title: string; state: SiteSectionState; error?: string };
type PageTile = { path: string; title: string; state: SitePageState; by?: string; error?: string; shot?: string; mobileShot?: string; sections: SectionTile[] };

function describeSite(events: StoredJobEvent[], status: string | undefined) {
  const done = events.find((e): e is Of<'done'> => e.type === 'done');
  const error = events.find((e): e is Of<'error'> => e.type === 'error');
  const usage = [...events].reverse().find((e): e is Of<'usage'> => e.type === 'usage');
  const live = [...events].reverse().find((e): e is Of<'site.live'> => e.type === 'site.live')?.url ?? null;
  const gates = new Map<SiteGateKey, Of<'site.gate'>>();
  const pages = new Map<string, Omit<PageTile, 'sections'>>();
  const sections = new Map<string, Map<string, SectionTile>>();
  const agents = new Map<string, Of<'build.agent'>>();
  const reached: PhaseKey[] = [];
  const byPhase = new Map<PhaseKey, StoredJobEvent[]>();
  let cur: PhaseKey | null = null;
  for (const e of events) {
    if (e.type === 'phase') { cur = OLD_PHASE[e.phase] ?? e.phase; if (!reached.includes(cur)) reached.push(cur); continue; }
    if (e.type === 'site.gate') gates.set(e.gate, e);
    if (e.type === 'site.page') {
      const prev = pages.get(e.path);
      pages.set(e.path, { path: e.path, title: e.title ?? prev?.title ?? e.path, state: e.state, by: e.by ?? prev?.by, error: e.state === 'fixing' || e.state === 'failed' ? e.error : undefined, shot: e.shot ?? prev?.shot, mobileShot: e.mobileShot ?? prev?.mobileShot });
    }
    if (e.type === 'site.section') {
      const of = sections.get(e.page) ?? new Map<string, SectionTile>();
      of.set(e.id, { id: e.id, title: e.title ?? of.get(e.id)?.title ?? e.id, state: e.state, error: e.error });
      sections.set(e.page, of);
    }
    if (e.type === 'build.agent') agents.set(e.id, e);
    if (cur && (e.type === 'note' || e.type === 'site.gate')) {
      // gates read as sentences in their phase too
      const line: StoredJobEvent = e.type === 'site.gate' ? { ...e, type: 'note', text: `${GATES.find((g) => g.key === e.gate)?.label}: ${e.ok ? 'passed' : `${e.errors} problem${e.errors === 1 ? '' : 's'}`}${e.detail ? ` — ${e.detail}` : ''}` } as StoredJobEvent : e;
      byPhase.set(cur, [...(byPhase.get(cur) ?? []), line]);
    }
  }
  const finishedOk = done?.ok === true;
  const stopped = status === 'FAILED' || status === 'CANCELLED' || (done && !done.ok);
  const last = reached[reached.length - 1];
  const phases: PhaseView[] = SITE_BUILD_PHASES.filter((p) => p.key !== 'queued').map((p) => {
    const at = reached.indexOf(p.key);
    let state: PhaseState = 'pending';
    if (at !== -1 && (p.key !== last || finishedOk)) state = 'done';
    if (p.key === last && !finishedOk) state = stopped ? 'failed' : 'current';
    return { key: p.key, label: p.label, state, events: byPhase.get(p.key) ?? [] };
  });
  const all = [...sections.values()].flatMap((m) => [...m.values()]);
  const progress = { total: all.length, written: all.filter((x) => x.state === 'ready').length, working: all.filter((x) => x.state === 'writing' || x.state === 'checking' || x.state === 'fixing').length };
  const tiles: PageTile[] = [...pages.values()].map((p) => ({ ...p, sections: [...(sections.get(p.path)?.values() ?? [])] }));
  const chrome = [...(sections.get('chrome')?.values() ?? [])];
  return { done, error, usage, live, gates, pages: tiles, chrome, progress, agents: [...agents.values()], phases };
}

/** The real site, as it is being built: the dev server hot-reloads each section into this frame as it lands. */
function LiveFrame({ url, pages }: { url: string; pages: PageTile[] }) {
  const [path, setPath] = useState(pages[0]?.path ?? '/');
  const [size, setSize] = useState<'desktop' | 'phone'>('desktop');
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!box.current) return;
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const HEIGHT = 560;
  const scale = size === 'desktop' && width ? Math.min(1, width / 1280) : 1;
  return (
    <section aria-label="The site, live" className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-3 py-2">
        <span className="flex items-center gap-2 text-meta text-muted-foreground"><span className="relative flex size-1.5"><span className="absolute inset-0 rounded-full bg-success opacity-60 motion-safe:animate-ping" /><span className="relative size-1.5 rounded-full bg-success" /></span> Live</span>
        <div role="tablist" aria-label="Page" className="flex min-w-0 flex-1 flex-wrap gap-1">
          {pages.map((p) => <button key={p.path} type="button" role="tab" aria-selected={path === p.path} onClick={() => setPath(p.path)} className={cn('h-7 rounded-[4px] px-2.5 text-[0.8125rem] transition-colors', path === p.path ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>{p.title}</button>)}
        </div>
        <div role="radiogroup" aria-label="Screen size" className="inline-flex rounded-md border border-border-strong p-0.5">
          {([['desktop', Monitor, 'Desktop'], ['phone', Smartphone, 'Phone']] as const).map(([k, Icon, label]) => <button key={k} type="button" role="radio" aria-checked={size === k} aria-label={label} title={label} onClick={() => setSize(k)} className={cn('grid size-6 place-items-center rounded-[4px]', size === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}><Icon className="size-3.5" /></button>)}
        </div>
        <a href={`${url}${path === '/' ? '' : path}`} target="_blank" rel="noreferrer" aria-label="Open the site in a new tab" className="text-faint hover:text-foreground"><ArrowUpRight className="size-4" /></a>
      </div>
      <div ref={box} className="overflow-hidden bg-muted" style={{ height: HEIGHT }}>
        <iframe
          key={path}
          src={`${url}${path === '/' ? '' : path}`}
          title="The site being built"
          className={cn('origin-top-left border-0 bg-white', size === 'phone' && 'mx-auto block !origin-top border-x border-border')}
          style={size === 'desktop' ? { width: 1280, height: HEIGHT / scale, transform: `scale(${scale})` } : { width: 390, height: HEIGHT }}
        />
      </div>
    </section>
  );
}

function SectionRow({ s }: { s: SectionTile }) {
  const busy = s.state === 'writing' || s.state === 'checking';
  return (
    <li className="grid grid-cols-[0.5rem_minmax(0,1fr)_auto] items-center gap-x-2.5 py-1" title={s.error}>
      <span className={cn('size-1.5 rounded-full transition-colors duration-300', s.state === 'ready' ? 'bg-success' : s.state === 'failed' ? 'bg-danger' : s.state === 'fixing' ? 'bg-warning' : busy ? 'bg-primary motion-safe:animate-pulse' : 'bg-foreground/15')} aria-hidden />
      <span className={cn('truncate text-[0.8125rem]', s.state === 'queued' ? 'text-faint' : 'text-foreground')}>{s.title}</span>
      <span className={cn('text-[0.6875rem]', s.state === 'failed' ? 'text-danger' : s.state === 'fixing' ? 'text-warning' : busy ? 'text-primary' : 'text-faint')}>{SECTION_WORD[s.state]}</span>
    </li>
  );
}

function Gate({ g, e, running }: { g: (typeof GATES)[number]; e?: Of<'site.gate'>; running: boolean }) {
  const Icon = g.icon;
  return (
    <li className="grid grid-cols-[1.25rem_1fr_auto] items-start gap-x-3 py-3">
      <Icon className={cn('mt-0.5 size-4', e ? (e.ok ? 'text-success' : 'text-danger') : 'text-faint')} aria-hidden />
      <div className="min-w-0">
        <p className="text-sm text-foreground">{g.label}</p>
        <p className="text-meta text-muted-foreground">{e?.detail ?? g.what}</p>
      </div>
      <span className="pt-0.5 text-meta">
        {e ? (e.ok ? <span className="inline-flex items-center gap-1 text-success"><Check className="size-3.5" /> Passed</span> : <span className="inline-flex items-center gap-1 text-danger"><X className="size-3.5" /> {e.errors}</span>)
          : running ? <span className="text-faint">Waiting</span> : <span className="text-faint">—</span>}
      </span>
    </li>
  );
}

function Tile({ t, webUrl }: { t: PageTile; webUrl: string | null }) {
  const busy = t.state === 'writing' || t.state === 'fixing';
  return (
    <li className={cn('overflow-hidden rounded-lg border bg-card transition-colors duration-500', busy ? 'border-primary/40' : t.state === 'failed' ? 'border-danger/40' : 'border-border')}>
      {t.shot && (
        <div className="relative aspect-[16/10] border-b border-border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture of the built page, served by Studio */}
          <img src={srcUrl(t.shot)} alt={`${t.title} on a desktop screen`} className="studio-rise size-full object-cover object-top" />
          {t.mobileShot && (
            // eslint-disable-next-line @next/next/no-img-element -- the same page on a phone
            <img src={srcUrl(t.mobileShot)} alt={`${t.title} on a phone`} className="absolute right-2 bottom-2 h-[62%] rounded-[6px] border border-border bg-card object-cover object-top shadow-[var(--shadow-sm)]" />
          )}
        </div>
      )}
      <div className="flex items-start justify-between gap-3 px-3.5 pt-2.5 pb-1.5">
        <div className="min-w-0">
          <p className="truncate text-sm text-foreground">{t.title} <span className="studio-num text-[0.6875rem] text-faint">{t.path}</span></p>
          <p className={cn('truncate text-meta', t.state === 'failed' ? 'text-danger' : t.state === 'fixing' ? 'text-warning' : 'text-muted-foreground')} title={t.error}>
            {STATE_WORD[t.state]}{t.error ? ` — ${t.error}` : ''}
          </p>
        </div>
        {t.state === 'visited' && webUrl && <a href={`${webUrl}${t.path === '/' ? '' : t.path}`} target="_blank" rel="noreferrer" className="shrink-0 text-faint hover:text-foreground" aria-label={`Open ${t.title}`}><ArrowUpRight className="size-4" /></a>}
      </div>
      {t.sections.length > 0 && <ul className="px-3.5 pb-2.5" aria-label={`Sections of ${t.title}`}>{t.sections.map((s) => <SectionRow key={s.id} s={s} />)}</ul>}
    </li>
  );
}

export function SiteBuildJob({ slug, jobId }: { slug: string; jobId: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: job, isLoading, error } = useJob(jobId);
  const { data: project } = useProject(slug);
  const action = useJobAction(slug);
  const [stream, setStream] = useState<{ jobId: string; events: StoredJobEvent[] }>({ jobId, events: [] });
  const events = useMemo(() => (stream.jobId === jobId ? stream.events : []), [stream, jobId]);
  useEffect(() => subscribeJob(jobId, (e) => {
    setStream((cur) => {
      const xs = cur.jobId === jobId ? cur.events : [];
      return { jobId, events: xs.some((x) => x.seq === e.seq) ? xs : [...xs, e].sort((a, b) => a.seq - b.seq) };
    });
    if (e.type === 'done') { qc.invalidateQueries({ queryKey: keys.job(jobId) }); qc.invalidateQueries({ queryKey: keys.project(slug) }); qc.invalidateQueries({ queryKey: keys.jobs(slug) }); }
  }), [jobId, slug, qc]);
  const [, tick] = useState(0);
  const view = useMemo(() => describeSite(events, job?.status), [events, job?.status]);
  const finished = !!view.done || (job && job.status !== 'RUNNING' && job.status !== 'QUEUED');
  useEffect(() => { if (finished) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [finished]);

  if (isLoading) return <div className="space-y-6"><Ghost className="h-8 w-64" /><div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]"><Ghost className="h-96" /><Ghost className="h-96" /></div></div>;
  if (error || !job) return <EmptyNote title="This build isn’t here." action={<Link href={`/p/${slug}/build`} className="text-sm underline underline-offset-4">All builds</Link>}>It may belong to another project.</EmptyNote>;

  const retry = async () => {
    try { const j = await action.mutateAsync({ id: job.id, action: 'retry' }); router.push(`/p/${slug}/build/${j.id}`); } catch (e) { toast.error(e instanceof Error ? e.message : 'The build couldn’t start again'); }
  };
  const written = view.pages.filter((p) => p.state !== 'planned' && p.state !== 'writing').length;
  const { progress } = view;
  const webUrl = project?.preview?.webUrl ?? null;
  const lanes = view.agents.map((a) => ({ key: a.id, label: a.label, who: a.model.includes('opus') ? 'Opus' : a.model.includes('sonnet') ? 'Sonnet' : a.model, icon: a.id === 'chrome' ? PanelTop : a.id === 'fixer' ? Wrench : Code2, state: a.state, text: a.text }));

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <Link href={`/p/${slug}/build`} className="inline-flex items-center gap-1.5 text-meta text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> All builds</Link>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="studio-display text-[1.75rem] leading-tight">Build <span className="studio-num">#{job.number}</span></h2>
            <StatusMark status={job.status} />
            <span className="studio-num text-meta text-muted-foreground">{duration(job.startedAt, job.endedAt)}{view.usage ? ` · ${money(view.usage.costUsd)}` : ''}</span>
          </div>
          <p className="text-meta text-muted-foreground">{progress.total ? <><span className="studio-num">{progress.written} of {progress.total}</span> written{progress.working > 0 && !finished ? <> · <span className="studio-num">{progress.working}</span> at work</> : null}</> : view.pages.length ? `${written} of ${view.pages.length} pages written` : 'Starting…'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!finished && <button type="button" onClick={() => action.mutate({ id: job.id, action: 'cancel' })} className="inline-flex h-9 items-center rounded-md border border-border-strong px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">Cancel</button>}
          {finished && job.status !== 'PASSED' && <button type="button" onClick={retry} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted"><RotateCcw className="size-3.5" /> Build again</button>}
        </div>
      </div>

      {view.done && (
        <div className={cn('rounded-lg border px-5 py-4', view.done.ok ? 'border-success/30 bg-success-soft' : 'border-danger/30 bg-danger/[0.04]')}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <AgentAvatar state={view.done.ok ? 'done' : 'stuck'} size={56} className="[--av-paper:transparent]" />
              <div className="min-w-0">
                <p className="studio-display text-[1.25rem]">{view.done.ok ? 'The site is ready.' : 'The build stopped.'}</p>
                <p className="mt-1 text-sm text-muted-foreground">{view.done.ok ? view.done.summary : view.error?.message ?? view.done.summary}</p>
              </div>
            </div>
            {view.done.ok && <Link href={`/p/${slug}/preview`} className="inline-flex items-center gap-1.5 text-sm text-foreground underline underline-offset-4">See it running <ArrowUpRight className="size-3.5" /></Link>}
          </div>
        </div>
      )}

      {!finished && <AgentStage activity={buildActivity({ phase: view.phases.find((p) => p.state === 'current')?.key ?? null, pages: view.pages, chrome: view.chrome, fixing: view.agents.some((a) => a.id === 'fixer' && a.state === 'working') })} size={72} />}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-8">
          {view.live && job.status !== 'FAILED' && job.status !== 'CANCELLED' && <LiveFrame url={view.live} pages={view.pages} />}
          {lanes.length > 0 && <AgentLanes lanes={lanes} live={!finished} avatars label="Who is building the site" className="lg:grid-cols-2 xl:grid-cols-3" />}
          <section aria-label="Pages" className="space-y-3">
            <div className="flex items-baseline justify-between"><Eyebrow>Pages</Eyebrow><span className="studio-num text-meta text-faint">{view.pages.length}</span></div>
            {view.chrome.length > 0 && <ul className="grid gap-x-6 rounded-lg border border-border bg-card px-3.5 py-1.5 sm:grid-cols-2" aria-label="Header and footer">{view.chrome.map((s) => <SectionRow key={s.id} s={s} />)}</ul>}
            {view.pages.length ? <ul className="grid items-start gap-4 sm:grid-cols-2">{view.pages.map((t) => <Tile key={t.path} t={t} webUrl={webUrl} />)}</ul>
              : <div className="grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((i) => <Ghost key={i} className="aspect-[16/12]" />)}</div>}
          </section>
        </div>
        <aside className="space-y-8">
          <section aria-label="Gates">
            <Eyebrow className="mb-1">Checks</Eyebrow>
            <ul className="divide-y divide-border border-y border-border">{GATES.map((g) => <Gate key={g.key} g={g} e={view.gates.get(g.key)} running={!finished} />)}</ul>
          </section>
          <section aria-label="Phases"><Eyebrow className="mb-4">Phases</Eyebrow><PhaseTimeline phases={view.phases} /></section>
        </aside>
      </div>
    </div>
  );
}

/** The project status in a website's words: its Spec stage is the Plan. */
export const siteStatusLabel = (status: string) => ({ EXPLORING: 'Exploring the site', EXPLORE_FAILED: 'Exploring stopped', SPECCING: 'Writing the plan', SPEC_READY: 'Plan ready', SPEC_FAILED: 'Plan needs attention' } as Record<string, string>)[status];
