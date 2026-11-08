import { cn } from '@/kit';

type DoodleKind = 'a' | 'b' | 'c' | 'd';

const LINE = { fill: 'none', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** A loose pencil drawing: on a sheet, or alone in the left column under a heading (`hidden md:block`). */
export function SheetDoodle({ kind = 'a', className }: { kind?: DoodleKind; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-16', className)}>
      {kind === 'a' && (
        <>
          <path {...LINE} className="stroke-ink" d="M32 14c-5 0-7 5-8 11-1 6-9 9-9 20 0 9 8 14 17 14s17-5 17-14c0-11-8-14-9-20-1-6-3-11-8-11Z" />
          <path {...LINE} className="stroke-ink" d="M32 14c0-4 1-7 4-9" />
          <path className="fill-accent" d="M36 9c4-4 9-4 12-2-2 4-8 6-12 2Z" />
        </>
      )}
      {kind === 'b' && (
        <>
          <path {...LINE} className="stroke-ink" d="M32 6c-7 0-11 6-11 14s5 13 11 13 11-5 11-13S39 6 32 6Z" />
          <path {...LINE} className="stroke-ink" d="M30 33c0 8-2 16-1 25M34 33c0 8 1 16 1 25M29 58c1 2 5 2 6 0" />
          <ellipse cx="28" cy="16" rx="3" ry="5" className="fill-accent" />
        </>
      )}
      {kind === 'c' && (
        <>
          <path {...LINE} className="stroke-ink" d="M14 58C24 44 34 28 50 8" />
          <path className="fill-accent" d="M22 47c-6-2-10-7-11-12 6 0 11 4 11 12Z" />
          <path {...LINE} className="stroke-ink" d="M23 46c6 1 12-1 15-5-6-3-12-1-15 5Z" />
          <path {...LINE} className="stroke-ink" d="M31 34c-6-2-9-7-9-13 6 1 10 6 9 13Z" />
          <path className="fill-accent" d="M33 31c6 1 12-1 15-6-6-2-12 0-15 6Z" />
          <path {...LINE} className="stroke-ink" d="M41 20c-4-3-6-8-5-13 5 2 8 7 5 13Z" />
        </>
      )}
      {kind === 'd' && (
        <>
          <path className="fill-accent" d="M32 4c3 5 7 8 7 13a7 7 0 0 1-14 0c0-5 4-8 7-13Z" />
          <path {...LINE} className="stroke-ink" d="M32 24v4" />
          <path {...LINE} className="stroke-ink" d="M25 28c0 10 1 22 0 32 5 1 10 1 14 0-1-10 0-22 0-32-4-1-10-1-14 0Z" />
        </>
      )}
    </svg>
  );
}

const PLACES = Array.from({ length: 24 }, (_, i) => 5 + i * 10);

/**
 * The one object on the table: a hand-drawn sheet of paper.
 * Give it its width, tilt and overlap through className, e.g. "max-w-md -rotate-2 md:-ml-24".
 * Every word arrives as a prop; a sample sheet must say so in `note`.
 */
export function DrawnSheet({
  title,
  subtitle,
  courses,
  note,
  doodle = 'a',
  className,
}: {
  title: string;
  subtitle?: string;
  courses: string[];
  note?: string;
  doodle?: DoodleKind;
  className?: string;
}) {
  return (
    <div className={cn('relative bg-surface p-8 text-ink rounded-site shadow-2xl', className)}>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)]"
      >
        <path
          d="M2 3C20 1.500 38 4 55 2.500S88 1.500 98 3.500C99 20 97.500 38 98.500 55S97 88 98 97C80 98.500 62 96.500 45 98S14 96.800 2.500 97.500C1 80 3 62 1.600 45S3 16 2 3Z"
          className="fill-none stroke-ink"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="relative">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-heading text-3xl font-normal leading-tight">{title}</h3>
            {subtitle ? <p className="mt-2 text-base italic">{subtitle}</p> : null}
          </div>
          <SheetDoodle kind={doodle} className="size-14 shrink-0 -rotate-6" />
        </div>
        <ul className="mt-8 space-y-4">
          {courses.map((course) => (
            <li key={course} className="font-heading text-xl leading-snug">
              {course}
            </li>
          ))}
        </ul>
        {note ? <p className="mt-8 text-base">{note}</p> : null}
        <svg viewBox="0 0 240 9" aria-hidden="true" className="mt-8 h-auto w-full fill-accent">
          {PLACES.map((x) => (
            <path key={x} d={`M${x} 1c1.400 2 2.600 3 2.600 4.400a2.600 2.600 0 0 1-5.200 0c0-1.400 1.200-2.400 2.600-4.400Z`} />
          ))}
        </svg>
      </div>
    </div>
  );
}
