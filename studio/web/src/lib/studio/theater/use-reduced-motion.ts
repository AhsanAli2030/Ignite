'use client';

/** Whether to hold still: the person's system setting, or `?motion=reduce` (to check the still version). */
import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const never = () => () => {};

export function useReducedMotion(): boolean {
  const media = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
  const forced = useSyncExternalStore(never, () => new URLSearchParams(window.location.search).get('motion') === 'reduce', () => false);
  return media || forced;
}
