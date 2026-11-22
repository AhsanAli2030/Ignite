import { SplitText, cn } from '@/kit';
import { IdeaMark } from '@/components/idea-mark';

type Props = {
  /** the item's name; \n forces a line break */
  name: string;
  /** one short line under the name */
  line?: string;
  /** heading level */
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
};

/** An item's name plate on its stage: the mark, the name huge and uppercase, one line under it. */
export function NamePlate({ name, line, as = 'h2', className }: Props) {
  return (
    <div className={cn('max-w-full text-left', className)}>
      <IdeaMark spread={0.35} className="mb-4 w-14 md:w-16" />
      <SplitText
        as={as}
        by="line"
        text={name}
        className="max-w-[12ch] break-words text-display font-bold uppercase leading-[0.85]"
      />
      {line ? <p className="mt-4 max-w-md text-lede text-ink/90">{line}</p> : null}
    </div>
  );
}
