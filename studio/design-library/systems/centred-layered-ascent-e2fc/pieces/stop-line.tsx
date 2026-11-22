import { cn, Stagger, StaggerItem } from '@/kit';

type Waypoint = {
  title: string;
  facts?: string;
  text?: string;
};

type Props = {
  items: Waypoint[];
  className?: string;
};

/** Repeated things hung from the ascent line: a centred line climbing through ember waypoints, each stop's title and facts centred beneath it. */
export function StopLine({ items, className }: Props) {
  return (
    <Stagger as="ol" className={cn('relative mx-auto max-w-2xl text-center', className)}>
      {items.map((item, i) => (
        <StaggerItem as="li" key={`${item.title}-${i}`} className="relative flex flex-col items-center">
          {i > 0 ? <span aria-hidden className="block h-10 w-px bg-rule md:h-14" /> : null}
          <span aria-hidden className="block size-3 rounded-full bg-accent ring-4 ring-accent/20" />
          <h3 className="mt-4 font-heading text-xl font-normal text-ink">{item.title}</h3>
          {item.facts ? <p className="mt-1 text-sm tabular-nums text-muted">{item.facts}</p> : null}
          {item.text ? <p className="mx-auto mt-3 max-w-md text-muted">{item.text}</p> : null}
        </StaggerItem>
      ))}
    </Stagger>
  );
}
