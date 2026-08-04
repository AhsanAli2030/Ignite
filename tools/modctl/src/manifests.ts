/**
 * Manifest loading + install-state detection. Paths are derived from this file's
 * own location so the CLI works regardless of the caller's cwd.
 *
 * State is scan-based: a module is installed iff its primary namespace dir exists
 * under apps/ (derived from the manifest's first web files glob) — there is no
 * install ledger to drift out of sync.
 */
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import fg from 'fast-glob';
import type { ModuleManifest, SharedManifest } from './types';

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src
export const REPO = join(HERE, '..', '..', '..');
export const TEMPLATE = join(REPO, 'template');
export const APPS = join(REPO, 'apps');

export async function loadModule(name: string): Promise<ModuleManifest> {
  const path = join(TEMPLATE, 'modules', `${name}.config.ts`);
  if (!existsSync(path)) throw new Error(`module not found: ${name} (${path})`);
  const mod = (await import(path)) as { manifest: ModuleManifest };
  return mod.manifest;
}

export async function loadShared(name: string): Promise<SharedManifest> {
  const path = join(TEMPLATE, 'shared', name, 'shared.config.ts');
  if (!existsSync(path)) throw new Error(`shared lib not found: ${name} (${path})`);
  const mod = (await import(path)) as { manifest: SharedManifest };
  return mod.manifest;
}

/** All module names in the catalog (includes `chassis`, the host frame).
 *  Covers both authored `<name>.config.ts` and generated `<name>.def.ts`. */
export function listModuleNames(): string[] {
  const names = fg
    .sync(['*.config.ts', '*.def.ts'], { cwd: join(TEMPLATE, 'modules') })
    .map((f) => f.replace(/\.(config|def)\.ts$/, ''));
  return [...new Set(names)].sort();
}

/** A generated module authors a `<name>.def.ts` (the source of truth). */
export function isDefModule(name: string): boolean {
  return existsSync(join(TEMPLATE, 'modules', `${name}.def.ts`));
}

/** Resolve a module's manifest: a generated module is derived from its def
 *  (validated); otherwise the authored `.config.ts`. The def wins if both exist.
 *  Used by every command so install/remove/doctor/list agree on what a module is. */
export async function resolveManifest(name: string): Promise<ModuleManifest> {
  if (isDefModule(name)) {
    const { loadDef, validateDef } = await import('./gen/def');
    const { defToManifest } = await import('./gen/manifest');
    const { loadWorkflows } = await import('./gen/workflow');
    const def = await loadDef(name);
    validateDef(def);
    // Roles declared in the module JSON ride along as a roles pin; its views
    // decide whether the `views`/`charts` shared libs are part of the module.
    const doc = loadWorkflows(name);
    return defToManifest(def, doc?.roles ?? [], doc?.views ?? [], !!doc?.storefront);
  }
  return loadModule(name);
}

/** All shared-library names in the catalog. */
export function listSharedNames(): string[] {
  return fg
    .sync('*/shared.config.ts', { cwd: join(TEMPLATE, 'shared') })
    .map((f) => dirname(f))
    .sort();
}

/** Escape literal parens (Next.js route groups like `(app)`) so fast-glob treats them as path text, not extglob syntax. */
export function fgGlob(glob: string): string {
  return glob.replace(/[()]/g, '\\$&');
}

/** The fixed directory prefix of a glob (everything before the first wildcard segment). */
export function globBaseDir(glob: string): string {
  const clean: string[] = [];
  for (const seg of glob.split('/')) {
    if (seg.includes('*')) break;
    clean.push(seg);
  }
  return clean.join('/');
}

/** Does the module involve the database — schema files, or seed/identity/roles pins?
 *  UI-only modules (nav pin only) return false, so install/remove skip Prisma. */
export function moduleTouchesDb(manifest: ModuleManifest): boolean {
  const p = manifest.pins;
  return (
    manifest.files.some((f) => f.includes('prisma/') || f.includes('seed-')) ||
    Boolean(p.identity?.length || p.roles?.length || p.seed?.length)
  );
}

/** A module is installed iff the base dir of its first web glob exists under
 *  the app tree (`root` — the repo's apps/ by default, or a generated
 *  project's root). */
export function isInstalled(manifest: ModuleManifest, root: string = APPS): boolean {
  const firstWeb = manifest.files.find((f) => f.startsWith('web/')) ?? manifest.files[0];
  if (!firstWeb) return false;
  return existsSync(join(root, globBaseDir(firstWeb)));
}

export async function installedModules(root: string = APPS): Promise<string[]> {
  const out: string[] = [];
  for (const name of listModuleNames()) {
    if (name === 'chassis') continue;
    try {
      if (isInstalled(await resolveManifest(name), root)) out.push(name);
    } catch {
      // Skip a module whose manifest can't be resolved (e.g. an invalid def).
    }
  }
  return out;
}
