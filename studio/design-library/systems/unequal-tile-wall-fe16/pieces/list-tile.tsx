import Link from 'next/link';
import { Section, cn } from '@/kit';

type ListTileProps = {
  /** The small sentence-case label at the top. */
  label: string;
  /** The thing's name, at the foot of the tile. */
  name: string;
  /** One plain sentence. */
  text?: string;
  /** With a link, the whole tile is the link. */
  href?: string;
  tone?: 'surface' | 'ink' | 'accent';
  /** Grid spans and heights in the wall. */
  className?: string;
};

/** A repeated item in the wall: an entry, a category, a dataset, a record. */
export function ListTile({ label, name, text, href, tone = 'surface', className }: ListTileProps) {
  const body = (
    <>
      <p className={cn('max-w-prose text-sm text-muted', href && 'transition-colors group-hover:text-accent-ink')}>{label}</p>
      <div className="max-w-prose">
        <h3 className="font-heading text-xl font-semibold">{name}</h3>
        {text ? <p className="mt-2">{text}</p> : null}
      </div>
    </>
  );
  const inner = 'flex h-full flex-col justify-between gap-8 p-5 md:p-7';

  return (
    <Section
      as="div"
      tone={tone}
      pad="none"
      className={cn(
        'group col-span-2 min-w-0 rounded-site',
        href && 'transition-colors hover:bg-accent hover:text-accent-ink',
        className,
      )}
    >
      {href ? (
        <Link href={href} className={cn(inner, 'rounded-site')}>
          {body}
        </Link>
      ) : (
        <div className={inner}>{body}</div>
      )}
    </Section>
  );
}
