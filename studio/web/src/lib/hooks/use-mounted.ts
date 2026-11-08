'use client';

import { useSyncExternalStore } from 'react';

const never = () => () => {};

/**
 * True only after hydration: the server and the hydrating render see false, every later render sees true. Use to gate values that
 * come from client-only sources (localStorage-persisted stores) so hydration stays clean.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
