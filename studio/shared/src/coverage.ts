/**
 * Coverage: how complete a Brief is, per dimension. Deterministic, so the Approve gate can trust it; the model never
 * scores itself. Since the app interview became plan mode (2026-11-24: ask first, then plan, with at most two rounds of
 * questions) it no longer paces an app's questions: once the answers are in, the interviewer writes professional defaults for
 * what nobody said, which reach `APPROVE_AT` on their own, so for an app coverage is the line a buildable Brief crosses, not a
 * measure of what the person said. The per-turn pacing below (`STAGES`, `DEPTH_QUESTIONS`, `questionsLeft`) stays exported:
 * older per-turn interviews were paced by it, and the website interview, still one question a turn, paces itself the same
 * way (site/coverage.ts). `APPROVE_AT` and the dimensions are unchanged, and a Brief's `modules` count in none of them.
 */
import type { Brief, DEPTHS } from './brief';
import { isBlocked, lint } from './lint';
import { componentsIn } from './components';

export const DIMENSIONS = [
  { key: 'purpose', label: 'Purpose', weight: 8 },
  { key: 'roles', label: 'Roles', weight: 12 },
  { key: 'records', label: 'Records', weight: 16 },
  { key: 'lifecycles', label: 'Lifecycles', weight: 12 },
  { key: 'rules', label: 'Rules', weight: 10 },
  { key: 'screens', label: 'Screens', weight: 12 },
  { key: 'components', label: 'Components', weight: 6 },
  { key: 'notifications', label: 'Notifications', weight: 6 },
  { key: 'reports', label: 'Reports', weight: 6 },
  { key: 'design', label: 'Design', weight: 10 },
  { key: 'demo', label: 'Demo data', weight: 8 },
] as const;

export type DimensionKey = (typeof DIMENSIONS)[number]['key'];
export type Coverage = { total: number; byDimension: Record<DimensionKey, number>; weakest: DimensionKey | null };

/** The share (0–1) of what "full" needs, capped at 1. */
const part = (have: number, need: number) => Math.min(1, need === 0 ? 1 : have / need);
const filled = (...xs: string[]) => xs.filter((x) => x.trim().length > 0).length;

export const APPROVE_AT = 85;

/**
 * Whether an app's brief can be reviewed and approved: coverage at `APPROVE_AT` and nothing blocking. One definition for the API's
 * `briefReady`, the count of questions left, and the interviewer's finish (plan mode asks first and writes the plan after the answers,
 * so a Brief is this only once its last run has written it whole).
 */
export const briefReady = (b: Brief, cov: Coverage = coverage(b)) => cov.total >= APPROVE_AT && !isBlocked(lint(b));

/**
 * The per-turn interview's agenda: the order a consultant would cover things in. The interview asks within
 * the first stage that isn't done, so design and demo data come last instead of whenever their
 * weight happens to be the largest gap. An app's plan-mode interview asks by none of it: it writes the whole
 * Brief in the order its film tells it (the app, its parts, its people, then each part's work).
 */
export const STAGES = [
  { key: 'business', label: 'Understanding the business', dims: ['purpose'] },
  { key: 'people', label: 'People and access', dims: ['roles'] },
  { key: 'work', label: 'The work itself', dims: ['records', 'lifecycles'] },
  { key: 'rules', label: 'Rules and edge cases', dims: ['rules'] },
  { key: 'signals', label: 'Screens, alerts and reports', dims: ['screens', 'components', 'notifications', 'reports'] },
  { key: 'finish', label: 'Look, feel and demo', dims: ['design', 'demo'] },
  { key: 'review', label: 'Review', dims: [] },
] as const satisfies readonly { key: string; label: string; dims: readonly DimensionKey[] }[];

export type StageKey = (typeof STAGES)[number]['key'];
export type Stage = { key: StageKey; label: string; number: number; of: number; focus: DimensionKey | null };

