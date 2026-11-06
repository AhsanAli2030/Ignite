'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

/**
 * Kiln Panes, the rules of `Shell.split()` in studio/design/screens/shell.js: two panes and the edge between them (a Kiln
 * Splitter). `a` has the width (`def` until dragged), `b` takes the rest. Drag the edge to resize; past half a pane's minimum
 * it folds into its rail (only the sides in `fold`, one at a time); short of the minimum it holds. Double-click the edge: back
 * to the default. The edge is a window splitter: ← → move it 16px (⇧ 64px), ↵ folds or opens. Too narrow for both minimums,
 * the split folds `b` (or `a`) by itself until there is room again. Width and fold are remembered in
 * localStorage `studio-pane-<key>`. Nothing animates while dragging; a pane that opens fades in with a 2px blur.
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

/** A mounted split, as the Layout menu sees it. */
export type SplitEntry = { key: string; spec: SplitOptions['fold']; folded: (k: Side) => boolean; toggle: (k: Side) => void; open: (k: Side) => void; reset: () => void; min: () => number; el: () => HTMLElement | null };

const RAIL = 40;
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

/** The room a split inside `el` needs, or `fallback` when there is none. */
export function minInside(el: Element | null | undefined, fallback: number): number {
  for (const s of splits.values()) { const e = s.el(); if (el && e && e !== el && el.contains(e)) return Math.max(fallback, s.min()); }
  return fallback;
}

function reveal(el: HTMLElement | null) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el?.animate(still ? { opacity: [0, 1] } : { opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' });
}

/** What was remembered; null on a first visit. */
function load(o: SplitOptions): State | null {
  let saved: Partial<State> | null = null;
  try { saved = JSON.parse(localStorage.getItem(store(o.key)) ?? 'null'); } catch {}
  return saved && { w: typeof saved.w === 'number' ? saved.w : null, fold: saved.fold === 'a' || saved.fold === 'b' ? saved.fold : null, auto: null };
}

const save = (key: string, s: Pick<State, 'w' | 'fold'>) => { try { localStorage.setItem(store(key), JSON.stringify({ w: s.w || null, fold: s.fold || null })); } catch {} };

export function useSplit(o: SplitOptions) {
  const H = o.kind === 'line' ? 1 : 8;
  useSyncExternalStore(subscribe, getVersion, () => 0);
  const [saved] = useState(() => load(o));
  const [st, setSt] = useState<State>(() => saved ?? { w: null, fold: null, auto: null });
  const first = useRef(!saved && !!o.initial);   // the first visit's suggestion waits for a real measure
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLElement | null>(null);
  const sides = useRef<Record<Side, HTMLElement | null>>({ a: null, b: null });
  const opts = useRef(o);
  const drag = useRef(false);
  const was = useRef<Side | null | undefined>(undefined);
  const both = useRef(false);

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
  const widthA = () => (fold === 'a' ? RAIL : fold === 'b' ? boxW() - H - RAIL : sides.current.a?.getBoundingClientRect().width ?? 0);
  // no room for both: opening one folds the other (whether it was folded by hand or by itself)
  const open = (k: Side) => { if (fold !== k) return; if ((st.auto === k || boxW() < m.a + H + m.b) && o.fold[other(k)]) set(other(k)); else set(null); };
  const toggle = (k: Side) => (fold === k ? open(k) : set(k));
  const reset = () => { set(o.initial?.()?.fold ?? null, null, true); try { localStorage.removeItem(store(o.key)); } catch {} };
  // the least room it needs: what it has folded by hand, else the smallest it folds to by itself (an outer split leaves it
  // that, so a narrow panel folds its own side first and the conversation keeps its place)
  const min = () => {
    const f = st.fold ?? (o.fold.b ? 'b' : o.fold.a ? 'a' : null);
    return f === 'a' ? RAIL + H + m.b : f === 'b' ? m.a + H + RAIL : m.a + H + m.b;
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !desk()) return;
    e.preventDefault();
    const h = e.currentTarget;
    h.setPointerCapture(e.pointerId);
    drag.current = true;
    setDragging(true);
    document.documentElement.classList.add('k-resizing');
    const x0 = e.clientX, a0 = widthA(), w0 = st.w, dir = sw ? -1 : 1;
    let last: State = st;
    // folded on the way: it opens again at the width it had
    const move = (ev: globalThis.PointerEvent) => { const [f, w] = decide(a0 + (ev.clientX - x0) * dir); last = set(f, f ? w0 : w, true); };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
      drag.current = false;
      setDragging(false);
      document.documentElement.classList.remove('k-resizing');
      save(o.key, last);
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d) { e.preventDefault(); const [f, w] = decide(widthA() + d * (sw ? -1 : 1) * (e.shiftKey ? 64 : 16)); set(f, w); return; }
    if (e.key === 'Enter') { e.preventDefault(); set(fold ? null : o.fold.a ? 'a' : 'b'); }
  };

  // the newest closures for the Layout menu and for an outer split's minimum
  useLayoutEffect(() => { opts.current = o; splits.set(o.key, { key: o.key, spec: o.fold, folded: (k) => fold === k, toggle, open, reset, min, el: () => box.current }); });
  useEffect(() => () => { splits.delete(o.key); changed(); }, [o.key]);
  // a fold or an open: the pane that comes back fades in (not while dragging), and everyone hears about it
  useLayoutEffect(() => {
    const before = was.current;   // undefined on mount: the menu hears about a new split too
    was.current = fold;
    if (before === fold) return;
    if (before && !drag.current) reveal(sides.current[before]);
    changed();
  }, [fold]);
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
  }, [H]);

  const setBox = useCallback((el: HTMLElement | null) => { box.current = el; }, []);

  return {
    fold,
    folded: (k: Side) => fold === k,
    open,
    toggle,
    reset,
    containerProps: { ref: setBox, 'data-split': o.key, style: { '--split-cols': cols } as CSSProperties },
    handleProps: {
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
      onDoubleClick: () => { both.current = true; set(null, null); },
    },
    paneProps: (k: Side) => ({ ref: (el: HTMLElement | null) => { sides.current[k] = el; }, style: { order: order(k) }, 'data-folded': fold === k ? '' : undefined }),
    railProps: (k: Side) => ({ hidden: fold !== k, onClick: () => open(k), style: { order: order(k) } }),
  };
}
