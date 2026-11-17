'use client';

/** Kit element `accordion`: questions that open to their answers — one at a time or several; plain, separated or cards. */
import * as React from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase, type IconComp } from './el-kit';

interface Item {
  title: string;
  icon?: IconComp;
  children: React.ReactNode;
}

const ROOT: Record<string, string> = { plain: 'divide-y divide-border border-y border-border', separated: 'grid gap-3', card: 'grid gap-3' };
const ITEM: Record<string, string> = { plain: '', separated: 'rounded-xl border border-border', card: 'rounded-2xl bg-card shadow-sm ring-1 ring-border' };

export function ElAccordion({ items, type = 'single', defaultOpen, variant = 'plain', mark, parts, className }: ElBase & { items: Item[]; type?: 'single' | 'multiple'; defaultOpen?: number }) {
  const [open, setOpen] = React.useState<Set<number>>(() => new Set(defaultOpen === undefined ? [] : [defaultOpen]));
  const uid = React.useId();
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const toggle = (i: number) =>
    setOpen((cur) => {
      const next = new Set(type === 'single' ? (cur.has(i) ? [] : [i]) : cur);
      if (type === 'multiple') {
        if (next.has(i)) next.delete(i);
        else next.add(i);
      }
      return next;
    });
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = items.length;
    let next: number | undefined;
    if (e.key === 'ArrowDown') next = (i + 1) % n;
    else if (e.key === 'ArrowUp') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next === undefined) return;
    e.preventDefault();
    refs.current[next]?.focus();
  };
  const pad = variant === 'plain' ? 'py-5' : 'px-5 py-4';
  return (
    <div {...part('accordion', 'root', parts, cn(ROOT[variant] ?? ROOT.plain, className))} data-studio={mark}>
      {items.map((item, i) => {
        const on = open.has(i);
        const Icon = item.icon;
        return (
          <div key={i} {...part('accordion', 'item', parts, ITEM[variant] ?? '', on ? 'open' : 'closed')}>
            <h3 className="m-0">
              <button
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                id={`${uid}-h${i}`}
                aria-expanded={on}
                aria-controls={`${uid}-p${i}`}
                onClick={() => toggle(i)}
                onKeyDown={(e) => onKey(e, i)}
                {...part(
                  'accordion',
                  'trigger',
                  parts,
                  cn('flex w-full items-center gap-3 rounded-lg text-start text-base font-medium text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', pad),
                )}
              >
                {Icon ? <Icon aria-hidden {...part('accordion', 'icon', parts, 'size-5 shrink-0 text-muted-foreground')} /> : null}
                <span className="flex-1">{item.title}</span>
                <ChevronDownIcon aria-hidden {...part('accordion', 'chevron', parts, cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', on && 'rotate-180'))} />
              </button>
            </h3>
            <div
              id={`${uid}-p${i}`}
              role="region"
              aria-labelledby={`${uid}-h${i}`}
              className={cn('grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none', on ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}
            >
              {/* closed panels stay in the page (find-in-page, SEO) but out of the tab order and the reading order */}
              <div className="overflow-hidden" inert={!on}>
                <div {...part('accordion', 'panel', parts, cn('text-sm leading-relaxed text-muted-foreground', variant === 'plain' ? 'pb-5' : 'px-5 pb-5', Icon && variant === 'plain' && 'ps-8'))}>
                  {item.children}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
