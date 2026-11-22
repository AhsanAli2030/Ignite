import { cn, Stagger, StaggerItem } from '@/kit';

type Line = { title: string; text?: string; figure?: string };

/** Repeated things as stacked poster lines: one huge uppercase title each, its sentence offset right, split by space. */
export function ItemLines({ items, className }: { items: Line[]; className?: string }) {
  return (
    <Stagger as="ul" className={cn('flex flex-col gap-14 md:gap-20', className)}>
      {items.map((item) => (
        <StaggerItem as="li" key={item.title}>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <h3 className="break-words font-heading text-[clamp(2.5rem,9vw,7rem)] font-normal uppercase leading-none tracking-tight">
              {item.title}
            </h3>
            {item.figure ? (
              <span className="font-heading text-[clamp(2rem,6vw,4.5rem)] font-normal leading-none text-mark">{item.figure}</span>
            ) : null}
          </div>
          {item.text ? <p className="mt-4 text-lede md:ml-auto md:max-w-sm">{item.text}</p> : null}
        </StaggerItem>
      ))}
    </Stagger>
  );
}
