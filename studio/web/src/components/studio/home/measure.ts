'use client';

/** Home's tiles and their boxes: a miniature kept to its tile's size, and whether a tile has been on screen yet. */
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';

/** Calls `fit` with the element now and whenever it is resized. */
export function useResize(ref: RefObject<HTMLElement | null>, fit: (el: HTMLElement) => void) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    fit(el);
    const ro = new ResizeObserver(() => fit(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, fit]);
}

/** Scales a Kiln miniature page (`k-ptile__page`, drawn at its `--k-dw`) to its tile (home-tiles.js `size`); never to a zero width. */
export function fitKilnPage(mini: HTMLElement) {
  const pg = mini.querySelector<HTMLElement>(':scope > .k-ptile__page'), dw = pg && parseFloat(pg.style.getPropertyValue('--k-dw'));
  if (pg && dw && mini.clientWidth) pg.style.setProperty('--k-s', (mini.clientWidth / dw).toFixed(4));
}

/** True from the moment the element comes within `margin` of the screen (and stays true): a tile loads what it draws then. */
export function useSeen(ref: RefObject<HTMLElement | null>, margin = '100px') {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setSeen(true); }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, seen, margin]);
  return seen;
}
