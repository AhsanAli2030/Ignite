import { cn } from '@/kit';

type Props = {
  /** how far the three layers are offset from each other, 0 to 1 */
  spread?: number;
  /** 'mark' paints the middle bar in the accent; 'ink' keeps all three in the text colour */
  variant?: 'mark' | 'ink';
  className?: string;
};

/** The idea mark: three offset rounded bars. Scale it with width classes. */
export function IdeaMark({ spread = 0.5, variant = 'mark', className }: Props) {
  const s = Math.max(0, Math.min(1, spread));
  const shift = 6 + s * 22;
  return (
    <svg
      viewBox="0 0 160 72"
      aria-hidden="true"
      className={cn('block h-auto w-24 max-w-full', className)}
    >
      <rect x={shift * 2} y="4" width={160 - shift * 2} height="16" rx="8" className="text-ink" fill="currentColor" opacity="0.35" />
      <rect x={shift} y="28" width={160 - shift * 2} height="16" rx="8" className={variant === 'mark' ? 'text-mark' : 'text-ink'} fill="currentColor" />
      <rect x="0" y="52" width={160 - shift * 2} height="16" rx="8" className="text-ink" fill="currentColor" />
    </svg>
  );
}
