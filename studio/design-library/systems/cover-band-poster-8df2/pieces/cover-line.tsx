import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

/** The one small label a band has, set beside its headline like a magazine cover line. */
export function CoverLine({ text, className, as = 'p' }: { text: string; className?: string; as?: 'p' | 'span' }) {
  const Tag = as;
  return (
    <Tag className={cn('inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em]', className)}>
      <IdeaMark className="w-5 shrink-0" strokeWidth={1.5} />
      <span>{text}</span>
    </Tag>
  );
}
