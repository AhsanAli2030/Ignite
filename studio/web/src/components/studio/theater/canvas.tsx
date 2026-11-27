'use client';

/**
 * The canvas: the one world the Brief view and the Build view draw an app on (one-canvas design §3), with its camera.
 * React Flow draws the world and moves the camera; everything in it is laid out by `layoutWorld` (lib/studio/theater/world.ts)
 * and drawn by ./nodes.tsx in Kiln, the interview's film by ./film-nodes.tsx (the app, its parts, its people, the parts' lanes of the
 * workflows: docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5).
 *
 * The contract (what the Brief view and the Build view give it):
 * - `input`: the world's inputs: the `spec` (a `SpecState`: the Brief compiled by `compileSkeleton`, or a Spec run folded by
 *   `foldSpec`), the `brief`, the plan's pages being drafted (`drafted`, none once `spec.screens` has them), the Build's
 *   pages (`built`), the app's `name`, and the Spec's first demo rows (`sample`) when the Brief carries none; the regions drawn
 *   (`regions`, all by default: the Brief view's are the film's), the film when the caller stages it (`film`, else the Brief's), and a
 *   phone's layout (`narrow`). The world is laid out again only when what it holds changes (`worldShape`), debounced 250 ms and never
 *   during a camera flight; a region's box, a workflow's slot and a lane only grow, so it does not jump as the interview adds to it.
 * - `detail`: Simple or Technical. Only a table's face (and so its size) differs: its fields in words, or its columns and types.
 * - `reveal`: when each piece appears, by key, on the clock `t`: a piece whose time has not come is hidden; a piece whose
 *   time came less than `ENTER_MS` ago draws in. A key not in the map is shown. `'shown'` (the default) shows everything.
 *   The keys: `region:<intro|roles|workflows|data|look|demo|pages>`, the film's `intro` (the app, with its parts `intro:name`,
 *   `intro:line`, `intro:chip:<i>`, `intro:story`, which have no piece of their own), `role:<Brief role key>`, `module:<part>` (a module's card's head),
 *   `lane:<part>` (the card's body, its workflows inside), `flows:<part>` (its one-step actions), `flow:<workflow>`, `state:<workflow>:<STATE>`,
 *   `move:<workflow>:<FROM>><TO>:<action>`, `token:<workflow>` (a token walks its happy path from then), `flows:other` (a world with no film),
 *   `table:<Model>`, `base` (the sign-in tables), `rel:<Model.field>`, `look:direction`, `look:swatch:<colour>`,
 *   `look:type`, `look:name`, `look:wash`, `counts`, `demo:<Model>:<row>`, `person:<email>`, `area:<surface>`,
 *   `page:<id>`. (lib/studio/theater/reveal.ts `revealOf` makes the map from the director's schedule; lib/studio/brief/stage.ts `actsOf` the film's.)
 * - Arrival, change and leaving are the canvas's own: when the world changes, a piece that is new draws in at that moment
 *   (unless `reveal` times it), a piece whose content changed plays its change (a move re-colours and redraws, a renamed
 *   state retypes its name, a table or a card passes a ring), and a piece that is gone stays where it was while it leaves
 *   (`LEAVE_MS`: it fades, its line undraws), then is dropped. After any change to a workflow, a token walks its new happy path.
 * - `t`: the clock `reveal` is read on (ms). Without it the canvas keeps its own (the page's clock), ticking only while
 *   something moves.
 * - `camera`: `'fit'` (the default: the whole world scaled to fit the pane and centred, fitted again when the world or the
 *   pane changes), a region or the director's aim (`{ region, focus?, zoom? }`, `focus` a table, workflow, page, part (`modules`) or role (`roles`) id: that
 *   piece, or with `zoom: 'region'` the region where it can be read whole and else the piece), or
 *   a piece (`{ key }`). The world is the same in every pane but a phone's (world.ts: row one, then the site map; a phone's one under another, the film's
 *   scenes 600 wide, `input.narrow`): the pane only changes what the camera frames.
 *   At rest the camera frames one thing, fitted and centred inside `insets`, never further than `FLOOR` (a 15 px word is 12 px on screen) but on the
 *   whole world (`{ region: 'storyboard' }`, Overview, small on purpose) and on a scene of the film (`{ region: 'intro' | 'roles' }`), framed
 *   whole down to `SCENE_FLOOR` (its words are 20 px or more), and the film's modules (a module's card, the modules' region) down to `CARDS_FLOOR`. What does not fit at its floor is framed on the part that
 *   matters: where the world last changed in it (centred on that change where it fits, else from its top left), else its lead (the data model's busiest
 *   table), else its own top left (its heading); the rest is reached by panning. `'fit'` frames `rest` where one is given and drawn (whether the whole world
 *   fits or not), else the first region (the film's first scene, at its own floor) when the whole world does not fit at the floor, as it does not in any pane but a
 *   wide one.
 *   Flights are smooth (a zoom out and in, longer for farther), one at a time (a new aim takes over from where the camera is); the world is never
 *   laid out again during one. A pane that changes size frames the same thing again at once, where it was, as it moves (no flight). With reduced
 *   motion flights cut, with a short crossfade.
 * - `rest`: what `'fit'` frames in place of the whole world (the Brief view: where its film left the camera, the last scene it played; at rest it stays there).
 * - `clear`: what the camera keeps clear of besides `insets` for a while (the Build view's close-up): it moves the frame, never the layout.
 * - `follow` and `onTakeOver`: the camera follows its aim until the person moves it themselves (a drag or a scroll); then
 *   `onTakeOver` is called. Without `follow` the canvas decides: it follows again when its aim or the world changes.
 * - `live`: what a running build adds, many times a second: the app's `design` (else the Spec's look, else the Brief's),
 *   whether the canvas has taken the app's `accent`, whether the page cards have `grown` into frames, the site map's
 *   `mapPhase`, the Build's `pages` by id (else `input.built`), the writers' `drafts`, `mapped` times, the page in
 *   `focus`, the look agent's `thinking`, the `mappers` on pages.
 * - `onPress(key, el)`: a press on a piece (a piece opens its sentence on the Brief view, its file in Technical on the Build view). The press also opens
 *   the piece's facts beside it (./inspect.tsx), and the pointer on a piece lights it with what it is joined to; the camera never moves for either.
 * - `onOpen(page, el)`: a page's facts offer Open (the Build view's page zoom, from the card `el`).
 * - `reduced`: hold still (end states, camera cuts). The caller reads the person's setting (`useReducedMotion`).
 * - `still`: the world changes without playing it (an answer's preview on the Brief view): nothing arrives, changes or leaves,
 *   nothing glides, the camera cuts (to where it differs, when what is framed is too big to read whole); and the world is not kept (what comes after is compared with, and grows from, the world before
 *   it). Keep it on until the first world laid out after the preview has been applied.
 * - `cut`: the camera cuts instead of flying while it is on, and the world plays as ever (the Brief view's film played again from nothing: nothing to fly over).
 * - `cardsFloor`: how far the film's modules may be framed (`CARDS_FLOOR` unless given): the Brief view frames a module's card whole in a narrow pane.
 * - `onApply(at, keys)`: a world laid out from a new `input` is on the canvas, at `at` on the canvas's clock (a director times what
 *   follows from it), with the keys of what arrived, changed and left in it (none for the first world or a preview's): where a director shows the change.
 * - `overlay(world)`: what the caller draws over the world, in the world's own coordinates (the Brief view's question notes).
 * Every piece carries `data-key` (its key above) and `data-cinder-perch` (the character sits on it). The canvas is `data-cinder-whole`: the character
 * stands whole on its pieces, in front of them, never sunk behind a card's edge (creature/live.ts `sizeAt`).
 */
