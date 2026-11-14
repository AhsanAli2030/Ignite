/**
 * Clips for cinematic sites (a brief with `cinematic`): found on Pixabay (or Pexels, for a key issued before it paused
 * new ones), or the person's own upload, then made into the files a page plays, once, with ffmpeg. Nothing is linked
 * from another server: every site carries its own clips.
 *
 *   searchClips(query)             → candidates the Plan agent looks at (their first frames), ids like "pixabay:123"
 *   prepareVideo(slug, key, from)  → site-specs/<slug>/videos/<key>/{clip.mp4, mobile.mp4, scrub.mp4?, poster.jpg}
 *                                    and its entry in site-specs/<slug>/videos.json
 *
 * Downloads are cached in studio-data/video-cache/<provider>-<id>/, and searches for 24 hours (Pixabay asks for both).
 *
 *   bun studio/builder/src/site/video-source.ts --sample <dir>   the kit's own sample clip, drawn by ffmpeg
 *   bun studio/builder/src/site/video-source.ts --search "<query>"   what a search finds, to try a key
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { siteVideoSchema, type SiteVideo } from 'studio-shared';
import { z } from 'zod';
import { ROOT, specDir, writeAtomic } from './common.ts';

const run = promisify(execFile);

/** Long enough to loop without the seam showing, short enough to stay small. */
const LOOP_SECONDS = 12;
/** A clip the scroll plays: every frame a keyframe, so it is heavy. */
const SCRUB_SECONDS = 8;
/** Over this, the clip is made again, softer. */
const CLIP_BUDGET = 4.5 * 1024 * 1024;
/** Pixabay asks for search results to be cached for 24 hours. */
const SEARCH_TTL = 24 * 3600_000;

type Provider = 'pixabay' | 'pexels';
/** Which stock library is searched: Pixabay when it has a key, else Pexels, else none (the plan uses photographs). */
export const videoProvider = (): Provider | null => (process.env.PIXABAY_API_KEY ? 'pixabay' : process.env.PEXELS_API_KEY ? 'pexels' : null);
export const videoSearchOn = () => videoProvider() !== null;
const NAME: Record<Provider, string> = { pixabay: 'Pixabay', pexels: 'Pexels' };

const cacheDir = () => path.join(ROOT, 'studio-data', 'video-cache');
export const videosDir = (slug: string) => path.join(specDir(slug), 'videos');
const videosFile = (slug: string) => path.join(specDir(slug), 'videos.json');

/** One clip found: its id is "<provider>:<number>". `file`: the MP4 to start from. */
export type Candidate = { id: string; width: number; height: number; duration: number; poster: string; by: string; alt: string; file: string };

async function getJson(url: string, init: RequestInit, who: string): Promise<unknown> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  if (r.status === 429) throw new Error(`${who} says too many searches: wait a minute`);
  if (!r.ok) throw new Error(`${who} said ${r.status}`);
  return r.json();
}

/** A search, kept for a day: the same words in another plan cost nothing, and the providers ask for it. */
function cachedSearch(key: string): Candidate[] | null {
  const f = path.join(cacheDir(), 'searches', `${createHash('sha1').update(key).digest('hex').slice(0, 20)}.json`);
  try {
    if (Date.now() - statSync(f).mtimeMs < SEARCH_TTL) return JSON.parse(readFileSync(f, 'utf8'));
  } catch { /* not cached */ }
  return null;
}
const saveSearch = (key: string, list: Candidate[]) => writeAtomic(path.join(cacheDir(), 'searches', `${createHash('sha1').update(key).digest('hex').slice(0, 20)}.json`), JSON.stringify(list));

/* ---------- Pixabay ---------- */

const pixabaySize = z.object({ url: z.string().default(''), width: z.number().default(0), height: z.number().default(0), thumbnail: z.string().optional() }).partial();
const pixabayHit = z.object({
  id: z.number(), duration: z.number().default(0), tags: z.string().default(''), user: z.string().default(''),
  videos: z.object({ large: pixabaySize.optional(), medium: pixabaySize.optional(), small: pixabaySize.optional(), tiny: pixabaySize.optional() }),
});
type PixabayHit = z.infer<typeof pixabayHit>;