/** What is open in a stage: its dimensions under 100%, and whether the business stage still lacks its industry (purpose alone fills from the one-liner). */
function openIn(s: (typeof STAGES)[number], b: Brief, cov: Coverage) {
  const open = (s.dims as readonly DimensionKey[]).filter((d) => cov.byDimension[d] < 100);
  return { open, industryOpen: s.key === 'business' && !b.context.industry.trim() };
}

/** The first stage that isn't done, and the weakest dimension within it. */
export function stageOf(b: Brief, cov: Coverage = coverage(b)): Stage {
  const of = STAGES.length;
  for (let i = 0; i < STAGES.length; i++) {
    const s = STAGES[i];
    const { open, industryOpen } = openIn(s, b, cov);
    if (open.length || industryOpen) {
      const focus = open.sort((x, y) => cov.byDimension[x] - cov.byDimension[y])[0] ?? 'purpose';
      return { key: s.key, label: s.label, number: i + 1, of, focus };
    }
  }
  const last = STAGES[of - 1];
  return { key: last.key, label: last.label, number: of, of, focus: null };
}

/**
 * Questions per interview depth, `[least, most]`: the per-turn interviewer paced to it, and the Brief head counted against it. An app
 * in plan mode asks at most `MAX_QUESTIONS` (interview.ts) whatever the depth.
 */
export const DEPTH_QUESTIONS = { quick: [4, 6], standard: [8, 12], thorough: [15, 20] } as const satisfies Record<(typeof DEPTHS)[number], readonly [number, number]>;

/**
 * How many questions the interview has left, for the Brief head ("About 3 more questions"). `answered`: the questions the person has
 * answered so far (the one-liner is not one). Worked out here, not by the model, so it cannot jump between turns. 0 when the brief is
 * ready. Otherwise at least what is still open (a stage counts 1; the work stage one per open dimension, as records and lifecycles
 * are two questions; each of the brief's open questions counts 1), at least the depth's least number of questions less those answered,
 * and never below 1 until it is ready.
 * ponytail: a heuristic. If it reads off, tune the weights here; no model call is needed.
 * A per-turn count: an app in plan mode has no "more questions" to count (its Brief head shows none).
 */
export function questionsLeft(b: Brief, answered: number): number {
  const cov = coverage(b);
  if (briefReady(b, cov)) return 0;
  let need = 0;
  for (const s of STAGES) {
    const { open, industryOpen } = openIn(s, b, cov);
    need += s.key === 'work' ? open.length : (open.length || industryOpen) ? 1 : 0;
  }
  need += b.openQuestions.length;   // each is a question the person has still to answer (item 6)
  const done = Math.max(0, Math.floor(answered) || 0);
  return Math.max(1, need, DEPTH_QUESTIONS[b.context.depth][0] - done);
}

/**
 * The UI components the person asked for, as the interview recorded them. Full when every ask found in the Brief's own
 * words (field notes, screen purposes, rules, the design direction) is recorded as a component, and every component
 * says the screen it lives on. A Brief that asks for no particular component is full.
 */
export function unrecordedComponents(b: Brief): string[] {
  const prose = [
    ...b.records.flatMap((r) => [r.description, ...r.fields.map((f) => `${f.label} ${f.notes ?? ''}`)]),
    ...b.screens.map((s) => `${s.title} ${s.purpose}`),
    ...b.rules.map((r) => r.text),
    b.app.oneLiner,
  ].join('\n');
  const have = new Set(b.components.map((c) => c.id));
  return [...new Set(componentsIn(prose))].filter((id) => !have.has(id));
}

function componentScore(b: Brief): number {
  const missing = unrecordedComponents(b).length;
  const placed = b.components.filter((c) => !!c.screen).length;
  const want = b.components.length + missing;
  // half for recording each ask, half for saying where it lives
  return want === 0 ? 1 : (b.components.length + placed) / (2 * want);
}

