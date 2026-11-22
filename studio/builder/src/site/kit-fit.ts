/**
 * Does a kit element fit any site? Measured, not hoped: the kit's gallery is drawn under every real look on this machine
 * (site-specs/<slug>/look.json), on all four tones, at 1280 and 390 px, with JavaScript on and off and motion on and off, and
 * every piece is checked for what a person would notice:
 *
 * - colours follow the design: two opposite looks, and a painted colour that stays the same is hard-coded
 * - words read against what is really behind them, taken from the pixels (4.5:1; 3:1 when large), and drawn marks at 3:1
 * - the type is the site's two faces, the corners the site's corners
 * - nothing wider than its column, clipped, or laid over another label
 * - with no JavaScript everything is there and shown; with reduced motion nothing is left hidden or moving
 *
 * The check is itself checked: /kit/planted holds one bad piece per kind of mistake, and if any gets through, nothing else
 * this script says counts. An element that fails stays out of the catalog (blocks.ts). The Build measures each block on its
 * real site with the same code (`measureSection`, used by Inspector.fit).
 *
 *   bun run kit:fit [--base http://localhost:3210] [--looks a,b] [--pages /kit/charts,/kit/blocks] [--only piece,piece] [--out dir]
 *
 * Writes <out>/report.json and a picture of every look (<out>/index.html). Exit 0: all fit. 1: something doesn't.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { MARK_RATIO, TEXT_RATIO, siteLookSchema, type SiteLook } from 'studio-shared';
import { FONTS, type FontDef } from '../../../../tools/modctl/src/app/fonts.ts';
import { launch } from '../shoot.ts';
import { KIT_DIR, ROOT, arg } from './common.ts';
import { tokensCss } from './generate.ts';

export type Rgba = [number, number, number, number];
type Box = { x: number; y: number; w: number; h: number };
type RawText = { t: string; rgb: Rgba; op: number; lines: Box[]; px: number; weight: number; face: string; svg: boolean };
type RawMark = { tok: string; rgb: Rgba; op: number; w: number; h: number };
type RawPaint = { k: string; v: string };
/** One piece as the browser sees it, boxes relative to the element photographed. */
export type RawPiece = {
  name: string; box: Box; texts: RawText[]; marks: RawMark[]; ground: Rgba; paints: RawPaint[]; radii: { k: string; px: number; w: number; h: number }[];
  wide: string[]; clipped: string[]; hidden: string[]; drawn: number; words: number; faces: string[]; running: number;
};
export type FitCheck = 'colour' | 'contrast' | 'mark' | 'distinct' | 'font' | 'radius' | 'wide' | 'clipped' | 'overlap' | 'hidden' | 'empty' | 'moving' | 'error';
export type Misfit = { piece: string; check: FitCheck; what: string; value?: number };

const toLin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (c: number[]) => 0.2126 * toLin(c[0]) + 0.7152 * toLin(c[1]) + 0.0722 * toLin(c[2]);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const over = (c: Rgba | number[], alpha: number, bg: number[]) => [0, 1, 2].map((i) => c[i] * alpha + bg[i] * (1 - alpha));

