/**
 * Whole-plan fingerprints for every app in specs/: each planned file (platform, API, seed, web, views)
 * is hashed into golden/plans/<app>.json, so a generator change shows exactly which files of which
 * apps it moved. Pins (roles, modules, identity fields, seed calls) are fingerprinted too.
 *
 *   bun test/app/plan-golden.ts [--update] [--only=app,app]
 *
 * After an intended change, rerun with `--update` (or `--update --only=<app>` for that app alone).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { planApp } from '../../src/app/pipeline';

const UPDATE = process.argv.includes('--update');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',').filter(Boolean);
const SPECS = join(import.meta.dir, '..', '..', '..', '..', 'specs');
const DIR = join(import.meta.dir, 'golden', 'plans');

/** Files copied verbatim from tools/modctl/runtime into every app. */
const KIT = /^(web\/src\/appkit|api\/src\/platform)\//;
const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const apps = readdirSync(SPECS, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(SPECS, d.name, `${d.name}.manifest.json`)))
  .map((d) => d.name)
  .filter((a) => !ONLY || ONLY.includes(a))
  .sort();

let failed = 0;
mkdirSync(DIR, { recursive: true });
for (const app of apps) {
  const p = planApp(app);
  if (!('files' in p) || p.diagnostics.errors.length) {
    failed++;
    console.log(`  ✗ ${app} does not plan cleanly:\n${p.diagnostics.format()}`);
    continue;
  }
  const prints: Record<string, string> = {};
  for (const f of [...p.files].sort((a, b) => a.path.localeCompare(b.path))) prints[f.path] = hash(f.contents);
  prints['#pins'] = hash(JSON.stringify(p.pins));
  const file = join(DIR, `${app}.json`);
  if (UPDATE || !existsSync(file)) {
    writeFileSync(file, JSON.stringify(prints, null, 2) + '\n');
    console.log(`  ↻ ${app}: recorded ${Object.keys(prints).length} fingerprints`);
    continue;
  }
  const golden = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
  const changed = Object.keys(prints).filter((k) => golden[k] !== undefined && golden[k] !== prints[k]);
  const added = Object.keys(prints).filter((k) => golden[k] === undefined);
  const removed = Object.keys(golden).filter((k) => prints[k] === undefined);
  const all = [...changed.map((k) => `changed ${k}`), ...added.map((k) => `new ${k}`), ...removed.map((k) => `gone ${k}`)];
  // copies of the shared runtime (the same bytes in every app) are summarised; the app's own files are listed
  const kit = all.filter((l) => KIT.test(l.split(' ')[1]));
  const lines = all.filter((l) => !kit.includes(l));
  if (all.length) failed++;
  const kitNote = kit.length ? ` + ${kit.length} runtime cop${kit.length === 1 ? 'y' : 'ies'} (${kit.map((l) => l.split('/').pop()).join(', ')})` : '';
  console.log(
    all.length
      ? `  ✗ ${app}: ${lines.length} app file${lines.length === 1 ? '' : 's'} differ${lines.length === 1 ? 's' : ''}${kitNote}${lines.length ? `\n      ${lines.slice(0, 40).join('\n      ')}${lines.length > 40 ? `\n      … ${lines.length - 40} more` : ''}` : ''}`
      : `  ✓ ${app}: ${Object.keys(prints).length} files match`,
  );
}
console.log(`\n${failed ? '✗' : '✓'} plan fingerprints: ${apps.length - failed}/${apps.length} apps unchanged${failed ? ' (intended? rerun with --update)' : ''}`);
process.exit(failed ? 1 : 0);