export function coverage(b: Brief): Coverage {
  // the records that change state. A Brief with its skeleton keeps a record's state in its lifecycle, not in a field, so the record with a
  // lifecycle (or a field named for its state) is one, and a choice that is not a state (a contractor's trade) asks for none. A Brief without
  // one keeps the older rule: any choice field.
  const statusRecords = b.records.filter((r) => (b.skeleton === 1
    ? b.lifecycles.some((l) => l.record === r.key) || r.fields.some((f) => /^(status|state)$/i.test(f.key))
    : r.fields.some((f) => f.key === 'status' || f.type === 'enum')));
  const roleLanding = b.roles.filter((r) => b.screens.some((s) => s.roles.includes(r.key))).length;
  const recordScreens = b.records.filter((r) =>
    b.screens.some((s) => (s.kind === 'list' || s.kind === 'record' || s.kind === 'board') && s.key.toLowerCase().includes(r.key.toLowerCase())),
  ).length;

  const score: Record<DimensionKey, number> = {
    purpose: part(filled(b.app.name, b.app.oneLiner, b.app.audience), 3),
    // one kind of person is a whole app when it is one (a private journal, a personal tracker): described, it counts in full
    roles: b.roles.length === 0 ? 0 : part(b.roles.filter((r) => r.description).length, b.roles.length),
    records: (part(b.records.length, 3) + part(b.records.filter((r) => r.fields.length >= 3).length, Math.max(3, b.records.length))) / 2,
    lifecycles: statusRecords.length === 0
      ? part(b.lifecycles.length, 1)
      : part(b.lifecycles.filter((l) => l.states.length >= 2 && l.moves.length >= 1).length, statusRecords.length),
    // one real rule is enough: more come from the person, never padded to a count
    rules: part(b.rules.length, 1),
    screens: b.roles.length === 0 ? 0 : (part(roleLanding, b.roles.length) + part(recordScreens, Math.max(1, b.records.length))) / 2,
    components: componentScore(b),
    // optional parts: full when there is one, or when the interview decided the app doesn't need any
    notifications: b.notifications.length || (b.notNeeded ?? []).includes('notifications') ? 1 : 0,
    reports: b.reports.length || (b.notNeeded ?? []).includes('reports') ? 1 : 0,
    // the look is designed at build time; the brief only needs to know whether the person has one in mind
    design: part(filled(b.design.direction), 1),
    demo: part(b.demo.personas.length, Math.max(1, Math.min(2, b.roles.length))),
  };

  // The weakest dimension is the one with the most weight still missing, so the interview asks
  // about what moves the total most.
  let total = 0;
  let weakest: DimensionKey | null = null;
  let missingMost = 0;
  const weights = DIMENSIONS.reduce((s, d) => s + d.weight, 0);
  for (const d of DIMENSIONS) {
    total += (score[d.key] * d.weight * 100) / weights;
    const missing = (1 - score[d.key]) * d.weight;
    if (missing > missingMost) [weakest, missingMost] = [d.key, missing];
  }
  const byDimension = Object.fromEntries(DIMENSIONS.map((d) => [d.key, Math.round(score[d.key] * 100)])) as Record<DimensionKey, number>;
  return { total: Math.round(total), byDimension, weakest };
}

/**
 * Where an interview stands, from its messages in the order they were made: `answered`, the questions the person has answered (their
 * messages less the first, the one-liner), and `asked`, the dimensions of Studio's questions that have had their answer. The question that is
 * still open (Studio's last message, with nothing of the person's after it) is not among them: the count of questions left includes it, as the
 * Brief head says "About 3 more questions" while the first of the three is open.
 */
export function readInterview(rows: readonly { role: string; dimension?: string | null }[]): { answered: number; asked: (string | null)[] } {
  const last = rows.at(-1);
  const closed = last?.role === 'STUDIO' ? rows.slice(0, -1) : rows;
  return {
    answered: Math.max(0, rows.filter((m) => m.role === 'PERSON').length - 1),
    asked: closed.filter((m) => m.role === 'STUDIO').map((m) => m.dimension ?? null),
  };
}
