/**
 * What an uploaded file really is, read from its bytes (never its name or the browser's word for it): the extension
 * to store it under and its size in pixels when the header says. Refuses anything else, and an SVG that could run
 * something: an SVG is a document, and a site or an app serves it from its own origin. The API and the mock both read an upload
 * with it, so they refuse alike.
 */
export type ImageInfo = { ok: true; ext: 'png' | 'jpg' | 'webp' | 'avif' | 'svg'; width?: number; height?: number } | { ok: false; why: string };

const NOT_AN_IMAGE = 'Upload a PNG, JPG, WebP, AVIF or SVG image';
const ascii = (b: Buffer, from: number, to: number) => b.toString('latin1', from, to);

function jpegSize(b: Buffer) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return {};
}

function webpSize(b: Buffer) {
  const f = ascii(b, 12, 16);
  if (f === 'VP8X' && b.length > 30) return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  if (f === 'VP8L' && b.length > 25) { const n = b.readUInt32LE(21); return { width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1 }; }
  if (f === 'VP8 ' && b.length > 30) return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  return {};
}

function avifSize(b: Buffer) {
  const i = b.indexOf('ispe', 0, 'latin1');
  return i > 0 && i + 16 <= b.length ? { width: b.readUInt32BE(i + 8), height: b.readUInt32BE(i + 12) } : {};
}

function svgInfo(text: string): ImageInfo {
  if (/<script|<foreignobject|<iframe|<embed|<object|<!entity|javascript:|\son[a-z]+\s*=/i.test(text)) return { ok: false, why: 'That SVG contains scripts or embedded pages, so it can’t be used' };
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const num = (name: string) => { const m = new RegExp(`\\b${name}=["']\\s*([\\d.]+)(?:px)?\\s*["']`, 'i').exec(tag); return m ? Math.round(Number(m[1])) : undefined; };
  const box = /viewbox=["'][\d.\s-]+?([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(tag);
  return { ok: true, ext: 'svg', width: num('width') ?? (box ? Math.round(Number(box[1])) : undefined), height: num('height') ?? (box ? Math.round(Number(box[2])) : undefined) };
}

export function imageInfo(b: Buffer): ImageInfo {
  if (b.length < 16) return { ok: false, why: NOT_AN_IMAGE };
  try {
    if (b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return { ok: true, ext: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ok: true, ext: 'jpg', ...jpegSize(b) };
    if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { ok: true, ext: 'webp', ...webpSize(b) };
    if (ascii(b, 4, 8) === 'ftyp' && /^(avif|avis)/.test(ascii(b, 8, 12))) return { ok: true, ext: 'avif', ...avifSize(b) };
  } catch {
    return { ok: false, why: 'That image looks damaged' };
  }
  const head = b.toString('utf8', 0, Math.min(b.length, 1024)).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype svg[^>]*>\s*)?<svg\b/i.test(head)) return svgInfo(b.toString('utf8'));
  return { ok: false, why: NOT_AN_IMAGE };
}
