'use client';

/**
 * The canvas: the one world the Brief view and the Build view draw an app on (one-canvas design §3), with its camera.
 * React Flow draws the world and moves the camera; everything in it is laid out by `layoutWorld` (lib/studio/theater/world.ts)
 * and drawn by ./nodes.tsx in Kiln.
 *
 * The contract (what the Brief view and the Build view give it):
 * - `input`: the world's inputs: the `spec` (a `SpecState`: the Brief compiled by `compileSkeleton`, or a Spec run folded by
 *   `foldSpec`), the `brief`, the plan's pages being drafted (`drafted`, none once `spec.screens` has them), the Build's
 *   pages (`built`), the app's `name`, and the Spec's first demo rows (`sample`) when the Brief carries none. The world is
 *   laid out again only when what it holds changes (`worldShape`), debounced 250 ms and never during a camera flight; a
 *   region's box and a workflow's slot only grow, so it does not jump as the interview adds to it.
 * - `detail`: Simple or Technical. Only a table's face (and so its size) differs: its fields in words, or its columns and types.
 * - `reveal`: when each piece appears, by key, on the clock `t`: a piece whose time has not come is hidden; a piece whose
 *   time came less than `ENTER_MS` ago draws in. A key not in the map is shown. `'shown'` (the default) shows everything.
 *   The keys: `region:<workflows|data|look|demo|pages>`, `flow:<workflow>`, `state:<workflow>:<STATE>`,
 *   `move:<workflow>:<FROM>><TO>:<action>`, `token:<workflow>` (a token walks its happy path from then), `flows:other`,
 *   `table:<Model>`, `base` (the sign-in tables), `rel:<Model.field>`, `look:direction`, `look:swatch:<colour>`,
 *   `look:type`, `look:name`, `look:wash`, `counts`, `demo:<Model>:<row>`, `person:<email>`, `area:<surface>`,
 *   `page:<id>`. (lib/studio/theater/reveal.ts `revealOf` makes the map from the director's schedule.)
 * - Arrival, change and leaving are the canvas's own: when the world changes, a piece that is new draws in at that moment
 *   (unless `reveal` times it), a piece whose content changed plays its change (a move re-colours and redraws, a renamed
 *   state retypes its name, a table or a card passes a ring), and a piece that is gone stays where it was while it leaves
 *   (`LEAVE_MS`: it fades, its line undraws), then is dropped. After any change to a workflow, a token walks its new happy path.
 * - `t`: the clock `reveal` is read on (ms). Without it the canvas keeps its own (the page's clock), ticking only while
 *   something moves.
 * - `camera`: `'fit'` (the default: the whole world scaled to fit the pane and centred, fitted again when the world or the
 *   pane changes), a region or the director's aim (`{ region, focus?, zoom? }`, `focus` a table, workflow or page id), or
 *   a piece (`{ key }`). Flights are smooth (a zoom out and in); with reduced motion they cut, with a short crossfade.
 * - `follow` and `onTakeOver`: the camera follows its aim until the person moves it themselves (a drag or a scroll); then
 *   `onTakeOver` is called. Without `follow` the canvas decides: it follows again when its aim or the world changes.
 * - `live`: what a running build adds, many times a second: the app's `design` (else the Spec's look, else the Brief's),
 *   whether the canvas has taken the app's `accent`, whether the page cards have `grown` into frames, the site map's
 *   `mapPhase`, the Build's `pages` by id (else `input.built`), the writers' `drafts`, `mapped` times, the page in
 *   `focus`, the look agent's `thinking`, the `mappers` on pages.
 * - `onPress(key, el)`: a press on a piece (a page card opens its zoom from `el`'s box; a piece opens its sentence).
 * - `reduced`: hold still (end states, camera cuts). The caller reads the person's setting (`useReducedMotion`).
 * - `still`: the world changes without playing it (an answer's preview on the Brief view): nothing arrives, changes or leaves,
 *   nothing glides, the camera cuts; and the world is not kept (what comes after is compared with, and grows from, the world before
 *   it). Keep it on until the first world laid out after the preview has been applied.
 * - `onApply(at)`: a world laid out from a new `input` is on the canvas, at `at` on the canvas's clock (a director times what
 *   follows from it).
 * - `overlay(world)`: what the caller draws over the world, in the world's own coordinates (the Brief view's question notes).
 * Every piece carries `data-key` (its key above) and `data-cinder-perch` (the character sits on it).
 */
