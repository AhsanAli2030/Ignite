import { cn } from './cn';
import { aspectRatio } from './internal/aspect';

export interface MapEmbedProps {
  /** Any address Google Maps can find. */
  address: string;
  /** Names the map for screen readers. */
  title?: string;
  aspect?: string;
  className?: string;
}

/** A Google map of an address. Needs no key, and loads only when it nears the viewport. */
export function MapEmbed({ address, title, aspect = '16/9', className }: MapEmbedProps) {
  if (!address?.trim()) return null;
  return (
    <div className={cn('relative w-full overflow-hidden rounded-site bg-surface', className)} style={{ aspectRatio: aspectRatio(aspect) }}>
      <iframe
        src={`https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`}
        title={title ?? `Map of ${address}`}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className="absolute inset-0 size-full border-0"
      />
    </div>
  );
}
