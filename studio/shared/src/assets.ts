/**
 * A project's images, for apps and websites alike (spec §11.7, item 3): what the API stores and shows, the limits, and the three
 * rules the API, the builder and the page writers share: which `/media/<file>` a text names, which attached images the change
 * agent is shown, and how the change task says what was attached. Pure functions, so the API's in-use check, the builder's
 * acceptance check and its vision cap answer from one place.
 */
import { z } from 'zod';
import { imageInfo, type ImageInfo } from './image-info';
import { siteAssetSchema } from './site/brief';

/** A stored image and the API path of its bytes. */
export const assetViewSchema = siteAssetSchema.extend({ url: z.string() });
export type AssetView = z.infer<typeof assetViewSchema>;

export const MAX_ASSET_BYTES = 8 * 1024 * 1024;
/** Images a project holds. */
export const MAX_ASSETS = 60;
/** Keys one change request may carry. */
export const MAX_CHANGE_ASSETS = 6;
/** The attached images the change agent is shown, the largest it is shown, and the most pixels it takes on a side (the model's API refuses more). */
export const MAX_VISION_IMAGES = 4;
export const MAX_VISION_BYTES = 3.75 * 1024 * 1024;
export const MAX_VISION_SIDE = 8000;

/** The 422 sentence: a key of a change request is not an image of the project (removed in another tab, say). */
export const ASSET_GONE = 'One of the images is gone. Attach it again.';
/** What a change's attachment reads once its image has been removed. */
export const REMOVED_IMAGE = 'Removed image';
/** The 400 sentence for more keys than one change takes; the composer refuses the extra chip with it before anything is sent. */
export const TOO_MANY_ASSETS = `Attach at most ${MAX_CHANGE_ASSETS} images to one change.`;
/** The 409 sentence for an image attached to a change that is still waiting or running: it is not in the manifest yet, and will be. */
export const ASSET_PENDING = 'That image is part of a change that is still being made. Wait for it to finish.';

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
 * Which attached images the change agent sees: PNG, JPEG, WebP or GIF up to 3.75 MB and 8000 px on a side (an image whose size the header did
 * not give is still shown), in the order attached, at most four. An AVIF, an SVG, a larger file and every one after the fourth are named in
 * the task and not shown (the model's API takes no AVIF or SVG and refuses a side over 8000 px, which would fail the whole change; each
 * picture costs about 1.6k input tokens).
 */
export function visionPicks<T extends Pick<ChangeContextAsset, 'url' | 'bytes' | 'width' | 'height'>>(list: T[]): { shown: (T & { mediaType: VisionType })[]; named: T[] } {
  const shown: (T & { mediaType: VisionType })[] = [];
  const named: T[] = [];
  for (const a of list) {
    const type = VISION_TYPES[/\.([A-Za-z0-9]+)$/.exec(a.url)?.[1]?.toLowerCase() as keyof typeof VISION_TYPES];
    const fits = (a.width ?? 0) <= MAX_VISION_SIDE && (a.height ?? 0) <= MAX_VISION_SIDE;
    if (type && fits && a.bytes > 0 && a.bytes <= MAX_VISION_BYTES && shown.length < MAX_VISION_IMAGES) shown.push({ ...a, mediaType: type });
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

/* ---------- what the API and the mock both decide about an upload and a request, from one place ---------- */

/** A refusal: the status the API answers with, and its sentence. */
export type AssetRefusal = { status: 400 | 404 | 409 | 422; message: string };
export const isAssetRefusal = (x: unknown): x is AssetRefusal => !!x && typeof x === 'object' && 'status' in x && 'message' in x;
type ProjectKind = 'APP' | 'SITE';

/** What an upload is made as: a website's first logo may be a logo; an app has photos only (its `logo` key could come back and leave a stale file in `public/media`). */
export const assetKindOf = (asked: unknown, project: ProjectKind): 'logo' | 'photo' => (project === 'SITE' && asked === 'logo' ? 'logo' : 'photo');

/**
 * Whether a file may be added to a project that holds `count` images: not empty, within 8 MB, an image by its bytes (`imageInfo`), and
 * room for one more. The refusal, or what the bytes are.
 */
export function checkUpload(file: { size: number; buffer?: Buffer } | undefined, count: number, project: ProjectKind): { info: Extract<ImageInfo, { ok: true }> } | AssetRefusal {
  if (!file?.buffer?.length) return { status: 400, message: 'Choose an image to upload' };
  if (file.size > MAX_ASSET_BYTES) return { status: 400, message: 'That image is over 8 MB' };
  const info = imageInfo(file.buffer);
  if (info.ok === false) return { status: 400, message: info.why };
  if (count >= MAX_ASSETS) return { status: 400, message: project === 'SITE' ? `A site can hold ${MAX_ASSETS} images; remove one first` : `This project holds ${MAX_ASSETS} images. Remove one first.` };
  return { info };
}

/**
 * The key a new image gets: `logo` (the first logo), else `photo<N>`, N one more than the highest ever issued (`seen`, kept beside the list: a
 * removed image's number is never handed out again). `seen` is what to keep after it.
 */
export function issueKey(existing: string[], seen: number, kind: 'logo' | 'photo'): { key: string; seen: number } {
  if (kind === 'logo' && !existing.includes('logo')) return { key: 'logo', seen };
  const highest = Math.max(seen, 0, ...existing.map((k) => Number(/^photo(\d+)$/.exec(k)?.[1] ?? 0)));
  return { key: `photo${highest + 1}`, seen: highest + 1 };
}

/** An image's label: the person's own words, else the file's name made readable, else its key. */
export function assetLabel(own: unknown, fileName: unknown, key: string): string {
  const name = String(fileName ?? '').replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ').replace(/[^\p{L}\p{N} .,'&()]/gu, '').trim().slice(0, 120);
  return (typeof own === 'string' && own.trim() ? own.trim().slice(0, 120) : name) || key;
}

/** The keys a change request names (`raw`), checked against the project's (`have`): none, or at most six of its images, each once; the refusal otherwise (a key that is not one is the 422). */
export function checkChangeKeys(raw: unknown, have: string[]): string[] | AssetRefusal {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.some((k) => typeof k !== 'string')) return { status: 400, message: 'assets is a list of image keys' };
  const keys = [...new Set(raw as string[])];
  if (keys.length > MAX_CHANGE_ASSETS) return { status: 400, message: TOO_MANY_ASSETS };
  return keys.some((k) => !have.includes(k)) ? { status: 422, message: ASSET_GONE } : keys;
}
