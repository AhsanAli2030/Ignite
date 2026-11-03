'use client';

/**
 * Studio's side of the preview link (the app's side: tools/modctl/runtime/web/studio-bridge.tsx). Once the framed
 * app answers Studio's hello, it reports every page it opens and goes where it is asked without reloading. An app
 * generated before the link never answers: `ready` stays false and the caller reloads the frame instead.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

type FromApp = { source?: unknown; type?: unknown; path?: unknown };

export function useBridge(appUrl: string) {
  const origin = (() => {
    try {
      return new URL(appUrl).origin;
    } catch {
      return '';
    }
  })();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const retries = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!origin || e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as FromApp | null;
      if (!m || m.source !== 'studio-app' || (m.type !== 'ready' && m.type !== 'route')) return;
      setReady(true);
      if (typeof m.path === 'string') setPath(m.path);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [origin]);

  useEffect(() => () => retries.current.forEach(clearTimeout), []);

  const post = useCallback((msg: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage({ source: 'studio', ...msg }, origin || '*');
  }, [origin]);

  /** The frame (re)loaded: introduce Studio, a few times, as the app may hydrate after its load event. */
  const onLoad = useCallback(() => {
    retries.current.forEach(clearTimeout);
    retries.current = [0, 400, 1200, 3000].map((ms) => setTimeout(() => post({ type: 'hello' }), ms));
  }, [post]);

  /** A new frame (another device, a reload): it has to answer again before it can be steered. */
  const setFrame = useCallback((el: HTMLIFrameElement | null) => {
    if (frame.current !== el) setReady(false);
    frame.current = el;
  }, []);

  return {
    setFrame,
    onLoad,
    ready,
    /** Where the app is now, as it said (path and query), or null before it said. */
    path,
    navigate: useCallback((to: string) => post({ type: 'navigate', path: to }), [post]),
    refresh: useCallback(() => post({ type: 'refresh' }), [post]),
  };
}
