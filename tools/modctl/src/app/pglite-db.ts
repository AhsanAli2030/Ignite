/**
 * The schema of a file-database app (app/dialect.ts) put into its data folder. `prisma db push` needs a database server,
 * so the two halves are split: Prisma writes the SQL between the schema last applied and the one generated
 * (`migrate diff --script`, no database needed), and PGlite runs it in the folder. The schema last applied is kept beside
 * the folder (`<folder>.schema/`), so the next change applies only what changed and the rows stay.
 *
 * A change that would lose rows (a table or column dropped) is refused, as `db push` refuses it, unless the caller
 * accepts the loss; `reset` starts the folder again (`--reset-db`).
 */
import { execa } from 'execa';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { localBin } from './local-bin';
import { isPgliteUrl } from './dialect';

/** The data folder a `pglite:` URL names, from the app's api folder (where the API and its scripts run). */
export function pgliteDir(apiDir: string, url: string): string {
  const dir = url.slice('pglite:'.length) || './pgdata';
  return isAbsolute(dir) ? dir : resolve(apiDir, dir);
}

/** The app's own DATABASE_URL (api/.env). */
function envUrl(apiDir: string): string {
  const m = /^DATABASE_URL=["']?([^"'\s]+)/m.exec(readFileSync(join(apiDir, '.env'), 'utf8'));
  if (!m || !isPgliteUrl(m[1])) throw new Error('api/.env does not name a pglite: database');
  return m[1];
}

/** Would this SQL lose rows that are already in the folder? */
const losesData = (sql: string) => /\bDROP\s+(TABLE|COLUMN|TYPE)\b|\bALTER\s+COLUMN\b[^;]*\bTYPE\b|\bSET\s+NOT\s+NULL\b/i.test(sql);

/** Run SQL in a PGlite folder, in one transaction, in a child process from the api folder (where @electric-sql/pglite resolves). */
export async function runPgliteSql(apiDir: string, dataDir: string, sql: string): Promise<void> {
  const file = join(tmpdir(), `modctl-pglite-${process.pid}-${Date.now()}.sql`);
  writeFileSync(file, sql, 'utf8');
  const code = [
    "const { PGlite } = await import('@electric-sql/pglite');",
    "const { readFileSync } = await import('node:fs');",
    `const db = new PGlite(${JSON.stringify(dataDir)});`,
    'await db.waitReady;',
    `const sql = readFileSync(${JSON.stringify(file)}, 'utf8');`,
    "try { await db.transaction(async (tx) => { await tx.exec(sql); }); } finally { await db.close(); }",
  ].join('\n');
  try {
    await execa('bun', ['-e', code], { cwd: apiDir, stdio: 'inherit' });
  } finally {
    rmSync(file, { force: true });
  }
}

/**
 * Bring the folder's tables up to the app's current schema (api/prisma/schema). `url` names another folder (a proof
 * database); by default the app's own. Returns what was applied ('none' when nothing had changed).
 */
export async function applyPgliteSchema(root: string, opts: { reset?: boolean; acceptDataLoss?: boolean; url?: string } = {}): Promise<'created' | 'changed' | 'none'> {
  const apiDir = join(root, 'api');
  const dataDir = pgliteDir(apiDir, opts.url ?? envUrl(apiDir));
  const applied = `${dataDir}.schema`;
  if (opts.reset) {
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(applied, { recursive: true, force: true });
  }
  const fresh = !existsSync(join(dataDir, 'PG_VERSION')) || !existsSync(applied);
  if (fresh) {
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(applied, { recursive: true, force: true });
  }
  const from = fresh ? ['--from-empty'] : ['--from-schema', applied];
  const diff = localBin(apiDir, 'prisma', ['migrate', 'diff', ...from, '--to-schema', 'prisma/schema', '--script']);
  const { stdout } = await execa(diff.cmd, diff.args, { cwd: apiDir, stderr: 'inherit' });
  const sql = stdout.trim();
  const empty = !sql || /^--\s*This is an empty migration\.?$/m.test(sql) && !/\b(CREATE|ALTER|DROP)\b/i.test(sql);
  if (!empty) {
    if (!fresh && losesData(sql) && !opts.acceptDataLoss) {
      throw new Error(`the schema change would lose data already in ${dataDir} (a table or column dropped or retyped); run again with --accept-data-loss or --reset-db\n${sql}`);
    }
    mkdirSync(dataDir, { recursive: true });
    await runPgliteSql(apiDir, dataDir, sql);
  }
  rmSync(applied, { recursive: true, force: true });
  cpSync(join(apiDir, 'prisma', 'schema'), applied, { recursive: true });
  return fresh ? 'created' : empty ? 'none' : 'changed';
}
