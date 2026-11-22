/**
 * The site Look: one site's palette (light, and dark when it has one), type, shape, motion character, logo
 * and imagery. The Plan stage's look agent writes it; the build turns it into CSS variables and fonts.
 */
import { z } from 'zod';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a #rrggbb colour');

export const paletteSchema = z.object({
  canvas: hex, surface: hex, ink: hex, muted: hex, accent: hex, accentInk: hex, rule: hex,
});

export const siteLookSchema = z.object({
  v: z.literal(1).default(1),
  /** One line: "Warm limestone and ink, a confident serif, slow reveals." */
  summary: z.string().default(''),
  /** The character in a few words: "quiet, architectural, precise". */
  character: z.string().default(''),
  palette: z.object({ light: paletteSchema, dark: paletteSchema.optional() }),
  type: z.object({
    /** Keys of the font catalog (tools/modctl/src/app/fonts.ts). */
    heading: z.string().min(1),
    body: z.string().min(1),
    scale: z.enum(['calm', 'editorial', 'display']).default('editorial'),
  }),
  shape: z.object({ radius: z.number().min(0).max(28).default(8), buttons: z.enum(['square', 'rounded', 'pill']).default('rounded') }).default({ radius: 8, buttons: 'rounded' }),
  motion: z.object({
    personality: z.enum(['calm', 'editorial', 'kinetic']).default('editorial'),
    signature: z.array(z.string()).default([]),
    smoothScroll: z.boolean().default(true),
  }).default({ personality: 'editorial', signature: [], smoothScroll: true }),
  logo: z.object({ asset: z.string().optional(), mode: z.enum(['image', 'wordmark']).default('wordmark') }).default({ mode: 'wordmark' }),
  imagery: z.string().default(''),
  /** How the site treats headings, labels, rules, links, numerals and spacing: what keeps parallel writers one voice. */
  language: z.string().default(''),
  /** The language as classes, for the sections no writer writes: how headings, item titles and figures are set. Token utilities only. */
  voice: z.object({ heading: z.string().default(''), title: z.string().default(''), figure: z.string().default('') }).optional(),
});


export type SiteLook = z.infer<typeof siteLookSchema>;
export type SitePalette = z.infer<typeof paletteSchema>;