function pixabayCandidate(h: PixabayHit): Candidate | null {
  const sizes = [h.videos.large, h.videos.medium, h.videos.small].filter((v): v is NonNullable<typeof v> => !!v?.url && !!v.width && !!v.height);
  // the sharpest no wider than 1920: 4K only costs download time
  const best = sizes.filter((v) => Math.max(v.width!, v.height!) <= 1920).sort((a, b) => b.width! - a.width!)[0] ?? sizes.sort((a, b) => a.width! - b.width!)[0];
  if (!best) return null;
  const poster = h.videos.medium?.thumbnail || h.videos.large?.thumbnail || h.videos.small?.thumbnail || '';
  const alt = h.tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 4).join(', ');
  return { id: `pixabay:${h.id}`, width: best.width!, height: best.height!, duration: h.duration, poster, by: h.user, alt: alt ? alt[0].toUpperCase() + alt.slice(1) : '', file: best.url! };
}

async function pixabay(params: Record<string, string>): Promise<PixabayHit[]> {
  const q = new URLSearchParams({ key: process.env.PIXABAY_API_KEY ?? '', safesearch: 'true', ...params });
  const data = z.object({ hits: z.array(z.unknown()) }).parse(await getJson(`https://pixabay.com/api/videos/?${q}`, {}, 'Pixabay'));
  return data.hits.flatMap((h) => { const p = pixabayHit.safeParse(h); return p.success ? [p.data] : []; });
}

async function searchPixabay(query: string, orientation: 'landscape' | 'portrait', count: number): Promise<Candidate[]> {
  const hits = await pixabay({ q: query.slice(0, 100), video_type: 'film', per_page: '40' });
  return hits.map(pixabayCandidate).filter((c): c is Candidate => !!c && c.duration >= 5 && (orientation === 'landscape' ? c.width >= c.height : c.height > c.width)).slice(0, count);
}

/* ---------- Pexels (a key issued before it paused new ones) ---------- */

const pexelsFile = z.object({ file_type: z.string(), width: z.number().nullable(), height: z.number().nullable(), link: z.string() });
const pexelsVideo = z.object({
  id: z.number(), width: z.number(), height: z.number(), duration: z.number(), image: z.string(), url: z.string(),
  user: z.object({ name: z.string() }).partial().optional(),
  video_files: z.array(pexelsFile),
});
type PexelsVideo = z.infer<typeof pexelsVideo>;

function pexelsCandidate(v: PexelsVideo): Candidate | null {
  const mp4 = v.video_files.filter((f) => f.file_type === 'video/mp4' && f.width && f.height);
  const best = mp4.filter((f) => Math.max(f.width!, f.height!) <= 1920).sort((a, b) => b.width! - a.width!)[0] ?? mp4.sort((a, b) => a.width! - b.width!)[0];
  if (!best) return null;
  // the slug in a Pexels address is its title: "woman-surfing-on-a-wave-1234567"
  const alt = decodeURIComponent(v.url.split('/').filter(Boolean).pop() ?? '').replace(/-?\d+$/, '').replace(/-/g, ' ').trim();
  return { id: `pexels:${v.id}`, width: v.width, height: v.height, duration: v.duration, poster: v.image, by: v.user?.name ?? '', alt: alt ? alt[0].toUpperCase() + alt.slice(1) : '', file: best.link };
}

async function searchPexels(query: string, orientation: 'landscape' | 'portrait', count: number): Promise<Candidate[]> {
  const q = new URLSearchParams({ query, per_page: String(Math.min(30, count * 2)), orientation, size: 'medium' });
  const data = z.object({ videos: z.array(pexelsVideo) }).parse(await getJson(`https://api.pexels.com/videos/search?${q}`, { headers: { Authorization: process.env.PEXELS_API_KEY ?? '' } }, 'Pexels'));
  return data.videos.filter((v) => v.duration >= 5).map(pexelsCandidate).filter((c): c is Candidate => !!c).slice(0, count);
}

