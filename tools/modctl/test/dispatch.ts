/**
 * Verify the pin dispatch (applyPins / revertPins) end-to-end against the real
 * attendance manifest. Builds a throwaway apps/ mirror of the four pinned files,
 * then runs the whole-manifest cycle:
 *   revertPins -> baseline (all pins stripped)
 *   applyPins  -> installed  (all pins present)
 *   applyPins  -> idempotent (unchanged)
 *   revertPins -> == baseline (clean uninstall)
 * Proves routing + grouping compose the appliers correctly. Touches only the mirror.
 *
 * (Originally exercised the eCommerce manifest; that module became a `.def.ts`
 * and its hand-written `.config.ts` no longer exists, so this now targets
 * attendance — the richest surviving hand-authored manifest: 1 apiModule +
 * 1 nav + 1 seed + 1 identity pin.)
 *
 * Run from tools/modctl:  bun test/dispatch.ts
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { applyPins, revertPins } from '../src/codemod';
import { manifest } from '../../../template/modules/attendance.config';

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

console.log('\ndispatch (attendance manifest, 4 pinned files)');
check('applyPins reports every pin routed', applied.changes.length === 4); // 1 apiModule + 1 nav + 1 seed + 1 identity
check('baseline strips all pins', !/AttendanceModule|attendanceNav|seedAttendance|employee /.test(baseline));
check(
  'installed carries all pins',
  /AttendanceModule/.test(installed) &&
    /attendanceNav/.test(installed) &&
    /seedAttendance/.test(installed) &&
    /employee Employee\?/.test(installed),
);
check('applyPins is idempotent', installed === installedTwice);
check('revertPins reverses every pin', reverted.changes.length === 4);
check('revertPins∘applyPins == baseline (clean uninstall)', after === baseline);

rmSync(MIRROR, { recursive: true, force: true });
console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
