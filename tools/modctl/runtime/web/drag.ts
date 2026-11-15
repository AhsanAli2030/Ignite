'use client';

/**
 * Dragging things between places, for the board and the chart: with a mouse, a finger (a long press, so a page still
 * scrolls) or the keyboard. No library: pointer events, a ghost that follows the pointer, and drop places marked in the
 * markup (`data-drop` with `data-drop-col`, optional `data-drop-lane`, `data-drop-axis` x, y or grid; items inside carry
 * `data-drag-id`). Near the edge of a scrolling box or the window it scrolls by itself.
 *
 * The keyboard: Space picks the focused item up, the arrow keys move it (← → between columns, ↑ ↓ within one, past the
 * end into the next lane), Space or Enter puts it down, Escape puts it back. Each step is announced.
 */
import * as React from 'react';

export interface Spot {
  col: string;
  lane?: string;
  /** where it lands among the items there (not counting the one being moved) */
  index: number;
}

export interface Drag {
  id: string;
  from: Spot;
  over: Spot | null;
  mode: 'pointer' | 'keyboard';
}

interface Opts {
  root: React.RefObject<HTMLElement | null>;
  /** the columns and lanes in reading order, for the keyboard */
  cols: string[];
  lanes?: string[];
  /** where an item is now */
  locate: (id: string) => Spot | undefined;
  /** how many items a place holds (without the moving one) */
  count: (col: string, lane?: string) => number;
  onDrop: (id: string, from: Spot, to: Spot) => void;
  announce: (text: string, d: Drag) => void;
  disabled?: boolean;
}

/** The item being held by a pointer. */
interface Held {
  ghost?: HTMLElement;
  dx: number;
  dy: number;
  x: number;
  y: number;
  raf?: number;
  boxes: HTMLElement[];
  started: boolean;
  timer?: ReturnType<typeof setTimeout>;
  id: string;
  from: Spot;
  pointer: number;
  startX: number;
  startY: number;
  source: HTMLElement;
}

const START_PX = 4;
const PRESS_MS = 220;
const EDGE = 56;

function spotAt(root: HTMLElement, x: number, y: number, id: string): Spot | null {
  const hit = document.elementsFromPoint(x, y).find((el) => el instanceof HTMLElement && el.dataset.drop !== undefined && root.contains(el)) as HTMLElement | undefined;
  if (!hit) return null;
  // x: a row; y: a column; grid: rows that wrap, read like text (before an item above its row, or left of its middle in it)
  const axis = hit.dataset.dropAxis === 'x' ? 'x' : hit.dataset.dropAxis === 'grid' ? 'grid' : 'y';
  const items = [...hit.querySelectorAll<HTMLElement>('[data-drag-id]')].filter((el) => el.dataset.dragId !== id && el.closest('[data-drop]') === hit);
  let index = items.length;
  for (const [i, el] of items.entries()) {
    const r = el.getBoundingClientRect();
    const before = axis === 'grid' ? y < r.top || (y <= r.bottom && x < r.left + r.width / 2) : axis === 'y' ? y < r.top + r.height / 2 : x < r.left + r.width / 2;
    if (before) {
      index = i;
      break;
    }
  }
  return { col: hit.dataset.dropCol ?? '', lane: hit.dataset.dropLane || undefined, index };
}

function scrollers(el: HTMLElement | null): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let n = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (/(auto|scroll)/.test(s.overflowX + s.overflowY) && (n.scrollWidth > n.clientWidth || n.scrollHeight > n.clientHeight)) out.push(n);
  }
  return out;
}

