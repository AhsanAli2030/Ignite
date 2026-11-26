import type { BriefPatch } from '../shared';

/**
 * An interviewer's change to a website's brief, as it may be saved: never the person's uploads or the old style flag, and of the kit
 * record only its reason (what the person's words asked for is code's to hear: `SiteService.settleKit`). Null to drop it.
 */
export function sitePatch(p: BriefPatch): BriefPatch | null {
  const top = p.path.split('.')[0];
  if (top === 'cinematic' || top === 'assets' || top === 'prepared' || top === 'source') return null;
  if (p.path === 'kit') {
    const why = 'value' in p ? (p.value as { why?: unknown } | null)?.why : undefined;
    return typeof why === 'string' ? { path: 'kit.why', value: why } : null;
  }
  if (top === 'kit' && p.path !== 'kit.why') return null;
  return p;
}
