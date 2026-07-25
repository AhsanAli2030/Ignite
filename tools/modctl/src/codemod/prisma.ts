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
