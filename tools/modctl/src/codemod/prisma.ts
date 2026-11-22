/**
 * Surgical Prisma appliers. Prisma has no TS AST tool in this stack, so these
 * work on the file text: locate a `model`/`enum` block by brace-matching from
 * its header, then insert / remove a single line inside it. Both operations are
 * idempotent (guarded by an existence probe) and exact inverses.
 *
 * revert matches a line by its leading identifier only, so it removes a field
 * whatever its alignment or trailing comment — the hand-written form reverts too.
 */
import type { IdentityPin } from '../types';

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Brace-match a `model X { … }` / `enum X { … }` block; returns the `{` and `}` offsets. */
function findBlock(text: string, kind: 'model' | 'enum', name: string): { open: number; close: number } {
  const header = new RegExp(`(^|\\n)\\s*${kind}\\s+${escapeRegExp(name)}\\s*\\{`);
  const m = header.exec(text);
  if (!m) throw new Error(`${kind} ${name} not found`);
  const open = text.indexOf('{', m.index);
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return { open, close: i };
    }
  }
  throw new Error(`unbalanced braces for ${kind} ${name}`);
}

/** True if any line in the block begins with `ident` (ignoring indentation). */
function blockHasMember(text: string, kind: 'model' | 'enum', name: string, ident: string): boolean {
  const { open, close } = findBlock(text, kind, name);
  return new RegExp(`^[ \\t]*${escapeRegExp(ident)}\\b`, 'm').test(text.slice(open + 1, close));
}

/** Insert `line` as the last line before the block's closing `}`. */
function insertLast(text: string, kind: 'model' | 'enum', name: string, line: string): string {
  const { close } = findBlock(text, kind, name);
  const lead = text[close - 1] === '\n' ? '' : '\n';
  return `${text.slice(0, close)}${lead}${line}\n${text.slice(close)}`;
}

/** Remove the block line whose leading identifier is `ident` (with its own newline). */
function removeMember(text: string, kind: 'model' | 'enum', name: string, ident: string): string {
  const { open, close } = findBlock(text, kind, name);
  const body = text.slice(open + 1, close);
  const probe = new RegExp(`\\n[ \\t]*${escapeRegExp(ident)}\\b[^\\n]*(?=\\n)`);
  return text.slice(0, open + 1) + body.replace(probe, '') + text.slice(close);
}

/** identity pin: add a relation field to a model in another module's schema. */
export function applyIdentity(text: string, pin: IdentityPin): string {
  if (blockHasMember(text, 'model', pin.model, pin.field)) return text;
  const line = `  ${pin.field} ${pin.type}${pin.comment ? ` // ${pin.comment}` : ''}`;
  return insertLast(text, 'model', pin.model, line);
}

export function revertIdentity(text: string, pin: IdentityPin): string {
  return removeMember(text, 'model', pin.model, pin.field);
}

/** roles pin: add / remove a member of `enum Role`. */
export function applyRole(text: string, member: string): string {
  if (blockHasMember(text, 'enum', 'Role', member)) return text;
  return insertLast(text, 'enum', 'Role', `  ${member}`);
}

export function revertRole(text: string, member: string): string {
  return removeMember(text, 'enum', 'Role', member);
}

/** The comment that marks a `User` line as written by an app's identity pins (so a later generation can remove it). */
export const APP_PIN_MARK = 'app pin';

/**
 * App mode (S6): bring the `User` back-relations in line with the app's current pins before they are applied.
 * - a line naming a relation (`@relation("Note_owner")`) that a pin now gives another field name is removed: two
 *   fields on one relation name break `prisma generate` (an inverse renamed from `notes` to `ownedNotes`);
 * - a pinned field whose type changed (`Profile?` → `Profile[]`) is rewritten;
 * - a line this app marked earlier that no pin asks for any more (its relation is gone) is removed.
 * Lines the chassis owns (no mark, no clash) are never touched.
 */
export function reconcileIdentities(text: string, model: string, pins: IdentityPin[]): string {
  const relOf = (s: string) => /@relation\("([^"]+)"/.exec(s)?.[1];
  let out = text;
  const { open, close } = findBlock(out, 'model', model);
  const lines = out.slice(open + 1, close).split('\n');
  const want = new Map(pins.map((p) => [p.field, p]));
  const wantRel = new Map(pins.flatMap((p) => (relOf(p.type) ? [[relOf(p.type)!, p.field] as const] : [])));
  const kept = lines.filter((line) => {
    const m = /^[ \t]*([A-Za-z_][A-Za-z0-9_]*)\s+(.*)$/.exec(line);
    if (!m || line.trim().startsWith('//') || line.trim().startsWith('@@')) return true;
    const [, field, rest] = m;
    const rel = relOf(rest);
    // another field on a relation name a pin now owns
    if (rel && wantRel.has(rel) && wantRel.get(rel) !== field) return false;
    // a line this app pinned earlier that is no longer wanted
    if (rest.includes(`// ${APP_PIN_MARK}`) && !want.has(field)) return false;
    return true;
  });
  const rewritten = kept.map((line) => {
    const m = /^([ \t]*)([A-Za-z_][A-Za-z0-9_]*)\s+([^/\n]*?)\s*(\/\/.*)?$/.exec(line);
    if (!m) return line;
    const pin = want.get(m[2]);
    // the same type, already marked: nothing to do (an unmarked app line gets the mark, so a later run can remove it)
    if (!pin || (m[3].trim() === pin.type.trim() && (!pin.comment || (m[4] ?? '').includes(pin.comment)))) return line;
    return `${m[1]}${pin.field} ${pin.type}${pin.comment ? ` // ${pin.comment}` : ''}`;
  });
  out = out.slice(0, open + 1) + rewritten.join('\n') + out.slice(close);
  return out;
}
