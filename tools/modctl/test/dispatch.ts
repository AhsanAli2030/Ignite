/**
 * Verify the pin dispatch (applyPins / revertPins) end-to-end against the real
 * eCommerce manifest. Builds a throwaway apps/ mirror of the four pinned files,
 * then runs the whole-manifest cycle:
 *   revertPins -> baseline (all pins stripped)
 *   applyPins  -> installed  (all pins present)
 *   applyPins  -> idempotent (unchanged)
 *   revertPins -> == baseline (clean uninstall)
 * Proves routing + grouping compose the appliers correctly. Touches only the mirror.
 *
 * Run from tools/modctl:  bun test/dispatch.ts
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { applyPins, revertPins } from '../src/codemod';
import { manifest } from '../../../template/modules/ecommerce.config';

const REPO = new URL('../../..', import.meta.url).pathname.replace(/\/$/, '');
const SRC_APPS = join(REPO, 'apps');
const MIRROR = join(REPO, 'tools/modctl/test/.tmp-apps');

const PINNED = [
  'api/src/app.module.ts',
  'web/src/config/modules.registry.ts',
  'api/prisma/seed.ts',
  'api/prisma/schema/auth.prisma',
];

rmSync(MIRROR, { recursive: true, force: true });
for (const rel of PINNED) {
  const dst = join(MIRROR, rel);
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(join(SRC_APPS, rel), dst);
}

const roots = { apps: MIRROR };
const snapshot = (): string => PINNED.map((rel) => `# ${rel}\n${readFileSync(join(MIRROR, rel), 'utf8')}`).join('\n');

let failures = 0;
const check = (label: string, ok: boolean): void => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures += 1;
};

revertPins(manifest.pins, roots);
const baseline = snapshot();

const applied = applyPins(manifest.pins, roots);
const installed = snapshot();

applyPins(manifest.pins, roots);
const installedTwice = snapshot();

const reverted = revertPins(manifest.pins, roots);
const after = snapshot();

console.log('\ndispatch (eCommerce manifest, 4 pinned files)');
check('applyPins reports every pin routed', applied.changes.length === 5); // 1 apiModule + 2 nav + 1 seed + 1 identity
check('baseline strips all pins', !/EcommerceModule|ecommerceNav|CartAction|seedEcommerce|customer /.test(baseline));
check('installed carries all pins', /EcommerceModule/.test(installed) && /ecommerceNav/.test(installed) && /CartAction/.test(installed) && /seedEcommerce/.test(installed) && /customer Customer\?/.test(installed));
check('applyPins is idempotent', installed === installedTwice);
check('revertPins reverses every pin', reverted.changes.length === 5);
check('revertPins∘applyPins == baseline (clean uninstall)', after === baseline);

rmSync(MIRROR, { recursive: true, force: true });
console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
