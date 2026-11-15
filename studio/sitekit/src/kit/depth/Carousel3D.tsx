'use client';

import { motion, useMotionValueEvent, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { Scenery } from './Scenery';
import type { LandscapeKind } from './world';
import { PERSPECTIVE, useDepth } from './internal';

export interface RingItem {
  title: string;
  text?: string;
  /** `unsplash:<id>`, `asset:<key>` or `/path`. */
  media?: string;
}

export interface Carousel3DProps {
  /** Five to ten cards around the ring. */
  items: RingItem[];
  /** The words above the ring. */
  heading?: string;
  /** ring: cards round a circle; helix: round a rising spiral; coverflow: in a row, the side ones turned away. */
  shape?: 'ring' | 'helix' | 'coverflow';
  /** The front card's picture, blurred, behind everything: the backdrop takes each card's colour in turn. */
  backdrop?: boolean;
  /** On a site whose world is drawn: a card with no picture shows a small drawn view of that world. */
  scenery?: LandscapeKind;
  className?: string;
}

/** One card of a coverflow: in a row, the ones beside the middle turned away and set back. */
function Flow({ i, pos, width, phone, children }: { i: number; pos: MotionValue<number>; width: number; phone: boolean; children: ReactNode }) {
  const d = useTransform(pos, (p) => i - p);
  const x = useTransform(d, (v) => Math.sign(v) * Math.min(Math.abs(v), 3) * width * (phone ? 0.42 : 0.62) + Math.sign(v) * (Math.abs(v) > 0.5 ? width * 0.12 : Math.abs(v) * width * 0.24));
  const rotateY = useTransform(d, (v) => Math.max(-58, Math.min(58, -v * 58)));
  const z = useTransform(d, (v) => -Math.min(Math.abs(v), 3) * 160);
  const zIndex = useTransform(d, (v) => 100 - Math.round(Math.abs(v) * 10));
  return <motion.div className="absolute inset-0" style={{ x, rotateY, z, zIndex }}>{children}</motion.div>;
}

/**
 * A ring of cards turned by the scroll: the section pins and, as the page scrolls, the ring revolves so each card comes
 * round to the front in turn. For a collection, a menu, a range of rooms or products. Without JavaScript or with reduced
 * motion, a plain grid. No `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function Carousel3D({ items, heading, shape = 'ring', backdrop = false, scenery, className }: Carousel3DProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone } = useDepth();
  const list = items.slice(0, 10);
  const n = Math.max(3, list.length);
  const width = phone ? 220 : 300;
  // the ring's radius: the cards just meet at their edges, with a little air
  const radius = Math.round((width / 2) / Math.tan(Math.PI / n) + (phone ? 16 : 40));
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const turn = useTransform(scrollYProgress, [0, 1], [0, -360 * ((n - 1) / n)]);
  // a helix climbs as it turns: each card a step higher, the whole spiral sinking so the front one stays in place
  const rise = phone ? 34 : 54;
  const climb = useTransform(scrollYProgress, [0, 1], [0, (n - 1) * rise]);
  const pos = useTransform(scrollYProgress, [0, 1], [0, list.length - 1]);
  const [front, setFront] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (p) => setFront(Math.round(p * (n - 1)) % n));

  const card = (it: RingItem, i: number, inRing: boolean) => (
    <article key={i} data-fit-skip={inRing && i !== front ? '' : undefined} className="flex h-full flex-col overflow-hidden rounded-site border border-rule bg-surface">
      {it.media && <Photo src={it.media} alt="" aspect="4/3" sizes={`${width}px`} />}
      {!it.media && scenery && <Scenery kind={scenery} seed={it.title} className="aspect-[4/3]" />}
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-heading text-xl">{it.title}</h3>
        {it.text && <p className="mt-2 text-sm text-muted">{it.text}</p>}
      </div>
    </article>
  );

  if (!on) {
    return (
      <section ref={ref} className={cn('relative px-[var(--gutter)] py-[clamp(4rem,10vh,7rem)]', className)}>
        {heading && <h2 className="mx-auto mb-10 max-w-[72rem] font-heading text-title">{heading}</h2>}
        <div className="mx-auto grid max-w-[72rem] gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map((it, i) => card(it, i, false))}</div>
      </section>
    );
  }

  return (
    <section ref={ref} data-depth="" className={cn('relative', className)} style={{ height: `${Math.max(2.5, n * 0.55) * 100}svh` }}>
      <div className="sticky top-0 isolate flex h-svh flex-col justify-center gap-10 overflow-x-clip">
        {backdrop && (
          <div aria-hidden="true" data-fit-allow="" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            {list.map((it, i) => it.media && (
              <div key={i} className={cn('absolute inset-[-10%] transition-opacity duration-700', i === front ? 'opacity-40' : 'opacity-0')}>
                <Photo src={it.media} alt="" fill sizes="40vw" imgClassName="blur-3xl saturate-150" />
              </div>
            ))}
          </div>
        )}
        {heading && <h2 className="mx-auto w-full max-w-[72rem] px-[var(--gutter)] font-heading text-title">{heading}</h2>}
        <div className="relative mx-auto h-[min(26rem,52svh)]" style={{ width, perspective: `${PERSPECTIVE * 1.4}px` }}>
          {shape === 'coverflow' ? (
            <div className="absolute inset-0" style={{ transformStyle: 'preserve-3d' }}>
              {list.map((it, i) => <Flow key={i} i={i} pos={pos} width={width} phone={phone}>{card(it, i, true)}</Flow>)}
            </div>
          ) : (
            <motion.div className="absolute inset-0" style={{ transformStyle: 'preserve-3d', rotateY: turn, z: -radius, y: shape === 'helix' ? climb : 0 }}>
              {list.map((it, i) => (
                <div key={i} className="absolute inset-0" style={{ transform: `rotateY(${(i * 360) / n}deg) translateZ(${radius}px)${shape === 'helix' ? ` translateY(${-i * rise}px)` : ''}`, backfaceVisibility: 'hidden' }}>
                  {card(it, i, true)}
                </div>
              ))}
            </motion.div>
          )}
        </div>
      </div>
    </section>
  );
}
