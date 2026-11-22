'use client';

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { GlMount } from './GlMount';
import { lookOf, siteModel } from './internal';
import { createControl } from './product/control';
import { useOrbitGestures } from './product/gestures';
import type { Floor, Rig } from './product/stage';
import { Hint, Swatches, useStateAttrs } from './product/ui';

const loadProductCanvas = () => import('./product/canvas');

export interface ProductHeroProps {
  /** `model:<key>`: the product the page opens on. */
  model: string;
  look?: string;
  /** Which side the product stands on (wide screens); on a phone it sits under the words. */
  side?: 'right' | 'left';
  rig?: Rig;
  floor?: Floor;
  /** Show its colourways under the words. */
  swatches?: boolean;
  /** The words: the heading, a line, the main action. */
  children?: ReactNode;
  className?: string;
}

/**
 * A page that opens on the product itself: it drops in and settles, leans towards the pointer, and spins when grabbed
 * (a flick keeps it going), beside the words. Its heading, line and action fit the first screen with it, on a phone too.
 * Without WebGL, and before it draws, it is the product's render.
 */
export function ProductHero({ model, look, side = 'right', rig = 'studio', floor = 'shadow', swatches = true, children, className }: ProductHeroProps) {
  const m = siteModel(model);
  const looks = m?.looks ?? [];
  const start = Math.max(0, looks.findIndex((l) => l.name === lookOf(m, look)?.name));
  const ctl = useMemo(() => {
    const c = createControl();
    c.look = looks[start] ?? null;
    return c;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stage = useRef<HTMLDivElement>(null);
  const [touched, setTouched] = useState(false);
  const [ready, setReady] = useState(false);
  const [lookAt, setLookAt] = useState(start);
  const onTouch = useCallback(() => setTouched(true), []);
  const onState = useCallback((s: { ready: boolean }) => setReady(s.ready), []);
  useOrbitGestures(stage, ctl, { tilt: false, zoom: false, onTouch });
  useStateAttrs(stage, ctl);

  const stageEl = m ? (
    <div
      ref={stage} tabIndex={0} role="img" aria-label={`${m.alt}. Drag to spin it.`}
      className={cn('relative cursor-grab touch-pan-y select-none outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent', children ? 'h-[36svh] md:h-[min(76svh,46rem)]' : 'h-full min-h-[36svh] w-full')}
    >
      <GlMount
        interactive load={loadProductCanvas} onState={onState}
        props={{ url: m.glb, ctl, mode: 'hero' as const, rig, floor }}
        fallback={<Photo src={m.poster} alt="" fill priority sizes="(min-width: 768px) 50vw, 100vw" imgClassName="object-contain" />}
      />
      {ready && <Hint shown={!touched}>Drag to spin</Hint>}
    </div>
  ) : <div className="h-[36svh] rounded-site bg-surface md:h-[60svh]" />;

  // without words of its own it is the stage alone, filling the box it was put in
  if (!children) return <div className={cn('relative flex min-h-[36svh] flex-col', className)}>{stageEl}</div>;

  return (
    <div className={cn('grid items-center gap-6 md:min-h-[min(88svh,52rem)] md:grid-cols-2 md:gap-10', className)}>
      <div className={cn('min-w-0', side === 'left' && 'md:order-2')}>
        {children}
        {swatches && looks.length > 1 && <Swatches looks={looks} active={lookAt} onPick={(i) => { setLookAt(i); ctl.set({ look: looks[i] }); }} className="mt-8" />}
      </div>
      {stageEl}
    </div>
  );
}