import '@xyflow/react/dist/style.css';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Background, BackgroundVariant, ReactFlow, ReactFlowProvider, ViewportPortal, useReactFlow, type Edge, type Node } from '@xyflow/react';
import { useTheme } from 'next-themes';
import { machineOf, workflowKey, type DesignTokens } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import { happyPath } from '@/components/studio/spec/workflow-model';
import { introSig, moduleSig, roleSig } from '@/lib/studio/brief/film';
import { PACE, paceVars } from '@/lib/studio/brief/stage';
import type { Detail } from '@/lib/studio/detail';
import { LANE_PAD, bandOf, isScene } from '@/lib/studio/theater/film-world';
import { isSiteScene } from '@/lib/studio/theater/site-film-world';
import { siteFilmNodeTypes } from './site-film-nodes';
import { roleIndex } from '@/lib/studio/theater/links';
import { roleBook } from '@/lib/studio/theater/roles';
import type { PageDraft, RegionKey } from '@/lib/studio/theater/types';
import { REGION_TITLE, ROWS, layoutWorld, worldShape, type Rect, type World, type WorldEdge, type WorldInput, type WorldNode } from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { buildEdgeTypes, buildNodeTypes } from './build-nodes';
import { appVars } from './brand-mark';
import { filmNodeTypes } from './film-nodes';
import { Lights, PiecePopover, pieceOf } from './inspect';
import { edgeTypes, nodeTypes, tokenSpan } from './nodes';
import { ENTER_MS, LEAVE_MS, useStage, type StageState } from './store';

/** Every piece the world has, the interview's film's and the Build's technical film's (./build-nodes.tsx: the database, the demo data, the look) with the rest. */
const NODE_TYPES = { ...nodeTypes, ...filmNodeTypes, ...buildNodeTypes, ...siteFilmNodeTypes };
const EDGE_TYPES = { ...edgeTypes, ...buildEdgeTypes };

export type CameraAim = 'fit' | { region: RegionKey | 'storyboard'; focus?: string; zoom?: 'storyboard' | 'region' | 'item' | 'whole' } | { key: string };
export type Insets = { top: number; right: number; bottom: number; left: number };
export type Live = Pick<StageState, 'accent' | 'grown' | 'mapPhase' | 'drafts' | 'mapped' | 'focus' | 'thinking' | 'mappers' | 'db'> & { design: DesignTokens | null; pages: Record<string, BuildPage> };

export type CanvasProps = {
  input: Omit<WorldInput, 'detail'>;
  detail: Detail;
  reveal?: Record<string, number> | 'shown';
  t?: number;
  camera?: CameraAim;
  rest?: CameraAim;
  /**
   * `keep`: an aim at something not laid out yet (a workflow just written, a scene arriving) keeps the camera where it is until it is there, rather
   * than framing the whole world (the Brief view's film: a flight back to Step 1 and on again read as the camera wandering).
   */
  keep?: boolean;
  follow?: boolean;
  onTakeOver?: () => void;
  insets?: Insets;
  clear?: Insets;
  live?: Partial<Live>;
  onPress?: (key: string, el: HTMLElement) => void;
  onOpen?: (page: string, el: HTMLElement) => void;
  reduced?: boolean;
  still?: boolean;
  /** The camera cuts instead of flying while this is on (the world plays as ever): a film played again from nothing has nothing to fly over (the Brief view's). */
  cut?: boolean;
  /** How far the film's modules (a module's card, the modules' region) may be framed: `CARDS_FLOOR` unless given (the Brief view frames a card whole in a narrow pane). */
  cardsFloor?: number;
  onApply?: (at: number, keys: string[]) => void;
  overlay?: (world: World) => ReactNode;
  className?: string;
};

/**
 * `alt`: what is framed instead when this is too big to read whole (the whole world: the part that matters now; a region: the piece in it that does).
 * `zones`: the whole world's regions, for a world changed without playing (a preview) to frame the one its change is in.
 * `lead`: what a region too big to read whole is framed on when nothing changed in it lately.
 * `zoom`: how close it may be framed, and how far (`floorOf`): `scene` is a scene of the interview's film, read whole from further than a region is.
 * `stay`: `alt` is where a play left the camera (`rest`): framed at rest even when the whole world fits (a new project's app alone is not framed closer once
 * its scene has played).
 * `rest`: this is that place: at rest a card's or a lane's head is never cut, so what does not fit is framed from its head (its top left), never on a change.
 */
type Target = { key: string; rect: Rect; zoom: 'fit' | 'storyboard' | 'region' | 'scene' | 'cards' | 'item' | 'whole'; alt?: Target; zones?: Target[]; lead?: Rect; stay?: boolean; rest?: boolean };
const MAX_ZOOM: Record<Target['zoom'], number> = { fit: 1, storyboard: 0.55, region: 0.9, scene: 0.9, cards: 0.9, item: 1.25, whole: 0.9 };
/** The zoom the camera is never further than at rest (Overview apart): a 15 px word (a state's name, a table's field) is 12 px on screen. */
export const FLOOR = 0.8;
/** The same for a scene of the interview's film (lib/studio/theater/film-world.ts): its words are 22 px or more, so 12 px on screen here too, the scene whole. */
export const SCENE_FLOOR = 0.55;
/** The same for the film's modules (a module's card, the modules' region): a card as wide as its workflows side by side is framed across, its names read. */
export const CARDS_FLOOR = 0.7;
/** The same for a region taken in whole (the Build's overview of its schema, its demo data, its look): seen at once, not read word by word. */
export const WHOLE_FLOOR = 0.3;
/** The zoom a target is never framed further than: Overview's (small on purpose), a film scene's, the modules' cards', a region taken in whole, else `FLOOR`. */
const baseFloor = (t: Target, cards = CARDS_FLOOR) => (t.zoom === 'storyboard' ? 0.02 : t.zoom === 'scene' ? SCENE_FLOOR : t.zoom === 'cards' ? cards : t.zoom === 'whole' ? WHOLE_FLOOR : FLOOR);
/** A frame this narrow or less (a phone's pane, inside its insets) never cuts what it frames at its sides. */
const PHONE_ROOM = 600;
/** How far a phone's frame may go to show a card whole across (words smaller than the reading floor, but no card cut at its sides). */
const PHONE_FLOOR = 0.3;
/**
 * The floor in a frame `iw` wide: the target's own (`baseFloor`), but in a phone's frame it gives way until the piece the target is about fits across (its
 * lead, the newest of what it holds, else itself with its margins): a scene's first frame shows its whole card at a phone's width too.
 */
