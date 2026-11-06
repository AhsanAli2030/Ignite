'use client';

/**
 * Kiln ProjectTile (components/ProjectTile): a project on Home as a miniature of itself. The picture tells where it stands;
 * the whole tile opens it where `homeHref` says. The miniature is the page the project opens on, drawn as the Build map draws
 * a page (page-sketch.tsx PageMini) in the app's own look and type:
 *   drafting  home-tiles.js's dashed sketch in Kiln's neutrals: only what the interview has settled is written (the name, the pages named so far)
 *   planned   the plan's page on sheets, its parts outlined in the app's palette, nothing written yet
 *   building  the page Studio is writing on the kiln's stage: made parts in the app's colours, the hot one ember, the rest dashed
 *   live      the page made (or the app's screenshot when Studio has one)
 *   failed    the last version that was made, untouched (the sketch when nothing was); Kiln draws the danger edge
 * A tile loads what it draws once it comes on screen; only the lead (the building project, else the newest) follows its build's
 * stream and ticks its clock. One malformed brief or plan can't blank Home: that picture is the sketch until its data is good.
 */
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Brief, SiteBrief } from 'studio-shared';
import { ErrorBoundary } from '@/components/common';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { fitMini, miniCtx, PageMini, useGoogleFonts, type MiniCtx, type MiniPart } from '@/components/studio/build/page-sketch';
import type { MapData, MapLook, MapNode } from '@/components/studio/map/types';
import { BuildRun, partsOf } from '@/components/studio/thread/build-run';
import { useTicks } from '@/components/studio/thread/runs';
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import type { SiteView } from '@/lib/mock/studio/site/schemas';
import { keys, siteKeys, srcUrl, subscribeJob, useBrief, useJobs, useSite, useSiteBrief, useSpecModel, type SpecModelView } from '@/lib/studio/api';
import { useDetail, type Detail } from '@/lib/studio/detail';
import { mapFromBrief } from '@/lib/studio/map/from-brief';
import { mapFromPlan } from '@/lib/studio/map/from-plan';
import { lookFromSite, mapFromSite } from '@/lib/studio/map/from-site';
import { homeHref, statusWords } from '@/lib/studio/views';
import { cn } from '@/lib/utils';
import { fitKilnPage, useResize, useSeen } from './measure';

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

