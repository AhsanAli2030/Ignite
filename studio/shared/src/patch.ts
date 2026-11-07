/**
 * Brief patches: `path` is dot-separated ("records.2.fields", "design.palette.accent"); a numeric
 * segment indexes an array, and "-" appends. The Interviewer's update_brief tool emits these; the
 * same function applies them on the server and, optimistically, in the browser.
 *
 * `remove` takes a list item or an object key out. An item is found by its words (`match`) when it is not where the
 * index says: Studio may have added or taken out a sentence since the page was built, and the person's removal still
 * has to take out the sentence they meant, or nothing. One walker serves the app Brief and the website Brief.
 */
import { briefSchema, type Brief } from './brief';

export type SetPatch = { op?: 'set'; path: string; value: unknown };
export type RemovePatch = { op: 'remove'; path: string; match?: string };
export type BriefPatch = SetPatch | RemovePatch;

/** A removal found nothing to remove: what it named is not there any more. */
export class PatchConflict extends Error {}

/** What the person is told then (the API's 409, the mock's, and the toast). */
export const REMOVE_CONFLICT = 'That sentence changed, so it wasn’t removed.';

/** What a list item says: a rule's text, a notification's trigger, or the string itself. */
export const itemText = (item: unknown): string =>
  typeof item === 'string' ? item : ((item as { text?: string; when?: string } | null)?.text ?? (item as { when?: string } | null)?.when ?? '');

const isIndex = (k: string) => /^\d+$/.test(k);
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

/** `root` with `patch` applied, as a copy. Not validated: the caller parses the result against its own schema. */
export function walkPatch<T extends object>(root: T, patch: BriefPatch): T {
  const next = structuredClone(root) as Record<string, any>;
  const parts = patch.path.split('.');
  if (parts.some((k) => UNSAFE.has(k))) throw new Error(`"${patch.path}" is not a place in the brief`);
  let node: any = next;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    const idx = k === '-' ? node.length : isIndex(k) ? Number(k) : k;
    if (node[idx] === undefined) {
      if (patch.op === 'remove') throw new PatchConflict(`Nothing at "${parts.slice(0, i + 1).join('.')}" to remove from`);
      node[idx] = /^\d+$|^-$/.test(parts[i + 1]) ? [] : {};
    }
    node = node[idx];
  }
  const last = parts[parts.length - 1];
  const at = isIndex(last) ? Number(last) : last;
  if (patch.op !== 'remove') {
    if (last === '-' && Array.isArray(node)) node.push(patch.value);
    else node[at] = patch.value;
  } else if (Array.isArray(node)) {
    const { match } = patch;
    const i = match === undefined
      ? (typeof at === 'number' && at < node.length ? at : -1)
      : typeof at === 'number' && at < node.length && itemText(node[at]) === match ? at : node.findIndex((x) => itemText(x) === match);
    if (i < 0) throw new PatchConflict(`Nothing at "${patch.path}"${match === undefined ? '' : ` says “${match}”`}`);
    node.splice(i, 1);
  } else if (node !== null && typeof node === 'object' && at in node) {
    delete node[at];
  } else {
    throw new PatchConflict(`Nothing at "${patch.path}" to remove`);
  }
  return next as T;
}

export const applyPatch = (brief: Brief, patch: BriefPatch): Brief => briefSchema.parse(walkPatch(brief, patch));
