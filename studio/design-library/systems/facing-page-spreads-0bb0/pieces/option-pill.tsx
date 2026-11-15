import { cn } from '@/kit';

/** The one small label above a heading: an option or piece name, with a dot. */
export function OptionPill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-sm text-ink', className)}>
      <span aria-hidden className="size-2.5 rounded-full bg-mark" />
      {children}
    </span>
  );
}