/** Distance in OKLab: under about 0.04 two colours read as one. */
function labDistance(a: number[], b: number[]) {
  const lab = (c: number[]) => {
    const [r, g, bl] = c.map(toLin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const [x, y] = [lab(a), lab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/* ---------- in the browser ---------- */

/** Reads every piece under `root`. Runs in the page: it can't reach anything out here. */
function readPieces(arg: { root: string; piece: string }): RawPiece[] {
  const root = document.querySelector(arg.root);
  if (!root) return [];
  const anchor = root.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const toBox = (r: DOMRect): Box => ({ x: r.left - anchor.left, y: r.top - anchor.top, w: r.width, h: r.height });
  const faceOf = (v: string) => v.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  const html = getComputedStyle(document.documentElement);
  const faces = [html.getPropertyValue('--font-heading-face'), html.getPropertyValue('--font-body-face')].map(faceOf);
  const skipped = (el: Element) => !!el.closest('[data-fit-skip],title,desc,script,style,noscript,defs,clipPath,mask,linearGradient');
  const opacityOf = (el: Element) => { let o = 1; for (let a: Element | null = el; a; a = a.parentElement) o *= parseFloat(getComputedStyle(a).opacity || '1'); return o; };
  // Tailwind 3 hid a line with `clip`, Tailwind 4 with `clip-path`, and a table can't be narrower than its words
  const srOnly = (el: Element) => { for (let a: Element | null = el; a; a = a.parentElement) { const s = getComputedStyle(a); if (s.clip === 'rect(0px, 0px, 0px, 0px)' || s.clipPath === 'inset(50%)' || (s.position === 'absolute' && a.getBoundingClientRect().width <= 1)) return true; } return false; };
  // the later slides of a carousel and the answer of a closed question: there, but not to be seen until someone opens them
  const scrolledAway = (el: Element, r: DOMRect) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      const b = a.getBoundingClientRect();
      if (s.overflowX !== 'visible' && (r.left >= b.right - 1 || r.right <= b.left + 1)) return true;
      if (s.overflowY !== 'visible' && (r.top >= b.bottom - 1 || r.bottom <= b.top + 1)) return true;
    }
    return false;
  };
  const showing = (el: Element, rects: DOMRect[]) => {
    let [x0, y0, x1, y1] = [-Infinity, -Infinity, Infinity, Infinity];
    for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = a.getBoundingClientRect();
      if (s.overflowX !== 'visible') { x0 = Math.max(x0, b.left); x1 = Math.min(x1, b.right); }
      if (s.overflowY !== 'visible') { y0 = Math.max(y0, b.top); y1 = Math.min(y1, b.bottom); }
    }
    return rects.map((r) => new DOMRect(Math.max(r.left, x0), Math.max(r.top, y0), Math.max(0, Math.min(r.right, x1) - Math.max(r.left, x0)), Math.max(0, Math.min(r.bottom, y1) - Math.max(r.top, y0))));
  };
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgba = (c: string): Rgba => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = '#000';
    canvas.fillStyle = c;
    canvas.fillRect(0, 0, 1, 1);
    const d = canvas.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const clippedBy = (el: Element, top: Element) => { for (let a = el.parentElement; a && a !== top.parentElement; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === 'hidden' || o === 'clip' || o === 'auto' || o === 'scroll') return true; } return false; };
  const SHAPES = 'rect,path,circle,ellipse,line,polyline,polygon';
  const name = (el: Element) => `${el.tagName.toLowerCase()}${typeof (el as HTMLElement).className === 'string' && (el as HTMLElement).className ? `.${(el as HTMLElement).className.split(/\s+/).slice(0, 3).join('.')}` : ''}`;
  const pieces = root.matches(arg.piece) ? [root] : [...root.querySelectorAll(arg.piece)];
  return pieces.map((piece) => {
    const P = piece.getBoundingClientRect();
    const out: RawPiece = { name: piece.getAttribute('data-gallery-piece') ?? piece.getAttribute('data-section') ?? 'piece', box: toBox(P), texts: [], marks: [], ground: [255, 255, 255, 1], paints: [], radii: [], wide: [], clipped: [], hidden: [], drawn: 0, words: 0, faces, running: 0 };
    // what a chart stands on
    const probe = document.createElement('span');
    probe.style.color = 'var(--chart-ground, var(--canvas))';
    (piece.querySelector('.kit-chart') ?? piece.querySelector('[data-tone]') ?? piece).appendChild(probe);
    out.ground = rgba(getComputedStyle(probe).color);
    probe.remove();

    const walker = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? '').trim();
      const el = n.parentElement;
      if (!t || !el || skipped(el)) continue;
      const st = getComputedStyle(el);
      const range = document.createRange();
      range.selectNodeContents(n);
      // only what shows: words cut off by a box (a truncated cell) reach no further than the box does
      const rects = showing(el, [...range.getClientRects()]).filter((r) => r.width > 0.5 && r.height > 0.5);
      if (!rects.length || st.visibility === 'hidden' || srOnly(el) || scrolledAway(el, rects[0])) continue;
      out.words += t.split(/\s+/).length;
      const svg = el.closest('svg') as SVGSVGElement | null;
      const scale = svg?.viewBox?.baseVal?.width ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : 1;
      const op = opacityOf(el) * (svg ? parseFloat(st.fillOpacity || '1') : 1);
      if (op < 0.02) out.hidden.push(t.slice(0, 40));
      out.texts.push({ t: t.slice(0, 60), rgb: rgba(svg ? st.fill : st.color), op, lines: rects.slice(0, 4).map(toBox), px: parseFloat(st.fontSize) * scale, weight: parseInt(st.fontWeight, 10) || 400, face: faceOf(st.fontFamily), svg: !!svg });
      if (svg) {
        const s = svg.getBoundingClientRect();
        // the box of a line is taller than its letters: a face with a deep line box isn't running off anything. A chart lets a
        // word run a little past its edge (overflow: visible), so only more than that counts
        for (const r of rects) {
          const off = Math.max(s.left - r.left, r.right - s.right, s.top - (r.top + r.height * 0.22), r.bottom - r.height * 0.22 - s.bottom);
          if (off > 4) { out.clipped.push(`"${t.slice(0, 30)}" runs ${Math.round(off)} px off its drawing`); break; }
        }
      }
    }

    const all = [...piece.querySelectorAll('*')];
    all.forEach((el, i) => {
      if (skipped(el)) return;
      const st = getComputedStyle(el);
      if (st.display === 'none') return;
      const r = el.getBoundingClientRect();
      const inSvg = !!el.closest('svg');
      const allowed = !!el.closest('[data-fit-allow]');
      const say = (prop: string, v: string) => { if (!allowed && v && v !== 'none' && v !== 'rgba(0, 0, 0, 0)' && v !== 'transparent') out.paints.push({ k: `${i}:${el.tagName}:${prop}`, v }); };
      if (el.tagName === 'svg' && r.width > 1) out.drawn++;
      if (el.matches(SHAPES)) {
        const raw = el.getAttribute('style') ?? '';
        const shows = opacityOf(el);
        for (const prop of ['fill', 'stroke'] as const) {
          const c = st[prop];
          if (!c || c === 'none' || c.startsWith('url(')) continue;
          const tok = new RegExp(`${prop}:\\s*(?:var\\()?--chartory-([a-z0-9-]+)`).exec(raw)?.[1];
          // a label on a mark is black or white on purpose, and a drawing's default black is no paint at all
          if (!raw.includes('color(from') && (raw.includes(prop) || tok)) say(prop, c);
          if (tok) out.marks.push({ tok, rgb: rgba(c), op: shows * parseFloat((prop === 'fill' ? st.fillOpacity : st.strokeOpacity) || '1'), w: r.width, h: r.height });
        }
        out.drawn++;
      } else if (el.tagName === 'stop') say('stop', st.stopColor);
      else if (el.tagName === 'text' || el.tagName === 'tspan') { if (!(el.getAttribute('style') ?? '').includes('color(from')) say('fill', st.fill); }
      if (inSvg) {
        if (el.tagName === 'rect' && parseFloat(st.rx) > 0) out.radii.push({ k: `${i}:rect`, px: parseFloat(st.rx), w: r.width, h: r.height });
      } else {
        if (r.width <= 1 || r.height <= 1) return;
        say('background', st.backgroundColor);
        if (st.backgroundImage.includes('gradient')) say('backgroundImage', st.backgroundImage);
        if ([...el.childNodes].some((c) => c.nodeType === 3 && (c.textContent ?? '').trim())) say('color', st.color);
        for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) if (parseFloat(st[`border${side}Width`]) > 0 && st[`border${side}Style`] !== 'none') say(`border${side}`, st[`border${side}Color`]);
        if (st.boxShadow !== 'none') say('shadow', st.boxShadow);
        const rad = parseFloat(st.borderTopLeftRadius);
        if (rad > 0 && !allowed) out.radii.push({ k: `${i}:${el.tagName}`, px: st.borderTopLeftRadius.endsWith('%') ? 999 : rad, w: r.width, h: r.height });
        // a canvas is drawn content too (a clip drawn as tiles, a scrubbed sequence)
        if (el.matches('img,picture,video,iframe,svg,canvas')) out.drawn++;
        const o = st.overflowX;
        // an app's long name may end in "…" when its full words are on it (a title): that is cut short on purpose, not lost
        const shortened = st.textOverflow === 'ellipsis' && !!((el as HTMLElement).title || el.closest('[title]'));
        if ((o === 'hidden' || o === 'clip') && !shortened && (el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1 && [...el.childNodes].some((c) => c.nodeType === 3 && (c.textContent ?? '').trim())) out.clipped.push(`"${(el.textContent ?? '').trim().slice(0, 30)}" is cut off`);
      }
      if (r.width > 0 && (r.right > P.right + 1 || r.left < P.left - 1 || r.right > vw + 1) && st.position !== 'fixed' && !el.closest('[data-marquee],[aria-roledescription="carousel"],[data-fit-scrolls]') && !clippedBy(el, piece) && !inSvg) out.wide.push(`${name(el)} is ${Math.round(r.width)} px, in a piece of ${Math.round(P.width)} px`);
    });
    out.running = (piece as HTMLElement).getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity && !(a.effect as KeyframeEffect).target?.closest('[data-marquee]')).length;
    // every drawn mark that is still invisible, whatever hid it
    for (const m of piece.querySelectorAll('.cm')) if (getComputedStyle(m).display !== 'none' && m.getBoundingClientRect().width > 0 && opacityOf(m) < 0.02) { out.hidden.push('a mark of the drawing'); break; }
    out.clipped = [...new Set(out.clipped)].slice(0, 4);
    out.wide = [...new Set(out.wide)].slice(0, 3);
    return out;
  });
}

