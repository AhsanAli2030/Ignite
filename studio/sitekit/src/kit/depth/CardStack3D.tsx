'use client';

import { motion, useScroll, useTransform } from 'motion/react';
import { useRef } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { Scenery } from './Scenery';
import type { LandscapeKind } from './world';
import { useLiveProgress } from './camera';
import { useDepth } from './internal';

export interface StackCard {
  title: string;
  text?: string;
  /** A small line above the title: a step number, a price, a place. */
  eyebrow?: string;
  /** `unsplash:<id>`, `asset:<key>` or `/path`. */
  media?: string;
}

export interface CardStack3DProps {
  /** Three to six cards. */
  items: StackCard[];
  /** How a covered card goes: back (tips back and sinks), fold (folds forward, like a page turned down), scatter (sinks askew, like prints on a table). */
  fall?: 'back' | 'fold' | 'scatter';
  /** On a site whose world is drawn: a card with no picture shows a small drawn view of that world. */
  scenery?: LandscapeKind;
  className?: string;
}

function Card({ card, index, fall, scenery }: { card: StackCard; index: number; fall: NonNullable<CardStack3DProps['fall']>; scenery?: LandscapeKind }) {
  const ref = useRef<HTMLLIElement>(null);
  const { on, phone } = useDepth();
  // from the moment this card pins until it has scrolled a card's height: it sinks back as the next one covers it
  const { scrollYProgress: native } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const scrollYProgress = useLiveProgress(native);
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.9]);
  const rotateX = useTransform(scrollYProgress, [0, 1], [0, (fall === 'fold' ? -14 : fall === 'scatter' ? 3 : 9) * (phone ? 0.55 : 1)]);
  const rotateZ = useTransform(scrollYProgress, [0, 1], [0, fall === 'scatter' ? (index % 2 ? 4 : -5) : 0]);
  const x = useTransform(scrollYProgress, [0, 1], ['0%', fall === 'scatter' ? (index % 2 ? '3%' : '-3%') : '0%']);
  const z = useTransform(scrollYProgress, [0, 1], [0, -120]);
  const shade = useTransform(scrollYProgress, [0, 1], [0, 0.45]);
  return (
    <li ref={ref} className="sticky h-[78svh] md:h-[82svh]" style={{ top: `calc(var(--header-height, 0px) + ${2 + index * 1.25}rem)`, perspective: '1400px' }}>
      <motion.article
        // a card with a picture takes the screen; one of words only is as tall as its words, with room to breathe
        className={cn('relative grid overflow-hidden rounded-site border border-rule bg-surface', card.media || scenery ? 'h-[min(70svh,34rem)] md:grid-cols-2' : 'min-h-[min(44svh,20rem)]')}
        style={on ? { scale, rotateX, rotateZ, x, z, transformOrigin: fall === 'fold' ? '50% 100%' : '50% 0%' } : undefined}
      >
        {card.media && (
          <div className="relative max-md:hidden">
            <Photo src={card.media} alt="" fill sizes="(min-width: 768px) 36rem, 1px" />
          </div>
        )}
        {!card.media && scenery && <Scenery kind={scenery} seed={card.title} className="max-md:hidden" />}
        <div className={cn('flex flex-col justify-end p-[clamp(1.5rem,4vw,3rem)]', !card.media && !scenery && 'md:col-span-2')}>
          {card.eyebrow && <p className="mb-3 text-sm text-mark-text">{card.eyebrow}</p>}
          <h3 className="font-heading text-title">{card.title}</h3>
          {card.text && <p className="mt-4 max-w-[36rem] text-lede text-muted">{card.text}</p>}
        </div>
        {/* the card darkens as it sinks: on the card itself, never on a 3D parent */}
        {on && <motion.span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-canvas" style={{ opacity: shade }} />}
      </motion.article>
    </li>
  );
}

/**
 * Cards that stack as the page scrolls: each pins in place and, as the next slides over it, tips back and sinks into
 * the distance. For three to six steps, offers or chapters. Without JavaScript or with reduced motion, cards one after
 * another. No `overflow-hidden` on any ancestor: it breaks the pin.
 */
export function CardStack3D({ items, fall = 'back', scenery, className }: CardStack3DProps) {
  return (
    <ol data-depth="" className={cn('relative mx-auto flex w-full max-w-[72rem] flex-col gap-6 px-[var(--gutter)]', className)}>
      {items.slice(0, 6).map((c, i) => <Card key={i} card={c} index={i} fall={fall} scenery={scenery} />)}
    </ol>
  );
}
