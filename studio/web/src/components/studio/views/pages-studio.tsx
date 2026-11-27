'use client';

/**
 * The Pages Studio (plan "a full-screen Build stage" §4, §5): once an app's build has made its database, demo data and look on the canvas, the stage
 * crossfades into a view of its own where the site map's pages are made (`AppStage` swaps it in for the canvas; the head's Database, Schema, Demo data and
 * Look go back to the canvas, Site map, Pages and Launch come back here).
 *
 * Two parts. The board (left): the site map as areas (the public site, each role's area or console), each with its people's chips and a ring of how many of
 * its pages are ready, its pages as page cards (theater/page-card.tsx, 2026-11-26 cards plan §1): a small browser window of each page, its title, address
 * and where it is (planned, mapping, writing, checking, fixing, ready, live), what it is (its kind, its model, who it is for), and on its screen the best
 * there is of it — what will be on it (its kind and its one line, then its sections as they are mapped), the writer's draft filling in, then the page as
 * written at once and its picture from the running app the moment it arrives. Cards pop in as the planner drafts the site map and settle when mapped; each
 * area has a card for its header and footer, which a writer makes first. Over the board stands the crew (characters/crew-layer.tsx): a character for every
 * agent at work, on the card of the page it works on, its words over it (the room over a row opens only while one stands there). The board keeps the
 * busiest cards in view, unless the person scrolled it (it waits 8 s).
 * On the film's one clock (2026-11-26 film plan §A; the schedule's `intro`): the stage comes here once the site map has something to show (until then it
 * holds the canvas's last scene); the board is revealed as the site map landed (its areas' frames draw in, then its tiles one after another in reading order,
 * each Drafted, then where it was), then what the build did meanwhile plays on it in fast motion until it meets the build (the theater's `studio`, schedule.ts
 * `presentAt`, "Catching up · 2×" over the board while it does): each page mapped with its mapper standing on it, written with its writer on it, checked,
 * fixed with a fixer on it, ready, in the order they really were. The crew comes out of the person's character in waves (the first is the burst: it winds up,
 * throws each one out, nearest first, and is delighted after the last); each one's words come in as it lands, and its page gives under it and says what
 * it is now; the pages that turned ready together turn ready one after another, each card lighting up as it does (and turning to its picture as it comes
 * Live), its writer cheering as it goes.
 * Beside it, the live window (live-window.tsx, lane C3): the real app, running, at the page that most recently became live; a press on a live card shows
 * that page there. Under the window, what is happening now in plain words. The person's own character watches from the window's top edge.
 * When a build stops or fails: its card at the top of the board (build-end.tsx). A build that is ready shows no card: the app is live beside the board.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { DesignTokens, ScreenPage, ScreensPlan, Sketch } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import type { BuildPage } from '@/components/studio/build/build-state';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { CrewLayer, crewAnchor } from '@/components/studio/characters/crew-layer';
import { LaunchSteps } from '@/components/studio/theater/hud';
import { PageCard, type CardPhase, type PageCardTile } from '@/components/studio/theater/page-card';
import { STOPPED, cardState, human, plainTitle, routine } from '@/components/studio/theater/pages';
import { followWork, workOver } from '@/components/studio/workspace/follow-work';
import type { CinderApi } from '@/hooks/use-cinder';
import type { Project } from '@/lib/mock/studio/schemas';
import type { Detail } from '@/lib/studio/detail';
import type { Track } from '@/lib/studio/theater/agents';
import { roleBook, roleVars, rolesIn, toneOf, type RoleBook } from '@/lib/studio/theater/roles';
import { crewAt, crewExit, type CrewMember } from '@/lib/studio/theater/crew';
import { designOf } from '@/lib/studio/theater/reveal';
import { TILE_DRAFT, areaAt, tileAt } from '@/lib/studio/theater/schedule';
import type { Intro, SceneKey } from '@/lib/studio/theater/types';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import type { Theater } from '@/lib/studio/theater/use-theater';
import { draftedPages } from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { SHOW_PAGE, type BuildStage } from './build-canvas';
import { BuildEnd } from './build-end';
import { filmState, type HeadState } from './build-header';
import { DemoLogins } from './demo-logins';
import { LiveWindow, useLiveWindow, type LiveWindowState, type WindowShows } from './live-window';
import { StageSwap, useStageSwap } from './stage-swap';
import './pages-studio.css';
import { reducedMotion } from '@/lib/reduced-motion';

/* ---------- when the stage is the Pages Studio ---------- */

/** The head's steps that are the Pages Studio's (the others are the canvas's). */
export const STUDIO_SCENES: ReadonlySet<string> = new Set<SceneKey>(['sitemap', 'pages', 'launch']);

/** The pages the board would draw at the theater's clock: the plan's site map, else the planner's draft, else the build's own. */
const pagesIn = (th: Theater) => th.spec.screens?.pages.length || draftedPages(th.ev.drafts.screens).length || (th.build?.pages.length ?? 0);

/**
 * Whether the build's place now is the Pages Studio: the Approve run's once its database, demo data and look have played and the site map takes the
 * stage with something to show (it landed, or the planner has drafted a few of its pages: until then the stage holds the canvas's last scene, never an empty
 * board; director.ts `Frame.hold`), not the planner's early draft while the database still plays; any other run's once its pages are written (a change to
 * the plan is shown on the canvas first); the launch, and a build that has ended, once there are pages to show. Before its events are read, a finished build
 * opens here.
 */
export function studioOf(stage: BuildStage, state: HeadState): boolean {
  const th = stage.th;
  if (!th) return state === 'done' && !stage.watch;   // (a replay opens on its first scene, the canvas's)
  const { scene } = th.frame;
  if (scene === 'sitemap') return stage.oneRun && th.t >= th.schedule.performedEnd && !th.frame.hold;
  return (scene === 'pages' || scene === 'launch') && pagesIn(th) > 0;
}

/**
 * How the turn stands as the stage shows it: the head's state live (a build that has passed is being made until the film reaches its end card: it may lag
 * the build); a replay's own moment (its end only once the replay reaches it), so a build watched again is a build being made until then.
 */
export function stateAt(stage: BuildStage, state: HeadState): HeadState {
  const th = stage.th;
  if (!th || th.mode === 'live') return filmState(th, state);
  return th.end.kind === 'running' ? 'running' : th.end.kind === 'ready' ? 'done' : th.end.kind === 'failed' ? 'failed' : 'stopped';
}

/* ---------- the board, from the theater ---------- */

/** Where a page is, as its card says it. `drafted`: in the planner's site map as it is written (not landed yet). */
export type TilePhase = CardPhase;
/** A tile's words for where it is (the pill), short. */
const PILL: Record<TilePhase, string> = {
  drafted: 'Drafted', planned: 'Planned', mapping: 'Mapping', mapped: 'Mapped', writing: 'Writing', checking: 'Checking', fixing: 'Fixing', ready: 'Ready', failed: 'Needs work', stopped: 'Stopped',
};
/** What a press on a tile that is not live says, by where it is. */
const WHY: Record<TilePhase, string> = {
  drafted: 'Still being planned', planned: 'Not written yet', mapping: 'Being mapped', mapped: 'Mapped · written next', writing: 'Being written', checking: 'Being checked',
  fixing: 'Being fixed', ready: 'Ready · opens here once the app has it', failed: 'Needs work · see the conversation', stopped: 'Stopped before it was finished',
};

/** A page on the board: what its card draws (theater/page-card.tsx). */
export type BoardTile = PageCardTile;
export type BoardArea = { surface: string; title: string; basePath: string; layout: string | null; access: string; roles: string[]; tiles: BoardTile[]; ready: number; total: number };
export type Board = { areas: BoardArea[]; total: number; ready: number; counts: Record<TilePhase, number>; mapped: number; drafting: boolean };

type Surfaces = ScreensPlan['surfaces'];

/** An area's name, as the canvas says it (world.ts): the public site, else its role's area or console. */
function areaTitle(surface: string, area: Surfaces[string] | undefined, book: RoleBook): string {
  if (area?.access === 'public') return 'Public site';
  const role = area ? rolesIn(area.access)[0] : undefined;
  const who = role ? toneOf(book, role)?.label ?? human(role.toLowerCase()) : human(surface);
  return `${who}${area?.layout === 'console' ? ' console' : ' area'}`;
}
const roleNames = (roles: string[], book: RoleBook) => roles.map((r) => toneOf(book, r)?.label ?? human(r.replace(/^@/, '').toLowerCase())).join(', ');
const NO_SECTIONS: BoardTile['sections'] = [];
/** A sketch in a word, for a tile's `sig`: it is drawn again when what was written of it changes. */
const sketchSig = (s: readonly Sketch[] | null) => (s ? `${s.length}:${JSON.stringify(s).length}` : '');
/** A page's map in a word, for a tile's `sig`: its sections, what each shows and offers. */
const sectionsSig = (ss: BoardTile['sections']) => ss.map((x) => `${x.title?.length}.${x.shows?.fields?.length ?? 0}.${x.actions?.length ?? 0}.${x.intent?.length}`).join(',');

