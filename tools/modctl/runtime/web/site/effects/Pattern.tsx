// Copied from studio/sitekit by `bun run app:kit-sync`. Change it there, not here.
import { useId } from 'react';
import { cn } from '../cn';

const FADE = {
  none: '',
  edges: '[mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_78%)]',
  bottom: '[mask-image:linear-gradient(to_bottom,black,transparent_85%)]',
} as const;

export interface PatternProps {
  kind?: 'dots' | 'grid' | 'lines';
  /** Pixels between one mark and the next. */
  gap?: number;
  fade?: keyof typeof FADE;
  className?: string;
}

/**
 * A quiet field of dots, a grid or lines behind a section, in the site's own line colour. Put it first in a `Section`. It is
 * drawn, so it costs nothing and needs no JavaScript. For a site whose design family allows it: it reads as "tech" fast.
 */
export function Pattern({ kind = 'dots', gap = 24, fade = 'edges', className }: PatternProps) {
  const id = useId();
  return (
    <svg aria-hidden="true" className={cn('pointer-events-none absolute inset-0 -z-10 size-full text-border', FADE[fade], className)}>
      <defs>
        <pattern id={id} width={gap} height={gap} patternUnits="userSpaceOnUse">
          {kind === 'dots' && <circle cx={gap / 2} cy={gap / 2} r={1.25} fill="currentColor" />}
          {kind === 'grid' && <path d={`M ${gap} 0 L 0 0 0 ${gap}`} fill="none" stroke="currentColor" strokeWidth={1} />}
          {kind === 'lines' && <path d={`M 0 ${gap} L ${gap} 0`} fill="none" stroke="currentColor" strokeWidth={1} />}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
