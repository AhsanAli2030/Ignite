'use client';

import { ChevronLeft, ChevronRight, Rotate3d } from 'lucide-react';
import { useMotionValueEvent, useScroll } from 'motion/react';
import { createRef, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { LinkButton } from '../Button';
import { cn } from '../cn';
import { useReducedMotion } from '../internal/motion';
import { Photo } from '../Photo';
import { GlMount } from './GlMount';
import { Inspector } from './Inspector';
import { lookOf, siteModel } from './internal';
import { createControl, type ProductControl } from './product/control';
import { useOrbitGestures } from './product/gestures';
import type { Floor, Rig } from './product/stage';

const loadMulti = () => import('./product/multi');

export interface LineupItem {
  /** `model:<key>`. The same model may come several times in different looks. */
  model: string;
  /** One of the model's looks, by name. */
  look?: string;
  title: string;
  text?: string;
  price?: string;
  /** Where its own page is, and the words on that button. */
  href?: string;
  cta?: string;
}

export interface ProductLineupProps {
  items: LineupItem[];
  /**
   * grid (default): live 3D cards, each turned by hand; carousel: a turntable, the chosen one in front; shelf: the
   * section holds while the scroll walks along the line (a carousel without JavaScript or under reduced motion).
   */
  layout?: 'grid' | 'carousel' | 'shelf';
  rig?: Rig;
  floor?: Floor;
  /** The label of the button that opens a product to hold and turn. */
  inspect?: string;
  className?: string;
}

type Entry = { item: LineupItem; m: NonNullable<ReturnType<typeof siteModel>>; el: RefObject<HTMLDivElement | null>; ctl: ProductControl };

/**
 * Several products, or one product in its colourways, shown as 3D: a grid of cards the visitor turns by hand, a
 * turntable, or a shelf walked by the scroll. Each opens in an inspector to hold, zoom and recolour. All of them draw on
 * one canvas; without WebGL each is its render.
 */
export function ProductLineup({ items, layout = 'grid', rig = 'studio', floor = 'shadow', inspect = 'Turn it in 3D', className }: ProductLineupProps) {
  const entries = useMemo<Entry[]>(() => items.flatMap((item) => {
    const m = siteModel(item.model);
    if (!m) return [];
    const ctl = createControl();
    ctl.look = lookOf(m, item.look) ?? null;
    return [{ item, m, el: createRef<HTMLDivElement>(), ctl }];
  }), [items]);
  const [open, setOpen] = useState<Entry | null>(null);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const kind = layout === 'shelf' && (!mounted || reduced) ? 'carousel' : layout;

  return (
    <div className={className}>
      {kind === 'grid' ? <Grid entries={entries} rig={rig} floor={floor} onOpen={setOpen} inspect={inspect} />
        : <Turntable entries={entries} rig={rig} floor={floor} onOpen={setOpen} inspect={inspect} shelf={kind === 'shelf'} />}
      <Inspector model={open?.item.model ?? null} look={open?.item.look} title={open?.item.title} onClose={() => setOpen(null)} />
    </div>
  );
}

function Buttons({ e, onOpen, inspect }: { e: Entry; onOpen: (e: Entry) => void; inspect: string }) {
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" onClick={() => onOpen(e)} className="inline-flex min-h-10 items-center gap-2 rounded-button border border-[color-mix(in_oklab,currentColor_30%,transparent)] px-4 text-sm font-medium transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <Rotate3d className="size-4" aria-hidden="true" /> {inspect}
      </button>
      {e.item.href && <LinkButton href={e.item.href} size="sm" arrow>{e.item.cta || 'See it'}</LinkButton>}
    </div>
  );
}

function Card({ e, ready, onOpen, inspect }: { e: Entry; ready: boolean; onOpen: (e: Entry) => void; inspect: string }) {
  const onTouch = useCallback(() => {}, []);
  useOrbitGestures(e.el, e.ctl, { tilt: false, zoom: false, onTouch });
  return (
    <article className="flex min-w-0 flex-col">
      <div
        ref={e.el} tabIndex={0} aria-label={`${e.m.alt}${e.item.look ? `, ${e.item.look}` : ''}. Drag, or use the arrow keys, to turn it.`}
        className="relative aspect-square cursor-grab touch-pan-y select-none overflow-hidden rounded-site bg-[color-mix(in_oklab,var(--surface)_70%,var(--canvas))] outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent"
      >
        <div aria-hidden="true" className={cn('absolute inset-0 transition-opacity duration-700', ready && 'opacity-0')}>
          <Photo src={e.m.poster} alt="" fill sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw" imgClassName="object-contain p-[8%]" />
        </div>
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-4">
        <h3 className="font-heading text-lg leading-snug">{e.item.title}</h3>
        {e.item.price && <p className="shrink-0 tabular-nums">{e.item.price}</p>}
      </div>
      {e.item.look && <p className="text-sm text-muted">{e.item.look}</p>}
      {e.item.text && <p className="mt-2 text-sm text-muted">{e.item.text}</p>}
      <Buttons e={e} onOpen={onOpen} inspect={inspect} />
    </article>
  );
}