export function useDrag(o: Opts) {
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const ref = React.useRef(o);
  ref.current = o;
  const live = React.useRef<Held | null>(null);
  const dragRef = React.useRef<Drag | null>(null);
  dragRef.current = drag;

  const end = React.useCallback((drop: boolean) => {
    const l = live.current;
    live.current = null;
    if (l?.timer) clearTimeout(l.timer);
    if (l?.raf) cancelAnimationFrame(l.raf);
    l?.ghost?.remove();
    l?.source.style.removeProperty('opacity');
    document.body.style.removeProperty('user-select');
    const d = dragRef.current;
    setDrag(null);
    if (drop && d?.over) ref.current.onDrop(d.id, d.from, d.over);
  }, []);

  const begin = (l: Held) => {
    l.started = true;
    const r = l.source.getBoundingClientRect();
    const ghost = l.source.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('data-drag-id');
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { position: 'fixed', left: '0px', top: '0px', width: `${r.width}px`, pointerEvents: 'none', zIndex: '60', transform: `translate(${l.x - l.dx}px, ${l.y - l.dy}px) rotate(1.5deg)`, boxShadow: '0 12px 32px rgb(0 0 0 / 0.18)', opacity: '0.96' });
    ghost.dataset.state = 'ghost';
    document.body.appendChild(ghost);
    l.ghost = ghost;
    l.source.style.opacity = '0.35';
    document.body.style.userSelect = 'none';
    l.boxes = scrollers(l.source);
    setDrag({ id: l.id, from: l.from, over: l.from, mode: 'pointer' });
    const tick = () => {
      const cur = live.current;
      if (!cur) return;
      // near an edge: scroll that way
      for (const box of cur.boxes) {
        const b = box.getBoundingClientRect();
        if (cur.x > b.right - EDGE) box.scrollLeft += 12;
        else if (cur.x < b.left + EDGE) box.scrollLeft -= 12;
        if (box.scrollHeight > box.clientHeight) {
          if (cur.y > b.bottom - EDGE) box.scrollTop += 12;
          else if (cur.y < b.top + EDGE) box.scrollTop -= 12;
        }
      }
      if (cur.y > window.innerHeight - EDGE) window.scrollBy(0, 12);
      else if (cur.y < EDGE) window.scrollBy(0, -12);
      cur.raf = requestAnimationFrame(tick);
    };
    l.raf = requestAnimationFrame(tick);
  };

  React.useEffect(() => {
    const move = (e: PointerEvent) => {
      const l = live.current;
      if (!l || e.pointerId !== l.pointer) return;
      l.x = e.clientX;
      l.y = e.clientY;
      if (!l.started) {
        const far = Math.hypot(e.clientX - l.startX, e.clientY - l.startY) > START_PX;
        // a finger that moves before the long press is scrolling the page, not dragging
        if (e.pointerType === 'touch') {
          if (far) end(false);
          return;
        }
        if (!far) return;
        begin(l);
      }
      e.preventDefault();
      if (l.ghost) l.ghost.style.transform = `translate(${l.x - l.dx}px, ${l.y - l.dy}px) rotate(1.5deg)`;
      const root = ref.current.root.current;
      if (!root) return;
      const over = spotAt(root, l.x, l.y, l.id);
      setDrag((d) => (d && JSON.stringify(d.over) !== JSON.stringify(over) ? { ...d, over } : d));
    };
    const up = (e: PointerEvent) => {
      const l = live.current;
      if (!l || e.pointerId !== l.pointer) return;
      end(l.started);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && live.current) end(false);
    };
    const cancel = () => live.current && end(false);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
    };
  }, [end]);

  /** On an item's pointerdown. */
  const pointerDown = (id: string, e: React.PointerEvent<HTMLElement>) => {
    if (ref.current.disabled || e.button !== 0 || live.current) return;
    if ((e.target as HTMLElement).closest('button, a, input, [data-no-drag]')) return;
    const from = ref.current.locate(id);
    if (!from) return;
    const r = e.currentTarget.getBoundingClientRect();
    const l = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, boxes: [], started: false, id, from, pointer: e.pointerId, startX: e.clientX, startY: e.clientY, source: e.currentTarget } as Held;
    live.current = l;
    if (e.pointerType === 'touch') {
      l.timer = setTimeout(() => {
        if (live.current === l && !l.started) {
          navigator.vibrate?.(10);
          begin(l);
        }
      }, PRESS_MS);
    }
  };

  /** On an item's keydown: returns true when it handled the key. */
  const keyDown = (id: string, e: React.KeyboardEvent<HTMLElement>): boolean => {
    const o2 = ref.current;
    if (o2.disabled) return false;
    const d = dragRef.current;
    if (!d) {
      if (e.key !== ' ') return false;
      const from = o2.locate(id);
      if (!from) return false;
      e.preventDefault();
      const next: Drag = { id, from, over: from, mode: 'keyboard' };
      setDrag(next);
      o2.announce('lifted', next);
      return true;
    }
    if (d.id !== id || d.mode !== 'keyboard') return false;
    const over = d.over ?? d.from;
    const ci = o2.cols.indexOf(over.col);
    const lanes = o2.lanes ?? [];
    const li = over.lane ? lanes.indexOf(over.lane) : -1;
    let to: Spot | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const col = o2.cols[ci + (e.key === 'ArrowRight' ? 1 : -1)];
      if (col) to = { col, lane: over.lane, index: Math.min(over.index, o2.count(col, over.lane)) };
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const down = e.key === 'ArrowDown';
      const n = o2.count(over.col, over.lane);
      if (down && over.index < n) to = { ...over, index: over.index + 1 };
      else if (!down && over.index > 0) to = { ...over, index: over.index - 1 };
      else if (li >= 0 && lanes[li + (down ? 1 : -1)]) {
        const lane = lanes[li + (down ? 1 : -1)];
        to = { col: over.col, lane, index: down ? 0 : o2.count(over.col, lane) };
      }
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      setDrag(null);
      if (JSON.stringify(over) !== JSON.stringify(d.from)) o2.onDrop(d.id, d.from, over);
      else o2.announce('dropped', d);
      return true;
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDrag(null);
      o2.announce('cancelled', d);
      return true;
    } else if (e.key === 'Tab') {
      setDrag(null);
      o2.announce('cancelled', d);
      return false;
    }
    if (!to) return e.key.startsWith('Arrow') ? (e.preventDefault(), true) : false;
    e.preventDefault();
    const next = { ...d, over: to };
    setDrag(next);
    o2.announce('moved', next);
    return true;
  };

  return { drag, pointerDown, keyDown, cancel: () => end(false) };
}