const floorOf = (t: Target, cards = CARDS_FLOOR, iw = Infinity) => {
  const f = baseFloor(t, cards);
  return iw > PHONE_ROOM ? f : Math.max(Math.min(f, PHONE_FLOOR), Math.min(f, iw / Math.max(1, (t.lead ?? t.rect).width)));
};
/** How a region is framed: a scene of the film whole down to its own floor, the film's modules (`cards`: a world with modules' cards in it), any other as a region. */
const zoomOf = (k: RegionKey | 'storyboard', world?: World): 'scene' | 'cards' | 'region' => (isScene(k) || isSiteScene(k) ? 'scene' : k === 'workflows' && world?.nodes.some((n) => n.type === 'lane') ? 'cards' : 'region');
const INSETS: Insets = { top: 32, right: 32, bottom: 32, left: 32 };
const NO_DRAFTS: Record<string, PageDraft> = {};
/** (React Flow lets a node or a move take the pointer only when something listens for its press) */
const noop = () => {};

/** A node's key: what `reveal`, `data-key` and the store know it by. */
const keyOf = (n: WorldNode) => ('key' in n.data ? n.data.key : n.type === 'region' ? `region:${n.data.region}` : n.id);
/** What a piece shows (not where): when it changes, the piece plays its change. */
function sigOf(x: WorldNode | WorldEdge): string {
  switch (x.type) {
    case 'table': return x.data.table.columns.map((c) => c.name).join(',');
    case 'machine': return [x.data.label, x.data.summary, x.data.roles.join('.'), x.data.caption ?? ''].join('|');
    // the film's pieces play a change only for what plays (lib/studio/brief/film.ts): words that only gained a full stop, or a page's title, update silently
    case 'intro': return introSig(x.data.intro);
    case 'module': return moduleSig(x.data.module);
    case 'role': return roleSig(x.data.role);
    // (a module's card's body plays no change of its own: its head, `module:<part>`, does)
    case 'lane': return '';
    case 'state': return [x.data.label, x.data.initial, x.data.final, x.data.loops.join('.')].join('|');
    case 'move': return [x.data.t.label, x.data.t.roles.join('.'), x.data.style, x.data.route.points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ')].join('|');
    case 'page': return [x.data.page.title, x.data.roles.join('.'), x.data.page.map?.sections.length ?? 0].join('|');
    case 'area': return [x.data.title, x.data.role ?? ''].join('|');
    case 'flowsList': return JSON.stringify(x.data.items);
    case 'person': return x.data.name + x.data.roleName;
    case 'people': return x.data.people.map((p) => p.email).join(',');
    default: return '';
  }
}

/** The pieces of a world by id, with their key and what they show (a link: where its tables are, so it redraws when they move). */
function piecesOf(w: World) {
  const at = new Map(w.nodes.map((n) => [n.id, `${Math.round(n.position.x)},${Math.round(n.position.y)}`]));
  return new Map<string, { key: string; sig: string; piece: WorldNode | WorldEdge }>([
    ...w.nodes.map((n) => [n.id, { key: keyOf(n), sig: sigOf(n), piece: n }] as const),
    ...w.edges.map((e) => [e.id, { key: e.data.key, sig: e.type === 'relation' ? `${at.get(e.source)}>${at.get(e.target)}` : sigOf(e), piece: e }] as const),
  ]);
}

/** What changed from one world to the next, at `now`: pieces arrived, changed and gone, and the workflows they belong to. */
export function diffWorlds(prev: World, next: World, now: number) {
  const a = piecesOf(prev);
  const b = piecesOf(next);
  const arrived: Record<string, number> = {};
  const changed: Record<string, number> = {};
  const gone: (WorldNode | WorldEdge)[] = [];
  const touched = new Set<string>();
  const machineOfKey = (k: string) => (/^(state|move|flow):/.test(k) ? k.split(':')[1] : null);
  const statesIn = new Map<string, { left: string[]; came: string[] }>();
  for (const [id, x] of b) {
    const old = a.get(id);
    if (!old) arrived[x.key] = now;
    else if (old.sig !== x.sig) changed[x.key] = now;
    else continue;
    const m = machineOfKey(x.key);
    if (m) touched.add(m);
    if (!old && x.piece.type === 'state') { const s = statesIn.get(m!) ?? { left: [], came: [] }; s.came.push(x.key); statesIn.set(m!, s); }
  }
  const nextKeys = new Set([...b.values()].map((x) => x.key));
  for (const [id, x] of a) {
    if (b.has(id) || nextKeys.has(x.key)) continue;
    gone.push(x.piece);
    const m = machineOfKey(x.key);
    if (m) touched.add(m);
    if (x.piece.type === 'state') { const s = statesIn.get(m!) ?? { left: [], came: [] }; s.left.push(x.key); statesIn.set(m!, s); }
  }
  // one state gone and one come in the same workflow at once is a state renamed: the new one retypes its name in place of arriving
  const renamed = new Set<string>();
  for (const { left, came } of statesIn.values()) {
    if (left.length !== 1 || came.length !== 1) continue;
    delete arrived[came[0]];
    changed[came[0]] = now;
    renamed.add(left[0]);
  }
  return { arrived, changed, gone: gone.filter((p) => !(p.type === 'state' && renamed.has(p.data.key))), touched: [...touched] };
}

/* ---------- the camera ---------- */

const meets = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** The latest of the world's last changes (`hots`, newest first; null for a world that changed nothing) that is in `t`'s box: the part of it inside. */
function hotIn(t: Target, hots: (Rect | null)[]): Rect | null {
  const o = hots.find((x): x is Rect => !!x && meets(x, t.rect));
  if (!o) return null;
  const r = t.rect, x = Math.max(o.x, r.x), y = Math.max(o.y, r.y);
  return { x, y, width: Math.min(o.x + o.width, r.x + r.width) - x, height: Math.min(o.y + o.height, r.y + r.height) - y };
}

/** The zoom that fits `t` whole in a pane of `iw` by `ih`, at no more than its kind allows. */
const fitOf = (t: Target, iw: number, ih: number) => Math.min(MAX_ZOOM[t.zoom], iw / Math.max(1, t.rect.width), ih / Math.max(1, t.rect.height));

/** What is framed from its head keeps this much room (px on screen) between the pane's edge and its head. */
const AIR = 48;
/**
 * Where the camera stands to frame `t` in a pane `w` by `h` less `ins`: fitted and centred, no closer than its kind allows, and never further than the
 * floor (but the whole world, Overview's). Along an axis it does not fit at the floor it is framed from its head (its heading, its card's top), `AIR` clear
 * of the pane's edge, unless the world changed in it lately further on (`on`: what arrived or changed there, starting past the first half of the frame):
 * then centred on that change where the change fits, else from the change's start (with the same air); the frame kept inside `t`.
 */
function viewOf(t: Target, w: number, h: number, ins: Insets, on: Rect | null, cards = CARDS_FLOOR) {
  const iw = Math.max(1, w - ins.left - ins.right), ih = Math.max(1, h - ins.top - ins.bottom), r = t.rect;
  const z = Math.max(floorOf(t, cards, iw), fitOf(t, iw, ih));
  /** The world's edge of the frame (`room / z` long) along one axis, `c` the change's span on it, `inset` the room the pane keeps at that edge. */
  const start = (at: number, size: number, room: number, c: [number, number] | null, inset: number) => {
    const span = room / z;
    if (size * z <= room + 0.5) return at + size / 2 - span / 2;
    const air = Math.max(0, AIR - inset) / z, head = at - air;
    if (!c || c[0] - at <= span / 2) return head;
    const want = c[1] - c[0] <= span ? (c[0] + c[1]) / 2 - span / 2 : c[0] - air;
    return Math.min(at + size - span, Math.max(head, want));
  };
  // (the air is over its head: across, a target's own margins are its room)
  const x0 = start(r.x, r.width, iw, on && [on.x, on.x + on.width], AIR), y0 = start(r.y, r.height, ih, on && [on.y, on.y + on.height], ins.top);
  return { x: ins.left - x0 * z, y: ins.top - y0 * z, zoom: z };
}

/**
 * A cubic Bézier easing as a function of time (CSS's `cubic-bezier(x1, y1, x2, y2)`), for the camera's glides: the film's ease-out where a glide takes over
 * from a flight under way (it leaves at speed), the drawer's own curve where the camera makes room for the drawer.
 */
function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  const slope = (a: number, b: number, s: number) => 3 * a * (1 - s) ** 2 + 6 * (b - a) * s * (1 - s) + 3 * (1 - b) * s * s;
  return (t) => {
    if (t <= 0 || t >= 1) return Math.min(1, Math.max(0, t));
    let s = t;
    for (let i = 0; i < 6; i++) { const d = slope(x1, x2, s); if (Math.abs(d) < 1e-6) break; s -= (at(x1, x2, s) - t) / d; s = Math.min(1, Math.max(0, s)); }
    return at(y1, y2, s);
  };
}
/** The film's ease-out (app/globals.css `--ease-film`) and the drawer's (Kiln's `--ease-drawer`). */
const EASE_FILM = bezier(0.2, 0.8, 0.2, 1), EASE_DRAWER = bezier(0.32, 0.72, 0, 1);
/** The camera makes room for the Brief drawer in about the drawer's own time (it slides over `--dur-base`, 200 ms). */
const DRAWER_MS = 240;
/** A frame that moves by less than this (px on screen), and zooms by less than 3%, is where the camera is already: no flight for it. */
const NUDGE = 24;

