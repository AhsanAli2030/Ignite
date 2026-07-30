/**
 * Round-trip proof for the surgical Prisma appliers, mirroring the ts-morph test.
 *   identity: revert (strip customer) -> baseline; apply/apply (idempotent); revert == baseline.
 *   roles:    apply DOCTOR to the live enum, apply again (idempotent), revert == original.
 *
 * Run from tools/modctl:  bun test/roundtrip-prisma.ts
 */
import { readFileSync } from 'node:fs';
import { applyIdentity, revertIdentity, applyRole, revertRole } from '../src/codemod/prisma';
import type { IdentityPin } from '../src/types';

const AUTH = new URL('../../../apps/api/prisma/schema/auth.prisma', import.meta.url).pathname;

let failures = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}`);
  if (!ok) failures += 1;
}

// --- identity ---
const idPin: IdentityPin = {
  schema: 'api/prisma/schema/auth.prisma',
  model: 'User',
  field: 'customer',
  type: 'Customer?',
  comment: 'storefront profile',
};
const installed = readFileSync(AUTH, 'utf8');
const baseline = revertIdentity(installed, idPin); // strip the (hand-written) customer line
const applied = applyIdentity(baseline, idPin);
const appliedTwice = applyIdentity(applied, idPin);
const afterId = revertIdentity(applied, idPin);

console.log('\nidentity (User.customer)');
check('baseline drops the customer field', !/^\s*customer\b/m.test(baseline));
check('apply adds it back', /^\s*customer Customer\? \/\/ storefront profile$/m.test(applied));
check('apply is idempotent', applied === appliedTwice);
check('revert∘apply == baseline (clean uninstall)', afterId === baseline);

// --- roles (synthetic DOCTOR against the live enum Role) ---
const withRole = applyRole(installed, 'DOCTOR');
const withRoleTwice = applyRole(withRole, 'DOCTOR');
const afterRole = revertRole(withRole, 'DOCTOR');

console.log('\nroles (enum Role)');
check('apply adds the member', /\n  DOCTOR\n/.test(withRole) && /enum Role \{[\s\S]*DOCTOR[\s\S]*\}/.test(withRole));
check('apply is idempotent', withRole === withRoleTwice);
check('revert∘apply == original', afterRole === installed);

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
