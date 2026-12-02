/**
 * The picture studio: one photograph made ready for a 3D parallax page. Two open models run here, on the CPU, through
 * transformers.js (Apache-2.0):
 *   - BiRefNet lite (MIT) finds the subject: its cut-out, and the photo with the subject taken away and the hole filled;
 *   - Depth Anything V2 Small (Apache-2.0; the larger sizes are non-commercial and never used) estimates depth, which
 *     slices the photo into planes, far to near, that move apart like a stage set.
 * Weights download once into the main checkout's studio-data/ml-cache, shared by every replica.
 *
 *   bun studio/builder/src/site/picture-studio.ts <photo.jpg|unsplash:id> [outDir]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './common.ts';

/** Where the models' weights live: one copy on the machine, not one per replica. */
export const ML_CACHE = path.join(ROOT.split(`${path.sep}.claude${path.sep}worktrees${path.sep}`)[0], 'studio-data', 'ml-cache');

type Pipe = (input: unknown) => Promise<unknown>;
/**
 * The two models, each loaded the first time it is needed (finding a clip's subject needs only the cut-out: loading the depth model with it
 * doubled a planner's memory, 2026-12-02).
 */
let lib: Promise<typeof import('@huggingface/transformers')> | null = null;
let segP: Promise<Pipe> | null = null;
let depthP: Promise<Pipe> | null = null;
const transformers = () => (lib ??= import('@huggingface/transformers').then((t) => {
  t.env.cacheDir = ML_CACHE;
  t.env.allowLocalModels = false;
  return t;
}));
// fp32: fp16 is emulated on the CPU and slower
const segModel = () => (segP ??= transformers().then(async (t) => (await t.pipeline('background-removal', 'onnx-community/BiRefNet_lite-ONNX', { dtype: 'fp32' })) as unknown as Pipe));
const depthModel = () => (depthP ??= transformers().then(async (t) => (await t.pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { dtype: 'fp32' })) as unknown as Pipe));

/** Loads the cut-out and depth models, so the first photo doesn't wait for them (picture-job.ts). */
export const warmModels = async () => { await load(); };

async function load(): Promise<{ seg: Pipe; depth: Pipe; RawImage: typeof import('@huggingface/transformers').RawImage }> {
  const [t, seg, depth] = await Promise.all([transformers(), segModel(), depthModel()]);
  return { seg, depth, RawImage: t.RawImage };
}

export interface PictureBand {
  file: string;
  /** How near the plane is, 0 (the far distance) to 1 (nearest): what a piece turns into depth. */
  near: number;
}

export interface PictureMeta {
  width: number;
  height: number;
  /** Share of the frame the subject covers, 0 to 1. */
  coverage: number;
  /** How sure the cut-out is: the share of its pixels that are clearly in or out (soft, unsure edges lower it). */
  confidence: number;
  /** The subject's box, 0 to 1: [x, y, w, h]. */
  box: [number, number, number, number];
  /** Which frame edges the subject runs into (a portrait cut at the waist touches the bottom). */
  touches: ('top' | 'right' | 'bottom' | 'left')[];
  /** The subject's centre of mass, 0 to 1. */
  focal: [number, number];
  /** How near the subject sits, 0 to 1, on the same scale as the bands. */
  subjectNear: number;
  /** Whether the subject stands in front of what is around it (a person, a product), not a far ridge the cut-out took. */
  inFront: boolean;
  files: { photo: string; back: string; subject: string; depth: string; bands: PictureBand[] };
}

/** Whether a picture's cut-out is good enough to stand in front of its background, and if not, why. */
export function cutoutProblems(m: Pick<PictureMeta, 'coverage' | 'confidence' | 'touches'> & { inFront?: boolean }): string[] {
  const out: string[] = [];
  if (m.inFront === false) out.push('what the cut-out found is farther away than its surroundings: not a subject that stands in front');
  if (m.coverage < 0.04) out.push(`the subject is tiny (${Math.round(m.coverage * 100)}% of the frame): nothing stands out`);
  if (m.coverage > 0.75) out.push(`the "subject" fills ${Math.round(m.coverage * 100)}% of the frame: there is no background to set it against`);
  if (m.confidence < 0.86) out.push(`the cut-out is unsure (${Math.round(m.confidence * 100)}% clear pixels): a busy scene with no one subject`);
  if (m.touches.length > 2) out.push(`the subject runs off ${m.touches.length} edges of the frame`);
  return out;
}

