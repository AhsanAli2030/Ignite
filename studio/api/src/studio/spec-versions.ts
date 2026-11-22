/**
 * Versions of an app's spec: what `specs/<slug>/` held when a SPEC, BUILD or CHANGE job passed (spec §11.7, item 2). The folder is
 * one per project and rewritten in place, so a passing job copies its text files into its own job folder (`<job>/spec/`, runtime
 * state like the rest of `studio-data/jobs`). Plain functions on paths and rows, so a test needs no Nest and no database.
 */
import { Logger } from '@nestjs/common';
import { accessSync, constants, copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { DATA, SPECS } from './paths';
import { SPEC_FILE_ABSENT, pickVersion, rankVersions, type SpecVersion, type VersionJob } from './shared';

export type SpecNode = { name: string; path: string; kind: 'dir' | 'md' | 'json'; children?: SpecNode[] };

const ORDER = ['README.md', 'SPEC.md', 'modules', 'data-model.md', 'access.md', 'flows.md', 'redesign.md', 'design.md', 'elements.md'];
const order = (n: string) => { const i = ORDER.indexOf(n); return i === -1 ? (n.endsWith('.json') ? 50 : 40) : i; };
/** The files that are the spec: markdown and JSON, nothing that starts with a dot. */
const TEXT = /\.(md|json)$/;

const log = new Logger('SpecVersions');

/** The tree of a spec folder (the live one or a snapshot): directories, `.md` and `.json` files, in reading order. */
export function walkSpec(abs: string, rel = ''): SpecNode[] {
  return readdirSync(abs)
    .filter((n) => !n.startsWith('.'))
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .flatMap((n): SpecNode[] => {
      const full = path.join(abs, n);
      const p = rel ? `${rel}/${n}` : n;
      if (statSync(full).isDirectory()) return [{ name: n, path: p, kind: 'dir', children: walkSpec(full, p) }];
      if (n.endsWith('.md')) return [{ name: n, path: p, kind: 'md' }];
      if (n.endsWith('.json')) return [{ name: n, path: p, kind: 'json' }];
      return [];
    });
}

/** What reading one file of a spec folder gives: its text, or why not (the status the API answers with). */
export type Refusal = { ok: false; status: 400 | 404; message: string };
export function readSpecFile(root: string, rel: string): { ok: true; content: string } | Refusal {
  const abs = path.resolve(root, rel);
  const inside = path.relative(root, abs);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside) || !TEXT.test(abs)) return { ok: false, status: 400, message: 'That file isn’t part of the spec' };
  try {
    if (!statSync(abs).isFile()) return { ok: false, status: 404, message: SPEC_FILE_ABSENT };
    return { ok: true, content: readFileSync(abs, 'utf8') };
  } catch (e) {
    // a file that is not there is absent; one that is there and cannot be read (a folder that went wrong) is a version that cannot be read
    const gone = ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');
    return { ok: false, status: 404, message: gone ? SPEC_FILE_ABSENT : 'That version wasn’t kept.' };
  }
}

/** Where a job's snapshot of the spec lives. */
export const versionRoot = (jobDir: string) => path.join(jobDir, 'spec');
/** A job's folder, without making it (`jobDir` in paths.ts makes it, which a read must not). */
export const jobFolder = (id: string, jobs = path.join(DATA, 'jobs')) => path.join(jobs, id);

function copyText(from: string, to: string) {
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const src = path.join(from, name);
    if (statSync(src).isDirectory()) {
      mkdirSync(path.join(to, name), { recursive: true });
      copyText(src, path.join(to, name));
    } else if (TEXT.test(name)) copyFileSync(src, path.join(to, name));
  }
}

/**
 * Keeps the spec as it is now with the job that is passing: its `.md` and `.json` files, copied into `<jobDir>/spec/`. It is made
 * beside it and renamed into place, so a copy that stops half way is never mistaken for a version. Never throws (the job passes
 * either way): a failure is logged and the version is simply not kept. Returns whether it was kept.
 */
