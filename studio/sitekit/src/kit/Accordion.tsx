'use client';

import { Plus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from './cn';

export interface AccordionProps {
  items: { title: string; content: ReactNode }[];
  /** Opening one closes the others. */
  single?: boolean;
  /** The index open at the start. */
  defaultOpen?: number;
  className?: string;
}

/**
 * Questions and answers, or any list where most people need only a few of the items. The answers stay in the HTML, so
 * they count for search and show in full with no JavaScript.
 */
export function Accordion({ items, single = false, defaultOpen, className }: AccordionProps) {
  const id = useId();
  const [open, setOpen] = useState<number[]>(defaultOpen === undefined ? [] : [defaultOpen]);

  const toggle = (i: number) =>
    setOpen((now) => {
      if (now.includes(i)) return now.filter((n) => n !== i);
      return single ? [i] : [...now, i];
    });

  return (
    <div className={cn('border-t border-rule', className)}>
      {items.map((item, i) => {
        const isOpen = open.includes(i);
        return (
          <div key={i} className="border-b border-rule">
            <h3>
              <button
                type="button"
                id={`${id}-button-${i}`}
                aria-expanded={isOpen}
                aria-controls={`${id}-panel-${i}`}
                onClick={() => toggle(i)}
                className="flex w-full items-center justify-between gap-6 py-5 text-left font-heading text-xl leading-snug"
              >
                {item.title}
                <Plus aria-hidden="true" className={cn('size-5 shrink-0 text-muted transition-transform duration-300 ease-out', isOpen && 'rotate-45')} />
              </button>
            </h3>
            <div id={`${id}-panel-${i}`} role="region" aria-labelledby={`${id}-button-${i}`} data-open={isOpen ? '' : undefined} className="kit-accordion-panel">
              <div className="min-h-0 overflow-hidden">
                <div className="max-w-[44rem] pb-6 text-muted">{item.content}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
