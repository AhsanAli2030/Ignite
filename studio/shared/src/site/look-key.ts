/**
 * What a website's design is made from: the kind of organisation, its voice, the person's own design wishes, how much it
 * moves, the kit's parts (film, depth, live 3D) and their uploads (a logo changes the palette). Not the name, the
 * one-liner, the contact details, the pages or the words: the interview's form usually asks for those, and the design
 * doesn't depend on them. A stable short hash: the design prepared in the background is used while this is unchanged.
 */
import type { SiteBrief } from './brief';

/** A phrase as the design reads it: quotes, punctuation, case and spacing don't change a design (the interviewer rewrites them as it tidies the brief). */
const plain = (s: string) => s.toLowerCase().replace(/[\u2018\u2019\u201c\u201d"'`.,;:!?()\[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();

const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };

/**
 * What a website's site map (every page's words and layout) is made from: the whole Brief but the design made for it (`prepared`), the interview's
 * bookkeeping of what it heard (`kit.heard`, `kit.said`), its open questions, and where its forms send (Approve fills in the account's address for a form
 * the person gave none: a page's words never say it). A site map planned before Approve is used at Approve while this is unchanged.
 */
export function siteMapKey(b: SiteBrief): string {
  const { prepared: _p, openQuestions: _q, kit, contact, ...rest } = b;
  void _p; void _q;
  const forms = contact.forms.map(({ sendTo: _s, ...f }) => { void _s; return f; });
  return `${siteLookKey(b)}.${fnv(JSON.stringify([rest, { ...contact, forms }, kit.decided, kit.why]))}`;
}

export function siteLookKey(b: SiteBrief): string {
  const parts = JSON.stringify([
    b.site.type,
    plain(b.context.industry),
    plain(b.voice.tone),
    { ...b.design, direction: plain(b.design.direction), avoid: plain(b.design.avoid ?? '') },
    b.motion.level,
    b.experience,
    b.assets.map((a) => [a.key, a.kind, a.file]),
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < parts.length; i++) { h ^= parts.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
