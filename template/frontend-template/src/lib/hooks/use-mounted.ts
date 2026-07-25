'use client';

import { useEffect, useState } from 'react';

/**
 * True only after the first client render. Use to gate values that come from
 * client-only sources (localStorage-persisted stores) so server and first
 * client render match and hydration stays clean.
 */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
