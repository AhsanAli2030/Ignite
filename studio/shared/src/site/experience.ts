/**
 * A website's style (brief.experience): at most one, chosen by the person on the interview. Each style brings its own
 * kit pieces, its own effect ids in the plan, its own kit reference and its own prompt addenda; `standard` brings none,
 * so a site without a style is made exactly as before.
 */
import type { Experience } from './brief';
import { CINEMATIC_EFFECTS, DEPTH_EFFECTS, WEBGL_EFFECTS } from './plan';

export type Style = Exclude<Experience, 'standard'>;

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

/** The site's style, or null for a standard site. */
export const styleOf = (brief: { experience?: Experience } | null | undefined): Style | null =>
  brief?.experience && brief.experience !== 'standard' ? brief.experience : null;

/** The style an effect id belongs to, or null for the ordinary moves. */
export function styleOfEffect(effect: string): Style | null {
  for (const [style, s] of Object.entries(STYLES) as [Style, (typeof STYLES)[Style]][]) if (s.effects.includes(effect)) return style;
  return null;
}
