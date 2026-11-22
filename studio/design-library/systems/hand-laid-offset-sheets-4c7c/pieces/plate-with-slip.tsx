import { ImageReveal, Photo, cn } from '@/kit';

/**
 * A photograph tipped onto a sheet, with its small written slip.
 * Width and placement come from `className`. Use `reveal` on the one plate
 * that matters most on a page.
 */
export function PlateWithSlip({
  src,
  alt,
  slip,
  aspect = '3/4',
  lean = 'none',
  reveal = false,
  priority = false,
  sizes = '(min-width: 768px) 40vw, 80vw',
  position,
  className,
}: {
  src: string;
  alt: string;
  slip: string;
  aspect?: '3/4' | '4/5';
  lean?: 'left' | 'right' | 'none';
  reveal?: boolean;
  priority?: boolean;
  sizes?: string;
  position?: string;
  className?: string;
}) {
  return (
    <figure
      className={cn(
        'relative mb-3 w-full rounded-site bg-canvas p-2 md:p-3',
        lean === 'left' && 'md:-rotate-1',
        lean === 'right' && 'md:rotate-1',
        className,
      )}
    >
      {reveal ? (
        <ImageReveal
          src={src}
          alt={alt}
          aspect={aspect}
          direction="up"
          sizes={sizes}
          priority={priority}
          position={position}
          className="rounded-site"
        />
      ) : (
        <Photo
          src={src}
          alt={alt}
          aspect={aspect}
          sizes={sizes}
          priority={priority}
          position={position}
          className="rounded-site"
        />
      )}
      <figcaption className="absolute -bottom-3 right-3 z-10 max-w-[70%] rounded-site border bg-surface px-3 py-2 text-sm text-muted">
        {slip}
      </figcaption>
    </figure>
  );
}
