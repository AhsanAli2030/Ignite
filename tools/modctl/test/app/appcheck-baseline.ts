/**
 * `app:check` over every spec folder, in-process, compared with a recorded baseline — the regression guard
 * for compiler changes (R0 in the any-app plan). Each app lands in one of three states:
 *
 *   clean      the full spec plans with no errors
 *   data-only  the full spec fails but `--scope=data` plans (a spec with no frontend yet)
 *   errors     both fail; the error locations are recorded
 *
 * A run fails when an app gets worse (clean → anything else, data-only → errors) or gains an error it didn't
 * have. Improvements are reported and recorded with `--update`.
 *
 *   bun test/app/appcheck-baseline.ts [--update] [--only=app,app] [--json]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { planApp } from '../../src/app/pipeline';

type State = 'clean' | 'data-only' | 'errors';
interface Entry {
  state: State;
  /** `file#/pointer` of each error (the message is kept short, it can change wording without a regression) */
  errors: string[];
  warnings: number;
}

const UPDATE = process.argv.includes('--update');
const JSON_OUT = process.argv.includes('--json');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',').filter(Boolean);
const SPECS = join(import.meta.dir, '..', '..', '..', '..', 'specs');
const FILE = join(import.meta.dir, 'golden', 'appcheck-baseline.json');

const apps = readdirSync(SPECS, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(SPECS, d.name, `${d.name}.manifest.json`)))
  .map((d) => d.name)
  .filter((a) => !ONLY || ONLY.includes(a))
  .sort();

function check(app: string): Entry {
  const keyOf = (e: { where: string; message: string }) => `${e.where} ${e.message.slice(0, 80)}`;
  let full: ReturnType<typeof planApp>;
  try {
    full = planApp(app);
  } catch (err) {
    return { state: 'errors', errors: [`(threw) ${(err as Error).message.slice(0, 120)}`], warnings: 0 };
  }
  const warnings = full.diagnostics.warnings.length;
  if ('files' in full && full.diagnostics.errors.length === 0) return { state: 'clean', errors: [], warnings };
  const errors = full.diagnostics.errors.map(keyOf);
  try {
    const data = planApp(app, { scope: 'data' });
    if ('files' in data && data.diagnostics.errors.length === 0) return { state: 'data-only', errors, warnings };
  } catch {
    /* the full result already says why */
  }
  return { state: 'errors', errors, warnings };
}

const RANK: Record<State, number> = { clean: 0, 'data-only': 1, errors: 2 };
const now: Record<string, Entry> = {};
for (const app of apps) now[app] = check(app);

const golden: Record<string, Entry> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
const worse: string[] = [];
const better: string[] = [];
const fresh: string[] = [];
for (const app of apps) {
  const was = golden[app];
  const is = now[app];
  if (!was) {
    fresh.push(app);
    continue;
  }
  const newErrors = is.errors.filter((e) => !was.errors.includes(e));
  if (RANK[is.state] > RANK[was.state] || newErrors.length) {
    worse.push(`${app}: ${was.state} → ${is.state}${newErrors.length ? `\n      new: ${newErrors.slice(0, 6).join('\n      new: ')}` : ''}`);
  } else if (RANK[is.state] < RANK[was.state] || is.errors.length < was.errors.length) {
    better.push(`${app}: ${was.state} → ${is.state} (${was.errors.length} → ${is.errors.length} errors)`);
  }
}

const counts = (m: Record<string, Entry>) =>
  (['clean', 'data-only', 'errors'] as State[]).map((s) => `${Object.values(m).filter((e) => e.state === s).length} ${s}`).join(' · ');

if (JSON_OUT) console.log(JSON.stringify({ now, worse, better, fresh }, null, 2));
else {
  for (const app of apps) if (now[app].state !== 'clean') console.log(`  ${now[app].state === 'errors' ? '✗' : '~'} ${app} (${now[app].state}): ${now[app].errors.slice(0, 2).join(' | ')}`);
  for (const l of better) console.log(`  ↑ ${l}`);
  for (const l of worse) console.log(`  ↓ ${l}`);
}

if (UPDATE || !existsSync(FILE)) {
  // a partial run (--only) keeps the other apps' entries
  const merged = ONLY ? { ...golden, ...now } : now;
  mkdirSync(join(import.meta.dir, 'golden'), { recursive: true });
  writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);
  console.log(`\n↻ baseline recorded: ${apps.length} apps — ${counts(now)}`);
  process.exit(0);
}
console.log(
  `\n${worse.length ? '✗' : '✓'} app:check over ${apps.length} specs — ${counts(now)}` +
    `${worse.length ? ` · ${worse.length} got worse` : ''}${better.length ? ` · ${better.length} improved (record with --update)` : ''}${fresh.length ? ` · ${fresh.length} new (${fresh.join(', ')})` : ''}`,
);
process.exit(worse.length ? 1 : 0);
