/** Site brief patches: the same path rules as ../patch.ts, validated against the site Brief. */
import { isUnsafeSegment, type BriefPatch } from '../patch';
import { siteBriefSchema, type SiteBrief } from './brief';

export function applySitePatch(brief: SiteBrief, patch: BriefPatch): SiteBrief {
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
  return siteBriefSchema.parse(next);
}
