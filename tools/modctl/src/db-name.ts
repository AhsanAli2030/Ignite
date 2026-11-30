/**
 * The names of the databases generated apps use, kept apart between checkouts of this repo.
 *
 * A worktree replica (.claude/skills/code-craft-worktree) points apps/api/.env at `app_db_wt_<replica>`. Every database
 * an app generated there makes carries the same `_wt_<replica>` ending, so two replicas (or a replica and the main
 * checkout) that generate an app of the same name never share one database: `bookingapp_db_wt_<replica>`.
 * In the main checkout there is no ending and every name is exactly what it always was.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPS } from './manifests';

/** MySQL's limit for a database name. */
const MAX = 64;

/** The database a mysql:// URL names (no query), or '' when it names none. */
export function databaseOf(url: string): string {
  return /^[a-z]+:\/\/[^/]+\/([^/?#"'\s]*)/i.exec(url.trim())?.[1] ?? '';
}

/** The `_wt_<replica>` ending of the database a URL names, or '' for the main checkout's. */
export function replicaSuffixOf(url: string): string {
  return /_wt_[A-Za-z0-9_]+$/.exec(databaseOf(url))?.[0] ?? '';
}

/** This checkout's ending, read from apps/api/.env (what `project` copies its server and credentials from): '' in the main checkout. */
export function replicaSuffix(envFile = join(APPS, 'api', '.env')): string {
  if (!existsSync(envFile)) return '';
  const url = /^\s*DATABASE_URL\s*=\s*["']?([^"'\s]+)/m.exec(readFileSync(envFile, 'utf8'))?.[1];
  return url ? replicaSuffixOf(url) : '';
}

const short = (s: string, n: number) => createHash('sha1').update(s).digest('hex').slice(0, n);

/**
 * `<stem><ending><suffix>`: the app's part, what kind of database it is (`_db`, `_test_db`, `_proof_<id>`), and the
 * checkout's ending. Without a suffix the name is returned untouched, whatever its length. With one, a name over
 * MySQL's 64 characters keeps its ending and its suffix whole and shortens the stem, marked with a short hash of the
 * full stem so two long names never meet; a suffix too long to leave the stem room is itself replaced by `_wt_<hash>`.
 */
export function scopedDbName(stem: string, ending: string, suffix: string = replicaSuffix()): string {
  if (!suffix) return `${stem}${ending}`;
  if (stem.length + ending.length + suffix.length <= MAX) return `${stem}${ending}${suffix}`;
  // a suffix that leaves the stem fewer than 16 characters gives way first
  const tail = MAX - ending.length - suffix.length < 16 ? `_wt_${short(suffix, 8)}` : suffix;
  const room = MAX - ending.length - tail.length;
  if (stem.length <= room) return `${stem}${ending}${tail}`;
  return `${stem.slice(0, Math.max(1, room - 7))}_${short(stem, 6)}${ending}${tail}`;
}

/** The database of the generated app `name` in this checkout: `<name>_db`, dashes as underscores. */
export function projectDbName(name: string, suffix: string = replicaSuffix()): string {
  return scopedDbName(name.replace(/-/g, '_'), '_db', suffix);
}
