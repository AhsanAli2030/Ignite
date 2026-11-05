import type { ButtonHTMLAttributes, HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { tip } from './tooltip-attrs';

/** Kiln Segmented: a `role="group"` of `aria-pressed` buttons. Kiln's runtime moves between items with the arrow keys. */
export function Seg({ label, size, className, ...rest }: HTMLAttributes<HTMLDivElement> & { label: string; size?: 'sm' }) {
  return <div className={cn('k-seg', size === 'sm' && 'k-seg--sm', className)} role="group" aria-label={label} {...rest} />;
}

/**
 * One item. `locked` is the reason it is off: the item stays visible, `aria-disabled`, with the reason as its tooltip, and
 * clicking it does nothing. `live` is the ember dot of the view where Studio is working.
 */
export function SegItem({ pressed, locked, live, onClick, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pressed?: boolean; locked?: string | null; live?: boolean }) {
  return (
    <button
      type="button"
      className="k-seg__item"
      aria-pressed={locked ? undefined : !!pressed}
      aria-disabled={locked ? true : undefined}
      onClick={locked ? undefined : onClick}
      {...tip(locked)}
      {...rest}
    >
      {live && !locked && <span className="k-live" aria-hidden="true" />}
      {children}
    </button>
  );
}