function Grid({ entries, rig, floor, onOpen, inspect }: { entries: Entry[]; rig: Rig; floor: Floor; onOpen: (e: Entry) => void; inspect: string }) {
  const [ready, setReady] = useState(false);
  const onState = useCallback((s: { ready: boolean }) => setReady(s.ready), []);
  const multi = useMemo(() => entries.map((e) => ({ el: e.el, ctl: e.ctl, url: e.m.glb, look: e.ctl.look })), [entries]);
  return (
    <div className="relative isolate">
      <div className={cn('grid gap-x-6 gap-y-12', entries.length === 2 || entries.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>
        {entries.map((e, i) => <Card key={i} e={e} ready={ready} onOpen={onOpen} inspect={inspect} />)}
      </div>
      <GlMount interactive load={loadMulti} onState={onState} passive fallback={null} className="pointer-events-none z-10" props={{ mode: 'cards' as const, items: multi, rig, floor }} />
    </div>
  );
}

function Turntable({ entries, rig, floor, onOpen, inspect, shelf }: { entries: Entry[]; rig: Rig; floor: Floor; onOpen: (e: Entry) => void; inspect: string; shelf: boolean }) {
  const pick = useMemo(() => createControl({ yaw: 0 }), []);
  const [at, setAt] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLDivElement>(null);
  const n = entries.length;
  const go = useCallback((i: number) => {
    const next = ((i % n) + n) % n;
    setAt(next);
    // the ring turns the short way round
    const g = pick.goal.yaw;
    const base = Math.round(g / n) * n;
    let target = base + next;
    if (target - g > n / 2) target -= n;
    if (g - target > n / 2) target += n;
    pick.set({ goal: { ...pick.goal, yaw: shelf ? next : target } });
  }, [n, pick, shelf]);

  // a swipe or a drag of more than a little moves one along; arrows too
  useEffect(() => {
    const el = stage.current;
    if (!el || shelf) return;
    let x0: number | null = null;
    const down = (e: PointerEvent) => { x0 = e.clientX; };
    const up = (e: PointerEvent) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) go(at + (dx < 0 ? 1 : -1));
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('keydown', key);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up); el.removeEventListener('keydown', key); };
  }, [at, go, shelf]);

  // the shelf: the section holds while the scroll walks along the line
  const { scrollYProgress } = useScroll(shelf ? { target: section, offset: ['start start', 'end end'] } : {});
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (!shelf) return;
    const x = v * (n - 1);
    pick.set({ goal: { ...pick.goal, yaw: x } });
    const i = Math.round(x);
    if (i !== at) setAt(i);
  });

  const items = useMemo(() => entries.map((e) => ({ el: e.el, ctl: e.ctl, url: e.m.glb, look: e.ctl.look })), [entries]);
  const e = entries[at];
  if (!e) return null;
  const body = (
    <div className={cn('grid gap-6', shelf && 'h-full content-center')}>
      <div
        ref={stage} tabIndex={shelf ? -1 : 0} role="group" aria-roledescription="carousel" aria-label={`${n} products: use the arrow keys or swipe`}
        className="relative aspect-[4/5] touch-pan-y select-none overflow-hidden rounded-site outline-none focus-visible:ring-2 focus-visible:ring-accent sm:aspect-[16/9]"
      >
        <GlMount
          interactive load={loadMulti}
          props={{ mode: shelf ? ('row' as const) : ('ring' as const), items, pick, rig, floor }}
          fallback={<Photo src={e.m.poster} alt="" fill sizes="90vw" imgClassName="object-contain p-[8%]" />}
        />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div aria-live="polite" className="min-w-0 max-w-xl">
          <p className="text-sm text-muted tabular-nums">{at + 1} / {n}{e.item.look ? ` · ${e.item.look}` : ''}</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-4">
            <h3 className="font-heading text-title">{e.item.title}</h3>
            {e.item.price && <p className="tabular-nums">{e.item.price}</p>}
          </div>
          {e.item.text && <p className="mt-2 text-muted">{e.item.text}</p>}
          <Buttons e={e} onOpen={onOpen} inspect={inspect} />
        </div>
        {!shelf && (
          <div className="flex gap-2">
            <button type="button" aria-label="Previous" onClick={() => go(at - 1)} className="grid size-12 place-items-center rounded-full border border-[color-mix(in_oklab,currentColor_30%,transparent)] transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-accent"><ChevronLeft className="size-5" aria-hidden="true" /></button>
            <button type="button" aria-label="Next" onClick={() => go(at + 1)} className="grid size-12 place-items-center rounded-full border border-[color-mix(in_oklab,currentColor_30%,transparent)] transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-accent"><ChevronRight className="size-5" aria-hidden="true" /></button>
          </div>
        )}
      </div>
    </div>
  );
  if (!shelf) return body;
  return (
    <div ref={section} style={{ height: `${Math.max(2, n) * 70}svh` }} className="relative">
      <div className="sticky top-0 flex h-svh flex-col justify-center py-[6svh]">{body}</div>
    </div>
  );
}
