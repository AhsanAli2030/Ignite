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

/**
 * A Google map of an address. Needs no key, and loads only when it nears the viewport. Under it, until it has loaded (or where it can't: no network,
 * a picture taken before it came), a pin and the address, so the box is never an empty panel (2026-11-27: a rater saw "a large empty box where the map
 * should be").
 */
export function MapEmbed({ address, title, aspect = '16/9', className }: MapEmbedProps) {
  if (!address?.trim()) return null;
  return (
    <div className={cn('relative w-full overflow-hidden rounded-site bg-surface', className)} style={{ aspectRatio: aspectRatio(aspect) }}>
      <div aria-hidden className="absolute inset-0 grid place-items-center p-6 text-center text-muted">
        <span className="flex max-w-[32ch] flex-col items-center gap-3">
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          <span className="text-sm leading-snug">{address}</span>
        </span>
      </div>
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
