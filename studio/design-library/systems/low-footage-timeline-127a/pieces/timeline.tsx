import { Stagger, StaggerItem, cn } from '@/kit';
import { FactPill } from '@/components/fact-pill';

type Item = { pill?: string; title: string; text?: string; price?: string };

type Props = { items: Item[]; columns?: 3 | 4; className?: string };

const COLS: Record<3 | 4, string> = { 3: 'md:grid-cols-3', 4: 'md:grid-cols-4' };

/** Steps or offers, hung from a timeline. */
export function Timeline({ items, columns = 4, className }: Props) {
  return (
    <Stagger
      as="ol"
      className={cn(
        'grid gap-12 border-l-2 border-rule pl-8 md:gap-10 md:border-l-0 md:border-t-2 md:pl-0 md:pt-8',
        COLS[columns],
        className,
      )}
    >
      {items.map((it) => (
        <StaggerItem as="li" key={it.title} className="relative flex flex-col gap-3">
          <span
            aria-hidden="true"
            className="absolute -left-[calc(2rem+7px)] top-1.5 size-3 rounded-full bg-accent md:-top-[calc(2rem+7px)] md:left-0"
          />
          {it.pill ? <FactPill className="self-start">{it.pill}</FactPill> : null}
          <h3 className="text-xl font-medium">{it.title}</h3>
          {it.text ? <p className="max-w-xl text-muted">{it.text}</p> : null}
          {it.price ? <p className="mt-auto pt-2 text-xl font-medium tabular-nums">{it.price}</p> : null}
        </StaggerItem>
      ))}
    </Stagger>
  );
}
