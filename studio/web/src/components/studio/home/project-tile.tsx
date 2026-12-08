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
 * A tile makes no request of its own but its pictures: it draws nothing, loads its fonts and its page pictures only once it is near the
 * screen, and the lead (the building project, else the newest) follows its build's stream and ticks its clock. One malformed picture can't blank Home: it is the sketch.
 * The tile answers the hand (use-tile-hand.ts): it leans, presses in, shows the project's other pages as the pointer crosses it (a built app's
 * own pictures where Studio has them, else the pages of the drawn picture) and can be carried to Gather or the archive tray. What a build is writing
 * lands one page at a time, with a white-hot line where it is being written (tile.css). A tile under the pointer is held as it was by the list (project-list.tsx) until the pointer goes.
 */
import Link from 'next/link';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { MapLook, MapNode, TilePicture } from 'studio-shared';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { fitMini, PageMini, useGoogleFonts, type MiniCtx, type MiniPart } from '@/components/studio/build/page-sketch';
import { BuildRun, partsOf } from '@/components/studio/thread/build-run';
import { useTicks } from '@/components/studio/thread/runs';
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import { credentials, srcUrl, subscribeJob } from '@/lib/studio/api';
import { useDetail, type Detail } from '@/lib/studio/detail';
import { homeHref, statusWords } from '@/lib/studio/views';
import { cn } from '@/lib/utils';
import { hoverTile, landingOf, pinnedProject } from './carry';
import { fitKilnPage, useResize, useSeen } from './measure';
import { TileMenu, useProjectActions } from './tile-menu';
import { brokenPicture, decoded, knownPicture, tagOf, walkOf, type Walk, type WalkPage } from './tile-pages';
import { useTileHand } from './use-tile-hand';

export type TileState = 'drafting' | 'planned' | 'building' | 'live' | 'failed' | 'archived';
const STATE: Record<ProjectStatus, TileState> = {
  EXPLORING: 'building', EXPLORE_FAILED: 'failed',
  DRAFTING: 'drafting', READY: 'drafting', SPECCING: 'building', SPEC_READY: 'planned', SPEC_FAILED: 'failed',   // READY: approved, and no job yet: nothing is being made
  BUILDING: 'building', LIVE: 'live', STOPPED: 'live', FAILED: 'failed', ARCHIVED: 'archived',
};
export const tileState = (p: Project): TileState => STATE[p.status] ?? 'drafting';   // a status this Studio doesn't know sits with the drafts

/** The one thing to do next (a verb and an object); building has none, it says how far it is. */
const NEXT: Partial<Record<ProjectStatus, string>> = { DRAFTING: 'Continue', SPEC_READY: 'Review the plan', SPEC_FAILED: 'Fix it', FAILED: 'Fix it', EXPLORE_FAILED: 'Fix it' };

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

/** home-tiles.js `northfield()`: the dashed sketch, its title the project's name (or the page's) and its blocks the pages named so far. */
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

