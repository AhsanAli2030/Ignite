/**
 * Which version of an app's spec a request names (spec §11.7, item 2). One function for the API and the mock, so the two answer
 * the same sentences and cannot drift: the API adds the folders it reads from, the mock its stored files.
 */
import type { SpecVersion } from './events';

/** What a request for one file of a version answers (404) when the version has no such file: the page says "This file isn’t in version N". */
export const SPEC_FILE_ABSENT = 'No such file';

export type VersionPick = {
  /** The version served: the one asked for, else the latest; null when there is none. */
  version: number | null;
  /** `snapshot`: the files kept with the version's job; `live`: the spec as it is now (a spec with no version yet, or the latest one made before versions were kept). */
  from: 'snapshot' | 'live';
};
export type VersionRefusal = { status: 400 | 404; message: string };

/**
 * `want` is the raw `?version=` value. None (or empty) is the latest. Not a whole number is 400; a number with no job behind it
 * is 404; a version that is not the latest and was not kept is 404 (the latest not kept is the live spec, as no later job has
 * changed it).
 */
export function pickVersion(versions: readonly Pick<SpecVersion, 'version' | 'kept'>[], want: string | null | undefined): VersionPick | VersionRefusal {
  if (want != null && want !== '' && !/^\d+$/.test(want)) return { status: 400, message: 'Which version?' };
  const latest = versions.at(-1);
  const n = want ? Number(want) : latest?.version;
  if (n === undefined) return { version: null, from: 'live' };
  const v = versions.find((x) => x.version === n);
  if (!v) return { status: 404, message: 'There is no such version.' };
  if (v.kept) return { version: n, from: 'snapshot' };
  if (v === latest) return { version: n, from: 'live' };
  return { status: 404, message: 'That version wasn’t kept.' };
}