/* ---------- pixels: a blank tab decodes the pictures, so nothing needs installing ---------- */

const DECODER = `
window.__img = {};
window.__load = async (id, b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0);
  window.__img[id] = x.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
};
window.__drop = (id) => { delete window.__img[id]; };
/*
 * What is behind one line of words. The commonest colour in its box other than the words' own, and any other that fills a good
 * part of it (words straddling two grounds). The soft edges of the letters are mixes of those two, so they don't count.
 */
window.__behind = (id, jobs) => {
  const img = window.__img[id];
  const near = (p, a, b) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / len));
    return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1], p[2] - a[2] - t * d[2]) < 28;
  };
  return jobs.map(({ box, rgb }) => {
    const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y));
    const x1 = Math.min(img.width, Math.ceil(box.x + box.w)), y1 = Math.min(img.height, Math.ceil(box.y + box.h));
    const exact = new Map(), rough = new Map();
    let total = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4, r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
      total++;
      if (Math.abs(r - rgb[0]) <= 6 && Math.abs(g - rgb[1]) <= 6 && Math.abs(b - rgb[2]) <= 6) continue;
      const k = (r << 16) | (g << 8) | b;
      exact.set(k, (exact.get(k) || 0) + 1);
      const q = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      rough.set(q, (rough.get(q) || 0) + 1);
    }
    if (!total) return null;
    const of = (k) => [(k >> 16) & 255, (k >> 8) & 255, k & 255];
    const ranked = [...exact].sort((a, b) => b[1] - a[1]);
    if (ranked.length && ranked[0][1] / total >= 0.15) {
      const first = of(ranked[0][0]);
      return [first, ...ranked.slice(1).filter(([, n]) => n / total >= 0.15).map(([k]) => of(k)).filter((c) => !near(c, rgb, first))];
    }
    /* over a picture no one colour fills the box: the common tones of it stand in */
    const tone = ([q]) => [((q >> 8) & 15) * 17, ((q >> 4) & 15) * 17, (q & 15) * 17];
    const common = [...rough].filter(([, n]) => n / total >= 0.1).map(tone);
    if (common.length) return common;
    /* a busy picture (leaves, a street) has no tone that common: its six commonest stand in, rather than nothing (which
       would read as words on their own colour) */
    return [...rough].sort((a, b) => b[1] - a[1]).slice(0, 6).filter(([, n]) => n / total >= 0.01).map(tone);
  });
};
window.__same = (a, b, boxes) => boxes.map((box) => {
  const A = window.__img[a], B = window.__img[b];
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(A.width, B.width, Math.ceil(box.x + box.w)), y1 = Math.min(A.height, B.height, Math.ceil(box.y + box.h));
  let changed = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * A.width + x) * 4;
    if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 24) changed++;
  }
  return changed;
});`;

