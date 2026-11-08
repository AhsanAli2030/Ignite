/**
 * The images a person gave an app (spec §11.7, item 3), as the page writers meet them: the project's uploads (the API's store,
 * `studio-data/assets/<slug>/index.json`), the images attached to one change (`--assets`: the job's `assets.json`), which of those
 * the change agent is shown, and the rule that a page names only images that exist. The decisions are studio-shared's
 * (`visionPicks`, `mediaRefs`), so the API and the builder agree.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { changeContextAssetSchema, mediaRefs, mediaUrl, siteAssetSchema, visionPicks, type ChangeContextAsset, type SiteAsset } from 'studio-shared';
import { z } from 'zod';
import type { Agent } from './agent.ts';
import { log } from './events.ts';

const readList = <T>(file: string, schema: z.ZodType<T>): T[] => {
  try {
    const parsed = z.array(schema).safeParse(JSON.parse(readFileSync(file, 'utf8')));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
};

/** Every image of the app, as the API keeps them: what a page may name as `/media/<file>`. */
export const appUploads = (root: string, slug: string): SiteAsset[] => readList(path.join(root, 'studio-data', 'assets', slug, 'index.json'), siteAssetSchema);

/** The files of the app's uploads: the only `/media/<file>` a page may name (a build's pages and a change's alike). */
export const uploadedFiles = (root: string, slug: string): Set<string> => new Set(appUploads(root, slug).map((u) => path.basename(u.file)));

/** The images attached to this change (`--assets <file>`), in the order attached; none when there is no file or it does not read. */
export const readAttached = (file: string | undefined): ChangeContextAsset[] => (file ? readList(file, changeContextAssetSchema) : []);

/**
 * The pictures the change agent is shown (at most four, PNG, JPEG, WebP or GIF up to 3.75 MB: `visionPicks`) as base64, and the keys
 * of those that were read. One whose file cannot be read is named in the task and not shown, as the ones that are too big are.
 */
export function shownImages(list: ChangeContextAsset[]): { images: NonNullable<Agent['images']>; keys: string[] } {
  const images: NonNullable<Agent['images']> = [];
  const keys: string[] = [];
  for (const a of visionPicks(list).shown) {
    try {
      images.push({ mediaType: a.mediaType, data: readFileSync(a.abs).toString('base64') });
      keys.push(a.key);
    } catch (e) {
      log(`attached image ${a.key} not shown: ${(e as Error).message}`);
    }
  }
  return { images, keys };
}

/**
 * The builder's rule for a piece (`where` names it: "pages/today"): every `/media/<file>` it names is an upload of the project, else the
 * reason for the writer or the fixer; null when it is. `files`: the files of the project's uploads.
 */
export function mediaProblem(where: string, json: unknown, files: ReadonlySet<string>): string | null {
  const missing = mediaRefs(JSON.stringify(json)).filter((f) => !files.has(f));
  if (!missing.length) return null;
  const have = [...files].map(mediaUrl).join(', ');
  return `${where}: uses ${missing.map(mediaUrl).join(', ')}, but no image like that was uploaded (the uploaded images are ${have || 'none'}); use one of those, or no picture`;
}

/** The same rule for a piece the builder holds (a page, a shared view, an area's header and footer, the 404 page); `files` null: the rule is not on. */
export const pieceMedia = (p: { kind: string; name: string; json: unknown }, files: ReadonlySet<string> | null): string | null =>
  files && mediaProblem(`${p.kind === 'page' ? 'pages' : p.kind}/${p.name}`, p.json, files);
