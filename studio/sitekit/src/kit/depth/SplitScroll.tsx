'use client';

import { motion, useTransform, type MotionValue } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import { Photo } from '../Photo';
import { useDepthCamera } from './camera';

export interface SplitScrollProps {
  /** Six to twelve pictures, shared out across the columns. */
  media: string[];
  /** Words over the middle: a heading, a line. */
  children?: ReactNode;
  tone?: 'canvas' | 'surface' | 'ink' | 'cinema';
  className?: string;
}

function Column({ items, i, progress, on }: { items: string[]; i: number; progress: MotionValue<number>; on: boolean }) {
  // neighbouring columns run opposite ways, the middle one fastest
  const dir = i % 2 ? 1 : -1;
  const y = useTransform(progress, [0, 1], [`${-dir * 12}%`, `${dir * 12}%`]);
  return (
    <motion.ul className="flex flex-col gap-4 md:gap-6" style={on ? { y } : undefined}>
      {items.map((m, k) => (
        <li key={k} className="relative aspect-[3/4] overflow-hidden rounded-site">
          <Photo src={m} alt="" fill sizes="(min-width: 768px) 30vw, 50vw" />
        </li>
      ))}
    </motion.ul>
  );
}

/**
 * Columns of pictures running opposite ways as the page scrolls, like a wall of images sliding past itself; words can
 * sit over the middle. Two columns on a phone, three on a wide screen. Still columns without JavaScript and under
 * reduced motion.
 */
export function SplitScroll({ media, children, tone = 'ink', className }: SplitScrollProps) {
  const ref = useRef<HTMLElement>(null);
  const { on, phone, progress } = useDepthCamera(ref, { offset: ['start end', 'end start'], look: false });
  const cols = phone ? 2 : 3;
  const list = media.slice(0, 12);
  const share = Array.from({ length: cols }, (_, c) => list.filter((_, i) => i % cols === c));
  return (
    <section ref={ref} data-tone={tone} data-depth="" className={cn('relative overflow-x-clip py-[clamp(3rem,8vh,6rem)]', className)}>
      <div aria-hidden="true" className="mx-auto grid max-w-[84rem] gap-4 px-[var(--gutter)] md:gap-6" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {share.map((items, i) => <Column key={i} items={items} i={i} progress={progress} on={on} />)}
      </div>
      {children && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-[var(--gutter)]">
          <div className="kit-split-words pointer-events-auto max-w-2xl rounded-site p-6 text-center md:p-10" data-tone={tone}>{children}</div>
        </div>
      )}
    </section>
  );
}
