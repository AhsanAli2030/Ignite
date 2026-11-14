'use client';

import { motion, useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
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
  className?: string;
}

/**
 * A ring of cards turned by the scroll: the section pins and, as the page scrolls, the ring revolves so each card comes
 * round to the front in turn. For a collection, a menu, a range of rooms or products. Without JavaScript or with reduced
 * motion, a plain grid. No `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function Carousel3D({ items, heading, className }: Carousel3DProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone } = useDepth();
  const list = items.slice(0, 10);
  const n = Math.max(3, list.length);
  const width = phone ? 220 : 300;
  // the ring's radius: the cards just meet at their edges, with a little air
  const radius = Math.round((width / 2) / Math.tan(Math.PI / n) + (phone ? 16 : 40));
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const turn = useTransform(scrollYProgress, [0, 1], [0, -360 * ((n - 1) / n)]);
  const [front, setFront] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (p) => setFront(Math.round(p * (n - 1)) % n));

  const card = (it: RingItem, i: number, inRing: boolean) => (
    <article key={i} data-fit-skip={inRing && i !== front ? '' : undefined} className="flex h-full flex-col overflow-hidden rounded-site border border-rule bg-surface">
      {it.media && <Photo src={it.media} alt="" aspect="4/3" sizes={`${width}px`} />}
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-heading text-xl">{it.title}</h3>
        {it.text && <p className="mt-2 text-sm text-muted">{it.text}</p>}
      </div>
    </article>
  );

  if (!on) {
    return (
      <section className={cn('relative px-[var(--gutter)] py-[clamp(4rem,10vh,7rem)]', className)}>
        {heading && <h2 className="mx-auto mb-10 max-w-[72rem] font-heading text-title">{heading}</h2>}
        <div className="mx-auto grid max-w-[72rem] gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map((it, i) => card(it, i, false))}</div>
      </section>
    );
  }

  return (
    <section ref={ref} data-depth="" className={cn('relative', className)} style={{ height: `${Math.max(2.5, n * 0.55) * 100}svh` }}>
      <div className="sticky top-0 flex h-svh flex-col justify-center gap-10 overflow-x-clip">
        {heading && <h2 className="mx-auto w-full max-w-[72rem] px-[var(--gutter)] font-heading text-title">{heading}</h2>}
        <div className="relative mx-auto h-[min(26rem,52svh)]" style={{ width, perspective: `${PERSPECTIVE * 1.4}px` }}>
          <motion.div className="absolute inset-0" style={{ transformStyle: 'preserve-3d', rotateY: turn, z: -radius }}>
            {list.map((it, i) => (
              <div key={i} className="absolute inset-0" style={{ transform: `rotateY(${(i * 360) / n}deg) translateZ(${radius}px)`, backfaceVisibility: 'hidden' }}>
                {card(it, i, true)}
              </div>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