function Camera({ target, hots, follow, insets, reduced, box, size, onFlying, onFitted, ready, still, cut = false, cardsFloor = CARDS_FLOOR, flewAt }: {
  target: Target | null; hots: (Rect | null)[]; follow: boolean; insets: Insets; reduced: boolean; box: React.RefObject<HTMLDivElement | null>; size: { w: number; h: number }; onFlying: (on: boolean) => void; onFitted: () => void; ready: boolean; still: boolean;
  /** Cut rather than fly (`CanvasProps.cut`). */
  cut?: boolean;
  /** The film's modules' floor (`CanvasProps.cardsFloor`). */
  cardsFloor?: number;
  /** When the last flight began (the page's clock): a move told with an older event is the flight's own, not the person's. */
  flewAt: React.RefObject<number>;
}) {
  const rf = useReactFlow();
  const last = useRef<string>('');
  const flown = useRef(false);
  const flight = useRef(0);
  const lastRect = useRef<Rect | null>(null);
  const lastAt = useRef(0);
  // when the flight under way lands (the page's clock; 0 for none): a change that comes meanwhile glides on from where the camera is, never cut to a snap
  const landsAt = useRef(0);
  // the flight's end, told to the canvas (cleared with the camera)
  const ending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (ending.current) clearTimeout(ending.current); }, []);
  // following again flies back even to the same place (the person may have moved away from it)
  const lastOf = useRef<{ key: string; w: number; h: number; spot: string; ins: string } | null>(null);
  useEffect(() => { if (!follow) { last.current = ''; lastOf.current = null; lastRect.current = null; } }, [follow]);
  useEffect(() => {
    const el = box.current;
    // a flight asked for before React Flow has its camera would be lost: wait until it is ready
    if (!ready || !target || !follow || !el) return;
    const { w, h } = size;
    if (!w || !h) return;
    // too big to read whole (the whole world, a region with a piece in focus): what matters now instead (a preview: the region it changes); at rest where a
    // play left the camera, whatever fits (`stay`)
    const iw = w - insets.left - insets.right;
    const fits = fitOf(target, iw, h - insets.top - insets.bottom) >= floorOf(target, cardsFloor, iw), newest = hots[0];
    const zone = still && newest ? target.zones?.find((z) => meets(z.rect, newest)) : undefined;
    const t = fits && !target.stay ? target : zone ?? target.alt ?? target;
    // (where the world last changed, else the lead, counts only for what is too big to read whole; at rest, never: what the play left the camera on is
    // framed from its head, `viewOf`)
    const on = !t.rest && fitOf(t, iw, h - insets.top - insets.bottom) < floorOf(t, cardsFloor, iw) ? hotIn(t, hots) ?? t.lead ?? null : null;
    const spot = on ? `${Math.round(on.x)},${Math.round(on.y)}` : '';
    const ins = [insets.left, insets.right, insets.top, insets.bottom].join(',');
    const sig = [t.key, ...[t.rect.x, t.rect.y, t.rect.width, t.rect.height].map(Math.round), w, h, ins, spot].join('|');
    if (sig === last.current) return;
    const was = lastOf.current, r0 = lastRect.current;
    const same = !!was && !!r0 && !still && was.key === t.key;
    const moved = r0 ? Math.max(...[t.rect.x - r0.x, t.rect.y - r0.y, t.rect.width - r0.width, t.rect.height - r0.height].map(Math.abs)) : Infinity;
    const paneMoved = !!was && (was.w !== w || was.h !== h), insMoved = !!was && was.ins !== ins;
    // the pane alone changed size (a split dragged or folded, a panel opened beside it, the window): the same thing framed again at once, where it was,
    // frame by frame as the pane moves (a flight would trail behind it)
    const resized = same && paneMoved && !insMoved && moved < 0.5;
    // what is drawn over the canvas changed (the Brief drawer opened or closed: the frame beside it): the camera makes room in the drawer's own time
    const drawer = same && insMoved && !paneMoved && moved < 0.5;
    // the same place, a little bigger (a page drafted, a row added): a few pixels never fly (`NUDGE`); more fly again only now and then, for a real change
    if (same && !paneMoved && !insMoved && was.spot === spot) {
      if (moved < NUDGE) return;
      const grew = Math.max(Math.abs(t.rect.width - r0.width) / Math.max(1, r0.width), Math.abs(t.rect.height - r0.height) / Math.max(1, r0.height));
      if (grew < 0.15 && Date.now() - lastAt.current < 3500) return;
    }
    const first = !flown.current;
    const vp = viewOf(t, w, h, insets, on, cardsFloor);
    const cur = rf.getViewport();
    const now = performance.now(), flying = landsAt.current > now;
    // already there (within a nudge): no flight, the frame kept as it is (a later change measures from what was framed then)
    if (!first && !resized && !drawer && !flying && Math.abs(vp.x - cur.x) < NUDGE && Math.abs(vp.y - cur.y) < NUDGE && Math.abs(Math.log((vp.zoom || 1) / (cur.zoom || 1))) < 0.03) {
      last.current = sig;
      lastOf.current = { key: t.key, w, h, spot, ins };
      return;
    }
    flown.current = true;
    last.current = sig;
    lastOf.current = { key: t.key, w, h, spot, ins };
    lastRect.current = t.rect;
    lastAt.current = Date.now();
    // longer for farther: across the canvas, or a big change of zoom
    const far = Math.hypot(vp.x - cur.x, vp.y - cur.y) / Math.max(w, h) + Math.abs(Math.log((vp.zoom || 1) / (cur.zoom || 1)));
    const flightMs = Math.round(Math.min(PACE.fly[1], PACE.fly[0] + far * 420));
    // how it moves: cut (the first frame, reduced motion, a preview, a replay from nothing); a pane resized follows it at once, unless a flight is under way:
    // then that flight glides on to the new frame in the time it had left (never cut to a snap); the drawer's room in the drawer's time; else a flight
    const cutNow = first || reduced || still || cut;
    const mode: 'cut' | 'glide' | 'drawer' | 'fly' = cutNow ? 'cut' : resized ? (flying ? 'glide' : 'cut') : drawer ? (flying ? 'glide' : 'drawer') : 'fly';
    const duration = mode === 'cut' ? 0 : mode === 'glide' ? Math.max(DRAWER_MS, Math.round(landsAt.current - now)) : mode === 'drawer' ? DRAWER_MS : flightMs;
    const id = ++flight.current;
    // reduced motion: a cut, under a short crossfade
    if (reduced && !first && !resized) { el.classList.remove('world-cut'); void el.offsetWidth; el.classList.add('world-cut'); }
    if (first) onFitted();
    // (a cut ends any flight it interrupts)
    onFlying(!!duration);
    flewAt.current = now;
    landsAt.current = duration ? now + duration : 0;
    void rf.setViewport(vp, mode === 'fly' ? { duration, interpolate: 'smooth' } : { duration, interpolate: 'linear', ease: mode === 'drawer' ? EASE_DRAWER : EASE_FILM });
    if (ending.current) clearTimeout(ending.current);
    ending.current = duration ? setTimeout(() => { ending.current = null; if (flight.current === id) onFlying(false); }, duration + 60) : null;
  });
  return null;
}

