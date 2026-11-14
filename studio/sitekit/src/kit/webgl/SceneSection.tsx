'use client';

import { useScroll } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { models } from '@/site/models';
import { cn } from '../cn';
import { useReducedMotion } from '../internal/motion';
import { Photo } from '../Photo';
import { Container } from '../Section';
import type { Preset } from './canvas';
import { GlLayer, SceneGlow } from './GlLayer';

export interface SceneSectionProps {
  /** A drawn scene (see Scene3D)… */
  preset?: Preset;
  /** …or a chosen model, `model:<key>`, which the scroll turns. */
  model?: string;
  seed?: number;
  intensity?: number;
  /** Where the words sit. */
  align?: 'start' | 'center' | 'end';
  /** The words' veil side: left, right, center or none. */
  textAt?: 'left' | 'right' | 'center' | 'none';
  /** The Container's width. */
  width?: 'narrow' | 'default' | 'wide';
  id?: string;
  className?: string;
  children?: ReactNode;
}

const ALIGN = { start: 'justify-start pt-[18svh]', center: 'justify-center', end: 'justify-end pb-[12svh]' } as const;

/**
 * The scroll moves the scene: the section pins, and scrolling through it turns the model or carries the drawn scene
 * through its motion while the words stay in front. Once on a site, never the first section of a page. Without JavaScript
 * or under reduced motion, a plain section on the scene's still. No `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function SceneSection({ preset, model, seed, intensity, align = 'center', textAt = 'left', width = 'default', id, className, children }: SceneSectionProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [tall, setTall] = useState(false);
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => setMounted(true), []);
  // words taller than the screen can't pin (their end would never show): such a section is laid out plainly instead
  useEffect(() => {
    const el = words.current;
    if (!el) return;
    const fit = () => setTall(el.scrollHeight > window.innerHeight * 0.86);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [mounted]);
  const pinned = mounted && !reduced && !tall;
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const key = model?.startsWith('model:') ? model.slice(6) : '';
  const m = key && Object.hasOwn(models, key) ? models[key] : null;
  const layer = (
    <div aria-hidden="true" className="absolute inset-0 -z-10">
      {m ? (
        // a model stands beside the words, on the side away from them, never behind them
        <GlLayer model={m.glb} progress={pinned ? scrollYProgress : undefined} autoRotate={false} className={textAt === 'left' ? 'md:left-[40%]' : textAt === 'right' ? 'md:right-[40%]' : undefined} fallback={<Photo src={m.poster} alt="" fill sizes="(min-width: 768px) 60vw, 100vw" imgClassName="object-contain" />} />
      ) : (
        <GlLayer preset={preset ?? 'particles'} seed={seed} intensity={intensity} progress={pinned ? scrollYProgress : undefined} fallback={<SceneGlow />} />
      )}
      {textAt !== 'none' && <span className="kit-shader-scrim" data-at={textAt} />}
    </div>
  );

  if (!pinned) {
    return (
      <section ref={ref} id={id} data-tone="cinema" className={cn('relative isolate flex min-h-[80svh] flex-col', ALIGN[align], className)}>
        {layer}
        <Container width={width} className="relative py-[clamp(4rem,10vw,8rem)]"><div ref={words}>{children}</div></Container>
      </section>
    );
  }

  return (
    <section ref={ref} id={id} data-tone="cinema" data-webgl-scroll="" className={cn('relative', className)} style={{ height: '260svh' }}>
      <div className={cn('sticky top-0 isolate flex h-svh flex-col overflow-hidden', ALIGN[align])}>
        {layer}
        <Container width={width} className="relative"><div ref={words}>{children}</div></Container>
      </div>
    </section>
  );
}
