'use client';

/**
 * Kiln ProjectTile (components/ProjectTile): a project on Home as a miniature of itself. The picture tells where it stands;
 * the whole tile opens it where `homeHref` says. The miniature is the page the project opens on, drawn as the Build map draws
 * a page (page-sketch.tsx PageMini) in the app's own look:
 *   drafting  the brief's sketch, dashed in Kiln's neutrals (only the sections named so far are written)
 *   planned   the plan's page on sheets, its blocks outlined in the app's palette, nothing written yet
 *   building  the page Studio is writing, part by part as the build streams (the part in the kiln hot), with the tile's heat
 *   live      the page made (or the app's screenshot when Studio has one)
 *   failed    the last version that was made, untouched; Kiln draws the danger edge
 */
import Link from 'next/link';
import type { Brief } from 'studio-shared';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { fitMini, miniCtx, PageMini, useGoogleFonts, type MiniCtx, type MiniPart } from '@/components/studio/build/page-sketch';
import type { MapData, MapLook, MapNode } from '@/components/studio/map/types';
import { BuildRun, partsOf } from '@/components/studio/thread/build-run';
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import { srcUrl, subscribeJob, useBrief, useJobs, useSite, useSiteBrief, useSpecModel, type SpecModelView } from '@/lib/studio/api';
import { useDetail, type Detail } from '@/lib/studio/detail';
import { mapFromBrief } from '@/lib/studio/map/from-brief';
import { mapFromPlan } from '@/lib/studio/map/from-plan';
import { lookFromSite, mapFromSite } from '@/lib/studio/map/from-site';
import { homeHref, statusWords } from '@/lib/studio/views';
import { cn } from '@/lib/utils';

export type TileState = 'drafting' | 'planned' | 'building' | 'live' | 'failed' | 'archived';
const STATE: Record<ProjectStatus, TileState> = {
  DRAFTING: 'drafting', READY: 'drafting', SPECCING: 'building', SPEC_READY: 'planned', SPEC_FAILED: 'failed',
  BUILDING: 'building', LIVE: 'live', STOPPED: 'live', FAILED: 'failed', ARCHIVED: 'archived',
};
export const tileState = (p: Project) => STATE[p.status];

/** The one thing to do next (a verb and an object); building has none, it says how far it is. */
const NEXT: Partial<Record<ProjectStatus, string>> = { DRAFTING: 'Continue', READY: 'Continue', SPEC_READY: 'Review the plan', SPEC_FAILED: 'Fix it', FAILED: 'Fix it' };

/** A page's largest scale in a tile: a wide tile gets a wider page, not bigger type. */
const MAX_SCALE = 1;
const noSub = () => () => {};
const zero = () => 0;

/* ---------------- time, as Home writes it ---------------- */
/** How long ago, as a figure: "40s", "5m", "2h", "3d". */
export function since(iso: string) {
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000)), m = Math.floor(s / 60);
  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}
