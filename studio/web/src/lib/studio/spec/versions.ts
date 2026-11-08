/**
 * Which version of the spec the page reads, and whether it can be compared (spec §11.7, item 2). Pure, for the panel and `bun test`.
 */
import type { SpecVersion } from 'studio-shared';

/** The version shown: the one the person chose while it is still in the list, else the latest (none when there are none). */
export function shownVersion(versions: readonly SpecVersion[], asked: number | null): number | undefined {
  return asked !== null && versions.some((v) => v.version === asked) ? asked : versions.at(-1)?.version;
}

/** Compare reads a version against the one before it: it can when that one exists and was kept; otherwise `why` is the tooltip. */
export function compareOf(versions: readonly SpecVersion[], version: number | undefined): { can: boolean; why: string } {
  if (version === undefined || version <= 1) return { can: false, why: 'Nothing earlier to compare with' };
  const earlier = versions.find((v) => v.version === version - 1);
  return earlier?.kept ? { can: true, why: '' } : { can: false, why: 'The earlier version wasn’t kept' };
}
