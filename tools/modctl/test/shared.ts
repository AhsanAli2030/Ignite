/**
 * Verify the shared-library resolver + GC (read-only / dry — nothing is copied
 * or deleted). eCommerce is installed, so it references charts.
 *
 * Run from tools/modctl:  bun test/shared.ts
 */
import { resolve, ensureShared, gc } from '../src/shared';

let failures = 0;
const check = (label: string, ok: boolean): void => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures += 1;
};

const closure = await resolve(['ui', 'data-table', 'charts']);
console.log('\nresolve(["ui","data-table","charts"]) =', JSON.stringify(closure));
check('closure is exactly the three libs (deduped)', closure.length === 3 && ['ui', 'data-table', 'charts'].every((l) => closure.includes(l)));
check('deps precede dependents (ui before data-table)', closure.indexOf('ui') < closure.indexOf('data-table'));

const ensured = await ensureShared(['ui', 'data-table', 'charts'], { dry: true });
console.log('ensureShared(dry).copied =', JSON.stringify(ensured.copied));
check('all three already present (nothing to copy)', ensured.copied.length === 0);

// eCommerce installed → it references charts → charts must NOT be collectible.
const dryGc = await gc(['charts'], { dry: true });
console.log('gc(["charts"], dry) =', JSON.stringify(dryGc));
check('charts kept while eCommerce installed', dryGc.kept.includes('charts') && !dryGc.collected.includes('charts'));

// ui is referenced by the chassis → never collectible.
const dryGcUi = await gc(['ui'], { dry: true });
check('ui kept (chassis reference)', dryGcUi.kept.includes('ui') && dryGcUi.collected.length === 0);

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