/** The page, drawn and scaled to the tile (a new page is a new Page: its key is its node). `kind`: on sheets, in the kiln, or the page made. `land`: it is the next page of a build, and arrives. */
function Page({ node, parts, ctx, style, kind, lead, land }: { node: MapNode; parts: MiniPart[]; ctx: MiniCtx; style?: CSSProperties; kind: 'sheet' | 'kiln' | 'made'; lead: boolean; land: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useResize(ref, lead ? fitLead : fitTile);
  return (
    <span ref={ref} className={cn('s-home-pg', `s-home-pg--${kind}`, land && 's-home-pg--land')} style={style} data-look={style && kind !== 'kiln' ? '' : undefined}>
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
 * A page of the project, drawn from the plan in the app's look (while the lead builds, the page being written). `made`: the page was
 * built (live, or the last version of a failed build). A picture that doesn't hold a page to draw throws, and the guard draws the sketch.
 */
function PageTile({ name, pic, node, state, run, made, walking, lead }: { name: string; pic: Extract<TilePicture, { kind: 'page' }>; node: MapNode; state: TileState; run: BuildRun | null; made: boolean; walking: boolean; lead: boolean }) {
  const [detail] = useDetail();
  const { map, me, email } = pic;
  useGoogleFonts([map.look?.head, map.look?.body]);   // the app's type, only where its page is drawn and seen (a tile draws nothing before it is near the screen)
  const ctx = useMemo((): MiniCtx => ({ app: name, data: map, me, email, tech: detail === 'technical' }), [name, map, me, email, detail]);
  const [first] = useState(node.id);
  const n = 1 + node.secs.length, all = (b: MiniPart) => Array.from({ length: n }, () => b);
  const parts = state === 'building' ? (run ? partsOf(run.pages.find((x) => x.id === node.id), n) : all('raw')) : all(made ? 'in' : 'plan');
  const style = lookStyle(map.look);
  return (
    <span className="k-ptile__mini" aria-hidden="true">
      {state === 'planned' && <><i className="s-home-sheet" style={style} /><i className="s-home-sheet" style={style} /></>}
      <Page key={node.id} node={node} parts={parts} ctx={ctx} style={style} kind={state === 'planned' ? 'sheet' : state === 'building' ? 'kiln' : 'made'} lead={lead} land={state === 'building' && !walking && node.id !== first} />
    </span>
  );
}

/** A page's real picture; the drawn page until it loads, or if it won't. */
function Shot({ src, children }: { src: string; children: React.ReactNode }) {
  const [broken, setBroken] = useState(false);
  if (broken || knownPicture(src) === 'bad') return children;
  // eslint-disable-next-line @next/next/no-img-element -- a session-cookie image from the API, not a static asset
  return <span className="k-ptile__mini" aria-hidden="true"><img className="s-home-shot" src={src} crossOrigin={credentials(src)} alt="" decoding="async" draggable={false} onError={() => { brokenPicture(src); setBroken(true); }} /></span>;
}

/** Throws what was wrong with the picture, inside the guard: the sketch is drawn, and React says why. */
function Boom({ why }: { why: Error }): never { throw why; }

/**
 * The page the picture shows: the project's picture from the list for `pg`. It is drawn inside a guard: a picture that won't draw (a
 * malformed payload) shows the sketch, and the guard tries again with the next picture (`rev` counts them: the list keeps the picture
 * it had while it did not change).
 */
function Mini({ p, state, run, made, pg, first, walking, lead, broken }: { p: Project; state: TileState; run: BuildRun | null; made: boolean; pg: WalkPage; first: boolean; walking: boolean; lead: boolean; broken?: Error }) {
  const pic = p.picture, rev = useRevision(pic);
  const sketch = pic?.kind === 'sketch' && first;
  const drawn = pg.node && pic?.kind === 'page'
    ? <PageTile name={p.name} pic={pic} node={pg.node} state={state} run={run} made={made} walking={walking} lead={lead} />
    : <Sketch name={sketch ? p.name : pg.name} pages={sketch ? pic.pages : []} />;
  return (
    <ErrorBoundary key={rev} fallback={<Sketch name={p.name} pages={[]} />}>
      {broken && <Boom why={broken} />}
      {pg.url ? <Shot src={srcUrl(pg.url)}>{drawn}</Shot> : drawn}
    </ErrorBoundary>
  );
}

/**
 * Which page is drawn: the one wanted, once it can be drawn at once. A real picture is decoded first and the page that is shown stays until then
 * (the cover is never a blank, nor a half-loaded picture); a page with no picture, or one known to load or not, is shown at once.
 */
function useShown(walk: Walk, want: number, seen: boolean) {
  const urlOf = (i: number) => { const u = walk.pages[i]?.url; return u ? srcUrl(u) : null; };
  const url = urlOf(want), now = !url || knownPicture(url) !== undefined;
  const [shown, setShown] = useState(want);
  if (now && shown !== want) setShown(want);
  useEffect(() => {
    if (!seen || !url || now) return;   // (a tile that is not near the screen asks for no picture)
    let off = false;
    void decoded(url).then(() => { if (!off) setShown(want); });
    return () => { off = true; };
  }, [seen, url, now, want]);
  return Math.min(now ? want : shown, walk.pages.length - 1);
}

/* ---------------- the tile ---------------- */
/**
 * `sm`: the shelf's small tile (name and when); `lead`: the bench's lead (its build streams, its clock ticks); `i`: its place in the page's arrival.
 * The tile is held by use-tile-hand.ts (lean, press, the walk through its pages, carrying) and has a menu (tile-menu.tsx): see them for what the hand does.
 */
export function ProjectTile({ p, i, sm, lead = false }: { p: Project; i: number; sm?: boolean; lead?: boolean }) {
  const [detail] = useDetail();
  const root = useRef<HTMLElement | null>(null);   // the list item that holds the tile and its menu: it is what is carried
  const frame = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const hint = useId();
  const [at, setAt] = useState<number | null>(null);   // the page the pointer or the arrow keys walked to; null: the cover
  const [byKey, setByKey] = useState(false);
  const [enter] = useState(() => !landingOf(p.slug));   // a tile that was in the air and is home again does not arrive a second time
  const seen = useSeen(frame, '300px');
  const state = tileState(p);
  const run = useTileBuild(p, lead, seen);
  const clock = p.status === 'BUILDING' ? p.lastBuild?.startedAt : null;   // the build's clock (a plan being written has none)
  useEverySecond(lead && !!clock);
  const writing = run?.current;   // the page being written
  const walk = useMemo(() => walkOf(p, writing), [p, writing]);
  const n = walk.pages.length, page = at === null ? walk.cover : Math.min(at, n - 1);
  const shown = useShown(walk, page, seen);
  const actions = useProjectActions(p);
  useLayoutEffect(() => { root.current = frame.current?.closest('li') ?? null; }, []);
  useEffect(() => () => { if (pinnedProject()?.slug === p.slug) hoverTile(null); }, [p.slug]);   // a tile that goes (its page is left) does not keep the list from changing
  useTileHand(root, {
    slug: p.slug, name: p.name, frame, lean: lead ? 3.5 : 6,
    walk: { pic: frame, n, at, cover: walk.cover, step: (k, key) => { setAt(k); setByKey(key); root.current?.toggleAttribute('data-by-key', key); } },
    drop: (where) => (where === 'tray' ? actions.archive(true) : where === 'gather' ? actions.ask() : undefined),
    menu: () => menu.current?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })),   // as a click with a pointer: the menu grows from its button
    hover: (on) => hoverTile(on ? p : null),
  });
  const made = state === 'live' || (state === 'failed' && !!p.lastBuild);
  const site = p.kind === 'SITE' && <span className="k-ptile__kind" role="img" aria-label="Website" {...tip('Website')}><Icon name="globe" size="sm" /></span>;
  const meta = p.status === 'DRAFTING' ? `${p.coverage}%` : p.status === 'BUILDING' && clock ? since(clock) : null;
  const total = run?.pages.length ?? 0, built = run?.pages.filter((x) => x.show === 'built').length ?? 0;
  const next = NEXT[p.status];
  return (
    <>
      <Link className={cn('k-ptile s-tile__link', sm && 'k-ptile--sm')} href={homeHref(p)} draggable={false} data-state={state} data-enter={enter ? '' : undefined} aria-describedby={n > 1 ? hint : undefined} style={{ '--k-i': i } as CSSProperties}>
        <span ref={frame} className="k-ptile__frame s-tile__frame">
          {state === 'building' && <span className="k-ptile__glow" aria-hidden="true" />}
          {seen ? <Mini p={p} state={state} run={run} made={made} pg={walk.pages[shown]} first={shown === 0} walking={at !== null} lead={lead} broken={walk.broken} /> : <span className="k-ptile__mini" aria-hidden="true" />}
          {n > 1 && (
            <>
              <span className="s-tile__idx" aria-hidden="true" style={{ '--n': n, '--at': page } as CSSProperties}>{walk.pages.map((x, k) => <i key={`${k}:${x.id}`} />)}<b /></span>
              <span className="s-tile__tag" aria-hidden="true">{tagOf(walk, page)}</span>
            </>
          )}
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
      <TileMenu p={p} actions={actions} trigger={menu} />
      {n > 1 && <span id={hint} className="k-sr">The left and right arrow keys look through its pages.</span>}
      <span className="k-sr" role="status">{byKey && at !== null ? tagOf(walk, page) : ''}</span>
    </>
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
