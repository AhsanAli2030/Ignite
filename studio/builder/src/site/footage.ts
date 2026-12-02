/**
 * The footage studio: stock clips made into a site's own film, with ffmpeg (and the picture studio's cut-out model for
 * where the subject is). What the best cinematic sites do by hand, done for every clip:
 *   - analyse: where it cuts, how bright and how busy each moment is, whether it flashes;
 *   - choose the best seconds: a stretch with no cut, steady motion and good light;
 *   - grade it in the site's look (warm, cool, teal-orange, bleach, noir, a duotone in its own colours), the same for
 *     every clip, so footage from different people reads as one film;
 *   - make it loop with no seam (its end crossfades into its start), find its subject, and reframe it upright for phones;
 *   - encode it small: AV1 first, H.264 for the rest, a phone file, an all-keyframe file and stills for the scroll, a
 *     strip of small frames for a pointer to scrub, a poster chosen from its frames, and a tiny blurred placeholder.
 * Grain and vignette are never baked in (they ruin compression): the page lays them on.
 *
 *   bun studio/builder/src/site/footage.ts <source.mp4> <outDir> [grade]     prepares one clip and its contact sheet
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type { SiteVideo } from 'studio-shared';

const run = promisify(execFile);
const ff = (args: string[], timeout = 600_000) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout, maxBuffer: 64 * 1024 * 1024 });

export type Grade = 'natural' | 'warm' | 'cool' | 'teal-orange' | 'bleach' | 'noir' | 'duotone';
export type Palette = { dark: string; light: string };

/* ---------- looking at a clip ---------- */

export interface Analysis {
  width: number;
  height: number;
  duration: number;
  fps: number;
  /** Seconds where the shot changes. */
  cuts: number[];
  /** Per sample (STEP seconds apart): mean brightness and change from the last, 0 to 1. */
  luma: number[];
  motion: number[];
  /** Hard flashes a second at the worst moment (more than 3 is a seizure risk: WCAG 2.3.1). */
  flashRate: number;
}

const STEP = 0.25;
const SW = 64;

async function probe(file: string): Promise<{ width: number; height: number; duration: number; fps: number }> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate:format=duration', '-of', 'json', file]);
  const j = JSON.parse(stdout) as { streams?: { width?: number; height?: number; r_frame_rate?: string }[]; format?: { duration?: string } };
  const s = j.streams?.[0];
  if (!s?.width || !s.height) throw new Error('It has no picture');
  const [a, b] = (s.r_frame_rate ?? '30/1').split('/').map(Number);
  return { width: s.width, height: s.height, duration: Number(j.format?.duration ?? 0), fps: b ? a / b : 30 };
}

/** Reads a clip four times a second, small and grey, and measures it. */
export async function analyse(file: string): Promise<Analysis> {
  const info = await probe(file);
  const sh = Math.max(2, Math.round((SW * info.height) / info.width / 2) * 2);
  const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `fps=${1 / STEP},scale=${SW}:${sh},format=gray`, '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, timeout: 300_000 });
  const px = SW * sh;
  const n = Math.floor(stdout.length / px);
  const luma: number[] = [];
  const motion: number[] = [];
  for (let f = 0; f < n; f++) {
    let sum = 0, diff = 0;
    for (let i = 0; i < px; i++) {
      const v = stdout[f * px + i];
      sum += v;
      if (f) diff += Math.abs(v - stdout[(f - 1) * px + i]);
    }
    luma.push(sum / px / 255);
    motion.push(f ? diff / px / 255 : 0);
  }
  // a cut: a change far above what the shot usually does
  const sorted = [...motion].sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const cuts: number[] = [];
  motion.forEach((m, i) => { if (m > Math.max(0.14, typical * 4)) cuts.push(Math.round(i * STEP * 100) / 100); });
  // flashes: brightness jumping up by a lot, counted per second
  let flashRate = 0;
  for (let i = 0; i < luma.length; i++) {
    let c = 0;
    for (let k = i; k < Math.min(luma.length - 1, i + 1 / STEP); k++) if (Math.abs(luma[k + 1] - luma[k]) > 0.2) c++;
    flashRate = Math.max(flashRate, c / 2);
  }
  return { ...info, cuts, luma, motion, flashRate };
}

