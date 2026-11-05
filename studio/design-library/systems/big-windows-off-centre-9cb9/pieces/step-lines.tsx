import Link from 'next/link';
import { Stagger, StaggerItem, cn } from '@/kit';

const STEPS = ['md:ml-[8%]', 'md:ml-[33%]', 'md:ml-0'];

/**
 * Very large lines that step across the page in turn, so no column forms.
 * Keep each word in a title under 12 letters. `href` makes the line a link.
 */
export function StepLines({
  items,
  className,
}: {
  items: { title: string; text?: string; href?: string }[];
  className?: string;
}) {
  return (
    <Stagger as="ul" gap={0.14} className={cn('space-y-16 md:space-y-24', className)}>
      {items.map((item, i) => (
        <StaggerItem as="li" key={item.title} className={STEPS[i % STEPS.length]}>
          <h3 className="font-heading text-[clamp(2.5rem,8vw,7rem)] font-normal leading-[1.02]">
            {item.href ? (
              <Link href={item.href} className="transition-colors hover:text-accent">
                {item.title}
              </Link>
            ) : (
              item.title
            )}
          </h3>
          {item.text ? (
            <p className="mt-3 max-w-[44ch] text-lede text-muted">{item.text}</p>
          ) : null}
        </StaggerItem>
      ))}
    </Stagger>
  );
}
