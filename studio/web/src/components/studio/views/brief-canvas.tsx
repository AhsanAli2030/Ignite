'use client';

/**
 * The Brief view's canvas (one-canvas design §3.7): the one canvas (theater/canvas.tsx), playing the interview as it happens.
 * What it draws is `stageOf` the Brief (lib/studio/brief/stage.ts); what it plays is `actsOf` the change since it last played,
 * workflows first: the first whole write region by region with the camera on each, a later turn's change a workflow (then the
 * tables, then the pages) at a time with the camera flown to it, the look when the `LOOK` job lands; then the camera fits the
 * whole world again, or, when it is too small to read whole (in any pane but a wide one), the place the last change began (`rest`: the workflow it
 * changed, else its region). The world is laid out wide in every pane: the camera flies along it from region to region.
 * The regions are a row of buttons at its foot (Workflows, Data model, Site map, the Look and the Demo data once they are drawn, Overview: the
 * whole, small on purpose; scrolled sideways where they do not all fit): a press flies there, until the next change plays. The person's own pan or
 * zoom holds the camera where they put it until they press a region: a change then plays where it is. A Brief that changes while a turn streams plays once Studio writes (its answer's own pick waits for that too) and
 * its writes have landed (it holds still for a moment first: a turn's writes come in a burst); while Studio is thinking nothing moves.
 * The character goes with the camera to each act's piece and shows its change as it lands (`onShow`, components/studio/theater/show.ts), and goes home when
 * the canvas is at rest again.
 * A load shows the end state and plays nothing.
 * Reduced motion: the same acts as end states, the camera cutting.
 *
 * Over the canvas: an answer's preview (`ghost`) is drawn with what is real (`previewOf`), its pieces dashed, nothing playing and
 * the camera still; the open questions' notes sit on their pieces (a pin, its words once the camera is close enough); the pieces
 * the brief lights, and those a spark has landed on, are marked by key (`light`, `heat`: a style rule per key, so a piece drawn
 * again keeps its mark). The pointer on a piece or a note says so (`onLight`), a press on a piece too (`onPress`).
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { useViewport } from '@xyflow/react';
import type { AskedQuestion, Brief } from 'studio-shared';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Canvas, type CameraAim } from '@/components/studio/theater/canvas';
import type { Detail } from '@/lib/studio/detail';
import { actsOf, blank, notesOf, reshapes, sectionsOf, still, type Mark, type Note, type Stage, type previewOf } from '@/lib/studio/brief/stage';
import type { RegionKey } from '@/lib/studio/theater/types';
import { useReducedMotion } from '@/lib/studio/theater/use-reduced-motion';
import type { World } from '@/lib/studio/theater/world';

export type BriefCanvasApi = {
  /** The canvas's own element (null while there is nothing to draw). */
  root: () => HTMLElement | null;
  /** The piece drawn for a key, when it is drawn. */
  piece: (key: string) => HTMLElement | null;
  /** The pieces the brief lights (none: dark). */
  light: (keys: string[]) => void;
  /** A piece takes its heat edge (a spark landed on it), or cools. */
  heat: (key: string, on: boolean) => void;
};

