/**
 * Verify the shared-library resolver, ensureShared, and GC (read-only / dry —
 * nothing is copied or deleted). Most checks exercise the LOGIC directly
 * (resolve()'s dep closure; gc()'s reference counting via `exclude`, isolating
 * the chassis's own `uses` from whatever else happens to be installed) so they
 * hold no matter which modules are installed. One check is tied to the current
 * install snapshot — today that's attendance + chat, not eCommerce — and is
 * labeled as such.
 *
 * Run from tools/modctl:  bun test/shared.ts
 */
import { resolve, ensureShared, gc } from '../src/shared';
import { listModuleNames } from '../src/manifests';

let failures = 0;
const check = (label: string, ok: boolean): void => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures += 1;
};

const closure = await resolve(['ui', 'data-table', 'charts']);
console.log('\nresolve(["ui","data-table","charts"]) =', JSON.stringify(closure));
check('closure is exactly the three libs (deduped)', closure.length === 3 && ['ui', 'data-table', 'charts'].every((l) => closure.includes(l)));
check('deps precede dependents (ui before data-table)', closure.indexOf('ui') < closure.indexOf('data-table'));

// ensureShared now OVERWRITES (Task-10): `copied` is every lib in the resolved
// closure, not just newly-added ones — dry-run or not, and regardless of what
// already exists under apps/.
const ensured = await ensureShared(['ui', 'data-table', 'charts'], { dry: true });
console.log('ensureShared(dry).copied =', JSON.stringify(ensured.copied));
check('copied is the whole resolved closure (overwrite, not additions-only)', JSON.stringify(ensured.copied) === JSON.stringify(closure));

// --- gc() reference counting -------------------------------------------------
// Deterministic, install-state-independent: exclude every non-chassis module
// from consideration. referencedLibs() always adds the chassis's own `uses`
// unconditionally and skips isInstalled() entirely for excluded names, so this
// isolates "does the chassis alone keep this lib alive?" — true no matter which
// modules the catalog currently has or which of them are installed.
const allModules = listModuleNames().filter((n) => n !== 'chassis');

const gcUiIsolated = await gc(['ui'], { dry: true, exclude: allModules });
check(
  'ui is always kept — the chassis itself uses it, independent of installed modules',
  gcUiIsolated.kept.includes('ui') && gcUiIsolated.collected.length === 0,
);

const gcChartsIsolated = await gc(['charts'], { dry: true, exclude: allModules });
check(
  'charts is collectible once every module is excluded — the chassis never uses it',
  gcChartsIsolated.collected.includes('charts') && !gcChartsIsolated.kept.includes('charts'),
);

// Live-state check: today attendance (not eCommerce) is installed and uses
// charts, so an un-excluded GC must keep it. If the installed module set
// changes, this assertion's premise changes with it — the two exclude-based
// checks above cover the same reference-counting logic without that dependency.
const dryGc = await gc(['charts'], { dry: true });
console.log('gc(["charts"], dry) =', JSON.stringify(dryGc));
check('charts kept while attendance (which uses it) is installed', dryGc.kept.includes('charts') && !dryGc.collected.includes('charts'));

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
