'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { reducedMotion } from '@/lib/reduced-motion';

/**
 * Kiln Panes, the rules of `Shell.split()` in studio/design/screens/shell.js: two panes and the edge between them (a Kiln
 * Splitter). `a` has the width (`def` until dragged), `b` takes the rest. Drag the edge to resize; past half a pane's minimum
 * it folds into its rail (only the sides in `fold`, one at a time); short of the minimum it holds. Double-click the edge: back
 * to the default. The edge is a window splitter: ← → move it 16px (⇧ 64px), ↵ folds or opens. Too narrow for both minimums,
 * the split folds `b` (or `a`) by itself until there is room again. Width and fold are remembered in
 * localStorage `studio-pane-<key>`.
 *
 * The edge is moved by the hand and then by springs (Kiln.motion, Apple's fluid rules):
 * - the press answers at once (the edge lights); nothing moves for 10px (hysteresis), then the edge follows the pointer 1:1, keeping the grab offset
 *   (pointer capture);
 * - past a pane's minimum it rubber-bands (the pane narrows a little, ever more stubbornly), and the pane that would fold dims;
 * - on release the pointer's speed goes to the spring: a release past half the minimum folds the pane, and so does a flick whose projected
 *   endpoint (`project(v)`) passes that line; otherwise the edge springs back to the minimum carrying the speed. A fold and an unfold are the same
 *   spring, so they can be taken in the middle: grabbing the edge goes on from the width drawn;
 * - a double-click springs back to the default; the arrow keys, Enter, and anything a key began do not animate. With reduced motion nothing springs and
 *   nothing slides: the edge clamps at a minimum instead of rubber-banding, a fold fades the pane out (`data-folding`) and is made when it is clear, and a pane
 *   that comes back is there at once and fades in.
 * While it moves, the columns are written to the container as `--split-live` (frame.css reads it before `--split-cols`), so a drag does not
 * render React; the state follows when the edge comes to rest.
 *
 * A fold for a moment (the Build stage, which takes the screen after Approve: `fold(k, { keep: true })` and `unfold`, through `splitOf`) is always animated,
 * whatever began it (⌘↵ too): the edge springs, the pane slides out as it fades (a fade under reduced motion); `keep`: it is not saved, so every other
 * project, and the next visit, are laid out as the person left them.
 */
export type Side = 'a' | 'b';
export type FoldSpec = { icon: string; label: string; foot?: boolean };
export type SplitOptions = {
  key: string;
  /** The edge's name: "Resize the conversation". */
  label: string;
  /** `gap`: the 8px canvas gutter between two surfaces; `line`: the 1px hairline inside one. */
  kind?: 'gap' | 'line';
  /** No pane goes under its minimum. `b` may be a function: a split inside it needs room for its own two panes (`minInside`). */
  min: { a: number; b: number | (() => number) };
  /** `a`'s width until someone drags it, as CSS. */
  def: string;
  fold: Partial<Record<Side, FoldSpec>>;
  /** `b` drawn first. */
  swapped?: boolean;
  /**
   * The first visit's layout: a suggestion, kept once someone changes it. Asked once the split is laid out (its first
   * non-zero measure), never during a render: a view loading under Suspense is rendered while the page is hidden.
   */
  initial?: () => { fold?: Side } | null;
};
type State = { w: number | null; fold: Side | null; auto: Side | null };

/** Folds made for a moment, not for good (the Build stage): `keep`, not saved; `now`: made at once, for a view transition that draws the change (Approve → Build). */
export type FoldOptions = { keep?: boolean; now?: boolean };
/** A mounted split, as the Layout menu sees it. */
export type SplitEntry = {
  key: string; spec: SplitOptions['fold']; folded: (k: Side) => boolean; toggle: (k: Side) => void; open: (k: Side, now?: boolean) => void;
  /** Folds `k` by the spring (a fade under reduced motion), whatever began it, a key too; nothing when it is folded already. */
  fold: (k: Side, o?: FoldOptions) => void;
  /** Opens `k` again by the spring (under reduced motion it is there at once, and fades in); nothing when it is open. */
  unfold: (k: Side, o?: FoldOptions) => void;
  reset: () => void; min: () => number; el: () => HTMLElement | null;
};

