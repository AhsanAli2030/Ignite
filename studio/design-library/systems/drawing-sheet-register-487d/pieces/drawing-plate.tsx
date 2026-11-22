import { Photo, cn } from '@/kit';

type Props = {
  src: string;
  alt: string;
  caption?: string;
  /** Plate number as read, e.g. "Plate 03". */
  plate?: string;
  aspect?: string;
  sizes?: string;
  priority?: boolean;
  position?: string;
  className?: string;
};

/** A photograph mounted as a plate on the model board: pencil frame, caption and plate number inside it. */
export function DrawingPlate({ src, alt, caption, plate, aspect = '4/3', sizes, priority, position, className }: Props) {
  return (
    <figure className={cn('border border-ink bg-canvas p-2 md:p-3', className)}>
      <Photo src={src} alt={alt} aspect={aspect} sizes={sizes} priority={priority} position={position} />
      {caption || plate ? (
        <figcaption className="mt-2 flex items-baseline justify-between gap-4 text-sm text-muted md:mt-3">
          <span>{caption}</span>
          {plate ? <span className="shrink-0 tabular-nums">{plate}</span> : null}
        </figcaption>
      ) : null}
    </figure>
  );
}
