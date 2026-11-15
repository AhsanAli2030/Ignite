/**
 * Demo media, made by the app itself (no outside service, so a demo works offline and never shows a broken picture):
 *
 *   /demo/photo/<seed>.svg   a picture: a landscape of soft layers, its hues from the seed (always the same for a seed)
 *   /demo/signature/<seed>.svg   a handwritten-looking signature line
 *   /demo/audio/<seed>.wav   a few seconds of a gentle chord
 *   /demo/video/<seed>.mp4   a ten-second sample clip
 *   /demo/doc/<seed>.pdf     a two-page document with a title and lines of text
 *
 * The route `web/src/app/demo/[kind]/[name]/route.ts` serves these; autoseed writes their paths into demo rows.
 */
import { DEMO_MP4 } from './demo-video';

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: string) {
  let x = hash(seed) || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
}

export function demoPhoto(seed: string, w = 800, h = 600): string {
  const r = rng(seed);
  const hue = Math.floor(r() * 360);
  const hsl = (dh: number, s: number, l: number) => `hsl(${(hue + dh + 360) % 360} ${s}% ${l}%)`;
  const ridge = (y: number, amp: number, n: number) => {
    const pts: string[] = [`M0 ${h}`, `L0 ${y}`];
    for (let i = 1; i <= n; i++) pts.push(`Q${((i - 0.5) * w) / n} ${y - amp * (0.4 + r())} ${(i * w) / n} ${y + amp * (r() - 0.5)}`);
    pts.push(`L${w} ${h} Z`);
    return pts.join(' ');
  };
  const sunX = Math.round(w * (0.2 + r() * 0.6));
  const sunY = Math.round(h * (0.18 + r() * 0.2));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hsl(0, 55, 82)}"/><stop offset="1" stop-color="${hsl(30, 60, 92)}"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#s)"/>
<circle cx="${sunX}" cy="${sunY}" r="${Math.round(h * 0.09)}" fill="${hsl(40, 80, 96)}" opacity="0.9"/>
<path d="${ridge(h * 0.55, h * 0.18, 4)}" fill="${hsl(-20, 30, 68)}"/>
<path d="${ridge(h * 0.68, h * 0.14, 5)}" fill="${hsl(-40, 32, 52)}"/>
<path d="${ridge(h * 0.82, h * 0.1, 6)}" fill="${hsl(-60, 36, 34)}"/>
</svg>`;
}

/** A signature: a few looping strokes and an underline, in ink on a clear background. */
export function demoSignature(seed: string, w = 480, h = 160): string {
  const r = rng(seed);
  let x = 24;
  const base = h * 0.62;
  const d: string[] = [`M${x} ${base}`];
  const loops = 6 + Math.floor(r() * 4);
  for (let i = 0; i < loops; i++) {
    const up = base - h * (0.25 + r() * 0.35);
    const dx = 22 + r() * 26;
    d.push(`C${x + dx * 0.2} ${up} ${x + dx * 0.9} ${up} ${x + dx * 0.6} ${base + (r() - 0.3) * 14}`);
    x += dx;
  }
  const under = `M${28 + r() * 20} ${base + 22} Q${w / 2} ${base + 12 + r() * 14} ${Math.min(w - 20, x + 30)} ${base + 18}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d.join(' ')}" fill="none" stroke="#1e293b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="${under}" fill="none" stroke="#1e293b" stroke-width="2" stroke-linecap="round" opacity="0.7"/></svg>`;
}

/** A gentle three-note chord, faded in and out: 16-bit mono WAV. */
export function demoAudio(seed: string, seconds = 6): Uint8Array {
  const rate = 22050;
  const n = rate * seconds;
  const root = 196 * 2 ** (Math.floor(rng(seed)() * 7) / 12);
  const notes = [root, root * 1.25, root * 1.5];
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = Math.min(1, t / 0.4, (seconds - t) / 0.8);
    const s = notes.reduce((a, f, k) => a + Math.sin(2 * Math.PI * f * t) * (k === 0 ? 0.5 : 0.25), 0);
    v.setInt16(44 + i * 2, Math.round(s * env * 0.35 * 32767), true);
  }
  return new Uint8Array(buf);
}

export function demoVideo(): Uint8Array {
  return Uint8Array.from(atob(DEMO_MP4), (c) => c.charCodeAt(0));
}

/** A small, valid PDF: a title and a few lines on each of two pages. */
export function demoPdf(seed: string): Uint8Array {
  const title = seed.replace(/[-_]+/g, ' ').replace(/[()\\]/g, '').slice(0, 60) || 'Document';
  const page = (heading: string, k: number) => {
    const lines = [`BT /F1 22 Tf 72 740 Td (${heading}) Tj ET`];
    for (let i = 0; i < 18; i++) lines.push(`0.85 g 72 ${700 - i * 30} ${380 + ((i * 37 + k * 11) % 90)} 8 re f`);
    return lines.join('\n');
  };
  const streams = [page(title, 1), page(`${title}, page 2`, 2)];
  const objs: string[] = [];
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push('<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>');
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>');
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>');
  for (const s of streams) objs.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** The route handler: `GET /demo/<kind>/<name>`. */
export async function demoMediaResponse(kind: string, name: string, range?: string | null): Promise<Response> {
  const seed = name.replace(/\.[a-z0-9]+$/i, '');
  const cache = { 'Cache-Control': 'public, max-age=31536000, immutable' };
  if (kind === 'photo') return new Response(demoPhoto(seed), { headers: { 'Content-Type': 'image/svg+xml', ...cache } });
  if (kind === 'signature') return new Response(demoSignature(seed), { headers: { 'Content-Type': 'image/svg+xml', ...cache } });
  if (kind === 'audio') return new Response(demoAudio(seed) as BodyInit, { headers: { 'Content-Type': 'audio/wav', ...cache } });
  if (kind === 'doc') return new Response(demoPdf(seed) as BodyInit, { headers: { 'Content-Type': 'application/pdf', ...cache } });
  if (kind === 'video') {
    const bytes = demoVideo();
    // a player seeks with Range requests (Safari won't play without them)
    const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, bytes.length - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), bytes.length - 1) : bytes.length - 1;
      return new Response(bytes.slice(start, end + 1) as BodyInit, { status: 206, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${bytes.length}`, 'Content-Length': String(end - start + 1), ...cache } });
    }
    return new Response(bytes as BodyInit, { headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(bytes.length), ...cache } });
  }
  return new Response('Not found', { status: 404 });
}
