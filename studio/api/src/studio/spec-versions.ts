/**
 * Versions of an app's spec: what `specs/<slug>/` held when a SPEC, BUILD or CHANGE job passed (spec §11.7, item 2). The folder is
 * one per project and rewritten in place, so a passing job copies its text files into its own job folder (`<job>/spec/`, runtime
 * state like the rest of `studio-data/jobs`). Plain functions on paths and rows, so a test needs no Nest and no database.
 */
import { Logger } from '@nestjs/common';
import { accessSync, constants, copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { DATA, SPECS } from './paths';
import { SPEC_FILE_ABSENT, pickVersion, type SpecVersion } from './shared';

export type SpecNode = { name: string; path: string; kind: 'dir' | 'md' | 'json'; children?: SpecNode[] };

const ORDER = ['README.md', 'SPEC.md', 'modules', 'data-model.md', 'access.md', 'flows.md', 'redesign.md', 'design.md', 'elements.md'];
const order = (n: string) => { const i = ORDER.indexOf(n); return i === -1 ? (n.endsWith('.json') ? 50 : 40) : i; };
/** The files that are the spec: markdown and JSON, nothing that starts with a dot. */
const TEXT = /\.(md|json)$/;
/** Longest prompt a version carries: the web cuts it to a line anyway. */
const PROMPT_MAX = 200;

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
  } catch {
    return { ok: false, status: 404, message: SPEC_FILE_ABSENT };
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

/** The part of a job row a version is made of. */
export type PassedJob = { id: string; kind: 'SPEC' | 'BUILD' | 'CHANGE'; title: string | null; prompt: string | null; startedAt: Date | null; endedAt: Date | null; createdAt: Date };
const KIND = { SPEC: 'plan', BUILD: 'build', CHANGE: 'change' } as const;
const endOf = (j: PassedJob) => (j.endedAt ?? j.startedAt ?? j.createdAt).getTime();

/** The project's versions, oldest first: its passed jobs ranked by when they ended, then id, so a rank never moves for a version that exists. */
export function versionsOf(jobs: readonly PassedJob[], jobsRoot = path.join(DATA, 'jobs')): SpecVersion[] {
  return [...jobs]
    .sort((a, b) => endOf(a) - endOf(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((j, i): SpecVersion => ({
      version: i + 1, jobId: j.id, at: new Date(endOf(j)).toISOString(), kind: KIND[j.kind], title: j.title, prompt: j.prompt ? j.prompt.slice(0, PROMPT_MAX) : null,
      kept: isKept(jobFolder(j.id, jobsRoot)),
    }));
}

/** Where a request for a version reads from: that version's snapshot, or the live folder for the latest one made before versions were kept. */
export type Served = { ok: true; version: number | null; root: string };

/** Which folder answers `?version=` (the raw query value): `pickVersion`'s answer, with the folders it names. */
export function serve(versions: readonly SpecVersion[], want: string | undefined, live: string, jobsRoot = path.join(DATA, 'jobs')): Served | Refusal {
  const r = pickVersion(versions, want);
  if ('status' in r) return { ok: false, ...r };
  if (r.from === 'live') return { ok: true, version: r.version, root: live };
  return { ok: true, version: r.version, root: versionRoot(jobFolder(versions.find((v) => v.version === r.version).jobId, jobsRoot)) };
}
