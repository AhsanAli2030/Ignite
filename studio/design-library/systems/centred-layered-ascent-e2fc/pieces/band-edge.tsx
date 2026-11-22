import { cn } from '@/kit';

type Props = {
  variant?: 'short' | 'long';
  className?: string;
};

const PATHS = {
  short: 'M0 80 L0 46 L90 30 L170 52 L260 14 L330 40 L420 22 L520 58 L610 28 L700 44 L800 18 L880 38 L960 26 L1040 50 L1120 20 L1200 40 L1200 80 Z',
  long: 'M0 80 L0 54 L140 40 L300 50 L440 26 L560 36 L700 20 L860 42 L1000 30 L1100 44 L1200 34 L1200 80 Z',
} as const;

/**
 * A ridge line along the top of a band, filled with that band's own tone, so bands meet as ridges.
 * Place it first inside a Section: it sits just above the band's top edge.
 */
export function BandEdge({ variant = 'short', className }: Props) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 1200 80"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute inset-x-0 top-0 h-12 w-full -translate-y-[calc(100%-1px)] text-canvas md:h-20', className)}
    >
      <path d={PATHS[variant]} fill="currentColor" />
    </svg>
  );
}
