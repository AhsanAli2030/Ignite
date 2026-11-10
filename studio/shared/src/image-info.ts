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

/**
 * What an SVG may hold. A document can run script (a script, an event handler, a `javascript:` link, an animation that sets one, a page inside it), and a
 * site or an app serves an upload from its own origin, so an SVG is read against what is allowed, never against what is known to be bad: the elements and
 * links below, and nothing else. Character references are read as the browser reads them (`&#106;avascript:`), and anything that is not well-formed
 * markup is refused rather than guessed at. A file that passes is stored and served as it is.
 */
const SVG_ELEMENTS = new Set(('svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textpath title desc metadata lineargradient radialgradient stop pattern clippath mask marker filter '
  + 'feblend fecolormatrix fecomponenttransfer fecomposite feconvolvematrix fediffuselighting fedisplacementmap fedistantlight fedropshadow feflood fefunca fefuncb fefuncg fefuncr fegaussianblur feimage femerge '
  + 'femergenode femorphology feoffset fepointlight fespecularlighting fespotlight fetile feturbulence style image switch animate animatetransform animatemotion mpath a view').split(' '));
/** A link may point at a part of the same document, or (on an image) at a raster picture carried inside it. */
const SVG_LINK = /^#|^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i;
const CSS_URL = /url\(\s*(?!["']?\s*(?:#|data:image\/(?:png|jpe?g|gif|webp|avif);base64,))/i;
/**
 * The one DOCTYPE an SVG may have: `svg`, then nothing, a PUBLIC pair or a SYSTEM literal, and no internal subset. A quoted literal cannot hold `>`, so the
 * declaration ends at the first `>` for this reader and for the browser alike; a looser pattern lets a `>` inside a literal desync them (the browser
 * reads the rest as the document, this reader as a comment), and a script hides behind a harmless-looking root.
 */
const Q = `(?:"[^">]*"|'[^'>]*')`;
const DOCTYPE_SRC = `<!doctype\\s+svg(?:\\s+public\\s+${Q}\\s+${Q}|\\s+system\\s+${Q})?\\s*>`;
const DOCTYPE = new RegExp(DOCTYPE_SRC, 'iy');
const SVG_REFUSED = { ok: false, why: 'That SVG contains scripts or embedded pages, so it can’t be used' } as const;

/** The text of a reference-bearing value as a browser reads it: numeric references decoded, the five named ones left as they are (a bare `&` or another name is refused by the caller). */
const decodeRefs = (v: string) => v.replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (_, h: string | undefined, d: string | undefined) => {
  const n = h ? parseInt(h, 16) : Number(d);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\ufffd';
});
const cssSafe = (css: string) => !/\\|@import|expression\s*\(|behavior\s*:|-moz-binding|javascript:|vbscript:/i.test(css) && !CSS_URL.test(css);

/** Whether the markup of an SVG holds only what is allowed. */
function svgAllowed(text: string): boolean {
  if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(text)) return false;   // a name the document would have to define, or a bare "&"
  const tag = /<(\/?)([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)((?:\s+[^\s=/<>"']+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
  const attr = /([^\s=/<>"']+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/g;
  let at = 0, depth = 0, roots = 0, css = '';   // css: the text of the <style> being read, comments left out, so a rule split by one is read whole
  const stack: string[] = [];
  while (at < text.length) {
    const lt = text.indexOf('<', at);
    const words = text.slice(at, lt < 0 ? text.length : lt);
    const inStyle = stack[stack.length - 1] === 'style';
    if (inStyle) css += decodeRefs(words);
    if (lt < 0) break;
    at = lt;
    const rest = text.slice(at, at + 12);
    if (rest.startsWith('<!--')) { const end = text.indexOf('-->', at + 4); if (end < 0) return false; at = end + 3; continue; }
    if (rest.startsWith('<![CDATA[')) {
      const end = text.indexOf(']]>', at + 9);
      if (end < 0) return false;
      if (inStyle) css += text.slice(at + 9, end);
      at = end + 3;
      continue;
    }
    if (rest.startsWith('<?')) { const end = text.indexOf('?>', at + 2); if (end < 0) return false; at = end + 2; continue; }
    if (/^<!doctype/i.test(rest)) { DOCTYPE.lastIndex = at; if (!DOCTYPE.test(text)) return false; at = DOCTYPE.lastIndex; continue; }   // no internal subset: no entities
    tag.lastIndex = at;
    const m = tag.exec(text);
    if (!m) return false;
    at = tag.lastIndex;
    const [, closing, qname, attrs, selfClosed] = m;
    const name = qname.slice(qname.indexOf(':') + 1).toLowerCase();
    if (!SVG_ELEMENTS.has(name)) return false;
    if (closing) { if (stack.pop() !== name || (name === 'style' && !cssSafe(css))) return false; css = ''; depth--; continue; }
    if (inStyle) return false;   // a style holds text only
    if (!depth && ++roots > 1) return false;
    if (!depth && name !== 'svg') return false;
    for (const [, an, dq, sq] of attrs.matchAll(attr)) {
      const key = an.toLowerCase(), value = decodeRefs(dq ?? sq ?? ''), plain = value.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
      if (key.startsWith('on') || /^xml:base$/.test(key)) return false;
      if (/(?:^|:)href$/.test(key) && !(name === 'image' || name === 'feimage' ? SVG_LINK : /^#/).test(plain)) return false;
      if (key === 'style' && !cssSafe(value)) return false;
      if (/javascript:|vbscript:|data:(?!image\/(?:png|jpe?g|gif|webp|avif);base64,)/i.test(plain)) return false;
      if (name.startsWith('animate') && key === 'attributename' && /^(?:xlink:)?href$|^on/i.test(plain)) return false;
    }
    if (!selfClosed) { stack.push(name); depth++; }
  }
  return roots === 1 && !stack.length;
}

function svgInfo(text: string): ImageInfo {
  if (!svgAllowed(text)) return SVG_REFUSED;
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
  if (new RegExp(`^(<\\?xml[^>]*>\\s*)?(<!--[\\s\\S]*?-->\\s*)*(${DOCTYPE_SRC}\\s*)?<svg\\b`, 'i').test(head)) return svgInfo(b.toString('utf8'));
  return { ok: false, why: NOT_AN_IMAGE };
}