const RAIL = 40;
const HYSTERESIS = 10;   // px of travel before the edge follows the pointer
const RUBBER = 120;   // the dimension of the rubber band: how far past its limit an edge can be pulled, at most
const FLICK = 300;   // px/s: a release slower than this is a placing, not a flick
const PULL = 0.55;   // how hard the rubber band pulls (Kiln.motion's default)
const MOVE = { damping: 1, response: 0.35 };   // critically damped; the edge never overshoots
const SLIDE = 32;   // px a pane folded for a moment travels toward its rail as it fades (and comes back from)
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';   // Kiln's --ease-out, for the Web Animations
const other = (k: Side): Side => (k === 'a' ? 'b' : 'a');
const store = (key: string) => `studio-pane-${key}`;
const DESK = '(min-width: 761px)';
const desk = () => matchMedia(DESK).matches;
const minsOf = (o: SplitOptions) => ({ a: o.min.a, b: typeof o.min.b === 'function' ? o.min.b() : o.min.b });

const splits = new Map<string, SplitEntry>();
const subs = new Set<() => void>();
let version = 0;
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const getVersion = () => version;
/** Something folded or opened: every split lays out again (an outer one may need more room), and Cinder can leave a hidden pane. */
function changed() {
  version++;
  subs.forEach((f) => f());
  document.dispatchEvent(new CustomEvent('studio:panes'));
}

/** The mounted splits, outer ones first; re-renders when any of them folds or opens. */
export function useSplits(): SplitEntry[] {
  useSyncExternalStore(subscribe, getVersion, () => 0);
  return [...splits.values()].sort((x, y) => (x.el()?.contains(y.el()) ? -1 : y.el()?.contains(x.el()) ? 1 : 0));
}

/** A mounted split by its key, for a caller outside it (the Build stage folds the conversation); none while it is not mounted. Not a hook: read it where it is used. */
export const splitOf = (key: string): SplitEntry | undefined => splits.get(key);

/** The room a split inside `el` needs, or `fallback` when there is none. */
export function minInside(el: Element | null | undefined, fallback: number): number {
  for (const s of splits.values()) { const e = s.el(); if (el && e && e !== el && el.contains(e)) return Math.max(fallback, s.min()); }
  return fallback;
}

const reduced = () => reducedMotion();
/** Springs run for a pointer; a key, and reduced motion, move at once. */
const springs = () => !reduced() && !window.Kiln.byKey();
/** What a pointer makes happen is animated and what a key makes happen is not: by a spring, or, under reduced motion, by a fade. */
const animates = () => !window.Kiln.byKey();

