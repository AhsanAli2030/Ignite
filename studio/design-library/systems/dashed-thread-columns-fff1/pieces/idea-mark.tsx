import { Stagger, StaggerItem, cn } from '@/kit';

const PLACES = Array.from({ length: 24 }, (_, i) => i);

/** A single hand-drawn mark: the knot on the thread, repeated in the row. */
export function Knot({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true" className={cn('fill-accent', className)}>
      <path d="M7.4.6c.4 2.6 4.6 4.6 4.6 8.2A5 5 0 0 1 2 8.8c0-1.9 1.2-3 2.2-4 .2 1 .6 1.6 1.4 2C5.5 4.4 6 2.2 7.4.6Z" />
    </svg>
  );
}

/** The recurring mark row: marks that appear one after another. It is only a device, never a count. */
export function IdeaMark({ label, className }: { label: string; className?: string }) {
  return (
    <Stagger
      as="ul"
      gap={0.04}
      aria-label={label}
      className={cn('grid grid-cols-12 gap-2 md:grid-cols-[repeat(24,minmax(0,1fr))]', className)}
    >
      {PLACES.map((i) => {
        const top = 16 + ((i * 7) % 5) * 3;
        const lean = ((i * 5) % 7) - 3;
        return (
          <StaggerItem as="li" key={i}>
            <svg viewBox="0 0 20 48" aria-hidden="true" className="h-auto w-full">
              <g transform={`rotate(${lean} 10 46)`}>
                <path
                  d={`M6.5 ${top}C6 ${top + 10} 7 ${top + 14} 6.4 46L13.6 46C13 ${top + 12} 14 ${top + 10} 13.5 ${top}Z`}
                  className="fill-none stroke-ink"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                <path
                  d="M0-12c1.6 3 4 4.6 4 7.6a4 4 0 0 1-8 0c0-3 2.4-4.6 4-7.6Z"
                  transform={`translate(10 ${top - 2})`}
                  className="fill-accent motion-safe:animate-pulse"
                  style={{ animationDuration: `${2.2 + ((i * 5) % 7) * 0.3}s`, animationDelay: `${((i * 3) % 8) * 0.2}s` }}
                />
              </g>
            </svg>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}

/** Where the thread stops: a large mark standing on it, placed inside the `relative` thread column of the closing form. */
export function LastMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 144"
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute bottom-0 -left-[21px] h-24 w-10 md:-left-[33px] md:h-36 md:w-16',
        className,
      )}
    >
      <circle cx="32" cy="34" r="28" className="fill-accent opacity-20 motion-safe:animate-pulse" style={{ animationDuration: '3.1s' }} />
      <path d="M32 4c6 11 16 18 16 31a16 16 0 0 1-32 0c0-13 10-20 16-31Z" className="fill-accent motion-safe:animate-pulse" style={{ animationDuration: '2.3s' }} />
      <path d="M32 50v10" className="fill-none stroke-ink" strokeWidth="2" strokeLinecap="round" />
      <path d="M18 60c1 24-1 52 0 78 9 2 19 2 28 0-1-26 1-54 0-78-9-2-19-2-28 0Z" className="fill-canvas stroke-ink" strokeWidth="2" strokeLinejoin="round" />
      <path d="M41 62c3 6 3 14 0 19" className="fill-none stroke-ink" strokeWidth="2" strokeLinecap="round" />
      <path d="M8 140c16 3 32 3 48 0" className="fill-none stroke-ink" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