/** Draws again each second while `on` (the lead's build clock); the time is read as it draws, so it is never a stale one. */
function useEverySecond(on: boolean) {
  const [, setTicks] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setTicks((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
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
/** A building project's job (polled); the lead app's build also followed from its events, with the BuildRun the Build view tells. */
function useTileBuild(p: Project, lead: boolean, seen: boolean) {
  const on = p.status === 'BUILDING' && seen;
  const { data: jobs } = useJobs(p.slug, on);
  const job = on ? jobs?.find((j) => j.kind === 'BUILD' && (j.status === 'RUNNING' || j.status === 'QUEUED')) ?? null : null;
  const id = lead && p.kind === 'APP' ? job?.id : undefined;   // one stream on Home; a website's build streams site pages (Task 14)
  const run = useMemo(() => (id ? new BuildRun(id, p.name) : null), [id, p.name]);
  useEffect(() => {
    if (!run) return;
    const off = subscribeJob(run.id, (e) => run.push(e, true));
    return () => { off(); run.dispose(); };
  }, [run]);
  useTicks(run);
  return { run, job };
}

/** What a tile draws is fetched again when its project changed: a status, a brief version, the brief's coverage. */
function useFresh(p: Project) {
  const qc = useQueryClient();
  const mark = `${p.status} ${p.briefVersion} ${p.coverage}`, last = useRef(mark);
  useEffect(() => {
    if (last.current === mark) return;
    last.current = mark;
    for (const k of [keys.brief(p.slug), keys.spec(p.slug), siteKeys.site(p.slug)]) void qc.invalidateQueries({ queryKey: k });
  }, [mark, p.slug, qc]);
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

/** home-tiles.js `northfield()`: the dashed sketch, its title the project's name and its blocks the pages named so far. */
function Sketch({ name, pages }: { name: string; pages: string[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  useResize(ref, fitKilnPage);
  const block = (k: number) => <p key={k}>{pages[k] && <span data-trunc>{pages[k]}</span>}</p>;
  return (
    <span ref={ref} className="k-ptile__mini" aria-hidden="true">
      <div className="k-ptile__page s-home-m s-home-m--sketch" style={{ '--k-dw': '640px' } as CSSProperties}>
        <div className="m-nav"><b /><i /><i /><i /><i /></div>
        <div className="m-hero"><span data-trunc>{name}</span><i style={{ width: '44%' }} /><i style={{ width: '28%' }} /></div>
        <div className="m-row">{[0, 1, 2].map(block)}</div>
        <div className="m-row">{[3, 4].map(block)}</div>
      </div>
    </span>
  );
}

/** The page, drawn and scaled to the tile (a new page is a new Page: its key is its node). `kind`: on sheets, in the kiln, or the page made. */
function Page({ node, parts, ctx, style, kind }: { node: MapNode; parts: MiniPart[]; ctx: MiniCtx; style?: CSSProperties; kind: 'sheet' | 'kiln' | 'made' }) {
  const ref = useRef<HTMLSpanElement>(null);
  useResize(ref, fitPage);
  return (
    <span ref={ref} className={`s-home-pg s-home-pg--${kind}`} style={style} data-look={style && kind !== 'kiln' ? '' : undefined}>
      <PageMini node={node} parts={parts} ctx={ctx} />
    </span>
  );
}
const fitPage = (el: HTMLElement) => fitMini(el, MAX_SCALE);

type Demo = NonNullable<SpecModelView>['seed']['demo'];

/**
 * The miniature: the page the project opens on (while the lead builds, the page Studio is writing), in the app's look; the
 * sketch until there is a plan (or a made page). `made`: the page was built (live, or the last version of a failed build).
 */
function Mini({ name, data, state, run, made, demo }: { name: string; data: MapData; state: TileState; run: BuildRun | null; made: boolean; demo?: Demo }) {
  const [detail] = useDetail();
  const node = (run?.current && data.nodes.find((n) => n.id === run.current)) || landing(data);
  const drawn = !!node && (state === 'planned' || state === 'building' || made);
  useGoogleFonts(drawn ? [data.look?.head, data.look?.body] : []);   // the app's type, only where its page is drawn
  const ctx = useMemo(() => miniCtx(name, data, demo, detail === 'technical'), [name, data, demo, detail]);
  if (!node || !drawn) return <Sketch name={name} pages={data.nodes.filter((x) => !x.gate).map((x) => x.name)} />;
  const n = 1 + node.secs.length, all = (b: MiniPart) => Array.from({ length: n }, () => b);
  const parts = state === 'building' ? (run ? partsOf(run.pages.find((x) => x.id === node.id), n) : all('raw')) : all(made ? 'in' : 'raw');
  const style = lookStyle(data.look);
  return (
    <span className="k-ptile__mini" aria-hidden="true">
      {state === 'planned' && <><i className="s-home-sheet" style={style} /><i className="s-home-sheet" style={style} /></>}
      <Page key={node.id} node={node} parts={parts} ctx={ctx} style={style} kind={state === 'planned' ? 'sheet' : state === 'building' ? 'kiln' : 'made'} />
    </span>
  );
}

const Empty = () => <span className="k-ptile__mini" aria-hidden="true" />;

/**
 * A picture is mapped and drawn inside a guard: a brief or a plan that won't draw (a malformed payload) shows the sketch, and the
 * guard tries again with the next data (`at`: the brief's version and when each source last arrived).
 */
function Guard({ name, at, children }: { name: string; at: string; children: React.ReactNode }) {
  return <ErrorBoundary key={at} fallback={<Sketch name={name} pages={[]} />}>{children}</ErrorBoundary>;
}

type Drawn = { name: string; state: TileState; made: boolean };

function AppMini({ p, state, run, made, seen }: { p: Project; state: TileState; run: BuildRun | null; made: boolean; seen: boolean }) {
  const { data: brief, dataUpdatedAt: briefAt } = useBrief(p.slug, undefined, seen);
  const { data: model, dataUpdatedAt: modelAt } = useSpecModel(p.slug, seen && state !== 'drafting');
  if (!brief) return <Empty />;
  return <Guard name={p.name} at={`${brief.version} ${briefAt} ${modelAt}`}><AppPicture name={p.name} brief={brief.data} model={model} state={state} run={run} made={made} /></Guard>;
}
function AppPicture({ name, brief, model, state, run, made }: Drawn & { brief: Brief; model: SpecModelView | undefined; run: BuildRun | null }) {
  const data = useMemo(() => (model?.screens ? mapFromPlan(brief, model.screens, model, { seed: { counts: model.seed.counts, sample: model.seed.sample }, look: model.look ?? undefined }) : mapFromBrief(brief)), [brief, model]);
  return <Mini name={name} data={data} state={state} run={run} made={made} demo={model?.seed.demo} />;
}

function SiteMini({ p, state, made, seen }: { p: Project; state: TileState; made: boolean; seen: boolean }) {
  const { data: brief, dataUpdatedAt: briefAt } = useSiteBrief(p.slug, undefined, seen);
  const { data: site, dataUpdatedAt: siteAt } = useSite(p.slug, false, seen && state !== 'drafting');
  if (!brief) return <Empty />;
  return <Guard name={p.name} at={`${brief.version} ${briefAt} ${siteAt}`}><SitePicture name={p.name} brief={brief.data} site={site} state={state} made={made} /></Guard>;
}
function SitePicture({ name, brief, site, state, made }: Drawn & { brief: SiteBrief; site: SiteView | undefined }) {
  const data = useMemo(() => mapFromSite(brief, site?.plan ?? null, site?.look ? lookFromSite(site.look) : undefined), [brief, site]);
  return <Mini name={name} data={data} state={state} run={null} made={made} />;
}

/** A live app's screenshot when Studio has one; the drawn page until then, or if it won't load. */
function Shot({ src, children }: { src: string; children: React.ReactNode }) {
  const [broken, setBroken] = useState(false);
  if (broken) return children;
  // eslint-disable-next-line @next/next/no-img-element -- a session-cookie image from the API, not a static asset
  return <span className="k-ptile__mini" aria-hidden="true"><img className="s-home-shot" src={srcUrl(src)} alt="" loading="lazy" onError={() => setBroken(true)} /></span>;
}

/* ---------------- the tile ---------------- */
/** `sm`: the shelf's small tile (name and when); `lead`: the bench's lead (its build streams, its clock ticks); `i`: its place in the page's arrival. */
export function ProjectTile({ p, i, sm, lead = false }: { p: Project; i: number; sm?: boolean; lead?: boolean }) {
  const [detail] = useDetail();
  const frame = useRef<HTMLSpanElement>(null);
  const seen = useSeen(frame);
  const state = tileState(p);
  const { run, job } = useTileBuild(p, lead, seen);
  useEverySecond(lead && !!job?.startedAt);
  useFresh(p);
  const made = state === 'live' || (state === 'failed' && !!p.lastBuild);
  const mini = p.kind === 'SITE' ? <SiteMini p={p} state={state} made={made} seen={seen} /> : <AppMini p={p} state={state} run={run} made={made} seen={seen} />;
  const site = p.kind === 'SITE' && <span className="k-ptile__kind" role="img" aria-label="Website" {...tip('Website')}><Icon name="globe" size="sm" /></span>;
  const meta = p.status === 'DRAFTING' ? `${p.coverage}%` : state === 'building' && job?.startedAt ? since(job.startedAt) : null;
  const total = run?.pages.length ?? 0, built = run?.pages.filter((x) => x.show === 'built').length ?? 0;
  const next = NEXT[p.status];
  return (
    <Link className={cn('k-ptile', sm && 'k-ptile--sm')} href={homeHref(p)} data-state={state} data-enter="" style={{ '--k-i': i } as CSSProperties}>
      <span ref={frame} className="k-ptile__frame">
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
