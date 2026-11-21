'use client';

/**
 * A website's Plan (the /spec route for a SITE project), where the design thinking happens. Approving the brief starts
 * a Plan job, its agents overlapping: one writes every page and its words, an art director decides the look and the
 * design language, and a composer for each page decides every section's layout. This page shows their reasoning and
 * the pages arriving, then lets the person read it as a sitemap, as words, as a look specimen and as forms, ask for a
 * change in their own words (or on one section), try another look, or approve it and start the build.
 * Once a site is built, its code is the source of truth: the plan stays as the approved record.
 */
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ArrowUp, FileText, LayoutGrid, Palette, Play, RotateCcw, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { LOOK_REQUEST, blockLabel, contrast, type LaneState, type PlanPage, type PlanSection, type SiteLook, type SitePlan, type StoredJobEvent } from 'studio-shared';
import { AgentLanes } from '@/components/studio/agent-lanes';
import { planActivity } from '@/components/studio/avatar/activity';
import { AgentStage } from '@/components/studio/avatar/agent-stage';
import { Dots, EmptyNote, Eyebrow, Ghost, ago, duration, money } from '@/components/studio/primitives';
import type { Job } from '@/lib/mock/studio/schemas';
import type { SiteAssetView, SiteDesign } from '@/lib/mock/studio/site/schemas';
import { keys, siteKeys, srcUrl, subscribeJob, useApproveSpec, useEditSpec, useJobAction, useJobs, useProject, useSite, useTryLook } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { FormCard } from './brief';
import { familyOf, useSiteFonts } from './fonts';

/* ---------------------------------------------------------------- the job, folded */

type Lane = { state: LaneState; text?: string; label?: string; model?: string };
/** A page still being written, as far as it is written: only whole sections arrive. */
type DraftPage = { key?: string; title?: string; path?: string; sections?: { id?: string; kind?: string; heading?: string }[] };
type PlanJobState = { plan: SitePlan | null; look: SiteLook | null; lanes: Record<string, Lane>; ok: boolean | null; error: string | null; usage: { turns: number; costUsd: number } | null; check: { errors: number; warnings: number } | null; live: boolean; thought: { agent: string; text: string } | null; draft: DraftPage | null; phase: string | null };
const emptyJob = (): PlanJobState => ({ plan: null, look: null, lanes: {}, ok: null, error: null, usage: null, check: null, live: false, thought: null, draft: null, phase: null });

function fold(s: PlanJobState, e: StoredJobEvent): PlanJobState {
  switch (e.type) {
    case 'phase': return { ...s, phase: e.phase };
    case 'site.plan': return { ...s, plan: e.plan, live: true };
    case 'site.look': return { ...s, look: e.look, live: true };
    case 'build.agent': return { ...s, lanes: { ...s.lanes, [e.id]: { state: e.state, text: e.text, label: e.label, model: e.model } }, live: true };
    case 'spec.check': return { ...s, check: { errors: e.errors, warnings: e.warnings } };
    case 'usage': return { ...s, usage: { turns: e.turns, costUsd: e.costUsd } };
    case 'error': return { ...s, error: e.message };
    case 'done': return { ...s, ok: e.ok, live: false };
    default: return s;
  }
}

