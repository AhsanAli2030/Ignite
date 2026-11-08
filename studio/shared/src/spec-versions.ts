/**
 * Which version of an app's spec a request names, how the versions are ranked, and where a run stopped (spec §11.7, item 2). One set
 * of functions for the API and the mock, so the two answer the same sentences and cannot drift: the API adds the folders it reads
 * from, the mock its stored files.
 */
import type { SpecCurrent, SpecVersion } from './events';

/** What reading one file of a version answers (404) when the version has no such file: the page says "This file isn’t in version N". */
export const SPEC_FILE_ABSENT = 'No such file';
/** The longest prompt a version carries: the web cuts it to a line anyway. */
export const PROMPT_MAX = 200;

/** A job of an app as the version rules read it. `at`: when it ended (ms), else when it started, else when it was made. */
export type VersionJob = {
  id: string;
  kind: 'SPEC' | 'BUILD' | 'CHANGE';
  /** The job's status: only `PASSED` makes a version; `QUEUED` and `RUNNING` are a run on its way. */
  status: string;
  title: string | null;
  prompt: string | null;
  /** The job began (a job cancelled while it waited never touched the spec). */
  started: boolean;
  at: number;
};

const KIND = { SPEC: 'plan', BUILD: 'build', CHANGE: 'change' } as const;
const byEnd = (a: VersionJob, b: VersionJob) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The versions of an app, oldest first, without `kept` (the caller knows where the snapshots are): its passed jobs ranked by when they
 * ended, then id, so a rank never moves for a version that exists.
 */
export function rankVersions(jobs: readonly VersionJob[]): Omit<SpecVersion, 'kept'>[] {
  return jobs.filter((j) => j.status === 'PASSED').sort(byEnd).map((j, i) => ({
    version: i + 1, jobId: j.id, at: new Date(j.at).toISOString(), kind: KIND[j.kind], title: j.title, prompt: j.prompt ? j.prompt.slice(0, PROMPT_MAX) : null,
  }));
}

/**
 * The run that stopped after the latest version, or null: the newest finished job (one that began) when it is a SPEC or a BUILD that
 * did not pass. A CHANGE that did not pass leaves nothing of its own (the worker puts the manifest back and generates the app again),
 * so the spec is the latest version. A job on its way means null, because it is rewriting the spec: while it runs, the latest version
 * is what is read.
 */
export function stoppedAfter(jobs: readonly VersionJob[]): SpecCurrent | null {
  if (jobs.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING')) return null;
  const newest = jobs.filter((j) => j.status === 'PASSED' || j.started).sort(byEnd).at(-1);
  if (!newest || newest.status === 'PASSED' || newest.kind === 'CHANGE') return null;
  return { jobId: newest.id, at: new Date(newest.at).toISOString(), kind: KIND[newest.kind] as SpecCurrent['kind'], title: newest.title, prompt: newest.prompt ? newest.prompt.slice(0, PROMPT_MAX) : null };
}

export type VersionPick = {
  /** The version served: the one asked for, else the latest; null when there is none, or when the spec is what a run left (`current`). */
  version: number | null;
  /** `snapshot`: the files kept with the version's job; `live`: the spec as it is now (a spec with no version yet, the spec a stopped run left, or the latest version made before versions were kept). */
  from: 'snapshot' | 'live';
};
export type VersionRefusal = { status: 400 | 404; message: string };

/**
 * `want` is the raw `?version=` value. With none (or empty) the spec is read as it stands when a run stopped after the latest version
 * (`stopped`), else the latest version. Not a whole number is 400; a number with no job behind it is 404; a version that is not the
 * latest and was not kept is 404 (the latest not kept is the live spec, as no later job has changed it).
 */
export function pickVersion(versions: readonly Pick<SpecVersion, 'version' | 'kept'>[], want: string | null | undefined, stopped = false): VersionPick | VersionRefusal {
  if (want != null && want !== '' && !/^\d+$/.test(want)) return { status: 400, message: 'Which version?' };
  if (!want && stopped) return { version: null, from: 'live' };
  const latest = versions.at(-1);
  const n = want ? Number(want) : latest?.version;
  if (n === undefined) return { version: null, from: 'live' };
  const v = versions.find((x) => x.version === n);
  if (!v) return { status: 404, message: 'There is no such version.' };
  if (v.kept) return { version: n, from: 'snapshot' };
  if (v === latest) return { version: n, from: 'live' };
  return { status: 404, message: 'That version wasn’t kept.' };
}
