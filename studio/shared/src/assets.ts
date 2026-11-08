/**
 * A project's images, for apps and websites alike (spec §11.7, item 3): what the API stores and shows, the limits, and the three
 * rules the API, the builder and the page writers share: which `/media/<file>` a text names, which attached images the change
 * agent is shown, and how the change task says what was attached. Pure functions, so the API's in-use check, the builder's
 * acceptance check and its vision cap answer from one place.
 */
import { z } from 'zod';
import { siteAssetSchema } from './site/brief';

/** A stored image and the API path of its bytes. */
export const assetViewSchema = siteAssetSchema.extend({ url: z.string() });
export type AssetView = z.infer<typeof assetViewSchema>;

export const MAX_ASSET_BYTES = 8 * 1024 * 1024;
/** Images a project holds. */
export const MAX_ASSETS = 60;
/** Keys one change request may carry. */
export const MAX_CHANGE_ASSETS = 6;
/** The attached images the change agent is shown, and the largest it is shown. */
export const MAX_VISION_IMAGES = 4;
export const MAX_VISION_BYTES = 3.75 * 1024 * 1024;

/** The 422 sentence: a key of a change request is not an image of the project (removed in another tab, say). */
export const ASSET_GONE = 'One of the images is gone. Attach it again.';
/** What a change's attachment reads once its image has been removed. */
export const REMOVED_IMAGE = 'Removed image';

/** An attachment of a change job, as the job view lists it: `url` is absent once the image is removed. */
export type ChangeAsset = { key: string; label: string; url?: string };

/** One line of a change's `assets.json`: what its runner needs to name, show and check an attached image (`abs`: its file in the store). */
export const changeContextAssetSchema = z.object({
  key: z.string(), url: z.string().startsWith('/media/'), label: z.string(), alt: z.string().default(''),
  width: z.number().optional(), height: z.number().optional(), abs: z.string(), bytes: z.number(),
});
export type ChangeContextAsset = z.infer<typeof changeContextAssetSchema>;

/** The path an app's page uses for an upload: the file is in the app's `public/media`. */
export const mediaUrl = (file: string) => `/media/${file}`;

/** The files a text names as `/media/<file>` (a path of the app itself, not the middle of a URL), each once. */
export function mediaRefs(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?<![\w.:/-])\/media\/([\w][\w.-]*\.[A-Za-z0-9]+)/g)) out.add(m[1]);
  return [...out];
}

/** The pictures a change agent can be shown: by the file's extension, the type its message names. */
export const VISION_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' } as const;
export type VisionType = (typeof VISION_TYPES)[keyof typeof VISION_TYPES];

/**
 * Which attached images the change agent sees: PNG, JPEG, WebP or GIF up to 3.75 MB, in the order attached, at most four. An AVIF, an SVG,
 * a larger file and every one after the fourth are named in the task and not shown (the model's API takes no AVIF or SVG, and each
 * picture costs about 1.6k input tokens).
 */
export function visionPicks<T extends Pick<ChangeContextAsset, 'url' | 'bytes'>>(list: T[]): { shown: (T & { mediaType: VisionType })[]; named: T[] } {
  const shown: (T & { mediaType: VisionType })[] = [];
  const named: T[] = [];
  for (const a of list) {
    const type = VISION_TYPES[/\.([A-Za-z0-9]+)$/.exec(a.url)?.[1]?.toLowerCase() as keyof typeof VISION_TYPES];
    if (type && a.bytes > 0 && a.bytes <= MAX_VISION_BYTES && shown.length < MAX_VISION_IMAGES) shown.push({ ...a, mediaType: type });
    else named.push(a);
  }
  return { shown, named };
}

/** The change task's section about what the person attached: each image's label, size and the path to use it by. `shown`: the keys the agent is shown. */
export function attachmentsNote(list: ChangeContextAsset[], shown: string[] = []): string {
  if (!list.length) return '';
  const lines = list.map((a) => {
    const size = a.width && a.height ? ` · ${a.width}×${a.height}` : '';
    const alt = a.alt ? ` · ${a.alt}` : '';
    return `- ${a.key} · ‘${a.label}’${size}${alt} → use as ${a.url}${shown.includes(a.key) ? ` (shown to you above, as image ${shown.indexOf(a.key) + 1})` : ' (not shown to you)'}`;
  });
  return [
    'Images the person attached:',
    ...lines,
    'They are already in the app. Put each where the person asks, by exactly the path after "use as" (the `image` of a card, a hero, a gallery…); no other /media/ path exists, so never invent one.',
  ].join('\n');
}
