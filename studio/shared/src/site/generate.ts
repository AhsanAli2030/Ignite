/**
 * The site's `src/site/assets.ts`: its uploads as the kit looks them up (`asset:<key>` → /media/<file>). Written by
 * the scaffold, and again whenever a change finds new uploads.
 */
import type { SiteAsset } from './brief';

export function siteAssetsSource(assets: readonly SiteAsset[]): string {
  const entries = Object.fromEntries(assets.map((a) => [a.key, {
    src: `/media/${a.file}`, alt: a.alt || a.label, kind: a.kind,
    // the kit lays pictures out from these; a file whose header doesn't say gets a neutral shape
    width: a.width || 1200, height: a.height || 800,
  }]));
  return `// Written by Studio from the site's uploads.\nimport type { SiteAssets } from '@/kit/types';\n\nexport const assets: SiteAssets = ${JSON.stringify(entries, null, 2)};\n`;
}
