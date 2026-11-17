import { cn } from '@/kit';

type Props = {
  /** variant, category, price or 'In the collection': at most three are shown */
  items: string[];
  /** the first pill filled in the accent */
  lead?: boolean;
  className?: string;
};

/** The only small furniture on a stage: a row of up to three pills above the heading. */
export function StagePills({ items, lead = false, className }: Props) {
  const shown = items.slice(0, 3);
  if (shown.length === 0) return null;
  return (
    <ul className={cn('flex flex-wrap gap-2', className)}>
      {shown.map((item, i) => (
        <li
          key={item + i}
          className={cn(
            'rounded-full border px-3 py-1 text-sm',
            lead && i === 0 ? 'border-transparent bg-accent text-accent-ink' : 'border-ink/40 text-ink',
          )}
        >
          {item}
        </li>
      ))}
    </ul>
  );
}
