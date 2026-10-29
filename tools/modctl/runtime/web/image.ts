/**
 * Image references → URLs. A spec (manifest, seed or a row) names a photo by a short reference, and the kit picks
 * its size where it is drawn:
 *
 *   unsplash:<photo id>   → https://images.unsplash.com/photo-<photo id>, sized by the CDN
 *   https://images.unsplash.com/…  → resized the same way
 *   any other https:// URL or /path → used as it is
 */

const REF = /^unsplash:([A-Za-z0-9_-]+)$/;
const CDN = /^https:\/\/images\.unsplash\.com\//;

/** The width a reference gets when the place that draws it doesn't say. */
const DEFAULT_WIDTH = 1600;

/** Whether the CDN can resize this image (so a srcset is worth giving). */
export function sizable(src: string | null | undefined): boolean {
  return !!src && (REF.test(src) || CDN.test(src));
}

/**
 * The URL to load `src` at `width` CSS px. Without a width, a short reference gets the default size and a full
 * URL is left exactly as written.
 */
export function imageUrl(src: string, width?: number): string {
  const ref = REF.exec(src);
  if (!ref && (width === undefined || !CDN.test(src))) return src;
  const u = new URL(ref ? `https://images.unsplash.com/photo-${ref[1]}` : src);
  u.searchParams.set('w', String(width ?? DEFAULT_WIDTH));
  u.searchParams.set('auto', 'format');
  u.searchParams.set('fit', 'crop');
  if (!u.searchParams.has('q')) u.searchParams.set('q', '80');
  return u.toString();
}

/** A srcset for an image drawn at most `width` CSS px wide (half to double, for every screen density). */
export function imageSet(src: string, width: number): string | undefined {
  if (!sizable(src)) return undefined;
  return [0.5, 1, 1.5, 2].map((k) => `${imageUrl(src, Math.round(width * k))} ${Math.round(width * k)}w`).join(', ');
}
