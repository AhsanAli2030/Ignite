'use client';

import { useEffect, useState } from 'react';

/**
 * Kiln's in-place state swap (Kiln.swap: Approve to Approved) for React. `shown` follows `value` once the old label has
 * blurred out (200ms); put `data-swapping` on the button while `swapping` and Kiln's CSS does the 2px crossfade.
 */
export function useSwap<T>(value: T): [shown: T, swapping: boolean] {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (value === shown) return;
    const t = setTimeout(() => setShown(value), 200);
    return () => clearTimeout(t);
  }, [value, shown]);
  return [shown, value !== shown];
}
