/**
 * Simple or Technical (spec §6.1): `data-view` on <html>, remembered in localStorage['studio.view']. Kiln's CSS reads the
 * attribute (key hints hide in Simple); components read it through `useDetail`. components/kiln/kiln-script.tsx sets the
 * attribute before the first paint.
 */
'use client';

import { useEffect, useSyncExternalStore } from 'react';

export type Detail = 'simple' | 'technical';

const KEY = 'studio.view';   // also read by kiln-script.tsx

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const read = (): Detail => (document.documentElement.dataset.view === 'technical' ? 'technical' : 'simple');
/** What was asked for while the page is still fading to it: the control moves at once, the content a beat later (see `setDetail`). */
let asked: Detail | null = null;

/**
 * Pointer: only the regions that change (`[data-k-fade]`: Home and Settings, and in the workspace the thread, the panes that read differently and the
 * counts; never the preview, the bar or the composer, nor a panel that comes or goes with it, the spec and the checks: it is new or gone, and the
 * map's lane it takes the place of is at full strength, so a dipped panel would be a cut of .6 in one frame) blur out, the view changes, and they come back (Kiln.crossfade). From a key, or when the view
 * is already this one, it just changes: no animation for what keys do. The control that asked (`useDetailChoice`) answers the press at once; the
 * content (`useDetail`, `data-view`) follows when the page is clear.
 */
export function setDetail(d: Detail) {
  const instant = window.Kiln.byKey() || read() === d;
  if (!instant) { asked = d; listeners.forEach((l) => l()); }
  window.Kiln.crossfade(() => {
    asked = null;
    document.documentElement.dataset.view = d;
    try { localStorage.setItem(KEY, d); } catch {}
    listeners.forEach((l) => l());
  }, { instant });
}

export const toggleDetail = () => setDetail(read() === 'technical' ? 'simple' : 'technical');

/** The view the person asked for: the control's state. It is `useDetail`'s value except in the beat while the page crossfades to it. */
export function useDetailChoice(): Detail {
  return useSyncExternalStore(subscribe, () => asked ?? read(), () => 'simple' as Detail);
}

export function useDetail(): [Detail, (d: Detail) => void] {
  const d = useSyncExternalStore(subscribe, read, () => 'simple' as Detail);
  return [d, setDetail];
}

/** ⇧⌘T (Ctrl on other systems) flips it, anywhere on the page. */
export function useDetailShortcut() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); toggleDetail(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
