import { Stagger, StaggerItem, cn } from '@/kit';

const TIERS = [
  'text-[clamp(3rem,15vw,15rem)]',
  'text-[clamp(2.25rem,9vw,8rem)]',
  'text-[clamp(1.5rem,5vw,4rem)]',
];

function tierFor(position: number) {
  if (position === 0) return TIERS[0];
  if (position <= 2) return TIERS[1];
  return TIERS[2];
}

/**
 * The bill: names stacked on the centre line, loudest first, shrinking by tier.
 * `startAt="second"` when a giant poster line already sits above the stack.
 */
export function BillingStack({
  items,
  startAt = 'first',
  className,
}: {
  items: string[];
  startAt?: 'first' | 'second';
  className?: string;
}) {
  const offset = startAt === 'second' ? 1 : 0;

  return (
    <Stagger as="ul" gap={0.06} className={cn('flex w-full flex-col items-center gap-2 text-center', className)}>
      {items.map((item, i) => (
        <StaggerItem
          as="li"
          key={item}
          className={cn(
            'w-full font-heading uppercase leading-[0.9] tracking-tight transition-colors [overflow-wrap:anywhere] hover:text-accent',
            tierFor(i + offset),
          )}
        >
          {item}
        </StaggerItem>
      ))}
    </Stagger>
  );
}
