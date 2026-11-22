// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import type { ReactNode } from 'react';
import { cn } from '../cn';

export interface StackCardsProps {
  items: ReactNode[];
  /** Applied to each card: it must have a solid background, or those beneath show through. */
  cardClassName?: string;
  className?: string;
}

/**
 * Cards that pin one after another as the page scrolls, each sliding over the last and leaving its top edge showing. A plain
 * list with no JavaScript and on any browser, since it is only `position: sticky`. No `overflow-hidden` on any ancestor.
 */
export function StackCards({ items, cardClassName, className }: StackCardsProps) {
  return (
    <ol className={cn('grid gap-4 md:gap-6', className)}>
      {items.map((item, i) => (
        <li key={i} className={cn('sticky rounded-[var(--radius-site-value)] bg-card p-6 md:p-10', cardClassName)} style={{ top: `calc(var(--header-height, 0px) + 1.5rem + ${i} * 1rem)` }}>
          {item}
        </li>
      ))}
    </ol>
  );
}
