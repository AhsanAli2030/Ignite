/**
 * Verify per-file sync in copyFiles({missingOnly:true}) — the mechanism
 * ensureShared uses so a grown shared lib (new files added under a directory
 * that's already present in apps/) still propagates, without clobbering files
 * already there.
 *
 * Two scenarios against a throwaway FROM/TO mirror (a 2-file "lib" dir):
 *   A. dest has only one of the two files -> missing file synced, existing
 *      file untouched (content + mtime), lib would be reported "copied".
 *   B. dest already has both files         -> nothing written, lib would be
 *      silently up-to-date (not reported "copied").
 *
 * Run from tools/modctl:  bun test/ensure-sync.ts
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { copyFiles } from '../src/copy';

const REPO = '/Users/mac/work/ar/CodeCraftStarter';
const TMP = join(REPO, 'tools/modctl/test/.tmp-ensure-sync');
const FROM = join(TMP, 'from');

rmSync(TMP, { recursive: true, force: true });

// Source: a 2-file "lib", standing in for a shared lib's files glob.
mkdirSync(join(FROM, 'lib'), { recursive: true });
writeFileSync(join(FROM, 'lib', 'a.txt'), 'source A\n');
writeFileSync(join(FROM, 'lib', 'b.txt'), 'source B\n');

let failures = 0;
const check = (label: string, ok: boolean): void => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures += 1;
};

// ── Scenario A: dest has only a.txt (b.txt missing) ─────────────────────────
const TO_A = join(TMP, 'to-partial');
mkdirSync(join(TO_A, 'lib'), { recursive: true });
writeFileSync(join(TO_A, 'lib', 'a.txt'), 'existing A — must survive\n');
const beforeContent = readFileSync(join(TO_A, 'lib', 'a.txt'), 'utf8');
const beforeMtime = statSync(join(TO_A, 'lib', 'a.txt')).mtimeMs;

const resultA = copyFiles(['lib/**'], FROM, TO_A, { missingOnly: true });

console.log('\nScenario A — dest has 1 of 2 files');
console.log('copyFiles(missingOnly).files =', JSON.stringify(resultA.files));
check('reports only the missing file as synced', resultA.files.length === 1 && resultA.files[0] === 'lib/b.txt');
check('missing file b.txt was copied', readFileSync(join(TO_A, 'lib', 'b.txt'), 'utf8') === 'source B\n');
check('pre-existing a.txt content untouched', readFileSync(join(TO_A, 'lib', 'a.txt'), 'utf8') === beforeContent);
check('pre-existing a.txt mtime untouched', statSync(join(TO_A, 'lib', 'a.txt')).mtimeMs === beforeMtime);
check('ensureShared-style: >=1 file synced => lib reported "copied"', resultA.files.length > 0);

// ── Scenario B: dest already has both files (fully up-to-date) ─────────────
const TO_B = join(TMP, 'to-complete');
mkdirSync(join(TO_B, 'lib'), { recursive: true });
writeFileSync(join(TO_B, 'lib', 'a.txt'), 'existing A\n');
writeFileSync(join(TO_B, 'lib', 'b.txt'), 'existing B\n');

const resultB = copyFiles(['lib/**'], FROM, TO_B, { missingOnly: true });

console.log('\nScenario B — dest already has both files');
console.log('copyFiles(missingOnly).files =', JSON.stringify(resultB.files));
check('nothing written when all files already present', resultB.files.length === 0);
check(
  'existing files left as-is (not overwritten from source)',
  readFileSync(join(TO_B, 'lib', 'a.txt'), 'utf8') === 'existing A\n' && readFileSync(join(TO_B, 'lib', 'b.txt'), 'utf8') === 'existing B\n',
);
check('ensureShared-style: 0 files synced => lib NOT reported "copied"', resultB.files.length === 0);

rmSync(TMP, { recursive: true, force: true });
console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
