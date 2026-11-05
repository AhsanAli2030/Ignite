import { ImageReveal, Photo } from '@/kit';
import { SnapBlock, type SnapTone, type SnapWidth } from '@/components/snap-block';

/** A photograph as a piece of the stack: a block-shaped window that keeps its snap tab. */
export function PhotoWindow({
  src,
  alt,
  aspect = '4/3',
  caption,
  width = '1/2',
  tone = 'surface',
  tab = true,
  z = 1,
  wipe = false,
  priority = false,
  sizes = '(min-width: 768px) 50vw, 100vw',
  position,
  place,
}: {
  src: string;
  alt: string;
  aspect?: '4/3' | '4/5';
  caption?: string;
  width?: SnapWidth;
  tone?: SnapTone;
  tab?: boolean;
  z?: number;
  wipe?: boolean;
  priority?: boolean;
  sizes?: string;
  position?: string;
  place?: string;
}) {
  return (
    <SnapBlock tone={tone} width={width} tab={tab} z={z} place={place} className="p-2 md:p-3">
      {wipe ? (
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
      {caption ? <p className="mt-2 px-2 pb-1 text-sm text-muted">{caption}</p> : null}
    </SnapBlock>
  );
}
