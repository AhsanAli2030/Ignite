/**
 * What sites of this organisation's kind usually need, and the usual mistakes, for the interviewer and the content agent; and the kit
 * pieces that do those jobs (`kit`, 2026-11-27), for the composers and the page writers (kit-digest.ts). A plain match on the words of
 * the brief: no model. The notes are prompts to ask or plan, never facts about the organisation.
 *
 *   bun studio/builder/src/site/industry.ts --check
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SiteBrief } from 'studio-shared';
import type { DesignRule } from './checker.ts';

/** A job this kind of site usually has, and the kit pieces (export names) or moves (`sticky-steps`) that do it. */
export type KitHint = { job: string; use: string[] };
type Kind = { name: string; words: string[]; needs: string[]; mistakes: string[]; kit?: KitHint[] };

const HERE = path.dirname(fileURLToPath(import.meta.url));
let cached: Kind[] | null = null;
const kinds = () => (cached ??= (JSON.parse(readFileSync(path.join(HERE, '..', '..', 'prompt', 'site', 'industry-needs.json'), 'utf8')) as { kinds: Kind[] }).kinds);

const hits = (k: Kind, text: string) => k.words.filter((w) => new RegExp(`(?:^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}])`, 'iu').test(text)).length;

/** At most two kinds, the ones whose words the brief uses most. The industry counts for more than the one-liner. */
export function matchKinds(industry: string, oneLiner: string): Kind[] {
  return kinds()
    .map((k) => ({ k, score: hits(k, industry) * 2 + hits(k, oneLiner) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.k);
}

const TECHNICAL = /(?:^|[^\p{L}])(?:software|saas|apps?(?!-)|ai|machine learning|developers?|api|sdk|fintech|crypto|blockchain|data|analytics|cloud|cyber\p{L}*|infosec|robot\p{L}*|hardware|semiconductors?|sensors?|electronics|gaming|video games?|game studio|biotech|life sciences|laboratory|aerospace|satellites?|space tech|quantum|climate tech)(?:$|[^\p{L}])/iu;

/** Does this organisation have a technical subject? A field drawn in code belongs there. A cafe or a shop gets photographs. */
export const isTechnicalWork = (industry: string, oneLiner: string) => TECHNICAL.test(`${industry} ${oneLiner}`);
export const isTechnical = (brief: SiteBrief) => isTechnicalWork(brief.context.industry, brief.site.oneLiner);

export const NOT_TECHNICAL = 'ShaderField is only for an organisation with a technical subject (software, AI, data, hardware, science). This one gets photographs, type or a shape in code.';

/** What a page's sections may not do with a shader. */
export function shaderProblems(sections: { id: string; motion: readonly string[] }[], brief: SiteBrief): string[] {
  const using = sections.filter((s) => s.motion.includes('shader'));
  if (!using.length) return [];
  if (!isTechnical(brief)) return using.map((s) => `"${s.id}": ${NOT_TECHNICAL}`);
  return using.length > 1 ? [`${using.map((s) => `"${s.id}"`).join(' and ')}: \`shader\` is used once on a page at most`] : [];
}

/** For the checker: what a writer may not write on a site that isn't technical. */
export const shaderRules = (brief: SiteBrief): DesignRule[] => (isTechnical(brief) ? [] : [{ re: /<ShaderField\b/, why: NOT_TECHNICAL }]);

/** Short notes for an app's interview and look: what a system for this kind of work usually has. */
export function appIndustryNotes(industry: string, oneLiner: string): string {
  const found = matchKinds(industry, oneLiner);
  if (!found.length) return '';
  const lines = found.map((k) => `- ${k.name}. ${k.needs.length ? `Usually has: ${k.needs.join(', ')}.` : ''}${k.mistakes.length ? ` Usual mistakes: ${k.mistakes.join(', ')}.` : ''}`.trim());
  return `<industry_notes>\nWhat systems and sites of this kind usually have. Use it to choose what to ask, and what a screen leads with, where it suits this business. These are typical needs and never facts about this business.\n${lines.join('\n')}\n</industry_notes>`;
}

/** The kit pieces for what this kind of site usually shows, for the kinds the brief matches (the closest first). Names are checked by kit-digest.ts. */
export function industryKit(brief: Pick<SiteBrief, 'context' | 'site'>): KitHint[] {
  return matchKinds(brief.context.industry, brief.site.oneLiner).flatMap((k) => k.kit ?? []);
}

/** Short notes for a prompt, or nothing when no kind matches. */
export function industryNotes(brief: SiteBrief): string {
  const found = matchKinds(brief.context.industry, brief.site.oneLiner);
  if (!found.length) return '';
  const lines = found.map((k) => `- ${k.name}. ${k.needs.length ? `Usually has: ${k.needs.join(', ')}.` : ''}${k.mistakes.length ? ` Usual mistakes: ${k.mistakes.join(', ')}.` : ''}`.trim());
  return `<industry_notes>\nWhat sites of this kind usually have. Use it to choose what to ask and plan, where it suits this organisation. These are typical needs and never facts about this organisation: nothing here is true of them until they say so. A website takes no bookings or accounts: anything like that becomes an enquiry form.\n${lines.join('\n')}\n</industry_notes>`;
}

if (import.meta.main && process.argv.includes('--check')) {
  const cases: [string, string, string | null][] = [
    ['family dental practice', 'Gentle dentistry in Leeds', 'Dental Practice'],
    ['residential architecture practice', 'Houses for the Algarve', 'Architecture/Interior'],
    ['neighbourhood bakery and cafe', 'Bread from six', 'Bakery/Cafe'],
    ['employment law firm', 'We act for employees', 'Legal Services'],
    ['', 'A music festival by the sea', 'Event Management'],
    ['ceramics maker', 'Bowls and cups', 'Makers and Workshops'],
    ['late-night espresso and vinyl bar with weekend DJ nights', 'Coffee by day, records by night', 'Bar and Nightlife'],
    ["children's coding school", 'Coding classes for ages 8 to 14', 'Classes and Lessons'],
    ['organic vegetable farm', 'This week from the field', 'Farm and Produce'],
    ['', 'Notes from a long walk', null],
  ];
  let bad = 0;
  for (const [industry, line, want] of cases) {
    const got = matchKinds(industry, line)[0]?.name ?? null;
    if (got !== want) bad++;
    console.log(`${got === want ? 'ok ' : 'BAD'} "${industry || line}": ${got ?? 'nothing'}`);
  }
  const brief = (industry: string, oneLiner: string) => ({ context: { industry }, site: { oneLiner } }) as SiteBrief;
  for (const [industry, line, want] of [['developer tools', 'Docs for an API', true], ['neighbourhood bakery', 'Bread from six', false], ['physiotherapy clinic', 'Back on your feet', false], ['', 'Soil sensors for growers', true], ['florist', 'The app-solutely freshest flowers', false]] as const) {
    if (isTechnical(brief(industry, line)) !== want) { bad++; console.log(`BAD technical "${industry || line}"`); }
  }
  if (shaderProblems([{ id: 'a', motion: ['shader'] }], brief('bakery', 'Bread')).length !== 1) { bad++; console.log('BAD a bakery was allowed a shader'); }
  if (shaderProblems([{ id: 'a', motion: ['shader'] }, { id: 'b', motion: ['shader'] }], brief('software', 'Tools')).length !== 1) { bad++; console.log('BAD two shaders on a page'); }
  if (shaderProblems([{ id: 'a', motion: ['shader'] }], brief('software', 'Tools')).length) { bad++; console.log('BAD a software company was refused'); }
  const empty = kinds().filter((k) => !k.words.length || (!k.needs.length && !k.mistakes.length));
  if (empty.length) { bad++; console.log(`BAD empty kinds: ${empty.map((k) => k.name).join(', ')}`); }
  // every piece a hint names is the kit's (a move is named by its id): a renamed piece would otherwise vanish from every prompt
  const { MOTION_KIT, kitValueExports } = await import('./kit-digest.ts');
  const kit = kitValueExports();
  for (const k of kinds()) for (const h of k.kit ?? []) {
    const wrong = h.use.filter((u) => !kit.has(u) && !MOTION_KIT[u]);
    if (!h.job.trim() || !h.use.length || wrong.length) { bad++; console.log(`BAD ${k.name}: "${h.job}" names ${wrong.join(', ') || 'nothing'}`); }
  }
  const hinted = kinds().filter((k) => k.kit?.length).length;
  const cafe = industryKit(brief('independent bakery café', 'Cakes and brunch')).map((h) => h.use.join('/')).join(' · ');
  if (!/PriceTable/.test(cafe) || !/MapEmbed/.test(cafe)) { bad++; console.log(`BAD a café's hints: ${cafe}`); }
  console.log(`kit hints on ${hinted} of ${kinds().length} kinds; a café's: ${cafe}`);
  console.log(bad ? `${bad} failed` : `all passed, ${kinds().length} kinds`);
  process.exit(bad ? 1 : 0);
}