export class Pixels {
  private page: Promise<Page> | null = null;
  private n = 0;
  constructor(private readonly context: BrowserContext) {}
  private tab() {
    this.page ??= (async () => {
      const page = await this.context.newPage();
      await page.setContent('<!doctype html><title>decoder</title>');
      await page.addScriptTag({ content: DECODER });
      return page;
    })();
    return this.page;
  }
  async load(png: Buffer): Promise<string> {
    const tab = await this.tab();
    const id = `i${this.n++}`;
    await tab.evaluate(([i, b]) => (window as never as { __load(a: string, b: string): Promise<void> }).__load(i, b), [id, png.toString('base64')] as const);
    return id;
  }
  async behind(id: string, jobs: { box: Box; rgb: number[] }[]): Promise<(number[][] | null)[]> {
    return (await this.tab()).evaluate(([i, j]) => (window as never as { __behind(a: unknown, b: unknown): (number[][] | null)[] }).__behind(i, j), [id, jobs] as const);
  }
  async changed(a: string, b: string, boxes: Box[]): Promise<number[]> {
    return (await this.tab()).evaluate(([x, y, z]) => (window as never as { __same(a: unknown, b: unknown, c: unknown): number[] }).__same(x, y, z), [a, b, boxes] as const);
  }
  async drop(id: string) {
    await (await this.tab()).evaluate((i) => (window as never as { __drop(a: string): void }).__drop(i), id);
  }
  async close() {
    if (this.page) await (await this.page).close().catch(() => undefined);
    this.page = null;
  }
}

/* ---------- what counts as a misfit ---------- */

/** Marks that carry the data: they must stand out from the ground. */
const STRONG = /^(?:data-primary|data-cat-[12]|data-seq-6|status-(?:success|danger|warning|info))$/;
/** Quiet on purpose: the track behind a bar, grid lines, card chrome. */
const QUIET = /^(?:data-track|data-idle|data-area|composer|stroke|chip|status-.*-bg|text-|surface)/;
const large = (t: RawText) => t.px >= 24 || (t.px >= 18.66 && t.weight >= 700);
/** Words smaller than this, on a real screen, aren't there for reading. */
const MIN_PX = 9;

/** Everything measurable on one piece, with its pixels. `planted` shape: one misfit a check. */
export async function judge(pieces: RawPiece[], pixels: Pixels, id: string): Promise<Misfit[]> {
  const out: Misfit[] = [];
  const jobs: { box: Box; rgb: number[]; text: RawText; piece: RawPiece }[] = [];
  for (const p of pieces) {
    const say = (check: FitCheck, what: string, value?: number) => out.push({ piece: p.name, check, what, ...(value === undefined ? {} : { value }) });
    if (!p.words && !p.drawn) say('empty', 'there is nothing in it');
    for (const w of p.wide) say('wide', w);
    for (const c of p.clipped) say('clipped', c);
    for (const h of new Set(p.hidden)) say('hidden', `"${h}" never shows`);
    for (const t of p.texts) {
      if (!p.faces.includes(t.face)) say('font', `"${t.t}" is set in ${t.face}, not the site's ${p.faces.join(' or ')}`);
      if (t.px < MIN_PX && t.op > 0.02) say('contrast', `"${t.t}" is only ${t.px.toFixed(1)} px on the screen`, t.px);
      if (t.op > 0.02) for (const box of t.lines) if (box.w >= 2 && box.h >= 2) jobs.push({ box, rgb: t.rgb.slice(0, 3), text: t, piece: p });
    }
    // labels laid on top of each other
    const lines = p.texts.filter((t) => t.op > 0.02).flatMap((t, i) => t.lines.map((b) => ({ i, t: t.t, x0: b.x + 1, x1: b.x + b.w - 1, y0: b.y + b.h * 0.25, y1: b.y + b.h * 0.75 })));
    let overlaps = 0;
    for (let a = 0; a < lines.length && overlaps < 3; a++) for (let b = a + 1; b < lines.length && overlaps < 3; b++) {
      const [x, y] = [lines[a], lines[b]];
      if (x.i !== y.i && x.x0 < y.x1 && y.x0 < x.x1 && x.y0 < y.y1 && y.y0 < x.y1) { overlaps++; say('overlap', `"${x.t}" lies over "${y.t}"`); }
    }
    // the drawing: a data colour's strongest use has to stand out; lighter steps of it (a ribbon, a tile by rank) only have to show
    const seen = new Map<string, number[]>();
    const best = new Map<string, number>();
    for (const m of p.marks) {
      if (QUIET.test(m.tok) || (m.w < 1.5 && m.h < 1.5)) continue;
      const c = over(m.rgb, m.rgb[3] * m.op, p.ground);
      const r = ratio(c, p.ground);
      best.set(m.tok, Math.max(best.get(m.tok) ?? 0, r));
      if (r < 1.1 && m.op >= 0.5) say('mark', `a mark in ${m.tok} can't be seen (${r.toFixed(2)}:1)`, r);
      if (/^data-cat-/.test(m.tok) && m.op >= 0.99) seen.set(m.tok, c);
    }
    for (const [tok, r] of best) if (STRONG.test(tok) && r < MARK_RATIO) say('mark', `${tok} is ${r.toFixed(2)}:1 on its ground at its strongest, and needs ${MARK_RATIO}:1`, r);
    const cats = [...seen];
    for (let a = 0; a < cats.length; a++) for (let b = a + 1; b < cats.length; b++) {
      const d = labDistance(cats[a][1], cats[b][1]);
      if (d < 0.035) say('distinct', `${cats[a][0]} and ${cats[b][0]} look the same (${d.toFixed(3)})`, d);
    }
  }
  if (jobs.length) {
    const seen = await pixels.behind(id, jobs.map(({ box, rgb }) => ({ box, rgb })));
    jobs.forEach((j, i) => {
      const need = large(j.text) ? MARK_RATIO : TEXT_RATIO;
      const c = (bg: number[]) => ratio(over(j.text.rgb, j.text.rgb[3] * j.text.op, bg), bg);
      // a line the picture doesn't cover says nothing: only a line whose box is really all the words' own colour is invisible
      if (seen[i] === null) return;
      const worst = seen[i].length ? Math.min(...seen[i].map(c)) : 1;
      if (worst < need) out.push({ piece: j.piece.name, check: 'contrast', what: `"${j.text.t}" is ${worst.toFixed(2)}:1 against what is behind it, and needs ${need}:1`, value: worst });
    });
  }
  return out;
}

