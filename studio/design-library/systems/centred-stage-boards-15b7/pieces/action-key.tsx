import type { ReactNode } from 'react';
import { LinkButton, cn } from '@/kit';

const KEY_MARK = ['..#.#..', '..#.#..', '#.....#', '#.###.#', '..###..', '.#####.'];

/**
 * An arcade key. The base under the cap takes the tone's ink, so it shows on a solid key too;
 * a pixel mark pops over the key on hover. Put a pair in `flex flex-wrap justify-center gap-4`.
 */
export function ActionKey({
  href,
  variant = 'solid',
  className,
  children,
}: {
  href: string;
  variant?: 'solid' | 'outline';
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'group relative inline-flex rounded-button text-ink shadow-[0_5px_0_0_currentColor] has-[a:active]:shadow-none',
        className,
      )}
    >
      <svg
        viewBox="0 0 7 6"
        shapeRendering="crispEdges"
        aria-hidden
        className="pointer-events-none absolute -top-5 right-4 h-4 w-5 translate-y-2 text-mark opacity-0 transition duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 motion-reduce:transition-none"
      >
        {KEY_MARK.flatMap((row, y) =>
          row.split('').map((c, x) => (c === '#' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="currentColor" /> : null)),
        )}
      </svg>
      <LinkButton
        href={href}
        variant={variant}
        size="lg"
        className="transition-transform hover:-translate-y-0.5 active:translate-y-1"
      >
        {children}
      </LinkButton>
    </span>
  );
}
