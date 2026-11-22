import type { ReactNode } from 'react';
import { Reveal, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

export function DrawerPlate({
  label,
  position,
  title,
  side = 'left',
  as = 'h2',
  className,
  children,
}: {
  label: string;
  position: number;
  title: string;
  side?: 'left' | 'right';
  as?: 'h1' | 'h2';
  className?: string;
  children?: ReactNode;
}) {
  const Heading = as;

  return (
    <Reveal
      x={side === 'right' ? 48 : -48}
      y={0}
      className={cn(
        'col-span-2 flex flex-col justify-between gap-10 bg-surface p-5 md:col-span-4 md:p-8',
        side === 'right' && 'md:order-last',
        className,
      )}
    >
      <div>
        <div aria-hidden="true" className="h-2 w-16 bg-mark" />
        <p className="mt-4 font-body text-xs font-semibold uppercase tracking-[0.18em] text-muted">{label}</p>
        <IdeaMark marks={10} lit={position} className="mt-3 w-28" />
      </div>
      <div>
        <Heading className="max-w-[12ch] font-heading text-title font-normal uppercase leading-[0.95]">{title}</Heading>
        {children ? <div className="mt-4">{children}</div> : null}
      </div>
    </Reveal>
  );
}
