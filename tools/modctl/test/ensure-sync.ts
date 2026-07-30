/**
 * Verify ensureShared's shared-lib sync (copyFiles overwriting) propagates BOTH
 * new files AND modifications to existing files. Shared libs are canonical in
 * template/, so apps/ is made to match — a barrel `index.ts` gaining an export
 * (because a module added a component to the lib) must reach apps/, not just
 * brand-new files. (Additions-only sync silently dropped the modified-file case,
 * leaving stale barrels — surfaced at install: attendance imported PageHeader
 * from a common/index.ts that never got the new export.)
 *
 * Run from tools/modctl:  bun test/ensure-sync.ts
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { copyFiles } from '../src/copy';

const REPO = new URL('../../..', import.meta.url).pathname.replace(/\/$/, '');
const TMP = join(REPO, 'tools/modctl/test/.tmp-ensure-sync');
const FROM = join(TMP, 'from');
const TO = join(TMP, 'to');
rmSync(TMP, { recursive: true, force: true });

// template ("from"): a lib whose barrel exports A + B, plus a new file b.ts
mkdirSync(join(FROM, 'lib'), { recursive: true });
writeFileSync(join(FROM, 'lib', 'index.ts'), "export { A } from './a';\nexport { B } from './b';\n");
writeFileSync(join(FROM, 'lib', 'a.ts'), 'export const A = 1;\n');
writeFileSync(join(FROM, 'lib', 'b.ts'), 'export const B = 2;\n'); // brand-new file

// apps ("to"): the lib already exists but with a STALE barrel (only A) and a.ts
mkdirSync(join(TO, 'lib'), { recursive: true });
writeFileSync(join(TO, 'lib', 'index.ts'), "export { A } from './a';\n"); // stale: missing B
writeFileSync(join(TO, 'lib', 'a.ts'), 'export const A = 1;\n');

copyFiles(['lib/**'], FROM, TO); // ensureShared-style: overwrite (no missingOnly)

let failures = 0;
const check = (label: string, ok: boolean): void => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures += 1;
};

console.log('shared-lib sync (overwrite)');
check('new file b.ts propagates', existsSync(join(TO, 'lib', 'b.ts')));
check(
  'MODIFIED existing barrel propagates (index.ts now exports B)',
  /export \{ B \}/.test(readFileSync(join(TO, 'lib', 'index.ts'), 'utf8')),
);
check('unchanged file a.ts still present', existsSync(join(TO, 'lib', 'a.ts')));

rmSync(TMP, { recursive: true, force: true });
console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
