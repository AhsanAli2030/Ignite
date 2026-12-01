/**
 * The database a generated app is made for.
 *
 *   mysql   a MySQL server (the default): DATABASE_URL mysql://…, schema pushed with `prisma db push`.
 *   pglite  a file database: Postgres compiled to WebAssembly (PGlite), its data in api/pgdata. No database server, so
 *           the same app runs in a browser (WebContainer), a build container or a laptop
 *           (docs/superpowers/specs/2026-11-30-studio-browser-runtime-architecture-design.md). The schema is the
 *           Postgres one; tables are made from SQL Prisma writes (`migrate diff`), applied by PGlite itself.
 *
 * A project keeps the database it was created with: it is read back from its api/.env.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EmitFile } from '../gen/def';

export type AppDb = 'mysql' | 'pglite';

/** The DATABASE_URL of a new pglite project (relative to its api folder, where the API runs). */
export const PGLITE_URL = 'pglite:./pgdata';

export const isPgliteUrl = (url: string): boolean => url.startsWith('pglite:');

/** The database an existing project was made for, from its api/.env (mysql when it has none). */
export function projectDb(root: string): AppDb {
  const env = join(root, 'api', '.env');
  if (!existsSync(env)) return 'mysql';
  const url = /^DATABASE_URL=["']?([^"'\s]+)/m.exec(readFileSync(env, 'utf8'))?.[1] ?? '';
  return isPgliteUrl(url) ? 'pglite' : 'mysql';
}

/** `--db=` as given, else MODCTL_DB, else the project's own, else mysql. */
export function chooseDb(root: string, given?: string): AppDb {
  const want = given ?? process.env.MODCTL_DB;
  if (want === 'pglite' || want === 'postgres') return 'pglite';
  if (want === 'mysql') return 'mysql';
  if (want) throw new Error(`--db must be mysql or pglite, not "${want}"`);
  return projectDb(root);
}

/**
 * A Prisma schema file written for MySQL, made Postgres. Only what Postgres spells differently changes:
 *   provider "mysql" → "postgresql"; MediumText/LongText/TinyText → Text; DateTime(n) → Timestamp(n);
 *   index prefix lengths (`col(length: 191)`) dropped; MySQL's `@@fulltext` index dropped (search becomes word
 *   `contains`, see runtime/api/platform/crud.ts); a date column's `CURDATE()` default → CURRENT_DATE.
 * Idempotent: a file already made Postgres comes back unchanged.
 */
export function prismaForPostgres(text: string): string {
  return text
    .replace(/provider(\s*)=(\s*)"mysql"/g, 'provider$1=$2"postgresql"')
    .replace(/@db\.(MediumText|LongText|TinyText)\b/g, '@db.Text')
    .replace(/@db\.DateTime\((\d+)\)/g, '@db.Timestamp($1)')
    .replace(/@db\.DateTime\b(?!\()/g, '@db.Timestamp')
    .replace(/\(\s*length:\s*\d+\s*\)/g, '')
    .replace(/^[ \t]*@@fulltext\([^)]*\)[ \t]*\r?\n/gm, '')
    .replace(/dbgenerated\("\(CURDATE\(\)\)"\)/g, 'dbgenerated("CURRENT_DATE")');
}

const isSchemaFile = (path: string) => /^api\/prisma\/schema\/[^/]+\.prisma$/.test(path);

/** The plan's schema files for this database (the rest untouched). */
export function adaptFiles(files: EmitFile[], db: AppDb): EmitFile[] {
  if (db === 'mysql') return files;
  return files.map((f) => (isSchemaFile(f.path) && typeof f.contents === 'string' ? { ...f, contents: prismaForPostgres(f.contents) } : f));
}

/**
 * The project's schema files that are not generated (the base project's own, e.g. auth.prisma, edited by pins) made
 * Postgres on disk. Generated files carry a banner and were adapted in the plan, so their stamp still matches.
 */
export function adaptOwnSchemaFiles(root: string, db: AppDb): string[] {
  if (db === 'mysql') return [];
  const dir = join(root, 'api', 'prisma', 'schema');
  if (!existsSync(dir)) return [];
  const changed: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.prisma'))) {
    const file = join(dir, name);
    const text = readFileSync(file, 'utf8');
    if (/codecraft:sha /.test(text.split('\n').slice(0, 2).join('\n'))) continue;
    const next = prismaForPostgres(text);
    if (next !== text) {
      writeFileSync(file, next, 'utf8');
      changed.push(name);
    }
  }
  return changed;
}
