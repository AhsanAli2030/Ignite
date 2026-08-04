/**
 * Proof for the writer's stale-[gen] removal pass. Scenarios:
 *   1. shrink the emit set        -> orphaned [gen] files deleted, empty dirs pruned
 *   2. check mode                 -> classified as removed, nothing deleted
 *   3. [owned] / [shared] / stray -> never deleted; stray warned
 *   4. hand-edited stale [gen]    -> warned, kept; --force deletes
 *   5. custom/ segment            -> never scanned, never warned
 *   6. unchanged emit set         -> zero-diff no-op (nothing removed)
 *
 * Run from tools/modctl:  bun test/removal.ts
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EmitFile } from '../src/gen/def';
import { writeOutputs } from '../src/gen/writer';

const TMP = new URL('./.tmp/removal', import.meta.url).pathname;
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

let failures = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures++;
}

const MOD = 'demo';
const gen = (path: string): EmitFile => ({ path, contents: `export const x = '${path}';\n` });
const opts = { root: TMP, moduleName: MOD };

const v1: EmitFile[] = [
  gen(`api/src/${MOD}/a.ts`),
  gen(`api/src/${MOD}/deep/b.ts`),
  gen(`web/src/modules/${MOD}/c.ts`),
  { path: `api/src/${MOD}/${MOD}.seams.ts`, contents: '// owned\n', owned: true },
  { path: `web/src/modules/${MOD}/pagination.ts`, contents: '// shared helper\n', shared: true },
];
writeOutputs(v1, opts);
// A stray file the generator never produced (no banner) + one under custom/.
writeFileSync(join(TMP, `api/src/${MOD}/notes.ts`), '// human notes\n');
mkdirSync(join(TMP, `api/src/${MOD}/custom`), { recursive: true });
writeFileSync(join(TMP, `api/src/${MOD}/custom/mine.ts`), '// custom\n');

// ── 1+2: emit set shrinks — a.ts and deep/b.ts are no longer produced ──────
const v2 = v1.filter((f) => !f.path.endsWith('a.ts') && !f.path.endsWith('b.ts'));

console.log('\ncheck mode');
const dry = writeOutputs(v2, { ...opts, check: true });
check('classifies both as removed', dry.removed.length === 2);
check('deletes nothing under check', existsSync(join(TMP, `api/src/${MOD}/a.ts`)));

console.log('\nreal removal');
const real = writeOutputs(v2, opts);
check('removed lists both', real.removed.length === 2);
check('a.ts gone', !existsSync(join(TMP, `api/src/${MOD}/a.ts`)));
check('deep/b.ts gone', !existsSync(join(TMP, `api/src/${MOD}/deep/b.ts`)));
check('empty deep/ pruned', !existsSync(join(TMP, `api/src/${MOD}/deep`)));
check('namespace root survives', existsSync(join(TMP, `api/src/${MOD}`)));

console.log('\nprotected files');
check('[owned] survives', existsSync(join(TMP, `api/src/${MOD}/${MOD}.seams.ts`)));
check('[shared] survives', existsSync(join(TMP, `web/src/modules/${MOD}/pagination.ts`)));
check('stray survives', existsSync(join(TMP, `api/src/${MOD}/notes.ts`)));
check('stray is warned', real.warned.some((w) => w.includes('notes.ts')));
check('custom/ not warned', !real.warned.some((w) => w.includes('custom/mine.ts')));
check('custom/ survives', existsSync(join(TMP, `api/src/${MOD}/custom/mine.ts`)));

// ── 6: zero-diff no-op ─────────────────────────────────────────────────────
console.log('\nunchanged emit set');
const noop = writeOutputs(v2, opts);
check('nothing removed on re-run', noop.removed.length === 0);
check('nothing written on re-run', noop.written.length === 0);

// ── 4: hand-edited stale [gen] file ────────────────────────────────────────
console.log('\nhand-edited stale [gen]');
const cPath = join(TMP, `web/src/modules/${MOD}/c.ts`);
writeFileSync(cPath, readFileSync(cPath, 'utf8') + '// hand edit\n');
const v3 = v2.filter((f) => !f.path.endsWith('c.ts'));
const kept = writeOutputs(v3, opts);
check('hand-edited file kept', existsSync(cPath));
check('hand-edited file warned', kept.warned.some((w) => w.includes('c.ts') && w.includes('--force')));
const forced = writeOutputs(v3, { ...opts, force: true });
check('--force removes it', forced.removed.some((p) => p.endsWith('c.ts')) && !existsSync(cPath));

console.log(failures === 0 ? '\nOK' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
