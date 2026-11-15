'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { Photo, cn } from '@/kit';

type Item = { name: string; note?: string; src: string; alt: string };

/** Items or options read one at a time in big serif type; choosing a name swaps the arched picture facing it. */
export function NameRoll({
  items,
  pictureSide = 'left',
  className,
}: {
  items: Item[];
  pictureSide?: 'left' | 'right';
  className?: string;
}) {
  const [active, setActive] = useState(0);
  const current = items[active] ?? items[0];
  if (!current) return null;
  return (
    <div className={cn('grid gap-10 md:grid-cols-2 md:gap-0', className)}>
      <div className={cn('flex justify-center md:sticky md:top-24 md:self-start md:px-12', pictureSide === 'right' && 'md:order-2')}>
        <div className="w-full max-w-md rounded-b-site rounded-t-[999px] bg-surface p-3">
          <motion.div key={current.src} initial={{ opacity: 0.4, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }}>
            <Photo
              src={current.src}
              alt={current.alt}
              aspect="4/5"
              sizes="(min-width: 768px) 40vw, 90vw"
              className="overflow-hidden rounded-b-site rounded-t-[999px]"
            />
          </motion.div>
        </div>
      </div>
      <ul className="max-w-xl space-y-6 md:px-12">
        {items.map((item, i) => (
          <li key={item.name}>
            <button
              type="button"
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              onMouseEnter={() => setActive(i)}
              className={cn(
                'flex w-full items-baseline justify-between gap-6 text-left transition-colors',
                i === active ? 'text-ink' : 'text-muted hover:text-ink',
              )}
            >
              <span className="font-heading text-title font-normal">{item.name}</span>
              {item.note ? <span className="shrink-0 text-sm tabular-nums text-muted">{item.note}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
