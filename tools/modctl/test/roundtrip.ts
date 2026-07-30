/**
 * Round-trip proof for the ts-morph appliers. For each real target file we:
 *   1. revert the pin  -> "chassis baseline" (pin absent)
 *   2. apply           -> installed (asserts the file changed)
 *   3. apply again     -> asserts idempotent (no duplicate)
 *   4. revert          -> asserts byte-identical to the baseline (clean uninstall)
 *
 * Step 4 is the invariant that matters: install then remove returns the file to
 * exactly its pre-install bytes, regardless of where ts-morph places the import.
 *
 * Run from tools/modctl:  bun test/roundtrip.ts
 */
import { readFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { openFile } from '../src/codemod/ts';
import { applyApiModule, revertApiModule } from '../src/codemod/apiModule';
import { applyNav, revertNav } from '../src/codemod/nav';
import { applySeed, revertSeed } from '../src/codemod/seed';
import type { SourceFile } from 'ts-morph';

const ROOT = new URL('../../..', import.meta.url).pathname.replace(/\/$/, '');
const TMP = `${ROOT}/tools/modctl/test/.tmp`;
mkdirSync(TMP, { recursive: true });

let failures = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures++;
}

type Applier<P> = (sf: SourceFile, pin: P) => void;

function edit<P>(path: string, fn: Applier<P>, pin: P): void {
  const { project, sf } = openFile(path);
  fn(sf, pin);
  project.saveSync();
}

function roundtrip<P>(name: string, src: string, apply: Applier<P>, revert: Applier<P>, pin: P): void {
  const tmp = `${TMP}/${name}`;
  copyFileSync(src, tmp);

  edit(tmp, revert, pin);
  const baseline = readFileSync(tmp, 'utf8');

  edit(tmp, apply, pin);
  const applied = readFileSync(tmp, 'utf8');

  edit(tmp, apply, pin);
  const appliedTwice = readFileSync(tmp, 'utf8');

  edit(tmp, revert, pin);
  const after = readFileSync(tmp, 'utf8');

  console.log(`\n${name}`);
  check('apply changes the file', applied !== baseline);
  check('apply is idempotent (no duplicate)', applied === appliedTwice);
  check('revert∘apply == baseline (clean uninstall)', after === baseline);
}

roundtrip(
  'app.module.ts',
  `${ROOT}/apps/api/src/app.module.ts`,
  applyApiModule,
  revertApiModule,
  { name: 'EcommerceModule', from: './ecommerce/ecommerce.module' },
);

roundtrip(
  'modules.registry.ts#moduleNav',
  `${ROOT}/apps/web/src/config/modules.registry.ts`,
  applyNav,
  revertNav,
  { export: 'ecommerceNav', from: '@/components/ecommerce/ecommerce.nav', into: 'moduleNav' as const },
);

roundtrip(
  'modules.registry.ts#headerActions',
  `${ROOT}/apps/web/src/config/modules.registry.ts`,
  applyNav,
  revertNav,
  { export: 'CartAction', from: '@/components/ecommerce/cart-action', into: 'headerActions' as const },
);

roundtrip(
  'seed.ts',
  `${ROOT}/apps/api/prisma/seed.ts`,
  applySeed,
  revertSeed,
  { name: 'seedEcommerce', from: './seed-ecommerce', call: 'await seedEcommerce(prisma);' },
);

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
