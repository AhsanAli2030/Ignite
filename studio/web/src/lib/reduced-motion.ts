/**
 * Whether to hold still: the person's system setting (`prefers-reduced-motion: reduce`), or `?motion=reduce` in the page's address (to check the still
 * version). One switch for everything that moves: CSS reads the media query itself, and `.theater[data-motion='reduce']` the address; script reads this —
 * a timer, a spring, a flight, words written in, the answers flying to the canvas — so the address stills all of it, not just the canvas.
 */
export const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

/** Read now (outside React, or in an event): `useReducedMotion` (lib/studio/theater/use-reduced-motion.ts) is the hook that re-renders when it changes. */
export function reducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(REDUCED_QUERY).matches || new URLSearchParams(window.location.search).get('motion') === 'reduce';
}
