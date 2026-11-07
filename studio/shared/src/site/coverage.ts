/**
 * Site coverage: how complete a site Brief is, per dimension. Deterministic, like ../coverage.ts, so the
 * interview steers by it and the Approve gate can trust it.
 */
import type { DEPTHS } from '../brief';
import type { SiteBrief } from './brief';

export const SITE_DIMENSIONS = [
  { key: 'purpose', label: 'Purpose', weight: 14 },
  { key: 'audience', label: 'Audience', weight: 8 },
  { key: 'pages', label: 'Pages', weight: 16 },
  { key: 'content', label: 'Content', weight: 18 },
  { key: 'contact', label: 'Contact', weight: 12 },
  { key: 'look', label: 'Look', weight: 14 },
  { key: 'motion', label: 'Motion', weight: 10 },
  { key: 'voice', label: 'Voice', weight: 8 },
] as const;

export type SiteDimensionKey = (typeof SITE_DIMENSIONS)[number]['key'];
export type SiteCoverage = { total: number; byDimension: Record<SiteDimensionKey, number>; weakest: SiteDimensionKey | null };

/** The bar to plan the site from. */
export const SITE_APPROVE_AT = 80;
/**
 * Where the interview hands over and the Brief page opens: every judgement is made by then (they come to 70), and what
 * is left is facts only the person has, like an email address, which they fill in on that page.
 */
export const SITE_REVIEW_AT = 65;

export const SITE_STAGES = [
  { key: 'organisation', label: 'The organisation', dims: ['purpose'] },
  { key: 'audience', label: 'Visitors and the one action', dims: ['audience'] },
  { key: 'pages', label: 'The pages', dims: ['pages'] },
  { key: 'content', label: 'What the pages say', dims: ['content', 'voice'] },
  { key: 'contact', label: 'Contact and forms', dims: ['contact'] },
  { key: 'look', label: 'Images, look and motion', dims: ['look', 'motion'] },
  { key: 'review', label: 'Review', dims: [] },
] as const satisfies readonly { key: string; label: string; dims: readonly SiteDimensionKey[] }[];

export type SiteStageKey = (typeof SITE_STAGES)[number]['key'];
export type SiteStage = { key: SiteStageKey; label: string; number: number; of: number; focus: SiteDimensionKey | null };

const part = (have: number, need: number) => Math.min(1, need === 0 ? 1 : have / need);
const filled = (...xs: string[]) => xs.filter((x) => x.trim().length > 0).length;

export function siteCoverage(b: SiteBrief): SiteCoverage {
  const c = b.content;
  // Not every site has prices, testimonials or FAQs (a portfolio doesn't), and what is missing the Plan writes as marked
  // samples, so two kinds of real content are enough.
  const contentGroups = [
    c.story.trim().length > 0,
    c.offerings.length >= 1,
    c.proof.length >= 1 || c.people.length >= 1,
    c.faqs.length >= 1,
  ].filter(Boolean).length;
  const hasHome = b.pages.some((p) => p.path === '/');
  const goodPages = b.pages.filter((p) => p.purpose.trim() && p.sections.length >= 2).length;
  const goodForms = b.contact.forms.filter((f) => f.fields.length > 0 && f.sendTo.trim()).length;

  const score: Record<SiteDimensionKey, number> = {
    purpose: part(filled(b.site.name, b.site.oneLiner, b.site.primaryAction.label) + (b.site.type !== 'other' ? 1 : 0), 4),
    audience: part(filled(b.site.audience, b.context.goals), 2),
    pages: (part(b.pages.length, 3) + part(goodPages, Math.max(3, b.pages.length)) + (hasHome ? 1 : 0)) / 3,
    content: part(contentGroups, 2),
    // a site without forms only needs a way to reach it
    contact: b.contact.forms.length ? (part(filled(b.contact.email, b.contact.phone), 1) + part(goodForms, b.contact.forms.length)) / 2 : part(filled(b.contact.email, b.contact.phone), 1),
    // The look is designed at plan time; the brief needs the direction and the kind of imagery.
    look: part(filled(b.design.direction), 1),
    motion: (1 + part(b.motion.ideas.length, 1)) / 2,
    voice: part(filled(b.voice.tone), 1),
  };

  let total = 0;
  let weakest: SiteDimensionKey | null = null;
  let missingMost = 0;
  for (const d of SITE_DIMENSIONS) {
    total += score[d.key] * d.weight;
    const missing = (1 - score[d.key]) * d.weight;
    if (missing > missingMost) [weakest, missingMost] = [d.key, missing];
  }
  const byDimension = Object.fromEntries(SITE_DIMENSIONS.map((d) => [d.key, Math.round(score[d.key] * 100)])) as Record<SiteDimensionKey, number>;
  return { total: Math.round(total), byDimension, weakest };
}

/**
 * The first stage with something left to ask, and the weakest dimension within it. `asked`: the dimensions already asked
 * about. One question per topic: after that, a judgement is decided and a fact waits for the Brief page, so an unanswered
 * fact can never hold the interview.
 */
export function siteStageOf(b: SiteBrief, cov: SiteCoverage = siteCoverage(b), asked: Iterable<string | null | undefined> = []): SiteStage {
  const of = SITE_STAGES.length;
  const done = new Set(asked);
  for (let i = 0; i < of; i++) {
    const s = SITE_STAGES[i];
    const open = (s.dims as readonly SiteDimensionKey[]).filter((d) => cov.byDimension[d] < 100 && !done.has(d));
    const orgOpen = s.key === 'organisation' && !b.context.industry.trim() && !done.has('purpose');
    if (open.length || orgOpen) {
      const focus = open.sort((x, y) => cov.byDimension[x] - cov.byDimension[y])[0] ?? 'purpose';
      return { key: s.key, label: s.label, number: i + 1, of, focus };
    }
  }
  const last = SITE_STAGES[of - 1];
  return { key: last.key, label: last.label, number: of, of, focus: null };
}

/** Questions per website interview depth, `[least, most]`: the site interview asks fewer than an app's (it hands over by 5, 9 and 18). */
export const SITE_DEPTH_QUESTIONS = { quick: [3, 5], standard: [6, 8], thorough: [12, 15] } as const satisfies Record<(typeof DEPTHS)[number], readonly [number, number]>;

/**
 * How many questions the website interview has left (see `questionsLeft`). 0 when the brief is ready (`SITE_REVIEW_AT`, where the
 * interview hands over). Otherwise at least what is open (one question per open dimension, and the organisation's when only its
 * industry is missing), at least the depth's least number less those answered, and never below 1.
 */
export function siteQuestionsLeft(b: SiteBrief, answered: number): number {
  const cov = siteCoverage(b);
  if (cov.total >= SITE_REVIEW_AT) return 0;
  let need = 0;
  for (const s of SITE_STAGES) {
    const open = (s.dims as readonly SiteDimensionKey[]).filter((d) => cov.byDimension[d] < 100).length;
    need += (open || (s.key === 'organisation' && !b.context.industry.trim())) ? Math.max(1, open) : 0;
  }
  const done = Math.max(0, Math.floor(answered) || 0);
  return Math.max(1, need, SITE_DEPTH_QUESTIONS[b.context.depth][0] - done);
}
