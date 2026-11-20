'use client';

/**
 * What sits above the turn glides to its new place instead of jumping there. The rail is bottom-anchored: when a question gives way to the wait (a shorter block) the
 * idea and the trail above it move by the difference in one frame. FLIP, on `transform` only: each commit, in a layout effect, `useSettle` reads where each element is drawn,
 * cancels the glide it may be in, reads where it now is, works out where it was drawn before the commit, and if that is 2px or more from where it is, animates it from there.
 * It is interruptible from its live position: a change while a glide runs starts the next one from where the element is drawn, so two changes in a row never jump.
 * Under reduced motion nothing glides.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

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
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, els = find();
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
