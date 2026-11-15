'use client';

import { useMotionValueEvent, useScroll } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { useReducedMotion } from '../internal/motion';
import { Photo } from '../Photo';
import { Container } from '../Section';
import { GlMount } from './GlMount';
import { lookOf, siteModel } from './internal';
import { POSTER_ANGLE, createControl } from './product/control';
import { goTo, type Floor, type Rig } from './product/stage';
import { useStateAttrs } from './product/ui';

const loadProductCanvas = () => import('./product/canvas');

export interface ModelTourProps {
  model: string;
  look?: string;
  /** The stops, in order: a hotspot of the model by id, with its words (the hotspot's own, unless given). Default: every hotspot. */
  stops?: { hotspot: string; title?: string; text?: string }[];
  /** Which side the words sit on. */
  textAt?: 'left' | 'right';
  rig?: Rig;
  floor?: Floor;
  /** The words before the first stop: a heading and a line. */
  children?: ReactNode;
  id?: string;
  className?: string;
}

/**
 * A guided look round the product, played by the scroll: the section holds, and the camera comes round to each feature
 * in turn while its words take the screen (the way a launch page walks round a new product). Once on a site. Without
 * JavaScript or under reduced motion it is the product's render beside its features, listed.
 */
export function ModelTour({ model, look, stops, textAt = 'left', rig = 'studio', floor = 'shadow', children, id, className }: ModelTourProps) {
  const m = siteModel(model);
  const spots = m?.hotspots ?? [];
  const list = useMemo(() => (stops ?? spots.map((h): { hotspot: string; title?: string; text?: string } => ({ hotspot: h.id })))
    .flatMap((s) => {
      const h = spots.find((x) => x.id === s.hotspot);
      return h ? [{ h, title: s.title || h.title, text: s.text ?? h.text }] : [];
    }), [stops, spots]);
  const ctl = useMemo(() => {
    const c = createControl();
    c.autoTurn = false;
    c.look = lookOf(m, look) ?? null;
    return c;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [at, setAt] = useState(-1);
  useEffect(() => setMounted(true), []);
  useStateAttrs(stage, ctl);
  const pinned = mounted && !reduced && list.length > 1;
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const step = useCallback((i: number) => {
    setAt(i);
    if (i < 0) ctl.set({ focus: null, goal: { yaw: POSTER_ANGLE.yaw, pitch: POSTER_ANGLE.pitch, zoom: 1 } });
    else goTo(ctl, list[i].h, 1.55);
    if (stage.current) stage.current.dataset.stop = String(i);
  }, [ctl, list]);
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (!pinned) return;
    // the intro, then each stop for an equal stretch
    const i = Math.min(list.length - 1, Math.floor(v * (list.length + 1)) - 1);
    if (i !== at) step(i);
  });

  if (!m) return null;
  const words = textAt === 'left' ? 'md:col-start-1' : 'md:col-start-2';
  const canvas = (
    <GlMount
      interactive load={loadProductCanvas}
      props={{ url: m.glb, ctl, mode: 'tour' as const, rig, floor, offset: pinned ? (textAt === 'left' ? 0.5 : -0.5) : 0 }}
      fallback={<Photo src={m.poster} alt="" fill sizes="(min-width: 768px) 60vw, 100vw" imgClassName={cn('object-contain p-[8%]', pinned && (textAt === 'left' ? 'md:pl-[45%]' : 'md:pr-[45%]'))} />}
    />
  );

  if (!pinned) {
    return (
      <section ref={section} id={id} className={cn('relative py-[clamp(4rem,10vw,8rem)]', className)}>
        <Container className="grid items-center gap-10 md:grid-cols-2">
          <div className={cn('min-w-0', words, 'md:row-start-1')}>
            {children}
            <ol className="mt-8 grid gap-4">
              {list.map((s, i) => (
                <li key={s.h.id} className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface text-xs font-semibold">{i + 1}</span>
                  <span><span className="block font-medium">{s.title}</span>{s.text && <span className="block text-muted">{s.text}</span>}</span>
                </li>
              ))}
            </ol>
          </div>
          <div ref={stage} className="relative aspect-square md:row-start-1" role="img" aria-label={m.alt}>{canvas}</div>
        </Container>
      </section>
    );
  }

  return (
    <section ref={section} id={id} data-webgl-scroll="" className={cn('relative', className)} style={{ height: `${(list.length + 1) * 90}svh` }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        <div ref={stage} className="absolute inset-0" role="img" aria-label={m.alt}>{canvas}</div>
        <Container className="relative grid h-full items-center md:grid-cols-2">
          <div className={cn('relative min-w-0 max-md:self-end max-md:pb-[8svh]', words)}>
            <div className={cn('transition-[opacity,transform] duration-500', at < 0 ? 'opacity-100' : 'pointer-events-none absolute inset-x-0 translate-y-[-1rem] opacity-0')}>{children}</div>
            {list.map((s, i) => (
              // each stop shows at its own stretch of the scroll; the still page lists them all
              <div key={s.h.id} aria-hidden={at !== i} data-fit-skip="" className={cn('transition-[opacity,transform] duration-500', at === i ? 'opacity-100' : 'pointer-events-none absolute inset-x-0 top-0 translate-y-4 opacity-0')}>
                <p className="text-sm tabular-nums text-muted">{i + 1} / {list.length}</p>
                <h3 className="mt-2 font-heading text-title">{s.title}</h3>
                {s.text && <p className="mt-3 max-w-md text-lede text-muted">{s.text}</p>}
              </div>
            ))}
          </div>
        </Container>
        <div aria-hidden="true" data-fit-skip="" className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-2">
          {list.map((s, i) => <span key={s.h.id} className={cn('h-1.5 rounded-full transition-all duration-300', at === i ? 'w-6 bg-accent' : 'w-1.5 bg-[color-mix(in_oklab,currentColor_30%,transparent)]')} />)}
        </div>
      </div>
    </section>
  );
}
