/**
 * Coverage: how complete a Brief is, per dimension. Deterministic, so the interview steers by it
 * and the Approve gate can trust it; the model never scores itself.
 */
import type { Brief } from './brief';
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
 * The interview's agenda: the order a consultant would cover things in. The interview asks within
 * the first stage that isn't done, so design and demo data come last instead of whenever their
 * weight happens to be the largest gap.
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

/** The first stage that isn't done, and the weakest dimension within it. */
export function stageOf(b: Brief, cov: Coverage = coverage(b)): Stage {
  const of = STAGES.length;
  for (let i = 0; i < STAGES.length; i++) {
    const s = STAGES[i];
    const open = (s.dims as readonly DimensionKey[]).filter((d) => cov.byDimension[d] < 100);
    // Understanding the business also needs the industry: purpose alone fills from the one-liner.
    const businessOpen = s.key === 'business' && !b.context.industry.trim();
    if (open.length || businessOpen) {
      const focus = open.sort((x, y) => cov.byDimension[x] - cov.byDimension[y])[0] ?? 'purpose';
      return { key: s.key, label: s.label, number: i + 1, of, focus };
    }
  }
  const last = STAGES[of - 1];
  return { key: last.key, label: last.label, number: of, of, focus: null };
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
  const statusRecords = b.records.filter((r) => r.fields.some((f) => f.key === 'status' || f.type === 'enum'));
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
