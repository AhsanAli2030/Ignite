import { Reveal, cn } from '@/kit';

export function FacingPair({
  then,
  now,
  thenLabel,
  nowLabel,
  as = 'h2',
  size = 'title',
  className,
}: {
  then: string;
  now: string;
  thenLabel?: string;
  nowLabel?: string;
  as?: 'h1' | 'h2' | 'h3';
  size?: 'title' | 'display';
  className?: string;
}) {
  const Heading = as;
  const scale = size === 'display' ? 'text-display' : 'text-title';
  const plate = 'mb-3 text-xs uppercase tracking-[0.2em] text-muted';

  return (
    <div className={cn('grid gap-10 md:grid-cols-2 md:gap-0', className)}>
      <Reveal x={-40} className="md:pr-12 md:text-right">
        <div className="max-w-xl md:ml-auto">
          {thenLabel ? <p className={plate}>{thenLabel}</p> : null}
          <Heading className={cn('break-words font-heading leading-none', scale)}>{then}</Heading>
        </div>
      </Reveal>
      <Reveal x={40} className="border-t-2 border-mark pt-8 text-left md:border-t-0 md:pl-12 md:pt-0">
        <div className="max-w-xl">
          {nowLabel ? <p className={plate}>{nowLabel}</p> : null}
          <p className={cn('break-words font-body font-medium leading-none tracking-tight', scale)}>{now}</p>
        </div>
      </Reveal>
    </div>
  );
}