/**
 * The best stretch to use: no cut inside it, the light neither black nor blown, moving steadily (a static shot is a
 * photo; a frantic one won't loop). `want` seconds when the clip allows, at least `least`.
 */
export function bestWindow(a: Analysis, want = 12, least = 5): { start: number; length: number; score: number } {
  const edges = [0, ...a.cuts, a.duration];
  let best = { start: 0, length: Math.min(want, a.duration), score: -Infinity };
  for (let k = 0; k + 1 < edges.length; k++) {
    // a little clear of each cut: the frames either side of one are often blurred
    const from = edges[k] + (k ? 0.3 : 0.2), to = edges[k + 1] - 0.3;
    const span = to - from;
    if (span < Math.min(least, a.duration - 0.6)) continue;
    const length = Math.min(want, span);
    for (let s = from; s + length <= to + 1e-6; s += 0.5) {
      const i0 = Math.floor(s / STEP), i1 = Math.max(i0 + 1, Math.floor((s + length) / STEP));
      const l = a.luma.slice(i0, i1), m = a.motion.slice(i0 + 1, i1);
      const mean = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);
      const lum = mean(l), mot = mean(m);
      const steady = 1 - Math.min(1, Math.sqrt(mean(m.map((x) => (x - mot) ** 2))) / Math.max(0.01, mot));
      const score = length / want * 2 - Math.abs(lum - 0.45) * 2 - Math.abs(Math.log((mot + 0.002) / 0.03)) * 0.5 + steady * 0.5;
      if (score > best.score) best = { start: Math.round(s * 100) / 100, length: Math.round(length * 100) / 100, score };
    }
  }
  return best;
}

/* ---------- grading ---------- */

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** The look, as an ffmpeg filter: applied to every clip, poster and still of a site alike. */
export function gradeFilter(grade: Grade, palette?: Palette): string {
  switch (grade) {
    case 'warm': return 'eq=contrast=1.06:saturation=1.05:gamma=1.02,colorbalance=rs=0.05:gs=0.01:bs=-0.05:rh=0.04:bh=-0.04';
    case 'cool': return 'eq=contrast=1.05:saturation=0.9,colorbalance=rs=-0.04:bs=0.06:rm=-0.02:bm=0.03';
    case 'teal-orange': return 'eq=contrast=1.1:saturation=1.08,colorbalance=rs=-0.07:gs=0.02:bs=0.09:rh=0.08:gh=0.02:bh=-0.08';
    case 'bleach': return 'eq=contrast=1.25:saturation=0.45:brightness=0.01';
    case 'noir': return 'hue=s=0,eq=contrast=1.18:gamma=1.04';
    case 'duotone': {
      // the picture's light, mapped from the palette's dark to its light: stock footage in the site's own colours
      const [d, l] = [hex(palette?.dark ?? '#16181d'), hex(palette?.light ?? '#efe8dc')];
      const c = (i: number) => `0/${d[i].toFixed(3)} 1/${l[i].toFixed(3)}`;
      return `hue=s=0,eq=contrast=1.12,curves=r='${c(0)}':g='${c(1)}':b='${c(2)}'`;
    }
    default: return 'eq=contrast=1.03:saturation=1.02';
  }
}

/* ---------- making the files ---------- */

/**
 * How fast clips are encoded (2026-12-01: a site's plan waits for its clips, and on a 2-core server three of them at `medium` with their AV1
 * copies took about ten minutes). `veryfast` is about five times quicker for a slightly larger file. The AV1 copies (smaller, played first where
 * a browser can) are made only on a machine with four or more cores; the H.264 files play everywhere. STUDIO_CLIP_PRESET and STUDIO_CLIP_AV1
 * (`on` | `off`) override both.
 */
