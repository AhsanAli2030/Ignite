import { Photo, Stagger, StaggerItem, cn } from '@/kit';

type SequenceEntry = {
  title: string;
  text: string;
  /** A plain line such as a price or a figure, set in tabular figures. */
  meta?: string;
  photo?: string;
  alt?: string;
};

type SequenceLineProps = {
  entries: SequenceEntry[];
  className?: string;
};

export function SequenceLine({ entries, className }: SequenceLineProps) {
  return (
    <div className={cn('relative mx-auto max-w-5xl', className)}>
      <span aria-hidden="true" className="absolute left-2 top-0 h-full w-px bg-rule md:left-1/2" />
      <Stagger as="ol" className="space-y-16 md:space-y-24">
        {entries.map((e, i) => {
          const left = i % 2 === 0;
          return (
            <StaggerItem
              as="li"
              key={e.title}
              className={cn(
                'relative pl-8 text-left md:w-1/2',
                left ? 'md:pl-0 md:pr-12 md:text-right' : 'md:ml-auto md:pl-12',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute left-[4.5px] top-3 size-2 rounded-full bg-accent',
                  left ? 'md:left-auto md:-right-1' : 'md:-left-1',
                )}
              />
              {e.photo ? (
                <Photo
                  src={e.photo}
                  alt={e.alt ?? ''}
                  aspect="3/2"
                  sizes="(min-width: 768px) 40vw, 85vw"
                  className="mb-6 rounded-site"
                />
              ) : null}
              <h3 className="font-heading text-2xl font-normal text-ink">{e.title}</h3>
              <p className="mt-2 text-muted">{e.text}</p>
              {e.meta ? <p className="mt-3 text-sm tabular-nums text-ink">{e.meta}</p> : null}
            </StaggerItem>
          );
        })}
      </Stagger>
    </div>
  );
}
