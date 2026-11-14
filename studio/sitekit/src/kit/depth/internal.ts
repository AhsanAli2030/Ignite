'use client';

import { useEffect, useState } from 'react';
import { useMediaQuery, useReducedMotion } from '../internal/motion';

/**
 * Whether depth may move: only once the page is running (so the server's HTML, and a page without JavaScript, is the
 * flat finished layout), never under reduced motion. `phone`: depth is halved on small screens.
 */
export function useDepth(): { on: boolean; phone: boolean } {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const reduced = useReducedMotion();
  const phone = useMediaQuery('(max-width: 47.99rem)');
  return { on: mounted && !reduced, phone };
}

/** The camera's distance from the scene in px: the smaller, the stronger the depth. */
export const PERSPECTIVE = 1100;
