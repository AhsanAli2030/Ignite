'use client';

/** Kit element `tabs`: sections behind tabs — underlined, pills or a segmented control — with live counts and URL sync. */
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { number, part, type ElBase, type IconComp } from './el-kit';
import { useStat, type ViewQuery } from './view-hooks';

interface Tab {
  id: string;
  label: string;
  icon?: IconComp;
  count?: ViewQuery;
  children: React.ReactNode;
}

function Count({ q, parts, active }: { q: ViewQuery; parts?: Record<string, string>; active: boolean }) {
  const n = useStat(q);
  if (n === undefined || n === 0) return null;
  return (
    <span
      {...part(
        'tabs',
        'count',
        parts,
        cn('ms-1.5 inline-flex min-w-5 items-center justify-center rounded-full ds-shape px-1.5 text-[11px] font-semibold tabular-nums', active ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground/80'),
      )}
    >
      {number(n)}
    </span>
  );
}

const LIST: Record<string, string> = {
  underline: 'flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]',
  pills: 'flex gap-2 overflow-x-auto [scrollbar-width:none]',
  segmented: 'inline-flex max-w-full gap-1 overflow-x-auto rounded-full ds-shape bg-muted p-1 [scrollbar-width:none]',
  // a column of tabs beside the panel (a row above it on a phone)
  vertical: 'flex gap-1 overflow-x-auto border-b border-border pb-2 [scrollbar-width:none] sm:flex-col sm:overflow-visible sm:border-b-0 sm:border-e sm:pb-0 sm:pe-3',
};
const TAB: Record<string, (on: boolean) => string> = {
  underline: (on) =>
    cn('relative -mb-px inline-flex shrink-0 items-center whitespace-nowrap border-b-2 px-0.5 pb-3 pt-1 text-sm font-medium transition-colors', on ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'),
  pills: (on) =>
    cn('inline-flex shrink-0 items-center whitespace-nowrap rounded-full ds-shape border px-4 py-2 text-sm font-medium transition-colors', on ? 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border text-foreground hover:border-border-strong'),
  segmented: (on) =>
    cn('inline-flex shrink-0 items-center whitespace-nowrap rounded-full ds-shape px-4 py-1.5 text-sm font-medium transition-colors', on ? 'bg-card text-foreground shadow-sm' : 'text-foreground/75 hover:text-foreground'),
  vertical: (on) =>
    cn('flex shrink-0 items-center whitespace-nowrap rounded-lg px-3 py-2 text-start text-sm font-medium transition-colors sm:w-full', on ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'text-muted-foreground hover:bg-muted hover:text-foreground'),
};

export function ElTabs({ tabs, param, default: initial, variant = 'underline', studio, parts, className }: ElBase & { tabs: Tab[]; param?: string; default?: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const fromUrl = param ? search.get(param) : null;
  const [local, setLocal] = React.useState(initial ?? tabs[0]?.id);
  const current = tabs.some((x) => x.id === fromUrl) ? fromUrl! : local;
  const uid = React.useId();
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const select = (id: string) => {
    setLocal(id);
    if (param) {
      const q = new URLSearchParams(search.toString());
      if (id === (initial ?? tabs[0]?.id)) q.delete(param);
      else q.set(param, id);
      router.replace(`${pathname}${q.toString() ? `?${q}` : ''}`, { scroll: false });
    }
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    let next = i;
    const fwd = variant === 'vertical' ? ['ArrowRight', 'ArrowDown'] : ['ArrowRight'];
    const back = variant === 'vertical' ? ['ArrowLeft', 'ArrowUp'] : ['ArrowLeft'];
    if (fwd.includes(e.key)) next = (i + 1) % tabs.length;
    else if (back.includes(e.key)) next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    refs.current[next]?.focus();
    select(tabs[next].id);
  };
  return (
    <div data-variant={variant} {...part('tabs', 'root', parts, cn('grid gap-6', variant === 'vertical' && 'sm:grid-cols-[minmax(10rem,14rem)_1fr] sm:items-start', className))} data-studio={studio}>
      <div role="tablist" aria-orientation={variant === 'vertical' ? 'vertical' : undefined} {...part('tabs', 'list', parts, LIST[variant] ?? LIST.underline)}>
        {tabs.map((tab, i) => {
          const on = tab.id === current;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${tab.id}`}
              aria-selected={on}
              aria-controls={`${uid}-panel-${tab.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={(e) => onKey(e, i)}
              {...part('tabs', 'tab', parts, cn((TAB[variant] ?? TAB.underline)(on), 'outline-none focus-visible:ring-2 focus-visible:ring-ring'), on ? 'active' : 'inactive')}
            >
              {Icon ? <Icon aria-hidden className="me-2 size-4" /> : null}
              {tab.label}
              {tab.count ? <Count q={tab.count} parts={parts} active={on && variant !== 'underline'} /> : null}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) =>
        tab.id === current ? (
          <div key={tab.id} role="tabpanel" id={`${uid}-panel-${tab.id}`} aria-labelledby={`${uid}-tab-${tab.id}`} tabIndex={0} {...part('tabs', 'panel', parts, 'outline-none')}>
            {tab.children}
          </div>
        ) : null,
      )}
    </div>
  );
}
