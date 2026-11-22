import { cn } from '@/kit';

/** The reviewer's tick on its own, for status cells. Pass `label` when it carries meaning. */
export function Tick({ label, className }: { label?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('inline-block h-5 w-5 text-accent', className)}
    >
      <path d="M3,11.5 L8,16.5 L17.5,3.5" stroke="currentColor" strokeWidth="2.75" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  );
}

/** An item still open: a small empty ring where the tick would land. */
export function OpenMark({ label, className }: { label?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('inline-block h-5 w-5 text-ink', className)}
    >
      <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/**
 * The recurring mark. A line on the left, its match on the right,
 * and the pen stroke that joins them and ends in a tick.
 * With state="open" the stroke stops short and an empty ring waits for a decision.
 * Scales with its width: `className="w-14"` in a closing row, `w-full` as a page's large moment.
 */
export function IdeaMark({
  state = 'matched',
  label,
  className,
}: {
  state?: 'matched' | 'open';
  label?: string;
  className?: string;
}) {
  const matched = state === 'matched';
  return (
    <svg
      viewBox="0,0,136,44"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('block h-auto w-32 max-w-full', className)}
    >
      <g className="text-ink" stroke="currentColor" strokeWidth="2">
        <path d="M1,9 H38" />
        <path d="M1,15 H24" opacity="0.45" />
        <path d="M66,35 H100" />
        <path d="M76,29 H100" opacity="0.45" />
      </g>
      {matched ? (
        <g className="text-accent" stroke="currentColor">
          <path d="M38,9 C54,9 50,35 66,35" strokeWidth="2.5" />
          <path d="M108,26 L116,35 L132,9" strokeWidth="4" strokeLinecap="square" strokeLinejoin="miter" />
        </g>
      ) : (
        <g className="text-ink" stroke="currentColor">
          <path d="M38,9 C46,9 48,15 50,22" strokeWidth="2.5" />
          <circle cx="120" cy="24" r="9" strokeWidth="2.5" />
        </g>
      )}
    </svg>
  );
}