export function snapshotSpec(slug: string, jobDir: string, specsRoot = SPECS): boolean {
  const from = path.join(specsRoot, slug), to = versionRoot(jobDir), tmp = `${to}.tmp`;
  try {
    if (!statSync(from).isDirectory()) return false;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    copyText(from, tmp);
    rmSync(to, { recursive: true, force: true });
    renameSync(tmp, to);
    return true;
  } catch (e) {
    log.warn(`${slug}: the spec was not kept for this version (${jobDir}): ${(e as Error).message}`);
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* nothing left to clean */ }
    return false;
  }
}

/** A snapshot that can be read: a folder this process may list. A job that is gone, or a folder that is not one, is not kept. */
export function isKept(jobDir: string): boolean {
  try {
    const root = versionRoot(jobDir);
    if (!statSync(root).isDirectory()) return false;
    accessSync(root, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * The job rows the version rules read (shared `VersionJob`), made from the project's job rows. Only a SPEC, a BUILD or a CHANGE writes the
 * spec: a LOOK (the look prepared for a Brief) and an EXPLORE (a website read from its address) are never a version, nor a run under way.
 */
export type JobRow = { id: string; kind: 'SPEC' | 'BUILD' | 'CHANGE' | 'LOOK' | 'EXPLORE'; status: string; title: string | null; prompt: string | null; startedAt: Date | null; endedAt: Date | null; createdAt: Date };
const writesSpec = (j: JobRow): j is JobRow & { kind: VersionJob['kind'] } => j.kind === 'SPEC' || j.kind === 'BUILD' || j.kind === 'CHANGE';
export const versionJobs = (rows: readonly JobRow[]): VersionJob[] => rows.filter(writesSpec).map((j) => ({
  id: j.id, kind: j.kind, status: j.status, title: j.title, prompt: j.prompt, started: !!j.startedAt, at: (j.endedAt ?? j.startedAt ?? j.createdAt).getTime(),
}));

/**
 * The version a running job will be once it passes: its rank among the project's passed jobs had it ended now. The worker says it in the job's
 * `done` event, right after the snapshot and before `finish`, with the same `rankVersions` the list uses, so the two agree.
 */
export function versionAtEnd(rows: readonly JobRow[], jobId: string, now = Date.now()): number | undefined {
  const jobs = versionJobs(rows).map((j) => (j.id === jobId ? { ...j, status: 'PASSED', at: now } : j));
  return rankVersions(jobs).find((v) => v.jobId === jobId)?.version;
}

/** The project's versions, oldest first: its passed jobs ranked by when they ended, then id (`rankVersions`), each with whether its snapshot can be read. */
export function versionsOf(jobs: readonly VersionJob[], jobsRoot = path.join(DATA, 'jobs')): SpecVersion[] {
  return rankVersions(jobs).map((v) => ({ ...v, kept: isKept(jobFolder(v.jobId, jobsRoot)) }));
}

/** Where a request for a version reads from: that version's snapshot, or the live folder (a run stopped after the latest version left it as it is; or the latest version was made before versions were kept). */
export type Served = { ok: true; version: number | null; root: string; from: 'snapshot' | 'live' };

/** Which folder answers `?version=` (the raw query value): `pickVersion`'s answer, with the folders it names. `stopped`: a run stopped after the latest version. */
export function serve(versions: readonly SpecVersion[], want: string | undefined, live: string, jobsRoot = path.join(DATA, 'jobs'), stopped = false): Served | Refusal {
  const r = pickVersion(versions, want, stopped);
  if ('status' in r) return { ok: false, ...r };
  if (r.from === 'live') return { ok: true, version: r.version, root: live, from: 'live' };
  return { ok: true, version: r.version, root: versionRoot(jobFolder(versions.find((v) => v.version === r.version).jobId, jobsRoot)), from: 'snapshot' };
}