/** What differs between the same page under two opposite looks. A colour or corner that stays is not the site's. */
export function judgeOpposites(a: RawPiece[], b: RawPiece[]): Misfit[] {
  const out: Misfit[] = [];
  for (const x of a) {
    const y = b.find((p) => p.name === x.name);
    if (!y) continue;
    const other = new Map(y.paints.map((p) => [p.k, p.v]));
    const stuck = x.paints.filter((p) => other.get(p.k) === p.v);
    for (const p of stuck.slice(0, 3)) out.push({ piece: x.name, check: 'colour', what: `${p.k.split(':').slice(1).join(' ')} stays ${p.v} under opposite looks: it is hard-coded` });
    const corners = new Map(y.radii.map((r) => [r.k, r.px]));
    for (const r of x.radii) {
      if (corners.get(r.k) !== r.px) continue;
      // a dot or an avatar is round on every site
      const round = r.px >= Math.min(r.w, r.h) / 2 && Math.abs(r.w - r.h) < 1;
      if (!round) { out.push({ piece: x.name, check: 'radius', what: `${r.k.split(':')[1]} keeps a ${r.px} px corner under opposite looks: it isn't the site's` }); break; }
    }
  }
  return out;
}

/* ---------- looks ---------- */

export type FitLook = { name: string; look: SiteLook; css: string; faces: [string, string]; fonts: string };

/** A sticky header would lie across every picture of what is under it. */
export const NO_CHROME = 'body header { position: static !important; visibility: hidden !important; } nextjs-portal { display: none !important; }';

export function fitLook(name: string, look: SiteLook): FitLook {
  const def = (k: string): FontDef => (FONTS as Record<string, FontDef>)[k] ?? (FONTS as Record<string, FontDef>).inter;
  const face = (d: FontDef) => d.google.replace(/_/g, ' ');
  const [h, b] = [face(def(look.type.heading)), face(def(look.type.body))];
  const family = (f: string) => `family=${encodeURIComponent(f)}:wght@400;500;600;700`;
  return {
    name, look, faces: [h, b],
    // next/font puts its variables on a class of <html>, which :root ties with, and this comes later
    css: `${tokensCss(look)}\n:root { --font-heading-face: '${h}' !important; --font-body-face: '${b}' !important; }\n${NO_CHROME}`,
    fonts: `https://fonts.googleapis.com/css2?${family(h)}&${family(b)}&display=swap`,
  };
}

const look = (v: unknown) => siteLookSchema.parse(v);
/** Two looks opposite in every way a site can differ: what doesn't change between them doesn't come from the look. */
const OPPOSITES: [FitLook, FitLook] = [
  fitLook('opposite-a', look({ palette: { light: { canvas: '#fdf6e3', surface: '#eee8d5', ink: '#1b1b3a', muted: '#57577a', accent: '#c2185b', accentInk: '#ffffff', rule: '#d9cfb8' } }, type: { heading: 'playfair', body: 'source-serif', scale: 'calm' }, shape: { radius: 0, buttons: 'square' } })),
  fitLook('opposite-b', look({ palette: { light: { canvas: '#0b1e14', surface: '#15301f', ink: '#e6f7ec', muted: '#9cc4ab', accent: '#38d9a9', accentInk: '#06291c', rule: '#2c5a3f' } }, type: { heading: 'space-grotesk', body: 'inter', scale: 'display' }, shape: { radius: 20, buttons: 'pill' } })),
];

function realLooks(only?: string): FitLook[] {
  const dir = path.join(ROOT, 'site-specs');
  const want = only?.split(',').filter(Boolean);
  const seen = new Set<string>();
  return readdirSync(dir).filter((s) => existsSync(path.join(dir, s, 'look.json')) && (!want || want.includes(s))).flatMap((s) => {
    try {
      const l = look(JSON.parse(readFileSync(path.join(dir, s, 'look.json'), 'utf8')));
      // the same look twice proves nothing new
      const same = JSON.stringify([l.palette, l.type, l.shape]);
      if (seen.has(same)) return [];
      seen.add(same);
      return [fitLook(s, l)];
    } catch { return []; }
  });
}

/** The look goes into the HTML as it arrives: with JavaScript off, addStyleTag and the page's own timers never finish. */
export async function wear(page: Page, base: string, route: string, l: FitLook) {
  await page.route((u) => u.pathname === route, async (r) => {
    const res = await fetch(base + route);
    const html = (await res.text()).replace('</head>', `<link rel="stylesheet" href="${l.fonts}"><style>${l.css}</style></head>`);
    await r.fulfill({ status: res.status, contentType: 'text/html; charset=utf-8', body: html });
  });
}