/**
 * The board at the theater's board moment (its `studio`: what the build did meanwhile played in fast motion): the site map's areas in the order its pages
 * come, each page where it is. The plan's pages (else the planner's draft as it is written, else the build's own), the build's states over them (a page the
 * stopped build was at work on: stopped), the writer's draft while it is written (how far it is), the crew standing on them (`crew`: the ones landed on
 * their pages): a mapper's page being mapped, a writer's being written, and each area's header and footer once the run writes them (newer runs say so).
 */
export function boardOf(th: Theater, crew: readonly CrewMember[], book: RoleBook): Board {
  const plan = th.studio.spec.screens;
  const drafted = plan ? [] : draftedPages(th.ev.drafts.screens);
  const built = (th.build?.pages ?? []).filter((b) => !b.removed);
  const pages: ScreenPage[] = plan?.pages.length ? plan.pages : drafted.length ? drafted
    : built.map((b) => ({ id: b.id, surface: b.surface ?? 'app', path: b.path ?? '', title: b.title, kind: 'content', about: '', ...(b.roles ? { roles: b.roles } : {}) } as ScreenPage));
  const known = new Set(pages.map((p) => p.id));
  // a page the build added that the plan didn't have
  for (const b of built) if (!known.has(b.id)) pages.push({ id: b.id, surface: b.surface ?? pages[0]?.surface ?? 'app', path: b.path ?? '', title: b.title, kind: 'content', about: '', ...(b.roles ? { roles: b.roles } : {}) } as ScreenPage);
  const surfaces: Surfaces = plan?.surfaces ?? {};
  const byId = new Map(built.map((b) => [b.id, b]));
  const stopped = th.frame.launch === 'stopped';
  const drafts = th.ev.drafts.pages;
  const mappingAll = th.frame.map.phase === 'mapping' || th.frame.map.phase === 'frame';
  const on = new Map<string, CrewMember[]>();
  for (const m of crew) on.set(m.on, [...(on.get(m.on) ?? []), m]);
  const counts = Object.fromEntries(Object.keys(PILL).map((k) => [k, 0])) as Record<TilePhase, number>;

  const tileOf = (p: ScreenPage): BoardTile => {
    const raw = byId.get(p.id);
    // (a page the stopped build was at work on is stopped: what was written of it stays, nothing is at work on it)
    const b: BuildPage | undefined = raw && stopped && (raw.state === 'writing' || raw.state === 'checking' || raw.state === 'fixing') ? { ...raw, state: STOPPED } : raw;
    const draft = drafts[p.id];
    const writing = !!draft?.sketch.length && (!b?.state || b.state === 'planned' || b.state === 'writing');
    // (a map as the planner writes it may be partway: only its sections that are there)
    const sections = p.map?.sections?.filter((x) => !!x && typeof x === 'object') ?? NO_SECTIONS;
    const actions = sections.reduce((n, x) => n + (x.actions?.length ?? 0), 0);
    const here = on.get(`page:${p.id}`);
    const mapper = here?.some((m) => m.kind === 'mapper'), writer = here?.find((m) => m.kind === 'writer' && m.how !== 'put');
    const phase: TilePhase = b?.state === STOPPED ? 'stopped' : b?.state === 'ready' ? 'ready' : b?.state === 'failed' ? 'failed' : b?.state === 'fixing' ? 'fixing'
      : b?.state === 'checking' ? 'checking' : b?.state === 'writing' || writing || writer ? 'writing' : mapper ? 'mapping' : sections.length ? 'mapped' : plan ? 'planned' : 'drafted';
    const recipe = b?.by === 'recipe' || (!b?.state && routine(p, plan));
    const area = surfaces[p.surface];
    const roles = rolesIn(p.roles ?? (area?.access === 'public' ? '' : area?.access));
    // how far it is written: its writer's draft against its map (live only: a replay has no drafts); checked, nearly there
    const progress = phase === 'writing' ? (draft?.sketch.length && sections.length ? Math.min(.92, draft.sketch.length / sections.length) : null) : phase === 'checking' ? .94 : null;
    const pill = phase === 'ready' && b?.by === 'fallback' ? 'Simplified' : PILL[phase];
    const more = phase === 'ready' && recipe && b?.by !== 'fallback' ? 'from the plan' : null;
    const said = cardState(p, b, writing, plan, mappingAll).label;
    const title = plainTitle(p);
    // what is drawn of it: its writer's draft while it is written, else what was written (once it was begun)
    const sketch: readonly Sketch[] | null = writing ? draft!.sketch : b?.sketch.length && b.state && b.state !== 'planned' ? b.sketch : null;
    const shot = b?.shot ?? null;
    counts[phase]++;
    return {
      id: p.id, key: `page:${p.id}`, title, path: p.path, kind: p.kind, entity: p.entity ?? null, about: p.about ?? '',
      roles, who: roles.length ? roleNames(roles, book) : area?.access === 'public' ? 'Everyone' : '',
      phase, pill, more, aria: `${title}, ${said}`, state: writing ? 'writing' : b?.state ?? 'planned', progress, by: b?.by ?? (writing ? draft!.writer : writer?.lane ?? null), errors: b?.errors ?? 0,
      sections, actions, sketch, drafting: writing, shot, recipe, fromPlan: recipe || routine(p, plan), chrome: false, area: areaTitle(p.surface, area, book),
      sig: [phase, pill, more, title, p.path, p.kind, p.entity, p.about, progress, b?.by, sectionsSig(sections), actions, b?.errors ?? 0, roles.join('.'), said, shot,
        writing ? `${draft!.sketch.length}@${draft!.at}` : '', sketchSig(sketch)].join('|'),
    };
  };

  // each area's header and footer: a writer makes it first (its lane names `area:<surface>`); done once that writer moved on, or the build is
  const tracks: readonly Track[] = th.studio.tracks;
  const chromeRun = tracks.some((t) => t.pages?.some((x) => x.startsWith('area:')));
  const over = th.end.kind === 'ready';
  const chromeOf = (surface: string, area: Surfaces[string] | undefined): BoardTile => {
    const key = `area:${surface}`;
    const writer = on.get(key)?.some((m) => m.kind === 'writer'), fixer = on.get(key)?.some((m) => m.kind === 'fixer');
    const had = tracks.filter((t) => t.pages?.includes(key));
    const done = over || had.some((t) => t.state === 'done' || (t.state === 'working' && !!t.page));
    const phase: TilePhase = fixer ? 'fixing' : writer ? 'writing' : done ? 'ready' : stopped && had.length ? 'stopped' : 'planned';
    return {
      id: key, key, title: 'Header and footer', path: area?.basePath ?? '', kind: 'layout', entity: null, about: '', roles: [], who: '', phase, pill: PILL[phase], more: null,
      aria: `The header and footer, ${PILL[phase]}`, state: phase, progress: null, by: null, errors: 0, sections: NO_SECTIONS, actions: 0, sketch: null, drafting: false, shot: null,
      recipe: false, fromPlan: false, chrome: true, area: areaTitle(surface, area, book), sig: `${phase}|${area?.basePath ?? ''}`,
    };
  };

  const order: string[] = [];
  const bySurface = new Map<string, BoardTile[]>();
  for (const p of pages) {
    if (!bySurface.has(p.surface)) { bySurface.set(p.surface, []); order.push(p.surface); }
    bySurface.get(p.surface)!.push(tileOf(p));
  }
  const areas = order.map((surface): BoardArea => {
    const area = surfaces[surface];
    const tiles = bySurface.get(surface)!;
    const ready = tiles.filter((x) => x.phase === 'ready').length;
    return {
      surface, title: areaTitle(surface, area, book), basePath: area?.basePath ?? '', layout: area?.layout ?? null, access: area ? (area.access === 'public' ? 'Everyone' : roleNames(rolesIn(area.access), book)) : '',
      roles: area ? rolesIn(area.access) : [], tiles: chromeRun ? [...tiles, chromeOf(surface, area)] : tiles, ready, total: tiles.length,
    };
  });
  const total = pages.length;
  return { areas, total, ready: counts.ready, counts, mapped: pages.filter((p) => p.map).length, drafting: !plan && drafted.length > 0 };
}

/* ---------- the board revealed, on the film's clock ---------- */

/** The board's counts again, from its areas as they are shown. */
function counted(b: Board, areas: BoardArea[]): Board {
  const counts = Object.fromEntries(Object.keys(PILL).map((k) => [k, 0])) as Record<TilePhase, number>;
  let total = 0;
  for (const a of areas) for (const x of a.tiles) if (!x.chrome) { counts[x.phase]++; total++; }
  return { ...b, areas, total, ready: counts.ready, counts };
}

/**
 * The board as the film shows it at `t` (the schedule's `intro`): before its moment nothing of it (but the planner's draft, live, as it is written: those
 * tiles stay); then its areas' frames one after another, its tiles one after another in reading order, each Drafted a moment, then where it was as the site
 * map landed (the board's moment is held there until it is whole: what the build did meanwhile then plays on it, really, never a made-up sweep). `wait`:
 * the keys of what is not shown yet (drawn, but unseen: the board's layout never jumps); `seen`: the board as far as it is shown, for its summary;
 * `revealing`: the reveal is under way. A board revealed long ago (a reload, a later moment) is simply as it is.
 */
