'use client';

import { useScroll } from 'motion/react';
import type { RefObject } from 'react';
import { useLiveProgress } from '../depth/camera';
import { useClipsAllowed } from './clip';

type Offset = NonNullable<Parameters<typeof useScroll>[0]>['offset'];

/**
 * The scroll through a cinematic piece, kept in JavaScript (never a native scroll timeline, which ignores the piece's
 * offsets), and whether clips may play. `ref` must be on the piece's root in its still layout too.
 */
export function useCinemaScroll(ref: RefObject<HTMLElement | null>, offset: Offset = ['start start', 'end end']) {
  const { scrollYProgress } = useScroll({ target: ref, offset });
  const progress = useLiveProgress(scrollYProgress);
  const { allowed, phone } = useClipsAllowed();
  return { progress, allowed, phone };
}
