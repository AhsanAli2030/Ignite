'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

type Listen = [EventTarget, string, EventListenerOrEventListenerObject];

/**
 * Notes every listener `targets` get until `stop()`, so `dispose()` can take them off again: Kiln.write has no destroy, and it
 * puts listeners on its doc and on `document`.
 */
function track(...targets: EventTarget[]) {
  const added: Listen[] = [];
  for (const t of targets) {
    const add = t.addEventListener.bind(t);
    t.addEventListener = ((type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
      added.push([t, type, fn]);
      add(type, fn, opts);
    }) as typeof t.addEventListener;
  }
  return {
    stop: () => targets.forEach((t) => { delete (t as { addEventListener?: unknown }).addEventListener; }),   // the prototype's again
    dispose: () => added.forEach(([t, type, fn]) => t.removeEventListener(type, fn)),
  };
}

/**
 * Mounts `Kiln.write` (the brief written in place) on `ref`'s element, and again when `mountKey` changes (the element is a new
 * one then); a `null` key mounts nothing. Kiln.write owns the DOM it is mounted on: the element's content must be set once per
 * key, never reconciled. What a mount adds (its listeners, its @ menu) goes when the element does, and under StrictMode's second
 * effect run.
 *
 * `things` and `make` are read at mount; `leave`, `removed` and `picked` are read when they are called, so they are always the
 * latest closures.
 */
export function useKilnWrite(ref: RefObject<HTMLElement | null>, options: KilnWriteOptions, mountKey: unknown) {
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; });
  useLayoutEffect(() => {
    const doc = ref.current;
    if (!doc || mountKey === null) return;   // null: nothing to write in (a read-only brief)
    const { things, make } = latest.current;
    const seen = track(doc, document);
    try {
      window.Kiln.write(doc, {
        things, make,
        leave: (piece, was, linked) => latest.current.leave?.(piece, was, linked),
        removed: (lines) => latest.current.removed?.(lines),
        picked: (r) => latest.current.picked?.(r),
      });
    } finally {
      seen.stop();
    }
    return () => {
      seen.dispose();
      document.querySelectorAll('.k-mentionmenu').forEach((m) => m.remove());   // the @ menu is one element on <body>; the next mount makes its own
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mounts per key: the rest is read through `latest`
  }, [mountKey]);
}
