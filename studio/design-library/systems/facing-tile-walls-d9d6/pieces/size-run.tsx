import { cn } from '@/kit';

/** The size stamp on a tile: each size a cell, those in stock filled. */
export function SizeRun({
  sizes,
  available,
  caption,
  className,
}: {
  sizes: string[];
  available?: string[];
  caption?: string;
  className?: string;
}) {
  const open = new Set(available ?? sizes);
  return (
    <figure className={cn('w-full', className)}>
      <ol
        aria-label={caption ?? 'Size run'}
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${Math.max(sizes.length, 1)}, minmax(0, 1fr))` }}
      >
        {sizes.map((s) => {
          const on = open.has(s);
          return (
            <li
              key={s}
              aria-label={on ? `Size ${s}, available` : `Size ${s}, sold out`}
              className={cn(
                'flex aspect-square min-w-0 items-center justify-center rounded-[4px] border font-heading text-[10px] tabular-nums sm:text-xs md:text-sm',
                on ? 'border-transparent bg-accent text-accent-ink' : 'border-rule text-muted line-through',
              )}
            >
              {s}
            </li>
          );
        })}
      </ol>
      {caption ? <figcaption className="mt-2 text-sm text-muted">{caption}</figcaption> : null}
    </figure>
  );
}
