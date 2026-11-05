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

export function setDetail(d: Detail) {
  document.documentElement.dataset.view = d;
  try { localStorage.setItem(KEY, d); } catch {}
  listeners.forEach((l) => l());
}

export const toggleDetail = () => setDetail(read() === 'technical' ? 'simple' : 'technical');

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