/** Follows a Plan job's events (replayed from the start, then live). */
function usePlanJob(job: Job | undefined) {
  // keyed by job: a new job starts from empty without resetting state inside the effect
  const [state, setState] = useState<{ id: string | null; s: PlanJobState }>({ id: null, s: emptyJob() });
  const qc = useQueryClient();
  useEffect(() => {
    if (!job) return;
    const off = subscribeJob(job.id, (e) => {
      setState((cur) => ({ id: job.id, s: fold(cur.id === job.id ? cur.s : emptyJob(), e) }));
      if (e.type === 'done') { void qc.invalidateQueries({ queryKey: keys.jobs(job.projectSlug) }); void qc.invalidateQueries({ queryKey: siteKeys.site(job.projectSlug) }); void qc.invalidateQueries({ queryKey: keys.project(job.projectSlug) }); }
    }, (e) => {
      // live only: what an agent is reasoning, and the page being written
      setState((cur) => {
        const base = cur.id === job.id ? cur.s : emptyJob();
        if (e.type === 'site.thinking') return { id: job.id, s: { ...base, thought: { agent: e.agent, text: e.text } } };
        if (e.type === 'site.draft') return { id: job.id, s: { ...base, draft: e.page as DraftPage } };
        return cur;
      });
    });
    return off;
  }, [job?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- one subscription per job
  return state.id && state.id === job?.id ? state.s : emptyJob();
}

/* ---------------------------------------------------------------- small parts */

/** The end of an agent's reasoning, from a word's start. */
const lastWords = (t: string) => { const clean = t.replace(/\s+/g, ' ').trim(); return clean.length <= 320 ? clean : `…${clean.slice(-320).replace(/^\S*\s/, '')}`; };
const items = (s: PlanSection) => (Array.isArray(s.copy.items) ? s.copy.items : []).map((x) => (typeof x === 'string' ? { title: x } as Record<string, string> : x));
const text = (s: PlanSection, k: string) => (typeof s.copy[k] === 'string' ? (s.copy[k] as string) : '');
const EFFECT: Record<string, string> = { reveal: 'Reveal', stagger: 'Stagger', 'split-text': 'Word by word', 'image-reveal': 'Image wipe', parallax: 'Parallax', 'sticky-steps': 'Sticky steps', marquee: 'Ticker', 'count-up': 'Count up', tilt: 'Tilt', magnetic: 'Magnetic', 'scroll-progress': 'Progress', highlight: 'Highlighter', 'word-rotate': 'Changing word', 'stack-cards': 'Stacking cards', 'text-path': 'Text on a curve', pattern: 'Pattern', globe: 'Globe', 'rolling-number': 'Rolling figures', video: 'Video', 'video-band': 'Video band', 'parallax-layers': 'Layered depth', 'scroll-video': 'Scroll-played video', 'depth-scene': 'Depth scene', 'depth-dolly': 'Fly-through', 'tilt-reveal': 'Tilt in', 'card-stack-3d': '3D card stack', 'carousel-3d': '3D carousel', 'type-3d': '3D type', 'depth-floor': 'Perspective floor', 'depth-landscape': 'Drawn world', 'parts-breakdown': 'Comes apart', 'scroll-turn': 'Turns as you scroll', 'photo-depth': 'Living photo', 'subject-title': 'Subject before the title', 'zoom-through': 'Fly through a word', 'depth-reveal': 'Opening picture', 'photo-shatter': 'Photo breaks apart', 'depth-track': 'Sideways track', 'infinite-zoom': 'Dive through pictures', 'split-scroll': 'Opposite columns', atmosphere: 'Atmosphere', 'video-type': 'Film through the title', 'video-portal': 'Film window that opens', 'video-acts': 'Film in acts', 'video-mosaic': 'Film in pieces', 'video-split': 'Two films side by side', 'video-gallery': 'Wall of films', 'video-reel': 'Showreel', 'video-words': 'Words over film', 'video-credits': 'End credits', film: 'Film grain and bars', 'scene-3d': '3D scene', 'model-3d': '3D model', 'scene-scroll': '3D scroll scene', 'product-hero': '3D product hero', 'product-viewer': 'Hold the product', 'model-lineup': '3D lineup', 'model-configure': 'Configurator', 'model-tour': 'Guided 3D tour', 'model-explode': 'Exploded view', 'model-compare': 'Compare in 3D', 'material-study': 'Material samples' };

function mediaSrc(ref: string, assets: SiteAssetView[], slug?: string, w = 480) {
  if (ref.startsWith('unsplash:')) return `https://images.unsplash.com/photo-${ref.slice(9)}?w=${w}&q=60&auto=format&fit=crop`;
  if (ref.startsWith('video:')) return slug ? srcUrl(`/studio/projects/${slug}/site/videos/${ref.slice(6)}/poster`) : '';
  if (ref.startsWith('model:')) return slug ? srcUrl(`/studio/projects/${slug}/site/models/${ref.slice(6)}/poster`) : '';
  if (ref.startsWith('scene:')) return slug ? srcUrl(`/studio/projects/${slug}/site/pictures/${ref.slice(6)}/photo`) : '';
  const a = assets.find((x) => x.key === ref.slice(6));
  return a ? srcUrl(a.url) : '';
}

function Media({ refs, assets, className }: { refs: string[]; assets: SiteAssetView[]; className?: string }) {
  const { slug } = useParams<{ slug: string }>();
  if (!refs.length) return null;
  return (
    <div className={cn('flex gap-1.5', className)}>
      {refs.slice(0, 4).map((r) => (
        <span key={r} className="relative size-12 shrink-0 overflow-hidden rounded-[4px] border border-border bg-muted" title={r.startsWith('asset:') ? 'Your upload' : r.startsWith('video:') ? 'Video clip' : r.startsWith('model:') ? '3D model' : 'Unsplash photo'}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a remote or uploaded picture, shown small */}
          <img src={mediaSrc(r, assets, slug)} alt="" className="size-full object-cover" loading="lazy" />
          {r.startsWith('asset:') && <span className="absolute inset-x-0 bottom-0 bg-foreground/70 text-center text-[0.5rem] leading-3 text-background">yours</span>}
        </span>
      ))}
    </div>
  );
}

function SampleMark() {
  return <span className="studio-eyebrow rounded border border-warning/40 bg-warning/[0.06] px-1.5 py-px text-[0.5625rem] text-warning" title="Studio wrote this without facts from you: replace it before the site is published">Sample</span>;
}

/** A section drawn as a wireframe block, so a page reads at a glance. Once composed, it sits on its tone. */
function SectionSketch({ s, look }: { s: PlanSection; look: SiteLook | null }) {
  const pal = look?.palette.light;
  const composed = !!s.composition && !!pal;
  const accent = composed && s.tone === 'accent' ? pal.accentInk : pal?.accent ?? 'var(--primary)';
  const bar = (w: string, o = 0.5) => <span className="block h-1 rounded-full bg-current" style={{ width: w, opacity: o }} />;
  const body = (() => {
    switch (s.kind) {
      case 'hero': return <div className="flex h-14 flex-col justify-end gap-1 rounded-[3px] bg-current/[0.12] p-1.5">{bar('70%', 0.7)}{bar('45%', 0.35)}<span className="mt-0.5 h-1.5 w-6 rounded-sm" style={{ background: accent }} /></div>;
      case 'gallery': case 'team': return <div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-6 rounded-[2px] bg-current/[0.1]" />)}</div>;
      case 'stats': return <div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-3 rounded-[2px]" style={{ background: accent, opacity: 0.55 }} />)}</div>;
      case 'logos': return <div className="flex gap-1 overflow-hidden">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-1.5 w-5 shrink-0 rounded-full bg-current/30" />)}</div>;
      case 'timeline': return <div className="space-y-1">{[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-1"><span className="size-1.5 rounded-full" style={{ background: accent }} />{bar(`${60 - i * 10}%`, 0.3)}</div>)}</div>;
      case 'cta': return <div className="flex items-center justify-between rounded-[3px] bg-current/[0.06] p-1.5">{bar('40%', 0.5)}<span className="h-2 w-7 rounded-sm" style={{ background: accent }} /></div>;
      case 'contact': return <div className="space-y-1">{[0, 1].map((i) => <span key={i} className="block h-2 rounded-[2px] border border-current/20" />)}<span className="block h-2 w-8 rounded-sm" style={{ background: accent }} /></div>;
      case 'faq': return <div className="space-y-1">{[0, 1, 2].map((i) => <span key={i} className="block h-1.5 rounded-full border-b border-current/20" />)}</div>;
      case 'map': return <div className="h-6 rounded-[3px] bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(0,0,0,.06)_3px,rgba(0,0,0,.06)_6px)]" />;
      default: return <div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-4 rounded-[2px] border border-current/15" />)}</div>;
    }
  })();
  const tone = composed ? { background: pal[s.tone], color: s.tone === 'ink' ? pal.canvas : s.tone === 'accent' ? pal.accentInk : pal.ink } : undefined;
  return (
    <div className="group/s rounded-[4px] border border-transparent p-1 transition-colors duration-500 hover:border-border" style={tone} title={s.composition || undefined}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={cn('truncate text-[0.5625rem] tracking-[0.12em] uppercase', !composed && 'text-muted-foreground')}>{s.kind}</span>
        {s.motion.length > 0 && <span className={cn('truncate text-[0.5625rem]', composed ? 'opacity-70' : 'text-faint')}>{s.motion.map((m) => EFFECT[m] ?? m).join(' · ')}</span>}
      </div>
      {body}
    </div>
  );
}

/** The page the content agent is writing right now: its sections appear as each is whole. */
function DraftTile({ draft }: { draft: DraftPage | null }) {
  const sections = (draft?.sections ?? []).filter((s) => s?.kind);
  return (
    <li className="flex min-h-48 flex-col rounded-lg border border-dashed border-border-strong">
      <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-border px-4 py-3">
        <span className="studio-display text-[1.1875rem]">{draft?.title ?? <span className="flex items-center gap-2 text-meta text-muted-foreground"><Dots className="text-primary" /> Writing the next page…</span>}</span>
        {draft?.path && <span className="studio-num text-meta text-faint">{draft.path}</span>}
      </div>
      <ol className="flex-1 space-y-2 px-4 py-3">
        {sections.map((s, i) => <li key={s.id ?? i} className="studio-rise"><span className="studio-eyebrow text-[0.5625rem]">{s.kind}</span>{s.heading && <p className="line-clamp-2 text-[0.8125rem] leading-snug">{s.heading}</p>}</li>)}
        {draft?.title && <li className="flex items-center gap-2 text-meta text-muted-foreground"><Dots className="text-primary" /> Writing</li>}
      </ol>
    </li>
  );
}

/* ---------------------------------------------------------------- views */

function Sitemap({ plan, look, assets, onOpen, writing, draft }: { plan: SitePlan; look: SiteLook | null; assets: SiteAssetView[]; onOpen: (key: string) => void; writing: boolean; draft: DraftPage | null }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
        <Eyebrow>Menu</Eyebrow>
        {plan.nav.links.map((l) => <span key={l.label} className="text-foreground">{l.label}</span>)}
        {plan.nav.cta && <span className="ml-auto rounded-md px-2.5 py-1 text-[0.8125rem]" style={{ background: look?.palette.light.accent ?? 'var(--primary)', color: look?.palette.light.accentInk ?? 'white' }}>{plan.nav.cta.label}</span>}
      </div>
      <ol className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {plan.pages.map((p, i) => (
          <li key={p.key} className="studio-rise" style={{ animationDelay: `${i * 60}ms` }}>
            <button type="button" onClick={() => onOpen(p.key)} className="group flex h-full w-full flex-col rounded-lg border border-border bg-card text-left transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
                <span className="studio-display text-[1.1875rem] group-hover:underline group-hover:underline-offset-4">{p.title}</span>
                <span className="studio-num text-meta text-faint">{p.path}</span>
              </div>
              <div className="flex-1 space-y-1.5 px-3 py-3">{p.sections.map((s) => <SectionSketch key={s.id} s={s} look={look} />)}</div>
              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
                <span className="text-meta text-muted-foreground">{p.sections.length} section{p.sections.length === 1 ? '' : 's'}{p.sections.some((s) => s.samples.length) && <> · <span className="text-warning">samples</span></>}</span>
                <Media refs={[...new Set(p.sections.flatMap((s) => s.media))]} assets={assets} className="[&>span]:size-7" />
              </div>
            </button>
          </li>
        ))}
        {writing && <DraftTile draft={draft && !plan.pages.some((p) => p.key === draft.key) ? draft : null} />}
      </ol>
      {plan.footer.columns.length > 0 && (
        <div className="rounded-lg border border-border bg-card px-4 py-3">
          <Eyebrow className="mb-2">Footer</Eyebrow>
          <div className="flex flex-wrap gap-x-10 gap-y-3 text-sm">{plan.footer.columns.map((c) => <div key={c.title}><div className="text-muted-foreground">{c.title}</div>{c.links.map((l) => <div key={l.label}>{l.label}</div>)}</div>)}</div>
          {plan.footer.note && <p className="mt-3 border-t border-border pt-2 text-meta text-faint">{plan.footer.note}</p>}
        </div>
      )}
    </div>
  );
}

function Words({ plan, assets, focus, onChangeThis }: { plan: SitePlan; assets: SiteAssetView[]; focus: string | null; onChangeThis?: (text: string) => void }) {
  useEffect(() => { if (focus) document.getElementById(`page-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [focus]);
  return (
    <div className="space-y-12">
      {plan.pages.map((p: PlanPage) => (
        <article key={p.key} id={`page-${p.key}`} className="scroll-mt-28 space-y-5">
          <header className="flex flex-wrap items-baseline justify-between gap-3 border-t border-border-strong pt-4">
            <h3 className="studio-display text-[1.625rem]">{p.title} <span className="studio-num align-middle text-meta text-faint">{p.path}</span></h3>
            {p.seo.title && <p className="max-w-md text-meta text-muted-foreground"><span className="text-foreground">{p.seo.title}</span> — {p.seo.description}</p>}
          </header>
          <ol className="space-y-6">
            {p.sections.map((s) => (
              <li key={s.id} className="grid gap-4 border-l border-border pl-4 sm:grid-cols-[8rem_minmax(0,1fr)] sm:border-l-0 sm:pl-0">
                <div className="space-y-1.5">
                  <Eyebrow>{s.kind}</Eyebrow>
                  {s.motion.length > 0 && <div className="flex flex-wrap gap-1">{s.motion.map((m) => <span key={m} className="rounded border border-border px-1.5 py-px text-[0.625rem] text-muted-foreground">{EFFECT[m] ?? m}</span>)}</div>}
                </div>
                <div className="min-w-0 space-y-2.5">
                  {text(s, 'eyebrow') && <p className="studio-eyebrow">{text(s, 'eyebrow')}</p>}
                  {s.heading && <p className="studio-display text-[1.375rem] leading-snug text-pretty">{s.heading}</p>}
                  {text(s, 'body') && <p className="max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">{text(s, 'body')}{s.samples.includes('body') && <> <SampleMark /></>}</p>}
                  {items(s).length > 0 && (
                    <ul className={cn('grid gap-x-6 gap-y-2', items(s).length > 2 && 'sm:grid-cols-2')}>
                      {items(s).map((it, i) => <li key={i} className="text-[0.9375rem]"><span className="text-foreground">{it.title}</span>{it.text && <span className="text-muted-foreground"> — {it.text}</span>}{it.price && <span className="studio-num text-foreground"> · {it.price}</span>}</li>)}
                    </ul>
                  )}
                  {s.samples.includes('items') && <p className="flex items-center gap-2 text-meta text-warning"><SampleMark /> Studio wrote these: replace them with your own before publishing.</p>}
                  <div className="flex flex-wrap items-center gap-3">
                    {text(s, 'cta') && <span className="rounded-md border border-border-strong px-2.5 py-1 text-[0.8125rem]">{text(s, 'cta')} →</span>}
                    {text(s, 'form') && <span className="text-meta text-muted-foreground">Form: <span className="text-foreground">{plan.forms.find((f) => f.key === text(s, 'form'))?.title ?? text(s, 'form')}</span></span>}
                    <Media refs={s.media} assets={assets} />
                  </div>
                  {s.block
                    ? <p className="max-w-[62ch] border-l-2 border-border pl-3 text-meta text-muted-foreground" data-kit-block={s.block.el}><span className="text-foreground">Kit block: {blockLabel(s.block.el)}</span>, on {s.tone}. Drawn from these words, in this site’s design, with no writer.</p>
                    : s.composition && <p className="max-w-[62ch] border-l-2 border-border pl-3 text-meta text-muted-foreground"><span className="text-foreground">Layout, on {s.tone}:</span> {s.composition}</p>}
                  {onChangeThis && <button type="button" onClick={() => onChangeThis(`On ${p.title} → ${s.id}: `)} className="text-meta text-muted-foreground underline underline-offset-4 hover:text-foreground">Change this</button>}
                </div>
              </li>
            ))}
          </ol>
        </article>
      ))}
    </div>
  );
}

/** The look as a specimen in the site's own colours and type, with its motion played on demand. */
/** Where the design came from: the library, or made for this site. Not shown for a site made from an existing one. */
function DesignSource({ design }: { design: SiteDesign }) {
  return (
    <p className="max-w-[72ch] text-meta text-muted-foreground" data-design-source={design.source}>
      {design.source === 'library'
        ? <>From Studio’s design library: <span className="text-foreground">{design.name}</span>, {design.score !== undefined ? `matched at ${design.score}/10` : 'a match'}.{design.why ? ` ${design.why}` : ''}</>
        : <>An original design for this site. Nothing in the library fit well enough{design.closest !== undefined ? ` (closest: ${design.closest}/10)` : ''}.</>}
    </p>
  );
}

function LookSpecimen({ look, design, chrome, name, assets, onAnother, busy, asking }: { look: SiteLook; design?: SiteDesign | null; chrome?: SitePlan['chrome']; name: string; assets: SiteAssetView[]; onAnother: () => void; busy: boolean; asking: boolean }) {
  useSiteFonts([look.type.heading, look.type.body]);
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [play, setPlay] = useState(0);
  const p = mode === 'dark' && look.palette.dark ? look.palette.dark : look.palette.light;
  const logo = assets.find((a) => a.key === look.logo.asset);
  const radius = look.shape.buttons === 'pill' ? 999 : look.shape.buttons === 'square' ? 0 : Math.max(6, look.shape.radius);
  const heading = familyOf(look.type.heading);
  const bodyF = familyOf(look.type.body);
  const words = `${name} — made with care`.split(' ');
  const swatches: [string, string][] = [['Canvas', p.canvas], ['Surface', p.surface], ['Ink', p.ink], ['Muted', p.muted], ['Accent', p.accent], ['On accent', p.accentInk], ['Rule', p.rule]];
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-border" style={{ background: p.canvas, color: p.ink, fontFamily: `'${bodyF}', system-ui` }}>
          <div className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: p.rule }}>
            {logo && look.logo.mode === 'image'
              // eslint-disable-next-line @next/next/no-img-element -- the person's uploaded logo
              ? <img src={srcUrl(logo.url)} alt={name} className="h-7 w-auto" />
              : <span style={{ fontFamily: `'${heading}', serif`, fontSize: 22 }}>{name}</span>}
            <span className="hidden gap-5 text-sm sm:flex" style={{ color: p.muted }}><span>Work</span><span>About</span><span>Contact</span></span>
          </div>
          <div key={play} className="space-y-5 px-6 py-10 sm:px-10 sm:py-14">
            <p className="text-xs tracking-[0.16em] uppercase" style={{ color: p.muted }}>{look.character}</p>
            <h3 className="leading-[1.02]" style={{ fontFamily: `'${heading}', serif`, fontSize: look.type.scale === 'display' ? 'clamp(2.4rem,5vw,4rem)' : look.type.scale === 'calm' ? 'clamp(2rem,3.4vw,2.8rem)' : 'clamp(2.2rem,4.2vw,3.4rem)', fontWeight: 500 }}>
              {words.map((w, i) => <span key={i} className="studio-word inline-block" style={{ animationDelay: `${i * 70}ms` }}>{w}&nbsp;</span>)}
            </h3>
            <p className="studio-rise max-w-[46ch] text-[1.0625rem] leading-relaxed" style={{ color: p.muted, animationDelay: '300ms' }}>{look.summary}</p>
            <div className="studio-rise flex flex-wrap items-center gap-3" style={{ animationDelay: '420ms' }}>
              <span className="inline-flex px-5 py-2.5 text-sm font-medium" style={{ background: p.accent, color: p.accentInk, borderRadius: radius }}>Get in touch</span>
              <span className="inline-flex px-5 py-2.5 text-sm" style={{ border: `1px solid ${p.rule}`, borderRadius: radius }}>See the work</span>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-px border-t" style={{ borderColor: p.rule, background: p.rule }}>
            {['Craft', 'Light', 'Place'].map((t, i) => <div key={t} className="studio-rise px-5 py-5" style={{ background: p.surface, borderRadius: 0, animationDelay: `${500 + i * 90}ms` }}><div style={{ fontFamily: `'${heading}', serif`, fontSize: 20 }}>{t}</div><div className="text-xs" style={{ color: p.muted }}>A card in the site’s surface</div></div>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setPlay((n) => n + 1)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted"><Play className="size-3.5" /> Play the motion</button>
          {look.palette.dark && (
            <div role="radiogroup" aria-label="Light or dark" className="inline-flex rounded-md border border-border-strong p-0.5">
              {(['light', 'dark'] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn('h-7 rounded-[4px] px-2.5 text-sm capitalize', mode === m ? 'bg-foreground text-background' : 'text-muted-foreground')}>{m}</button>)}
            </div>
          )}
          <button type="button" onClick={onAnother} disabled={busy || asking} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted disabled:opacity-40"><Sparkles className="size-3.5" /> {asking ? 'Starting…' : 'Try another look'}</button>
        </div>
        {design ? <DesignSource design={design} /> : null}
      </div>
      <div className="space-y-6">
        <div>
          <Eyebrow className="mb-2">Colours · {mode}</Eyebrow>
          <ul className="divide-y divide-border border-y border-border">
            {swatches.map(([n, c]) => {
              const r = n === 'On accent' ? contrast(c, p.accent) : n === 'Ink' || n === 'Muted' ? contrast(c, p.canvas) : null;
              return (
                <li key={n} className="flex items-center gap-3 py-2 text-sm">
                  <span className="size-5 shrink-0 rounded-[4px] border border-border" style={{ background: c }} />
                  <span className="flex-1">{n}</span>
                  <span className="studio-num text-meta text-muted-foreground">{c.toUpperCase()}</span>
                  {r !== null && <span className={cn('studio-num w-14 text-right text-[0.6875rem]', r >= 4.5 ? 'text-success' : 'text-danger')}>{r.toFixed(1)}:1</span>}
                </li>
              );
            })}
          </ul>
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Headings</dt><dd style={{ fontFamily: `'${heading}', serif` }} className="text-[1.0625rem]">{heading}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Text</dt><dd style={{ fontFamily: `'${bodyF}', sans-serif` }}>{bodyF}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Corners</dt><dd>{look.shape.radius}px · {look.shape.buttons} buttons</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Motion</dt><dd className="capitalize">{look.motion.personality}{look.motion.smoothScroll ? ' · smooth scroll' : ''}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Logo</dt><dd>{logo && look.logo.mode === 'image' ? 'Your upload' : 'A wordmark in the heading face'}</dd></div>
        </dl>
        {look.motion.signature.length > 0 && <div><Eyebrow className="mb-2">Signature moves</Eyebrow><div className="flex flex-wrap gap-1.5">{look.motion.signature.map((m) => <span key={m} className="rounded border border-border px-2 py-0.5 text-[0.8125rem]">{EFFECT[m] ?? m}</span>)}</div></div>}
        {look.imagery && <p className="text-meta text-muted-foreground"><span className="text-foreground">Photography:</span> {look.imagery}</p>}
        {look.language && <div><Eyebrow className="mb-2">Design language</Eyebrow><p className="text-meta leading-relaxed text-muted-foreground">{look.language}</p></div>}
        {chrome?.header && <p className="text-meta text-muted-foreground"><span className="text-foreground">Header:</span> {chrome.header}</p>}
        {chrome?.footer && <p className="text-meta text-muted-foreground"><span className="text-foreground">Footer:</span> {chrome.footer}</p>}
      </div>
    </div>
  );
}

function Forms({ plan }: { plan: SitePlan }) {
  if (!plan.forms.length) return <EmptyNote title="No forms on this site.">Ask for one below: “Add an enquiry form to the contact page that sends to hello@…”.</EmptyNote>;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">{plan.forms.map((f) => <FormCard key={f.key} f={f} />)}</div>
      <p className="text-meta text-muted-foreground">Every message is checked (required fields, a hidden field that catches bots, a limit per visitor) and sent by email when the site has SMTP settings. In Studio’s preview, messages land in the <span className="text-foreground">Inbox</span> instead, so you can try the forms safely.</p>
    </div>
  );
}

function ChangeBox({ slug, disabled, why, prefill }: { slug: string; disabled: boolean; why: string; prefill: { text: string; n: number } | null }) {
  const [text, setText] = useState('');
  const edit = useEditSpec(slug);
  const box = useRef<HTMLTextAreaElement>(null);
  // "Change this" on a section starts the sentence, and puts the cursor at its end
  useEffect(() => {
    if (!prefill) return;
    setText(prefill.text); // eslint-disable-line react-hooks/set-state-in-effect -- a request from outside the box
    const el = box.current;
    if (el) { el.focus(); requestAnimationFrame(() => el.setSelectionRange(prefill.text.length, prefill.text.length)); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }, [prefill]);
  const send = () => {
    const t = text.trim();
    if (t.length < 4 || disabled) return;
    edit.mutate(t, { onSuccess: () => setText(''), onError: (e) => toast.error(e instanceof Error ? e.message : 'The change couldn’t start') });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(); }} className="rounded-lg border border-border-strong bg-card focus-within:border-foreground/50">
      <label htmlFor="plan-change" className="sr-only">Ask for a change to the plan</label>
      <textarea ref={box} id="plan-change" rows={2} value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder={disabled ? why : 'Ask for a change: “Add a Journal page”, “Make the home hero quieter”, “Put the FAQs on the Studio page”…'} className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[0.9375rem] placeholder:text-faint focus:outline-none disabled:opacity-60" />
      <div className="flex items-center justify-between px-3 pb-2.5">
        <span className="text-meta text-faint">The plan is changed and checked again; nothing is built until you approve it.</span>
        <button type="submit" disabled={disabled || text.trim().length < 4 || edit.isPending} aria-label="Send the change" className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground hover:bg-primary-bright disabled:opacity-25"><ArrowUp className="size-4" /></button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- page */

const VIEWS = [
  { key: 'sitemap', label: 'Sitemap', icon: LayoutGrid },
  { key: 'words', label: 'Words', icon: FileText },
  { key: 'look', label: 'Look', icon: Palette },
  { key: 'forms', label: 'Forms', icon: Send },
] as const;
type View = (typeof VIEWS)[number]['key'];

export function SitePlanPage({ slug }: { slug: string }) {
  const router = useRouter();
  const { data: p } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  const specJob = jobs?.find((j) => j.kind === 'SPEC');
  const running = specJob?.status === 'RUNNING' || specJob?.status === 'QUEUED';
  const { data: site, isLoading } = useSite(slug, running);
  const job = usePlanJob(specJob);
  const approve = useApproveSpec(slug);
  const tryLook = useTryLook(slug);
  const action = useJobAction(slug);
  const [view, setView] = useState<View>('sitemap');
  const [focus, setFocus] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<{ text: string; n: number } | null>(null);
  // arriving from the Brief's approve button, which can be far down its page: start where the work is shown
  const arrived = useRef(false);
  useEffect(() => {
    if (running && jobs && !arrived.current) { arrived.current = true; window.scrollTo({ top: 0 }); }
  }, [running, jobs]);

  const plan = (running ? job.plan ?? (specJob?.prompt && specJob.prompt !== LOOK_REQUEST ? site?.plan : null) ?? (specJob?.prompt ? site?.plan : null) : site?.plan) ?? null;
  const look = (running ? job.look ?? (specJob?.prompt ? site?.look : null) : site?.look) ?? null;
  const assets = site?.assets ?? [];
  const builds = jobs?.filter((j) => j.kind === 'BUILD') ?? [];
  const build = builds[0];
  const built = builds.some((b) => b.status === 'PASSED');
  const changes = jobs?.filter((j) => j.kind === 'CHANGE' && j.status === 'PASSED' && !j.ref).length ?? 0;
  const passed = specJob?.status === 'PASSED';
  const approved = !!specJob?.approvedAt;
  const sections = useMemo(() => plan?.pages.reduce((n, pg) => n + pg.sections.length, 0) ?? 0, [plan]);
  const samples = useMemo(() => plan?.pages.reduce((n, pg) => n + pg.sections.filter((s) => s.samples.length).length, 0) ?? 0, [plan]);

  if (isLoading || !jobs) return <div className="space-y-6"><Ghost className="h-8 w-80" /><div className="grid gap-5 sm:grid-cols-3">{[0, 1, 2].map((i) => <Ghost key={i} className="h-72" />)}</div></div>;
  if (!specJob) return <EmptyNote title="No plan yet." action={<Link href={`/p/${slug}/brief`} className="text-sm underline underline-offset-4">Review the brief</Link>}>Approving the brief starts the Plan: every page with its words, and the site’s look, written in parallel and checked, for you to review here.</EmptyNote>;

  const onApprove = async () => {
    try { const r = await approve.mutateAsync(); router.push(`/p/${slug}/build/${r.job.id}`); } catch (e) { toast.error(e instanceof Error ? e.message : 'The plan couldn’t be approved'); }
  };
  // the two that always run, then whoever else has reported: a composer for each page
  const base: Record<string, { label: string; who: string; icon: typeof FileText }> = { content: { label: 'Pages and words', who: 'Sonnet', icon: FileText }, look: { label: 'Art director', who: 'Opus', icon: Palette } };
  // a one run writes each page with its own writer (`words-<key>` lanes): there is no single content lane to wait for
  const laneKeys = [...new Set([...(specJob.prompt ? [] : approved ? ['look'] : ['content', 'look']), ...(specJob.prompt === LOOK_REQUEST ? ['look'] : []), ...Object.keys(job.lanes)])].sort((a, b) => (a.startsWith('compose') ? 1 : 0) - (b.startsWith('compose') ? 1 : 0));
  const lanes = laneKeys.map((key) => {
    const l = job.lanes[key];
    // whoever reports the lane names it: the look lane is the library search, the art director or the design tailor
    const who = l?.model?.includes('sonnet') ? 'Sonnet' : l?.model?.includes('haiku') ? 'Haiku' : l?.model ? 'Opus' : undefined;
    return { key, label: l?.label ?? base[key]?.label ?? key, who: who ?? base[key]?.who ?? 'Opus', icon: base[key]?.icon ?? LayoutGrid };
  });
  const thoughtBy = job.thought ? lanes.find((l) => l.key === job.thought!.agent)?.label : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="studio-display text-[1.5rem] leading-tight">
            {running ? (specJob.prompt === LOOK_REQUEST ? 'Designing another look' : specJob.prompt ? 'Making your change' : 'Planning the pages and the look') : job.error && !passed ? 'The plan needs attention' : 'The pages, their words and the look'}
          </h2>
          <p className="text-meta text-muted-foreground">
            {running
              ? <>{specJob.prompt === LOOK_REQUEST ? 'The words stay as they are; the look and every section’s layout change.' : 'One writes every page and its words, an art director decides the design, and each page gets a composer.'} {specJob.startedAt && <span className="studio-num">{duration(specJob.startedAt, null)}</span>}{job.usage ? <> · <span className="studio-num">{money(job.usage.costUsd)}</span> so far</> : null}</>
              : specJob.prompt ? <>Last change: “{specJob.prompt.slice(0, 90)}” · {ago(specJob.endedAt)}</>
              : <>Written {ago(specJob.endedAt)}{job.usage ? <> · <span className="studio-num">{money(job.usage.costUsd)}</span></> : null}</>}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {running && <button type="button" onClick={() => action.mutate({ id: specJob.id, action: 'cancel' })} className="inline-flex h-9 items-center rounded-md border border-border-strong px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">Stop</button>}
          {!running && !passed && <button type="button" onClick={() => action.mutate({ id: specJob.id, action: 'retry' })} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted"><RotateCcw className="size-3.5" /> Run it again</button>}
          {passed && !approved && plan && (
            <>
              <span className="studio-num text-meta text-muted-foreground">{plan.pages.length} pages · {sections} sections · {plan.forms.length} form{plan.forms.length === 1 ? '' : 's'}</span>
              <button type="button" onClick={onApprove} disabled={approve.isPending} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-40">{approve.isPending ? 'Starting the build…' : 'Approve plan and build'} <ArrowRight className="size-3.5" /></button>
            </>
          )}
          {approved && build && <Link href={`/p/${slug}/build/${build.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted">Approved · Build #{build.number} <ArrowRight className="size-3.5" /></Link>}
        </div>
      </div>

      {built && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <p className="text-sm"><span className="text-foreground">This is the plan the site was built from.</span> <span className="text-muted-foreground">{changes ? `The site has changed since: ${changes} change${changes === 1 ? '' : 's'} made in the Preview. ` : ''}Changes to the built site are made in the Preview, where you see them land.</span></p>
          <Link href={`/p/${slug}/preview`} className="inline-flex items-center gap-1.5 text-sm text-foreground underline underline-offset-4">Open the preview <ArrowRight className="size-3.5" /></Link>
        </div>
      )}

      {running && <AgentStage activity={planActivity(job.lanes, job.phase === 'check')} size={72} />}
      {(running || Object.keys(job.lanes).length > 0) && (
        <AgentLanes lanes={lanes.map((l) => ({ ...l, state: job.lanes[l.key]?.state ?? (running ? 'waiting' : 'done'), text: job.lanes[l.key]?.text }))} live={running} avatars label="What Studio is doing" className="lg:grid-cols-2 xl:grid-cols-3" />
      )}
      {running && job.thought && <p aria-live="off" className="line-clamp-3 border-l-2 border-primary/40 pl-3 text-meta leading-relaxed text-muted-foreground">{thoughtBy && <span className="text-foreground">{thoughtBy}: </span>}{lastWords(job.thought.text)}</p>}
      {job.error && !running && !passed && <p className="rounded-lg border border-danger/30 bg-danger/[0.04] px-4 py-3 text-sm">{job.error}</p>}
      {samples > 0 && !running && <p className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground"><span className="studio-eyebrow rounded border border-warning/40 bg-warning/[0.06] px-1.5 py-px text-[0.5625rem] text-warning">Sample</span> {samples} section{samples === 1 ? ' has' : 's have'} words Studio made up where the brief had no facts. They are marked in Words; replace them before the site goes public.</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Plan view" className="inline-flex rounded-md border border-border-strong p-0.5">
          {VIEWS.map(({ key, label, icon: Icon }) => (
            <button key={key} role="tab" type="button" aria-selected={view === key} onClick={() => setView(key)} className={cn('inline-flex h-8 items-center gap-1.5 rounded-[4px] px-3 text-sm transition-colors', view === key ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="size-3.5" /> {label}
              {key === 'sitemap' && plan && <span className="studio-num text-[0.6875rem] opacity-70">{plan.pages.length}</span>}
              {key === 'forms' && plan && <span className="studio-num text-[0.6875rem] opacity-70">{plan.forms.length}</span>}
            </button>
          ))}
        </div>
        {running && <span className="flex items-center gap-2 text-meta text-muted-foreground"><Dots className="text-primary" /> Arriving as it is written</span>}
      </div>

      {!plan && view !== 'look' ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="space-y-2 rounded-lg border border-dashed border-border-strong p-4"><Ghost className="h-5 w-24" />{[0, 1, 2, 3].map((j) => <Ghost key={j} className="h-8" />)}</div>)}</div>
      ) : view === 'sitemap' && plan ? (
        <Sitemap plan={plan} look={look} assets={assets} draft={job.draft} writing={running && !!job.lanes.content && job.lanes.content.state === 'working'} onOpen={(k) => { setFocus(k); setView('words'); }} />
      ) : view === 'words' && plan ? (
        <Words plan={plan} assets={assets} focus={focus} onChangeThis={built || running ? undefined : (text) => setPrefill((cur) => ({ text, n: (cur?.n ?? 0) + 1 }))} />
      ) : view === 'look' ? (
        look ? <LookSpecimen look={look} design={site?.design} chrome={plan?.chrome} name={p?.name ?? ''} assets={assets} busy={running || built} asking={tryLook.isPending} onAnother={() => tryLook.mutate(undefined, { onError: (e) => toast.error(e instanceof Error ? e.message : 'Another look couldn’t start') })} />
          : <div className="flex min-h-64 items-center justify-center rounded-lg border border-dashed border-border-strong text-meta text-muted-foreground"><Dots className="mr-2 text-primary" /> The art director is choosing colours and type…</div>
      ) : plan ? <Forms plan={plan} /> : null}

      {!built ? <ChangeBox slug={slug} prefill={prefill} disabled={running || !plan} why={running ? 'Wait for the current run to finish…' : 'There is nothing to change yet.'} /> : null}
    </div>
  );
}

