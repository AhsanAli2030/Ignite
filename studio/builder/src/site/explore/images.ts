/**
 * Pictures: fetched through the guard, then every one re-encoded in a blank offline Chrome page, so only freshly drawn
 * pixels reach the site. That also takes care of GIF, ICO, AVIF, SVG and anything oversized, and it leaves no script
 * or hidden payload behind.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { safeFetch, type Guard } from './guard.ts';
import type { RawImage } from './extract.ts';

const MAX_SIDE = 2576;
const THUMB = 512;

export function sniff(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'image/avif';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'image/x-icon';
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(b.toString('utf8', 0, 2000))) return 'image/svg+xml';
  return null;
}

/** Runs in the blank page. Bytes arrive as a data: URL, so the canvas stays clean. */
async function draw(a: { src: string; fit: number; out: 'photo' | 'logo' | 'thumb'; svgFallback: number }) {
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode failed')); i.src = a.src; });
  const nw = im.naturalWidth || a.svgFallback;
  const nh = im.naturalHeight || a.svgFallback;
  const s = Math.min(1, a.fit / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * s)), h = Math.max(1, Math.round(nh * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  x.drawImage(im, 0, 0, w, h);
  let alpha = a.out === 'logo';
  if (a.out === 'photo') {
    const small = document.createElement('canvas'); small.width = small.height = 24;
    const sx = small.getContext('2d', { willReadFrequently: true })!;
    sx.drawImage(im, 0, 0, 24, 24);
    const d = sx.getImageData(0, 0, 24, 24).data;
    for (let i = 3; i < d.length && !alpha; i += 4) if (d[i] < 250) alpha = true;
  }
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, alpha ? 'image/png' : 'image/jpeg', a.out === 'thumb' ? 0.78 : 0.86));
  if (!blob) throw new Error('nothing drawn');
  const ab = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < ab.length; i += 0x8000) bin += String.fromCharCode(...ab.subarray(i, i + 0x8000));
  return { b64: btoa(bin), w: nw, h: nh, ext: alpha ? 'png' : 'jpg' };
}

export class Pictures {
  private page: Page | null = null;
  constructor(private readonly browser: Browser, private readonly guard: Guard, private readonly dir: string) {
    mkdirSync(path.join(dir, 'images'), { recursive: true });
    mkdirSync(path.join(dir, 'shots'), { recursive: true });
  }

  private async blank() {
    if (this.page) return this.page;
    const ctx = await this.browser.newContext({ offline: true, serviceWorkers: 'block', acceptDownloads: false });
    this.page = await ctx.newPage();
    await this.page.goto('about:blank');
    return this.page;
  }

  private async bytesOf(src: string): Promise<Buffer | null> {
    if (src.startsWith('data:image/')) {
      const m = /^data:image\/[\w.+-]+(;base64)?,(.*)$/s.exec(src);
      if (!m) return null;
      const b = m[1] ? Buffer.from(m[2], 'base64') : Buffer.from(decodeURIComponent(m[2]));
      return b.length <= 8 * 1024 * 1024 ? b : null;
    }
    const r = await safeFetch(this.guard, src);
    return r.ok && (!r.encoding || r.encoding === 'identity') ? r.bytes : null;
  }

  private async render(bytes: Buffer, mime: string, fit: number, out: 'photo' | 'logo' | 'thumb') {
    const page = await this.blank();
    return Promise.race([
      page.evaluate(draw, { src: `data:${mime};base64,${bytes.toString('base64')}`, fit, out, svgFallback: 1024 }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('drawing timed out')), 15_000)),
    ]);
  }

  /** One picture, saved under its id with a thumbnail. Null when it isn't an image worth keeping. */
  async keep(src: string, kind: 'photo' | 'logo', seen: Set<string>): Promise<{ id: string; file: string; thumb: string; width: number; height: number } | null> {
    const bytes = await this.bytesOf(src).catch(() => null);
    if (!bytes) return null;
    const mime = sniff(bytes);
    if (!mime) return null;
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (seen.has(hash)) return null;
    seen.add(hash);
    return this.keepBytes(bytes, mime, hash, kind);
  }

  async keepBytes(bytes: Buffer, mime: string, hash: string, kind: 'photo' | 'logo') {
    const id = `img-${hash.slice(0, 12)}`;
    try {
      const full = await this.render(bytes, mime, kind === 'logo' ? 1200 : MAX_SIDE, kind);
      if (kind === 'photo') {
        if (Math.min(full.w, full.h) <= 64 || Math.max(full.w, full.h) / Math.max(1, Math.min(full.w, full.h)) > 6) return null;
      }
      const file = `${id}.${full.ext}`;
      writeFileSync(path.join(this.dir, 'images', file), Buffer.from(full.b64, 'base64'));
      const small = await this.render(bytes, mime, THUMB, kind === 'logo' ? 'logo' : 'thumb');
      const thumb = `page-found-${id}.${small.ext}`;
      const tmp = path.join(this.dir, 'shots', `${thumb}.tmp`);
      writeFileSync(tmp, Buffer.from(small.b64, 'base64'));
      renameSync(tmp, path.join(this.dir, 'shots', thumb));
      return { id, file, thumb, width: full.w, height: full.h };
    } catch {
      return null;
    }
  }
}

/** Best first: each page's best picture, then the rest by size and position; what repeats across pages falls away. */
export function rankImages(pages: { images: RawImage[] }[], cap: number, logoSrc: string | null): RawImage[] {
  // the same picture at another size is one picture; but an image proxy (/_next/image?url=…) is many pictures at one
  // address, so only the sizing parameters are ignored
  const SIZING = /^(w|h|width|height|q|quality|fit|auto|format|fm|dpr|crop|size|sz|resize)$/i;
  const norm = (s: string) => {
    if (s.startsWith('data:')) return s.slice(0, 200);
    try {
      const u = new URL(s);
      const kept = [...u.searchParams.entries()].filter(([k]) => !SIZING.test(k)).sort(([a], [b]) => a.localeCompare(b));
      return `${u.origin}${u.pathname}?${new URLSearchParams(kept)}`;
    } catch { return s; }
  };
  const onPages = new Map<string, number>();
  for (const p of pages) for (const k of new Set(p.images.map((i) => norm(i.src)))) onPages.set(k, (onPages.get(k) ?? 0) + 1);
  const score = (i: RawImage, page: number) => i.area * (i.y < 900 ? 1.5 : 1) * (page === 0 ? 1.5 : 1);
  const taken = new Set<string>();
  if (logoSrc) taken.add(norm(logoSrc));
  const out: RawImage[] = [];
  const usable = pages.map((p, n) => p.images.filter((i) => i.area >= 4_000 && !(onPages.get(norm(i.src))! >= 3 && i.area < 40_000)).map((i) => ({ i, s: score(i, n) })).sort((a, b) => b.s - a.s));
  for (const list of usable) {
    const best = list.find((x) => !taken.has(norm(x.i.src)));
    if (best && out.length < cap) { taken.add(norm(best.i.src)); out.push(best.i); }
  }
  for (const { i } of usable.flat().sort((a, b) => b.s - a.s)) {
    if (out.length >= cap) break;
    if (!taken.has(norm(i.src))) { taken.add(norm(i.src)); out.push(i); }
  }
  return out;
}
