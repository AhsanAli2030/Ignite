'use client';

import { motion, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { useDepthCamera } from './camera';
import { PERSPECTIVE } from './internal';
import { planesOf, sitePicture } from './media';

export interface PhotoDepthProps {
  /** `scene:<key>`: a photo Studio prepared (its depth planes). */
  scene: string;
  /** '4/3', '3/4', '16/9' …; default the photo's own. */
  aspect?: string;
  /** 0.5 gentle, 1 the usual, 1.5 deep. */
  strength?: number;
  alt?: string;
  /** A caption under it. */
  caption?: ReactNode;
  className?: string;
}

/**
 * A living photograph: one photo as the planes of its own depth (Studio found them), so it moves like a window onto a
 * real place. It leans as the pointer moves or the phone tilts, and the camera drifts in as the page passes it. A
 * framed picture for any section. The plain photo without JavaScript and under reduced motion.
 */
export function PhotoDepth({ scene, aspect, strength = 1, alt, caption, className }: PhotoDepthProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone, progress, lookX, lookY } = useDepthCamera(ref, { offset: ['start end', 'end start'] });
  const pic = sitePicture(scene);
  const range = (phone ? 150 : 280) * strength;
  const rotateY = useTransform(lookX, [-1, 1], [-6 * strength, 6 * strength]);
  const rotateX = useTransform([lookY, progress] as never, ([y, p]: number[]) => y * 4 * strength + (p - 0.5) * -7 * strength);
  const z = useTransform(progress, [0, 1], [-40, 70 * strength]);
  if (!pic) return null;
  const ratio = aspect ?? `${pic.width}/${pic.height}`;
  const planes = planesOf(pic);
  return (
    <figure ref={ref} data-depth="" className={cn('relative', className)}>
      <div className="relative overflow-hidden rounded-site" style={{ aspectRatio: ratio.replace('/', ' / '), ...(on ? { perspective: `${PERSPECTIVE}px` } : {}) }}>
        {on ? (
          <motion.div aria-hidden="true" className="absolute inset-0" style={{ transformStyle: 'preserve-3d', rotateX, rotateY, z }}>
            {planes.map((pl, i) => {
              const d = pl.z * range;
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={pl.src}
                  alt=""
                  decoding="async"
                  loading="lazy"
                  className="absolute -inset-[7%] h-[114%] w-[114%] max-w-none object-cover"
                  style={{ transform: `translateZ(${-d}px) scale(${1 + d / PERSPECTIVE})` }}
                />
              );
            })}
          </motion.div>
        ) : (
          <Photo src={pic.photo} alt={alt ?? pic.alt} fill sizes="(min-width: 768px) 60vw, 100vw" />
        )}
        {on && <span className="sr-only">{alt ?? pic.alt}</span>}
      </div>
      {caption && <figcaption className="mt-3 text-sm text-muted">{caption}</figcaption>}
    </figure>
  );
}
