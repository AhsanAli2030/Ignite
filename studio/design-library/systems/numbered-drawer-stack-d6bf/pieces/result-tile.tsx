import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

export function ResultTile({
  year,
  result,
  lit,
  marks = 20,
  tone,
  className,
}: {
  year: string;
  result: string;
  lit: number;
  marks?: number;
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
      <IdeaMark marks={marks} lit={lit} />
      <div className="min-w-0">
        <p className="font-heading text-display font-normal text-mark">{year}</p>
        <p className="mt-2 break-words font-heading text-lede font-normal uppercase">{result}</p>
      </div>
    </div>
  );
}
