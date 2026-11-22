'use client';

import { useScroll } from 'motion/react';
import { useRef } from 'react';
import { models } from '@/site/models';
import { aspectRatio } from '../internal/aspect';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { GlLayer } from './GlLayer';

export interface Model3DProps {
  /** `model:<key>`: a 3D model the plan chose. */
  src: string;
  /** Turns slowly on its own. */
  autoRotate?: boolean;
  /** Turns as the page scrolls past it. */
  scrollRotate?: boolean;
  /** Its box: '1/1' (default), '4/5', '16/9'. */
  aspect?: string;
  className?: string;
}

/**
 * A real 3D object, lit and turning, in a box of its own on the page: a product, a piece of furniture, a dish. Its still
 * (Poly Haven's render) shows before it draws, without JavaScript or WebGL, and under reduced motion.
 */
export function Model3D({ src, autoRotate = true, scrollRotate = true, aspect = '1/1', className }: Model3DProps) {
  const ref = useRef<HTMLDivElement>(null);
  const key = src.startsWith('model:') ? src.slice(6) : '';
  const m = Object.hasOwn(models, key) ? models[key] : null;
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  return (
    <div ref={ref} role="img" aria-label={m?.alt ?? ''} className={cn('relative w-full', className)} style={{ aspectRatio: aspectRatio(aspect) }}>
      {m ? (
        <GlLayer model={m.glb} autoRotate={autoRotate} progress={scrollRotate ? scrollYProgress : undefined} fallback={<Photo src={m.poster} alt="" fill sizes="(min-width: 768px) 50vw, 100vw" imgClassName="object-contain" />} />
      ) : (
        <span className="absolute inset-0 rounded-site bg-surface" />
      )}
    </div>
  );
}