import '@xyflow/react/dist/style.css';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Background, BackgroundVariant, ReactFlow, ReactFlowProvider, ViewportPortal, getViewportForBounds, useReactFlow, type Edge, type Node } from '@xyflow/react';
import { useTheme } from 'next-themes';
import { machineOf, workflowKey, type DesignTokens } from 'studio-shared';
import type { BuildPage } from '@/components/studio/build/build-state';
import { happyPath } from '@/components/studio/spec/workflow-model';
import type { Detail } from '@/lib/studio/detail';
import { roleBook } from '@/lib/studio/theater/roles';
import type { PageDraft, RegionKey } from '@/lib/studio/theater/types';
import { layoutWorld, worldShape, type Rect, type World, type WorldEdge, type WorldInput, type WorldNode } from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { edgeTypes, nodeTypes, tokenSpan } from './nodes';
import { ENTER_MS, LEAVE_MS, useStage, type StageState } from './store';

export type CameraAim = 'fit' | { region: RegionKey | 'storyboard'; focus?: string; zoom?: 'storyboard' | 'region' | 'item' } | { key: string };
export type Insets = { top: number; right: number; bottom: number; left: number };
export type Live = Pick<StageState, 'accent' | 'grown' | 'mapPhase' | 'drafts' | 'mapped' | 'focus' | 'thinking' | 'mappers'> & { design: DesignTokens | null; pages: Record<string, BuildPage> };

export type CanvasProps = {
  input: Omit<WorldInput, 'detail'>;
  detail: Detail;
  reveal?: Record<string, number> | 'shown';
  t?: number;
  camera?: CameraAim;
  follow?: boolean;
  onTakeOver?: () => void;
  insets?: Insets;
  live?: Partial<Live>;
  onPress?: (key: string, el: HTMLElement) => void;
  reduced?: boolean;
  still?: boolean;
  onApply?: (at: number) => void;
  overlay?: (world: World) => ReactNode;
  className?: string;
};

type Target = { key: string; rect: Rect; zoom: 'fit' | 'storyboard' | 'region' | 'item' };
const MAX_ZOOM: Record<Target['zoom'], number> = { fit: 1, storyboard: 0.55, region: 0.9, item: 1.25 };
const INSETS: Insets = { top: 32, right: 32, bottom: 32, left: 32 };
const NO_DRAFTS: Record<string, PageDraft> = {};

