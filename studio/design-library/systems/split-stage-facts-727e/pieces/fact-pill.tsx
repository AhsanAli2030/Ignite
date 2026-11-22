import { cn } from '@/kit';

type Props = {
  label: string;
  /** Accent state: the chosen variant or the step. */
  active?: boolean;
  className?: string;
};

export function FactPill({ label, active = false, className }: Props) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center rounded-full px-3 py-1 text-sm font-medium',
        active ? 'bg-accent text-accent-ink' : 'bg-surface text-ink',
        className,
      )}
    >
      {label}
    </span>
  );
}