function revealed(b: Board, x: Intro | null, t: number, drafted: ReadonlySet<string>): { board: Board; wait: ReadonlySet<string>; seen: Board; revealing: boolean } {
  const wait = new Set<string>();
  if (!x || x.boardAt === null || b.drafting || x.revealEnd === null || t >= x.revealEnd) return { board: b, wait, seen: b, revealing: false };
  let i = 0;
  const areas = b.areas.map((a, k) => {
    const first = tileAt(x, i)!;
    const tiles = a.tiles.map((tile) => {
      const at = tileAt(x, i++)!;
      const draft = tile.phase === 'planned' || tile.phase === 'mapped' ? { ...tile, phase: 'drafted' as const, pill: PILL.drafted, more: null, sig: `drafted|${tile.sig}` } : tile;
      if (t < at) { if (!drafted.has(tile.id)) wait.add(tile.key); return draft; }
      return t < at + TILE_DRAFT ? draft : tile;
    });
    if (t < areaAt(x, k, first - 150)!) wait.add(`area:${a.surface}`);
    return { ...a, tiles };
  });
  const board = counted(b, areas);
  const seen = counted(b, areas.filter((a) => !wait.has(`area:${a.surface}`)).map((a) => ({ ...a, tiles: a.tiles.filter((tile) => !wait.has(tile.key)) })));
  return { board, wait, seen, revealing: true };
}

/**
 * The pages that have just turned ready on the board (the moment each did, by id): its tile lights up for a moment. Not the ones already ready when the board
 * was first seen (a reload, a build opened later), nor any in a replay's clock going back.
 */
export function useJustReady(tiles: BoardTile[], epoch: string, t: number): ReadonlyMap<string, number> {
  const ready = tiles.filter((x) => x.phase === 'ready').map((x) => x.id);
  const sig = ready.join('|');
  const [seen, setSeen] = useState<{ epoch: string; sig: string; ready: ReadonlySet<string>; at: ReadonlyMap<string, number> } | null>(null);
  if (seen?.sig !== sig || seen.epoch !== epoch) {
    const now = new Set(ready);
    if (!seen || seen.epoch !== epoch) setSeen({ epoch, sig, ready: now, at: EMPTY_AT });
    else {
      const at = new Map([...seen.at].filter(([id]) => now.has(id)));
      for (const id of now) if (!seen.ready.has(id)) at.set(id, t);
      setSeen({ epoch, sig, ready: now, at });
    }
  }
  return seen?.at ?? EMPTY_AT;
}
const EMPTY_AT: ReadonlyMap<string, number> = new Map();
/** How long a tile that has just turned ready stays lit (ms; the website's build film lights its tiles as long, site-stage.tsx); how long a page gives under one of the crew landing on it (ms). */
export const JUST_MS = 1400;
const LANDED_MS = 520;
/** How long "Catching up" takes to fade once the board has met the build (ms). */
const CATCH_OUT = 500;
/** Pages coming Live together on the board: one after another, this far apart (ms). */
const LIVE_STEP = 140;

/* ---------- what is happening now ---------- */

type FeedItem = { id: string; key: string; text: string; tone: 'ok' | 'work' | 'warn' | 'bad' | 'quiet' | 'live' };
const TONE_OF: Record<TilePhase, FeedItem['tone']> = { drafted: 'quiet', planned: 'quiet', mapping: 'work', mapped: 'quiet', writing: 'work', checking: 'work', fixing: 'warn', ready: 'ok', failed: 'bad', stopped: 'quiet' };
const writerWords = (by: string | null) => { const n = by ? /^w(\d+)$/.exec(by)?.[1] : null; return n ? `Writer ${n}` : by && /^r\d+$/.test(by) ? 'A fresh writer' : 'A writer'; };
/**
 * A tile's change in words ("Invoices is ready", "Writer 3 started Bookings"); null for a change not worth saying. An area's header and footer is said with its
 * area ("the Front desk console's header and footer"), and so is a page whose title another area's page has too (`twin`: "Notifications (Member area)"): two
 * lines of the feed never read the same.
 */
function changeWords(x: BoardTile, live: boolean, twin = false): string | null {
  const chrome = x.area ? `the ${x.area}’s header and footer` : 'the header and footer';
  const name = twin && x.area ? `${x.title} (${x.area})` : x.title;
  const t = x.chrome ? chrome : name;
  const T = t.charAt(0).toUpperCase() + t.slice(1);
  if (live) return `${name} is live`;
  switch (x.phase) {
    case 'writing': return x.chrome ? `${writerWords(x.by)} is on ${chrome}` : `${writerWords(x.by)} started ${t}`;
    case 'checking': return `Checking ${t}`;
    case 'fixing': return `Fixing ${t}`;
    case 'ready': return x.recipe ? `${name} made from the plan` : `${T} ${x.chrome ? 'are' : 'is'} ready`;
    case 'failed': return `${name} needs work`;
    case 'mapping': return `Mapping ${t}`;
    case 'mapped': return `${name} mapped`;
    case 'drafted': return `Planned ${name}`;
    default: return null;
  }
}
const FEED_MAX = 4;

/**
 * The newest changes on the board, newest first: each tile that changed where it is (or came live) since the last look, in words. Many of one kind at once
 * are said as one ("14 pages made from the plan"). From the first look on (what was there already is not news); again from nothing when the run, or a
 * replay's clock going back, starts it over.
 */
function useFeed(tiles: BoardTile[], live: ReadonlySet<string>, epoch: string, t: number): FeedItem[] {
  const sig = tiles.map((x) => `${x.id}:${x.phase}:${live.has(x.id) ? 1 : 0}`).join('|');
  // what the last look saw (React's way of keeping what a render before had: compared as this one renders)
  const [seen, setSeen] = useState<{ sig: string; epoch: string; t: number; phases: Map<string, string> } | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  if (seen?.sig !== sig || seen.epoch !== epoch) {
    const now = new Map(tiles.map((x) => [x.id, `${x.phase}:${live.has(x.id) ? 1 : 0}`]));
    // (the first look, or the first with a board to look at: what is there already is not news)
    const fresh = !seen || seen.epoch !== epoch || t < seen.t - 1000 || seen.phases.size === 0;
    setSeen({ sig, epoch, t, phases: now });
    if (fresh) { if (feed.length) setFeed([]); }
    else {
      const items = changesOf(tiles, live, seen.phases, now, t);
      if (items.length) setFeed([...items, ...feed].slice(0, FEED_MAX));
    }
  }
  return feed;
}

/** The changes from one look to the next, newest first, in words (many of one kind at once: one line). */
function changesOf(tiles: BoardTile[], live: ReadonlySet<string>, was: Map<string, string>, now: Map<string, string>, t: number): FeedItem[] {
  // (the titles more than one page of the board has, in different areas: said with their area)
  const seen = new Map<string, number>();
  for (const x of tiles) if (!x.chrome) seen.set(x.title, (seen.get(x.title) ?? 0) + 1);
  const twins = new Set([...seen].filter(([, n]) => n > 1).map(([title]) => title));
  const changed: { x: BoardTile; live: boolean }[] = [];
  for (const x of tiles) {
    const before = was.get(x.id), after = now.get(x.id)!;
    if (before === after) continue;
    changed.push({ x, live: live.has(x.id) && !before?.endsWith(':1') });
  }
  const groups = new Map<string, { x: BoardTile; live: boolean }[]>();
  for (const c of changed) { const k = c.live ? 'live' : `${c.x.phase}:${c.x.recipe ? 'r' : ''}`; groups.set(k, [...(groups.get(k) ?? []), c]); }
  const items: FeedItem[] = [];
  for (const [k, g] of groups) {
    const first = g[0];
    if (g.length > 2) {
      const n = g.length, verb = first.live ? 'live' : first.x.phase === 'ready' ? (first.x.recipe ? 'made from the plan' : 'ready') : first.x.phase === 'drafted' ? 'planned' : first.x.phase === 'mapped' ? 'mapped' : first.x.phase;
      const text = first.live ? `${n} pages live` : ['writing', 'checking', 'fixing', 'mapping'].includes(first.x.phase) ? `${PILL[first.x.phase]} ${n} pages` : `${n} pages ${verb}`;
      items.push({ id: `${k}:${t}`, key: k, text, tone: first.live ? 'live' : TONE_OF[first.x.phase] });
    } else {
      for (const c of g) { const text = changeWords(c.x, c.live, twins.has(c.x.title)); if (text) items.push({ id: `${c.x.id}:${k}:${t}`, key: c.x.key, text, tone: c.live ? 'live' : TONE_OF[c.x.phase] }); }
    }
  }
  return items.reverse();
}