function targetOf(world: World, aim: CameraAim, rest?: CameraAim, keep = false): Target | null {
  if (aim === 'fit') {
    // (the first region, when nothing matters more: the film's first scene, framed as a scene)
    const first = ROWS.find((k) => world.regions[k]);
    const kept = rest && rest !== 'fit' ? targetOf(world, rest) : null;
    const alt = kept ? { ...kept, rest: true } : first ? { key: first, rect: world.regions[first]!, zoom: zoomOf(first, world) } : null;
    const zones = ROWS.flatMap((k) => (world.regions[k] ? [{ key: k, rect: world.regions[k]!, zoom: zoomOf(k, world) }] : []));
    // (where a play left the camera, while it is in the world: the camera stays there at rest)
    const stay = !!rest && rest !== 'fit' && !!alt && alt.key !== 'fit';
    return { key: 'fit', rect: world.storyboard, zoom: 'fit', zones, ...(alt ? { alt } : {}), ...(stay ? { stay } : {}) };
  }
  if ('key' in aim) {
    const n = world.nodes.find((x) => keyOf(x) === aim.key);
    // (a module's card is framed across: it is too wide to frame at a workflow's floor)
    return n ? { key: aim.key, rect: itemOf(world, n), zoom: n.type === 'lane' || n.type === 'module' ? 'cards' : 'item' } : keep ? null : targetOf(world, 'fit');
  }
  if (aim.region === 'storyboard' || aim.zoom === 'storyboard') return { key: 'storyboard', rect: world.storyboard, zoom: 'storyboard' };
  // (a region taken in whole: the Build's overviews)
  if (aim.zoom === 'whole' && world.regions[aim.region]) return { key: `${aim.region}:whole`, rect: world.regions[aim.region]!, zoom: 'whole' };
  // (the database's card and the tables drawn so far, `+A,B`: framed together, the newest the lead where they no longer fit at a scene's floor)
  if (aim.region === 'data' && aim.focus?.startsWith('+')) {
    const ns = ['dbcard', ...aim.focus.slice(1).split(',').map((k) => `t:${k}`)].map((id) => world.nodes.find((n) => n.id === id)).filter((n): n is WorldNode => !!n);
    if (ns.length) {
      const x = Math.min(...ns.map((n) => n.position.x)) - 60, y = Math.min(...ns.map((n) => n.position.y)) - 60;
      const rect = { x, y, width: Math.max(...ns.map((n) => n.position.x + n.width)) + 60 - x, height: Math.max(...ns.map((n) => n.position.y + n.height)) + 60 - y };
      const last = ns[ns.length - 1];
      return { key: `data:+${ns.length}`, rect, zoom: 'scene', lead: { x: last.position.x - 60, y: last.position.y - 60, width: last.width + 120, height: last.height + 120 } };
    }
  }
  if (aim.focus) {
    // (the database's card is `db` in the data model; the demo data's and the look's pieces by their own ids)
    const id = aim.region === 'data' ? (aim.focus === 'db' ? 'dbcard' : `t:${aim.focus}`) : aim.region === 'demo' || aim.region === 'look' ? aim.focus : aim.region === 'workflows' ? `wf:${aim.focus}` : aim.region === 'modules' ? `m:${aim.focus}` : aim.region === 'roles' ? `r:${aim.focus}` : `pg:${aim.focus}`;
    const n = world.nodes.find((x) => x.id === id), r = world.regions[aim.region];
    // the region where it can be read whole, else the piece (`zoom: 'region'`); the piece (`zoom` none or `item`)
    const item: Target | null = n ? { key: id, rect: itemOf(world, n), zoom: 'item' } : null;
    // (followed down a region, the piece is framed no closer than the region is: its neighbours stay in view)
    if (item) return aim.zoom === 'region' && r ? { key: aim.region, rect: r, zoom: zoomOf(aim.region, world), alt: { ...item, zoom: zoomOf(aim.region, world) } } : item;
  }
  const r = world.regions[aim.region], lead = aim.region === 'data' ? hubOf(world) : undefined;
  // (a region not drawn yet: the frame at rest until it is)
  return r ? { key: aim.region, rect: r, zoom: zoomOf(aim.region, world), ...(lead ? { lead } : {}) } : keep ? null : targetOf(world, 'fit');
}

