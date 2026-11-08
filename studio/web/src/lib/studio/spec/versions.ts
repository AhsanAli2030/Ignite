/**
 * Which version of the spec the page reads, and whether it can be compared (spec §11.7, item 2). Pure, for the panel and `bun test`.
 */
import type { SpecCurrent, SpecVersion } from 'studio-shared';

/** What the page reads: a version, the spec as the run that stopped left it (`current`), or nothing yet. */
export type Viewing = number | 'current' | undefined;

/**
 * What is shown: the version or the stopped run the person chose while it is still there, else the stopped run (when one stopped
 * after the latest version), else the latest version (none when there are none).
 */
export function shownVersion(versions: readonly SpecVersion[], asked: number | 'current' | null, current: SpecCurrent | null): Viewing {
  if (asked === 'current' && current) return 'current';
  if (typeof asked === 'number' && versions.some((v) => v.version === asked)) return asked;
  return current ? 'current' : versions.at(-1)?.version;
}

/**
 * Compare reads what is shown against the version before it, and the spec a run left against the latest version. It can when that
 * version (`base`) exists and was kept; otherwise `why` is the tooltip.
 */
export function compareOf(versions: readonly SpecVersion[], viewing: Viewing): { can: boolean; why: string; base?: number } {
  const base = viewing === 'current' ? versions.at(-1)?.version : viewing === undefined || viewing <= 1 ? undefined : viewing - 1;
  if (base === undefined) return { can: false, why: 'Nothing earlier to compare with' };
  return versions.find((v) => v.version === base)?.kept ? { can: true, why: '', base } : { can: false, why: 'The earlier version wasn’t kept', base };
}

/**
 * What a line that names a spec version says (the plan edit's "That’s version 4.", the cards' "spec v4"): the number its `done` carried, else the
 * one the list of versions gives it. While that list is still being read the line is not said at all (`'wait'`): it never shows without the number
 * and then grows. When the list cannot be read, or has no such job, there is no number and the line is said without it, once.
 */
export function versionSaid(carried: number | undefined, found: number | undefined, lookup: 'loading' | 'ready' | 'failed'): number | 'wait' | undefined {
  if (carried !== undefined) return carried;
  if (lookup === 'loading') return 'wait';
  return lookup === 'ready' ? found : undefined;
}
