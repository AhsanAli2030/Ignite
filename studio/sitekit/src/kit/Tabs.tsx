'use client';

import { motion } from 'motion/react';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn';
import { EASE } from './internal/motion';

export interface TabsProps {
  items: { label: string; content: ReactNode }[];
  /** Names the set of tabs for screen readers. */
  label?: string;
  className?: string;
}

/** Sets of content where a visitor wants one at a time. Every panel stays in the HTML; only the chosen one shows. */
export function Tabs({ items, label, className }: TabsProps) {
  const id = useId();
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = items.length - 1;
    let next: number;
    if (e.key === 'ArrowRight') next = i === last ? 0 : i + 1;
    else if (e.key === 'ArrowLeft') next = i === 0 ? last : i - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
    tabs.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  return (
    <div className={cn('kit-contained', className)}>
      <motion.div role="tablist" aria-label={label} layoutScroll className="kit-tablist">
        {items.map((item, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            ref={(el) => {
              tabs.current[i] = el;
            }}
            id={`${id}-tab-${i}`}
            aria-selected={i === active}
            aria-controls={`${id}-panel-${i}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn('relative shrink-0 py-3 text-left font-medium transition-colors duration-200', i === active ? 'text-ink' : 'text-muted hover:text-ink')}
          >
            {item.label}
            {i === active && <motion.span layoutId={`${id}-indicator`} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" transition={{ duration: 0.45, ease: EASE }} />}
          </button>
        ))}
      </motion.div>
      {items.map((item, i) => (
        <div
          key={i}
          role="tabpanel"
          id={`${id}-panel-${i}`}
          aria-labelledby={`${id}-tab-${i}`}
          tabIndex={0}
          data-kit-tabpanel=""
          className={cn('kit-tabpanel mt-8', i !== active && 'hidden')}
        >
          {item.content}
        </div>
      ))}
    </div>
  );
}