/**
 * A piece's frame: the piece and a margin round it; up to its region's top for a piece that stands right under the region's heading (a workflow's card, a
 * module's first card), and up to its module's card's top for one right inside its body (a workflow in a module's card: the module's name stays in view),
 * so the heading is not cut.
 */
function itemOf(world: World, n: WorldNode): Rect {
  const r = { x: n.position.x - 60, y: n.position.y - 60, width: n.width + 120, height: n.height + 120 };
  const under = (x: Rect, band: number) => n.position.x >= x.x && n.position.x < x.x + x.width && n.position.y >= x.y && n.position.y - x.y <= band + 1;
  // (a region's heading band: a film region's as tall as its eyebrow, its title and its line, world.ts `bandOf`; any other's `REGION_TITLE`)
  const g = world.nodes.flatMap((x) => (x.type === 'region' ? [{ x: x.position.x, y: x.position.y, width: x.width, height: x.height, band: x.data.eyebrow ? bandOf(x.data.line ?? '', x.width - 96, x.data.title) + 8 : REGION_TITLE }] : [])).find((x) => under(x, x.band))
    ?? world.nodes.flatMap((x) => (x.type === 'lane' && x.id !== n.id && `module:${x.data.key.slice(5)}` !== keyOf(n) ? [{ x: x.position.x, y: x.position.y, width: x.width, height: x.height, band: x.data.head + LANE_PAD }] : [])).find((x) => under(x, x.band));
  return g ? { ...r, y: g.y, height: r.y + r.height - g.y } : r;
}

/** The data model's busiest table (the one most links meet; the sign-in tables apart): where the data model is framed when nothing in it changed lately. */
function hubOf(world: World): Rect | undefined {
  const links = new Map<string, number>();
  for (const e of world.edges) if (e.type === 'relation') for (const id of [e.source, e.target]) links.set(id, (links.get(id) ?? 0) + 1);
  const hub = world.nodes.filter((n) => n.type === 'table' && !n.data.base).sort((a, b) => (links.get(b.id) ?? 0) - (links.get(a.id) ?? 0))[0];
  return hub && { x: hub.position.x, y: hub.position.y, width: hub.width, height: hub.height };
}

/* ---------- the canvas ---------- */

