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
