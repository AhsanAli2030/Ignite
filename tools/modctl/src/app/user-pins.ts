/**
 * Stale User back-references. An app pins its relations' inverses onto `model User` in auth.prisma (identity pins),
 * and the pin codemod only ever adds: a pin is skipped when a member of that name exists, and nothing removes one
 * the spec no longer has. When a spec renames an inverse (Studio's Spec retry, an edit), the old line stays beside
 * the new one, both claim the same @relation name, and `prisma generate` refuses the schema (P1012).
 *
 * Before the pins are applied, this drops every User member that an app pin wrote (it names its relation, which the
 * base project's own members never do) and that the current pins don't write in exactly that form.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ModulePins } from '../types';

export function pruneStaleUserPins(root: string, pins: ModulePins): string[] {
  const file = join(root, 'api/prisma/schema/auth.prisma');
  if (!existsSync(file)) return [];
  const text = readFileSync(file, 'utf8');
  const open = /^model User \{$/m.exec(text);
  if (!open) return [];
  const start = open.index + open[0].length;
  const close = text.indexOf('\n}', start);
  if (close < 0) return [];
  const want = new Map((pins.identity ?? []).filter((p) => p.model === 'User').map((p) => [p.field, p.type.trim()]));
  const removed: string[] = [];
  const body = text
    .slice(start, close)
    .split('\n')
    .filter((line) => {
      const m = /^\s*(\w+)\s+(.*?)\s*(?:\/\/.*)?$/.exec(line);
      if (!m || !/@relation\("/.test(m[2])) return true;
      if (want.get(m[1]) === m[2].trim()) return true;
      removed.push(m[1]);
      return false;
    })
    .join('\n');
  if (!removed.length) return [];
  writeFileSync(file, text.slice(0, start) + body + text.slice(close));
  return removed;
}
