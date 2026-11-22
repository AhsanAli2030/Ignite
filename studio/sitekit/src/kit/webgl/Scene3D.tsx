'use client';

import { cn } from '../cn';
import type { Preset } from './canvas';
import { GlLayer, SceneGlow } from './GlLayer';

export type Scene3DPreset = Preset;

export interface Scene3DProps {
  /**
   * blob (a glossy form, slowly changing shape), glass (glass shapes over the accent), particles (a turning galaxy of
   * points), waves (a field of columns rising and falling), terrain (a lit landscape gliding under a wire grid), orbit
   * (soft shapes floating), ribbons (tubes looping in space).
   */
  preset: Scene3DPreset;
  /** Changes the scene's arrangement: a different number, a different scene. */
  seed?: number;
  /** 0.5 calm to 1.5 strong. */
  intensity?: number;
  /** Where words sit on it, so a veil keeps them readable: left, right, center or none. */
  textAt?: 'left' | 'right' | 'center' | 'none';
  className?: string;
}

/**
 * A 3D scene drawn live behind a section, in the site's own colours: put it first inside a `Section` and the words after
 * it, `relative`. Before it draws, without JavaScript or WebGL, and under reduced motion, it is a glow in the same
 * colours. Up to two on a page.
 */
export function Scene3D({ preset, seed, intensity, textAt = 'none', className }: Scene3DProps) {
  return (
    <div className={cn('pointer-events-none absolute inset-0 -z-10', className)} aria-hidden="true">
      <GlLayer preset={preset} seed={seed} intensity={intensity} fallback={<SceneGlow />} />
      {textAt !== 'none' && <span className="kit-shader-scrim" data-at={textAt} />}
    </div>
  );
}
