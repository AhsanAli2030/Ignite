/**
 * Paths and secrets for the edge-case harness. The database URL is read from
 * the real app's `apps/api/.env` (the same server/credentials `project:create`
 * uses) and is only ever handed to child processes through their environment —
 * never argv, never logs (see `mask`).
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/test/edge/lib
export const EDGE = join(HERE, '..');
export const REPO = join(EDGE, '..', '..', '..', '..');
export const APPS = join(REPO, 'apps');
export const TEMPLATE_MODULES = join(REPO, 'template', 'modules');
export const GEN_PROJECTS = join(REPO, 'gen-projects');
export const OUT = join(EDGE, '.out');
export const STATE = join(EDGE, '.state');
/** Per-probe clones live outside the repo (no workspace/git pollution). */
export const SCRATCH = process.env.EDGE_SCRATCH ?? join(tmpdir(), 'codecraft-edge');
export const CHROME = process.env.STUDIO_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';   // the same setting Studio's builder reads (studio/builder/src/shoot.ts): any machine that is not a Mac sets it
/** playwright-core, installed outside the repo (session scratch). */
export const PLAYWRIGHT = process.env.EDGE_PLAYWRIGHT ?? join(SCRATCH, '..', 'pw', 'node_modules', 'playwright-core', 'index.mjs');

for (const dir of [OUT, STATE, SCRATCH]) mkdirSync(dir, { recursive: true });

function readAppDatabaseUrl(): string {
  const envPath = join(APPS, 'api', '.env');
  if (!existsSync(envPath)) throw new Error('apps/api/.env missing — run `bun run setup` first');
  const m = readFileSync(envPath, 'utf8').match(/^DATABASE_URL=["']?(mysql:\/\/[^"'\s]+?)["']?\s*$/m);
  if (!m) throw new Error('apps/api/.env has no mysql DATABASE_URL');
  return m[1];
}

/** The app's server + credentials with only the database name swapped. */
export function dbUrl(dbName: string): string {
  if (!/^edge_[a-z0-9_]+_db$/.test(dbName)) throw new Error(`refusing non-edge database name: ${dbName}`);
  // (read when asked: the app checks that import this file need no database, and a build sandbox has no apps/api/.env)
  return readAppDatabaseUrl().replace(/\/[^/?]*(\?.*)?$/, `/${dbName}$1`);
}

/** Hide credentials in anything we log or persist. */
export function mask(text: string): string {
  return text.replace(/(mysql:\/\/[^:@\s"']+:)[^@\s"']+@/g, '$1***@');
}

/** Environment for every child process: never telemetry, never Prisma's
 *  interactive nags, never the data-loss consent override. */
export function childEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  delete env.PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION;
  return {
    ...env,
    CHECKPOINT_DISABLE: '1',
    PRISMA_HIDE_UPDATE_MESSAGE: '1',
    NEXT_TELEMETRY_DISABLED: '1',
    ...extra,
  };
}