/* ---------- pixels ---------- */

/** Fills the holes of an RGBA image (alpha 0) from the pixels around them: push-pull through a pyramid. */
function fill(rgba: Float32Array, w: number, h: number): Float32Array {
  // premultiplied colour and a weight per pixel, halved down to one pixel, then blended back up where weight is short
  type Level = { c: Float32Array; a: Float32Array; w: number; h: number };
  const base: Level = { c: new Float32Array(w * h * 3), a: new Float32Array(w * h), w, h };
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3];
    base.a[i] = a;
    for (let k = 0; k < 3; k++) base.c[i * 3 + k] = rgba[i * 4 + k] * a;
  }
  const levels: Level[] = [base];
  while (levels.at(-1)!.w > 1 || levels.at(-1)!.h > 1) {
    const p = levels.at(-1)!;
    const nw = Math.max(1, Math.ceil(p.w / 2));
    const nh = Math.max(1, Math.ceil(p.h / 2));
    const n: Level = { c: new Float32Array(nw * nh * 3), a: new Float32Array(nw * nh), w: nw, h: nh };
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let a = 0; const c = [0, 0, 0];
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const sx = Math.min(p.w - 1, x * 2 + dx), sy = Math.min(p.h - 1, y * 2 + dy), j = sy * p.w + sx;
        a += p.a[j]; c[0] += p.c[j * 3]; c[1] += p.c[j * 3 + 1]; c[2] += p.c[j * 3 + 2];
      }
      const i = y * nw + x;
      // a coarse pixel counts as known once any of its four is, so the fill reaches deep holes quickly
      const norm = a > 0 ? Math.min(1, a) / a : 0;
      n.a[i] = Math.min(1, a);
      for (let k = 0; k < 3; k++) n.c[i * 3 + k] = c[k] * norm;
    }
    levels.push(n);
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const f = levels[l], c = levels[l + 1];
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const i = y * f.w + x;
      const miss = 1 - f.a[i];
      if (miss <= 0) continue;
      // bilinear from the coarser level
      const gx = Math.min(c.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), gy = Math.min(c.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
      const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(c.w - 1, x0 + 1), y1 = Math.min(c.h - 1, y0 + 1);
      const fx = gx - x0, fy = gy - y0;
      const at = (xx: number, yy: number, k: number) => c.c[(yy * c.w + xx) * 3 + k];
      const aat = (xx: number, yy: number) => c.a[yy * c.w + xx];
      const ca = (aat(x0, y0) * (1 - fx) + aat(x1, y0) * fx) * (1 - fy) + (aat(x0, y1) * (1 - fx) + aat(x1, y1) * fx) * fy;
      for (let k = 0; k < 3; k++) {
        const v = (at(x0, y0, k) * (1 - fx) + at(x1, y0, k) * fx) * (1 - fy) + (at(x0, y1, k) * (1 - fx) + at(x1, y1, k) * fx) * fy;
        f.c[i * 3 + k] += miss * v;
      }
      f.a[i] += miss * ca;
    }
  }
  const out = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const a = base.a[i] || 1e-6;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = base.c[i * 3 + k] / a;
  }
  return out;
}

/** A mask grown by `r` pixels (a box max, done as two passes). */
function grow(mask: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r <= 0) return mask;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0;
    for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) m = Math.max(m, mask[y * w + k]);
    tmp[y * w + x] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0;
    for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) m = Math.max(m, tmp[k * w + x]);
    out[y * w + x] = m;
  }
  return out;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

async function webp(rgb: Float32Array | Uint8Array, alpha: Float32Array | null, w: number, h: number, file: string, quality = 80) {
  const ch = alpha ? 4 : 3;
  const buf = Buffer.alloc(w * h * ch);
  for (let i = 0; i < w * h; i++) {
    for (let k = 0; k < 3; k++) buf[i * ch + k] = Math.max(0, Math.min(255, Math.round(rgb[i * 3 + k])));
    if (alpha) buf[i * ch + 3] = Math.round(Math.max(0, Math.min(1, alpha[i])) * 255);
  }
  await sharp(buf, { raw: { width: w, height: h, channels: ch } }).webp({ quality, alphaQuality: 90, effort: 5 }).toFile(file);
}

/* ---------- the photo ---------- */

