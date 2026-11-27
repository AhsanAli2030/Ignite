'use client';

/** Whether to hold still: the person's system setting, or `?motion=reduce` (to check the still version). Outside React: `reducedMotion()` (lib/reduced-motion.ts). */
import { useSyncExternalStore } from 'react';
import { REDUCED_QUERY } from '@/lib/reduced-motion';

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(REDUCED_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const never = () => () => {};

export function useReducedMotion(): boolean {
  const media = useSyncExternalStore(subscribe, () => window.matchMedia(REDUCED_QUERY).matches, () => false);
  const forced = useSyncExternalStore(never, () => new URLSearchParams(window.location.search).get('motion') === 'reduce', () => false);
  return media || forced;
}

export { reducedMotion } from '@/lib/reduced-motion';
