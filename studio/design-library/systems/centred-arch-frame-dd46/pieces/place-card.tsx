import { cn, Photo } from '@/kit';

/** A place card: a title and a sentence, or a quote. */
export function PlaceCard({
  title,
  text,
  src,
  alt = '',
  quote = false,
  className,
}: {
  title: string;
  text: string;
  src?: string;
  alt?: string;
  quote?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'group flex h-full flex-col items-center rounded-site border border-rule bg-surface p-8 text-center transition-transform duration-500 hover:-translate-y-0.5',
        className,
      )}
    >
      {src ? (
        <div className="mb-6 w-28 rounded-t-full rounded-b-site ring-1 ring-rule ring-offset-4 ring-offset-surface transition-colors duration-500 group-hover:ring-accent">
          <Photo src={src} alt={alt} aspect="3/4" sizes="7rem" className="overflow-hidden rounded-t-full rounded-b-site" />
        </div>
      ) : null}
      {quote ? (
        <>
          <p className="font-heading text-lede font-normal italic text-ink">“{text}”</p>
          <p className="mt-5 text-sm text-muted">{title}</p>
        </>
      ) : (
        <>
          <h3 className="font-heading text-xl font-normal italic text-ink">{title}</h3>
          <p className="mx-auto mt-3 max-w-[30ch] text-muted">{text}</p>
        </>
      )}
    </div>
  );
}
