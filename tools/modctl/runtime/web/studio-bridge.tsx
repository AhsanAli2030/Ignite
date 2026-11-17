'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { studioPoint } from './studio-point';

/**
 * The app's side of STUDIO's preview: when it runs inside Studio's frame, it says which page is open (so Studio's
 * page list follows clicks made inside the app) and goes to a page, or refreshes, when Studio asks (so the preview
 * follows the agent while it edits). Only paths cross, and only with a Studio on this machine (or the one
 * NEXT_PUBLIC_STUDIO_ORIGIN names); outside a frame it does nothing.
 *
 *   app → Studio  { source: 'studio-app', type: 'ready' | 'route', path }   (`ready` also says `v: 3`)
 *   Studio → app  { source: 'studio', type: 'hello' | 'navigate' | 'refresh', path? }
 *
 * `v: 3` says the app can be pointed into: every other message Studio sends goes to `studioPoint` (./studio-point.ts, which has the list), and what it says back
 * is posted here, to the Studio that said hello and no other.
 */

const ALLOWED = process.env.NEXT_PUBLIC_STUDIO_ORIGIN;

function trusted(origin: string): boolean {
  if (ALLOWED) return origin === ALLOWED;
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

/** Studio's origin as the frame knows it on load (Studio also introduces itself with 'hello'). */
function parentOrigin(): string | null {
  const ancestors = (window.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  const fromAncestors = ancestors?.length ? ancestors[0] : null;
  if (fromAncestors && trusted(fromAncestors)) return fromAncestors;
  try {
    const ref = document.referrer ? new URL(document.referrer).origin : null;
    if (ref && ref !== window.location.origin && trusted(ref)) return ref;
  } catch {
    /* no usable referrer */
  }
  return null;
}

const here = () => `${window.location.pathname}${window.location.search}`;

export function StudioBridge() {
  const pathname = usePathname();
  const router = useRouter();
  const parent = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (window.parent === window) return;
    const tell = (type: 'ready' | 'route') => {
      if (parent.current) window.parent.postMessage({ source: 'studio-app', type, path: here(), ...(type === 'ready' ? { v: 3 } : {}) }, parent.current);
    };
    const point = studioPoint((type, fields) => {
      if (parent.current) window.parent.postMessage({ source: 'studio-app', type, ...fields }, parent.current);
    });
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || !trusted(e.origin)) return;
      const m = e.data as { source?: unknown; type?: unknown; path?: unknown } | null;
      if (!m || m.source !== 'studio') return;
      if (m.type === 'hello') {
        parent.current = e.origin;
        tell('ready');
      } else if (e.origin !== parent.current) {
        return;
      } else if (m.type === 'navigate' && typeof m.path === 'string' && m.path.startsWith('/') && !m.path.startsWith('//')) {
        if (m.path !== here()) router.push(m.path);
      } else if (m.type === 'refresh') {
        router.refresh();
      } else {
        point.handle(m);
      }
    };
    window.addEventListener('message', onMessage);
    parent.current = parentOrigin();
    tell('ready');
    return () => {
      window.removeEventListener('message', onMessage);
      point.stop();
    };
  }, [router]);

  React.useEffect(() => {
    if (window.parent !== window && parent.current) {
      window.parent.postMessage({ source: 'studio-app', type: 'route', path: here() }, parent.current);
    }
  }, [pathname]);

  return null;
}
