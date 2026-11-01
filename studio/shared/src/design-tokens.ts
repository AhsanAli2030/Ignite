/**
 * An app's look as Studio draws it — on the Build page while it is being designed, in the Brief once it is
 * built: a manifest's `frontend.design` (and theme font) as colours, fonts with their Google families,
 * corners and density.
 */
import type { DesignTokens } from './events';

/** Font key → Google family name ("bricolage" → "Bricolage Grotesque"), from the text of the generator's font list. */
export function fontFamilies(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of source.matchAll(/^\s*'?([a-z0-9-]+)'?:\s*\{\s*google:\s*'([A-Za-z0-9_]+)'/gm)) out[m[1]] = m[2].replace(/_/g, ' ');
  return out;
}

/** The parts of a manifest's `frontend.design` the look is drawn from. */
export type DesignBlock = {
  colors?: Record<string, unknown>;
  typography?: { heading?: string; body?: string };
  shape?: { corners?: unknown };
  spacing?: unknown;
};

export function designTokens(design: DesignBlock, theme: { font?: string } | undefined, families: Record<string, string>): DesignTokens {
  const { dark, ...colors } = design.colors ?? {};
  const heading = design.typography?.heading ?? theme?.font;
  const body = design.typography?.body ?? theme?.font;
  return {
    colors: Object.fromEntries(Object.entries(colors).filter(([, v]) => typeof v === 'string')) as Record<string, string>,
    ...(dark && typeof dark === 'object' ? { dark: dark as Record<string, string> } : {}),
    fonts: { heading, body, headingFamily: heading ? families[heading] : undefined, bodyFamily: body ? families[body] : undefined },
    ...(design.shape?.corners ? { corners: String(design.shape.corners) } : {}),
    ...(design.spacing ? { density: String(design.spacing) } : {}),
  };
}