function reveal(el: HTMLElement | null) {
  el?.animate(reduced() ? { opacity: [0, 1] } : { opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' });
}

/** What was remembered; null on a first visit. */
function load(o: SplitOptions): State | null {
  let saved: Partial<State> | null = null;
  try { saved = JSON.parse(localStorage.getItem(store(o.key)) ?? 'null'); } catch {}
  return saved && { w: typeof saved.w === 'number' ? saved.w : null, fold: saved.fold === 'a' || saved.fold === 'b' ? saved.fold : null, auto: null };
}

const save = (key: string, s: Pick<State, 'w' | 'fold'>) => { try { localStorage.setItem(store(key), JSON.stringify({ w: s.w || null, fold: s.fold || null })); } catch {} };

/**
 * `on`: false while the split has no second pane (Simple, where the first pane is alone): the hook keeps its place in the tree so the pane (and what is in
 * it) is not made again when the second one comes, but registers nowhere, measures nothing and holds no state; it is a fresh split when it is on again.
 */
export function useSplit(o: SplitOptions, on = true) {
  const H = o.kind === 'line' ? 1 : 8;
  useSyncExternalStore(subscribe, getVersion, () => 0);
  const [saved] = useState(() => load(o));
  const [st, setSt] = useState<State>(() => saved ?? { w: null, fold: null, auto: null });
  const first = useRef(!saved && !!o.initial);   // the first visit's suggestion waits for a real measure
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  // it went off: what it held (a fold, a width) goes with the second pane, and the next time it is on it is what a new split would be (state set while rendering, from the render it is for)
  const [wasOn, setWasOn] = useState(on);
  if (wasOn !== on) {
    setWasOn(on);
    if (!on) { setSt(load(o) ?? { w: null, fold: null, auto: null }); setWidth(0); }
  }
  const box = useRef<HTMLElement | null>(null);
  const sides = useRef<Record<Side, HTMLElement | null>>({ a: null, b: null });
  const handle = useRef<HTMLDivElement | null>(null);
  const opts = useRef(o);
  const drag = useRef(false);
  const was = useRef<Side | null | undefined>(undefined);
  const both = useRef(false);
  /**
   * The spring that is moving the edge now: what it will leave when it arrives (what a key, or the edge being let go of, makes final), and how to
   * send it on again from some width (a press that moved nothing lets the caught spring go on).
   */
  const run = useRef<{ stop: () => void; arrive: () => void; sp?: KilnSpring; again: (from: number, v: number) => void } | null>(null);
  /** The state as the last `set` made it (a closure is the state of its render: a key in the middle of a spring needs the newest). */
  const last = useRef(st);

  const fold = st.fold ?? st.auto;
  const m = minsOf(o), sw = !!o.swapped;
  const A = fold === 'a' ? `${RAIL}px` : fold === 'b' ? 'minmax(0, 1fr)' : `minmax(${m.a}px, ${st.w ? `${st.w}px` : o.def})`;
  const B = fold === 'b' ? `${RAIL}px` : `minmax(${fold ? 0 : m.b}px, 1fr)`;
  const cols = (sw ? [B, `${H}px`, A] : [A, `${H}px`, B]).join(' ');
  const order = (k: Side) => ((k === 'a') !== sw ? 1 : 3);

  const boxW = () => {
    const el = box.current;
    if (!el) return 0;
    const cs = getComputedStyle(el);
    return el.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  };
  const set = (f: Side | null, w?: number | null, keep = false): State => {
    const next = { w: w === undefined ? st.w : w, fold: f, auto: null };
    last.current = next;
    setSt(next);
    if (!keep) save(o.key, next);
    return next;
  };
  // pA: where the edge would leave a. Short of half a minimum the pane folds; short of the minimum it holds there
  const decide = (pA: number): [Side | null, number | undefined] => {
    const t = boxW(), pB = t - H - pA;
    if (o.fold.a && pA < m.a / 2) return ['a', undefined];
    if (o.fold.b && pB < m.b / 2) return ['b', undefined];
    return [null, Math.round(Math.max(m.a, Math.min(pA, t - H - m.b)))];
  };
  // how wide a looks: where the edge is, not the pane's box (a pane under its minimum keeps its minimum width and is cropped, see `crop`)
  const widthA = () => {
    if (fold === 'a') return RAIL;
    if (fold === 'b') return boxW() - H - RAIL;
    const h = handle.current, el = box.current;
    if (!h || !el) return sides.current.a?.getBoundingClientRect().width ?? 0;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), e = h.getBoundingClientRect();
    return sw ? r.right - parseFloat(cs.paddingRight) - e.right : e.left - r.left - parseFloat(cs.paddingLeft);
  };
  /** The widest and the narrowest a gets with both panes at their minimums. */
  const limits = (): [number, number] => { const lo = m.a, hi = boxW() - H - m.b; return [lo, Math.max(lo, hi)]; };

  // --- the edge in motion: the columns are written to the container, not rendered ---
  const colsAt = (pA: number) => { const a = `${Math.max(0, pA)}px`, b = 'minmax(0, 1fr)'; return (sw ? [b, `${H}px`, a] : [a, `${H}px`, b]).join(' '); };
  const room = useRef(0);   // the container's width while the edge moves (read once, not per frame)
  // a pane squeezed under its minimum is not laid out narrower (its words would wrap, its composer would grow): it keeps its minimum width and is cropped
  const crop = (el: HTMLElement | null, over: number, min: number) => {
    if (!el) return;
    if (over > 0.5) { el.style.minWidth = `${min}px`; el.style.clipPath = `inset(0 ${over}px 0 0)`; }
    else if (el.style.clipPath) { el.style.minWidth = ''; el.style.clipPath = ''; }
  };
  const paint = (pA: number) => {
    box.current?.style.setProperty('--split-live', colsAt(pA));
    crop(sides.current.a, m.a - pA, m.a);
    crop(sides.current.b, m.b - (room.current - H - pA), m.b);
  };
  const clearLive = () => { box.current?.style.removeProperty('--split-live'); crop(sides.current.a, 0, 0); crop(sides.current.b, 0, 0); };
  /** The stage's slide (a fold for a moment): the pane going toward its rail as it fades, or coming back from there. */
  const slide = useRef<Animation | null>(null);
  const towards = (k: Side) => ((k === 'a') !== sw ? -1 : 1) * SLIDE;
  const slideOut = (k: Side) => {
    const el = sides.current[k];
    if (!el) return;
    slide.current?.cancel();
    el.style.transitionDuration = 'var(--dur-enter)';   // (the fade `data-folding` makes, a beat longer: the stage clears, it does not blink)
    slide.current = el.animate([{ transform: 'none', filter: 'blur(0)' }, { transform: `translateX(${towards(k)}px)`, filter: 'blur(4px)' }], { duration: 420, easing: EASE_OUT, fill: 'forwards' });
  };
  const slideIn = (k: Side) => {
    const el = sides.current[k];
    if (!el) return;
    slide.current?.cancel();
    slide.current = el.animate([{ transform: `translateX(${towards(k)}px)` }, { transform: 'none' }], { duration: 420, easing: EASE_OUT });
  };
  const fading = () => {
    for (const k of ['a', 'b'] as const) { sides.current[k]?.removeAttribute('data-fold-ready'); sides.current[k]?.removeAttribute('data-folding'); sides.current[k]?.style.removeProperty('transition-duration'); }
    slide.current?.cancel();
    slide.current = null;
  };
  /** The edge is where it is drawn and the state says so: leaves the springs, the live columns and the dimming. */
  const arrived = (change: () => void) => { run.current = null; flushSync(change); clearLive(); fading(); };
  /**
   * Stops a spring where it is, and says how fast it was going. `end`: what it was heading for is made final at once (a key); not: the edge stays
   * where it is drawn (a hand, or another spring that goes on from there).
   */
  const halt = (end = false) => { const r = run.current; run.current = null; r?.stop(); if (r && end) r.arrive(); return r?.sp?.velocity ?? 0; };
  /**
   * Springs the edge from `from` to `to`. `v`: the speed it starts with; not given, it is the speed of the spring this one takes over from (a new
   * target never restarts at rest). `on`: what to show while it moves (it is shown again when a press that moved nothing lets the spring go on).
   */
  const glide = (from: number, to: number, arrive: () => void, v?: number, on?: () => void) => {
    const carried = halt();
    room.current = boxW();
    const sp = window.Kiln.motion.spring({ value: from, target: to, velocity: v ?? carried, ...MOVE });
    on?.();
    paint(from);
    const stop = window.Kiln.motion.run((dt) => {
      const more = sp.step(dt);
      paint(sp.value);
      if (!more) { arrive(); return false; }
    });
    run.current = { stop, arrive, sp, again: (f, vel) => glide(f, to, arrive, vel, on) };
  };
  /** `o.def` as pixels in this container (it can be a share of its width). */
  const defPx = () => {
    const el = box.current;
    if (!el) return m.a;
    const wrap = document.createElement('div'), probe = document.createElement('div');
    wrap.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;height:0;overflow:hidden;width:${boxW()}px`;
    probe.style.width = o.def;
    wrap.appendChild(probe);
    el.appendChild(wrap);
    const w = probe.getBoundingClientRect().width;
    wrap.remove();
    return w;
  };
  const clamp = (pA: number) => { const [lo, hi] = limits(); return Math.max(lo, Math.min(pA, hi)); };

  /**
   * Reduced motion: the pane fades out over dur-base (`data-folding`), and when it is clear the fold is made; the other pane takes the room while the
   * folded one cannot be seen. The edge stays where it was let go. A press, a key or a tap in the middle of it is taken like a spring's.
   */
  const fadeFold = (k: Side, keep = false) => {
    halt();
    const w0 = st.w, pane = sides.current[k];
    const stop = () => { clearTimeout(timer); pane?.removeEventListener('transitionend', end); };
    const arrive = () => { stop(); arrived(() => set(k, w0, keep)); reveal(box.current?.querySelector<HTMLElement>(':scope > .k-rail:not([hidden])') ?? null); };
    const end = (e: TransitionEvent) => { if (e.target === pane && e.propertyName === 'opacity') arrive(); };
    const timer = window.setTimeout(arrive, 400);   // (should the fade never run: a pane already clear)
    pane?.addEventListener('transitionend', end);
    pane?.setAttribute('data-folding', '');
    run.current = { stop, arrive, again: () => fadeFold(k, keep) };
  };
  /**
   * Folds `k` into its rail: the edge springs to the rail's width, the pane dims on the way, and the state follows when it is there. `keep`: not saved;
   * `slides`: the pane slides toward its rail as it fades (a fold for a moment, the stage's).
   */
  const foldTo = (k: Side, from = widthA(), v?: number, keep = false, slides = false) => {
    if (reduced()) { fadeFold(k, keep); return; }
    const w0 = st.w, to = k === 'a' ? RAIL : boxW() - H - RAIL;
    const arrive = () => {
      arrived(() => set(k, w0, keep));
      reveal(box.current?.querySelector<HTMLElement>(':scope > .k-rail:not([hidden])') ?? null);
    };
    glide(from, to, arrive, v, () => { sides.current[k]?.setAttribute('data-folding', ''); if (slides) slideOut(k); });
  };
  /** Opens `k` from its rail: the state is final at once, the edge starts at the rail's width and springs to the pane's. `keep`, `slides`: as `foldTo`'s. */
  const unfoldTo = (k: Side, w: number | null = st.w, keep = false, slides = false) => {
    const from = k === 'a' ? RAIL : boxW() - H - RAIL, v = halt();
    room.current = boxW();
    paint(from);
    flushSync(() => set(null, w, keep));
    if (slides) slideIn(k);
    glide(from, clamp(w ?? defPx()), () => arrived(() => {}), v);
  };
  /**
   * A fold for a moment (`splitOf(key).fold`: the Build stage folds the conversation): by the spring, the pane sliding out as it fades, whatever began it, a
   * key too; a fade under reduced motion. On a phone the panes are tabs: the state alone. `keep`: not saved.
   */
  const foldFor = (k: Side, { keep = false, now = false }: FoldOptions = {}) => {
    if (fold === k || !o.fold[k]) return;
    if (now || !desk() || fold === other(k)) { halt(true); fading(); clearLive(); set(k, undefined, keep); return; }   // (the other side folded: they trade at once)
    foldTo(k, widthA(), undefined, keep, true);
  };
  /** Opens it again the same way (`splitOf(key).unfold`); one on its way to its rail turns back where it is drawn. Under reduced motion it is there at once, and fades in. */
  const unfoldFor = (k: Side, { keep = false }: FoldOptions = {}) => {
    if (fold !== k) {
      if (!run.current || !sides.current[k]?.hasAttribute('data-folding')) return;
      fading();   // folding now: it comes back from where the edge is drawn
      if (reduced()) { halt(); clearLive(); return; }
      glide(widthA(), clamp(st.w ?? defPx()), () => arrived(() => {}));
      return;
    }
    if ((st.auto === k || boxW() < m.a + H + m.b) && o.fold[other(k)]) { halt(true); set(other(k), undefined, keep); return; }
    if (reduced() || !desk()) { halt(true); set(null, undefined, keep); return; }
    unfoldTo(k, st.w, keep, true);
  };
  // no room for both: opening one folds the other (whether it was folded by hand or by itself)
  const open = (k: Side, now = false) => {   // `now`: the caller reads the pane's layout next (it scrolls to a sentence in it), so it opens at once
    if (fold !== k) return;
    if ((st.auto === k || boxW() < m.a + H + m.b) && o.fold[other(k)]) { halt(true); set(other(k)); }
    else if (springs() && !now) unfoldTo(k);
    else { halt(true); set(null); }
  };
  const toggle = (k: Side) => { if (fold === k) open(k); else if (animates() && !st.auto) foldTo(k); else { halt(true); set(k); } };
  const reset = () => { halt(true); set(o.initial?.()?.fold ?? null, null, true); try { localStorage.removeItem(store(o.key)); } catch {} };
  // the least room it needs: what it has folded by hand, else the smallest it folds to by itself (an outer split leaves it
  // that, so a narrow panel folds its own side first and the conversation keeps its place)
  const min = () => {
    const f = st.fold ?? (o.fold.b ? 'b' : o.fold.a ? 'a' : null);
    return f === 'a' ? RAIL + H + m.b : f === 'b' ? m.a + H + RAIL : m.a + H + m.b;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !desk()) return;
    e.preventDefault();
    const h = e.currentTarget, M = window.Kiln.motion;
    try { h.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    // a spring in the middle is taken from where it is drawn: its width is read from the page, the spring stops, and the pane that was clearing
    // is not clearing any more (it goes back up to what the hand says, never left at nothing under the hand)
    const caught = run.current, a0 = widthA(), w0 = st.w, dir = sw ? -1 : 1, T = boxW(), x0 = e.clientX;
    halt();
    fading();
    drag.current = true;
    setDragging(true);   // the press answers at once
    room.current = T;
    let folded = fold === 'a' || fold === 'b' ? fold : null as Side | null;   // folded on the way: it opens again at the width it had
    // the band's limits. An edge caught outside them (a fold or a spring-back in the middle) takes the place where it is as the limit on its side:
    // the hand brings it in 1:1, from where it is drawn, and the band begins where the real limit does
    const [lo, hi] = limits(), lo2 = folded ? lo : Math.min(lo, a0), hi2 = folded ? hi : Math.max(hi, a0);
    const rawTrack = M.tracker(), shownTrack = M.tracker();
    let went = false, raw = a0, shown = a0;
    const ready = (r: number): Side | null => (o.fold.a && r < m.a / 2 ? 'a' : o.fold.b && T - H - r < m.b / 2 ? 'b' : null);
    const mark = (r: Side | null) => { for (const k of ['a', 'b'] as const) { if (r === k) sides.current[k]?.setAttribute('data-fold-ready', ''); else sides.current[k]?.removeAttribute('data-fold-ready'); } };
    if (!folded) mark(ready(a0));   // caught below half the minimum: letting go here folds, and the pane says so from the first frame
    const move = (ev: globalThis.PointerEvent) => {
      const dx = (ev.clientX - x0) * dir;
      if (!went) {
        if (Math.abs(dx) < HYSTERESIS) return;
        went = true;
        // the cursor and no-select over the whole page begin when the edge does move, not at the press: `html.k-resizing *` restyles every element, twice for a press and its release, and a double-click moves nothing
        document.documentElement.classList.add('k-resizing');
      }
      raw = a0 + dx;
      if (folded) {   // a pane's rail: the edge opens it once it is dragged out past half its minimum
        const [f] = decide(raw);
        if (f) return;
        shown = Math.max(lo, raw);
        paint(shown);
        flushSync(() => set(null, w0, true));
        folded = null;
      } else {
        shown = reduced() ? Math.max(lo2, Math.min(raw, hi2)) : M.band(raw, lo2, hi2, RUBBER, PULL);   // held between the minimums, resisting past them (reduced motion: held at them, so a release has nothing to spring back from)
        paint(shown);
      }
      rawTrack.push(ev.timeStamp, raw, 0);
      shownTrack.push(ev.timeStamp, shown, 0);
      mark(ready(raw));   // where letting go would fold
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); h.removeEventListener('lostpointercapture', up);
      drag.current = false;
      setDragging(false);
      document.documentElement.classList.remove('k-resizing');
      if (!went || folded) {
        // let go without moving: a spring that was caught goes on from where it is drawn (it is not given the width the state still has)
        if (caught && !folded) caught.again(a0, 0); else { clearLive(); fading(); }
        return;
      }
      const now = performance.now(), vRaw = rawTrack.velocity(now)[0], vShown = shownTrack.velocity(now)[0];
      const end = raw + M.project(vRaw), flick = Math.abs(vRaw) > FLICK;
      // past half a minimum, or a flick that would carry it there: it folds. Otherwise it settles at the nearest width it can have
      const k: Side | null = o.fold.a && (raw < m.a / 2 || (flick && vRaw < 0 && end < m.a / 2)) ? 'a'
        : o.fold.b && (T - H - raw < m.b / 2 || (flick && vRaw > 0 && T - H - end < m.b / 2)) ? 'b' : null;
      if (k) {
        if (animates()) foldTo(k, shown, vShown);
        else { clearLive(); fading(); flushSync(() => set(k, w0)); reveal(box.current?.querySelector<HTMLElement>(':scope > .k-rail:not([hidden])') ?? null); }
        return;
      }
      const to = Math.max(lo, Math.min(raw, hi)), w = Math.round(to);
      const arrive = () => arrived(() => set(null, w));
      // inside the minimums it is placed where it is let go, whatever the speed; in the rubber band it springs back to the limit carrying the speed it had
      if (springs() && Math.abs(shown - to) > 0.5) glide(shown, to, arrive, vShown);
      else { clearLive(); flushSync(() => set(null, w)); }
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up); h.addEventListener('lostpointercapture', up);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d) {   // a step from where the edge is drawn, also in the middle of a spring (the live columns are read before they are cleared)
      e.preventDefault();
      const drawn = widthA();
      halt(); clearLive(); fading();
      const [f, w] = decide(drawn + d * (sw ? -1 : 1) * (e.shiftKey ? 64 : 16));
      set(f, w);
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); halt(true); const f = last.current.fold ?? last.current.auto; set(f ? null : o.fold.a ? 'a' : 'b'); }   // what a spring was heading for is made final first, then Enter folds or opens from there
  };
  // the double-click puts both back to the default width: by a spring from where the edge is drawn, or at once
  const onDoubleClick = () => {
    if (!springs()) { halt(true); both.current = true; set(null, null); return; }
    const from = widthA(), to = clamp(defPx());
    if (fold) { room.current = boxW(); paint(from); flushSync(() => set(null, null)); }
    glide(from, to, () => arrived(() => set(null, null)));
  };

  // the newest closures for the Layout menu and for an outer split's minimum
  useLayoutEffect(() => { last.current = st; opts.current = o; if (on) splits.set(o.key, { key: o.key, spec: o.fold, folded: (k) => fold === k, toggle, open, fold: foldFor, unfold: unfoldFor, reset, min, el: () => box.current }); });
  useEffect(() => { if (on) return () => { splits.delete(o.key); changed(); }; }, [o.key, on]);
  useEffect(() => () => { const r = run.current; run.current = null; r?.stop(); }, []);
  useLayoutEffect(() => { if (!on) halt(); }, [on]);   // a spring in the middle goes with the second pane
  // a fold or an open: the pane that comes back fades in (not while dragging), and everyone hears about it
  useLayoutEffect(() => {
    if (!on) { was.current = undefined; return; }
    const before = was.current;   // undefined on mount: the menu hears about a new split too
    was.current = fold;
    if (before === fold) return;
    if (before && !drag.current) reveal(sides.current[before]);
    changed();
  }, [fold, on]);
  useLayoutEffect(() => {
    if (!both.current) return;
    both.current = false;
    reveal(sides.current.a);
    reveal(sides.current.b);
  });
  // too narrow for both minimums: fold by itself, and open again when there is room
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const x = opts.current, t = boxW(), mm = minsOf(x);
      if (first.current && t > 0) {   // laid out now: the first visit's suggestion can measure what it needs
        first.current = false;
        const f = x.initial?.()?.fold;
        if (f) setSt((s) => (s.fold ? s : { ...s, fold: f }));
      }
      setWidth(t);
      setSt((s) => {
        const want = desk() && !s.fold && t < mm.a + H + mm.b ? (x.fold.b ? 'b' : x.fold.a ? 'a' : null) : null;
        return s.auto === want ? s : { ...s, auto: want };
      });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const mq = matchMedia(DESK);
    mq.addEventListener('change', fit);
    return () => { ro.disconnect(); mq.removeEventListener('change', fit); };
  }, [H, on]);

  const setBox = useCallback((el: HTMLElement | null) => { box.current = el; }, []);

  return {
    fold,
    folded: (k: Side) => fold === k,
    open,
    toggle,
    reset,
    containerProps: { ref: setBox, 'data-split': o.key, style: { '--split-cols': cols } as CSSProperties },
    handleProps: {
      ref: handle,
      className: `k-split k-split--${o.kind ?? 'gap'}`,
      role: 'separator',
      tabIndex: 0,
      'aria-orientation': 'vertical' as const,
      'aria-label': o.label,
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': fold === 'a' ? 0 : fold === 'b' ? 100 : st.w && width ? Math.round((st.w / width) * 100) : 50,
      'data-dragging': dragging ? '' : undefined,
      style: { order: 2 },
      onPointerDown,
      onKeyDown,
      onDoubleClick,
    },
    paneProps: (k: Side) => ({ ref: (el: HTMLElement | null) => { sides.current[k] = el; }, style: { order: order(k) }, 'data-pane': '', 'data-folded': fold === k ? '' : undefined }),
    railProps: (k: Side) => ({ hidden: fold !== k, onClick: () => open(k), style: { order: order(k) } }),
  };
}