function CanvasIn({ input, detail, reveal = 'shown', t, camera = 'fit', rest, keep = false, follow, onTakeOver, insets = INSETS, clear, live, onPress, onOpen, reduced = false, still = false, cut = false, cardsFloor = CARDS_FLOOR, onApply, overlay, className }: CanvasProps) {
  // the frame: the pane less `insets` and `clear` (the layout reads `insets` alone)
  const frame = clear ? { top: Math.max(insets.top, clear.top), right: Math.max(insets.right, clear.right), bottom: Math.max(insets.bottom, clear.bottom), left: Math.max(insets.left, clear.left) } : insets;
  const { resolvedTheme } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [flying, setFlying] = useState(false);
  // the world is shown once the camera has framed it (before that it is laid out at its own size, in a corner)
  const [fitted, setFitted] = useState(false);
  const flyingRef = useRef(false);
  const flewAt = useRef(-1);
  useEffect(() => { flyingRef.current = flying; }, [flying]);

  // the pane's size: what the camera frames is framed again when it changes
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // the clock: the caller's, else the page's own, ticking only while something moves
  const [own, setOwn] = useState(0);
  const until = useRef(0);
  // (read when a layout lands, which may be a flight after it was asked for: the caller's clock as it is then, not as it was)
  const tNow = useRef(t);
  tNow.current = t;
  const now = useCallback(() => tNow.current ?? performance.now(), []);
  const clock = t ?? own;

  // the world: the same in every pane (the pane changes what the camera frames, not where anything is). The first layout at once, later ones settle for
  // 250 ms (a turn lands in bursts) and wait out any flight
  const full = useMemo<WorldInput>(() => ({ ...input, detail }), [input, detail]);
  const shape = worldShape(full);
  const [world, setWorld] = useState<World | null>(null);
  const [arrived, setArrived] = useState<Record<string, number>>({});
  const [changed, setChanged] = useState<Record<string, number>>({});
  const [gone, setGone] = useState<{ piece: WorldNode | WorldEdge; at: number }[]>([]);
  // where the world last changed (the last few, newest first): what the camera frames of a piece too big to read whole
  const [hots, setHots] = useState<(Rect | null)[]>([]);
  const addHot = (r: Rect | null) => setHots((x) => (!r && !x[0] ? x : [r, ...x].slice(0, 4)));
  const last = useRef<World | null>(null);
  // read when a layout lands, not when it was asked for
  const stillRef = useRef(still);
  const onApplyRef = useRef(onApply);
  useEffect(() => { stillRef.current = still; onApplyRef.current = onApply; });
  useEffect(() => {
    let off = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const apply = (w: World) => {
      if (off) return;
      if (flyingRef.current && !stillRef.current) { timer = setTimeout(() => apply(w), 300); return; }
      // a preview's world is drawn, not kept
      // (where it differs from the world kept is where the camera looks, when what it frames is too big to read whole: the preview's pieces)
      if (stillRef.current) { if (last.current) addHot(hotOf(last.current, w, diffWorlds(last.current, w, 0))); setWorld(w); onApplyRef.current?.(now(), []); return; }
      const prev = last.current;
      last.current = w;
      let keys: string[] = [];
      if (prev) {
        const at = now();
        const d = diffWorlds(prev, w, at);
        keys = [...Object.keys(d.arrived), ...Object.keys(d.changed), ...d.gone.map((p) => (p.type === 'region' ? `region:${p.data.region}` : p.data.key))];
        // a workflow that changed: its token walks the new way through once the change has drawn
        const paths = pathsOf(full);
        for (const m of d.touched) if (paths[m]) d.arrived[`token:${m}`] = at + 900;
        until.current = Math.max(until.current, at + ENTER_MS + 900 + Math.max(0, ...d.touched.map((m) => tokenSpan(paths[m]?.length ?? 0))), at + LEAVE_MS);
        setArrived((x) => ({ ...x, ...d.arrived }));
        addHot(hotOf(prev, w, d));
        setChanged((x) => ({ ...x, ...d.changed }));
        setGone((x) => [...x.filter((g) => at - g.at < LEAVE_MS && !w.nodes.some((n) => n.id === g.piece.id) && !w.edges.some((e) => e.id === g.piece.id)), ...d.gone.map((piece) => ({ piece, at }))]);
        if (tNow.current === undefined) setOwn(at);
      }
      setWorld(w);
      onApplyRef.current?.(now(), keys);
    };
    timer = setTimeout(() => { void layoutWorld(full, last.current?.reserve).then(apply); }, last.current ? 250 : 0);
    return () => { off = true; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` stands for what changes the layout
  }, [shape]);

  // the page's own clock runs while something arrives, changes, walks or leaves: it wakes when the next reveal is due (a piece lands on its time, and a
  // stagger stays even), else every 100 ms (a token walking, an entrance ending)
  const due = useRef<number[]>([]);
  useEffect(() => {
    if (t !== undefined || own >= until.current) return;
    let next = Infinity;
    for (const at of due.current) if (at > own && at < next) next = at;
    const id = setTimeout(() => setOwn(performance.now()), Math.min(100, Math.max(0, next - performance.now())));
    return () => clearTimeout(id);
  }, [t, own]);
  // a piece `reveal` times for later is something that moves too: the clock runs until it has drawn in (a token, until it has walked)
  const revealKey = reveal === 'shown' ? '' : JSON.stringify(reveal);
  useEffect(() => {
    if (t !== undefined || reveal === 'shown') return;
    const span = (k: string) => (k.startsWith('token:') ? tokenSpan(pathsOf(full)[k.slice(6)]?.length ?? 0) : 0);
    const end = Math.max(0, ...Object.entries(reveal).filter(([, at]) => Number.isFinite(at)).map(([k, at]) => at + ENTER_MS + span(k)));
    if (end <= until.current) return;
    until.current = end;
    setOwn(performance.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `revealKey` stands for `reveal`
  }, [revealKey, t]);
  // what left is drawn until its leaving has played (and forgotten at the next layout)
  const leaving = gone.filter((g) => clock - g.at < LEAVE_MS);

  // the stage store: what the nodes read, every tick
  const book = useMemo(() => roleBook(input.brief, input.spec.roles), [input.brief, input.spec.roles]);
  const paths = useMemo(() => pathsOf(full), [full]);
  const pages = useMemo(() => Object.fromEntries(input.built.map((p) => [p.id, p])), [input.built]);
  const roleOf = useMemo(() => (world ? roleIndex(world) : null), [world]);
  const design = live?.design ?? input.spec.look?.design ?? (input.brief?.look?.tokens as DesignTokens | undefined) ?? null;
  useEffect(() => {
    const shown = { ...arrived, ...(reveal === 'shown' ? {} : reveal) };
    // (what the clock wakes for: every reveal still to come)
    due.current = Object.values(shown).filter((at) => Number.isFinite(at) && at > clock);
    useStage.setState({
      t: clock,
      reveal: shown,
      changed,
      leaving: Object.fromEntries(leaving.map((g) => [g.piece.type === 'region' ? `region:${g.piece.data.region}` : g.piece.data.key, g.at])),
      reduced,
      detail,
      roles: book,
      design,
      accent: live?.accent ?? false,
      grown: live?.grown ?? false,
      mapPhase: live?.mapPhase ?? 'waiting',
      pages: live?.pages ?? pages,
      drafts: live?.drafts ?? NO_DRAFTS,
      mapped: live?.mapped ?? {},
      paths,
      focus: live?.focus ?? null,
      thinking: live?.thinking ?? null,
      mappers: live?.mappers ?? {},
      db: live?.db ?? null,
      roleMoves: roleOf?.moves ?? {},
      stateRoles: roleOf?.states ?? {},
    });
  });

  // what the person points at and presses (./inspect.tsx): a press opens a piece's facts (again: closes them); Esc closes them, then lets go of the roles
  // pressed on a workflow's card; a press outside the canvas closes them. All of it is the canvas's own: gone with it
  const kbd = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || box.current?.closest('[inert]')) return;   // (under a page zoomed into, Esc is the zoom's)
      const s = useStage.getState();
      if (s.open) { e.preventDefault(); useStage.setState({ open: null }); }
      else if (Object.values(s.roleFocus).some((x) => x.length) || s.peek) { e.preventDefault(); useStage.setState({ roleFocus: {}, peek: null }); }
    };
    const away = (e: PointerEvent) => { if (useStage.getState().open && !box.current?.contains(e.target as Element)) useStage.setState({ open: null }); };
    // a role named outside the canvas (the thread's role chips) is shown on every workflow it acts in, until it is let go
    const roleFrom = (e: Event) => { const role = (e as CustomEvent<{ role: string | null }>).detail?.role ?? null; useStage.setState((s) => (role ? { peek: { machine: '*', role } } : s.peek?.machine === '*' ? { peek: null } : {})); };
    window.addEventListener('studio:role-focus', roleFrom);
    // (the capture phase: a view's own Esc, the page zoom's or the brief's, hears it after the canvas has had it)
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', away);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('studio:role-focus', roleFrom);
      useStage.setState({ hover: null, open: null, roleFocus: {}, peek: null });
    };
  }, []);
  const onPointerOver = (e: React.PointerEvent) => {
    if ((e.target as Element).closest?.('[data-own-hover]')) return;   // the popover's and a card's roles light what they name themselves
    const k = pieceOf(e.target, box.current)?.key ?? null;
    if (k !== useStage.getState().hover) useStage.setState({ hover: k });
  };
  const onClick = (e: React.MouseEvent) => {
    const t = e.target as Element;
    if (t.closest?.('[data-own-hover]')) return;
    const p = pieceOf(t, box.current), ctl = t.closest?.('button, a, summary');
    if (!p || (ctl && ctl !== p.el && p.el.contains(ctl))) return;   // a control inside a piece is its own
    kbd.current = window.Kiln.byKey();
    onPress?.(p.key, p.el);
    useStage.setState((s) => ({ open: s.open === p.key ? null : p.key }));
  };

  // the camera: its aim, until the person takes it; without `follow` from the caller, following again when the aim or the world changes
  const aimKey = JSON.stringify(camera), restKey = JSON.stringify(rest ?? null);
  const [takenAt, setTakenAt] = useState<string | null>(null);
  const following = follow ?? takenAt !== `${aimKey}|${shape}`;
  const target = useMemo(() => (world ? targetOf(world, camera, rest, keep) : null), [world, aimKey, restKey, keep]); // eslint-disable-line react-hooks/exhaustive-deps -- `aimKey` and `restKey` stand for `camera` and `rest`

  const leftKey = leaving.map((g) => g.piece.id).join(',');
  const nodes = useMemo(() => (world ? [...world.nodes, ...leaving.flatMap((g) => (g.piece.type === 'relation' || g.piece.type === 'move' ? [] : [g.piece]))] : []) as Node[], [world, leftKey]); // eslint-disable-line react-hooks/exhaustive-deps -- `leftKey` stands for `leaving`
  const edges = useMemo(() => (world ? [...world.edges, ...leaving.flatMap((g) => (g.piece.type === 'relation' || g.piece.type === 'move' ? [g.piece] : []))] : []) as Edge[], [world, leftKey]); // eslint-disable-line react-hooks/exhaustive-deps -- `leftKey` stands for `leaving`

  return (
    <div
      ref={box}
      className={cn('theater relative isolate h-full w-full overflow-hidden', flying && 'world-flying', still && 'world-still', className)}
      data-cinder-whole
      onPointerOver={onPointerOver} onPointerLeave={() => useStage.setState({ hover: null })} onClick={onClick}
      data-accent={live?.accent ? 'app' : 'studio'}
      data-fitted={fitted || undefined}
      data-motion={reduced ? 'reduce' : undefined}
      // (the film's staggers, lib/studio/brief/stage.ts `PACE`; the app's look as `--app-*`, in Studio's theme: ./brand-mark.tsx `appVars`)
      style={{ ...paceVars, ...appVars(design, resolvedTheme === 'dark') }}
    >
      {world ? (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          minZoom={0.02}
          maxZoom={1.8}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          zoomOnDoubleClick={false}
          // the person moved the camera themselves: stop following until they ask (or, left to the canvas, until its aim changes)
          // (a flight begun while a wheel is still turning is told with that wheel's event: older than the flight, it is not the person's)
          onMove={(e) => { if (e && e.timeStamp >= flewAt.current) { setTakenAt(`${aimKey}|${shape}`); onTakeOver?.(); } }}
          // (a press on a piece is the canvas's own, `onClick` above: a node and a move's label alike; a press on the canvas between them closes the facts)
          onNodeClick={noop}
          onEdgeClick={noop}
          onPaneClick={() => useStage.setState({ open: null })}
          colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
          proOptions={{ hideAttribution: true }}
          onInit={() => setReady(true)}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.1} color="var(--line-strong)" />
          <Camera target={target} hots={hots} follow={following} insets={frame} reduced={reduced} box={box} size={size} onFlying={setFlying} onFitted={() => setFitted(true)} ready={ready} still={still} cut={cut} cardsFloor={cardsFloor} flewAt={flewAt} />
          {overlay && <ViewportPortal>{overlay(world)}</ViewportPortal>}
          <Lights world={world} spec={input.spec} />
          <PiecePopover world={world} spec={input.spec} box={box} kbd={kbd} room={frame} onOpen={onOpen} />
        </ReactFlow>
      ) : (
        // the first world is laid out a frame or two from now: until then the canvas's own ground, dots and all (app/globals.css `.world-ground`), no words
        <div aria-hidden className="world-ground h-full w-full" />
      )}
    </div>
  );
}

/**
 * The box round what changed from `prev` to `w` (`d`): the pieces that arrived or changed, a move by its two ends (a move only drawn along another way, as a
 * workflow laid out again moves it, is not a change), but the backdrops (a region, a workflow's card, an area, a part's lane); null for none.
 */
function hotOf(prev: World, w: World, d: ReturnType<typeof diffWorlds>): Rect | null {
  const keys = { ...d.arrived, ...d.changed };
  const was = new Map(prev.edges.flatMap((e) => (e.type === 'move' ? [[e.data.key, [e.data.t.label, e.data.t.roles.join('.'), e.data.style].join('|')] as const] : [])));
  const moved = (e: WorldEdge) => e.type === 'move' && keys[e.data.key] !== undefined && was.get(e.data.key) !== [e.data.t.label, e.data.t.roles.join('.'), e.data.style].join('|');
  const ends = new Set(w.edges.filter(moved).flatMap((e) => [e.source, e.target]));
  const ns = w.nodes.filter((n) => n.type !== 'region' && n.type !== 'machine' && n.type !== 'area' && n.type !== 'lane' && (keys[keyOf(n)] !== undefined || ends.has(n.id)));
  if (!ns.length) return null;
  const x = Math.min(...ns.map((n) => n.position.x)), y = Math.min(...ns.map((n) => n.position.y));
  return { x, y, width: Math.max(...ns.map((n) => n.position.x + n.width)) - x, height: Math.max(...ns.map((n) => n.position.y + n.height)) - y };
}

/** Each workflow's way through (its happy path's states), for the token. */
function pathsOf(i: WorldInput): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const k of i.spec.wfOrder) {
    const w = i.spec.workflows[k];
    const m = w?.kind === 'stateMachine' ? machineOf(w) : null;
    if (m) out[workflowKey(w)] = [m.initial, ...happyPath(m).map((x) => x.to)];
  }
  return out;
}

export function Canvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasIn {...props} />
    </ReactFlowProvider>
  );
}
