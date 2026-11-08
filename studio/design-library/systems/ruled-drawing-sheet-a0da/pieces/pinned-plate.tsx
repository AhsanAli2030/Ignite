import { ImageReveal, Photo, cn } from '@/kit';

const CORNERS = [
  'left-0 top-0 h-px w-3',
  'left-0 top-0 h-3 w-px',
  'right-0 top-0 h-px w-3',
  'right-0 top-0 h-3 w-px',
  'left-0 bottom-0 h-px w-3',
  'left-0 bottom-0 h-3 w-px',
  'right-0 bottom-0 h-px w-3',
  'right-0 bottom-0 h-3 w-px',
];

/**
 * A photograph pinned to the sheet, with corner register marks and a caption.
 * `plate` is written out whole: "Plate 3". `reveal` wipes it open; keep that for
 * the one or two plates on a page that matter.
 */
export function PinnedPlate({
  src,
  alt,
  plate,
  name,
  aspect = '4/3',
  sizes = '(min-width: 768px) 50vw, 100vw',
  position,
  priority,
  reveal,
  className,
}: {
  src: string;
  alt: string;
  plate: string;
  name: string;
  aspect?: '4/3' | '4/5';
  sizes?: string;
  position?: string;
  priority?: boolean;
  reveal?: boolean;
  className?: string;
}) {
  return (
    <figure className={cn('relative border border-rule p-2 md:p-3', className)}>
      {CORNERS.map((corner) => (
        <span key={corner} aria-hidden="true" className={cn('absolute bg-mark', corner)} />
      ))}
      {reveal ? (
        <ImageReveal src={src} alt={alt} aspect={aspect} sizes={sizes} position={position} priority={priority} />
      ) : (
        <Photo src={src} alt={alt} aspect={aspect} sizes={sizes} position={position} priority={priority} />
      )}
      <figcaption className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs uppercase tracking-[0.18em] text-muted">
        <span>{plate}</span>
        <span className="min-w-0">{name}</span>
      </figcaption>
    </figure>
  );
}
