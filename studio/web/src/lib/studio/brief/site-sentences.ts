/**
 * A website's brief as a document (the same idea as sentences.ts, over the site Brief): what it says, written as the sentences
 * the person reads and writes in place (Kiln.write). Pure functions, no DOM. Text is Kiln's markup: `[[shown words|ref]]` is a
 * mention, with refs `page:<key>` (the flow map's node ids) and `rec:<form key>` (its records band).
 *
 * A sentence that is exactly one text field of the Brief carries `bind`, and editing it patches that field. The rest are
 * composed from several fields and have no `bind`: an edit goes to Studio in the person's words.
 */
import type { SiteBrief } from 'studio-shared';
import { pageIcon } from '@/lib/studio/map/icons';
import { linker, mark, type DocSentence } from './sentences';

export type SiteGroup = 'visitors' | 'pages' | 'says' | 'contact' | 'look' | 'open';
/** Section headings, in the order the document has them; a heading shows only when something is under it. */
export const SITE_GROUPS: readonly (readonly [SiteGroup, string])[] = [
  ['visitors', 'Visitors and voice'], ['pages', 'Pages'], ['says', 'What it says'], ['contact', 'Getting in touch'], ['look', 'Look and motion'], ['open', 'Still open'],
];

const lc = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const bare = (s: string) => s.trim().replace(/[\s.!?]+$/, '');
const list = (xs: string[], and = 'and') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`);
const spaced = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
const PROOF: Record<string, string> = { testimonial: 'a testimonial', stat: 'a figure', award: 'an award', logo: 'a client logo', press: 'a press quote' };

/** The pages and forms `@` offers and Studio links by their words (Kiln.write's `things`). */
export function siteThings(b: SiteBrief): KilnThing[] {
  return [
    ...b.pages.map((p): KilnThing => ({ ref: `page:${p.key}`, name: p.title, kind: 'page', icon: pageIcon(p.key, p.title), tech: p.path, words: [] })),
    ...b.contact.forms.map((f): KilnThing => ({ ref: `rec:${f.key}`, name: f.title, kind: 'record', icon: 'envelope-simple', tech: f.key, words: [...new Set([f.title.toLowerCase(), spaced(f.key)])] })),
  ];
}

/** Every sentence of the document, in order. `detail`: Technical adds each sentence's rows (addresses, kinds, fields). */
export function siteSentences(b: SiteBrief, detail: 'simple' | 'technical' = 'simple'): DocSentence[] {
  const out: DocSentence[] = [];
  const link = linker(siteThings(b));
  const add = (s: DocSentence) => {
    if (detail === 'simple') delete s.tech;
    out.push(s);
  };
  const { site, voice, context: ctx, content: c, contact, design, motion } = b;

  if (site.oneLiner) add({ group: 'intro', id: 'oneLiner', text: site.oneLiner, bind: 'site.oneLiner' });

  /* visitors and voice */
  if (site.audience) {
    const tech: [string, string][] = ([['industry', ctx.industry], ['today', ctx.today], ['goals', ctx.goals]] as [string, string][]).filter(([, v]) => v);
    add({ group: 'visitors', id: 'audience', text: `It’s for ${lc(bare(site.audience))}.`, ...(tech.length ? { tech } : {}) });
  }
  if (site.primaryAction.label) {
    add({ group: 'visitors', id: 'action', text: `The main action is “${site.primaryAction.label}”${site.primaryAction.goal ? `: ${lc(bare(site.primaryAction.goal))}` : ''}.` });
  }
  if (voice.tone) add({ group: 'visitors', id: 'voice', text: `The voice is ${lc(bare(voice.tone))}.${voice.avoid ? ` It avoids ${lc(bare(voice.avoid))}.` : ''}` });

  /* pages: each one, what it is for; its sections and address in Technical */
  for (const p of b.pages) {
    const page = mark(p.title, `page:${p.key}`);
    add({
      group: 'pages', id: `page-${p.key}`, text: p.purpose ? `${page}: ${lc(bare(p.purpose))}.` : `${page} is a page of the site.`,
      tech: [[p.path, `${p.sections.length} section${p.sections.length === 1 ? '' : 's'}`], ...p.sections.map((s, i): [string, string] => [String(i + 1), s])],
    });
  }
  if (b.seo.title) add({ group: 'pages', id: 'seo', text: `In search it reads “${bare(b.seo.title)}”${b.seo.description ? `: ${lc(bare(b.seo.description))}.` : '.'}` });

  /* what it says */
  if (c.story) add({ group: 'says', id: 'story', text: link(c.story), bind: 'content.story' });
  if (c.offerings.length) add({ group: 'says', id: 'offerings', text: `It offers ${list(c.offerings.map((o) => lc(o.title)))}.`, tech: c.offerings.map((o): [string, string] => [o.title, [o.text, o.price].filter(Boolean).join(' · ')]) });
  if (c.people.length) add({ group: 'says', id: 'people', text: `The people behind it are ${list(c.people.map((p) => (p.role ? `${p.name} (${lc(bare(p.role))})` : p.name)))}.` });
  if (c.places.length) add({ group: 'says', id: 'places', text: `You can find it at ${list(c.places.map((p) => [p.name, p.address].filter(Boolean).join(', ')))}.`, tech: c.places.filter((p) => p.hours).map((p): [string, string] => [p.name, p.hours!]) });
  if (c.proof.length) add({ group: 'says', id: 'proof', text: `It shows ${list(c.proof.map((p) => PROOF[p.kind] ?? p.kind))}.`, tech: c.proof.map((p): [string, string] => [p.kind, [p.text, p.by].filter(Boolean).join(' · ')]) });
  if (c.faqs.length) add({ group: 'says', id: 'faqs', text: `It answers ${c.faqs.length} common question${c.faqs.length === 1 ? '' : 's'}.`, tech: c.faqs.map((f): [string, string] => [f.q, f.a]) });

  /* getting in touch */
  const reach = [contact.email && `write to ${contact.email}`, contact.phone && `call ${contact.phone}`, contact.address && `visit ${contact.address}`].filter(Boolean) as string[];
  if (reach.length) add({ group: 'contact', id: 'reach', text: `Visitors can ${list(reach, 'or')}.` });
  if (contact.socials.length) add({ group: 'contact', id: 'socials', text: `It links to ${list(contact.socials.map((s) => s.network))}.`, tech: contact.socials.map((s): [string, string] => [s.network, s.url]) });
  for (const f of contact.forms) {
    const form = mark(`${lc(f.title)} form`, `rec:${f.key}`);
    add({
      group: 'contact', id: `form-${f.key}`,
      text: `The ${form} collects ${f.fields.length ? list(f.fields.map((x) => lc(x.label))) : 'nothing yet'}${f.sendTo ? ` and sends it to ${f.sendTo}` : ''}.`,
      tech: [...f.fields.map((x): [string, string] => [x.key, `${x.type}${x.required ? ' · required' : ''}`]), ...(f.success ? [['success', f.success] as [string, string]] : [])],
    });
  }

  /* look and motion */
  if (design.direction) {
    const tech: [string, string][] = [];
    const { palette, typeface } = design;
    if (palette.canvas || palette.ink || palette.accent) tech.push(['colours', [palette.canvas, palette.ink, palette.accent].filter(Boolean).join(' · ')]);
    if (typeface.heading || typeface.body) tech.push(['type', [typeface.heading, typeface.body].filter(Boolean).join(', ')]);
    add({ group: 'look', id: 'look', text: link(design.direction), bind: 'design.direction', ...(tech.length ? { tech } : {}) });
  }
  add({ group: 'look', id: 'style', text: `It uses ${design.imagery} for pictures and ${design.corners} corners${design.darkMode ? ', and follows the visitor’s dark mode' : ''}.` });
  add({ group: 'look', id: 'motion', text: `Motion is ${motion.level}${motion.ideas.length ? `: ${lc(bare(motion.ideas[0]))}` : ''}.`, ...(motion.ideas.length > 1 ? { tech: motion.ideas.slice(1).map((m, i): [string, string] => [String(i + 2), m]) } : {}) });
  const logo = b.assets.some((a) => a.kind === 'logo'), photos = b.assets.filter((a) => a.kind === 'photo').length;
  if (logo || photos) add({ group: 'look', id: 'images', text: `You added ${list([logo && 'a logo', photos && `${photos} photo${photos === 1 ? '' : 's'}`].filter(Boolean) as string[])}.` });

  b.openQuestions.forEach((q, i) => add({ group: 'open', id: `open-${i}`, text: link(q), bind: `openQuestions.${i}` }));
  return out;
}
