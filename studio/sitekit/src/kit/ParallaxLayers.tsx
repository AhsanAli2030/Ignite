'use client';

import { motion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { BackgroundVideo } from './BackgroundVideo';
import { cn } from './cn';
import { useReducedMotion } from './internal/motion';
import { scrimOf, type VideoOverlayInput } from './internal/video';
import { placesLayer } from './internal/layers';
import { Photo } from './Photo';

export interface ParallaxLayer {
  /** `unsplash:<id>`, `asset:<key>`, `/path` or `video:<key>`. A cut-out (PNG or SVG with transparency) makes the best front layer. */
  src: string;
  /**
   * How far it travels as the section scrolls away, as a share of its height: the back layer most (0.4 to 0.6), the
   * front least (0.1 to 0.2). Layers at different depths are what make it read as depth.
   */
  depth: number;
  /** For a picture layer that isn't the full frame: its box, e.g. 'left-[8%] bottom-0 w-[38%] aspect-[3/4]'. Full frame by default. */
  className?: string;
  /** CSS object-position. */
  position?: string;
  /** A cut-out (transparent PNG or SVG): shown whole rather than cropped to its box. */
  cutout?: boolean;
}

export interface ParallaxLayersProps {
  /** Back to front, two to four. The first is the backdrop and fills the section. */
  layers: ParallaxLayer[];
  /** The veil between the layers and the words. */
  overlay?: VideoOverlayInput;
  /** The words drift too, slower than everything: 0 keeps them still. */
  contentDepth?: number;
  /** The page's first section: its backdrop loads first. */
  priority?: boolean;
  /** For the section: its height (min-h-[100svh] for a hero), tone, padding. */
  className?: string;
  /** The words, in front of every layer. */
  children?: ReactNode;
}

function Layer({ layer, index, progress, still, priority }: { layer: ParallaxLayer; index: number; progress: MotionValue<number>; still: boolean; priority?: boolean }) {
  const depth = Math.max(-1, Math.min(1, layer.depth));
  const y = useTransform(progress, [0, 1], ['0%', `${depth * 100}%`]);
  // the backdrop leans in a little as it goes
  const scale = useTransform(progress, [0, 1], [1, index === 0 ? 1.08 : 1]);
  const frame = !placesLayer(layer.className);
  return (
    <motion.div
      data-parallax=""
      className={cn('absolute will-change-transform', frame && 'inset-x-0 -top-[12%] -bottom-[12%]', layer.className)}
      style={still ? undefined : { y, scale }}
    >
      {layer.src.startsWith('video:') ? (
        <BackgroundVideo src={layer.src} overlay="none" position={layer.position} priority={priority && index === 0} />
      ) : (
        <Photo src={layer.src} alt="" fill sizes={frame ? '100vw' : '50vw'} position={layer.position} priority={priority && index === 0} imgClassName={layer.cutout ? 'object-contain' : undefined} />
      )}
    </motion.div>
  );
}

/**
 * Depth: pictures stacked back to front, each sliding at its own speed as the section scrolls away, with the words in
 * front. Made for the top of a page. Transforms only; still under reduced motion and without JavaScript, when it is
 * simply the layers composed in place.
 */
export function ParallaxLayers({ layers, overlay = 'soft', contentDepth = 0.15, priority, className, children }: ParallaxLayersProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  // 0 with the section's top at the top of the viewport, 1 once it has scrolled out: nothing has moved at first paint
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const words = useTransform(scrollYProgress, [0, 1], ['0%', `${contentDepth * 100}%`]);

  return (
    <section ref={ref} data-tone="cinema" className={cn('relative isolate flex min-h-[86svh] flex-col justify-end overflow-hidden', className)}>
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {layers.slice(0, 4).map((layer, i) => (
          <Layer key={i} layer={layer} index={i} progress={scrollYProgress} still={reduced} priority={priority} />
        ))}
        {scrimOf(overlay) !== 'none' && <span className="kit-video-scrim" data-strength={scrimOf(overlay)} />}
      </div>
      <motion.div className="relative" style={reduced || !contentDepth ? undefined : { y: words }}>
        {children}
      </motion.div>
    </section>
  );
}
