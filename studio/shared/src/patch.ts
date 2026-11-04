/**
 * Brief patches: `path` is dot-separated ("records.2.fields", "design.palette.accent"); a numeric
 * segment indexes an array, and "-" appends. The Interviewer's update_brief tool emits these; the
 * same function applies them on the server and, optimistically, in the browser.
 */
import { briefSchema, type Brief } from './brief';

export type BriefPatch = { path: string; value: unknown };

/** Path segments that would leave the brief for its prototype chain. */
export const isUnsafeSegment = (k: string) => k === '__proto__' || k === 'prototype' || k === 'constructor';

export function applyPatch(brief: Brief, patch: BriefPatch): Brief {
  const next = structuredClone(brief) as Record<string, unknown>;
  const parts = patch.path.split('.');
  // a path walks plain objects: never up into their prototype
  if (parts.some(isUnsafeSegment)) throw new Error(`"${patch.path}" isn't a path in the brief`);
  let node: any = next;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    const idx = k === '-' ? node.length : /^\d+$/.test(k) ? Number(k) : k;
    if (node[idx] === undefined) node[idx] = /^\d+$|^-$/.test(parts[i + 1]) ? [] : {};
    node = node[idx];
  }
  const last = parts[parts.length - 1];
  if (last === '-' && Array.isArray(node)) node.push(patch.value);
  else node[/^\d+$/.test(last) ? Number(last) : last] = patch.value;
  return briefSchema.parse(next);
}
