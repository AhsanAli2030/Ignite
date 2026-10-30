/**
 * Coverage: how complete a Brief is, per dimension. Deterministic, so the interview steers by it
 * and the Approve gate can trust it; the model never scores itself.
 */
import type { Brief } from './brief';

export const DIMENSIONS = [
  { key: 'purpose', label: 'Purpose', weight: 8 },
  { key: 'roles', label: 'Roles', weight: 12 },
  { key: 'records', label: 'Records', weight: 16 },
  { key: 'lifecycles', label: 'Lifecycles', weight: 12 },
  { key: 'rules', label: 'Rules', weight: 10 },
  { key: 'screens', label: 'Screens', weight: 12 },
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

export function coverage(b: Brief): Coverage {
  const statusRecords = b.records.filter((r) => r.fields.some((f) => f.key === 'status' || f.type === 'enum'));
  const roleLanding = b.roles.filter((r) => b.screens.some((s) => s.roles.includes(r.key))).length;
  const recordScreens = b.records.filter((r) =>
    b.screens.some((s) => (s.kind === 'list' || s.kind === 'record' || s.kind === 'board') && s.key.toLowerCase().includes(r.key.toLowerCase())),
  ).length;

  const score: Record<DimensionKey, number> = {
    purpose: part(filled(b.app.name, b.app.oneLiner, b.app.audience), 3),
    roles: b.roles.length < 2 ? part(b.roles.length, 2) * 0.6 : part(b.roles.filter((r) => r.description).length, b.roles.length),
    records: (part(b.records.length, 3) + part(b.records.filter((r) => r.fields.length >= 3).length, Math.max(3, b.records.length))) / 2,
    lifecycles: statusRecords.length === 0
      ? part(b.lifecycles.length, 1)
      : part(b.lifecycles.filter((l) => l.states.length >= 2 && l.moves.length >= 1).length, statusRecords.length),
    rules: part(b.rules.length, 3),
    screens: b.roles.length === 0 ? 0 : (part(roleLanding, b.roles.length) + part(recordScreens, Math.max(1, b.records.length))) / 2,
    notifications: part(b.notifications.length, 1),
    reports: part(b.reports.length, 1),
    design: part(filled(b.design.direction, b.design.palette.accent, b.design.typeface.heading), 3),
    demo: part(b.demo.personas.length, 2),
  };

  // The weakest dimension is the one with the most weight still missing, so the interview asks
  // about what moves the total most.
  let total = 0;
  let weakest: DimensionKey | null = null;
  let missingMost = 0;
  for (const d of DIMENSIONS) {
    total += score[d.key] * d.weight;
    const missing = (1 - score[d.key]) * d.weight;
    if (missing > missingMost) [weakest, missingMost] = [d.key, missing];
  }
  const byDimension = Object.fromEntries(DIMENSIONS.map((d) => [d.key, Math.round(score[d.key] * 100)])) as Record<DimensionKey, number>;
  return { total: Math.round(total), byDimension, weakest };
}
