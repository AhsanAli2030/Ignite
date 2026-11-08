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
