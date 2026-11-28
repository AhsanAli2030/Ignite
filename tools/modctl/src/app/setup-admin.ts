/**
 * A generated app keeps none of the starter's demo accounts (`admin@codecraft.dev` / `admin123` and
 * `sam@codecraft.dev` / `user123`): their passwords are public, and the QA campaign of 2026-11-27 found one that could
 * read every workspace and change other people's accounts in a generated app.
 *
 * The base seed (`api/prisma/seed.ts`, copied from `apps/api`) is rewritten so that it:
 *  - turns the starter accounts off in a database that already has them (a reseed of an older app);
 *  - seeds one **setup administrator** only when the app seeds no ADMIN of its own. The test clock, timers and scenario
 *    replays are ADMIN-only, so `app:test` and `app:data` need one. Its password is derived from the app's own
 *    `JWT_ACCESS_SECRET`, so nobody outside the server knows it (anyone with that secret can mint sessions anyway).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const STARTER_EMAILS = ['admin@codecraft.dev', 'sam@codecraft.dev'];
export const SETUP_ADMIN_EMAIL = 'setup-admin@app.local';

/** The setup administrator's password, from the app's secret. */
export const setupPassword = (secret: string): string => createHash('sha256').update(`setup-admin:${secret}`).digest('base64url').slice(0, 24);

/** The setup administrator of a generated project, as its seed makes it (from `api/.env`). */
export function setupAdmin(root: string): { email: string; password: string; role: string } {
  const env = readFileSync(join(root, 'api', '.env'), 'utf8');
  const m = /^JWT_ACCESS_SECRET=["']?([^"'\n]+?)["']?\s*$/m.exec(env);
  if (!m) throw new Error('api/.env has no JWT_ACCESS_SECRET: the setup administrator has no password');
  return { email: SETUP_ADMIN_EMAIL, password: setupPassword(m[1]), role: 'ADMIN' };
}

const BEGIN = '// [modctl:accounts]';
const END = '// [/modctl:accounts]';

/** The base seed's account list, for an app that does (or doesn't) need the setup administrator. */
function accounts(needsAdmin: boolean): string {
  return `${BEGIN} a generated app has no starter accounts (their passwords are public); see tools/modctl/src/app/setup-admin.ts
import { createHash } from "node:crypto";
import { existsSync as envExists, readFileSync as readEnv } from "node:fs";
import { join as joinPath } from "node:path";
import { parse as parseEnv } from "dotenv";
const STARTER_EMAILS = ${JSON.stringify(STARTER_EMAILS)};
// the app's own secret first: a parent process (Studio, a test runner) may have set a different one in the environment
const APP_ENV = joinPath(__dirname, "..", ".env");
const SETUP_SECRET = (envExists(APP_ENV) ? parseEnv(readEnv(APP_ENV)).JWT_ACCESS_SECRET : undefined) ?? process.env.JWT_ACCESS_SECRET;
const demoUsers = ${needsAdmin ? 'SETUP_SECRET' : 'false'}
  ? [{ email: ${JSON.stringify(SETUP_ADMIN_EMAIL)}, password: createHash("sha256").update(\`setup-admin:\${SETUP_SECRET}\`).digest("base64url").slice(0, 24), firstName: "Setup", lastName: "Admin", role: Role.ADMIN }]
  : [];
${END}`;
}

/**
 * Rewrite `api/prisma/seed.ts` of a generated project (idempotent). `needsAdmin`: the app seeds no ADMIN of its own.
 * Returns whether the file changed (or would, with `check`).
 */
export function applySetupAdmin(root: string, needsAdmin: boolean, opts: { check?: boolean } = {}): boolean {
  const file = join(root, 'api', 'prisma', 'seed.ts');
  if (!existsSync(file)) return false;
  const before = readFileSync(file, 'utf8');
  let s = before;
  const block = accounts(needsAdmin);
  if (s.includes(BEGIN)) s = s.replace(new RegExp(`${BEGIN.replace(/[[\]/]/g, '\\$&')}[\\s\\S]*?${END.replace(/[[\]/]/g, '\\$&')}`), block);
  else {
    const list = /const demoUsers = \[[\s\S]*?\n\];/.exec(s);
    if (!list) return false;
    s = s.replace(list[0], block);
  }
  // an older database keeps the starter accounts: turn them off before seeding
  if (!s.includes('STARTER_EMAILS } }')) {
    s = s.replace(/async function main\(\) \{\n/, 'async function main() {\n  await prisma.user.updateMany({ where: { email: { in: STARTER_EMAILS } }, data: { isActive: false } });\n');
  }
  if (s === before) return false;
  if (!opts.check) writeFileSync(file, s);
  return true;
}
