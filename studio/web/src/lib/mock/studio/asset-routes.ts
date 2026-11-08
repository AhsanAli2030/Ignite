/**
 * Which store a project's images are in, for the routes under /projects/[slug]/assets: a website's (site/store.ts) or an app's
 * (store.ts), each a `Bag` of studio/mock/assets.ts, with the rule for an image in use and the bytes of a file.
 */
import { assetUse as appUse, db, projectRow, touch as touchApp } from './store';
import { assetFile as siteFile, assetUse as siteUse, isSite, sdb, touch as touchSite } from './site/store';
import type { Bag } from './assets';

export type Held = { slug: string; kind: 'APP' | 'SITE'; bag: Bag; blocked: (a: { key: string }) => string | null; file: (key: string) => { mime: string; bytes: Uint8Array } | { redirect: string } | null; touch: () => void };

export function assetsOf(slug: string): Held | null {
  if (isSite(slug)) return { slug, kind: 'SITE', bag: sdb(), blocked: (a) => siteUse(slug, a as never), file: (key) => siteFile(slug, key), touch: () => touchSite(slug) };
  if (!projectRow(slug)) return null;
  return { slug, kind: 'APP', bag: db(), blocked: (a) => appUse(slug, a), file: (key) => db().uploads[`${slug}/${key}`] ?? null, touch: () => touchApp(slug) };
}
