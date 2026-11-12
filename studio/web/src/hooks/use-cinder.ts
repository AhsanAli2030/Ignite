'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';

/** Kiln's live Cinder (window.Kiln.cinder.live): see studio/design/kiln/project/components/Cinder/README.md. */
export type CinderApi = KilnCinderLive;

let live: CinderApi | null = null;
const subs = new Set<() => void>();
/** The page's live Cinder right now, for what follows it from outside React's render (what it says). */
export const cinderNow = () => live;
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/**
 * Whether the page's live Cinder is on screen. Kiln's rule: one Cinder per page, so while this is true the static marks (the
 * ErrorCard's, the first build's toast) are not drawn.
 */
export const liveCinderShown = () => !!document.querySelector('.k-cinder-layer:not([hidden])');
export const useLiveCinderShown = () => useSyncExternalStore(subscribe, liveCinderShown, () => false);

/**
 * The page's one live Cinder, at home on `home` (a selector). Kiln keeps one per document, so a page that uses it shows it
 * and a page that leaves hides it; it mounts after the page's first commit, so it is already sitting at home on first paint.
 * Calling it again with another `home` (the next page's composer) moves home there; Cinder fades in at it rather than cross the screen.
 */
export function useCinder(home: string): CinderApi | null {
  const api = useSyncExternalStore(subscribe, () => live, () => null);
  useLayoutEffect(() => {
    const first = !live;
    live = window.Kiln.cinder.live({ home });
    const layer = document.querySelector<HTMLElement>('.k-cinder-layer');
    if (layer) layer.hidden = false;
    if (!first && !live.state().perch?.isConnected) void live.home();   // back from another page: its old perch is gone (a perch a view just gave it stays)
    subs.forEach((f) => f());
    return () => {
      if (layer) layer.hidden = true;
      subs.forEach((f) => f());
    };
  }, [home]);
  return api;
}