const PRESET = process.env.STUDIO_CLIP_PRESET || 'veryfast';
const WITH_AV1 = process.env.STUDIO_CLIP_AV1 === 'on' || (process.env.STUDIO_CLIP_AV1 !== 'off' && cpus().length >= 4);
/**
 * A clip's subject (what a phone's upright crop keeps) is found with the cut-out model, which takes about 3.5 GB while it runs: on a machine with less
 * than 16 GB that ended a planner (2026-12-02, an 8 GB server), so there the crop keeps the middle. STUDIO_CLIP_SUBJECT (`on` | `off`) overrides it.
 */
const SUBJECT = process.env.STUDIO_CLIP_SUBJECT === 'on' || (process.env.STUDIO_CLIP_SUBJECT !== 'off' && totalmem() >= 16 * 1024 ** 3);
const h264 = (crf: number) => ['-c:v', 'libx264', '-preset', PRESET, '-crf', String(crf), '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-an'];
const av1 = (crf: number) => ['-c:v', 'libsvtav1', '-preset', '10', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an'];

/** Encodes softer and softer until it fits `budget` bytes; still too big (fire, rain, surf), it goes down to 1280 wide. */
async function within(input: string[], vf: string, codec: (crf: number) => string[], crfs: number[], file: string, budget: number) {
  for (const crf of crfs) {
    await ff([...input, '-vf', vf, ...codec(crf), file]);
    if (statSync(file).size <= budget) return;
  }
  if (vf === 'null') await ff([...input, '-vf', "scale='min(1280,iw)':-2", ...codec(crfs.at(-1)!), file]);
}

/** How sharp a still is: the spread of its edges (a focus pull or motion blur scores low). */
async function sharpness(jpg: Buffer): Promise<number> {
  const edges = await sharp(jpg).resize(320).greyscale().convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0] }).stats();
  const lum = (await sharp(jpg).resize(64).greyscale().stats()).channels[0].mean / 255;
  // sharp, and neither black nor blown out
  return edges.channels[0].stdev * (1 - Math.min(0.8, Math.abs(lum - 0.42) * 1.6));
}

export interface Made {
  width: number;
  height: number;
  duration: number;
  files: SiteVideo['files'];
  focal: [number, number];
  lqip: string;
  window: { start: number; length: number };
  cuts: number[];
  loop: boolean;
}

/**
 * Makes a clip's files in `out` from `source`: graded in `grade`, cut to `window` (or the best one), looped, with a
 * phone file framed upright around its subject. `scrub`: also the all-keyframe file and the stills for scroll pieces.
 */
