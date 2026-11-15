import { cn } from '@/kit';

type Props = {
  number: number | string;
  label?: string;
  leader?: 'left' | 'right' | 'none';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

const DIAMETER = { sm: 28, md: 44, lg: 88 } as const;
const TEXT = { sm: 'text-xs', md: 'text-sm', lg: 'text-3xl' } as const;

/** A ballooned part number on a leader line, as on an exploded diagram. */
export function IdeaMark({ number, label, leader = 'right', size = 'md', className }: Props) {
  const d = DIAMETER[size];
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-0',
        leader === 'left' && 'flex-row-reverse',
        className,
      )}
    >
      <span
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center rounded-full border border-ink bg-canvas font-heading font-semibold tabular-nums leading-none text-ink',
          TEXT[size],
        )}
        style={{ width: d, height: d }}
      >
        {number}
      </span>
      {leader !== 'none' && (
        <span aria-hidden="true" className={cn('flex items-center', leader === 'left' && 'flex-row-reverse')}>
          <span className="block h-px w-8 bg-ink md:w-14" />
          <span className="block h-1.5 w-1.5 shrink-0 rounded-full bg-mark" />
        </span>
      )}
      {label && (
        <span className={cn('min-w-0 text-sm text-ink', leader === 'left' ? 'mr-3' : 'ml-3')}>{label}</span>
      )}
    </span>
  );
}
