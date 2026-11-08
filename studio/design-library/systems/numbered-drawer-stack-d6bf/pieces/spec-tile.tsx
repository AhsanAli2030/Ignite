import { cn } from '@/kit';

export function SpecTile({
  value,
  name,
  label,
  tone,
  className,
}: {
  value: string;
  name: string;
  label?: string;
  tone?: 'accent' | 'ink';
  className?: string;
}) {
  return (
    <div
      data-tone={tone}
      className={cn(
        'flex h-full min-w-0 flex-col justify-between gap-8 p-5 text-ink md:p-6',
        tone ? 'bg-canvas' : 'bg-surface',
        className,
      )}
    >
      <p className="font-body text-xs font-semibold uppercase tracking-[0.18em] text-muted">{label}</p>
      <div className="min-w-0">
        <p className="break-words font-heading text-title font-normal uppercase leading-[0.95]">{value}</p>
        <p className="mt-2 font-body text-xs font-semibold uppercase tracking-[0.18em] text-muted">{name}</p>
      </div>
    </div>
  );
}
