/**
 * A website's styles (brief.experience), chosen by the person on the interview: none, one or several. Each style brings
 * its own kit pieces, its own effect ids in the plan, its own kit reference and its own prompt addenda. With none a site
 * is made exactly as before; with one, that style's site; with two or three, a **Premium** site: every chosen style's
 * moments on one site, choreographed by the Premium prompts and kit doc (KIT-PREMIUM.md) on top of each style's own.
 */
import { STYLE_IDS, normaliseExperience, type Style } from './brief';
import { CINEMATIC_EFFECTS, DEPTH_EFFECTS, WEBGL_EFFECTS } from './plan';

export type { Style };

export const STYLES: Record<Style, {
  /** On the interview's card. */
  label: string;
  pitch: string;
  /** The plan's effect ids for it. */
  effects: readonly string[];
  /** Its kit reference, beside KIT.md: studio/sitekit/<file>. */
  kitDoc: string;
}> = {
  cinematic: { label: 'Cinematic', pitch: 'A site that plays like a film: graded footage, acts with title cards, film through giant type, a showreel, video that plays as you scroll.', effects: CINEMATIC_EFFECTS, kitDoc: 'KIT-CINEMATIC.md' },
  depth: { label: '3D Parallax', pitch: 'Worlds in depth: drawn landscapes, photos cut into layers, products that come apart as you scroll, zooms through words.', effects: DEPTH_EFFECTS, kitDoc: 'KIT-DEPTH.md' },
  webgl: { label: '3D WebGL', pitch: 'Real 3D, drawn live: products visitors pick up, turn, zoom and recolour, guided tours and live scenes.', effects: WEBGL_EFFECTS, kitDoc: 'KIT-WEBGL.md' },
};

/** What a Premium site is, on the interview. */
export const PREMIUM_PITCH = 'Every style you chose on one site, each where it lands best: one art direction, one pace, the heavy moments spaced by calm.';

type HasStyles = { experience?: unknown } | null | undefined;

/** The site's styles, in the fixed order (empty for a standard site). Reads any stored shape. */
export const stylesOf = (brief: HasStyles): Style[] => normaliseExperience(brief?.experience);
/** Whether the person chose this style. */
export const hasStyle = (brief: HasStyles, style: Style): boolean => stylesOf(brief).includes(style);
/** Two or three styles: a Premium site. */
export const isPremiumStyles = (styles: readonly Style[]): boolean => styles.length >= 2;
export const isPremium = (brief: HasStyles): boolean => isPremiumStyles(stylesOf(brief));
/** "Cinematic", or "Premium · Cinematic + 3D WebGL", or "" for a standard site. */
export function premiumLabel(styles: readonly Style[]): string {
  const names = styles.map((s) => STYLES[s].label).join(' + ');
  return isPremiumStyles(styles) ? `Premium · ${names}` : names;
}
/** The same set of styles, whatever the order. */
export const sameStyles = (a: readonly Style[], b: readonly Style[]): boolean => a.length === b.length && a.every((s) => b.includes(s));

/**
 * The site's one style, or null for a standard site or a Premium one.
 * @deprecated a site can have several styles: use stylesOf / hasStyle.
 */
export const styleOf = (brief: HasStyles): Style | null => {
  const s = stylesOf(brief);
  return s.length === 1 ? s[0] : null;
};

/** The style an effect id belongs to, or null for the ordinary moves. */
export function styleOfEffect(effect: string): Style | null {
  for (const style of STYLE_IDS) if (STYLES[style].effects.includes(effect)) return style;
  return null;
}
