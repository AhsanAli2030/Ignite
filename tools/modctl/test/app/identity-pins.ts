/**
 * S6: an app's `User` back-relations follow its model across generations. A renamed inverse must not leave a
 * stale line on the same relation name (that broke `prisma generate` for the AI-notes probe), a changed type is
 * rewritten, a line this app marked earlier and no longer wants is removed, and the chassis's own lines are kept.
 *
 *   bun test/app/identity-pins.ts
 */
import { APP_PIN_MARK, applyIdentity, reconcileIdentities } from '../../src/codemod/prisma';
import type { IdentityPin } from '../../src/types';

const pin = (field: string, type: string): IdentityPin => ({ schema: 'api/prisma/schema/auth.prisma', model: 'User', field, type, comment: APP_PIN_MARK });
const before = `model User {
  id            String         @id @default(cuid())
  email         String         @unique
  refreshTokens RefreshToken[]
  notes         Note[] @relation("Note_owner")
  profile       Profile? @relation("Profile_user")
  gone          Gone[] @relation("Gone_user") // ${APP_PIN_MARK}
  notifications Notification[]
}
`;
const pins = [pin('ownedNotes', 'Note[] @relation("Note_owner")'), pin('profile', 'Profile[] @relation("Profile_user")'), pin('notifications', 'Notification[]')];
let text = reconcileIdentities(before, 'User', pins);
for (const p of pins) text = applyIdentity(text, p);

const problems: string[] = [];
const expect = (ok: boolean, what: string) => {
  if (!ok) problems.push(what);
};
expect(!/^\s*notes\s/m.test(text), 'the renamed inverse "notes" is gone');
expect(/^\s*ownedNotes\s+Note\[\] @relation\("Note_owner"\)/m.test(text), 'the new name "ownedNotes" is there');
expect((text.match(/@relation\("Note_owner"\)/g) ?? []).length === 1, 'one field on relation Note_owner');
expect(/^\s*profile\s+Profile\[\] @relation\("Profile_user"\)/m.test(text), 'the changed type of "profile" is rewritten');
expect(!/^\s*gone\s/m.test(text), 'a marked line no pin wants any more is removed');
expect(/^\s*refreshTokens\s+RefreshToken\[\]/m.test(text), "the chassis's own line is kept");
expect(/^\s*email\s+String\s+@unique/m.test(text), 'scalar fields are kept');
expect(text.includes(`notifications Notification[] // ${APP_PIN_MARK}`), 'an unmarked app line gets the mark');
// a second run changes nothing
let again = reconcileIdentities(text, 'User', pins);
for (const p of pins) again = applyIdentity(again, p);
expect(again === text, 'reconciling twice is a no-op');

for (const p of problems) console.log(`  ✗ ${p}`);
if (problems.length) console.log(`\n--- result ---\n${text}`);
console.log(`\n${problems.length ? '✗' : '✓'} identity pins: ${problems.length ? `${problems.length} problem(s)` : 'renamed, retyped, orphaned and chassis lines all handled'}`);
process.exit(problems.length ? 1 : 0);
