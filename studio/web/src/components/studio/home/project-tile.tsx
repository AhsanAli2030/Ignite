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
 * What a tile draws comes with the project list (`picture`, studio-shared `tilePicture`): the sketch's page names, or the page
 * the project opens on with the map pieces it needs (every page while it is built, so the lead can draw the one being written).
 * A tile makes no request of its own. It loads its fonts and, for the lead (the building project, else the newest), follows its
 * build's stream and ticks its clock, once it has come on screen. One malformed picture can't blank Home: it is the sketch.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { MapLook, MapNode, TilePicture } from 'studio-shared';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { fitMini, PageMini, useGoogleFonts, type MiniCtx, type MiniPart } from '@/components/studio/build/page-sketch';
import { BuildRun, partsOf } from '@/components/studio/thread/build-run';
import { useTicks } from '@/components/studio/thread/runs';
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import { srcUrl, subscribeJob } from '@/lib/studio/api';
import { useDetail, type Detail } from '@/lib/studio/detail';
import { homeHref, statusWords } from '@/lib/studio/views';
import { cn } from '@/lib/utils';
import { fitKilnPage, useResize, useSeen } from './measure';

export type TileState = 'drafting' | 'planned' | 'building' | 'live' | 'failed' | 'archived';
const STATE: Record<ProjectStatus, TileState> = {
  DRAFTING: 'drafting', READY: 'drafting', SPECCING: 'building', SPEC_READY: 'planned', SPEC_FAILED: 'failed',
  BUILDING: 'building', LIVE: 'live', STOPPED: 'live', FAILED: 'failed', ARCHIVED: 'archived',
};
export const tileState = (p: Project): TileState => STATE[p.status] ?? 'drafting';   // a status this Studio doesn't know sits with the drafts

/** The one thing to do next (a verb and an object); building has none, it says how far it is. */
const NEXT: Partial<Record<ProjectStatus, string>> = { DRAFTING: 'Continue', READY: 'Continue', SPEC_READY: 'Review the plan', SPEC_FAILED: 'Fix it', FAILED: 'Fix it' };

/**
 * How a tile lays its page out. The lead's wide window gets a wider page at the Build map's scale, not bigger type. A one-column
 * tile lays it out narrow (176px, which gives the type the share of the width that home-tiles.css gives a 640px page with a 40px
 * title: readable at 225px) and 200px tall, and its window crops below.
 */
const LEAD_SCALE = 1;
const TILE_DW = 176, TILE_H = 200, TILE_SCALE = 1.5;
const fitLead = (el: HTMLElement) => fitMini(el, LEAD_SCALE);
const fitTile = (el: HTMLElement) => fitMini(el, TILE_SCALE, { dw: TILE_DW, h: TILE_H });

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
/** The lead app's build, followed from its events with the BuildRun the Build view tells (its id comes with the list). */
function useTileBuild(p: Project, lead: boolean, seen: boolean) {
  const id = lead && seen && p.kind === 'APP' && p.status === 'BUILDING' ? p.lastBuild?.id : undefined;   // one stream on Home; a website's build streams site pages (Task 14)
  const run = useMemo(() => (id ? new BuildRun(id, p.name) : null), [id, p.name]);
  useEffect(() => {
    if (!run) return;
    const off = subscribeJob(run.id, (e) => run.push(e, true));
    return () => { off(); run.dispose(); };
  }, [run]);
  useTicks(run);
  return run;
}

/* ---------------- the miniature ---------------- */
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
      <div className="k-ptile__page k-ptile__page--drawn s-home-m s-home-m--sketch" style={{ '--k-dw': '640px' } as CSSProperties}>
        <div className="m-nav"><b /><i /><i /><i /><i /></div>
        <div className="m-hero"><span data-trunc>{name}</span><i style={{ width: '44%' }} /><i style={{ width: '28%' }} /></div>
        <div className="m-row">{[0, 1, 2].map(block)}</div>
        <div className="m-row">{[3, 4].map(block)}</div>
      </div>
    </span>
  );
}

