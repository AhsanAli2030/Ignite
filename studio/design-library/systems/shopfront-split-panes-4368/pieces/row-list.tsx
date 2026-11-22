import Link from 'next/link';
import { Stagger, StaggerItem, cn } from '@/kit';

export type RowListItem = { name: string; note?: string; href?: string };

/** A list: a name on the left, a short note on the right, spaced rows and nothing more. */
export function RowList({
  items,
  label,
  className,
}: {
  items: RowListItem[];
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn('w-full', className)}>
      {label ? <p className="mb-3 text-sm text-muted">{label}</p> : null}
      <Stagger as="ul" className="divide-y divide-rule border-y border-rule">
        {items.map((item) => {
          const note = item.note ? <span className="text-right text-sm text-muted">{item.note}</span> : null;
          return (
            <StaggerItem as="li" key={item.name}>
              {item.href ? (
                <Link href={item.href} className="group flex items-baseline justify-between gap-6 py-4">
                  <span className="font-heading text-lede underline decoration-transparent decoration-1 underline-offset-4 transition-colors duration-500 group-hover:decoration-current">
                    {item.name}
                  </span>
                  {note}
                </Link>
              ) : (
                <div className="flex items-baseline justify-between gap-6 py-4">
                  <span className="font-heading text-lede">{item.name}</span>
                  {note}
                </div>
              )}
            </StaggerItem>
          );
        })}
      </Stagger>
    </div>
  );
}
