import { models } from '@/site/models';
import { pictures } from '@/site/pictures';
import type { SiteModel, SitePicture } from '../types';

/** `scene:<key>` → the site's prepared photo, or null. */
export function sitePicture(ref: string | undefined): (SitePicture & { key: string }) | null {
  const key = ref?.startsWith('scene:') ? ref.slice(6) : '';
  return key && Object.hasOwn(pictures, key) ? { ...pictures[key], key } : null;
}

/** `model:<key>` → the site's model, or null (on a depth site: its parts and its turn, as pictures). */
export function depthModel(ref: string | undefined): (SiteModel & { key: string }) | null {
  const key = ref?.startsWith('model:') ? ref.slice(6) : '';
  return key && Object.hasOwn(models, key) ? { ...models[key], key } : null;
}

/**
 * The planes of a picture, farthest first, as depths a piece can use: `z` from 0 (nearest) to 1 (farthest), spread
 * evenly by order so even a photo whose depths bunch together parts into clear layers.
 */
export function planesOf(p: SitePicture): { src: string; z: number }[] {
  const n = p.bands.length;
  return p.bands.map((b, i) => ({ src: b.src, z: n > 1 ? 1 - i / (n - 1) : 0 }));
}
