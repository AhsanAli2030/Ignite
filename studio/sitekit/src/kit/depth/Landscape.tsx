'use client';

import { motion, useTransform, type MotionValue } from 'motion/react';
import { useId, useRef, type ReactNode } from 'react';
import { site } from '@/site/config';
import { cn } from '../cn';
import { Grain } from '../Grain';
import { Atmosphere, type AtmosphereKind } from './Atmosphere';
import { useDepthCamera } from './camera';
import { H, W, clouds, landscape, stars, type LandscapeKind } from './world';

export type { LandscapeKind };

export interface LandscapeProps {
  kind: LandscapeKind;
  /**
   * flat: clean silhouettes; paper: each layer cut from card, casting a shadow on the one behind; painted: each layer lit
   * from the sky down, softer.
   */
  finish?: 'flat' | 'paper' | 'painted';
  /** day: a pale sky; dusk: a low sun and a warm glow; night: stars, a moon and lit windows. */
  hour?: 'day' | 'dusk' | 'night';
  /** 4 to 7 layers. */
  layers?: number;
  /** screen: a hero; tall: most of a screen; band: a strip behind a heading. */
  height?: 'screen' | 'tall' | 'band';
  /** The section's tone: canvas or surface for a light sky, ink or cinema for a dark one. */
  tone?: 'canvas' | 'surface' | 'ink' | 'cinema';
  atmosphere?: AtmosphereKind;
  /** Another seed draws another world of the same kind; by default the site's name. */
  seed?: string;
  className?: string;
  /** The words, over the sky. */
  children?: ReactNode;
}

// screen stays a whole screen even under a header in the page: its words sit high in the sky, and a shorter world
// raises its ridges into them
const HEIGHT = { screen: 'min-h-[100svh]', tall: 'min-h-[80svh]', band: 'min-h-[56svh]' } as const;

function Layer({ id, shape, i, count, progress, lookX, finish, on, phone }: { id: string; shape: ReturnType<typeof landscape>[number]; i: number; count: number; progress: MotionValue<number>; lookX: MotionValue<number>; finish: string; on: boolean; phone: boolean }) {
  // far layers drift down with the scroll (they seem to lag), near ones barely: the depth of the whole world
  const y = useTransform(progress, [0, 1], ['0%', `${(1 - shape.t) * (phone ? 22 : 34)}%`]);
  const x = useTransform(lookX, [-1, 1], [shape.t * -26, shape.t * 26]);
  const fill = `var(--ls-${i}-of-${count}, color-mix(in oklab, var(--ls-near) ${Math.round(14 + 86 * shape.t ** 1.15)}%, var(--ls-haze)))`;
  const grad = `${id}-g${i}`;
  return (
    <motion.svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax slice"
      className={cn('absolute inset-x-[-3%] bottom-0 h-full w-[106%]', finish === 'paper' && 'kit-ls-paper')}
      style={on ? { y, x } : undefined}
    >
      {finish === 'painted' && (
        <defs>
          <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.35" style={{ stopColor: `color-mix(in oklab, ${fill} 72%, var(--ls-glow))` }} />
            <stop offset="0.85" style={{ stopColor: fill }} />
          </linearGradient>
        </defs>
      )}
      <path d={shape.d} style={{ fill: finish === 'painted' ? `url(#${grad})` : fill }} />
      {shape.extra && <path d={shape.extra} style={{ fill }} />}
      {shape.lights && <path d={shape.lights} className="kit-ls-lights" />}
    </motion.svg>
  );
}

/**
 * A world drawn in code, layer behind layer, like the hero of a game's site: mountains, hills, dunes, the sea, a city,
 * a forest, mesas or plain shapes, in the site's own colours (far layers fade into the sky, near ones are nearly the
 * ink). The layers drift apart as the page scrolls, lean to the pointer, and the sun sinks. Every site draws its own
 * world from its name. Words go in `children`, over the sky. Drawn the same, and still, without JavaScript.
 */
export function Landscape({ kind, finish = 'flat', hour = 'dusk', layers = 5, height = 'screen', tone, atmosphere, seed, className, children }: LandscapeProps) {
  const ref = useRef<HTMLElement>(null);
  const id = useId().replace(/:/g, '');
  const cam = useDepthCamera(ref, { offset: ['start start', 'end start'] });
  const { on, phone, progress, lookX } = cam;
  const world = seed ?? site.name;
  const shapes = landscape(kind, world, layers);
  const dark = hour === 'night' || tone === 'ink' || tone === 'cinema';
  const sunY = useTransform(progress, [0, 1], ['0%', '45%']);
  const skyX = useTransform(progress, [0, 1], ['0%', '-6%']);
  const cl = clouds(world, phone ? 3 : 5);
  return (
    <section
      ref={ref}
      data-tone={tone ?? (dark ? 'cinema' : 'canvas')}
      data-depth=""
      data-hour={hour}
      className={cn('kit-landscape relative isolate flex flex-col overflow-hidden', HEIGHT[height], className)}
      data-dark={dark ? '' : undefined}
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10" data-fit-allow="">
        <div className="kit-ls-sky absolute inset-0" />
        {dark && (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" className="absolute inset-0 h-full w-full">
            <path d={stars(world, phone ? 50 : 110)} className="kit-ls-stars" />
          </svg>
        )}
        <motion.div className="kit-ls-sun absolute" style={on ? { y: sunY } : undefined} />
        <motion.svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" className="absolute inset-0 h-full w-full" style={on ? { x: skyX } : undefined}>
          <defs><filter id={`${id}-soft`} x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="14" /></filter></defs>
          {cl.map((c, i) => <ellipse key={i} cx={c.cx} cy={c.cy} rx={c.rx} ry={c.ry} opacity={c.o} filter={`url(#${id}-soft)`} className="kit-ls-cloud" />)}
        </motion.svg>
        {shapes.map((s, i) => <Layer key={i} id={id} shape={s} i={i} count={shapes.length} progress={progress} lookX={lookX} finish={finish} on={on} phone={phone} />)}
        {finish !== 'flat' && <Grain opacity={0.07} />}
        {atmosphere && atmosphere !== 'fog' && <Atmosphere kind={atmosphere} density={0.8} />}
        {atmosphere === 'fog' && <Atmosphere kind="fog" />}
      </div>
      <div className="relative flex flex-1 flex-col">{children}</div>
    </section>
  );
}
