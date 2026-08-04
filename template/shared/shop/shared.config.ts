import type { SharedManifest } from '../../../tools/modctl/src/types';

/**
 * `components/shop/**` — the public storefront surface.
 *
 * Depends on `forms` for `uploadUrl`: a product photograph is served through
 * the web app's own proxy, never a direct API URL, so the same helper the back
 * office uses is the one the shop uses.
 */
export const manifest: SharedManifest = {
  name: 'shop',
  deps: ['ui', 'forms'],
  files: ['web/src/components/shop/**'],
};
