'use client';

/**
 * What sits in the conversation glides to its new place instead of jumping there. The rail is bottom-anchored: when a question gives way to the wait (a shorter block) the
 * idea and the trail above it move by the difference in one frame. FLIP, on `transform` only: each commit, in a layout effect, `useSettle` reads where each element is drawn,
 * cancels the glide it may be in, reads where it now is, works out where it was drawn before the commit, and if that is 2px or more from where it is, animates it from there.
 * It is interruptible from its live position: a change while a glide runs starts the next one from where the element is drawn, so two changes in a row never jump.
 * Under reduced motion nothing glides.
 *
 * `Settle` (2026-11-27, plan mode's thread: the question box coming and going in the dock under it, a thought line handing over to its recap) is the same glide read
 * from a snapshot taken just before each commit changes the page (a class's `getSnapshotBeforeUpdate`), so it needs no marks kept between commits, and it follows the
 * conversation's own scroll (thread.tsx keeps its end in view, after the commit and before the frame is painted): an element the scroll moves glides from where it was
 * drawn too, instead of jumping by the scroll.
 */
import { Component, useEffect, useLayoutEffect, useRef } from 'react';
import { reducedMotion } from '@/lib/reduced-motion';

const MS = 280, EASE = 'cubic-bezier(.23, 1, .32, 1)', FAR = 2;

/** `top`: where the element's own place is (viewport px, no glide in it) as of the last commit, scroll or glide's end. `glide`: the one running. */
type Mark = { top: number; glide: Animation | null };

/** How far a running glide has the element drawn from its place. */
function offset(el: HTMLElement) {
  const t = getComputedStyle(el).transform;
  return t === 'none' ? 0 : new DOMMatrixReadOnly(t).m42;
}

export function useSettle(find: () => HTMLElement[]) {
  const marks = useRef(new Map<HTMLElement, Mark>());
  const latest = useRef(find);
  const bound = useRef<{ el: Element; off: () => void } | null>(null);

  useLayoutEffect(() => {
    latest.current = find;
    const reduced = reducedMotion(), els = find();
    for (const el of els) {
      const m = marks.current.get(el);
      const shown = el.getBoundingClientRect().top;   // where it is drawn: its place, and a glide that is still running
      if (m?.glide && Math.abs(shown - offset(el) - m.top) < 0.5) continue;   // nothing moved it: the glide goes on
      m?.glide?.cancel();
      const top = el.getBoundingClientRect().top;   // its place
      const from = m ? m.top + (shown - top) - top : 0;   // it was drawn where it was, plus the glide it was in: this far from its place
      const next: Mark = { top, glide: null };
      if (m && !reduced && Math.abs(from) >= FAR) {
        const glide = el.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: MS, easing: EASE });
        next.glide = glide;
        glide.onfinish = () => { next.glide = null; next.top = el.getBoundingClientRect().top; };   // what scrolled meanwhile was not followed
      }
      marks.current.set(el, next);
    }
    // the thread scrolls, and a place in the viewport is true again: followed while no glide is running
    const scroller = els[0]?.closest('.s-thread') ?? null;
    if (scroller !== (bound.current?.el ?? null)) {
      bound.current?.off(); bound.current = null;
      if (scroller) {
        const keep = () => { for (const el of latest.current()) { const m = marks.current.get(el); if (m && !m.glide) m.top = el.getBoundingClientRect().top; } };
        const ro = new ResizeObserver(keep);
        scroller.addEventListener('scroll', keep, { passive: true });
        ro.observe(scroller);
        bound.current = { el: scroller, off: () => { scroller.removeEventListener('scroll', keep); ro.disconnect(); } };
      }
    }
  });
  useEffect(() => () => { bound.current?.off(); bound.current = null; }, []);
}

/* ---------- Settle: the same glide, from a snapshot taken just before the commit ---------- */

/** The glide each element is in, and how far from its place it began. */
const glides = new WeakMap<HTMLElement, { a: Animation; from: number }>();

function glide(el: HTMLElement, from: number) {
  const a = el.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: MS, easing: EASE });
  glides.set(el, { a, from });
  a.onfinish = a.oncancel = () => { if (glides.get(el)?.a === a) glides.delete(el); };
}

/** Where each element is drawn now (its place, and the glide it is in). */
type Drawn = Map<HTMLElement, number>;

/**
 * Renders nothing; put it in the component whose commits change the conversation's layout (it is drawn again with it). `find`: the elements that glide.
 * Each commit: where they were drawn just before it (`getSnapshotBeforeUpdate`), where they are after it (`componentDidUpdate`, before the frame is painted),
 * and a glide from the one to the other; then, in the same frame, the scroll the conversation's follow made, added to each glide.
 */
export class Settle extends Component<{ find: () => HTMLElement[] }> {
  getSnapshotBeforeUpdate(): Drawn | null {
    if (reducedMotion()) return null;
    const drawn: Drawn = new Map();
    for (const el of this.props.find()) drawn.set(el, el.getBoundingClientRect().top);
    return drawn;
  }

  componentDidUpdate(_p: unknown, _s: unknown, drawn: Drawn | null) {
    if (!drawn?.size) return;
    const els = this.props.find().filter((el) => drawn.has(el));
    for (const el of els) glides.get(el)?.a.cancel();   // every place read without a glide in it (all cancelled first: one style pass, not one each)
    for (const el of els) {
      const from = drawn.get(el)! - el.getBoundingClientRect().top;
      if (Math.abs(from) >= FAR) glide(el, from);
    }
    // the conversation follows its end (thread.tsx: on a mutation, a microtask after this; on its own resize, in this frame's resize observations, an observer made
    // before this one): an observer made now hears this frame's observations after it, and reads the scroll it made before the frame is painted
    const scroller = els[0]?.closest<HTMLElement>('.s-thread');
    if (!scroller) return;
    const top0 = scroller.scrollTop;
    const ro = new ResizeObserver(() => {
      ro.disconnect();
      const d = scroller.scrollTop - top0;   // the content moved up by this much on screen
      if (Math.abs(d) < 0.5) return;
      for (const el of els) {
        if (!el.isConnected) continue;
        const g = glides.get(el), from = (g?.from ?? 0) + d;
        g?.a.cancel();
        if (Math.abs(from) >= FAR) glide(el, from);
      }
    });
    ro.observe(scroller);
    window.setTimeout(() => ro.disconnect(), 200);   // (a hidden conversation has no observations to make)
  }

  render() { return null; }
}
