'use client';

import { motion, useTransform } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import { scrimOf, type VideoOverlayInput } from '../internal/video';
import { placesLayer } from '../internal/layers';
import { Photo } from '../Photo';
import { Atmosphere, type AtmosphereKind } from './Atmosphere';
import { useDepthCamera } from './camera';
import { PERSPECTIVE } from './internal';
import { planesOf, sitePicture } from './media';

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
  /** Back to front, one to four. Or give `scene`. */
  layers?: DepthLayer[];
  /** `scene:<key>`: a photo Studio prepared, made of its own depth planes (and its subject cut out in front). */
  scene?: string;
  /** How the camera moves as the page scrolls: tilt (sinks and tips), dolly (pushes in), crane (rises over the scene). */
  camera?: 'tilt' | 'dolly' | 'crane';
  /** Air in the scene: dust, bokeh, fireflies, snow, petals, light leaks or fog. */
  atmosphere?: AtmosphereKind;
  /** front: the words over everything; between: behind the nearest plane (a subject stands in front of the heading). */
  words?: 'front' | 'between';
  /** The veil between the scene and the words. */
  overlay?: VideoOverlayInput;
  priority?: boolean;
  /** For the section: its height (min-h-[100svh] for a hero), padding. */
  className?: string;
  /** The words. */
  children?: ReactNode;
}

const DEPTH_RANGE = 900;

/**
 * A diorama: pictures set at real depths in one 3D space, seen through a camera that moves as the page scrolls and
 * leans as the pointer moves (or the phone tilts), so the layers part like a stage set. Give `layers`, or `scene` (a
 * photo Studio cut into its own depth planes, which parts like the place itself). Flat, and still, without JavaScript
 * and under reduced motion. On the cinema tone, so the words read on any picture.
 */
export function DepthScene({ layers, scene, camera = 'tilt', atmosphere, words = 'front', overlay = 'soft', priority, className, children }: DepthSceneProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone, progress, lookX, lookY } = useDepthCamera(ref);
  const pic = sitePicture(scene);
  const depth = phone ? 0.5 : 1;
  const y = useTransform(progress, [0, 1], [0, camera === 'crane' ? -120 * depth : camera === 'dolly' ? 40 * depth : 260 * depth]);
  const z = useTransform(progress, [0, 1], [0, camera === 'dolly' ? 420 * depth : 0]);
  const tiltX = useTransform([progress, lookY] as never, ([p, ly]: number[]) => (camera === 'crane' ? -10 : camera === 'dolly' ? 2 : 9) * depth * p + ly * -2.5);
  const tiltY = useTransform(lookX, [-1, 1], [3.5, -3.5]);
  const wordsY = useTransform(progress, [0, 1], ['0%', '18%']);

  // the planes: a prepared photo's (its subject in front when it cut out cleanly), or the layers given
  const fromScene: DepthLayer[] | null = pic
    ? planesOf(pic).map((pl) => ({ src: pl.src, z: Math.round(pl.z * DEPTH_RANGE), cutout: false, position: `${Math.round(pic.focal[0] * 100)}% ${Math.round(pic.focal[1] * 100)}%` }))
    : null;
  const all = (fromScene ?? layers ?? []).slice(0, fromScene ? 7 : 4);
  const split = words === 'between' && all.length > 1;
  const behind = split ? all.slice(0, -1) : all;
  const front = split ? all.slice(-1) : [];

  const plane = (layer: DepthLayer, i: number) => {
    const zz = Math.max(0, Math.min(1200, layer.z)) * (phone ? 0.5 : 1);
    // pushed back by z and scaled up again by as much, so each layer still fills its box at rest
    const scale = 1 + zz / PERSPECTIVE;
    const frame = !placesLayer(layer.className);
    const local = layer.src.startsWith('/') && !!pic;
    return (
      <div key={i} className={cn('absolute', frame && '-inset-[6%]', layer.className)} style={on ? { transform: `translateZ(${-zz}px) scale(${scale})` } : undefined}>
        {local ? (
          // a prepared plane: already the right size, and see-through where nearer things were
          // eslint-disable-next-line @next/next/no-img-element
          <img src={layer.src} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: layer.position }} />
        ) : (
          <Photo src={layer.src} alt="" fill sizes={frame ? '100vw' : '40vw'} position={layer.position} priority={priority && i === 0} imgClassName={layer.cutout ? 'object-contain' : undefined} />
        )}
      </div>
    );
  };

  const stage = (list: DepthLayer[], offset: number) => (
    <div aria-hidden="true" className="absolute inset-0" style={on ? { perspective: `${PERSPECTIVE}px`, perspectiveOrigin: '50% 35%' } : undefined}>
      <motion.div className="absolute inset-0" style={on ? { transformStyle: 'preserve-3d', y, z, rotateX: tiltX, rotateY: tiltY } : undefined}>
        {list.map((l, i) => plane(l, i + offset))}
      </motion.div>
    </div>
  );

  return (
    <section ref={ref} data-tone="cinema" data-depth="" className={cn('relative isolate flex min-h-[86svh] flex-col justify-end overflow-hidden', className)}>
      <div className="absolute inset-0 -z-10">
        {/* without JavaScript a prepared photo is simply the photo: its planes are for when it moves */}
        {pic && !on ? <Photo src={pic.photo} alt="" fill sizes="100vw" priority={priority} position={`${Math.round(pic.focal[0] * 100)}% ${Math.round(pic.focal[1] * 100)}%`} /> : stage(behind, 0)}
        {scrimOf(overlay) !== 'none' && <span className="kit-video-scrim" data-strength={scrimOf(overlay)} />}
        {atmosphere && <Atmosphere kind={atmosphere} />}
      </div>
      <motion.div className="relative" style={on ? { y: wordsY } : undefined}>
        {children}
      </motion.div>
      {front.length > 0 && (on || !pic) && <div className="pointer-events-none absolute inset-0">{stage(front, behind.length)}</div>}
    </section>
  );
}
