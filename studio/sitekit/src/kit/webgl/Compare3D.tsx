'use client';

import { Rotate3d } from 'lucide-react';
import { createRef, useCallback, useMemo, useState } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { GlMount } from './GlMount';
import { Inspector } from './Inspector';
import { lookOf, siteModel } from './internal';
import { createControl } from './product/control';
import { useOrbitGestures } from './product/gestures';
import { Hint } from './product/ui';
import type { Floor, Rig } from './product/stage';

const loadMulti = () => import('./product/multi');

export interface CompareItem {
  model: string;
  look?: string;
  title: string;
  /** Rows of the comparison: the same labels on each item, in the same order. */
  specs: { label: string; value: string }[];
  price?: string;
}

export interface Compare3DProps {
  /** Two or three products. */
  items: CompareItem[];
  rig?: Rig;
  floor?: Floor;
  className?: string;
}

/**
 * Two or three products side by side, turned together: drag any of them and all turn, so the same side of each is in
 * view. Their specs line up underneath, row by row, and each opens in the inspector. One canvas for all of them.
 */
export function Compare3D({ items, rig = 'studio', floor = 'shadow', className }: Compare3DProps) {
  // one control for all: they turn as one
  const ctl = useMemo(() => createControl(), []);
  const entries = useMemo(() => items.slice(0, 3).flatMap((item) => {
    const m = siteModel(item.model);
    return m ? [{ item, m, el: createRef<HTMLDivElement>() }] : [];
  }), [items]);
  const [ready, setReady] = useState(false);
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const onState = useCallback((s: { ready: boolean }) => setReady(s.ready), []);
  // each card has its own look, but they share the turning
  const multi = useMemo(() => entries.map((e) => ({ el: e.el, ctl, url: e.m.glb, look: lookOf(e.m, e.item.look) ?? null })), [entries, ctl]);
  const labels = [...new Set(entries.flatMap((e) => e.item.specs.map((s) => s.label)))];
  const cols = entries.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2';

  return (
    <div className={className}>
      <div className="relative isolate">
        <div className={cn('grid gap-6', cols)}>
          {entries.map((e, i) => (
            <Stage key={i} el={e.el} ctl={ctl} label={e.m.alt} poster={e.m.poster} ready={ready} onTouch={() => setTouched(true)} hint={i === 0 && !touched && ready} />
          ))}
        </div>
        <GlMount interactive load={loadMulti} onState={onState} passive fallback={null} className="pointer-events-none z-10" props={{ mode: 'cards' as const, items: multi, rig, floor }} />
      </div>
      <div className={cn('mt-6 grid gap-6', cols)}>
        {entries.map((e, i) => (
          <div key={i} className="min-w-0">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="font-heading text-lg leading-snug">{e.item.title}</h3>
              {e.item.price && <p className="shrink-0 tabular-nums">{e.item.price}</p>}
            </div>
            <button type="button" onClick={() => setOpen(i)} className="mt-1 inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent">
              <Rotate3d className="size-4" aria-hidden="true" /> Hold it
            </button>
            {/* the same rows, in the same order, under each: they line up across */}
            <dl className="mt-4">
              {labels.map((label) => (
                <div key={label} className="border-t border-rule py-3">
                  <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
                  <dd>{e.item.specs.find((x) => x.label === label)?.value ?? '—'}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <Inspector model={open === null ? null : entries[open]?.item.model ?? null} look={open === null ? undefined : entries[open]?.item.look} title={open === null ? undefined : entries[open]?.item.title} onClose={() => setOpen(null)} />
    </div>
  );
}

function Stage({ el, ctl, label, poster, ready, onTouch, hint }: { el: React.RefObject<HTMLDivElement | null>; ctl: ReturnType<typeof createControl>; label: string; poster: string; ready: boolean; onTouch: () => void; hint: boolean }) {
  useOrbitGestures(el, ctl, { tilt: true, zoom: false, onTouch });
  return (
    <div ref={el} tabIndex={0} aria-label={`${label}. Drag, or use the arrow keys, to turn all of them together.`} className="relative aspect-square cursor-grab touch-pan-y select-none overflow-hidden rounded-site bg-[color-mix(in_oklab,var(--surface)_70%,var(--canvas))] outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent">
      <div aria-hidden="true" className={cn('absolute inset-0 transition-opacity duration-700', ready && 'opacity-0')}>
        <Photo src={poster} alt="" fill sizes="(min-width: 768px) 33vw, 90vw" imgClassName="object-contain p-[8%]" />
      </div>
      <Hint shown={hint}>Drag to turn them all</Hint>
    </div>
  );
}
