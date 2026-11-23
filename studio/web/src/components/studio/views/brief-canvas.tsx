'use client';

/**
 * The Brief view's canvas (one-canvas design §3.7): the one canvas (theater/canvas.tsx), playing the interview as it happens.
 * What it draws is `stageOf` the Brief (lib/studio/brief/stage.ts); what it plays is `actsOf` the change since it last played,
 * workflows first: the first whole write region by region with the camera on each, a later turn's change a workflow (then the
 * tables, then the pages) at a time with the camera flown to it, the look when the `LOOK` job lands; then the camera fits the
 * whole world again. A Brief that changes while a turn streams plays once Studio writes (its answer's own pick waits for that too) and
 * its writes have landed (it holds still for a moment first: a turn's writes come in a burst); while Studio is thinking nothing moves.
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
import { Canvas, type CameraAim } from '@/components/studio/theater/canvas';
import type { Detail } from '@/lib/studio/detail';
import { actsOf, blank, notesOf, reshapes, still, type Mark, type Note, type Stage, type previewOf } from '@/lib/studio/brief/stage';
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
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** A turn's writes land in a burst: the change plays once the Brief has been still this long. */
const SETTLE_MS = 450;
/** How long an act waits for its world to be laid out at most (the camera's longest flight, and the layout). */
const LAND_MS = 3500;
const tokensOf = (s: Stage) => (s.brief?.look ? JSON.stringify(s.brief.look.tokens) : null);
/** The key a node of the world is known by (canvas.tsx `keyOf`). */
const keyOf = (n: World['nodes'][number]) => ('key' in n.data ? n.data.key : n.type === 'region' ? `region:${n.data.region}` : n.id);

/** Plays each change of `target` as acts (lib/studio/brief/stage.ts `actsOf`), one after another, and says what the canvas is given meanwhile. */
function useDirector(target: Stage, detail: Detail, reduced: boolean, paused: boolean) {
  const [shown, setShown] = useState(target);
  const [aim, setAim] = useState<CameraAim>('fit');
  const [reveal, setReveal] = useState<Record<string, number>>({});
  const played = useRef(target);
  const playedLook = useRef(tokensOf(target));
  const latest = useRef({ target, detail, reduced, paused });
  latest.current = { target, detail, reduced, paused };
  const busy = useRef(false);
  const landed = useRef<((at: number) => void) | null>(null);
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
    const id = ++run.current;
    for (const act of still_ ? still(acts) : acts) {
      // what the act times is hidden until its world is on the canvas, then drawn in on its own clock
      setReveal(Object.fromEntries(Object.keys(act.reveal).map((k) => [k, Number.POSITIVE_INFINITY])));
      const reshaped = reshapes(shownRef.current, act.stage, latest.current.detail);
      const land = reshaped ? new Promise<number>((done) => { landed.current = done; setTimeout(() => done(performance.now()), LAND_MS); }) : Promise.resolve(performance.now());
      setAim(act.aim);
      give(act.stage);
      const at = await land;
      landed.current = null;
      if (run.current !== id) return;
      setReveal(Object.fromEntries(Object.entries(act.reveal).map(([k, t]) => [k, at + t])));
      for (const [t, a] of act.aims) void sleep(Math.max(0, at + t - performance.now())).then(() => { if (run.current === id) setAim(a); });
      await sleep(Math.max(0, at + act.ms - performance.now()));
      if (run.current !== id) return;
    }
    setAim('fit');
    busy.current = false;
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
  /** The Brief as it is now was seen already (an answer's preview that was picked): it is what the canvas has, with nothing to play. */
  const adopt = useCallback((): boolean => {
    const { target: next } = latest.current;
    if (busy.current || next === played.current || !actsOf(played.current, next, { was: playedLook.current, now: tokensOf(next) }).length) return false;
    played.current = next;
    const look = tokensOf(next);
    if (look) playedLook.current = look;
    give(next);
    return true;
  }, []);

  return { shown, aim, reveal, adopt, onApply: (at: number) => landed.current?.(at) };
}

/** Where the camera is aimed, in a word (`fit`, `region:data`, `flow:appointmentFlow`, `data:Appointment`): the checks read it. */
const aimWords = (a: CameraAim) => (a === 'fit' ? 'fit' : 'key' in a ? a.key : a.focus ? `${a.region}:${a.focus}` : `region:${a.region}`);
/** The piece an element is part of (a note: the piece it is about). */
const pointedAt = (t: Element) => t.closest<HTMLElement>('[data-note]')?.dataset.of ?? t.closest('[data-key]')?.getAttribute('data-key') ?? null;

