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
import { useOrbitGestures } from './product/gestures';
import type { Rig } from './product/stage';
import { useStateAttrs } from './product/ui';

const loadProductCanvas = () => import('./product/canvas');

export interface ExplodedViewProps {
  /** A model with three or more separate parts. */
  model: string;
  look?: string;
  textAt?: 'left' | 'right';
  rig?: Rig;
  /** The words: what it is made of. */
  children?: ReactNode;
  id?: string;
  className?: string;
}

/**
 * How it's made: as the page scrolls, the section holds and the product comes apart, each part drawn out from its centre,
 * and turns so every piece shows; then it closes again. A button takes it apart and back by hand (and is how it works
 * under reduced motion, still).
 */
export function ExplodedView({ model, look, textAt = 'left', rig = 'studio', children, id, className }: ExplodedViewProps) {
  const m = siteModel(model);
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
  const [apart, setApart] = useState(false);
  useEffect(() => setMounted(true), []);
  useStateAttrs(stage, ctl);
  const onTouch = useCallback(() => {}, []);
  useOrbitGestures(stage, ctl, { zoom: false, onTouch });
  const pinned = mounted && !reduced;
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (!pinned) return;
    // apart by the middle, held, together again at the end; turning all the while
    const t = v < 0.15 ? 0 : v < 0.45 ? (v - 0.15) / 0.3 : v < 0.75 ? 1 : Math.max(0, 1 - (v - 0.75) / 0.2);
    const e = t * t * (3 - 2 * t);
    ctl.set({ explode: e, goal: { ...ctl.goal, yaw: POSTER_ANGLE.yaw - v * 1.6 } });
  });
  const toggle = () => { const next = !apart; setApart(next); ctl.set({ explode: next ? 1 : 0 }); };

  if (!m) return null;
  const words = textAt === 'left' ? 'md:col-start-1' : 'md:col-start-2';
  const button = (
    <button type="button" aria-pressed={apart} onClick={toggle} className="mt-6 inline-flex min-h-10 items-center rounded-button border border-[color-mix(in_oklab,currentColor_30%,transparent)] px-4 text-sm font-medium transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      {apart ? 'Put it back together' : 'Take it apart'}
    </button>
  );
  const canvas = (
    <GlMount
      interactive load={loadProductCanvas}
      props={{ url: m.glb, ctl, mode: 'explode' as const, rig, offset: pinned ? (textAt === 'left' ? 0.5 : -0.5) : 0 }}
      fallback={<Photo src={m.poster} alt="" fill sizes="(min-width: 768px) 60vw, 100vw" imgClassName={cn('object-contain p-[10%]', pinned && (textAt === 'left' ? 'md:pl-[45%]' : 'md:pr-[45%]'))} />}
    />
  );

  if (!pinned) {
    return (
      <section ref={section} id={id} className={cn('relative py-[clamp(4rem,10vw,8rem)]', className)}>
        <Container className="grid items-center gap-10 md:grid-cols-2">
          <div className={cn('min-w-0 md:row-start-1', words)}>{children}{mounted && button}</div>
          <div ref={stage} tabIndex={0} className="relative aspect-square touch-pan-y outline-none focus-visible:ring-2 focus-visible:ring-accent md:row-start-1" role="img" aria-label={m.alt}>{canvas}</div>
        </Container>
      </section>
    );
  }

  return (
    <section ref={section} id={id} data-webgl-scroll="" className={cn('relative', className)} style={{ height: '280svh' }}>
      <div className="sticky top-0 h-svh overflow-hidden">
        <div ref={stage} className="absolute inset-0 touch-pan-y" role="img" aria-label={m.alt}>{canvas}</div>
        <Container className="pointer-events-none relative grid h-full items-center md:grid-cols-2">
          <div className={cn('pointer-events-auto min-w-0 max-md:self-end max-md:pb-[8svh]', words)}>{children}</div>
        </Container>
      </div>
    </section>
  );
}