/** The page, drawn and scaled to the tile (a new page is a new Page: its key is its node). `kind`: on sheets, in the kiln, or the page made. */
function Page({ node, parts, ctx, style, kind, lead }: { node: MapNode; parts: MiniPart[]; ctx: MiniCtx; style?: CSSProperties; kind: 'sheet' | 'kiln' | 'made'; lead: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useResize(ref, lead ? fitLead : fitTile);
  return (
    <span ref={ref} className={`s-home-pg s-home-pg--${kind}`} style={style} data-look={style && kind !== 'kiln' ? '' : undefined}>
      <PageMini node={node} parts={parts} ctx={ctx} />
    </span>
  );
}

/** Counts how many times `value` was replaced by another (by identity): the list returns the same picture while it did not change. */
function useRevision(value: unknown) {
  const [seen, setSeen] = useState({ value, n: 0 });
  if (seen.value !== value) setSeen({ value, n: seen.n + 1 });
  return seen.n;
}

/**
 * The page the project opens on (while the lead builds, the page Studio is writing), in the app's look. `made`: the page was
 * built (live, or the last version of a failed build). A picture that doesn't hold a page to draw throws, and the guard draws the sketch.
 */
function PageTile({ name, pic, state, run, made, seen, lead }: { name: string; pic: Extract<TilePicture, { kind: 'page' }>; state: TileState; run: BuildRun | null; made: boolean; seen: boolean; lead: boolean }) {
  const [detail] = useDetail();
  const { map, me, email } = pic;
  const node = (run?.current && map.nodes.find((n) => n.id === run.current)) || map.nodes.find((n) => n.id === pic.node);
  useGoogleFonts(seen && node ? [map.look?.head, map.look?.body] : []);   // the app's type, only where its page is drawn and seen
  const ctx = useMemo((): MiniCtx => ({ app: name, data: map, me, email, tech: detail === 'technical' }), [name, map, me, email, detail]);
  if (!node) throw new Error(`The picture's page "${pic.node}" is not in its map`);
  const n = 1 + node.secs.length, all = (b: MiniPart) => Array.from({ length: n }, () => b);
  const parts = state === 'building' ? (run ? partsOf(run.pages.find((x) => x.id === node.id), n) : all('raw')) : all(made ? 'in' : 'plan');
  const style = lookStyle(map.look);
  return (
    <span className="k-ptile__mini" aria-hidden="true">
      {state === 'planned' && <><i className="s-home-sheet" style={style} /><i className="s-home-sheet" style={style} /></>}
      <Page key={node.id} node={node} parts={parts} ctx={ctx} style={style} kind={state === 'planned' ? 'sheet' : state === 'building' ? 'kiln' : 'made'} lead={lead} />
    </span>
  );
}

/**
 * The miniature: the project's picture from the list, the sketch when it has none. It is drawn inside a guard: a picture that
 * won't draw (a malformed payload) shows the sketch, and the guard tries again with the next picture (`rev` counts them: the
 * list keeps the picture it had while it did not change).
 */
function Mini({ p, state, run, made, seen, lead }: { p: Project; state: TileState; run: BuildRun | null; made: boolean; seen: boolean; lead: boolean }) {
  const pic = p.picture, rev = useRevision(pic);
  return (
    <ErrorBoundary key={rev} fallback={<Sketch name={p.name} pages={[]} />}>
      {pic?.kind === 'sketch' ? <Sketch name={p.name} pages={pic.pages} />
        : pic ? <PageTile name={p.name} pic={pic} state={state} run={run} made={made} seen={seen} lead={lead} />
        : <Sketch name={p.name} pages={[]} />}
    </ErrorBoundary>
  );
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
  const run = useTileBuild(p, lead, seen);
  const clock = p.status === 'BUILDING' ? p.lastBuild?.startedAt : null;   // the build's clock (a plan being written has none)
  useEverySecond(lead && !!clock);
  const made = state === 'live' || (state === 'failed' && !!p.lastBuild);
  const mini = <Mini p={p} state={state} run={run} made={made} seen={seen} lead={lead} />;
  const site = p.kind === 'SITE' && <span className="k-ptile__kind" role="img" aria-label="Website" {...tip('Website')}><Icon name="globe" size="sm" /></span>;
  const meta = p.status === 'DRAFTING' ? `${p.coverage}%` : state === 'building' && clock ? since(clock) : null;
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