/** A key as a CSS attribute selector. */
const sel = (k: string) => `[data-key="${CSS.escape(k)}"]`;
/** A length on screen, whatever the camera's zoom (`--cv-z`, written by the notes' layer). */
const px = (n: number) => `calc(${n}px / var(--cv-z, 1))`;
/** What each mark looks like: on a piece (its outline), and on a line (its stroke); the same on screen at any zoom. */
const LOOK: Record<'lit' | 'hot' | Mark, [string, string]> = {
  lit: [`outline: ${px(2.5)} solid var(--theater-accent); outline-offset: ${px(3)};`, `stroke-width: ${px(3.5)} !important;`],
  hot: [`box-shadow: 0 0 0 ${px(3)} color-mix(in oklab, var(--ember) 60%, transparent), 0 0 ${px(18)} color-mix(in oklab, var(--ember) 40%, transparent);`, 'stroke: var(--ember) !important;'],
  ghost: [`outline: ${px(2)} dashed var(--ember); outline-offset: ${px(3)}; opacity: 0.72;`, `stroke-dasharray: ${px(6)} ${px(5)} !important; opacity: 0.72;`],
  gone: [`outline: ${px(2)} dashed var(--line-strong); outline-offset: ${px(3)}; opacity: 0.38;`, `stroke-dasharray: ${px(6)} ${px(5)} !important; opacity: 0.38;`],
};
function marksCss(marks: [string, keyof typeof LOOK][]): string {
  return marks.map(([k, m]) => `.s-brief-canvas ${sel(k)}:not(g){${LOOK[m][0]}--mark:${m}}.s-brief-canvas g${sel(k)}>path{${LOOK[m][1]}}.s-brief-canvas g${sel(k)}{--mark:${m}}`).join('\n');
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

export const BriefCanvas = forwardRef<BriefCanvasApi, Props>(function BriefCanvas({ stage: real, preview, brief, open, detail, hold, onLight, onPress, empty }, ref) {
  const reduced = useReducedMotion();
  // a preview holds the canvas still, and so does the first world laid out after it (it is the real one coming back). A preview that ends because its answer
  // was picked leaves the Brief with what it showed: its pieces are real now, and nothing is played again; the world makes room for them where they belong
  const [after, setAfter] = useState(false);
  const was = useRef(!!preview);
  const { shown, aim, reveal, adopt, onApply } = useDirector(real, detail, reduced, !!preview || hold);
  useEffect(() => {
    const ended = was.current && !preview;
    was.current = !!preview;
    if (!ended || adopt()) return;
    setAfter(true);
    const t = setTimeout(() => setAfter(false), 1500);   // a world that is laid out the same is not laid out again
    return () => clearTimeout(t);
  }, [preview]);
  const box = useRef<HTMLDivElement>(null);
  // a tall pane (beside the brief, a phone) has its regions stacked, a wide one in a row (lib/studio/theater/world.ts `stack`)
  const [stack, setStack] = useState(true);
  const shape = !blank(shown) || !!preview;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (el.clientWidth && el.clientHeight) setStack(el.clientWidth / el.clientHeight < 1.5); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [shape]);
  const input = useMemo(() => ({ ...(preview?.stage ?? shown), stack }), [preview, shown, stack]);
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
      ref={box} className="s-brief-canvas" data-aim={aimWords(aim)}
      onPointerOver={(e) => point(pointedAt(e.target as Element))}
      onPointerLeave={() => point(null)}
      onFocus={(e) => point(pointedAt(e.target as Element))}
      onBlur={() => point(null)}
    >
      <style>{css}</style>
      <Canvas
        input={input} detail={detail} reveal={reveal} camera={aim} live={live} reduced={reduced} still={!!preview || after}
        // the real world back: held a frame or two longer, so its camera cuts to it rather than flying
        onApply={(at) => { if (after && !preview) requestAnimationFrame(() => requestAnimationFrame(() => setAfter(false))); onApply(at); }} overlay={overlay} onPress={(k) => onPress(k)}
      />
    </div>
  );
});