/** Reads a photo: a file, or an Unsplash id (downloaded large; its licence allows changing it). */
export async function readPhoto(src: string): Promise<Buffer> {
  const id = /^unsplash:(?:photo-)?([A-Za-z0-9_-]{6,})$/.exec(src)?.[1];
  if (id) {
    const res = await fetch(`https://images.unsplash.com/photo-${id}?w=2000&q=86&fm=jpg`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`Unsplash photo ${id}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  return readFileSync(src);
}

/**
 * Prepares one photo into `dir`: photo.webp (the photo, up to 2000 px wide), subject.webp (the cut-out), back.webp (the
 * photo with the subject removed and filled), bands/<n>.webp (depth planes, far to near, each overlapping the next a
 * little so a moved plane shows no crack) and depth.png, and returns what it found.
 */
export async function preparePicture(input: Buffer, dir: string, opts: { bands?: number; width?: number } = {}): Promise<PictureMeta> {
  const bandsWanted = Math.max(2, Math.min(6, opts.bands ?? 4));
  const { data, info } = await sharp(input).rotate().resize({ width: opts.width ?? 2000, withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, n = w * h;
  const { seg, depth, RawImage } = await load();
  const image = new RawImage(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), w, h, 3);

  // the subject: the cut-out's alpha, at the photo's size
  const cut = (await seg(image)) as InstanceType<typeof RawImage> | InstanceType<typeof RawImage>[];
  const cutImg = Array.isArray(cut) ? cut[0] : cut;
  const cutData = cutImg.width === w && cutImg.height === h ? cutImg : await cutImg.resize(w, h);
  const mask = new Float32Array(n);
  for (let i = 0; i < n; i++) mask[i] = cutData.data[i * cutData.channels + (cutData.channels - 1)] / 255;

  // depth: brighter is nearer
  const est = (await depth(image)) as { depth: InstanceType<typeof RawImage> };
  const dImg = est.depth.width === w && est.depth.height === h ? est.depth : await est.depth.resize(w, h);
  const near = new Float32Array(n);
  for (let i = 0; i < n; i++) near[i] = dImg.data[i * dImg.channels] / 255;

  // what the cut-out says about the photo
  let inside = 0, clear = 0, sx = 0, sy = 0, minX = w, minY = h, maxX = 0, maxY = 0, nearSum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = mask[y * w + x];
    if (m < 0.1 || m > 0.9) clear++;
    if (m > 0.5) {
      inside++; sx += x; sy += y; nearSum += near[y * w + x];
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const edge = 0.006;
  const box: [number, number, number, number] = inside ? [minX / w, minY / h, (maxX - minX + 1) / w, (maxY - minY + 1) / h] : [0, 0, 0, 0];
  const touches = inside ? ([['top', box[1] < edge], ['right', box[0] + box[2] > 1 - edge], ['bottom', box[1] + box[3] > 1 - edge], ['left', box[0] < edge]] as const).filter(([, t]) => t).map(([s]) => s) : [];

  mkdirSync(path.join(dir, 'bands'), { recursive: true });
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) rgb[i] = data[i];
  await sharp(data, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 82, effort: 5 }).toFile(path.join(dir, 'photo.webp'));
  await webp(rgb, mask, w, h, path.join(dir, 'subject.webp'), 84);

  // the background: the subject (grown a little, so no rim of it stays) taken out and filled from around it
  const r = Math.round(Math.max(w, h) * 0.008);
  const hole = grow(mask.map((m) => (m > 0.25 ? 1 : 0)), w, h, r);
  const known = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { known[i * 4] = rgb[i * 3]; known[i * 4 + 1] = rgb[i * 3 + 1]; known[i * 4 + 2] = rgb[i * 3 + 2]; known[i * 4 + 3] = 1 - hole[i]; }
  const back = fill(known, w, h);
  // the filled place is a smear: soften it into the photo's own grain
  const backBuf = Buffer.alloc(n * 3);
  for (let i = 0; i < n * 3; i++) backBuf[i] = Math.max(0, Math.min(255, Math.round(back[i])));
  const blurred = await sharp(backBuf, { raw: { width: w, height: h, channels: 3 } }).blur(Math.max(2, w / 220)).raw().toBuffer();
  const holeSoft = grow(hole, w, h, Math.round(r / 2));
  for (let i = 0; i < n; i++) {
    const t = holeSoft[i];
    if (t <= 0) continue;
    for (let k = 0; k < 3; k++) back[i * 3 + k] = back[i * 3 + k] * (1 - t) + blurred[i * 3 + k] * t;
  }
  await webp(back, null, w, h, path.join(dir, 'back.webp'), 80);

  // planes by depth. A clear subject (a person, a product) stays whole as the nearest plane: cut across by depth, a
  // face would float off its shoulders. Only the rest is sliced, where its depths fall evenly, so each plane holds its
  // share of the picture. With no clear subject (a landscape, a room) the whole photo is sliced.
  const found = { coverage: inside / n, confidence: clear / n, touches };
  // and only a subject that stands in front of its surroundings: a far ridge the cut-out happened to pick is no subject
  let behind = 0, count = 0;
  for (let i = 0; i < n; i += 7) if (mask[i] <= 0.5) { count++; if (near[i] < (inside ? nearSum / inside : 0)) behind++; }
  const inFront = count > 0 && behind / count > 0.55;
  const whole = cutoutProblems(found).length === 0 && inFront;
  const isSubject = (i: number) => whole && mask[i] > 0.5;
  const rest = near.filter((_, i) => !isSubject(i)).sort();
  // cut where the depths fall evenly; a sky is often all one depth, so cuts that land on the same value merge (each
  // plane must hold something of its own, or it would come out as nothing filled from nothing)
  const want = whole ? bandsWanted - 1 : bandsWanted;
  const cuts: number[] = [];
  for (let k = 1; k < want; k++) {
    const c = rest[Math.floor((k / want) * (rest.length - 1))];
    if (c > (cuts.at(-1) ?? rest[0]) + 0.01) cuts.push(c);
  }
  const sliced = cuts.length + 1;
  const soft = 0.025;
  const bands: PictureBand[] = [];
  for (let b = 0; b < sliced; b++) {
    const lo = b === 0 ? -1 : cuts[b - 1];
    const hi = b === sliced - 1 ? 2 : cuts[b];
    const file = `bands/${b}.webp`;
    // a plane covers its slice and the place of everything nearer (the subject too), but what it shows there is its
    // own colour carried in, not a copy of the nearer things, which would hang behind them as a ghost when they move.
    // The farthest plane covers the whole frame.
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = b === 0 ? 1 : Math.max(smooth(lo - soft, lo + soft, near[i]), isSubject(i) ? 1 : 0);
    const col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      col[i * 4] = rgb[i * 3]; col[i * 4 + 1] = rgb[i * 3 + 1]; col[i * 4 + 2] = rgb[i * 3 + 2];
      col[i * 4 + 3] = !isSubject(i) && near[i] >= lo && near[i] < hi ? 1 : 0;
    }
    const filled = fill(col, w, h);
    if (b === 0) await webp(filled, null, w, h, path.join(dir, file), 80);
    else {
      const grown = grow(a, w, h, Math.round(r * 0.6));
      await webp(filled, grown.map((g, i) => Math.max(a[i], g * 0.98)), w, h, path.join(dir, file), 82);
    }
    // where this plane sits: the middle of its share of depths
    const from = b === 0 ? 0 : cuts[b - 1];
    const to = b === sliced - 1 ? (whole ? Math.min(1, inside ? nearSum / inside : 1) : 1) : cuts[b];
    bands.push({ file, near: Math.round(((from + to) / 2) * 1000) / 1000 });
  }
  if (whole) bands.push({ file: 'subject.webp', near: Math.round(Math.max(bands.at(-1)!.near + 0.05, inside ? nearSum / inside : 1) * 1000) / 1000 });

  // a small depth map, for the Plan and for anything that wants it later
  const dBuf = Buffer.alloc(n);
  for (let i = 0; i < n; i++) dBuf[i] = Math.round(near[i] * 255);
  await sharp(dBuf, { raw: { width: w, height: h, channels: 1 } }).resize({ width: 640 }).png().toFile(path.join(dir, 'depth.png'));

  const meta: PictureMeta = {
    width: w, height: h,
    coverage: Math.round((inside / n) * 1000) / 1000,
    confidence: Math.round((clear / n) * 1000) / 1000,
    box: box.map((v) => Math.round(v * 1000) / 1000) as PictureMeta['box'],
    touches: [...touches],
    focal: inside ? [Math.round((sx / inside / w) * 1000) / 1000, Math.round((sy / inside / h) * 1000) / 1000] : [0.5, 0.5],
    subjectNear: inside ? Math.round((nearSum / inside) * 1000) / 1000 : 0,
    inFront,
    files: { photo: 'photo.webp', back: 'back.webp', subject: 'subject.webp', depth: 'depth.png', bands },
  };
  writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  return meta;
}

/**
 * What the Plan looks at: the cut-out on a checkerboard, the background it leaves, and the planes side by side,
 * nearest lit, in one picture `width` wide.
 */
export async function pictureSheet(dir: string, width = 1200): Promise<Buffer> {
  const meta = JSON.parse(readFileSync(path.join(dir, 'meta.json'), 'utf8')) as PictureMeta;
  const tile = Math.floor(width / 3);
  const th = Math.round((tile * meta.height) / meta.width);
  const checker = await sharp({ create: { width: tile, height: th, channels: 3, background: '#d9d9d9' } })
    .composite(Array.from({ length: Math.ceil(th / 16) * Math.ceil(tile / 16) }, (_, k) => {
      const cols = Math.ceil(tile / 16);
      const x = (k % cols) * 16, y = Math.floor(k / cols) * 16;
      return ((x + y) / 16) % 2 ? null : { input: { create: { width: Math.min(16, tile - x), height: Math.min(16, th - y), channels: 3 as const, background: '#f4f4f4' } }, left: x, top: y };
    }).filter((x): x is NonNullable<typeof x> => !!x))
    .png().toBuffer();
  const at = (f: string) => sharp(path.join(dir, f)).resize(tile, th).toBuffer();
  const cutout = await sharp(checker).composite([{ input: await at(meta.files.subject) }]).png().toBuffer();
  const layers: Buffer[] = [];
  for (const b of meta.files.bands) {
    // sharp resizes before it composites: put the plane on first, then shrink
    const lit = await sharp(checker).composite([{ input: await at(b.file) }]).png().toBuffer();
    layers.push(await sharp(lit).resize(Math.floor(tile / 2), Math.floor(th / 2)).png().toBuffer());
  }
  const rows = Math.ceil(layers.length / 6);
  const sheetH = th + rows * Math.floor(th / 2);
  return sharp({ create: { width: tile * 3, height: sheetH, channels: 3, background: '#ffffff' } })
    .composite([
      { input: await at(meta.files.photo), left: 0, top: 0 },
      { input: cutout, left: tile, top: 0 },
      { input: await at(meta.files.back), left: tile * 2, top: 0 },
      ...layers.map((input, i) => ({ input, left: (i % 6) * Math.floor(tile / 2), top: th + Math.floor(i / 6) * Math.floor(th / 2) })),
    ])
    .webp({ quality: 80 })
    .toBuffer();
}

if (import.meta.main) {
  const [src, out = path.join(process.cwd(), 'picture-studio-out')] = process.argv.slice(2);
  if (!src) throw new Error('usage: picture-studio.ts <photo.jpg|unsplash:id> [outDir]');
  const t = Date.now();
  const meta = await preparePicture(await readPhoto(src), out);
  console.log(JSON.stringify({ ...meta, files: undefined, bands: meta.files.bands }), cutoutProblems(meta));
  writeFileSync(path.join(out, 'sheet.webp'), await pictureSheet(out));
  console.log(`done in ${Date.now() - t} ms → ${out}`);
  process.exit(0);
}

/**
 * Where a picture's subject is, from its cut-out alone (no depth, no files): its box and middle, 0 to 1, and how much
 * of the frame it covers. For a video frame: what a crop must keep.
 */
export async function subjectOf(input: Buffer): Promise<{ box: [number, number, number, number]; focal: [number, number]; coverage: number }> {
  const { data, info } = await sharp(input).resize({ width: 640, withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const [{ RawImage }, seg] = await Promise.all([transformers(), segModel()]);
  const cut = (await seg(new RawImage(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), w, h, 3))) as InstanceType<typeof RawImage> | InstanceType<typeof RawImage>[];
  const img = Array.isArray(cut) ? cut[0] : cut;
  const m = img.width === w && img.height === h ? img : await img.resize(w, h);
  let n = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (m.data[(y * w + x) * m.channels + (m.channels - 1)] < 128) continue;
    n++; sx += x; sy += y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const r = (v: number) => Math.round(v * 1000) / 1000;
  if (!n) return { box: [0, 0, 1, 1], focal: [0.5, 0.5], coverage: 0 };
  return { box: [r(x0 / w), r(y0 / h), r((x1 - x0 + 1) / w), r((y1 - y0 + 1) / h)], focal: [r(sx / n / w), r(sy / n / h)], coverage: r(n / (w * h)) };
}
