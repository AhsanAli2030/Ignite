import { Photo, cn } from '@/kit';

/** A gallery niche: one photograph set in an arch on a deeper backing. */
export function ArchFrame({
  src,
  alt,
  caption,
  sizes = '(min-width: 768px) 40vw, 90vw',
  priority,
  className,
}: {
  src: string;
  alt: string;
  caption?: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <figure className={cn('w-full max-w-md', className)}>
      <div className="group rounded-b-site rounded-t-[999px] bg-surface p-3">
        <Photo
          src={src}
          alt={alt}
          aspect="4/5"
          sizes={sizes}
          priority={priority}
          className="overflow-hidden rounded-b-site rounded-t-[999px]"
          imgClassName="transition-transform duration-700 group-hover:scale-[1.03]"
        />
      </div>
      {caption ? <figcaption className="mt-4 text-center text-sm text-muted">{caption}</figcaption> : null}
    </figure>
  );
}
