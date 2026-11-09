// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
'use client';

import { useCallback, useEffect, useState, useSyncExternalStore, type AriaAttributes, type HTMLAttributes, type RefObject } from 'react';
import { site } from '@/appkit/site-config';

/** The kit's one curve: quick to start, long to settle, never past its target. */
export const EASE = [0.2, 0.7, 0.2, 1] as const;

/** A heavily damped spring for anything that follows the pointer: it catches up and stops, it doesn't bounce. */
export const FOLLOW = { stiffness: 170, damping: 26, mass: 0.6 } as const;

const FEELS = {
  calm: { duration: 1.1, distance: 14, stagger: 0.1, split: 0.05 },
  editorial: { duration: 0.9, distance: 24, stagger: 0.08, split: 0.045 },
  kinetic: { duration: 0.7, distance: 40, stagger: 0.06, split: 0.03 },
} as const;

/** Timing and travel for the whole site, from its motion personality. */
export const feel = FEELS[site.motion?.personality] ?? FEELS.editorial;

/**
 * Whether a media query matches. False on the server and while hydrating, so the first client render always matches
 * the HTML; React re-renders straight after if the real answer differs.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

export const useReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)');

/**
 * An IntersectionObserver on this document's own viewport. The default root is the top window's, and inside a
 * cross-origin frame (Studio's preview) the browser ignores rootMargin for it.
 */
export function observeViewport(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}): IntersectionObserver {
  try {
    return new IntersectionObserver(callback, { root: document, ...options });
  } catch {
    return new IntersectionObserver(callback, options);
  }
}

/**
 * Has this element scrolled into view? Two conditions, either will do: `amount` of it is showing, or its top has
 * passed 65% of the viewport. The second is what stops an element taller than the viewport (which can never be, say,
 * 60% visible) from staying hidden for good.
 */
export function useEntered(ref: RefObject<Element | null>, { once = true, amount = 0.2 }: { once?: boolean; amount?: number } = {}): boolean {
  const [entered, setEntered] = useState(false);
  const threshold = Math.min(Math.max(amount, 0), 1);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setEntered(true);
      return;
    }
    const seen = { amount: false, position: false };
    const observers: IntersectionObserver[] = [];
    const stop = () => observers.forEach((o) => o.disconnect());
    const update = () => {
      const inView = seen.amount || seen.position;
      setEntered(inView);
      if (inView && once) stop();
    };
    observers.push(
      observeViewport(
        ([entry]) => {
          seen.amount = entry.isIntersecting && entry.intersectionRatio >= threshold - 0.01;
          update();
        },
        { threshold },
      ),
      observeViewport(
        ([entry]) => {
          seen.position = entry.isIntersecting;
          update();
        },
        { rootMargin: '0px 0px -35% 0px' },
      ),
    );
    observers.forEach((o) => o.observe(el));
    return stop;
  }, [ref, once, threshold]);

  return entered;
}

/** The tags the polymorphic pieces can render as (they cross the server/client boundary as strings). */
export type KitTag =
  | 'div' | 'span' | 'section' | 'article' | 'aside' | 'header' | 'footer' | 'nav' | 'main' | 'address'
  | 'figure' | 'figcaption' | 'blockquote' | 'p' | 'ul' | 'ol' | 'li' | 'dl' | 'dt' | 'dd'
  | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'strong' | 'em' | 'time' | 'tbody' | 'tr';

/** Transforms do nothing on an inline box, so an inline tag has to become inline-block for its slide to show. */
export const inlineTags = new Set<KitTag>(['span', 'strong', 'em', 'time']);

/** Plain attributes the wrappers pass on to their element. No event handlers: these are used from server components. */
export type PassThrough = Pick<HTMLAttributes<HTMLElement>, 'id' | 'style' | 'title' | 'role' | 'lang' | 'dir' | 'tabIndex'> & AriaAttributes;