/** The crew in a few words: "3 writers · 1 fixer · 2 mappers". */
function crewWords(crew: readonly CrewMember[]): string {
  const n = (k: CrewMember['kind']) => crew.filter((m) => m.kind === k).length;
  const parts: string[] = [];
  const w = n('writer'), f = n('fixer'), m = n('mapper');
  if (w) parts.push(`${w} writer${w === 1 ? '' : 's'}`);
  if (f) parts.push(`${f} fixer${f === 1 ? '' : 's'}`);
  if (m) parts.push(`${m} mapper${m === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

/* ---------- the board keeps what is busy in view ---------- */

/** How long after the person scrolled the board it is theirs (ms), and how often it looks again. */
const HAND_MS = 8000, LOOK_MS = 1500;
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);

/**
 * The board scrolls itself to keep the most of the crew in view (each with the room over its tile where it stands), never for less than it shows now; the
 * newest page drafted while the site map is written. Not while the person's hand is on it (a wheel, a touch, a drag of its bar, a key): it waits 8 s.
 */
export function useBusyInView(board: React.RefObject<HTMLDivElement | null>, keys: () => string[], room: number, reduced: boolean, over: boolean) {
  const keysRef = useRef(keys);
  useLayoutEffect(() => { keysRef.current = keys; });
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    let hand = 0, first = true;
    const touched = () => { hand = performance.now(); };
    // the build is over (or opened finished): the board goes back to its top, where the end card is, and stays the person's from then on
    if (over) {
      const id = window.setTimeout(() => { if (performance.now() - hand >= 3000 && el.scrollTop > 0) el.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); }, 450);
      el.addEventListener('wheel', touched, { passive: true });
      el.addEventListener('touchstart', touched, { passive: true });
      return () => { clearTimeout(id); el.removeEventListener('wheel', touched); el.removeEventListener('touchstart', touched); };
    }
    const down = (e: PointerEvent) => { if (e.target === el) touched(); };
    const key = (e: KeyboardEvent) => { if (SCROLL_KEYS.has(e.key)) touched(); };
    el.addEventListener('wheel', touched, { passive: true });
    el.addEventListener('touchstart', touched, { passive: true });
    el.addEventListener('pointerdown', down);
    el.addEventListener('keydown', key);
    const look = () => {
      if (document.hidden || performance.now() - hand < HAND_MS || !el.clientHeight) return;
      const R = el.getBoundingClientRect(), H = el.clientHeight, top = el.scrollTop, max = el.scrollHeight - H;
      const boxes = keysRef.current().flatMap((k) => {
        const a = el.querySelector(`[data-crew-anchor="${CSS.escape(k)}"]`);
        if (!a) return [];
        const r = a.getBoundingClientRect();
        return [{ top: r.top - R.top + top - room, bottom: r.bottom - R.top + top }];
      });
      if (!boxes.length) return;
      const fits = (s: number) => boxes.filter((b) => b.top >= s - 2 && b.bottom <= s + H + 2).length;
      const now = fits(top);
      let best = top, most = now;
      for (const b of boxes) for (const s of [b.top - 12, b.bottom - H + 12]) {
        const c = Math.max(0, Math.min(max, s)), n = fits(c);
        if (n > most || (n === most && n > now && Math.abs(c - top) < Math.abs(best - top))) { best = c; most = n; }
      }
      if (most > now && Math.abs(best - top) > 4) el.scrollTo({ top: best, behavior: reduced || first ? 'auto' : 'smooth' });
      first = false;
    };
    const id = window.setInterval(look, LOOK_MS);
    const soon = window.setTimeout(look, 120);
    return () => {
      clearInterval(id); clearTimeout(soon);
      el.removeEventListener('wheel', touched); el.removeEventListener('touchstart', touched); el.removeEventListener('pointerdown', down); el.removeEventListener('keydown', key);
    };
  }, [board, room, reduced, over]);
}

/* ---------- the room over a row, opening and closing ---------- */

/** How long the room over a row stays once its character has gone (ms): its going is played there first. */
const ROOM_HOLD = 900;
/** How the board's areas and cards glide to their new places as a room opens or closes. */
const GLIDE = 'transform var(--film-move) var(--ease-in-out)';

/** Where each area and each page's cell of the board is drawn now (viewport px, its top): what a glide starts from. */
function placesOf(root: HTMLElement | null): Map<HTMLElement, number> {
  const at = new Map<HTMLElement, number>();
  for (const el of root?.querySelectorAll<HTMLElement>('.s-ps-area, .s-ps-cell') ?? []) at.set(el, el.getBoundingClientRect().top);
  return at;
}

/**
 * The board laid out again (a room opened or closed): each area and each cell is put back where it was drawn (`was`), then let go to its new place, so it
 * glides there (transform only: the layout itself changes at once, and is never animated). A cell moves with its area, and only its own way within it.
 */
function glide(root: HTMLElement, was: Map<HTMLElement, number>) {
  const els = [...root.querySelectorAll<HTMLElement>('.s-ps-area, .s-ps-cell')];
  for (const el of els) { el.style.transition = 'none'; el.style.transform = ''; }
  const now = new Map(els.map((el) => [el, el.getBoundingClientRect().top]));
  const moves: [HTMLElement, number][] = [];
  for (const el of els) {
    const b = was.get(el), a = now.get(el)!;
    if (b === undefined) continue;
    let dy = b - a;
    const area = el.classList.contains('s-ps-cell') ? el.closest<HTMLElement>('.s-ps-area') : null;
    const ab = area ? was.get(area) : undefined, aa = area ? now.get(area) : undefined;
    if (ab !== undefined && aa !== undefined) dy -= ab - aa;   // (its area carries it)
    if (Math.abs(dy) > 0.5) moves.push([el, dy]);
  }
  if (!moves.length) return;
  for (const [el, dy] of moves) el.style.transform = `translateY(${dy.toFixed(1)}px)`;
  void root.offsetHeight;
  for (const [el] of moves) { el.style.transition = GLIDE; el.style.transform = ''; }
}

/**
 * A change to the board's layout made in two steps, so that it glides: where everything is drawn is measured, then the change is drawn (`value`, as this
 * returns it), and the areas and cards glide from there to their new places. The end card coming in at the top of the board makes its room this way.
 */
export function useGlided<T>(board: React.RefObject<HTMLElement | null>, value: T, reduced: boolean): T {
  const [shown, setShown] = useState(value);
  const before = useRef<Map<HTMLElement, number> | null>(null);
  useLayoutEffect(() => {
    if (Object.is(value, shown)) return;
    before.current = reduced ? null : placesOf(board.current);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the second commit is the point: measured as drawn, then drawn changed, then glided
    setShown(value);
  }, [value, shown, reduced, board]);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (was && board.current) glide(board.current, was);
  }, [shown, board]);
  return shown;
}

/**
 * The rooms over the board's rows (a character of the crew stands on a card: the room over its row is open for it and its words): the ones open now. A room
 * opens as the character sets off (it lands in it), and closes `ROOM_HOLD` after it has gone; either way the cards and areas glide to their new places (no
 * padding is animated). Under reduced motion they are simply there.
 */
export function useRooms(board: React.RefObject<HTMLElement | null>, want: ReadonlySet<string>, reduced: boolean): ReadonlySet<string> {
  const [open, setOpen] = useState<ReadonlySet<string>>(want);
  const before = useRef<Map<HTMLElement, number> | null>(null);
  const wantKey = [...want].sort().join('|'), openKey = [...open].sort().join('|');
  useLayoutEffect(() => {
    if (wantKey === openKey) return;
    const coming = [...want].filter((k) => !open.has(k));
    const set = (next: ReadonlySet<string>) => { before.current = reduced ? null : placesOf(board.current); setOpen(next); };
    // (rooms coming open at once, the ones closing kept until their hold is over)
    if (coming.length) { set(new Set([...open, ...coming])); return; }
    const t = window.setTimeout(() => set(want), ROOM_HOLD);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the keys say what the sets hold
  }, [wantKey, openKey, reduced]);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (was && board.current) glide(board.current, was);
  }, [openKey, board]);
  return open;
}

/* ---------- the person's own character ---------- */

type Outcome = 'running' | 'ok' | 'failed' | 'stopped';

/** A wave of the crew setting off from the person's character (crew-layer.tsx `onFly`). */
type Wave = { wind: number | null; offs: number[]; first: boolean };

/**
 * The person's character in the Pages Studio: it watches from the live window's top edge while the pages are made (the crew has the tiles), and nods as a
 * page comes live in it; at the end it stays there, watching the app, and flares (a build that passed while it was watched), rests (stopped), or looks at the
 * page that needs work. Where the window is folded away (a phone) it is left where it is: the board is what is read there. The crew comes out of it in waves
 * (`onFly`, what it returns): it winds up toward the board and holds it, throws each one out as it sets off (one side, then the other), and is delighted after
 * the last of a wave (2026-11-26 film plan §A.3).
 */
function useStudioCharacter({ cinder, th, perch, outcome, watched, failed, showing, say, away, settled }: {
  cinder: CinderApi | null; th: Theater | null; perch: React.RefObject<HTMLElement | null>; outcome: Outcome; watched: boolean; failed: () => HTMLElement | null;
  showing: string | null; say: string; away: boolean; settled: boolean;
}): (wave: Wave) => void {
  const runId = th?.run.spec.id ?? '';
  // a replay is watched as it was built: it works until the replay reaches its end; live, until the film reaches its end card (it may lag the build)
  const end: Outcome = th && th.mode !== 'live' ? (th.end.kind === 'running' ? 'running' : th.end.kind === 'ready' ? 'ok' : th.end.kind === 'failed' ? 'failed' : 'stopped')
    : th && outcome === 'ok' && th.end.kind !== 'ready' ? 'running' : outcome;
  // the crew flying out of it, a wave at a time: its wind-up (held: one with no throw lets go after 0.4 s), a throw at each launch, delight after the last
  const now = useRef({ cinder, away });
  useLayoutEffect(() => { now.current = { cinder, away }; });
  const fly = useRef({ side: 1, timers: new Set<number>(), delight: 0 });
  useEffect(() => { const f = fly.current; return () => { for (const id of f.timers) clearTimeout(id); clearTimeout(f.delight); }; }, []);
  const onFly = useCallback(({ wind, offs }: Wave) => {
    const { cinder: c, away: gone } = now.current, f = fly.current;
    if (!c || gone || !offs.length || reducedMotion()) return;
    const at = performance.now();
    const later = (ms: number, go: () => void) => { const id = window.setTimeout(() => { f.timers.delete(id); go(); }, Math.max(0, ms)); f.timers.add(id); };
    if (wind !== null) {
      c.cue?.('wind', -1);   // (toward the board, on its left)
      for (let w = at + 330; w < offs[0] - 80; w += 330) later(w - at, () => now.current.cinder?.cue?.('wind', -1));
    }
    for (const off of offs) later(off - at, () => { f.side = -f.side; now.current.cinder?.cue?.('recoil', f.side); });
    clearTimeout(f.delight);
    f.delight = window.setTimeout(() => void now.current.cinder?.react('delight'), Math.max(0, offs[offs.length - 1] - at) + 380);
  }, []);
  // (the window may be drawn a frame after the studio: looked for again for a moment)
  const onWindow = useCallback((go: (el: HTMLElement) => void) => {
    let tries = 0, timer = 0;
    const look = () => {
      const el = perch.current;
      if (!el || !el.getClientRects().length) { if (tries++ < 10) timer = window.setTimeout(look, 300); return; }
      go(el);
    };
    look();
    return () => clearTimeout(timer);
  }, [perch]);
  useEffect(() => {
    if (!cinder || end !== 'running' || away || !settled) return;
    return onWindow((el) => void followWork(el, { run: runId, key: 'live-window', say }));
  }, [cinder, end, away, settled, runId, say, onWindow]);
  // a page comes live in the window: a nod from where it watches (not more than every few seconds)
  const nodded = useRef(0);
  useEffect(() => {
    if (!cinder || !showing || end !== 'running' || away || reducedMotion()) return;
    const now = performance.now();
    if (now - nodded.current < 5000) return;
    nodded.current = now;
    void cinder.react('nod');
  }, [cinder, showing, end, away]);
  const ended = useRef<string | null>(null);
  useEffect(() => {
    if (!cinder || end === 'running' || !settled || ended.current === `${runId}:${end}`) return;
    ended.current = `${runId}:${end}`;
    workOver(runId);
    const still = reducedMotion();
    if (end === 'ok' || end === 'stopped') {
      cinder.mood('idle');
      // it stays with the app it watched: the app is live (or what was made of it is kept); a build that passed while it was watched, it flares
      if (end === 'ok' && watched && !still) void cinder.react('done');
      return away ? undefined : onWindow((el) => void cinder.work(el, { mood: 'idle' }));
    }
    cinder.mood('help');
    const id = window.setTimeout(() => {
      const el = failed();
      if (!el) return;
      cinder.attend(el, 1800);
      if (!still) void cinder.react('startle');
    }, watched ? 200 : 700);
    return () => clearTimeout(id);
  }, [cinder, end, runId, watched, failed, settled, away, onWindow]);
  return onFly;
}

/* ---------- drawing ---------- */

/** A ring of how much is done (0 to 1), its arc drawn round as it fills. */
export function Ring({ value, size = 30, stroke = 3, tone }: { value: number; size?: number; stroke?: number; tone?: 'ok' | 'work' }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <svg className="s-ps-ring" data-tone={tone} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle className="s-ps-ring__track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
      <circle className="s-ps-ring__fill" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
  );
}

/** A role's chip in its colour on the canvas (grey for a role the project does not know). */
function RoleChip({ role, book }: { role: string; book: RoleBook }) {
  const tone = toneOf(book, role), v = tone ? roleVars(tone) : null;
  return <span className="s-ps-chip" style={v ? ({ '--chip': v.chip, '--chip-ink': v.ink, '--chip-line': v.line } as CSSProperties) : undefined}>{tone?.label ?? human(role.replace(/^@/, '').toLowerCase())}</span>;
}

type CellProps = {
  tile: BoardTile; i: number; live: boolean; showing: boolean; pinned: boolean; why: string | null; tech: boolean; book: RoleBook;
  /** The app's look the cards' sketches are drawn in, and the picture the card shows (ready, and come Live on the board), if any. */
  design: DesignTokens | null; picture: string | null;
  /** The running app's pictures are being taken: a ready card still waiting for its own says so. */
  snapping: boolean;
  /** Named in the thread a moment ago: lit while it comes into view. */
  flash: boolean;
  /** Not shown yet (the board being revealed): drawn, unseen. */
  wait: boolean;
  /** It has just turned ready: lit for a moment. */
  just: boolean;
  /** A character of the crew stands on it: the room over its row is open (for the character and its words). */
  room: boolean;
  reduced: boolean;
  onPress: (tile: BoardTile, live: boolean) => void;
};

/**
 * A page's place on the board: its card (theater/page-card.tsx), the room over it while one of the crew stands on it (every card of a row then comes down
 * with it: the grid aligns them along their bottoms), and the light of its turning ready (on a frame of its own: the card's arrival is never played again).
 */
function Cell({ tile, i, live, showing, pinned, why, tech, book, design, picture, snapping, flash, wait, just, room, reduced, onPress }: CellProps) {
  return (
    <li className="s-ps-cell" data-wait={wait || undefined} data-room={room || undefined}>
      <div className="s-ps-cell__card" data-just={just || undefined}>
        <PageCard
          tile={tile} design={design} picture={picture} snapping={snapping} i={i} live={live} showing={showing} pinned={pinned} why={why} tech={tech} book={book} flash={flash}
          reduced={reduced} onPress={onPress}
        />
      </div>
    </li>
  );
}

/**
 * The bar of where every page is (the board's summary, an app's and a website's): one segment per state, end to end, each placed and sized by transform (its
 * place along the bar and its share of it), so the segments slide and grow as the pages move on; nothing is laid out again. Every state keeps its segment,
 * at nothing while it has no pages, so one that comes grows in from where it belongs. No pages yet: a light passing along the empty bar.
 */
export function Bar({ parts }: { parts: readonly (readonly [string, number])[] }) {
  const total = parts.reduce((n, [, v]) => n + Math.max(0, v), 0);
  if (!total) return <span className="s-ps-bar" aria-hidden="true"><i className="s-ps-bar__seg" data-k="wait"><b /></i></span>;
  // (where each begins along the bar: the shares of the ones before it)
  const at = parts.map((_, i) => parts.slice(0, i).reduce((n, [, v]) => n + Math.max(0, v), 0) / total);
  return (
    <span className="s-ps-bar" aria-hidden="true">
      {parts.map(([k, v], i) => (
        <i key={k} className="s-ps-bar__seg" data-k={k} data-first={at[i] === 0 || undefined} style={{ '--x': at[i] } as CSSProperties}><b style={{ '--w': Math.max(0, v) / total } as CSSProperties} /></i>
      ))}
    </span>
  );
}

/** An area of the site map: its name and its people, a ring of how many of its pages are ready, its pages. */
function AreaSection({ area, tech, book, wait, children }: { area: BoardArea; tech: boolean; book: RoleBook; wait: boolean; children: ReactNode }) {
  const share = area.total ? area.ready / area.total : 0;
  return (
    <section className="s-ps-area" data-key={`area:${area.surface}`} data-wait={wait || undefined} aria-label={`${area.title}: ${area.ready} of ${area.total} pages ready`}>
      <header className="s-ps-area__head">
        <span className="s-ps-area__name">
          <h3 className="s-ps-area__title">{area.title}</h3>
          <span className="s-ps-area__sub">
            {area.roles.length ? area.roles.map((r) => <RoleChip key={r} role={r} book={book} />) : <span className="s-ps-chip" data-plain="">{area.access || 'Everyone'}</span>}
            {tech && <span className="s-ps-area__path">{area.basePath || '/'}{area.layout ? ` · ${area.layout}` : ''}</span>}
          </span>
        </span>
        <span className="s-ps-area__count">
          <span className="s-ps-area__n"><b className="k-num">{area.ready}</b> of <span className="k-num">{area.total}</span> ready</span>
          <Ring value={share} size={26} stroke={3} tone={area.total && area.ready === area.total ? 'ok' : 'work'} />
        </span>
      </header>
      <ul className="s-ps-grid">{children}</ul>
    </section>
  );
}

/**
 * The board's line at its top: how many pages are ready of how many, as a ring and a bar of where every page is, and how many agents are at work; while the
 * board plays what the build did meanwhile in fast motion, a quiet "Catching up · 2×" beside the count (`catching`: how fast, and whether it is going).
 */
function Summary({ board, crew, scene, phase, mapping, catching, live }: {
  board: Board | null; crew: readonly CrewMember[]; scene: SceneKey | null; phase: string; mapping: string | null; catching: { k: number; out: boolean } | null;
  /** The app is live (the board stays at the end, all its pages ready). */
  live: boolean;
}) {
  const total = board?.total ?? 0, ready = board?.ready ?? 0, c = board?.counts;
  const title = !board || !total ? (scene === 'sitemap' || !scene ? 'Planning every page' : 'Opening the site map')
    : board.drafting ? `${total} page${total === 1 ? '' : 's'} planned so far`
    : scene === 'sitemap' && ready === 0 ? `${total} pages in ${board.areas.length} area${board.areas.length === 1 ? '' : 's'}`
    : ready === total ? `All ${total} pages ready` : `${ready} of ${total} pages ready`;
  const line = !board || !total ? 'The site map comes first: every page, the areas and who each is for'
    : board.drafting ? 'The planner is writing the site map'
    : scene === 'sitemap' && ready === 0 ? (mapping ?? (phase === 'mapped' ? 'Every page mapped: the writers are next' : 'Each page is mapped: its sections, what it shows, where it leads'))
    : ready === total ? (scene === 'launch' && !live ? 'Written and checked: the app is starting' : 'Written, checked and running') : [c!.writing + c!.checking ? `${c!.writing + c!.checking} being written` : '', c!.fixing ? `${c!.fixing} being fixed` : '', `${c!.planned + c!.mapped + c!.mapping + c!.drafted} to go`].filter(Boolean).join(' · ');
  const agents = crew.length;
  return (
    <div className="s-ps-summary" data-key="site-map">
      <Ring value={total ? ready / total : 0} size={40} stroke={4} tone={total && ready === total ? 'ok' : 'work'} />
      <span className="s-ps-summary__words">
        <span className="s-ps-summary__head">
          <span key={title.replace(/\d+/g, '#')} className="s-ps-summary__title">{title}</span>
          {catching && (
            <span className="s-ps-catch" data-out={catching.out || undefined} role="status" aria-label={`Catching up with the build, ${catching.k} times as fast`}>
              <svg className="s-ps-catch__i" viewBox="0 0 16 12" aria-hidden="true"><path d="M1.5 1.5 7 6l-5.5 4.5z" /><path d="M8.5 1.5 14 6l-5.5 4.5z" /></svg>
              Catching up · <span className="k-num">{catching.k}×</span>
            </span>
          )}
        </span>
        <span className="s-ps-summary__line">{line}</span>
        <Bar parts={total ? [['ready', c!.ready], ['work', c!.writing + c!.checking], ['fix', c!.fixing], ['bad', c!.failed], ['todo', total - c!.ready - c!.writing - c!.checking - c!.fixing - c!.failed]] : []} />
      </span>
      <span className="s-ps-summary__crew" data-none={agents ? undefined : ''}>
        <span className="s-ps-summary__heads" aria-hidden="true">{crew.slice(0, 5).map((m) => <i key={m.id} data-kind={m.kind} />)}</span>
        {/* (a narrow board keeps the number and drops the words: the heads alone read as letters) */}
        <span aria-label={`${agents} ${agents === 1 ? 'agent' : 'agents'} at work`}><b className="k-num">{agents}</b><span className="s-ps-summary__crew-words" aria-hidden="true"> {agents === 1 ? 'agent' : 'agents'} at work</span></span>
      </span>
    </div>
  );
}

/** What is happening now, in plain words: who is at work (else the moment's own line), then the newest changes on the board. */
function NowStrip({ crew, feed, line, label }: { crew: readonly CrewMember[]; feed: FeedItem[]; line: string; label: string }) {
  const who = crewWords(crew);
  return (
    <section className="s-ps-now" aria-label="What is happening now">
      <header className="s-ps-now__head">
        <span className="s-ps-now__label">{label}</span>
        <span key={who || line} className="s-ps-now__who">{who || line}</span>
      </header>
      {(feed.length > 0 || who) && (
        <ol className="s-ps-now__feed" aria-live="polite">
          {feed.length ? feed.map((f, k) => <li key={f.id} className="s-ps-now__item" data-tone={f.tone} style={{ '--k': k } as CSSProperties}><i aria-hidden="true" />{f.text}</li>)
            : <li className="s-ps-now__item" data-tone="work"><i aria-hidden="true" />{line}</li>}
        </ol>
      )}
    </section>
  );
}

/** What is under the live window, shown whole; where the column is too short it scrolls, and while more is below it, `data-more` fades its foot. */
function Below({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const see = () => setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 6);
    const sizes = new ResizeObserver(see);
    sizes.observe(el);
    // (the panels themselves grow: the demo people arrive, the feed gains lines)
    const watch = () => { for (const child of el.children) sizes.observe(child); see(); };
    const kids = new MutationObserver(watch);
    kids.observe(el, { childList: true });
    watch();
    el.addEventListener('scroll', see, { passive: true });
    return () => { sizes.disconnect(); kids.disconnect(); el.removeEventListener('scroll', see); };
  }, []);
  return <div ref={ref} className="s-ps__below" data-more={more || undefined}>{children}</div>;
}

/** A replay's controls: play, from the start, its speed, Done watching (a build that ended offers Watch the build on its end card). */
function StudioFoot({ th, onDone }: { th: Theater | null; onDone: () => void }) {
  if (!th || th.mode === 'live') return null;
  const clock = th.clock;
  return (
    <div className="s-ps-foot">
      <span className="s-ps-foot__label"><Icon name="play-circle" size="sm" />Watching the build</span>
      <span className="s-ps-foot__ctl">
        <button type="button" className="k-iconbtn k-iconbtn--xs" onClick={() => (clock.playing ? clock.pause() : clock.play())} aria-label={clock.playing ? 'Pause' : 'Play'}><Icon name={clock.playing ? 'pause' : 'play'} size="sm" /></button>
        <button type="button" className="k-iconbtn k-iconbtn--xs" onClick={() => clock.seek(0)} aria-label="From the start"><Icon name="arrow-counter-clockwise" size="sm" /></button>
        <Seg label="Speed" size="sm">
          {([1, 2, 4] as const).map((s) => <SegItem key={s} pressed={clock.speed === s} onClick={() => clock.setSpeed(s)}><span className="k-num">{s}×</span></SegItem>)}
        </Seg>
      </span>
      <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={onDone}><span className="k-btn__label"><Icon name="x" size="sm" />Done watching</span></button>
    </div>
  );
}

/* ---------- the Pages Studio ---------- */

type StudioProps = {
  stage: BuildStage; project: Project; detail: Detail; live: LiveWindowState; state: HeadState;
  outcome: Outcome; watched: boolean; cinder: CinderApi | null;
  /** The crossfade into the studio is over (the character goes to its place then). */
  settled: boolean;
  /** Done watching: back from a replay. */
  onDone: () => void;
  className?: string;
};

const NO_KEYS: ReadonlySet<string> = new Set();
const NO_TILES: BoardTile[] = [];

/** How tall a character of the crew stands (px), and the room over each tile for it and its words (crew-layer.tsx: about 1.9 × its size). */
const SIZE = 46, SIZE_PHONE = 40;

export function PagesStudio({ stage, project, detail, live, state: told, outcome, watched, cinder, settled, onDone, className }: StudioProps) {
  const th = stage.th;
  const state = stateAt(stage, told);
  const tech = detail === 'technical';
  const reduced = useReducedMotion();
  const board = useRef<HTMLDivElement>(null);
  const perch = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const [phone, setPhone] = useState(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPhone(el.clientWidth <= 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const size = phone ? SIZE_PHONE : SIZE;

  const brief = stage.brief ?? th?.brief ?? null, specRoles = th?.spec.roles;
  const book = useMemo(() => roleBook(brief, specRoles ?? []), [brief, specRoles]);
  // the app's look as far as there is one: the cards' sketches are drawn in its colours and its type (its faces loaded once)
  const specLook = th?.spec.look, buildDesign = th?.build?.design, draftLook = th?.ev.drafts.look;
  const design = useMemo(() => (th ? designOf(th.spec, th.build, brief, th.ev.drafts) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the parts of the theater the look is read from (`th` itself is new on every tick)
    [specLook, buildDesign, brief, draftLook]);
  useGoogleFonts([design?.fonts.headingFamily, design?.fonts.bodyFamily]);
  // (drawn in the colours the app opens in: a look that opens dark has its pages drawn dark, as their pictures are)
  const opensDark = (brief?.look?.theme as { mode?: unknown } | undefined)?.mode === 'dark';
  const drawn = useMemo(() => (design?.dark && opensDark ? { ...design, colors: { ...design.colors, ...design.dark } } : design), [design, opensDark]);
  // the crew at the board's moment (the theater's `studio`: what the build did meanwhile played in fast motion)
  const all = useMemo(() => (th ? crewAt(th) : []), [th]);
  // where each of them has landed (the crew layer says so, `onLand`): a page says it is being mapped, written or fixed once its mapper, writer or fixer
  // stands on it; a new run (or a replay's clock going back to its start) starts from none
  const epoch = `${th?.run.spec.id ?? ''}:${th?.mode ?? ''}`;
  const [landed, setLanded] = useState<{ epoch: string; on: ReadonlyMap<string, string> }>({ epoch, on: new Map() });
  if (landed.epoch !== epoch) setLanded({ epoch, on: new Map() });
  const arrived = useMemo(() => all.filter((m) => landed.on.get(m.id) === m.on), [all, landed]);
  // (the board changes with the plan, the drafts, the build, the crew's places, the lanes and the run's end: not with every tick of the clock)
  const crewSig = arrived.map((m) => `${m.id}>${m.on}>${m.how ?? ''}`).join('|');
  const laneSig = th?.studio.tracks.map((t) => `${t.id}:${t.state}:${t.page ?? ''}`).join(',') ?? '';
  const screens = th?.studio.spec.screens, draftScreens = th?.ev.drafts.screens, draftPages = th?.ev.drafts.pages, built = th?.build;
  const launchStep = th?.frame.launch, mapPhase = th?.frame.map.phase, endKind = th?.end.kind;
  const real = useMemo(() => (th ? boardOf(th, arrived, book) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the parts of the theater the board reads (`th` itself is new on every tick)
    [screens, draftScreens, draftPages, built, launchStep, mapPhase, endKind, crewSig, laneSig, book]);
  // the board as the film shows it now: revealed area after area, tile after tile, once the site map takes the stage (the planner's draft, live, stays)
  const intro = th?.schedule.intro ?? null, t = th?.t ?? 0;
  const revealing = !!intro && intro.boardAt !== null && intro.revealEnd !== null && t < intro.revealEnd && t >= intro.sitemap - 1000;
  const drafted = useMemo(() => new Set(draftedPages(draftScreens).map((p) => p.id)), [draftScreens]);
  const shown = useMemo(() => (real && revealing ? revealed(real, intro, t, drafted) : null), [real, revealing, intro, t, drafted]);
  const b = shown?.board ?? real;
  const tiles = useMemo(() => b?.areas.flatMap((a) => a.tiles) ?? [], [b]);
  const wait = shown?.wait ?? NO_KEYS;
  // the crew drawn: not on a page the board has not shown yet
  const crew = useMemo(() => (wait.size ? all.filter((m) => !wait.has(m.on)) : all), [all, wait]);
  // where the crew stands: the room over those rows is open (as one flies in, so it lands in it), the board gliding to make it
  const standing = useMemo(() => new Set(crew.map((m) => m.on)), [crew]);
  const rooms = useRooms(board, standing, reduced);
  // the board playing what the build did meanwhile: "Catching up · 2×" over it while it does, fading as it meets the build
  const catchK = th?.studio.catching ? Math.max(2, Math.round(th.studio.k)) : null;
  const [caught, setCaught] = useState<{ k: number; until: number } | null>(null);
  if (catchK !== null && (caught?.k !== catchK || caught.until !== Number.POSITIVE_INFINITY)) setCaught({ k: catchK, until: Number.POSITIVE_INFINITY });
  else if (catchK === null && caught && caught.until === Number.POSITIVE_INFINITY) setCaught({ k: caught.k, until: t + CATCH_OUT });
  const out = !!caught && caught.until !== Number.POSITIVE_INFINITY;
  const catching = caught && (!out || (t < caught.until && t >= caught.until - CATCH_OUT)) ? { k: caught.k, out } : null;
  // the pages that run in the app, as the board shows them: each comes Live at its own moment, one after another (the ones that came live meanwhile, or all of
  // them at the end, never at once), from when it came live in the window (the app had it, or it was pictured), or shown ready
  const shotAt = th?.m.shotAt, released = intro?.released, endAt = intro?.end ?? null, t0 = th?.ev.t0 ?? 0;
  const liveAt = useMemo(() => {
    const since = new Map(live.pages.filter((p) => p.follow).map((p) => [p.id, Math.max(0, p.at - t0)]));
    const base = (id: string) => Math.max(since.get(id) ?? shotAt?.[id] ?? endAt ?? 0, released?.[id] ?? 0);
    const at = new Map<string, number>();
    let last = Number.NEGATIVE_INFINITY;
    for (const id of [...live.live].sort((a, b) => base(a) - base(b))) { last = Math.max(base(id), last + LIVE_STEP); at.set(id, last); }
    return at;
  }, [live.live, live.pages, t0, shotAt, released, endAt]);
  const isLive = (id: string) => live.live.has(id) && (liveAt.get(id) ?? 0) <= t;
  // the picture a card shows: its page's once it is ready and has come Live on the board (the cascade flips each card to its picture in turn); a page
  // pictured that can't be opened in the window (no address of its own), at once
  const pictureOf = (x: BoardTile, on: boolean) => (x.shot && x.phase === 'ready' && (on || !live.live.has(x.id)) ? x.shot : null);
  // the pictures are being taken: the app answers and the build's last pictures are not all in (`late.done`, or a `done` with none to follow)
  const lastEvents = th?.ev.builds[th.ev.builds.length - 1]?.events, lastCount = lastEvents?.length ?? 0;
  const picturesIn = useMemo(() => !lastEvents || lastEvents.some((e) => e.type === 'late.done' || (e.type === 'done' && (!e.ok || !e.late))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the events change by being added to
    [lastEvents, lastCount]);
  const snapping = !!live.webUrl && !picturesIn;

  // a press on a tile: a live one is shown in the window (pressed again, the window follows the build); any other says why it can't be, for a moment
  const [why, setWhy] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => { if (!why) return; const t = window.setTimeout(() => setWhy(null), 2600); return () => clearTimeout(t); }, [why]);
  const liveRef = useRef(live);
  useLayoutEffect(() => { liveRef.current = live; });
  const onPress = useCallback((x: BoardTile, isLive: boolean) => {
    const l = liveRef.current;
    if (isLive) { l.pin(l.pinned === x.id ? null : x.id); return; }
    const text = x.chrome ? 'Shared by every page of this area' : x.phase === 'ready' && !l.webUrl ? 'Ready · it opens here as soon as the app answers' : WHY[x.phase];
    setWhy({ id: x.id, text });
  }, []);

  // a page named in the thread: its tile comes into view, lit for a moment
  const [lit, setLit] = useState<string | null>(null);
  useEffect(() => {
    const show = (e: Event) => {
      const id = (e as CustomEvent<string>).detail, el = id ? board.current?.querySelector<HTMLElement>(`[data-key="page:${CSS.escape(id)}"]`) : null;
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
      setLit(id);
    };
    window.addEventListener(SHOW_PAGE, show);
    return () => window.removeEventListener(SHOW_PAGE, show);
  }, [reduced]);
  useEffect(() => { if (!lit) return; const t = window.setTimeout(() => setLit(null), 1800); return () => clearTimeout(t); }, [lit]);

  // the board keeps the busy tiles in view: the crew's, else the page drafted last
  const lastDrafted = b?.drafting ? tiles[tiles.length - 1]?.key ?? null : null;
  const busyKeys = useCallback(() => (crew.length ? crew.map((m) => m.on) : lastDrafted ? [lastDrafted] : []), [crew, lastDrafted]);
  // (nothing at work at the end: the board is not moved for the crew any more, it goes back to its top)
  const overNow = state === 'done' || state === 'stopped' || state === 'failed' || th?.frame.launch === 'ready' || th?.frame.launch === 'stopped';
  useBusyInView(board, busyKeys, Math.round(size * 1.9), reduced, overNow);

  // the crew over the board: each on its tile (`crewAnchor`), going as the theater says when it leaves
  const thRef = useRef(th);
  useLayoutEffect(() => { thRef.current = th; });
  const anchorOf = useCallback((m: CrewMember) => crewAnchor(() => board.current)(m), []);
  const exitOf = useCallback((m: CrewMember) => { const t = thRef.current; return t ? crewExit(m, t.build, t.tracks) : 'gone'; }, []);

  // what is happening now
  // (the feed tells what happens once the board is revealed: not every tile's coming in)
  const feed = useFeed(revealing ? NO_TILES : tiles, live.live, epoch, t);
  const just = useJustReady(tiles, epoch, t);
  const scene = th?.frame.scene ?? null;
  const launch = scene === 'launch' && th && th.frame.launch !== 'ready' && th.frame.launch !== 'stopped' ? th.frame.caption.line : null;
  const mapLine = /(\d+) of (\d+)/.exec(th?.studio.spec.lanes.screens.text ?? '');
  const mapping = mapLine ? `${mapLine[1]} of ${mapLine[2]} pages mapped` : null;
  // the moment's own line, when no agent is at work: the site map being planned, the launch's step, the end
  const over = th?.frame.launch === 'ready' || th?.frame.launch === 'stopped' || state === 'done' || state === 'stopped' || state === 'failed';
  const seenBoard = shown?.seen ?? b;
  const nowLine = !th ? 'Opening the build' : launch ?? (over ? th.frame.caption.line || `${project.name} is live` : revealing ? `Laying out the site map: ${seenBoard?.total ?? 0} of ${real?.total ?? 0} pages`
    : scene === 'sitemap' ? (b?.drafting ? 'The planner is writing the site map' : b?.total ? (mapping ?? 'Mapping the pages') : 'The planner is reading your brief') : th.frame.caption.line);
  const nowLabel = th?.frame.launch === 'ready' || state === 'done' ? 'Live' : over ? 'Ended' : 'Now';

  // the person's character: on the live window's top edge
  const say = !th ? 'Opening the build' : scene === 'sitemap' ? (b?.drafting || !b?.total ? 'Planning the site map' : 'Mapping the pages') : live.webUrl ? 'Watching your app' : 'Watching the pages being built';
  const failedEl = useCallback(() => {
    const id = thRef.current?.build?.pages.find((p) => p.state === 'failed')?.id;
    return id ? board.current?.querySelector<HTMLElement>(`[data-key="page:${CSS.escape(id)}"]`) ?? null : null;
  }, []);
  // a narrow stage (a phone) can fold the window away, to read the board
  const [windowOpen, setWindowOpen] = useState(true);
  // what the window shows: over it, "Your app, live" only while the app answers there (never over "The app is asleep")
  const [shows, setShows] = useState<WindowShows>('none');
  const onFly = useStudioCharacter({ cinder, th, perch, outcome, watched, failed: failedEl, showing: live.showing, say, away: phone && !windowOpen, settled });
  // the burst: the crew comes in flying out of the person's character (where it watches from the window's top edge, else from that edge), and so does every
  // agent that joins it later, a wave at a time: one character becoming the crew (never while the board is still being revealed)
  const flying = !reduced && !overNow && (intro?.revealEnd == null || t >= intro.revealEnd - 300);
  const fromChar = useCallback(() => {
    // (where it is drawn: its body's hit box, in the layer that shows it; else where it perches)
    for (const sel of ['.k-creature-layer:not([hidden]) .k-creature__hit', '.k-cinder-layer:not([hidden]) .k-cinder-live__hit']) {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      if (r && r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) return { x: r.left + r.width / 2, y: r.top + r.height * .6 };
    }
    const r = perch.current?.getBoundingClientRect();
    return r && r.width ? { x: r.right - 64, y: r.top } : null;
  }, []);
  // each one in its place: the board says what its page is now, and the page gives under it as it lands
  const landings = useRef(new Set<number>());
  useEffect(() => { const ids = landings.current; return () => { for (const id of ids) clearTimeout(id); ids.clear(); }; }, []);
  const onLand = useCallback((m: CrewMember) => {
    setLanded((x) => (x.on.get(m.id) === m.on ? x : { epoch: x.epoch, on: new Map(x.on).set(m.id, m.on) }));
    const card = board.current?.querySelector(`[data-crew-anchor="${CSS.escape(m.on)}"]`)?.closest<HTMLElement>('.s-ps-cell__card');
    if (!card || reducedMotion()) return;
    card.removeAttribute('data-landed'); void card.offsetWidth; card.setAttribute('data-landed', '');
    const id = window.setTimeout(() => { landings.current.delete(id); card.removeAttribute('data-landed'); }, LANDED_MS);
    landings.current.add(id);
  }, []);
  const stageBox = useRef<HTMLDivElement>(null);
  const clipTo = useCallback(() => stageBox.current?.getBoundingClientRect() ?? null, []);
  const ended = state === 'done' || state === 'stopped' || state === 'failed';
  // the end card comes in at the top of the board, the areas gliding down to make its room
  const endIn = useGlided(board, ended && state !== 'done', reduced);

  return (
    <section
      ref={root} className={cn('s-ps', className)} data-scene={scene ?? ''} data-phone={phone || undefined} data-ended={ended || undefined} data-tech={tech || undefined}
      data-motion={reduced ? 'reduce' : undefined} aria-label="The pages being made" style={{ '--ps-size': `${size}px` } as CSSProperties}
    >
      <div className="s-ps__board-col">
        {/* (the summary stays once the app is live, all its pages ready: the board never jumps up under the end card) */}
        <div className="s-ps__lead"><Summary board={seenBoard} crew={crew} scene={scene} phase={th?.frame.map.phase ?? 'waiting'} mapping={mapping} catching={catching} live={state === 'done'} /></div>
        <div ref={stageBox} className="s-ps__stage">
          <div ref={board} className="s-ps__board" tabIndex={-1}>
            {endIn && <BuildEnd stage={stage} project={project} className="s-ps__end" />}
            {b && b.total > 0 ? b.areas.map((a) => {
              let n = 0;
              return (
                <AreaSection key={a.surface} area={a} tech={tech} book={book} wait={wait.has(`area:${a.surface}`)}>
                  {a.tiles.map((x) => {
                    const on = isLive(x.id);
                    return (
                      <Cell
                        key={x.key} tile={x} i={shown ? 0 : n++} live={on} showing={live.showing === x.id} pinned={live.pinned === x.id}
                        why={why?.id === x.id ? why.text : null} tech={tech} book={book} design={drawn} picture={pictureOf(x, on)} snapping={snapping} flash={lit === x.id} wait={wait.has(x.key)}
                        just={t - (just.get(x.id) ?? Number.NEGATIVE_INFINITY) < JUST_MS} room={rooms.has(x.key)} reduced={reduced} onPress={onPress}
                      />
                    );
                  })}
                </AreaSection>
              );
            }) : <Waiting />}
          </div>
        </div>
      </div>
      <div className="s-ps__live-col" data-open={windowOpen || undefined}>
        <div className="s-ps__live-head">
          <span className="s-ps__live-title">
            <span className="s-ps__live-dot" data-on={shows === 'live' ? '' : undefined} data-s={shows} aria-hidden="true" />
            {WINDOW_HEAD[shows]}
          </span>
          {phone && (
            <button type="button" className="k-btn k-btn--ghost k-btn--sm s-ps__fold" aria-expanded={windowOpen} onClick={() => setWindowOpen(!windowOpen)}>
              <span className="k-btn__label"><Icon name={windowOpen ? 'caret-up' : 'caret-down'} size="sm" />{windowOpen ? 'Hide' : 'Show'}</span>
            </button>
          )}
        </div>
        <div ref={perch} className="s-ps__window" data-key="live-window" data-cinder-perch="-64" hidden={phone && !windowOpen}>
          <LiveWindow live={live} project={project} className="s-ps__app" ready={b?.ready ?? 0} onShows={setShows} />
        </div>
        <Below>
          {/* while it is made: the launch, step by step (every page checked, the app generated, then started), else what is happening now. Once the app is
              live, only who to sign in as (demo-logins.tsx) */}
          {state === 'done' ? <DemoLogins live={live} />
            : launch && th ? (
              <div className="s-ps-now s-ps__launch">
                <LaunchSteps step={th.frame.launch} name={stage.name} className="w-full rounded-none border-0 bg-transparent p-0 shadow-none" />
              </div>
            ) : <NowStrip crew={crew} feed={feed} line={nowLine} label={nowLabel} />}
        </Below>
        <StudioFoot th={th} onDone={onDone} />
      </div>
      {/* (over the whole studio, so the crew can fly out of the person's character on the window; drawn only over the board otherwise) */}
      <CrewLayer crew={crew} anchorOf={anchorOf} exitOf={exitOf} size={size} from={flying ? fromChar : null} onFly={onFly} onLand={onLand} clip={clipTo} className="s-ps__crew" />
    </section>
  );
}

/** What is said over the live window, by what it shows. */
const WINDOW_HEAD: Record<WindowShows, string> = { none: 'Your app', starting: 'Your app, starting', asleep: 'Your app, asleep', live: 'Your app, live' };

/** The board before there is a page to show: the areas to come, drawn faintly, while the site map is planned. */
export function Waiting() {
  return (
    <div className="s-ps-waiting" aria-hidden="true">
      {[5, 4, 6].map((n, a) => (
        <div key={a} className="s-ps-waiting__area" style={{ '--a': a } as CSSProperties}>
          <span className="s-ps-waiting__head"><i /><i /></span>
          <span className="s-ps-waiting__grid">{Array.from({ length: n }, (_, k) => <i key={k} style={{ '--k': k } as CSSProperties} />)}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- the stage: the canvas, or the Pages Studio ---------- */

type StageProps = {
  stage: BuildStage; project: Project; detail: Detail;
  /** The Pages Studio is shown (else the canvas): the build's place (`studioOf`), or the person's pick of a step. */
  studio: boolean;
  /** The canvas, as the view draws it. */
  canvas: ReactNode;
  state: HeadState; outcome: Outcome; watched: boolean; cinder: CinderApi | null;
};

/**
 * An app's stage in the Build view: the canvas (its database, demo data and look), or the Pages Studio once the site map takes the stage, one crossfading into
 * the other (stage-swap.tsx: the canvas widening away as the studio settles in; a fade under reduced motion; the website's stage crossfades the same way). The
 * live window's state is the stage's, so it survives a visit to the canvas. A build that stops or fails before its pages says so over the canvas (build-end.tsx).
 */
export function AppStage({ stage, project, detail, studio, canvas, state, outcome, watched, cinder }: StageProps) {
  const live = useLiveWindow(stage, project);
  const reduced = useReducedMotion();
  const { shown, leaving } = useStageSwap(studio ? 'studio' : 'canvas', reduced);

  const router = useRouter(), q = useSearchParams();
  const setParams = useCallback((next: Record<string, string | null>) => {
    const p = new URLSearchParams(q.toString());
    for (const [k, v] of Object.entries(next)) { if (v === null) p.delete(k); else p.set(k, v); }
    router.replace(`?${p.toString()}`, { scroll: false });
  }, [q, router]);
  const onDone = () => setParams({ watch: null, sim: null, from: null, speed: null });
  const at = stateAt(stage, state);
  const endOnCanvas = shown === 'canvas' && (at === 'stopped' || at === 'failed');

  return (
    <StageSwap
      shown={shown} leaving={leaving} reduced={reduced}
      data-t={stage.th ? (stage.th.t / 1000).toFixed(1) : undefined} data-at={stage.th ? (stage.th.studio.at / 1000).toFixed(1) : undefined}
      canvas={() => <>
        {canvas}
        {endOnCanvas && <div className="s-stage__end"><BuildEnd stage={stage} project={project} /></div>}
      </>}
      studio={(settled) => (
        <PagesStudio
          stage={stage} project={project} detail={detail} live={live} state={state} outcome={outcome} watched={watched} cinder={cinder}
          settled={settled} onDone={onDone}
        />
      )}
    />
  );
}
