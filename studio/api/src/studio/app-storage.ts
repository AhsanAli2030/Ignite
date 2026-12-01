/**
 * What an app keeps on disk while nobody uses it. A generated app's code is made from its spec in seconds, so an idle
 * file-database app is packed down to what cannot be made again, and unpacked when it is opened:
 *
 *   kept, always   its database (api/pgdata, never moved or changed here), that database's schema stamp, its settings
 *                  (api/.env, web/.env.local: ports and the sign-in secrets), its spec (specs/<slug>), and a backup copy of
 *                  the database (studio-data/runtime/projects/<slug>/data, the newest few)
 *   removed        its generated code, packages links, build cache and built API
 *
 * `pack` removes nothing unless the backup copy was written and read back with the same number of accounts as the
 * database has. `unpack` has the generator make the code again around the kept files (`app:create --replace --keep-data`,
 * tools/modctl/src/commands/app.ts KEPT); a database folder that is gone is loaded from the newest backup copy.
 * An app on MySQL is never packed (its folder holds no data, and its cache is removed elsewhere).
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { DATA, GEN, REPO } from './paths';
import { childEnv } from './proc';

const run = promisify(execFile);
/** The same names as the generator's KEPT, per folder. */
const KEEP: Record<'api' | 'web', readonly string[]> = { api: ['pgdata', 'pgdata.schema', '.env'], web: ['.env.local'] };
const KEEP_BACKUPS = 5;
const BUN = { maxBuffer: 32 * 1048576, timeout: 10 * 60_000 } as const;

const root = (slug: string) => path.join(GEN, slug);
const backups = (slug: string) => path.join(DATA, 'runtime', 'projects', slug, 'data');

