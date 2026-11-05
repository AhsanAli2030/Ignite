import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

/**
 * The foot of a section's work: the double rule of a totalled column, in words.
 * One plain sentence of what the section has established, never an invented figure.
 */
export function ClosingLine({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cn('mt-6 flex items-start gap-3 border-b-4 border-double border-ink pb-3 font-semibold', className)}>
      <IdeaMark className="mt-1 w-12 shrink-0" />
      <span className="min-w-0">{text}</span>
    </p>
  );
}
