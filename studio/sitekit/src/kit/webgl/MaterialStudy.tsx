'use client';

import { createRef, useCallback, useMemo, useState } from 'react';
import { cn } from '../cn';
import { GlMount } from './GlMount';
import { createControl } from './product/control';
import { FINISHES, type FinishId } from './product/finishes';
import { useOrbitGestures } from './product/gestures';
import type { Rig } from './product/stage';

const loadMulti = () => import('./product/multi');

export interface MaterialSample {
  /** leather, suede, knit, canvas, rubber, metal, brushed-metal, gloss, matte, velvet, wood, glass. */
  finish: FinishId;
  /** Its colour, #rrggbb. */
  color: string;
  title: string;
  text?: string;
}

export interface MaterialStudyProps {
  /** Three to six materials. */
  items: MaterialSample[];
  rig?: Rig;
  className?: string;
}

/**
 * The materials up close, as samples the visitor turns and lights: moving the pointer over one moves the light across
 * it, so the grain of leather, the nap of suede or the brush of metal shows. One canvas for all of them; without WebGL
 * each is a swatch of its colour.
 */
export function MaterialStudy({ items, rig = 'studio', className }: MaterialStudyProps) {
  const entries = useMemo(() => items.slice(0, 6).filter((it) => it.finish in FINISHES).map((item) => ({ item, el: createRef<HTMLDivElement>(), ctl: Object.assign(createControl({ yaw: 0, pitch: 0.12 }), { autoTurn: false }) })), [items]);
  const [ready, setReady] = useState(false);
  const onState = useCallback((s: { ready: boolean }) => setReady(s.ready), []);
  const multi = useMemo(() => entries.map((e) => ({ el: e.el, ctl: e.ctl, sample: { finish: e.item.finish, color: e.item.color } })), [entries]);
  return (
    <div className={cn('relative isolate', className)}>
      <div className={cn('grid gap-x-6 gap-y-10 sm:grid-cols-2', entries.length % 3 === 0 && 'lg:grid-cols-3', entries.length === 4 && 'lg:grid-cols-4')}>
        {entries.map((e, i) => <Sample key={i} e={e} ready={ready} />)}
      </div>
      <GlMount interactive load={loadMulti} onState={onState} passive fallback={null} className="pointer-events-none z-10" props={{ mode: 'cards' as const, items: multi, rig }} />
    </div>
  );
}

function Sample({ e, ready }: { e: { item: MaterialSample; el: React.RefObject<HTMLDivElement | null>; ctl: ReturnType<typeof createControl> }; ready: boolean }) {
  const onTouch = useCallback(() => {}, []);
  useOrbitGestures(e.el, e.ctl, { tilt: true, zoom: false, onTouch });
  const label = FINISHES[e.item.finish].label;
  return (
    <figure className="min-w-0">
      <div
        ref={e.el} tabIndex={0} aria-label={`${e.item.title}, ${label.toLowerCase()}. Move over it to light it; drag to turn it.`}
        className="relative aspect-square cursor-grab touch-pan-y select-none overflow-hidden rounded-site bg-[color-mix(in_oklab,var(--surface)_70%,var(--canvas))] outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span aria-hidden="true" data-fit-allow="" className={cn('absolute inset-[18%] rounded-[28%] transition-opacity duration-700', ready && 'opacity-0')} style={{ background: `radial-gradient(circle at 35% 30%, color-mix(in oklab, ${e.item.color} 72%, white), ${e.item.color} 62%, color-mix(in oklab, ${e.item.color} 70%, black))` }} />
      </div>
      <figcaption className="mt-4">
        <span className="block font-heading text-lg leading-snug">{e.item.title}</span>
        <span className="block text-sm text-muted">{label}</span>
        {e.item.text && <span className="mt-1 block text-sm text-muted">{e.item.text}</span>}
      </figcaption>
    </figure>
  );
}