/** An app that keeps its data in a file database of its own (the only kind that is packed). */
export function fileDb(slug: string): boolean {
  const env = path.join(root(slug), 'api', '.env');
  return existsSync(env) && /^DATABASE_URL=["']?pglite:/m.test(readFileSync(env, 'utf8'));
}

/** Packed down: its settings are there (and its database, unless it is lost), its code is not. */
export const isPacked = (slug: string): boolean => fileDb(slug) && !existsSync(path.join(root(slug), 'web', 'package.json'));

/** How many accounts a database holds, and (with `out`) a compressed copy of it written there. Run in the app's own api folder, where its PGlite is. */
async function dump(api: string, out: string | null): Promise<number> {
  const code = [
    "const { PGlite } = await import('@electric-sql/pglite');",
    "const { writeFileSync } = await import('node:fs');",
    "const db = new PGlite('./pgdata'); await db.waitReady;",
    'const n = (await db.query(\'select count(*)::int as n from "User"\')).rows[0].n;',
    out ? `const blob = await db.dumpDataDir('gzip'); writeFileSync(${JSON.stringify(out)}, Buffer.from(await blob.arrayBuffer()));` : '',
    "await db.close(); console.log('USERS=' + n);",
  ].join('\n');
  const { stdout } = await run('bun', ['-e', code], { cwd: api, env: childEnv(), ...BUN });
  const n = /USERS=(\d+)/.exec(stdout)?.[1];
  if (n === undefined) throw new Error('the database did not answer');
  return Number(n);
}

/** How many accounts a backup copy holds (loaded into memory, never onto the app's database). */
async function usersIn(api: string, file: string): Promise<number> {
  const code = [
    "const { PGlite } = await import('@electric-sql/pglite');",
    "const { readFileSync } = await import('node:fs');",
    `const db = new PGlite({ loadDataDir: new Blob([readFileSync(${JSON.stringify(file)})]) }); await db.waitReady;`,
    'const n = (await db.query(\'select count(*)::int as n from "User"\')).rows[0].n;',
    "await db.close(); console.log('USERS=' + n);",
  ].join('\n');
  const { stdout } = await run('bun', ['-e', code], { cwd: api, env: childEnv(), ...BUN });
  return Number(/USERS=(\d+)/.exec(stdout)?.[1] ?? -1);
}

const newestBackup = (slug: string): string | null => {
  const dir = backups(slug);
  if (!existsSync(dir)) return null;
  const all = readdirSync(dir).filter((f) => f.endsWith('.tar.gz')).sort();
  return all.length ? path.join(dir, all[all.length - 1]) : null;
};

/**
 * Packs an app down. The caller has made sure nothing of it runs (no preview, no job). Returns what it freed (bytes), or why
 * it was left as it is.
 */
export async function pack(slug: string): Promise<{ ok: true; freed: number } | { ok: false; why: string }> {
  const dir = root(slug), api = path.join(dir, 'api');
  if (!fileDb(slug)) return { ok: false, why: 'not a file-database app' };
  if (isPacked(slug)) return { ok: false, why: 'packed already' };
  if (!existsSync(path.join(api, 'pgdata'))) return { ok: false, why: 'it has no database folder' };
  if (!existsSync(path.join(REPO, 'specs', slug, `${slug}.manifest.json`))) return { ok: false, why: 'its spec is missing, so its code could not be made again' };

  // 1. a backup copy, read back: the same number of accounts as the database has
  const out = path.join(backups(slug), `${new Date().toISOString().replace(/[:.]/g, '-')}-pack.tar.gz`);
  mkdirSync(path.dirname(out), { recursive: true });
  let users: number;
  try {
    users = await dump(api, out);
    const back = await usersIn(api, out);
    if (back !== users) { rmSync(out, { force: true }); return { ok: false, why: `the backup copy read back ${back} accounts, the database has ${users}` }; }
  } catch (e) {
    rmSync(out, { force: true });
    return { ok: false, why: `the backup copy could not be made: ${(e as Error).message.split('\n')[0]}` };
  }
  const all = readdirSync(backups(slug)).filter((f) => f.endsWith('.tar.gz')).sort();
  for (const f of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) rmSync(path.join(backups(slug), f), { force: true });

  // 2. the code and its caches go; what is kept is named, and is checked to be there afterwards
  const before = sizeOf(dir);
  for (const part of ['api', 'web'] as const) {
    const p = path.join(dir, part);
    if (!existsSync(p)) continue;
    for (const name of readdirSync(p)) if (!KEEP[part].includes(name)) rmSync(path.join(p, name), { recursive: true, force: true });
  }
  for (const name of readdirSync(dir)) if (name !== 'api' && name !== 'web') rmSync(path.join(dir, name), { recursive: true, force: true });
  if (!existsSync(path.join(api, 'pgdata')) || !existsSync(path.join(api, '.env'))) throw new Error(`${slug}: its database or settings are not where they were after packing`);
  return { ok: true, freed: Math.max(0, before - sizeOf(dir)) };
}

/** Makes a packed app's code again around its database and settings. Returns what it did, for the log. */
export async function unpack(slug: string): Promise<string | null> {
  if (!isPacked(slug)) return null;
  const api = path.join(root(slug), 'api');
  const lost = !existsSync(path.join(api, 'pgdata'));
  const t0 = Date.now();
  const made = await run('bun', ['tools/modctl/src/cli.ts', 'app:create', slug, '--replace', '--keep-data', '--no-scenarios', '--db=pglite'], { cwd: REPO, env: childEnv(), ...BUN }).catch((e: { stdout?: string; stderr?: string; message: string }) => {
    throw new Error(`${slug} could not be made again: ${(`${e.stdout ?? ''}${e.stderr ?? ''}`.trim().split('\n').slice(-3).join(' ') || e.message).slice(0, 400)}`);
  });
  void made;
  let note = `made again from its spec in ${((Date.now() - t0) / 1000).toFixed(1)} s, its database as it was`;
  if (lost) {
    // its database folder was gone: the generator made a new one (with the demo data); the newest backup copy takes its place
    const file = newestBackup(slug);
    if (file) {
      const code = [
        "const { PGlite } = await import('@electric-sql/pglite');",
        "const { readFileSync, rmSync } = await import('node:fs');",
        "rmSync('./pgdata', { recursive: true, force: true });",
        `const db = new PGlite('./pgdata', { loadDataDir: new Blob([readFileSync(${JSON.stringify(file)})]) }); await db.waitReady; await db.close();`,
      ].join('\n');
      await run('bun', ['-e', code], { cwd: api, env: childEnv(), ...BUN });
      note = `made again from its spec; its database folder was missing, so the backup copy ${path.basename(file)} was loaded`;
    } else note = 'made again from its spec; its database folder was missing and there was no backup copy, so it starts with its demo data';
  }
  return note;
}

function sizeOf(p: string): number {
  let n = 0;
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(f);
      else if (e.isFile()) n += statSync(f).size;
    }
  };
  try { walk(p); } catch { /* gone meanwhile */ }
  return n;
}
