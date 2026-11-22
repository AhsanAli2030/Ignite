import { cn } from '@/kit';

/** A numbered part circle, optionally on a signal-orange leader, linking a part in a view to its row. */
export function PartCallout({
  n,
  href,
  leader = 0,
  side = 'right',
  label,
  className,
}: {
  n: number | string;
  href?: string;
  leader?: number;
  side?: 'left' | 'right';
  label?: string;
  className?: string;
}) {
  const circle = (
    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-mark bg-canvas text-sm font-semibold tabular-nums text-ink transition-colors group-hover:bg-accent group-hover:text-accent-ink">
      {n}
    </span>
  );
  const line = leader > 0 ? (
    <span aria-hidden="true" className="flex items-center" style={{ width: Math.min(leader, 160) }}>
      <span className="h-px flex-1 bg-mark" />
      <span className="size-1.5 rounded-full bg-mark" />
    </span>
  ) : null;
  const inner = (
    <>
      {side === 'left' ? line : null}
      {circle}
      {side === 'right' ? line : null}
      {label ? <span className="text-sm text-muted">{label}</span> : null}
    </>
  );
  const cls = cn('group inline-flex max-w-full items-center gap-2', side === 'left' && 'flex-row', className);
  return href ? (
    <a href={href} className={cls} aria-label={label ? `Part ${n}, ${label}` : `Part ${n}`}>
      {inner}
    </a>
  ) : (
    <span className={cls}>{inner}</span>
  );
}
