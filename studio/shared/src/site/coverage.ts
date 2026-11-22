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
  // a form's address isn't needed for coverage: the interview asks for it, and Approve fills the account's email
  const goodForms = b.contact.forms.filter((f) => f.fields.length > 0).length;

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

/** The bar the Brief page opens at (the website's "ready"): what `briefReady` says, and where the interview hands over. One definition, for the API, the mock and the count. */
export const siteReady = (b: SiteBrief, cov: SiteCoverage = siteCoverage(b)) => cov.total >= SITE_REVIEW_AT;

/** What is open in a stage: its dimensions under 100% that have not been asked about, and whether the organisation stage still wants its industry (asked about once, with the purpose). */
function openIn(s: (typeof SITE_STAGES)[number], b: SiteBrief, cov: SiteCoverage, done: ReadonlySet<string | null | undefined>) {
  const open = (s.dims as readonly SiteDimensionKey[]).filter((d) => cov.byDimension[d] < 100 && !done.has(d));
  return { open, orgOpen: s.key === 'organisation' && !b.context.industry.trim() && !done.has('purpose') };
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
    const { open, orgOpen } = openIn(s, b, cov, done);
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
 * How many questions the website interview has left (see `questionsLeft`). 0 when the brief is ready (`siteReady`). Otherwise at
 * least what is still to ask, at least the depth's least number less those answered, and never below 1. What is still to ask is
 * what `siteStageOf` would ask: one question per open dimension, the organisation's when only its industry is missing, and nothing
 * for a topic `asked` has had its question (the interview never goes back to one, so an answer that leaves its topic under 100%
 * still lowers the count). A website's `openQuestions` are facts and undecided points the person settles on the Brief page, which the
 * interview never asks twice, so they do not add to it (an app's do: `questionsLeft`). `asked`: the dimensions of Studio's questions so far.
 */
export function siteQuestionsLeft(b: SiteBrief, answered: number, asked: Iterable<string | null | undefined> = []): number {
  const cov = siteCoverage(b);
  if (siteReady(b, cov)) return 0;
  const done = new Set(asked);
  let need = 0;
  for (const s of SITE_STAGES) {
    const { open, orgOpen } = openIn(s, b, cov, done);
    need += (open.length || orgOpen) ? Math.max(1, open.length) : 0;
  }
  const answeredCount = Math.max(0, Math.floor(answered) || 0);
  return Math.max(1, need, SITE_DEPTH_QUESTIONS[b.context.depth][0] - answeredCount);
}
