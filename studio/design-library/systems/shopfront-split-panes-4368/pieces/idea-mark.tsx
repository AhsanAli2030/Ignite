import { cn } from '@/kit';

const LEAF = 'M0 0L35 -19L16 6Z';
const VEIN = 'M0 0L28 -16';
const STEP = 27;

/** The drawn mark: a stem climbing straight up, painted in the colour it inherits. */
export function IdeaMark({ pairs = 3, className }: { pairs?: number; className?: string }) {
  const count = Math.max(1, Math.min(Math.round(pairs), 8));
  const height = count * STEP + 40;
  const leaves = Array.from({ length: count }, (_, i) => ({
    y: height - 12 - i * STEP,
    scale: 1 - (i / count) * 0.38,
  }));

  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox={`0 0 84 ${height}`}
      fill="none"
      className={cn('block h-12 w-auto text-accent', className)}
    >
      <path d={`M42 ${height}V24`} stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
      {leaves.map((leaf) => (
        <g key={leaf.y}>
          <g transform={`translate(42 ${leaf.y}) scale(${leaf.scale})`}>
            <path d={LEAF} fill="currentColor" />
            <path d={VEIN} stroke="var(--color-canvas, transparent)" strokeWidth="0.9" strokeLinecap="round" />
          </g>
          <g transform={`translate(42 ${leaf.y}) scale(${-leaf.scale} ${leaf.scale})`}>
            <path d={LEAF} fill="currentColor" />
            <path d={VEIN} stroke="var(--color-canvas, transparent)" strokeWidth="0.9" strokeLinecap="round" />
          </g>
        </g>
      ))}
      <path d="M42 26L34 8L42 1L50 8Z" fill="currentColor" />
    </svg>
  );
}
