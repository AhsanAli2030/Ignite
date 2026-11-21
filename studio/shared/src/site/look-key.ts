/**
 * What a website's design is made from: the kind of organisation, its voice, the person's own design wishes, how much it
 * moves, the kit's parts (film, depth, live 3D) and their uploads (a logo changes the palette). Not the name, the
 * one-liner, the contact details, the pages or the words: the interview's form usually asks for those, and the design
 * doesn't depend on them. A stable short hash: the design prepared in the background is used while this is unchanged.
 */
import type { SiteBrief } from './brief';

export function siteLookKey(b: SiteBrief): string {
  const parts = JSON.stringify([
    b.site.type,
    b.context.industry.trim().toLowerCase(),
    b.voice.tone.trim(),
    b.design,
    b.motion.level,
    b.experience,
    b.assets.map((a) => [a.key, a.kind, a.file]),
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < parts.length; i++) { h ^= parts.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
