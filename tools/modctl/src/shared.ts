/**
 * Shared-library resolution and garbage collection. Libraries are reference-
 * counted by the `uses` of the chassis + every installed module:
 *  - resolve(uses)      → transitive closure over `deps` (deps before dependents)
 *  - ensureShared(uses) → copy any lib in the closure not already present in apps/
 *  - gc(removedUses)    → delete libs in the removed closure that nothing else uses
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  loadShared,
  loadModule,
  listModuleNames,
  isInstalled,
  globBaseDir,
  TEMPLATE,
  APPS,
} from './manifests';
import { copyFiles, deleteFiles } from './copy';
import type { SharedManifest } from './types';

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

/** A lib is present in apps/ iff every one of its file-glob base dirs exists there. */
function sharedPresent(lib: SharedManifest): boolean {
  return lib.files.every((g) => existsSync(join(APPS, globBaseDir(g))));
}

/** Copy any lib in the closure of `uses` that isn't already in apps/. */
export async function ensureShared(uses: string[], opts: { dry?: boolean } = {}): Promise<{ copied: string[] }> {
  const copied: string[] = [];
  for (const name of await resolve(uses)) {
    const lib = await loadShared(name);
    if (sharedPresent(lib)) continue;
    copyFiles(lib.files, TEMPLATE, APPS, opts);
    copied.push(name);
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