function luminance(h: string) {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** WCAG contrast ratio of two #rrggbb colours (1–21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function toOklab(h: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(h.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function oklabToLinear([L, a, b]: [number, number, number]): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

function fromOklab(lab: [number, number, number]): string {
  return `#${oklabToLinear(lab).map((v) => Math.round(Math.min(1, Math.max(0, toGamma(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** What CSS's color-mix(in oklab, a p%, b) gives: p is 0 to 100. */
export function mixColours(a: string, b: string, p: number): string {
  const [x, y] = [toOklab(a), toOklab(b)];
  const t = p / 100;
  return fromOklab([x[0] * t + y[0] * (1 - t), x[1] * t + y[1] * (1 - t), x[2] * t + y[2] * (1 - t)]);
}

/** How far apart two colours are in OKLab. */
export function labDistance(a: string, b: string): number {
  const [x, y] = [toOklab(a), toOklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** The same hue and as much of its colourfulness as the screen can show, at another lightness. */
function atLightness(colour: string, L: number): string {
  const [, a, b] = toOklab(colour);
  for (let keep = 1; keep > 0; keep -= 0.04) {
    if (oklabToLinear([L, a * keep, b * keep]).every((v) => v >= -0.001 && v <= 1.001)) return fromOklab([L, a * keep, b * keep]);
  }
  return fromOklab([L, 0, 0]);
}

/**
 * `colour` as it is if it reaches `ratio` on every ground, otherwise made as much lighter or darker as it takes, in the
 * direction of `text`. Only its lightness moves: mixing a yellow with dark ink turns it to mud, while this gives an ochre,
 * which still reads as that site's colour.
 */
export function readableColour(colour: string, text: string, grounds: string[], ratio: number): string {
  const [from] = toOklab(colour);
  const [to] = toOklab(text);
  for (let t = 0; t <= 1; t += 0.01) {
    const c = t === 0 ? colour.toLowerCase() : atLightness(colour, from + (to - from) * t);
    if (grounds.every((g) => contrast(c, g) >= ratio)) return c;
  }
  return text;
}

/** A drawn mark (a bar, a line, a figure's rule) needs 3:1 against its ground, and words 4.5:1. */
export const MARK_RATIO = 3;
export const TEXT_RATIO = 4.5;

/** Under this, two colours in OKLab read as one. */
const CATEGORIES_APART = 0.07;

/**
 * The colours of a chart's categories on one ground: the accent and the ink in alternating steps, a site's one colour and
 * its text, skipping any step too close to one already taken. When a palette's accent and ink are nearly the same colour no
 * fixed ladder stays apart, which is why this is worked out per palette.
 */
function categories(mark: string, ink: string, ground: string, n = 10): string[] {
  const colour = ([c, p]: [string, number]) => (p === 100 ? c.toLowerCase() : mixColours(c, ground, p));
  const near: [string, number][] = [[mark, 100], [ink, 100], [mark, 62], [ink, 55], [mark, 36], [ink, 32]];
  const far: [string, number][] = [80, 72, 48, 44, 26, 20, 16].flatMap((p): [string, number][] => [[mark, p], [ink, p]]);
  const pool = [...near, ...far].map(colour);
  // the first six are what nearly every chart uses: as far apart as this palette allows, in the order above where it can
  let taken: string[] = [];
  for (let apart = CATEGORIES_APART; apart > 0.01 && taken.length < 6; apart -= 0.01) {
    taken = [];
    for (const next of pool) {
      if (taken.length < 6 && taken.every((t) => labDistance(t, next) >= apart) && labDistance(next, ground) >= apart) taken.push(next);
    }
  }
  // the rest, each as far as it can be from all those before it
  const gap = (c: string) => Math.min(...taken.map((t) => labDistance(t, c)), labDistance(c, ground));
  while (taken.length < n) taken.push(pool.reduce((a, b) => (gap(b) > gap(a) ? b : a)));
  return taken;
}

/**
 * The accent as drawn marks and as words, sure to read. A site's accent only promises `accentInk` on `accent`, so a pale
 * accent on a pale page (yellow on cream) is a fine button and a line nobody can see. `accent-*` is for the canvas and
 * surface tones, `band-*` for the ink tone, where the kit already moves the accent half way to the text colour.
 */
export function markTokens(p: SitePalette): Record<string, string> {
  const paper = [p.canvas, p.surface];
  const band = [p.ink, mixColours(p.canvas, p.ink, 9)];
  const onBand = mixColours(p.accent, p.canvas, 50);
  // muted text on the ink band and on its cards: the least canvas mixed into the ink that reads on both
  const bandSurface = mixColours(p.canvas, p.ink, 9);
  let bandMuted = p.canvas;
  for (let share = 72; share <= 100; share += 2) {
    const c = mixColours(p.canvas, p.ink, share);
    if (contrast(c, p.ink) >= TEXT_RATIO && contrast(c, bandSurface) >= TEXT_RATIO) { bandMuted = c; break; }
  }
  const [mark, bandMark] = [readableColour(p.accent, p.ink, paper, MARK_RATIO), readableColour(onBand, p.canvas, band, MARK_RATIO)];
  return {
    '--accent-mark': mark,
    '--accent-text': readableColour(p.accent, p.ink, paper, TEXT_RATIO),
    '--band-mark': bandMark,
    '--band-muted': bandMuted,
    '--band-text': readableColour(onBand, p.canvas, band, TEXT_RATIO),
    // a card on an accent band moves away from the words on it, so they read better on it than on the band, never worse
    '--accent-surface': mixColours(contrast(p.accentInk, '#ffffff') > contrast(p.accentInk, '#000000') ? '#ffffff' : '#000000', p.accent, 14),
    ...Object.fromEntries(categories(mark, p.ink, p.canvas).map((c, i) => [`--accent-cat-${i + 1}`, c])),
    ...Object.fromEntries(categories(bandMark, p.canvas, p.ink).map((c, i) => [`--band-cat-${i + 1}`, c])),
  };
}

/** The pairs that must read (AA, 4.5:1): ink on canvas and surface, muted on canvas, accentInk on accent. */
export function contrastIssues(look: SiteLook): string[] {
  const out: string[] = [];
  const check = (mode: string, p: SitePalette) => {
    const pairs: [string, string, string][] = [['ink', p.ink, p.canvas], ['ink on surface', p.ink, p.surface], ['muted', p.muted, p.canvas], ['accentInk on accent', p.accentInk, p.accent]];
    for (const [what, fg, bg] of pairs) {
      const r = contrast(fg, bg);
      if (r < 4.5) out.push(`${mode}: ${what} is ${r.toFixed(2)}:1, needs 4.5:1`);
    }
  };
  check('light', look.palette.light);
  if (look.palette.dark) check('dark', look.palette.dark);
  return out;
}