/** Text is measured in its real face. */
export async function fontsIn(page: Page, l: FitLook) {
  const fonts = page.evaluate((faces) => Promise.all(faces.flatMap((f) => ['400 16px', '600 16px'].map((w) => document.fonts.load(`${w} "${f}"`)))).then(() => undefined), l.faces).catch(() => undefined);
  await Promise.race([fonts, page.waitForTimeout(2500)]);
}

async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const step = Math.max(300, innerHeight * 0.7);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) { window.scrollTo(0, y); await wait(70); }
    window.scrollTo(0, 0);
  });
}

/* ---------- one section of a real site: what Inspector.fit runs ---------- */

/** One rendered section (its `data-section`), photographed and measured as it stands on its own site. */
export async function measureSection(page: Page, pixels: Pixels, id: string, self = false): Promise<{ raw: RawPiece[]; misfits: Misfit[]; missing?: boolean }> {
  const target = page.locator(self ? `[data-section="${id}"]` : `[data-section="${id}"] > *`).first();
  // a page that didn't render says nothing about the block: the final visit deals with the page
  if (!(await target.count())) return { raw: [], misfits: [], missing: true };
  await target.evaluate((el) => {
    el.setAttribute('data-fit-root', '');
    el.setAttribute('data-gallery-piece', el.parentElement?.getAttribute('data-section') ?? '');
  });
  const raw = await page.evaluate(readPieces, { root: '[data-fit-root]', piece: '[data-fit-root]' });
  const shot = await target.screenshot();
  const img = await pixels.load(shot);
  try {
    // a pinned step's counter is hidden until its turn by design, and the Build's own visit reports parts that never appear
    return { raw, misfits: (await judge(raw, pixels, img)).filter((m) => m.check !== 'hidden') };
  } finally {
    await pixels.drop(img);
    await target.evaluate((el) => { el.removeAttribute('data-fit-root'); el.removeAttribute('data-gallery-piece'); }).catch(() => undefined);
  }
}

/* ---------- the run ---------- */

const WIDTHS = [{ name: 'desktop', width: 1280, height: 800, mobile: false }, { name: 'phone', width: 390, height: 844, mobile: true }] as const;
type Width = (typeof WIDTHS)[number]['name'];
type Pass = 'still' | 'no-js' | 'motion';
type Found = Misfit & { look: string; width: Width; pass: Pass; tone: string; page: string };

const TABS = 6;

type Contexts = Record<Width, Record<Pass, BrowserContext>>;

async function openContexts(browser: Browser): Promise<Contexts> {
  const make = async (w: (typeof WIDTHS)[number], pass: Pass) => browser.newContext({
    viewport: { width: w.width, height: w.height }, deviceScaleFactor: 1, isMobile: w.mobile, hasTouch: w.mobile, colorScheme: 'light',
    javaScriptEnabled: pass !== 'no-js', reducedMotion: pass === 'motion' ? 'no-preference' : 'reduce',
  });
  const out = {} as Contexts;
  for (const w of WIDTHS) out[w.name] = { still: await make(w, 'still'), 'no-js': await make(w, 'no-js'), motion: await make(w, 'motion') };
  return out;
}

const tonesOf = (page: Page): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('[data-gallery-tone]')].map((e) => e.getAttribute('data-gallery-tone')!));
const rootOf = (tone: string) => `[data-gallery-tone="${tone}"]`;

/** A very long page is photographed in parts: a browser's picture has a limit, well above this. */
function chunksOf(pieces: RawPiece[], most = 6000): RawPiece[][] {
  const out: RawPiece[][] = [];
  let run: RawPiece[] = [];
  for (const p of pieces) {
    if (run.length && p.box.y + p.box.h - run[0].box.y > most) { out.push(run); run = []; }
    run.push(p);
  }
  if (run.length) out.push(run);
  return out;
}

const movedBy = (p: RawPiece, dy: number): RawPiece => ({ ...p, box: { ...p.box, y: p.box.y + dy }, texts: p.texts.map((t) => ({ ...t, lines: t.lines.map((b) => ({ ...b, y: b.y + dy })) })) });

