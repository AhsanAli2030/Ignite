'use client';

/**
 * Kit element `accordion`: questions that open to their answers — one at a time or several; plain, separated or cards, or
 * split (the questions in a list, the chosen one's answer beside them).
 */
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

export function ElAccordion({ items, type = 'single', defaultOpen, variant = 'plain', studio, parts, className }: ElBase & { items: Item[]; type?: 'single' | 'multiple'; defaultOpen?: number }) {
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
  if (variant === 'split') {
    // one answer at a time, always one showing: the questions are a list of tabs, the answer sits beside them
    const at = [...open][0] ?? 0;
    const go = (e: React.KeyboardEvent, i: number) => {
      const n = items.length;
      const next = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : undefined;
      if (next === undefined) return;
      e.preventDefault();
      setOpen(new Set([next]));
      refs.current[next]?.focus();
    };
    const item = items[at];
    return (
      <div data-variant={variant} {...part('accordion', 'root', parts, cn('grid gap-6 sm:grid-cols-[minmax(14rem,20rem)_1fr] sm:items-start', className))}>
        <div role="tablist" aria-orientation="vertical" {...part('accordion', 'list', parts, 'grid gap-1')}>
          {items.map((it, i) => {
            const on = i === at;
            const Icon = it.icon;
            return (
              <button
                key={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-h${i}`}
                aria-selected={on}
                aria-controls={`${uid}-p`}
                tabIndex={on ? 0 : -1}
                onClick={() => setOpen(new Set([i]))}
                onKeyDown={(e) => go(e, i)}
                {...part(
                  'accordion',
                  'trigger',
                  parts,
                  cn('flex w-full items-center gap-3 rounded-xl px-4 py-3 text-start text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', on ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'text-foreground hover:bg-muted'),
                  on ? 'open' : 'closed',
                )}
              >
                {Icon ? <Icon aria-hidden {...part('accordion', 'icon', parts, 'size-4 shrink-0 opacity-80')} /> : null}
                <span className="flex-1">{it.title}</span>
              </button>
            );
          })}
        </div>
        {item ? (
          <div role="tabpanel" id={`${uid}-p`} aria-labelledby={`${uid}-h${at}`} tabIndex={0} {...part('accordion', 'panel', parts, 'rounded-2xl border border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
            <h3 className="mb-2 text-base font-semibold text-foreground">{item.title}</h3>
            {item.children}
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div data-variant={variant} {...part('accordion', 'root', parts, cn(ROOT[variant] ?? ROOT.plain, className))} data-studio={studio}>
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
