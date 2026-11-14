'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import type { VideoOverlay } from '../internal/video';
import { placesLayer } from '../internal/layers';
import { Photo } from '../Photo';
import { PERSPECTIVE, useDepth } from './internal';

export interface DepthLayer {
  /** `unsplash:<id>`, `asset:<key>` or `/path`. A cut-out (transparent PNG or SVG) makes the best front layer. */
  src: string;
  /** How far back it sits, in px: 600 to 900 at the back, 250 to 400 in the middle, 0 to 120 in front. */
  z: number;
  /** For a layer that isn't the full frame: its box, e.g. 'right-[8%] bottom-[6%] w-[34%] aspect-[3/4]'. */
  className?: string;
  /** Shown whole, not cropped (a cut-out). */
  cutout?: boolean;
  position?: string;
}

export interface DepthSceneProps {
  /** Back to front, one to four. */
  layers: DepthLayer[];
  /** The veil between the scene and the words. */
  overlay?: VideoOverlay;
  priority?: boolean;
  /** For the section: its height (min-h-[100svh] for a hero), padding. */
  className?: string;
  /** The words, in front of everything. */
  children?: ReactNode;
}

/**
 * A diorama: pictures set at real depths in one 3D space, seen through a camera that tilts and sinks as the page
 * scrolls, so the layers part like a stage set. The words stay in front. Flat, and still, without JavaScript and under
 * reduced motion. On the cinema tone, so the words read on any picture.
 */
export function DepthScene({ layers, overlay = 'soft', priority, className, children }: DepthSceneProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone } = useDepth();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const depth = phone ? 0.5 : 1;
  const y = useTransform(scrollYProgress, [0, 1], [0, 260 * depth]);
  const tilt = useTransform(scrollYProgress, [0, 1], [0, 9 * depth]);
  const words = useTransform(scrollYProgress, [0, 1], ['0%', '18%']);

  return (
    <section ref={ref} data-tone="cinema" data-depth="" className={cn('relative isolate flex min-h-[86svh] flex-col justify-end overflow-hidden', className)}>
      {/* 3D only while it moves: the still page is a plain flat stack of pictures */}
      <div aria-hidden="true" className="absolute inset-0 -z-10" style={on ? { perspective: `${PERSPECTIVE}px`, perspectiveOrigin: '50% 35%' } : undefined}>
        <motion.div className="absolute inset-0" style={on ? { transformStyle: 'preserve-3d', y, rotateX: tilt } : undefined}>
          {layers.slice(0, 4).map((layer, i) => {
            const z = Math.max(0, Math.min(1200, layer.z)) * (phone ? 0.5 : 1);
            // pushed back by z and scaled up again by as much, so each layer still fills its box at rest
            const scale = 1 + z / PERSPECTIVE;
            const frame = !placesLayer(layer.className);
            return (
              <div
                key={i}
                className={cn('absolute', frame && '-inset-[6%]', layer.className)}
                style={on ? { transform: `translateZ(${-z}px) scale(${scale})` } : undefined}
              >
                <Photo src={layer.src} alt="" fill sizes={frame ? '100vw' : '40vw'} position={layer.position} priority={priority && i === 0} imgClassName={layer.cutout ? 'object-contain' : undefined} />
              </div>
            );
          })}
        </motion.div>
        {overlay !== 'none' && <span className="kit-video-scrim" data-strength={overlay} />}
      </div>
      <motion.div className="relative" style={on ? { y: words } : undefined}>
        {children}
      </motion.div>
    </section>
  );
}
