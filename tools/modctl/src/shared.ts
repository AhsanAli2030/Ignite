/**
 * Shared-library resolution and garbage collection. Libraries are reference-
 * counted by the `uses` of the chassis + every installed module:
 *  - resolve(uses)      → transitive closure over `deps` (deps before dependents)
 *  - ensureShared(uses) → per-file sync: copy any file in the closure missing from apps/
 *  - gc(removedUses)    → delete libs in the removed closure that nothing else uses
 */
import {
  loadShared,
  loadModule,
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
 * Copy any file (within a lib in the closure of `uses`) that's missing from
 * apps/ — existing destination files are never touched, so a grown lib's new
 * files still propagate even though the lib's directory already exists there.
 * A lib is reported "copied" iff at least one of its files was actually synced.
 */
export async function ensureShared(uses: string[], opts: { dry?: boolean } = {}): Promise<{ copied: string[] }> {
  const copied: string[] = [];
  for (const name of await resolve(uses)) {
    const lib = await loadShared(name);
    const { files } = copyFiles(lib.files, TEMPLATE, APPS, { ...opts, missingOnly: true });
    if (files.length) copied.push(name); // a lib whose files were all already present is silently up-to-date
  }
  return { copied };
}

/**
 * The set of shared libs referenced by the chassis + all currently-installed
 * modules, skipping any module in `exclude` (the one being removed — so a dry
 * plan reports GC as-if-removed even while its files are still on disk).
 */
async function referencedLibs(exclude: Set<string>): Promise<Set<string>> {
  const refs = new Set<string>();
  const add = async (uses: string[]): Promise<void> => {
    for (const lib of await resolve(uses)) refs.add(lib);
  };
  await add((await loadModule('chassis')).uses);
  for (const name of listModuleNames()) {
    if (name === 'chassis' || exclude.has(name)) continue;
    const m = await loadModule(name);
    if (isInstalled(m)) await add(m.uses);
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
  opts: { dry?: boolean; exclude?: string[] } = {},
): Promise<{ collected: string[]; kept: string[] }> {
  const refs = await referencedLibs(new Set(opts.exclude ?? []));
  const collected: string[] = [];
  const kept: string[] = [];
  for (const name of await resolve(removedUses)) {
    if (refs.has(name)) {
      kept.push(name);
      continue;
    }
    deleteFiles((await loadShared(name)).files, APPS, opts);
    collected.push(name);
  }
  return { collected, kept };
}
