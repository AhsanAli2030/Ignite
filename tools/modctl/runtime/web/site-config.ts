/**
 * What the pieces from Studio's kit (./site) read about "the site": an app has no site.ts, so they read this.
 */
import { SPEC } from './spec';

export const site = {
  name: SPEC.app.name,
  motion: { personality: 'editorial' as const, smoothScroll: false },
};

/** Uploaded pictures, by name, as the kit's sites have them. An app's pictures are always full addresses or `unsplash:` ids. */
export const assets: Record<string, { src: string; kind?: string; alt?: string; width?: number; height?: number }> = {};
