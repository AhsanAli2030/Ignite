/** Human-readable one-liners for a module's pins — shared by install/remove plans. */
import type { ModuleManifest } from './types';

export function describePins(manifest: ModuleManifest): string[] {
  const p = manifest.pins;
  const out: string[] = [];
  for (const x of p.identity ?? []) out.push(`identity  ${x.model}.${x.field} ${x.type}`);
  for (const x of p.apiModules ?? []) out.push(`apiModule ${x.name}`);
  for (const x of p.nav ?? []) out.push(`nav       ${x.export} → ${x.into}`);
  for (const x of p.seed ?? []) out.push(`seed      ${x.name}`);
  for (const x of p.roles ?? []) out.push(`role      ${x}`);
  for (const x of p.env ?? []) out.push(`env       ${x.key} (${x.scope})`);
  return out.length ? out : ['(none)'];
}