type Props = {
  /** What the canvas draws of the Brief as it is (`stageOf`). */
  stage: Stage;
  /** An answer being pointed at, drawn over it (`previewOf`), when it changes anything the canvas draws. */
  preview: ReturnType<typeof previewOf>;
  /** The Brief the notes are read from: the preview's while there is one. */
  brief: Brief;
  open: AskedQuestion | null;
  detail: Detail;
  /** Studio is thinking (a turn in flight, its writing not begun): nothing plays yet, what has landed plays once it writes. */
  hold: boolean;
  onLight: (key: string | null) => void;
  onPress: (key: string) => void;
  /** Shown while the Brief draws nothing yet. */
  empty: ReactNode;
  /** Where the character goes with the camera, and the piece it shows a change on as it lands (`useDirector`); null once the canvas is at rest again. While the person holds the camera it only shows what lands where they look. */
  onShow?: (key: string | null, spark: boolean) => void;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** The canvas keeps its foot clear for the regions' buttons. */
const INSETS = { top: 32, right: 32, bottom: 64, left: 32 };
/** A turn's writes land in a burst: the change plays once the Brief has been still this long. */
const SETTLE_MS = 450;
/** How long an act waits for its world to be laid out at most (the camera's longest flight, and the layout). */
const LAND_MS = 3500;
const tokensOf = (s: Stage) => (s.brief?.look ? JSON.stringify(s.brief.look.tokens) : null);
/** The key a node of the world is known by (canvas.tsx `keyOf`). */
const keyOf = (n: World['nodes'][number]) => ('key' in n.data ? n.data.key : n.type === 'region' ? `region:${n.data.region}` : n.id);

/** The keys of an act's own section of the canvas, for the region its camera aims at (the workflows, the data model, the site map, the look, the demo data). */
const SECTION: Partial<Record<RegionKey, RegExp>> = { workflows: /^(state|move|flow|flows):/, data: /^(table|base)/, pages: /^(page|area):/, look: /^look/, demo: /^(counts|demo|person)/ };
/** What the character shows of an act: the first piece that arrived, changed or left in the act's own section (`keys`: the canvas's, as it landed), else the piece it aims at. */
function showOf(aim: CameraAim, keys: string[]): string | null {
  const region = regionOf(aim), re = region && region !== 'storyboard' ? SECTION[region] : undefined, own = re ? keys.filter((k) => re.test(k)) : [];
  const first = ['state:', 'table:', 'page:', 'move:', 'flow:', 'area:', 'look', 'counts', 'person:'].map((p) => own.find((k) => k.startsWith(p))).find(Boolean);
  return first ?? (aim !== 'fit' && 'key' in aim ? aim.key : aim !== 'fit' && aim.focus && aim.region === 'data' ? `table:${aim.focus}` : null);
}

/**
 * Plays each change of `target` as acts (lib/studio/brief/stage.ts `actsOf`), one after another, and says what the canvas is given meanwhile (the Brief view's,
 * and the Build view's for a change to the plan's workflows and tables). `onShow` moves the character with the camera (components/studio/theater/show.ts): as an
 * act begins, the piece it goes to (`spark` false: it goes over as the camera brings it into view; null: none, it leaves the piece it was on); as the act's world
 * lands, the piece that changed (`spark`: its spark is thrown at it, then it stands there); null once the canvas is at rest again. `now`: the canvas's clock (the
 * Build view's is the theater's); waits are in real time.
 */
export function useDirector(target: Stage, detail: Detail, reduced: boolean, paused: boolean, opts: { now?: () => number; onShow?: (key: string | null, spark: boolean) => void } = {}) {
  const [shown, setShown] = useState(target);
  const [aim, setAim] = useState<CameraAim>('fit');
  // where the last change began: what the canvas frames at rest when the whole world is too small to read
  const [rest, setRest] = useState<CameraAim | undefined>(undefined);
  const [reveal, setReveal] = useState<Record<string, number>>({});
  const [playing, setPlaying] = useState(false);
  const played = useRef(target);
  const playedLook = useRef(tokensOf(target));
  const latest = useRef({ target, detail, reduced, paused, opts });
  latest.current = { target, detail, reduced, paused, opts };
  const busy = useRef(false);
  const landed = useRef<((at: number, keys: string[]) => void) | null>(null);
  const run = useRef(0);   // a newer run (or leaving) ends what an older one waits on
  const shownRef = useRef(shown);

  const give = (s: Stage) => { shownRef.current = s; setShown(s); };
  const play = useCallback(async () => {
    const { target: next, reduced: still_, paused: p } = latest.current;
    if (busy.current || p || next === played.current) return;
    const prev = played.current;
    const look = tokensOf(next);
    const acts = actsOf(prev, next, { was: playedLook.current, now: look });
    played.current = next;
    if (look) playedLook.current = look;
    if (!acts.length) { give(next); return; }
    busy.current = true;
    setPlaying(true);
    const id = ++run.current;
    setRest(acts[0].aim);
    const now = () => latest.current.opts.now?.() ?? performance.now();
    for (const act of still_ ? still(acts) : acts) {
      // what the act times is hidden until its world is on the canvas, then drawn in on its own clock
      setReveal(Object.fromEntries(Object.keys(act.reveal).map((k) => [k, Number.POSITIVE_INFINITY])));
      const reshaped = reshapes(shownRef.current, act.stage, latest.current.detail);
      const land = reshaped ? new Promise<[number, string[]]>((done) => { landed.current = (at, keys) => done([at, keys]); setTimeout(() => done([now(), []]), LAND_MS); }) : Promise.resolve<[number, string[]]>([now(), []]);
      setAim(act.aim);
      give(act.stage);
      latest.current.opts.onShow?.(showOf(act.aim, []), false);
      const [at, keys] = await land;
      landed.current = null;
      if (run.current !== id) return;
      const real = performance.now();
      setReveal(Object.fromEntries(Object.entries(act.reveal).map(([k, t]) => [k, at + t])));
      // the camera is there and the change is playing: the character shows it
      latest.current.opts.onShow?.(showOf(act.aim, keys), true);
      for (const [t, a] of act.aims) void sleep(Math.max(0, real + t - performance.now())).then(() => { if (run.current === id) setAim(a); });
      await sleep(Math.max(0, real + act.ms - performance.now()));
      if (run.current !== id) return;
    }
    setAim('fit');
    latest.current.opts.onShow?.(null, false);
    busy.current = false;
    setPlaying(false);
    // the Brief changed again while this played: that is played next
    if (latest.current.target !== played.current) setTimeout(() => void play(), SETTLE_MS);
  }, []);

  // a turn's writes land in a burst: play once the Brief has held still a moment (and not while an answer is being previewed)
  useEffect(() => {
    if (busy.current || paused) return;
    const t = setTimeout(() => void play(), SETTLE_MS);
    return () => clearTimeout(t);
  }, [target, paused, play]);
  useEffect(() => () => { ++run.current; }, []);
  /** The target as it is now was seen already (an answer's preview that was picked, a run the Build view opens): it is what the canvas has, with nothing to play. Says whether there was a change. */
  const adopt = useCallback((): boolean => {
    const { target: next } = latest.current;
    if (busy.current || next === played.current) return false;
    const acts = actsOf(played.current, next, { was: playedLook.current, now: tokensOf(next) });
    if (acts.length) setRest(acts[0].aim);   // (at rest the canvas frames where it changed, as after a change it played)
    played.current = next;
    const look = tokensOf(next);
    if (look) playedLook.current = look;
    give(next);
    return acts.length > 0;
  }, []);

  return { shown, aim, rest, reveal, playing, adopt, onApply: (at: number, keys: string[]) => landed.current?.(at, keys) };
}

/** Where the camera is aimed, in a word (`fit`, `region:data`, `flow:appointmentFlow`, `data:Appointment`): the checks read it (`data-aim`, on the Build view's canvas too). */
export const aimWords =(a: CameraAim) => (a === 'fit' ? 'fit' : 'key' in a ? a.key : a.focus ? `${a.region}:${a.focus}` : `region:${a.region}`);
/** The regions as the buttons at the canvas's foot name them. */
const REGIONS: [RegionKey, string][] = [['workflows', 'Workflows'], ['data', 'Data model'], ['pages', 'Site map'], ['look', 'Look'], ['demo', 'Demo data']];
/** The region an aim is in (the whole world: `storyboard`). */
function regionOf(a: CameraAim): RegionKey | 'storyboard' | null {
  if (a === 'fit') return null;
  if (!('key' in a)) return a.region;
  const kind = a.key.split(':')[0];
  return kind === 'flow' || kind === 'state' || kind === 'move' || kind === 'flows' ? 'workflows' : kind === 'table' || kind === 'rel' || kind === 'base' ? 'data'
    : kind === 'page' || kind === 'area' ? 'pages' : kind === 'look' ? 'look' : kind === 'counts' || kind === 'demo' || kind === 'person' ? 'demo' : null;
}
/** The piece an element is part of (a note: the piece it is about). */
const pointedAt = (t: Element) => t.closest<HTMLElement>('[data-note]')?.dataset.of ?? t.closest('[data-key]')?.getAttribute('data-key') ?? null;

/** A key as a CSS attribute selector. */
const sel = (k: string) => `[data-key="${CSS.escape(k)}"]`;
/** A length on screen, whatever the camera's zoom (`--cv-z`, written by the notes' layer). */
const px = (n: number) => `calc(${n}px / var(--cv-z, 1))`;
/**
 * What each mark looks like: on a piece, and on a line (its stroke); the same on screen at any zoom. Lit and hot (a sentence pointing at it, a spark landed
 * on it) are steps of the neutral surface under the piece, never a coloured edge; an answer's preview is drawn dashed in muted ink, what it would take away
 * dashed and faint.
 */
const LOOK: Record<'lit' | 'hot' | Mark, [string, string]> = {
  lit: ['background-color: var(--surface-hover); --station-bg: var(--surface-hover);', `stroke-width: ${px(4.5)};`],
  hot: ['background-color: color-mix(in oklab, var(--text) 8%, var(--card)); --station-bg: color-mix(in oklab, var(--text) 8%, var(--card));', `stroke-width: ${px(4.5)};`],
  ghost: [`outline: ${px(1.5)} dashed var(--text-muted); outline-offset: ${px(3)}; opacity: 0.72;`, `stroke-dasharray: ${px(6)} ${px(5)} !important; opacity: 0.72;`],
  gone: [`outline: ${px(1.5)} dashed var(--line-strong); outline-offset: ${px(3)}; opacity: 0.38;`, `stroke-dasharray: ${px(6)} ${px(5)} !important; opacity: 0.38;`],
};
/** A workflow's card lit or hot keeps its ground (its stations' names are set on it): its hairline steps and it lifts a little. */
const CARD = 'border-color: var(--line-strong); box-shadow: var(--shadow-md);';
function marksCss(marks: [string, keyof typeof LOOK][]): string {
  return marks.map(([k, m]) => `.s-brief-canvas ${sel(k)}:not(g){${k.startsWith('flow:') && (m === 'lit' || m === 'hot') ? CARD : LOOK[m][0]}--mark:${m}}.s-brief-canvas g${sel(k)}>path[data-line]{${LOOK[m][1]}}.s-brief-canvas g${sel(k)}{--mark:${m}}`).join('\n');
}

/** The open questions' notes on their pieces: a pin far off, its words close up; the one being asked brighter. Several on one piece are one note that counts them. */
function Notes({ world, brief, open, box, onNear }: { world: World; brief: Brief; open: AskedQuestion | null; box: React.RefObject<HTMLDivElement | null>; onNear: (near: boolean) => void }) {
  const { zoom } = useViewport();
  // the marks keep their size on screen too (`px`)
  useEffect(() => { box.current?.style.setProperty('--cv-z', String(zoom || 1)); }, [zoom, box]);
  const near = zoom >= 0.5;
  useEffect(() => { onNear(near); }, [near, onNear]);
  const at = useMemo(() => new Map(world.nodes.map((n) => [keyOf(n), n])), [world]);
  const groups = useMemo(() => {
    const by = new Map<string, Note[]>();
    for (const n of notesOf(brief, open, (k) => at.has(k))) by.set(n.key, [...(by.get(n.key) ?? []), n]);
    return [...by.values()];
  }, [brief, open, at]);
  return (
    <>
      {groups.map((ns) => {
        const [n] = ns, node = at.get(n.key)!, asking = ns.some((x) => x.asking);
        const text = ns.map((x) => x.text).join(' · ');
        // far off a pin on the piece's top right corner, close up its words on the top edge at the right
        const x = node.position.x + node.width - (near ? 20 : 0), y = node.position.y;
        return (
          <div
            key={n.id} className="s-cv-note" role="note" tabIndex={0} aria-label={text} data-tip={text} data-note={n.id} data-notes={ns.map((q) => q.id).join(' ')}
            data-of={n.key} data-asking={asking ? '' : undefined} data-near={near ? '' : undefined}
            style={{ transform: `translate(${x}px, ${y}px) scale(${1 / zoom}) translate(${near ? -100 : -50}%, -50%)` }}
          >
            <span className="s-cv-note__q" aria-hidden />
            <span className={near ? 's-cv-note__t' : 'k-sr'}>{n.label}</span>
            {ns.length > 1 && <span className="s-cv-note__n k-num" aria-hidden>{ns.length}</span>}
          </div>
        );
      })}
    </>
  );
}

export const BriefCanvas = forwardRef<BriefCanvasApi, Props>(function BriefCanvas({ stage: real, preview, brief, open, detail, hold, onLight, onPress, empty, onShow }, ref) {
  const reduced = useReducedMotion();
  // a preview holds the canvas still, and so does the first world laid out after it (it is the real one coming back). A preview that ends because its answer
  // was picked leaves the Brief with what it showed: its pieces are real now, and nothing is played again; the world makes room for them where they belong
  const [after, setAfter] = useState(false);
  const was = useRef(!!preview);
  const held = useRef(false);   // the person holds the camera (`taken`, below): the character does not go where it does not fly
  const { shown, aim, rest, reveal, adopt, onApply } = useDirector(real, detail, reduced, !!preview || hold, { onShow: (k, spark) => { if (spark || !k || !held.current) onShow?.(k, spark); } });
  useEffect(() => {
    const ended = was.current && !preview;
    was.current = !!preview;
    if (!ended || adopt()) return;
    setAfter(true);
    const t = setTimeout(() => setAfter(false), 1500);   // a world that is laid out the same is not laid out again
    return () => clearTimeout(t);
  }, [preview]);
  const box = useRef<HTMLDivElement>(null);
  const shape = !blank(shown) || !!preview;
  const input = preview?.stage ?? shown;
  // a region the person picked at the foot: the camera's until the director moves it on
  const [picked, setPicked] = useState<CameraAim | null>(null);
  const aimKey = aimWords(aim);
  useEffect(() => { setPicked(null); }, [aimKey]);
  const camera = picked ?? aim;
  // the person moved the camera themselves: it stays there until they press a region (a change plays where it is, and the camera stays)
  const [taken, setTaken] = useState(false);
  held.current = taken;
  const there = regionOf(camera === 'fit' ? rest ?? { region: 'workflows' } : camera);
  const drawn = useMemo(() => {
    const x = sectionsOf(input);
    const has: Partial<Record<RegionKey, boolean>> = { workflows: x.flows.size > 0, data: x.tables.size > 0, pages: x.pages.size > 0, look: !!input.regions?.includes('look'), demo: !!input.regions?.includes('demo') };
    return REGIONS.filter(([k]) => has[k]);
  }, [input]);
  // the canvas takes the app's colours once it has a look made for the Brief (as the Build view's does)
  const live = useMemo(() => ({ accent: !!input.brief?.look }), [input]);
  const [lit, setLit] = useState<string[]>([]);
  const [hot, setHot] = useState<string[]>([]);
  useImperativeHandle(ref, () => ({
    root: () => box.current?.querySelector<HTMLElement>('.theater') ?? null,
    piece: (k) => box.current?.querySelector<HTMLElement>(`${sel(k)}:not(g)`) ?? null,
    light: (keys) => setLit((was) => (was.join(' ') === keys.join(' ') ? was : keys)),
    heat: (k, on) => setHot((was) => (on ? (was.includes(k) ? was : [...was, k]) : was.filter((x) => x !== k))),
  }), []);

  // the pointer on a piece (or a note) says which; off the canvas, none
  const pointed = useRef<string | null>(null);
  const point = (k: string | null) => { if (k !== pointed.current) { pointed.current = k; onLight(k); } };
  const css = useMemo(() => marksCss([
    ...Object.entries(preview?.marks ?? {}) as [string, Mark][],
    ...lit.map((k): [string, 'lit'] => [k, 'lit']),
    ...hot.map((k): [string, 'hot'] => [k, 'hot']),
  ]), [preview, lit, hot]);
  const [near, setNear] = useState(false);
  const overlay = useCallback((w: World) => <Notes world={w} brief={brief} open={open} box={box} onNear={setNear} />, [brief, open]);
  // far off, the canvas is a miniature: the character does not stand on its pieces (its body would cover their words). Their perch comes back close up
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const PERCH = 'data-cinder-perch', FAR = 'data-cinder-perch-far';
    if (near) { for (const p of el.querySelectorAll(`[${FAR}]`)) { p.setAttribute(PERCH, p.getAttribute(FAR) ?? ''); p.removeAttribute(FAR); } return; }
    const strip = () => { for (const p of el.querySelectorAll(`[${PERCH}]`)) { p.setAttribute(FAR, p.getAttribute(PERCH) ?? ''); p.removeAttribute(PERCH); } };
    strip();
    const mo = new MutationObserver(strip);
    mo.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: [PERCH] });
    return () => mo.disconnect();
  }, [near, shape]);

  if (blank(shown) && !preview) return <>{empty}</>;
  return (
    <div
      ref={box} className="s-brief-canvas" data-aim={aimKey}
      onPointerOver={(e) => point(pointedAt(e.target as Element))}
      onPointerLeave={() => point(null)}
      onFocus={(e) => point(pointedAt(e.target as Element))}
      onBlur={() => point(null)}
    >
      <style>{css}</style>
      <Canvas
        input={input} detail={detail} reveal={reveal} camera={camera} rest={rest} follow={!taken} onTakeOver={() => setTaken(true)} insets={INSETS} live={live} reduced={reduced} still={!!preview || after}
        // the real world back: held a frame or two longer, so its camera cuts to it rather than flying
        onApply={(at, keys) => { if (after && !preview) requestAnimationFrame(() => requestAnimationFrame(() => setAfter(false))); onApply(at, keys); }} overlay={overlay} onPress={(k) => onPress(k)}
      />
      <Seg label="Show on the canvas" size="sm" className="s-brief-canvas__regions">
        {drawn.map(([k, label]) => <SegItem key={k} pressed={there === k} onClick={() => { setPicked({ region: k }); setTaken(false); }}>{label}</SegItem>)}
        <SegItem pressed={there === 'storyboard'} onClick={() => { setPicked({ region: 'storyboard' }); setTaken(false); }}>Overview</SegItem>
      </Seg>
    </div>
  );
});
