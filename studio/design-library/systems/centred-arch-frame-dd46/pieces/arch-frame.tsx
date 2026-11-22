import { cn, ImageReveal, Photo } from '@/kit';

/** A photograph held in an arched frame, ringed in the accent. */
export function ArchFrame({
  src,
  alt,
  sizes = '(min-width: 768px) 40vw, 18rem',
  priority = false,
  reveal = false,
  className,
}: {
  src: string;
  alt: string;
  sizes?: string;
  priority?: boolean;
  reveal?: boolean;
  className?: string;
}) {
  const frame = 'overflow-hidden rounded-t-full rounded-b-site';
  return (
    <div
      className={cn(
        'mx-auto w-full max-w-[18rem] md:max-w-sm rounded-t-full rounded-b-site ring-1 ring-accent ring-offset-8 ring-offset-canvas',
        className,
      )}
    >
      {reveal ? (
        <ImageReveal src={src} alt={alt} aspect="3/4" sizes={sizes} priority={priority} direction="up" className={frame} />
      ) : (
        <Photo src={src} alt={alt} aspect="3/4" sizes={sizes} priority={priority} className={frame} />
      )}
    </div>
  );
}
