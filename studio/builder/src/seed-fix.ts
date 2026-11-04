/**
 * The demo data repaired in code during a build (tools/modctl/src/app/seed-repair.ts): what the whole check finds wrong
 * in seed/catalog.json or seed/users.json with one right answer — a state, an enum value or a role that is nearly
 * right, a field the record doesn't have, a missing id or key, a bad date, a reference to a row that doesn't exist,
 * a repeated unique row — is fixed on disk, so a seed problem never stops a build. The database keeps the rows the
 * Spec stage loaded; this makes the files agree with the app as built.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Checker, Manifest } from './checker.ts';
import { readJson } from './context.ts';

type SeedProblem = { where: string; message: string };
type Repair = (model: unknown, seed: { users?: unknown; catalog?: unknown }, problems: SeedProblem[]) => { seed: { users?: unknown; catalog?: unknown }; fixed: string[]; left: SeedProblem[] };
// loaded by path: the generator stays out of this package's typecheck (as in checker.ts)
const MODULE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'tools', 'modctl', 'src', 'app', 'seed-repair.ts');
const { repairSeed } = (await import(MODULE)) as { repairSeed: Repair };

/** Repairs the app's demo data where the whole check finds problems in it; returns the repairs made. */
export function repairDemoData(root: string, slug: string, whole: Checker, manifest: Manifest, log: (s: string) => void): string[] {
  const { verdict, model } = whole.checkWithModel(manifest);
  const problems = verdict.errors.filter((e) => e.where.startsWith('seed/'));
  if (!problems.length || !model) return [];
  const dir = path.join(root, 'specs', slug, 'seed');
  const catalog = readJson(path.join(dir, 'catalog.json'));
  const users = readJson(path.join(dir, 'users.json'));
  const r = repairSeed(model, { catalog: catalog ?? {}, ...(users ? { users } : {}) }, problems);
  if (!r.fixed.length) return [];
  if (catalog) writeFileSync(path.join(dir, 'catalog.json'), `${JSON.stringify(r.seed.catalog, null, 2)}\n`);
  if (users && r.seed.users) writeFileSync(path.join(dir, 'users.json'), `${JSON.stringify(r.seed.users, null, 2)}\n`);
  whole.reseed();
  for (const f of r.fixed) log(`seed repaired ${f}`);
  for (const p of r.left) log(`seed left ${p.where}: ${p.message}`);
  return r.fixed;
}