/* ---------- either ---------- */

/** Clips for a query, long enough to loop, landscape unless asked. */
export async function searchClips(query: string, opts: { orientation?: 'landscape' | 'portrait'; count?: number } = {}): Promise<Candidate[]> {
  const provider = videoProvider();
  if (!provider) throw new Error('Video search needs PIXABAY_API_KEY in studio/api/.env (free with a Pixabay account: pixabay.com/api/docs)');
  const orientation = opts.orientation ?? 'landscape';
  const count = opts.count ?? 8;
  const key = JSON.stringify([provider, query.trim().toLowerCase(), orientation, count]);
  const hit = cachedSearch(key);
  if (hit) return hit;
  const list = provider === 'pixabay' ? await searchPixabay(query, orientation, count) : await searchPexels(query, orientation, count);
  saveSearch(key, list);
  return list;
}

/** A clip's source file, downloaded once. `found`: the candidate as the search returned it. */
async function stockSource(found: Candidate): Promise<{ file: string; credit: string; alt: string }> {
  const [provider, id] = found.id.split(':') as [Provider, string];
  if (!(provider in NAME) || !/^\d+$/.test(id)) throw new Error(`"${found.id}" isn't a clip id`);
  const dir = path.join(cacheDir(), `${provider}-${id}`);
  const file = path.join(dir, 'source.mp4');
  const meta = path.join(dir, 'meta.json');
  if (existsSync(file) && existsSync(meta)) return JSON.parse(readFileSync(meta, 'utf8'));
  mkdirSync(dir, { recursive: true });
  const r = await fetch(found.file, { signal: AbortSignal.timeout(180_000) });
  if (!r.ok || !r.body) throw new Error(`Downloading ${found.id} failed (${r.status})`);
  await pipeline(Readable.fromWeb(r.body as never), createWriteStream(`${file}.part`));
  renameSync(`${file}.part`, file);
  const out = { file, credit: found.by ? `Video by ${found.by} on ${NAME[provider]}` : `Video from ${NAME[provider]}`, alt: found.alt };
  writeAtomic(meta, JSON.stringify(out));
  return out;
}

/* ---------- ffmpeg ---------- */

async function probe(file: string): Promise<{ width: number; height: number; duration: number }> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file]);
  const j = JSON.parse(stdout) as { streams?: { width?: number; height?: number }[]; format?: { duration?: string } };
  const s = j.streams?.[0];
  if (!s?.width || !s.height) throw new Error('It has no picture');
  return { width: s.width, height: s.height, duration: Number(j.format?.duration ?? 0) };
}

const ff = (args: string[]) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout: 300_000, maxBuffer: 8 * 1024 * 1024 });

/** Scales so the longer side is at most `long` px, keeping even sizes. */
const fit = (long: number, landscape: boolean) => (landscape ? `scale='min(${long},iw)':-2` : `scale=-2:'min(${long},ih)'`);

/**
 * The files a page plays: a muted H.264 loop that starts fast, a smaller one for phones, a poster, and (for the scroll)
 * one with every frame a keyframe. Starts a second in, where a clip has usually settled.
 */
export async function encode(source: string, out: string, opts: { scrub?: boolean } = {}): Promise<{ width: number; height: number; duration: number; files: SiteVideo['files'] }> {
  const info = await probe(source);
  const landscape = info.width >= info.height;
  const start = info.duration > LOOP_SECONDS + 2 ? 1 : 0;
  const length = Math.max(1, Math.min(LOOP_SECONDS, info.duration - start));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const h264 = (crf: number) => ['-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart'];
  const clip = async (crf: number) => ff(['-ss', String(start), '-t', String(length), '-i', source, '-an', '-vf', `${fit(1920, landscape)},fps=30`, ...h264(crf), path.join(out, 'clip.mp4')]);
  await clip(25);
  if (statSync(path.join(out, 'clip.mp4')).size > CLIP_BUDGET) await clip(30);
  await ff(['-ss', String(start), '-t', String(length), '-i', source, '-an', '-vf', `${fit(960, landscape)},fps=30`, ...h264(29), path.join(out, 'mobile.mp4')]);
  await ff(['-ss', String(start + 0.2), '-i', source, '-frames:v', '1', '-vf', fit(1920, landscape), '-q:v', '3', path.join(out, 'poster.jpg')]);
  const files: SiteVideo['files'] = { mp4: 'clip.mp4', mobile: 'mobile.mp4', poster: 'poster.jpg' };
  if (opts.scrub) {
    await ff(['-ss', String(start), '-t', String(Math.min(SCRUB_SECONDS, length)), '-i', source, '-an', '-vf', `${fit(1280, landscape)},fps=24`, ...h264(27), '-x264-params', 'keyint=1:min-keyint=1:scenecut=0', path.join(out, 'scrub.mp4')]);
    files.scrub = 'scrub.mp4';
  }
  const made = await probe(path.join(out, 'clip.mp4'));
  return { width: made.width, height: made.height, duration: Math.round(made.duration * 10) / 10, files };
}

