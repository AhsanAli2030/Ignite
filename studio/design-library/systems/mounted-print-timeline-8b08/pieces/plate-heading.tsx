import { cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

type PlateHeadingProps = {
  text: string;
  /** One phrase from `text` set in italic, in the accent made to read. */
  italic?: string;
  as?: 'h1' | 'h2' | 'h3';
  /** An optional centred opening sentence below the mark. */
  lede?: string;
  /** Where the node sits on the line. */
  at?: number;
  className?: string;
};

export function PlateHeading({ text, italic, as = 'h2', lede, at, className }: PlateHeadingProps) {
  const Tag = as;
  const idx = italic ? text.indexOf(italic) : -1;
  const content =
    italic && idx >= 0 ? (
      <>
        {text.slice(0, idx)}
        <em className="italic text-mark-text">{italic}</em>
        {text.slice(idx + italic.length)}
      </>
    ) : (
      text
    );
  return (
    <div className={cn('mx-auto max-w-2xl text-center', className)}>
      <Tag className="mx-auto max-w-[20ch] text-title font-normal font-heading text-ink">{content}</Tag>
      <IdeaMark at={at} className="mt-6" />
      {lede ? <p className="mx-auto mt-6 max-w-xl text-lede text-muted">{lede}</p> : null}
    </div>
  );
}
