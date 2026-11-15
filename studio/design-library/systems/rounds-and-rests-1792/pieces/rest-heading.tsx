import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

/** The heading of a rest band: the mark, then the condensed capitals, then one plain line. */
export function RestHeading({
  heading,
  line,
  as = 'h2',
  className,
}: {
  heading: string;
  line?: string;
  as?: 'h2' | 'h3';
  className?: string;
}) {
  const Tag = as;
  return (
    <div className={cn('flex flex-col gap-6', className)}>
      <IdeaMark />
      <Tag className="max-w-[14ch] font-heading text-title font-normal uppercase leading-[0.9] text-ink">{heading}</Tag>
      {line ? <p className="max-w-[40ch] text-base text-muted">{line}</p> : null}
    </div>
  );
}