/* ---------- a site's clips ---------- */

export function readVideos(slug: string): SiteVideo[] {
  try {
    return z.array(siteVideoSchema).parse(JSON.parse(readFileSync(videosFile(slug), 'utf8')));
  } catch {
    return [];
  }
}

function saveVideo(slug: string, video: SiteVideo) {
  const all = readVideos(slug).filter((v) => v.key !== video.key);
  writeAtomic(videosFile(slug), JSON.stringify([...all, video], null, 2));
}

/** The clips a cinematic site's checker knows; undefined on any other site, which then has no cinematic pieces. */
export const clipKeys = (slug: string, brief: { cinematic?: boolean }) => (brief.cinematic ? readVideos(slug).map((v) => v.key) : undefined);

export function dropVideo(slug: string, key: string) {
  writeAtomic(videosFile(slug), JSON.stringify(readVideos(slug).filter((v) => v.key !== key), null, 2));
  rmSync(path.join(videosDir(slug), key), { recursive: true, force: true });
}

/** A clip chosen for this site, made ready under `key`. `from`: a clip a search found, or a file (the person's upload). */
export async function prepareVideo(slug: string, key: string, from: { stock: Candidate } | { file: string; alt?: string }, opts: { scrub?: boolean; alt?: string } = {}): Promise<SiteVideo> {
  const src = 'stock' in from ? await stockSource(from.stock) : { file: from.file, credit: '', alt: from.alt ?? '' };
  const made = await encode(src.file, path.join(videosDir(slug), key), opts);
  const video = siteVideoSchema.parse({ key, source: 'stock' in from ? from.stock.id : 'upload', alt: opts.alt || src.alt, credit: src.credit, ...made });
  saveVideo(slug, video);
  return video;
}

/* ---------- the kit's sample ---------- */

/** Drawn by ffmpeg, so the kit's gallery has a clip with no download and no licence. */
async function sample(dir: string) {
  // outside `dir`, which encode() empties first
  const tmp = path.join(mkdtempSync(path.join(tmpdir(), 'kit-sample-')), 'source.mp4');
  await ff(['-f', 'lavfi', '-i', 'gradients=s=1280x720:c0=0x1d3b53:c1=0xd9825b:c2=0x2f6f6a:c3=0xe8d5b5:n=4:speed=0.012:d=10:r=30', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', tmp]);
  const made = await encode(tmp, dir, { scrub: true });
  rmSync(tmp, { force: true });
  process.stdout.write(`${JSON.stringify(made)}\n`);
}

if (import.meta.main) {
  const i = process.argv.indexOf('--sample');
  if (i > -1) await sample(path.resolve(process.argv[i + 1]));
  const q = process.argv.indexOf('--search');
  if (q > -1) {
    console.log(`searching ${videoProvider() ?? 'nothing (no key)'} for "${process.argv[q + 1]}"`);
    for (const c of await searchClips(process.argv[q + 1], { count: 6 })) console.log(`${c.id}  ${Math.round(c.duration)} s  ${c.width}×${c.height}  ${c.alt}\n    poster ${c.poster || '(none)'}`);
  }
}
