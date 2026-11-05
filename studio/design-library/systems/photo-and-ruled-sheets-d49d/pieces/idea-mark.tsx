import { cn } from '@/kit';

type Lit = 'first' | 'second' | 'both';

/**
 * The site's idea: one recurring drawn mark.
 * Left, the first element. Right, the
 * second element. The lit part shows in the mark colour.
 * Small: <IdeaMark size={44} />. Large: <IdeaMark className="h-auto w-full" />.
 */
export function IdeaMark({
  size = 48,
  lit = 'both',
  label,
  className,
}: {
  size?: number;
  lit?: Lit;
  label?: string;
  className?: string;
}) {
  const firstLit = lit === 'first' || lit === 'both';
  const secondLit = lit === 'second' || lit === 'both';
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };

  return (
    <svg
      viewBox="0 0 200 140"
      width={size}
      height={Math.round(size * 0.7)}
      fill="none"
      className={cn('block shrink-0 text-ink', className)}
      {...a11y}
    >
      {/* First element: ruled lines, wider than the second */}
      <g stroke="currentColor" strokeWidth="6">
        {[9, 22, 35, 48, 61, 74, 87].map((y) => (
          <line key={y} x1="10" x2="92" y1={y} y2={y} />
        ))}
        <line x1="24" x2="24" y1="6" y2="112" />
        <line x1="78" x2="78" y1="6" y2="112" />
      </g>

      {/* Second element: one smooth outline */}
      <rect x="111" y="6" width="76" height="106" stroke="currentColor" strokeWidth="6" />

      {/* The shared base that makes them one mark */}
      <rect x="6" y="112" width="188" height="22" fill="currentColor" />

      {/* Bars and blocks: the first high, the second lower */}
      <line x1="51" x2="51" y1="50" y2="112" stroke="currentColor" strokeWidth="6" />
      <line x1="149" x2="149" y1="74" y2="112" stroke="currentColor" strokeWidth="6" />
      <rect
        x="30"
        y="26"
        width="42"
        height="30"
        fill="currentColor"
        className={firstLit ? 'text-mark' : undefined}
      />
      <rect
        x="126"
        y="50"
        width="46"
        height="30"
        fill="currentColor"
        className={secondLit ? 'text-mark' : undefined}
      />
    </svg>
  );
}
