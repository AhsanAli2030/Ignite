/**
 * A 3D parallax site's prepared photos, `scene:<key>`: a photo (an Unsplash id the Plan looked at, or one of the person's
 * uploads) made by the picture studio into its subject, its background and its depth planes, in
 * site-specs/<slug>/pictures/<key>/, listed in site-specs/<slug>/pictures.json.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sitePictureSchema, type SiteAsset, type SitePicture } from 'studio-shared';
import { z } from 'zod';
import { specDir, writeAtomic } from './common.ts';

export const picturesDir = (slug: string) => path.join(specDir(slug), 'pictures');
const picturesFile = (slug: string) => path.join(specDir(slug), 'pictures.json');

export function readPictures(slug: string): SitePicture[] {
  try {
    return z.array(sitePictureSchema).parse(JSON.parse(readFileSync(picturesFile(slug), 'utf8')));
  } catch {
    return [];
  }
}

export function writePictures(slug: string, list: SitePicture[]) {
  writeAtomic(picturesFile(slug), JSON.stringify(list, null, 2));
}

export function dropPicture(slug: string, key: string) {
  writePictures(slug, readPictures(slug).filter((p) => p.key !== key));
  rmSync(path.join(picturesDir(slug), key), { recursive: true, force: true });
}

/**
 * Prepares a photo as `scene:<key>`: `source` is `unsplash:<id>` or `asset:<key>` (one of the person's photos). Returns
 * its record, what keeps its cut-out from standing in front (nothing when it can), and the sheet the Plan looks at.
 */
export async function preparePictureFor(slug: string, key: string, source: string, alt: string, assets: SiteAsset[]): Promise<{ picture: SitePicture; problems: string[]; sheet: Buffer }> {
  // the models and the image library load only when a photo is really prepared, never for a check or a build
  const { cutoutProblems, readPhoto } = await import('./picture-studio.ts');
  let input: Buffer;
  if (source.startsWith('asset:')) {
    const a = assets.find((x) => `asset:${x.key}` === source && x.kind === 'photo');
    if (!a) throw new Error(`${source} isn't one of the person's photos`);
    const file = path.join(specDir(slug), 'assets', a.file);
    if (!existsSync(file)) throw new Error(`${source}'s file is missing`);
    input = readFileSync(file);
  } else if (source.startsWith('unsplash:')) input = await readPhoto(source);
  else throw new Error('the photo is unsplash:<id> or asset:<key>');
  const dir = path.join(picturesDir(slug), key);
  rmSync(dir, { recursive: true, force: true });
  // in a process of its own (picture-job.ts): the models hold the process they run in, and every planner beside them waited
  mkdirSync(dir, { recursive: true });
  const src = path.join(dir, 'picture.source');
  writeFileSync(src, input);
  await new Promise<void>((resolve, reject) => execFile(process.execPath, [path.join(import.meta.dirname, 'picture-job.ts'), src, dir, '2000'], { maxBuffer: 8 << 20, timeout: 10 * 60_000 }, (e, _out, err) => (e ? reject(new Error(`${e.message.split('\n')[0]} ${String(err).trim().split('\n').slice(-2).join(' ')}`.slice(0, 300))) : resolve())));
  rmSync(src, { force: true });
  const meta = JSON.parse(readFileSync(path.join(dir, 'picture.meta.json'), 'utf8')) as Awaited<ReturnType<typeof import('./picture-studio.ts').preparePicture>>;
  const sheet = readFileSync(path.join(dir, 'picture.sheet.png'));
  rmSync(path.join(dir, 'picture.meta.json'), { force: true });
  rmSync(path.join(dir, 'picture.sheet.png'), { force: true });
  const problems = cutoutProblems(meta);
  const picture: SitePicture = sitePictureSchema.parse({ key, source, alt, ...meta, cutout: problems.length === 0, files: meta.files });
  writePictures(slug, [...readPictures(slug).filter((p) => p.key !== key), picture]);
  return { picture, problems, sheet };
}
