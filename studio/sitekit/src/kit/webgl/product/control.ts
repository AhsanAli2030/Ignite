'use client';

/**
 * What the page and a product's canvas share, without React re-rendering on every frame: where the visitor has turned
 * it (yaw, pitch, zoom), where the camera is heading (a view, a hotspot, a tour stop), which look is on, how far apart
 * an exploded view is, and the screen positions of its hotspots. The page's controls (drag, keys, buttons) write it; the
 * canvas reads it every frame and reports back.
 */
import type { SiteModelLook } from '../../types';

export type Orbit = { yaw: number; pitch: number; zoom: number };

export interface ProductControl {
  /** Where the visitor has it now. */
  now: Orbit;
  /** Where it is easing to; the canvas damps `now` towards it. */
  goal: Orbit;
  /** Spin left from a flick, decaying. */
  velocity: number;
  /** When the visitor last touched it (ms): it turns on its own only after a pause. */
  touchedAt: number;
  /** Turns slowly on its own while nobody touches it. */
  autoTurn: boolean;
  /** Looks at this point (a hotspot) instead of the centre. */
  focus: [number, number, number] | null;
  look: SiteModelLook | null;
  /** 0 together … 1 fully apart. */
  explode: number;
  /** A pointer over the stage, -1 … 1 each way (for a hero that leans towards it). */
  pointer: [number, number];
  /** The frame the motion was last stepped in (several cards may share one control: it steps once). */
  stepAt?: number;
  /** Hotspot dots, positioned by the canvas each frame. */
  dots: Map<string, HTMLElement>;
  set(patch: Partial<Pick<ProductControl, 'goal' | 'focus' | 'look' | 'explode' | 'autoTurn'>>): void;
  subscribe(fn: () => void): () => void;
  /** The canvas says it moved (throttled by the caller). */
  emit(): void;
}

/** The poster's angle (Studio renders it from the three-quarter view): a piece starts there, so the still and the first frame agree. */
export const POSTER_ANGLE = { yaw: Math.atan2(0.95, 1.15), pitch: Math.asin(0.45 / Math.hypot(0.95, 0.45, 1.15)) };

export function createControl(start: Partial<Orbit> = {}): ProductControl {
  const listeners = new Set<() => void>();
  const o: Orbit = { yaw: start.yaw ?? POSTER_ANGLE.yaw, pitch: start.pitch ?? POSTER_ANGLE.pitch, zoom: start.zoom ?? 1 };
  const c: ProductControl = {
    now: { ...o },
    goal: { ...o },
    velocity: 0,
    // it starts turning on its own a moment after it appears, not at once
    touchedAt: typeof performance === 'undefined' ? 0 : performance.now() + 1500,
    autoTurn: true,
    focus: null,
    look: null,
    explode: 0,
    pointer: [0, 0],
    dots: new Map(),
    set(patch) {
      Object.assign(c, patch);
      c.emit();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit() {
      for (const fn of listeners) fn();
    },
  };
  return c;
}

export const PITCH = { min: -0.15, max: 1.25 } as const;
export const ZOOM = { min: 0.85, max: 2.6 } as const;
export const clampOrbit = (o: Orbit): Orbit => ({ yaw: o.yaw, pitch: Math.min(PITCH.max, Math.max(PITCH.min, o.pitch)), zoom: Math.min(ZOOM.max, Math.max(ZOOM.min, o.zoom)) });

/** The angle a hotspot faces, so the camera can come round to it. */
export function facing(normal: [number, number, number]): { yaw: number; pitch: number } {
  const [x, y, z] = normal;
  const flat = Math.hypot(x, z);
  return { yaw: flat < 0.2 ? NaN : Math.atan2(x, z), pitch: Math.atan2(y, Math.max(flat, 1e-3)) * 0.6 + 0.12 };
}

/** The shortest way round from one yaw to another. */
export function nearestYaw(from: number, to: number): number {
  const d = ((to - from) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
  return from + d;
}
