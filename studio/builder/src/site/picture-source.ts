/**
 * A 3D parallax site's prepared photos, `scene:<key>`: a photo (an Unsplash id the Plan looked at, or one of the person's
 * uploads) made by the picture studio into its subject, its background and its depth planes, in
 * site-specs/<slug>/pictures/<key>/, listed in site-specs/<slug>/pictures.json.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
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
/** The picture process (picture-job.ts): one for this process's life, started on first use or by `warmPictures`. */
let job: { child: ChildProcess; waiting: Map<number, { resolve: () => void; reject: (e: Error) => void }>; next: number } | null = null;
function pictureProcess() {
  if (job && job.child.exitCode === null && !job.child.killed) return job;
  const child = spawn(process.execPath, [path.join(import.meta.dirname, 'picture-job.ts')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const mine = { child, waiting: new Map<number, { resolve: () => void; reject: (e: Error) => void }>(), next: 1 };
  createInterface({ input: child.stdout! }).on('line', (line) => {
    let r: { id: number; ok: boolean; error?: string };
    try { r = JSON.parse(line); } catch { return; }
    const w = mine.waiting.get(r.id);
    mine.waiting.delete(r.id);
    if (r.ok) w?.resolve(); else w?.reject(new Error(r.error ?? 'the picture failed'));
  });
  child.on('exit', (code) => { for (const w of mine.waiting.values()) w.reject(new Error(`the picture process ended (${code})`)); mine.waiting.clear(); });
  // it never keeps the Plan alive
  child.unref();
  (child.stdout as unknown as { unref?: () => void }).unref?.();
  (child.stdin as unknown as { unref?: () => void }).unref?.();
  job = mine;
  return mine;
}
function pictureJob(ask: { warm?: boolean; input?: string; dir?: string; width?: number }): Promise<void> {
  const p = pictureProcess();
  const id = p.next++;
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { p.waiting.delete(id); reject(new Error('the picture took over 5 minutes')); }, 5 * 60_000);
    timer.unref();
    p.waiting.set(id, { resolve: () => { clearTimeout(timer); resolve(); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    p.child.stdin!.write(`${JSON.stringify({ id, ...ask })}\n`);
  });
}
/** A depth site's Plan starts the picture process as it begins: its models load while the design is made, not while a page planner waits. */
export function warmPictures() { void pictureJob({ warm: true }).catch(() => undefined); }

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
  await pictureJob({ input: src, dir, width: 2000 });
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
