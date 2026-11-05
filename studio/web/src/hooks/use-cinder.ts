'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';

/** Kiln's live Cinder (window.Kiln.cinder.live): see studio/design/kiln/project/components/Cinder/README.md. */
export type CinderApi = KilnCinderLive;

let live: CinderApi | null = null;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/**
 * The page's one live Cinder, at home on `home` (a selector). Kiln keeps one per document, so a page that uses it shows it
 * and a page that leaves hides it; it mounts after the page's first commit, so it is already sitting at home on first paint.
 */
export function useCinder(home: string): CinderApi | null {
  const api = useSyncExternalStore(subscribe, () => live, () => null);
  useLayoutEffect(() => {
    const first = !live;
    live = window.Kiln.cinder.live({ home });
    const layer = document.querySelector<HTMLElement>('.k-cinder-layer');
    if (layer) layer.hidden = false;
    if (!first) void live.home();   // back from another page: its old perch is gone
    subs.forEach((f) => f());
    return () => { if (layer) layer.hidden = true; };
  }, [home]);
  return api;
}
