/**
 * A project's images in the prototype (spec §11.7, item 3), for a website and an app alike: the API's store, in memory, one list and one
 * set of bytes per slug, with the same rules (studio/api assets.service.ts): the type read from the bytes (studio-shared `imageInfo`, the
 * API's own), 8 MB, 60 images, a key never issued twice, an image in use stays (409), a change's attachments checked (422).
 * Pure functions over a `Bag`: the site store and the app store each hold one, and the routes pick by slug (asset-routes.ts).
 */
import {
  ASSET_GONE, MAX_ASSETS, MAX_ASSET_BYTES, MAX_CHANGE_ASSETS, REMOVED_IMAGE, imageInfo,
  type AssetView, type ChangeAsset, type SiteAsset,
} from 'studio-shared';

export type Upload = { mime: string; bytes: Uint8Array };
/** What a store keeps for its projects: each one's list, every file's bytes (`<slug>/<key>`) and the highest `photo<N>` issued. */
export type Bag = { assets: Record<string, SiteAsset[]>; uploads: Record<string, Upload>; assetSeq: Record<string, number> };
export type Refusal = { status: 400 | 404 | 409 | 422; message: string };

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
const urlOf = (slug: string, key: string) => `/api/mock/studio/projects/${slug}/assets/${key}`;

export const viewOf = (slug: string, a: SiteAsset): AssetView => ({ ...a, url: urlOf(slug, a.key) });
export const listOf = (bag: Bag, slug: string): AssetView[] => (bag.assets[slug] ?? []).map((a) => viewOf(slug, a));

export function addAsset(bag: Bag, slug: string, file: { name: string; bytes: Uint8Array }, meta: { kind: 'logo' | 'photo'; label: string; alt: string }, project: 'APP' | 'SITE'): AssetView | Refusal {
  if (!file.bytes.length) return { status: 400, message: 'Choose an image to upload' };
  if (file.bytes.length > MAX_ASSET_BYTES) return { status: 400, message: 'That image is over 8 MB' };
  const info = imageInfo(Buffer.from(file.bytes));
  if (info.ok === false) return { status: 400, message: info.why };
  const list = (bag.assets[slug] ??= []);
  if (list.length >= MAX_ASSETS) return { status: 400, message: project === 'SITE' ? `A site can hold ${MAX_ASSETS} images; remove one first` : `This project holds ${MAX_ASSETS} images. Remove one first.` };
  const highest = Math.max(bag.assetSeq[slug] ?? 0, 0, ...list.map((a) => Number(/^photo(\d+)$/.exec(a.key)?.[1] ?? 0)));
  const key = meta.kind === 'logo' && !list.some((a) => a.key === 'logo') ? 'logo' : `photo${highest + 1}`;
  if (key !== 'logo') bag.assetSeq[slug] = highest + 1;
  const name = file.name.replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ').replace(/[^\p{L}\p{N} .,'&()]/gu, '').trim().slice(0, 120);
  const asset: SiteAsset = {
    key, kind: meta.kind, file: `${key}.${info.ext}`, label: (meta.label.trim().slice(0, 120) || name) || key, alt: meta.alt.trim().slice(0, 300),
    ...(info.width ? { width: info.width } : {}), ...(info.height ? { height: info.height } : {}),
  };
  bag.uploads[`${slug}/${key}`] = { mime: MIME[info.ext], bytes: file.bytes };
  list.push(asset);
  return viewOf(slug, asset);
}

export function patchAsset(bag: Bag, slug: string, key: string, body: { label?: string; alt?: string; kind?: 'logo' | 'photo' }): AssetView | Refusal {
  const list = bag.assets[slug] ?? [];
  const i = list.findIndex((a) => a.key === key);
  if (i < 0) return { status: 404, message: 'No such image' };
  if (body.kind !== undefined && body.kind !== 'logo' && body.kind !== 'photo') return { status: 400, message: 'An image is a logo or a photo' };
  list[i] = {
    ...list[i],
    ...(typeof body.label === 'string' ? { label: body.label.trim().slice(0, 120) } : {}),
    ...(typeof body.alt === 'string' ? { alt: body.alt.trim().slice(0, 300) } : {}),
    ...(body.kind ? { kind: body.kind } : {}),
  };
  return viewOf(slug, list[i]);
}

/** `blocked`: why the image can't go (the page or the logo that shows it), or null. */
export function removeAsset(bag: Bag, slug: string, key: string, blocked: (a: SiteAsset) => string | null): { ok: true } | Refusal {
  const a = (bag.assets[slug] ?? []).find((x) => x.key === key);
  if (!a) return { status: 404, message: 'No such image' };
  const why = blocked(a);
  if (why) return { status: 409, message: why };
  bag.assets[slug] = bag.assets[slug].filter((x) => x.key !== key);
  delete bag.uploads[`${slug}/${key}`];
  return { ok: true };
}

/** A change's keys: none, or at most six, each an image of the project (else 422). */
export function parseKeys(bag: Bag, slug: string, raw: unknown): string[] | Refusal {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.some((k) => typeof k !== 'string')) return { status: 400, message: 'assets is a list of image keys' };
  const keys = [...new Set(raw as string[])];
  if (keys.length > MAX_CHANGE_ASSETS) return { status: 400, message: `Attach at most ${MAX_CHANGE_ASSETS} images to one change.` };
  const have = new Set((bag.assets[slug] ?? []).map((a) => a.key));
  return keys.some((k) => !have.has(k)) ? { status: 422, message: ASSET_GONE } : keys;
}

/** A job's attachments as its view lists them: an image removed since reads "Removed image", with no url. */
export function forJob(bag: Bag, slug: string, keys: string[]): ChangeAsset[] {
  const list = bag.assets[slug] ?? [];
  return keys.map((key) => {
    const a = list.find((x) => x.key === key);
    return a ? { key, label: a.label || key, url: urlOf(slug, key) } : { key, label: REMOVED_IMAGE };
  });
}

export const isRefusal = (x: unknown): x is Refusal => !!x && typeof x === 'object' && 'status' in x && 'message' in x;
