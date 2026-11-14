'use client';

import type { MotionValue } from 'motion/react';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { cn } from '../cn';
import { observeViewport, useMediaQuery } from '../internal/motion';
import type { Preset, SceneCanvasProps } from './canvas';
import { readPalette, useGl, type Palette } from './internal';

export interface GlLayerProps {
  preset?: Preset;
  /** A model's GLB path (Model3D, SceneSection with a model). */
  model?: string;
  seed?: number;
  intensity?: number;
  autoRotate?: boolean;
  progress?: MotionValue<number>;
  className?: string;
  /** What shows before the scene draws, and instead of it: in the server's HTML. */
  fallback: ReactNode;
}

/**
 * A three.js canvas over its own fallback, filling its positioned parent. The canvas module loads only when the box
 * comes near the screen and WebGL may draw (see useGl); the scene fades in over the fallback once its first frame is
 * up, stops drawing while off screen, and gives way to the fallback again if the context is lost.
 */
export function GlLayer({ preset, model, seed, intensity, autoRotate, progress, className, fallback }: GlLayerProps) {
  const box = useRef<HTMLDivElement>(null);
  const { draw, still } = useGl(box);
  const phone = useMediaQuery('(max-width: 47.99rem)');
  const [Canvas, setCanvas] = useState<ComponentType<SceneCanvasProps> | null>(null);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [ready, setReady] = useState(false);
  const [lost, setLost] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!draw || lost) return;
    let alive = true;
    if (box.current) setPalette(readPalette(box.current));
    import('./canvas').then((m) => { if (alive) setCanvas(() => m.default); }).catch(() => setLost(true));
    return () => { alive = false; };
  }, [draw, lost]);

  useEffect(() => {
    const el = box.current;
    if (!el || !draw) return;
    const o = observeViewport(([e]) => setVisible(e.isIntersecting), { rootMargin: '120px' });
    o.observe(el);
    return () => o.disconnect();
  }, [draw]);

  return (
    <div ref={box} aria-hidden="true" data-webgl="" className={cn('absolute inset-0 overflow-hidden', className)}>
      <div data-fit-allow="" className="absolute inset-0">{fallback}</div>
      {Canvas && palette && !lost && (
        // under reduced motion the still frame simply appears: no fade
        <div className={cn('absolute inset-0', !still && 'transition-opacity duration-1000 ease-out', ready ? 'opacity-100' : 'opacity-0')}>
          <Canvas
            preset={preset} model={model} palette={palette} still={still} running={visible} seed={seed} intensity={intensity}
            autoRotate={autoRotate} progress={progress} phone={phone} onReady={() => setReady(true)} onLost={() => setLost(true)}
          />
        </div>
      )}
    </div>
  );
}

/** The fallback for a procedural scene: the site's accent and mark glowing on its canvas, as the scene would light it. */
export function SceneGlow() {
  return (
    <div
      className="absolute inset-0"
      style={{ background: 'radial-gradient(55% 65% at 68% 42%, color-mix(in oklab, var(--accent) 38%, var(--canvas)), transparent 72%), radial-gradient(38% 48% at 22% 78%, color-mix(in oklab, var(--mark) 26%, var(--canvas)), transparent 70%), var(--canvas)' }}
    />
  );
}
