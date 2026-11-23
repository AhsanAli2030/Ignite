/**
 * An app approved with its Brief is built in one run: a Spec approved before it started, and the Build that follows it
 * (its `ref`). Both show on the Build tab as one page. A Spec approved after it passed (the two-step flow, or a change)
 * is not one.
 */
import type { Job } from '@/lib/mock/studio/schemas';

export function oneRunOf(spec: Job | undefined, jobs: Job[] | undefined): { on: boolean; build?: Job } {
  if (!spec || spec.kind !== 'SPEC' || spec.prompt || !spec.approvedAt) return { on: false };
  const build = jobs?.find((j) => j.kind === 'BUILD' && j.ref === spec.id);
  const early = !spec.startedAt || Date.parse(spec.approvedAt) <= Date.parse(spec.startedAt);
  return { on: !!build || early, build };
}

/** A Build that follows a Spec in one run (its page is the Build tab, not its own). */
export const followsSpec = (build: Job | undefined, jobs: Job[] | undefined) =>
  !!build?.ref && !!jobs?.some((j) => j.id === build.ref && j.kind === 'SPEC');

/**
 * A Build Studio started by itself the moment its Spec passed (a Brief with no skeleton, a plan changed in words): the same turn as that
 * Spec, though it carries no `ref`. Both times are the API's. `gap`: how long after the Spec's end that still is (ms).
 */
export const builtAfter = (build: Job | undefined, spec: Job | undefined, gap: number) =>
  !!build && !!spec && build.kind === 'BUILD' && !build.ref && spec.kind === 'SPEC' && spec.status === 'PASSED' && !!spec.endedAt
  && build.number > spec.number && Math.abs(Date.parse(build.createdAt) - Date.parse(spec.endedAt)) < gap;

