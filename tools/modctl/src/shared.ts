/**
 * Shared-library resolution and garbage collection. Libraries are reference-
 * counted by the `uses` of the chassis + every installed module:
 *  - resolve(uses)      → transitive closure over `deps` (deps before dependents)
 *  - ensureShared(uses) → sync every file in the closure from template/ into apps/, overwriting
 *  - gc(removedUses)    → delete libs in the removed closure that nothing else uses
 */
import {
  loadShared,
  loadModule,
  resolveManifest,
  listModuleNames,
  isInstalled,
  TEMPLATE,
  APPS,
} from './manifests';
import { copyFiles, deleteFiles } from './copy';

/** Transitive closure of shared libs over `deps`, deduped, deps before dependents. */
export async function resolve(uses: string[]): Promise<string[]> {
  const seen = new Set<string>();
  const order: string[] = [];
  const visit = async (name: string): Promise<void> => {
    if (seen.has(name)) return;
    seen.add(name);
    const lib = await loadShared(name);
    for (const dep of lib.deps) await visit(dep);
    order.push(name);
  };
  for (const u of uses) await visit(u);
  return order;
}

/**
 * Sync every lib in the closure of `uses` from template/ into apps/, OVERWRITING —
 * shared libs are canonical in template/, so apps/ is made to match. This
 * propagates both new files (a grown lib) AND modifications to existing files
 * (e.g. a barrel `index.ts` gaining an export when a module adds a component to
 * the lib). Additions-only sync silently dropped the modified-file case, leaving
 * stale barrels in apps/. GC still reclaims whole unreferenced libs on remove.
 */
export async function ensureShared(
  uses: string[],
  opts: { dry?: boolean; root?: string } = {},
): Promise<{ copied: string[] }> {
  const copied: string[] = [];
  for (const name of await resolve(uses)) {
    const lib = await loadShared(name);
    copyFiles(lib.files, TEMPLATE, opts.root ?? APPS, opts); // overwrite: app-tree shared libs mirror template/
    copied.push(name);
  }
  return { copied };
}

/**
 * The set of shared libs referenced by the chassis + all currently-installed
 * modules, skipping any module in `exclude` (the one being removed — so a dry
 * plan reports GC as-if-removed even while its files are still on disk).
 */
async function referencedLibs(exclude: Set<string>, root?: string): Promise<Set<string>> {
  const refs = new Set<string>();
  const add = async (uses: string[]): Promise<void> => {
    for (const lib of await resolve(uses)) refs.add(lib);
  };
  await add((await loadModule('chassis')).uses);
  for (const name of listModuleNames()) {
    if (name === 'chassis' || exclude.has(name)) continue;
    const m = await resolveManifest(name);
    if (isInstalled(m, root)) await add(m.uses);
  }
  return refs;
}

/**
 * Delete libs in the closure of `removedUses` that no remaining referent needs.
 * Pass `exclude: [name]` for the module being removed so it isn't counted as a
 * referent (needed for dry plans; harmless once its files are already gone).
 */
export async function gc(
  removedUses: string[],
  opts: { dry?: boolean; exclude?: string[]; root?: string } = {},
): Promise<{ collected: string[]; kept: string[] }> {
  const refs = await referencedLibs(new Set(opts.exclude ?? []), opts.root);
  const collected: string[] = [];
  const kept: string[] = [];
  for (const name of await resolve(removedUses)) {
    if (refs.has(name)) {
      kept.push(name);
      continue;
    }
    deleteFiles((await loadShared(name)).files, opts.root ?? APPS, opts);
    collected.push(name);
  }
  return { collected, kept };
}