/** A node's key: what `reveal`, `data-key` and the store know it by. */
const keyOf = (n: WorldNode) => ('key' in n.data ? n.data.key : n.type === 'region' ? `region:${n.data.region}` : n.id);
/** What a piece shows (not where): when it changes, the piece plays its change. */
function sigOf(x: WorldNode | WorldEdge): string {
  switch (x.type) {
    case 'table': return x.data.table.columns.map((c) => c.name).join(',');
    case 'machine': return [x.data.label, x.data.summary, x.data.roles.join('.')].join('|');
    case 'state': return [x.data.label, x.data.initial, x.data.final, x.data.loops.join('.')].join('|');
    case 'move': return [x.data.t.label, x.data.t.roles.join('.'), x.data.style, x.data.route.points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ')].join('|');
    case 'page': return [x.data.page.title, x.data.roles.join('.'), x.data.page.map?.sections.length ?? 0].join('|');
    case 'area': return [x.data.title, x.data.role ?? ''].join('|');
    case 'flowsList': return JSON.stringify(x.data.items);
    case 'person': return x.data.name + x.data.roleName;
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

function Camera({ target, follow, insets, reduced, box, size, onFlying, onFitted, ready, still }: {
  target: Target | null; follow: boolean; insets: Insets; reduced: boolean; box: React.RefObject<HTMLDivElement | null>; size: { w: number; h: number }; onFlying: (on: boolean) => void; onFitted: () => void; ready: boolean; still: boolean;
}) {
  const rf = useReactFlow();
  const last = useRef<string>('');
  const flown = useRef(false);
  const flight = useRef(0);
  const lastRect = useRef<Rect | null>(null);
  const lastAt = useRef(0);
  // following again flies back even to the same place (the person may have moved away from it)
  useEffect(() => { if (!follow) { last.current = ''; lastRect.current = null; } }, [follow]);
  useEffect(() => {
    const el = box.current;
    // a flight asked for before React Flow has its camera would be lost: wait until it is ready
    if (!ready || !target || !follow || !el) return;
    const { w, h } = size;
    if (!w || !h) return;
    const sig = `${target.key}:${Math.round(target.rect.x)}:${Math.round(target.rect.y)}:${Math.round(target.rect.width)}:${Math.round(target.rect.height)}:${w}:${h}:${insets.left}:${insets.right}:${insets.top}:${insets.bottom}`;
    if (sig === last.current) return;
    // the same place, a little bigger (a page drafted, a row added): fly again only now and then, and only for a real change;
    // a pane that changed size is fitted again at once
    const [k0, , , , , w0, h0] = last.current.split(':');
    const same = k0 === target.key && !!lastRect.current && w0 === String(w) && h0 === String(h) && !still;
    if (same) {
      const r0 = lastRect.current!;
      const grew = Math.max(Math.abs(target.rect.width - r0.width) / Math.max(1, r0.width), Math.abs(target.rect.height - r0.height) / Math.max(1, r0.height));
      if (grew < 0.15 && Date.now() - lastAt.current < 3500) return;
    }
    const first = !flown.current;
    flown.current = true;
    last.current = sig;
    lastRect.current = target.rect;
    lastAt.current = Date.now();
    const pad = { top: `${insets.top}px`, right: `${insets.right}px`, bottom: `${insets.bottom}px`, left: `${insets.left}px` } as const;
    const vp = getViewportForBounds(target.rect, w, h, 0.02, MAX_ZOOM[target.zoom], pad);
    const cur = rf.getViewport();
    // longer for farther: across the canvas, or a big change of zoom
    const far = Math.hypot(vp.x - cur.x, vp.y - cur.y) / Math.max(w, h) + Math.abs(Math.log((vp.zoom || 1) / (cur.zoom || 1)));
    const duration = first || reduced || still ? 0 : Math.round(Math.min(1800, 700 + far * 420));
    const id = ++flight.current;
    // reduced motion: a cut, under a short crossfade
    if (reduced && !first) { el.classList.remove('world-cut'); void el.offsetWidth; el.classList.add('world-cut'); }
    if (first) onFitted();
    if (duration) onFlying(true);
    void rf.setViewport(vp, { duration, interpolate: 'smooth' });
    if (duration) setTimeout(() => { if (flight.current === id) onFlying(false); }, duration + 60);
  });
  return null;
}

function targetOf(world: World, aim: CameraAim): Target | null {
  if (aim === 'fit') return { key: 'fit', rect: world.storyboard, zoom: 'fit' };
  if ('key' in aim) {
    const n = world.nodes.find((x) => keyOf(x) === aim.key);
    return n ? { key: aim.key, rect: { x: n.position.x - 60, y: n.position.y - 60, width: n.width + 120, height: n.height + 120 }, zoom: 'item' } : { key: 'fit', rect: world.storyboard, zoom: 'fit' };
  }
  if (aim.region === 'storyboard' || aim.zoom === 'storyboard') return { key: 'storyboard', rect: world.storyboard, zoom: 'storyboard' };
  if (aim.focus) {
    const id = aim.region === 'data' ? `t:${aim.focus}` : aim.region === 'workflows' ? `wf:${aim.focus}` : `pg:${aim.focus}`;
    const n = world.nodes.find((x) => x.id === id);
    if (n) return { key: id, rect: { x: n.position.x - 60, y: n.position.y - 60, width: n.width + 120, height: n.height + 120 }, zoom: 'item' };
  }
  const r = world.regions[aim.region];
  return r ? { key: aim.region, rect: r, zoom: 'region' } : { key: 'storyboard', rect: world.storyboard, zoom: 'storyboard' };
}

/* ---------- the canvas ---------- */

function CanvasIn({ input, detail, reveal = 'shown', t, camera = 'fit', follow, onTakeOver, insets = INSETS, live, onPress, reduced = false, still = false, onApply, overlay, className }: CanvasProps) {
  const { resolvedTheme } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [flying, setFlying] = useState(false);
  // the world is shown once the camera has framed it (before that it is laid out at its own size, in a corner)
  const [fitted, setFitted] = useState(false);
  const flyingRef = useRef(false);
  useEffect(() => { flyingRef.current = flying; }, [flying]);

  // the pane's size: the world is fitted again when it changes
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
  const now = useCallback(() => (t ?? performance.now()), [t]);
  const clock = t ?? own;

  // the world: the first layout at once, later ones settle for 250 ms (a turn lands in bursts) and wait out any flight
  const full = useMemo<WorldInput>(() => ({ ...input, detail }), [input, detail]);
  const shape = worldShape(full);
  const [world, setWorld] = useState<World | null>(null);
  const [arrived, setArrived] = useState<Record<string, number>>({});
  const [changed, setChanged] = useState<Record<string, number>>({});
  const [gone, setGone] = useState<{ piece: WorldNode | WorldEdge; at: number }[]>([]);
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
      if (stillRef.current) { setWorld(w); onApplyRef.current?.(now()); return; }
      const prev = last.current;
      last.current = w;
      if (prev) {
        const at = now();
        const d = diffWorlds(prev, w, at);
        // a workflow that changed: its token walks the new way through once the change has drawn
        const paths = pathsOf(full);
        for (const m of d.touched) if (paths[m]) d.arrived[`token:${m}`] = at + 900;
        until.current = Math.max(until.current, at + ENTER_MS + 900 + Math.max(0, ...d.touched.map((m) => tokenSpan(paths[m]?.length ?? 0))), at + LEAVE_MS);
        setArrived((x) => ({ ...x, ...d.arrived }));
        setChanged((x) => ({ ...x, ...d.changed }));
        setGone((x) => [...x.filter((g) => at - g.at < LEAVE_MS && !w.nodes.some((n) => n.id === g.piece.id) && !w.edges.some((e) => e.id === g.piece.id)), ...d.gone.map((piece) => ({ piece, at }))]);
        if (t === undefined) setOwn(at);
      }
      setWorld(w);
      onApplyRef.current?.(now());
    };
    timer = setTimeout(() => { void layoutWorld(full, last.current?.reserve).then(apply); }, last.current ? 250 : 0);
    return () => { off = true; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` stands for what changes the layout
  }, [shape]);

  // the page's own clock runs while something arrives, changes, walks or leaves
  useEffect(() => {
    if (t !== undefined || own >= until.current) return;
    const id = setTimeout(() => setOwn(performance.now()), 100);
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
  const design = live?.design ?? input.spec.look?.design ?? (input.brief?.look?.tokens as DesignTokens | undefined) ?? null;
  useEffect(() => {
    useStage.setState({
      t: clock,
      reveal: { ...arrived, ...(reveal === 'shown' ? {} : reveal) },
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
    });
  });

  // the camera: its aim, until the person takes it; without `follow` from the caller, following again when the aim or the world changes
  const aimKey = JSON.stringify(camera);
  const [takenAt, setTakenAt] = useState<string | null>(null);
  const following = follow ?? takenAt !== `${aimKey}|${shape}`;
  const target = useMemo(() => (world ? targetOf(world, camera) : null), [world, aimKey]); // eslint-disable-line react-hooks/exhaustive-deps -- `aimKey` stands for `camera`

  const leftKey = leaving.map((g) => g.piece.id).join(',');
  const nodes = useMemo(() => (world ? [...world.nodes, ...leaving.flatMap((g) => (g.piece.type === 'relation' || g.piece.type === 'move' ? [] : [g.piece]))] : []) as Node[], [world, leftKey]); // eslint-disable-line react-hooks/exhaustive-deps -- `leftKey` stands for `leaving`
  const edges = useMemo(() => (world ? [...world.edges, ...leaving.flatMap((g) => (g.piece.type === 'relation' || g.piece.type === 'move' ? [g.piece] : []))] : []) as Edge[], [world, leftKey]); // eslint-disable-line react-hooks/exhaustive-deps -- `leftKey` stands for `leaving`

  return (
    <div
      ref={box}
      className={cn('theater relative isolate h-full w-full overflow-hidden bg-background', flying && 'world-flying', still && 'world-still', className)}
      data-accent={live?.accent ? 'app' : 'studio'}
      data-fitted={fitted || undefined}
      data-motion={reduced ? 'reduce' : undefined}
      style={{ ['--app-primary' as string]: (resolvedTheme === 'dark' ? design?.dark?.primary : undefined) ?? design?.colors.primary ?? undefined }}
    >
      {world ? (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          minZoom={0.02}
          maxZoom={1.8}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          zoomOnDoubleClick={false}
          // the person moved the camera themselves: stop following until they ask (or, left to the canvas, until its aim changes)
          onMove={(e) => { if (e) { setTakenAt(`${aimKey}|${shape}`); onTakeOver?.(); } }}
          onNodeClick={onPress ? (e, n) => { const el = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[data-key]') ?? (e.currentTarget as HTMLElement); onPress(keyOf(n as unknown as WorldNode), el); } : undefined}
          colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
          proOptions={{ hideAttribution: true }}
          onInit={() => setReady(true)}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.1} color="var(--line-strong)" />
          <Camera target={target} follow={following} insets={insets} reduced={reduced} box={box} size={size} onFlying={setFlying} onFitted={() => setFitted(true)} ready={ready} still={still} />
          {overlay && <ViewportPortal>{overlay(world)}</ViewportPortal>}
        </ReactFlow>
      ) : (
        <div className="grid h-full place-items-center text-[14px] text-muted-foreground">Laying out the canvas</div>
      )}
    </div>
  );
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