export async function makeClip(source: string, out: string, opts: { grade?: Grade; palette?: Palette; window?: { start: number; length?: number }; scrub?: boolean; loop?: boolean; subject?: (jpg: Buffer) => Promise<{ focal: [number, number] }>; long?: number; seconds?: number } = {}): Promise<Made> {
  const a = await analyse(source);
  const LONG = opts.long ?? 1920;
  const win = opts.window ? { start: opts.window.start, length: Math.min(opts.window.length ?? 12, a.duration - opts.window.start) } : bestWindow(a, opts.seconds ?? 12);
  const loop = opts.loop !== false && win.length >= 4;
  const fade = loop ? Math.min(0.9, win.length * 0.1) : 0;
  const L = win.length;
  const grade = gradeFilter(opts.grade ?? 'natural', opts.palette);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const tmp = mkdtempSync(path.join(tmpdir(), 'footage-'));
  try {
    // one graded, looped master everything else is made from: the look and the seam are the same in every file
    const master = path.join(tmp, 'master.mp4');
    const landscape = a.width >= a.height;
    const big = landscape ? `scale='min(${LONG},iw)':-2` : `scale=-2:'min(${LONG},ih)'`;
    const segment = Math.min(a.duration - win.start, L + fade);
    const graph = loop
      ? `[0:v]${grade},${big},fps=30,split[a][b];[a]trim=start=${fade},setpts=PTS-STARTPTS[body];[b]trim=end=${fade},setpts=PTS-STARTPTS[head];[body][head]xfade=transition=fade:duration=${fade}:offset=${(segment - 2 * fade).toFixed(3)},format=yuv420p[v]`
      : `[0:v]${grade},${big},fps=30,format=yuv420p[v]`;
    await ff(['-ss', String(win.start), '-t', segment.toFixed(3), '-i', source, '-filter_complex', graph, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-an', master]);
    const m = await probe(master);

    // the poster: the sharpest of eight frames across it (never a blind grab, never a focus pull), and its subject
    const pdir = path.join(tmp, 'posters');
    mkdirSync(pdir);
    await ff(['-i', master, '-vf', `fps=8/${m.duration.toFixed(3)}`, '-q:v', '2', path.join(pdir, '%02d.jpg')]);
    const shots = readdirSync(pdir).filter((f) => f.endsWith('.jpg')).map((f) => readFileSync(path.join(pdir, f)));
    const scored = await Promise.all(shots.map(async (b) => ({ b, s: await sharpness(b) })));
    const posterBuf = scored.sort((x, y) => y.s - x.s)[0].b;
    let focal: [number, number] = [0.5, 0.5];
    try { if (opts.subject && SUBJECT) focal = (await opts.subject(posterBuf)).focal; } catch { /* no subject found: the middle */ }
    await sharp(posterBuf).webp({ quality: 80 }).toFile(path.join(out, 'poster.webp'));
    const lqip = `data:image/webp;base64,${(await sharp(posterBuf).resize(24).webp({ quality: 40 }).toBuffer()).toString('base64')}`;

    // a phone: upright around the subject when the clip is wide
    const cropW = Math.round((m.height * 9) / 16 / 2) * 2;
    const cx = Math.max(0, Math.min(m.width - cropW, Math.round(focal[0] * m.width - cropW / 2)));
    const phone = landscape ? `crop=${cropW}:${m.height}:${cx}:0,scale=${Math.min(540, cropW)}:-2` : `scale=-2:'min(${Math.min(960, LONG)},ih)'`;

    const input = ['-i', master];
    // budgets for a 12 s clip at 1920: smaller frames and shorter clips get proportionally less
    const k = Math.max(0.15, ((LONG / 1920) ** 2) * Math.min(1, m.duration / 12));
    const MB = 1024 * 1024;
    // the H.264 files a page needs, the wide one and the phone's side by side; then the AV1 copies, where this machine makes them
    await Promise.all([
      within(input, 'null', h264, [24, 27, 30, 33], path.join(out, 'clip.mp4'), 4.5 * MB * k),
      within(input, phone, h264, [27, 30, 33], path.join(out, 'mobile.mp4'), 2 * MB * Math.max(0.4, k)),
    ]);
    if (WITH_AV1) {
      await within(input, 'null', av1, [38, 42, 46, 50], path.join(out, 'clip.av1.mp4'), 2.5 * MB * k);
      await within(input, phone, av1, [40, 44, 48], path.join(out, 'mobile.av1.mp4'), 1.2 * MB * Math.max(0.4, k));
    }
    await sharp(posterBuf).extract(landscape ? { left: Math.round((cx / m.width) * (await sharp(posterBuf).metadata()).width!), top: 0, width: Math.round((cropW / m.width) * (await sharp(posterBuf).metadata()).width!), height: (await sharp(posterBuf).metadata()).height! } : { left: 0, top: 0, width: (await sharp(posterBuf).metadata()).width!, height: (await sharp(posterBuf).metadata()).height! }).resize({ width: 540 }).webp({ quality: 78 }).toFile(path.join(out, 'poster-m.webp'));

    // a strip of small frames for a pointer to scrub through (one picture, no video)
    await ff(['-i', master, '-vf', `fps=12/${m.duration.toFixed(3)},scale=320:-2,tile=12x1`, '-frames:v', '1', '-q:v', '5', path.join(out, 'sprite.jpg')]);

    const files: SiteVideo['files'] = { mp4: 'clip.mp4', ...(WITH_AV1 ? { av1: 'clip.av1.mp4', mobileAv1: 'mobile.av1.mp4' } : {}), mobile: 'mobile.mp4', poster: 'poster.webp', posterMobile: 'poster-m.webp', sprite: 'sprite.jpg' };

    if (opts.scrub) {
      // the scroll plays it: every frame a keyframe on a desktop, stills on a phone (drawn on a canvas)
      const span = Math.min(8, m.duration - fade);
      const sw = landscape ? "scale='min(1280,iw)':-2" : "scale=-2:'min(1280,ih)'";
      await within(['-t', span.toFixed(3), '-i', master], `${sw},fps=24`, (crf) => [...h264(crf), '-x264-params', 'keyint=1:min-keyint=1:scenecut=0'], [26, 30, 34], path.join(out, 'scrub.mp4'), 8 * MB * Math.max(0.3, k));
      const count = LONG < 1920 ? 40 : 60;
      const fdir = path.join(tmp, 'frames');
      mkdirSync(fdir);
      await ff(['-t', span.toFixed(3), '-i', master, '-vf', `fps=${count}/${span.toFixed(3)},scale=720:-2`, '-q:v', '3', path.join(fdir, '%03d.jpg')]);
      mkdirSync(path.join(out, 'frames'));
      const list = readdirSync(fdir).filter((f) => f.endsWith('.jpg')).sort().slice(0, count);
      await Promise.all(list.map((f, i) => sharp(path.join(fdir, f)).webp({ quality: 68 }).toFile(path.join(out, 'frames', `${i}.webp`))));
      files.scrub = 'scrub.mp4';
      files.frames = list.length;
    }
    return {
      width: m.width, height: m.height, duration: Math.round((m.duration) * 10) / 10, files, focal, lqip,
      window: { start: win.start, length: Math.round(L * 100) / 100 }, cuts: a.cuts, loop,
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Joins clips (their files already made) into one reel with a transition between each: one file, one decoder. */
export async function makeMontage(clips: string[], out: string, transition: 'fade' | 'fadeblack' | 'wipeleft' | 'hblur' = 'fadeblack', each = 2.6, long = 1920): Promise<Made> {
  if (clips.length < 2) throw new Error('A reel needs two clips or more');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const tmp = mkdtempSync(path.join(tmpdir(), 'reel-'));
  try {
    const t = 0.5;
    const inputs = clips.flatMap((c) => ['-t', String(each), '-i', c]);
    const norm = clips.map((_, i) => `[${i}:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,format=yuv420p,setsar=1[v${i}]`).join(';');
    let chain = '';
    let last = 'v0';
    for (let i = 1; i < clips.length; i++) {
      const offset = (each - t) * i;
      chain += `;[${last}][v${i}]xfade=transition=${transition}:duration=${t}:offset=${offset.toFixed(3)}[x${i}]`;
      last = `x${i}`;
    }
    const master = path.join(tmp, 'master.mp4');
    await ff([...inputs, '-filter_complex', `${norm}${chain}`, '-map', `[${last}]`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-an', master]);
    const made = await makeClip(master, out, { grade: 'natural', loop: false, window: { start: 0, length: 60 }, long });
    return { ...made, loop: true };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/* ---------- what the Plan looks at ---------- */

const tc = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/**
 * A clip as a contact sheet: six frames across its length, each with its timecode, the ones just after a cut marked
 * red, and the best uncut stretch outlined, so the Plan sees what it really shows and where it cuts.
 */
export async function contactSheet(file: string, a: Analysis, opts: { grade?: Grade; palette?: Palette; width?: number } = {}): Promise<Buffer> {
  const width = opts.width ?? 960;
  const cols = 3, n = 6;
  const tw = Math.floor(width / cols);
  const th = Math.round((tw * a.height) / a.width);
  const best = bestWindow(a);
  const times = Array.from({ length: n }, (_, i) => Math.min(a.duration - 0.1, (a.duration * (i + 0.5)) / n));
  const grade = gradeFilter(opts.grade ?? 'natural', opts.palette);
  const tiles = await Promise.all(times.map(async (t) => {
    const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', `${grade},scale=${tw}:${th}`, '-f', 'image2', '-c:v', 'mjpeg', '-'], { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
    const afterCut = a.cuts.some((c) => c <= t && c > t - a.duration / n);
    const inBest = t >= best.start && t <= best.start + best.length;
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}"><rect x="0" y="${th - 26}" width="${tw}" height="26" fill="rgba(0,0,0,.6)"/><text x="8" y="${th - 8}" font-size="15" font-family="monospace" fill="#fff">${tc(t)}${afterCut ? '  after a cut' : ''}</text>${inBest ? `<rect x="2" y="2" width="${tw - 4}" height="${th - 4}" fill="none" stroke="#22c55e" stroke-width="4"/>` : ''}${afterCut ? `<rect x="0" y="0" width="${tw}" height="6" fill="#e11d48"/>` : ''}</svg>`);
    return sharp(stdout).composite([{ input: label }]).png().toBuffer();
  }));
  return sharp({ create: { width: tw * cols, height: th * Math.ceil(n / cols), channels: 3, background: '#000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * tw, top: Math.floor(i / cols) * th })))
    .webp({ quality: 74 })
    .toBuffer();
}

/** In words, for the Plan: how long, where it cuts, its best stretch, how it moves. */
export function describe(a: Analysis): string {
  const best = bestWindow(a);
  const mot = a.motion.reduce((p, c) => p + c, 0) / Math.max(1, a.motion.length);
  const pace = mot < 0.012 ? 'nearly still' : mot < 0.035 ? 'slow, steady movement' : mot < 0.07 ? 'lively movement' : 'fast, busy movement';
  return [
    `${a.duration.toFixed(1)} s, ${a.width}×${a.height}`,
    a.cuts.length ? `${a.cuts.length} cut${a.cuts.length === 1 ? '' : 's'} (at ${a.cuts.slice(0, 4).map((c) => `${c.toFixed(1)} s`).join(', ')}${a.cuts.length > 4 ? ' …' : ''})` : 'one continuous shot',
    `best uncut stretch ${best.start.toFixed(1)}–${(best.start + best.length).toFixed(1)} s`,
    pace,
    a.flashRate > 3 ? 'FLASHES: not usable' : '',
  ].filter(Boolean).join('; ');
}

if (import.meta.main) {
  const [src, out, grade = 'natural'] = process.argv.slice(2);
  if (!src || !out) throw new Error('usage: footage.ts <source.mp4> <outDir> [grade]');
  const t = Date.now();
  const a = await analyse(src);
  console.log(describe(a));
  const { subjectOf } = await import('./picture-studio.ts');
  const made = await makeClip(src, out, { grade: grade as Grade, scrub: true, subject: subjectOf });
  writeFileSync(path.join(out, 'sheet.webp'), await contactSheet(src, a, { grade: grade as Grade }));
  const sizes = Object.fromEntries(readdirSync(out).filter((f) => !f.endsWith('sheet.webp')).map((f) => [f, existsSync(path.join(out, f)) && statSync(path.join(out, f)).isFile() ? Math.round(statSync(path.join(out, f)).size / 1024) : 'dir']));
  console.log(JSON.stringify({ ...made, lqip: `${made.lqip.length} chars`, sizesKB: sizes }));
  console.log(`done in ${Date.now() - t} ms`);
  process.exit(0);
}
