'use client';

import { useMotionValue, useScroll, useSpring, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useState, type RefObject } from 'react';
import { useMediaQuery } from '../internal/motion';
import { useDepth } from './internal';

type Offset = NonNullable<Parameters<typeof useScroll>[0]>['offset'];

export interface DepthCamera {
  /** Whether depth may move (mounted, motion allowed). */
  on: boolean;
  phone: boolean;
  /** The scroll through the piece, 0 to 1, a little smoothed so planes glide rather than tick. */
  progress: MotionValue<number>;
  /** The raw scroll progress, for what must stay locked to the scroll (a pinned frame's index). */
  raw: MotionValue<number>;
  /** Where the visitor is looking from, -1 to 1 across and down: the pointer on a desktop, the phone's tilt once allowed. */
  lookX: MotionValue<number>;
  lookY: MotionValue<number>;
  /** On a phone that can tilt the scene but must ask first (iOS): ask from a tap. Null when there is nothing to ask. */
  askTilt: (() => void) | null;
}

/**
 * One camera for a depth piece: the scroll through it, and where the visitor looks from. On a desktop the pointer
 * leans the scene; on a phone, tilting it does, once the visitor allows it (iOS asks, from a tap). Inside Studio's preview
 * (a frame) a phone can't be asked, so it never offers. Still under reduced motion and before the page runs.
 *
 * `ref` must be on the piece's root in its still layout too (the server's HTML, before it runs): motion reads the target
 * once, when the piece mounts, and a target that isn't there yet means the whole page's scroll instead.
 */
export function useDepthCamera(ref: RefObject<HTMLElement | null>, opts: { offset?: Offset; look?: boolean; smooth?: boolean } = {}): DepthCamera {
  const { on, phone } = useDepth();
  const { scrollYProgress: native } = useScroll({ target: ref, offset: opts.offset ?? ['start start', 'end start'] });
  const scrollYProgress = useLiveProgress(native);
  const smoothed = useSpring(scrollYProgress, { stiffness: 170, damping: 32, mass: 0.35 });
  const lookX = useMotionValue(0);
  const lookY = useMotionValue(0);
  const sx = useSpring(lookX, { stiffness: 60, damping: 18 });
  const sy = useSpring(lookY, { stiffness: 60, damping: 18 });
  const hover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [askTilt, setAskTilt] = useState<(() => void) | null>(null);
  const look = on && opts.look !== false;

  // the pointer, across the window: a scene leans even when the pointer is over the words in front of it
  useEffect(() => {
    if (!look || !hover) return;
    const move = (e: PointerEvent) => {
      lookX.set((e.clientX / window.innerWidth) * 2 - 1);
      lookY.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [look, hover, lookX, lookY]);

  // the phone's tilt, measured from how it was held when it started
  useEffect(() => {
    if (!look || hover || typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
    let base: [number, number] | null = null;
    const turn = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      base ??= [e.beta, e.gamma];
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      lookX.set(clamp((e.gamma - base[1]) / 18));
      lookY.set(clamp((e.beta - base[0]) / 18));
    };
    const listen = () => window.addEventListener('deviceorientation', turn);
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> };
    if (typeof D.requestPermission === 'function') {
      // iOS: only from a tap, and never inside a frame (Studio's preview), where the question can't be asked
      if (window.self === window.top) {
        setAskTilt(() => () => {
          D.requestPermission!().then((r) => { if (r === 'granted') listen(); }).catch(() => {}).finally(() => setAskTilt(null));
        });
      }
    } else listen();
    return () => window.removeEventListener('deviceorientation', turn);
  }, [look, hover, lookX, lookY]);

  return { on, phone, progress: opts.smooth === false ? scrollYProgress : smoothed, raw: scrollYProgress, lookX: sx, lookY: sy, askTilt: on ? askTilt : null };
}

/**
 * Scroll progress that is always worked out here, never handed to the browser. motion passes a scroll progress mapped
 * straight to opacity or clip-path to a native ScrollTimeline, which ignores the piece's own offsets: the words of a
 * pinned piece then fade on the whole page's scroll. Passed through a function, the value stays JavaScript's.
 */
export function useLiveProgress(progress: MotionValue<number>): MotionValue<number> {
  return useTransform(progress, (v) => v);
}

/** A seeded random stream (mulberry32): the same scene every time for the same seed. */
export function seeded(seed: number | string): () => number {
  let a = typeof seed === 'number' ? seed : [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** p mapped from [a, b] to 0..1, clamped. */
export const span = (p: number, a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a)));
/** Eased in and out. */
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
