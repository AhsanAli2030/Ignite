'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { cn } from '../cn';
import { aspectRatio } from '../internal/aspect';
import { Photo } from '../Photo';
import { GlMount } from './GlMount';
import { lookOf, siteModel } from './internal';
import { createControl } from './product/control';
import type { ViewId } from './product/core';
import { useOrbitGestures } from './product/gestures';
import type { Floor, Rig } from './product/stage';
import { FeatureList, Hint, HotspotDots, Swatches, Toolbar, ViewChips, pickHotspot, useStateAttrs } from './product/ui';

export const loadProductCanvas = () => import('./product/canvas');

export interface ProductViewerProps {
  /** `model:<key>`: the product. */
  model: string;
  /** The look it opens in (a name from its looks); the visitor can change it. */
  look?: string;
  /** The stage's shape: '4/3' (default), '1/1', '16/10', '4/5'. */
  aspect?: string;
  /** Light: studio (default), warm, cool, neon, daylight. */
  rig?: Rig;
  /** What it stands on: shadow (default), plinth, mirror, none. */
  floor?: Floor;
  /** Where its features list goes: beside the stage (default on wide screens), below it, or none. */
  features?: 'side' | 'below' | 'none';
  /** The view buttons. */
  views?: ViewId[] | false;
  className?: string;
  /** In an inspector the visitor opened: draws even past the page's WebGL budget. */
  force?: boolean;
}

/**
 * The product in the visitor's hands: drag (or swipe sideways) to turn it, pinch or the buttons to zoom, view buttons,
 * numbered hotspots that come round to each feature, its colourways as swatches, full screen, and AR on a phone. Without
 * WebGL or JavaScript it is the product's render, its features as a list and its colourways by name.
 */
export function ProductViewer({ model, look, aspect = '4/3', rig = 'studio', floor = 'shadow', features = 'side', views, className, force }: ProductViewerProps) {
  const m = siteModel(model);
  const looks = m?.looks ?? [];
  const hotspots = m?.hotspots ?? [];
  const start = Math.max(0, looks.findIndex((l) => l.name === lookOf(m, look)?.name));
  const ctl = useMemo(() => {
    const c = createControl();
    c.look = looks[start] ?? null;
    return c;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stage = useRef<HTMLDivElement>(null);
  const [touched, setTouched] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [lookAt, setLookAt] = useState(start);
  const onTouch = useCallback(() => { setTouched(true); setActive(null); }, []);
  useOrbitGestures(stage, ctl, { onTouch });
  const onState = useCallback((s: { ready: boolean }) => setReady(s.ready), []);
  const pick = pickHotspot(ctl, setActive, active);
  const activeSpot = hotspots.find((h) => h.id === active);
  useStateAttrs(stage, ctl);

  if (!m) return <div className={cn('rounded-site bg-surface', className)} style={{ aspectRatio: aspectRatio(aspect) }} />;
  const side = features === 'side' && hotspots.length > 0;

  return (
    <div role="group" aria-roledescription="3D viewer" aria-label={m.alt} className={cn('grid gap-6', side && 'lg:grid-cols-[minmax(0,1fr)_minmax(15rem,22rem)] lg:items-start', className)}>
      <div className="grid gap-4">
        <div
          ref={stage} tabIndex={0} data-yaw="0"
          aria-label={`${m.alt}. Drag, or use the arrow keys, to turn it; plus and minus to zoom.`}
          className="relative isolate cursor-grab touch-pan-y select-none overflow-hidden rounded-site bg-[color-mix(in_oklab,var(--surface)_70%,var(--canvas))] outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent"
          style={{ aspectRatio: aspectRatio(aspect) }}
        >
          <GlMount
            interactive force={force} load={loadProductCanvas} onState={onState}
            props={{ url: m.glb, ctl, mode: 'viewer' as const, hotspots, rig, floor }}
            fallback={<Photo src={m.poster} alt="" fill sizes="(min-width: 1024px) 60vw, 100vw" imgClassName="object-contain p-[6%]" />}
          />
          {ready && hotspots.length > 0 && <HotspotDots ctl={ctl} hotspots={hotspots} active={active} onPick={pick} />}
          {ready && (
            <>
              <Toolbar ctl={ctl} stage={stage} model={m} className="absolute right-3 top-3" />
              {views !== false && <ViewChips ctl={ctl} views={views || undefined} className="absolute bottom-3 left-3 max-sm:hidden" />}
              <Hint shown={!touched} />
            </>
          )}
          {activeSpot && (
            <div aria-live="polite" className="pointer-events-none absolute inset-x-3 top-3 max-w-sm rounded-site bg-[color-mix(in_oklab,var(--canvas)_88%,transparent)] p-4 backdrop-blur-sm sm:right-auto">
              <p className="font-medium">{activeSpot.title}</p>
              {activeSpot.text && <p className="mt-1 text-sm text-muted">{activeSpot.text}</p>}
            </div>
          )}
        </div>
        {looks.length > 0 && (
          <Swatches looks={looks} active={lookAt} onPick={(i) => { setLookAt(i); ctl.set({ look: looks[i] }); }} />
        )}
      </div>
      {features !== 'none' && hotspots.length > 0 && <FeatureList hotspots={hotspots} active={active} onPick={pick} />}
    </div>
  );
}