/** "19 Oct". */
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/** The exact time, for a tooltip: "Edited 4 Nov at 12:20". */
export const edited = (iso: string) => `Edited ${dayOf(iso)} at ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

/** Calls `fit` with the element now and whenever it is resized. */
export function useResize(ref: RefObject<HTMLElement | null>, fit: (el: HTMLElement) => void) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    fit(el);
    const ro = new ResizeObserver(() => fit(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, fit]);
}

/** Scales a Kiln miniature page (`k-ptile__page`, drawn at its `--k-dw`) to its tile (home-tiles.js `size`). */
export function fitKilnPage(mini: HTMLElement) {
  const pg = mini.querySelector<HTMLElement>(':scope > .k-ptile__page'), dw = pg && parseFloat(pg.style.getPropertyValue('--k-dw'));
  if (pg && dw && mini.clientWidth) pg.style.setProperty('--k-s', (mini.clientWidth / dw).toFixed(4));
}

/* ---------------- the badge ---------------- */
/** Kiln StatusBadge: glyph and word (and a figure), its tone from the status; Technical's tooltip is the raw status. */
export function Badge({ p, detail, meta }: { p: Project; detail: Detail; meta?: string | null }) {
  const w = statusWords(p, detail);
  const tone = w.tone === 'ok' ? 'success' : w.tone === 'muted' ? (p.status === 'ARCHIVED' || p.status === 'STOPPED' ? 'muted' : 'neutral') : w.tone;
  return (
    <span className={`k-status k-status--${tone}`} data-status={p.status} {...tip(detail === 'technical' ? p.status : null)}>
      <span className="k-status__glyph" aria-hidden="true">
        {w.icon === 'live' ? <span className="k-live" /> : w.icon === 'ring' ? <span className="k-status__ring" /> : <Icon name={w.icon} size="sm" />}
      </span>
      <span className="k-status__text">{w.label}{meta && <span className="k-status__meta"> · <span className="k-num">{meta}</span></span>}</span>
    </span>
  );
}

/* ---------------- the build in the kiln ---------------- */
/** A building project's job; an app's build is followed from its events too (the same BuildRun the Build view tells). */
function useBuild(p: Project) {
  const on = p.status === 'BUILDING';
  const { data: jobs } = useJobs(p.slug, on);
  const job = on ? jobs?.find((j) => j.kind === 'BUILD' && (j.status === 'RUNNING' || j.status === 'QUEUED')) ?? null : null;
  const id = p.kind === 'APP' ? job?.id : undefined;   // a website's build streams site pages (Task 14 draws them)
  const run = useMemo(() => (id ? new BuildRun(id, p.name) : null), [id, p.name]);
  useEffect(() => {
    if (!run) return;
    const off = subscribeJob(run.id, (e) => run.push(e, true));
    return () => { off(); run.dispose(); };
  }, [run]);
  useSyncExternalStore(run?.subscribe ?? noSub, run?.snapshot ?? zero, run?.snapshot ?? zero);
  return { run, job };
}

/* ---------------- the miniature ---------------- */
/** The page a project opens on: a site's home page; an app's first page for the first role that signs in, else its first page. */
function landing(d: MapData): MapNode | undefined {
  if (d.layout === 'tree') return d.nodes.find((n) => n.depth === 0);
  const pages = d.nodes.filter((n) => !n.gate), lane = d.gate?.from ?? 0;
  return pages.filter((n) => n.lane === lane).sort((a, b) => (a.col ?? 0) - (b.col ?? 0))[0] ?? pages[0];
}

/** The app's look as the page's `--a-*` (flowmap.ts lookVars). */
const lookStyle = (L: MapLook | undefined): CSSProperties | undefined => L && ({
  '--a-canvas': L.canvas, '--a-surface': L.surface, '--a-ink': L.ink, '--a-muted': L.muted, '--a-accent': L.accent, '--a-on': L.on,
  '--a-soft': L.soft, '--a-rule': L.rule, '--a-head': `'${L.head}', ${L.serif ? 'serif' : 'sans-serif'}`, '--a-body': `'${L.body}', sans-serif`,
} as CSSProperties);

/** Before the interview has named a page: Kiln's own dashed sketch of a page (ProjectTile's specimen). */
function Sketch() {
  const ref = useRef<HTMLSpanElement>(null);
  useResize(ref, fitKilnPage);
  return (
    <span ref={ref} className="k-ptile__mini" aria-hidden="true">
      <div className="k-ptile__page k-ptile__spec k-ptile__spec--sketch" style={{ '--k-dw': '640px' } as CSSProperties}>
        <div className="k-ptile__spec-nav"><b /><i /><i /><i /></div>
        <div className="k-ptile__spec-body">
          <span className="k-ptile__spec-title" />
          <div className="k-ptile__spec-row">{[0, 1, 2].map((k) => <div key={k} className="k-ptile__spec-card"><i /><b /></div>)}</div>
          <div className="k-ptile__spec-list" />
        </div>
      </div>
    </span>
  );
}

/** The page, drawn and scaled to the tile (a new page is a new Page: its key is its node). */
function Page({ node, parts, ctx, look, sheet }: { node: MapNode; parts: MiniPart[]; ctx: MiniCtx; look: boolean; sheet: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useResize(ref, fitPage);
  return (
    <span ref={ref} className={cn('s-home-pg', sheet && 's-home-pg--sheet')} data-look={look ? '' : undefined}>
      <PageMini node={node} parts={parts} ctx={ctx} />
    </span>
  );
}
const fitPage = (el: HTMLElement) => fitMini(el, MAX_SCALE);

type Demo = NonNullable<SpecModelView>['seed']['demo'];

/**
 * The miniature: the page the project opens on (the page being written, while a build runs), in the app's look; a plan's two
 * sheets behind its page. `made`: the page was built (live, or the last version of a failed build).
 */
function Mini({ name, data, state, run, made, demo }: { name: string; data: MapData; state: TileState; run: BuildRun | null; made: boolean; demo?: Demo }) {
  const [detail] = useDetail();
  useGoogleFonts([data.look?.head, data.look?.body]);
  const ctx = useMemo(() => miniCtx(name, data, demo, detail === 'technical'), [name, data, demo, detail]);
  const node = (run?.current && data.nodes.find((n) => n.id === run.current)) || landing(data);
  if (!node || (state === 'drafting' && !node.secs.length)) return <Sketch />;
  const n = 1 + node.secs.length;
  const parts: MiniPart[] = state === 'building' && run ? partsOf(run.pages.find((x) => x.id === node.id), n) : Array.from({ length: n }, () => (made ? 'in' : 'raw'));
  return (
    <span className="k-ptile__mini" aria-hidden="true" style={lookStyle(data.look)}>
      {state === 'planned' && <><i className="s-home-sheet" /><i className="s-home-sheet" /></>}
      <Page key={node.id} node={node} parts={parts} ctx={ctx} look={state !== 'drafting' && !!data.look} sheet={state === 'planned'} />
    </span>
  );
}

function AppMini({ p, state, run, made }: { p: Project; state: TileState; run: BuildRun | null; made: boolean }) {
  const { data: brief } = useBrief(p.slug);
  const { data: model } = useSpecModel(p.slug, state !== 'drafting');
  const data = useMemo(() => brief && mapOf(brief.data, model), [brief, model]);
  return data ? <Mini name={p.name} data={data} state={state} run={run} made={made} demo={model?.seed.demo} /> : <span className="k-ptile__mini" aria-hidden="true" />;
}
const mapOf = (b: Brief, m: SpecModelView | undefined) =>
  m?.screens ? mapFromPlan(b, m.screens, m, { seed: { counts: m.seed.counts, sample: m.seed.sample }, look: m.look ?? undefined }) : mapFromBrief(b);

function SiteMini({ p, state, made }: { p: Project; state: TileState; made: boolean }) {
  const { data: brief } = useSiteBrief(p.slug);
  const { data: site } = useSite(p.slug, false, state !== 'drafting');
  const data = useMemo(() => brief && mapFromSite(brief.data, site?.plan ?? null, site?.look ? lookFromSite(site.look) : undefined), [brief, site]);
  return data ? <Mini name={p.name} data={data} state={state} run={null} made={made} /> : <span className="k-ptile__mini" aria-hidden="true" />;
}

/** A live app's screenshot when Studio has one; the drawn page until then, or if it won't load. */
function Shot({ src, children }: { src: string; children: React.ReactNode }) {
  const [broken, setBroken] = useState(false);
  if (broken) return children;
  // eslint-disable-next-line @next/next/no-img-element -- a session-cookie image from the API, not a static asset
  return <span className="k-ptile__mini" aria-hidden="true"><img className="s-home-shot" src={srcUrl(src)} alt="" loading="lazy" onError={() => setBroken(true)} /></span>;
}

/* ---------------- the tile ---------------- */
/** `sm`: the shelf's small tile (name and when); `perch`: Cinder works here (the building lead); `i`: its place in the page's arrival. */
export function ProjectTile({ p, i, sm, perch }: { p: Project; i: number; sm?: boolean; perch?: boolean }) {
  const [detail] = useDetail();
  const state = tileState(p);
  const { run, job } = useBuild(p);
  const made = state === 'live' || (state === 'failed' && !!p.lastBuild);
  const mini = p.kind === 'SITE' ? <SiteMini p={p} state={state} made={made} /> : <AppMini p={p} state={state} run={run} made={made} />;
  const site = p.kind === 'SITE' && <span className="k-ptile__kind" role="img" aria-label="Website" {...tip('Website')}><Icon name="globe" size="sm" /></span>;
  const meta = p.status === 'DRAFTING' ? `${p.coverage}%` : state === 'building' && job?.startedAt ? since(job.startedAt) : null;
  const total = run?.pages.length ?? 0, built = run?.pages.filter((x) => x.show === 'built').length ?? 0;
  const next = NEXT[p.status];
  return (
    <Link className={cn('k-ptile', sm && 'k-ptile--sm')} href={homeHref(p)} data-state={state} data-enter="" style={{ '--k-i': i } as CSSProperties}>
      <span className="k-ptile__frame" data-cinder-perch={perch ? '' : undefined}>
        {state === 'building' && <span className="k-ptile__glow" aria-hidden="true" />}
        {state === 'live' && p.thumb ? <Shot src={p.thumb}>{mini}</Shot> : mini}
      </span>
      <span className="k-ptile__foot">
        {sm ? (
          <span className="k-ptile__title">
            <span className="k-ptile__name" data-trunc>{p.name}</span>{site}
            <span className="k-ptile__aside" {...tip(edited(p.updatedAt))}><span className="k-num">{since(p.updatedAt)}</span> ago</span>
          </span>
        ) : (
          <>
            <span className="k-ptile__title"><span className="k-ptile__name" data-trunc>{p.name}</span>{site}</span>
            <span className="k-ptile__meta">
              <Badge p={p} detail={detail} meta={meta} />
              {next ? <span className="k-ptile__next">{next}<Icon name="arrow-right" /></span>
                : total ? <span className="k-ptile__aside"><span className="k-num">{built}</span> of <span className="k-num">{total}</span> pages</span> : null}
            </span>
          </>
        )}
        <span className="k-ptile__tech">{p.slug} · {techOf(p)}</span>
      </span>
    </Link>
  );
}

/** Technical's line: the brief's version, the plan's or the build's number, or the preview's port. */
function techOf(p: Project) {
  if (p.status === 'DRAFTING' || p.status === 'READY') return `brief v${p.briefVersion}`;
  if (p.status === 'LIVE' || p.status === 'STOPPED') {
    const host = p.preview?.webUrl.replace(/^\w+:\/\//, '').split('/')[0] ?? '', port = host.split(':')[1];
    return port ? `:${port}` : host;
  }
  return p.lastBuild && (p.status === 'BUILDING' || p.status === 'FAILED') ? `build ${p.lastBuild.number}` : `spec ${p.spec?.number ?? 1}`;
}