/** One page of the gallery under one look at one width, in one state. */
async function visit(base: string, route: string, l: FitLook, width: Width, pass: Pass, cx: Contexts, pixels: Pixels, keep: { raw?: Map<string, RawPiece[]>; shots?: string; only?: Set<string>; still?: boolean } = {}): Promise<Found[]> {
  const page = await cx[width][pass].newPage();
  const errors = new Set<string>();
  page.on('pageerror', (e) => errors.add(e.message.slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|fonts\.g/.test(m.text())) errors.add(m.text().slice(0, 200)); });
  const found: Found[] = [];
  const add = (tone: string, ms: Misfit[]) => { for (const m of ms) if (!keep.only || keep.only.has(m.piece)) found.push({ ...m, look: l.name, width, pass, tone, page: route }); };
  try {
    await wear(page, base, route, l);
    await page.goto(base + route, { waitUntil: 'load', timeout: 120_000 });
    if (pass !== 'no-js') { await fontsIn(page, l); await scrollThrough(page); }
    await page.waitForTimeout(pass === 'motion' ? 1800 : pass === 'no-js' ? 400 : 250);
    for (const tone of await tonesOf(page)) {
      const pieces = (await page.evaluate(readPieces, { root: rootOf(tone), piece: '[data-gallery-piece]' })).filter((p) => !keep.only || keep.only.has(p.name));
      if (pass === 'still') {
        keep.raw?.set(tone, pieces);
        const at = await page.locator(rootOf(tone)).evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width }; });
        let part = 0;
        for (const chunk of chunksOf(pieces)) {
          const top = Math.min(...chunk.map((p) => p.box.y));
          const clip = { x: at.x, y: at.y + top, width: at.w, height: Math.max(...chunk.map((p) => p.box.y + p.box.h)) - top };
          const shot = await page.screenshot({ fullPage: true, clip });
          const id = await pixels.load(shot);
          const moved = chunk.map((p) => movedBy(p, -top));
          add(tone, await judge(moved, pixels, id));
          if (keep.shots && width === 'desktop') { mkdirSync(path.join(keep.shots, l.name), { recursive: true }); writeFileSync(path.join(keep.shots, l.name, `${route.replace(/\W+/g, '-')}-${tone}-${part++}.png`), shot); }
          // nothing moves with reduced motion: the same picture a moment later
          if (keep.still) {
            await page.waitForTimeout(700);
            const next = await pixels.load(await page.screenshot({ fullPage: true, clip }));
            const changed = await pixels.changed(id, next, moved.map((p) => p.box));
            if (changed.some((n) => n > 60)) {
              // a late font or picture changes a page once; what moves goes on moving
              await page.waitForTimeout(700);
              const later = await pixels.load(await page.screenshot({ fullPage: true, clip }));
              const still = await pixels.changed(next, later, moved.map((p) => p.box));
              moved.forEach((p, i) => { if (changed[i] > 60 && still[i] > 60) add(tone, [{ piece: p.name, check: 'moving', what: `${still[i]} pixels changed with reduced motion on` }]); });
              await pixels.drop(later);
            }
            await pixels.drop(next);
          }
          await pixels.drop(id);
        }
      } else {
        add(tone, pieces.flatMap((p) => [
          ...(!p.words && !p.drawn ? [{ piece: p.name, check: 'empty' as const, what: pass === 'no-js' ? 'it isn\'t in the server\'s HTML' : 'there is nothing in it' }] : []),
          ...[...new Set(p.hidden)].map((h) => ({ piece: p.name, check: 'hidden' as const, what: `"${h}" never shows ${pass === 'no-js' ? 'without JavaScript' : 'once the motion has played'}` })),
          ...p.wide.map((w) => ({ piece: p.name, check: 'wide' as const, what: w })),
          ...(pass === 'motion' && p.running ? [{ piece: p.name, check: 'moving' as const, what: `${p.running} animations never end` }] : []),
        ]));
      }
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) add('page', [{ piece: 'page', check: 'wide', what: `the page scrolls sideways by ${overflow} px` }]);
    for (const e of errors) add('page', [{ piece: 'page', check: 'error', what: e }]);
  } catch (e) {
    add('page', [{ piece: 'page', check: 'error', what: `the page failed: ${(e as Error).message.split('\n')[0].slice(0, 200)}` }]);
  } finally {
    await page.close().catch(() => undefined);
  }
  return found;
}

async function pool<T>(jobs: (() => Promise<T>)[], size: number, each?: (done: number) => void): Promise<T[]> {
  const out: T[] = [];
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]();
      each?.(++done);
    }
  }));
  return out;
}

/** The gallery of planted misfits: each must fail the check named for it. */
const PLANTED: Record<string, FitCheck> = {
  'hard-colour': 'colour', 'low-contrast': 'contrast', 'faint-mark': 'mark', 'same-categories': 'distinct', 'wrong-font': 'font', 'hard-radius': 'radius',
  'too-wide': 'wide', 'clipped-text': 'clipped', 'overlapping-labels': 'overlap', 'hidden-forever': 'hidden', 'client-only': 'empty', 'moving': 'moving',
  'tiny-words': 'contrast',
};

async function proveTheCheck(base: string, cx: Contexts, pixels: Pixels): Promise<string[]> {
  const raws: [Map<string, RawPiece[]>, Map<string, RawPiece[]>] = [new Map(), new Map()];
  const found = (await Promise.all([
    visit(base, '/kit/planted', OPPOSITES[0], 'desktop', 'still', cx, pixels, { raw: raws[0], still: true }),
    visit(base, '/kit/planted', OPPOSITES[1], 'desktop', 'still', cx, pixels, { raw: raws[1] }),
    visit(base, '/kit/planted', OPPOSITES[0], 'desktop', 'no-js', cx, pixels),
    visit(base, '/kit/planted', OPPOSITES[0], 'desktop', 'motion', cx, pixels),
  ])).flat();
  const opposite = [...raws[0].keys()].flatMap((t) => judgeOpposites(raws[0].get(t)!, raws[1].get(t) ?? []));
  const all: Misfit[] = [...found, ...opposite];
  const broken = found.filter((f) => f.check === 'error');
  if (broken.length) return [...new Set(broken.map((f) => `the planted page itself failed: ${f.what}`))];
  const missed: string[] = [];
  for (const [piece, check] of Object.entries(PLANTED)) if (!all.some((m) => m.piece === piece && m.check === check)) missed.push(`${piece} should fail "${check}" and didn't. It failed: ${[...new Set(all.filter((m) => m.piece === piece).map((m) => m.check))].join(', ') || 'nothing'}`);
  return missed;
}

async function startKit(): Promise<{ base: string; stop: () => void }> {
  const port = 3219;
  console.log('building the kit for production');
  const built = spawnSync('bun', ['run', 'build'], { cwd: KIT_DIR, encoding: 'utf8' });
  if (built.status !== 0) throw new Error(`the kit doesn't build:\n${(built.stdout + built.stderr).split('\n').slice(-30).join('\n')}`);
  const child: ChildProcess = spawn(path.join(KIT_DIR, 'node_modules', '.bin', 'next'), ['start', '-p', String(port)], { cwd: KIT_DIR, stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(1500) })).status < 500) return { base, stop: () => child.kill() }; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  child.kill();
  throw new Error('the kit did not start');
}

