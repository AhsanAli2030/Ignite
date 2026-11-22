import { cn } from '@/kit';

const SHADES = ['text-ink/10', 'text-ink/20', 'text-ink/35', 'text-ink/50', 'text-ink/65', 'text-ink/80', 'text-ink'];

export function IdeaMark({
  at,
  size = 'sm',
  label,
  className,
}: {
  at?: number;
  size?: 'sm' | 'lg';
  label?: string;
  className?: string;
}) {
  const w = size === 'lg' ? 'w-7 md:w-10' : 'w-3.5';
  return (
    <figure className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-end gap-1.5 md:gap-2" aria-hidden="true">
        {SHADES.map((shade, i) => (
          <svg
            key={i}
            viewBox="0 0 24 32"
            className={cn(w, 'h-auto shrink-0', i === at ? 'text-mark' : shade, i === at && '-translate-y-1')}
          >
            <ellipse cx="12" cy="16" rx="10" ry="14" fill="currentColor" transform={`rotate(${i % 2 ? 8 : -8} 12 16)`} />
            <g className="text-canvas">
              <path d="M12 4 C7 11, 17 21, 12 28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </g>
          </svg>
        ))}
      </div>
      {label ? <figcaption className="text-sm text-muted">{label}</figcaption> : null}
    </figure>
  );
}
