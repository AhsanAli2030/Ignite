import { Stagger, StaggerItem, cn } from '@/kit';

type HangListItem = {
  /** The exact reading: quantity, time, measure, price. */
  reading: string;
  name: string;
  text?: string;
};

type HangListProps = {
  items: HangListItem[];
  className?: string;
};

export function HangList({ items, className }: HangListProps) {
  return (
    <Stagger as="ol" className={cn('relative ml-2 space-y-10 border-l-2 border-mark pl-8', className)}>
      {items.map((item) => (
        <StaggerItem as="li" key={item.name} className="relative">
          <span aria-hidden="true" className="absolute -left-[41px] top-1.5 size-4 rounded-full bg-mark" />
          <p className="text-sm text-muted">{item.reading}</p>
          <p className="mt-1 font-heading text-lede font-medium text-ink">{item.name}</p>
          {item.text ? <p className="mt-2 max-w-[48ch] text-muted">{item.text}</p> : null}
        </StaggerItem>
      ))}
    </Stagger>
  );
}