async function main() {
  const out = arg('out') ?? path.join(ROOT, 'gen-sites', '.kit-fit');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const kit = arg('base') ? { base: arg('base')!, stop: () => undefined } : await startKit();
  const routes = (arg('pages') ?? '/kit/charts,/kit/chart-rows,/kit/blocks,/kit/effects').split(',').filter(Boolean);
  const only = arg('only') ? new Set(arg('only')!.split(',')) : undefined;
  const looks = realLooks(arg('looks'));
  const browser = await launch();
  const started = Date.now();
  let failed = false;
  try {
    const cx = await openContexts(browser);
    const pixels = new Pixels(cx.desktop.still);
    const missed = await proveTheCheck(kit.base, cx, pixels);
    if (missed.length) {
      console.log(`THE CHECK CAN'T BE TRUSTED: it let planted misfits through.\n${missed.map((m) => `  - ${m}`).join('\n')}`);
      process.exitCode = 1;
      return;
    }
    console.log(`the check caught all ${Object.keys(PLANTED).length} planted misfits`);

    const all: Found[] = [];
    // colours and corners: the same pages under two opposite looks
    for (const route of routes) for (const width of ['desktop', 'phone'] as const) {
      const raws: [Map<string, RawPiece[]>, Map<string, RawPiece[]>] = [new Map(), new Map()];
      const [a, b] = await Promise.all(OPPOSITES.map((l, i) => visit(kit.base, route, l, width, 'still', cx, pixels, { raw: raws[i], only, still: i === 0 })));
      all.push(...a, ...b);
      for (const tone of raws[0].keys()) all.push(...judgeOpposites(raws[0].get(tone)!, raws[1].get(tone) ?? []).map((m) => ({ ...m, look: 'opposites', width, pass: 'still' as const, tone, page: route })));
    }
    // every real look, every state
    const jobs = looks.flatMap((l) => routes.flatMap((route) => WIDTHS.flatMap((w) => (['still', 'no-js', 'motion'] as const).map((pass) => () => visit(kit.base, route, l, w.name, pass, cx, pixels, { only, ...(pass === 'still' && w.name === 'desktop' ? { shots: out } : {}) })))));
    const results = await pool(jobs, TABS, (d) => { if (d % 12 === 0) console.log(`  ${d} of ${jobs.length} visits, ${Math.round((Date.now() - started) / 1000)} s`); });
    all.push(...results.flat());
    await pixels.close();

    failed = report(all, looks, routes, out, Date.now() - started);
    process.exitCode = failed ? 1 : 0;
  } finally {
    await browser.close().catch(() => undefined);
    kit.stop();
  }
}

function report(all: Found[], looks: FitLook[], routes: string[], out: string, ms: number): boolean {
  const byCheck = new Map<string, Found[]>();
  for (const f of all) byCheck.set(f.check, [...(byCheck.get(f.check) ?? []), f]);
  const pieces = new Map<string, Found[]>();
  for (const f of all) pieces.set(f.piece, [...(pieces.get(f.piece) ?? []), f]);
  writeFileSync(path.join(out, 'report.json'), JSON.stringify({ when: new Date().toISOString(), looks: looks.map((l) => l.name), routes, misfits: all }, null, 1));
  // a page to look through by eye
  const rows = looks.map((l) => {
    const dir = path.join(out, l.name);
    const shots = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')) : [];
    return `<h2>${l.name}: ${l.faces.join(' + ')}, ${l.look.palette.light.canvas}, ${l.look.palette.light.accent}</h2><div class=r>${shots.map((f) => `<a href="${l.name}/${f}"><img loading=lazy src="${l.name}/${f}" title="${f}"></a>`).join('')}</div>`;
  }).join('\n');
  writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset=utf8><title>kit fit</title><style>body{font:14px system-ui;margin:24px}.r{display:flex;gap:8px;align-items:flex-start;overflow-x:auto}img{width:520px;display:block}</style><h1>Every look, every tone</h1>${rows}`);

  console.log(`\n${looks.length} looks, ${routes.join(' ')}, ${Math.round(ms / 1000)} s`);
  if (!all.length) { console.log('everything fits'); console.log(`pictures: ${path.join(out, 'index.html')}`); return false; }
  console.log(`${all.length} misfits:`);
  for (const [check, list] of [...byCheck].sort((a, b) => b[1].length - a[1].length)) {
    const worst = list.filter((f) => f.value !== undefined).sort((a, b) => a.value! - b.value!)[0];
    console.log(`  ${check}: ${list.length}${worst ? `, worst ${worst.value!.toFixed(2)}` : ''}, in ${new Set(list.map((f) => f.piece)).size} pieces, ${new Set(list.map((f) => f.look)).size} looks`);
  }
  console.log('by piece:');
  for (const [piece, list] of [...pieces].sort((a, b) => b[1].length - a[1].length).slice(0, 40)) {
    const kinds = new Map<string, number>();
    for (const f of list) kinds.set(f.check, (kinds.get(f.check) ?? 0) + 1);
    const eg = list[0];
    console.log(`  ${piece}: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}\n      e.g. [${eg.look}, ${eg.width}, ${eg.pass}, ${eg.tone}] ${eg.what}`);
  }
  console.log(`\nreport: ${path.join(out, 'report.json')}\npictures: ${path.join(out, 'index.html')}`);
  return true;
}

if (import.meta.main) {
  main().catch((e) => { console.error((e as Error).stack ?? e); process.exit(1); });
}
