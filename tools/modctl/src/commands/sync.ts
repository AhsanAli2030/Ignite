/**
 * `modctl project:sync <name>` — push chassis fixes into an existing
 * generated project (spec: 2026-08-03 roadmap, Phase B).
 *
 * A project created by `project:create` is a SNAPSHOT of `apps/`. Module code
 * can be refreshed any time (`module:gen --root`), but the chassis around it
 * — shell, auth, shared UI, build config — was copied once and then frozen.
 * The Tailwind scanning fix (commit ebdc879) made the cost concrete: it
 * landed in `apps/` and reached the `shop` project only because someone
 * edited the project by hand.
 *
 * What syncs: every file under `apps/` that is neither module output nor a
 * pin target nor local state. What never syncs:
 *  - **Pin targets** (`app.module.ts`, `modules.registry.ts`, `seed.ts`,
 *    `auth.prisma`). These carry the *installed module wiring*, which differs
 *    per project by design — copying `apps/`'s versions would import the
 *    wrong module list, and reverting a roles pin under live rows is exactly
 *    the failure `remove` already guards against.
 *  - **Module files** (`api/src/<module>/**`, `web/src/modules/**`,
 *    `api/prisma/schema/<module>.prisma`, seeds). Those are regenerated, and
 *    the project's set of modules is not `apps/`'s.
 *  - **Local state**: env files, `node_modules`, build output.
 *
 * Chassis files are not checksum-stamped, so a project-local edit to one is
 * indistinguishable from an upstream change. Sync therefore reports every
 * file it would replace and requires `--force` to actually overwrite —
 * `--dry` (or a bare run) shows the diff list first.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fg from 'fast-glob';
import { APPS, REPO, fgGlob, globBaseDir, installedModules, listModuleNames, resolveManifest } from '../manifests';
import { copyFiles } from '../copy';
import { ensureShared } from '../shared';

export interface SyncOpts {
  dry?: boolean;
  force?: boolean;
}

/** Chassis files that carry per-project module wiring — never synced. */
const PIN_TARGETS = [
  'api/src/app.module.ts',
  'web/src/config/modules.registry.ts',
  'api/prisma/seed.ts',
  'api/prisma/schema/auth.prisma',
];

/** Files `project:create` rewrites to give a project its identity: the
 *  workspace names and its own dev port. Syncing these from `apps/` would
 *  rename the project's packages and move it back onto the main app's port. */
const PROJECT_LOCAL = ['api/package.json', 'web/package.json'];

/** Local state: never part of the chassis surface. */
const EXCLUDE_GLOBS = [
  '**/node_modules/**',
  '**/.next/**',
  '**/dist/**',
  '**/*.tsbuildinfo',
  '**/.env',
  '**/.env.local',
];

/** Every path any module in the catalog claims — module output is refreshed
 *  by `module:gen --root`, never by a chassis sync. */
async function moduleOwnedPrefixes(): Promise<string[]> {
  const globs: string[] = [];
  for (const name of listModuleNames()) {
    try {
      const manifest = await resolveManifest(name);
      globs.push(...manifest.files);
    } catch {
      // A module whose manifest can't resolve claims nothing.
    }
  }
  return globs;
}

export async function runProjectSync(name: string, opts: SyncOpts = {}): Promise<number> {
  const root = join(REPO, 'gen-projects', name);
  if (!existsSync(root)) {
    console.error(`✗ no generated project at gen-projects/${name}`);
    return 1;
  }
  // App-mode projects are owned by their spec: syncing would restore pruned base files and
  // overwrite generated ones (web/src/app/layout.tsx …). Regenerate them with app:gen instead.
  if (existsSync(join(root, 'web', 'src', 'app-gen', 'spec.ts'))) {
    console.error(`✗ gen-projects/${name} is generated from specs/${name} — use \`bun run app:gen ${name}\` instead of project:sync`);
    return 1;
  }

  const moduleGlobs = await moduleOwnedPrefixes();
  const moduleFiles = new Set(fg.sync(moduleGlobs.map(fgGlob), { cwd: APPS, dot: true, onlyFiles: true }));
  const moduleDirs = [...new Set(moduleGlobs.map(globBaseDir).filter(Boolean))];
  const skip = new Set([...PIN_TARGETS, ...PROJECT_LOCAL]);

  const candidates = fg
    .sync('**/*', { cwd: APPS, dot: true, onlyFiles: true, ignore: EXCLUDE_GLOBS })
    .filter((rel) => !skip.has(rel))
    .filter((rel) => !moduleFiles.has(rel))
    // A module dir may exist in apps/ but not in this project (or vice versa);
    // exclude the whole namespace, not just the files present here.
    .filter((rel) => !moduleDirs.some((d) => rel.startsWith(`${d}/`)))
    .sort();

  const added: string[] = [];
  const changed: string[] = [];
  for (const rel of candidates) {
    const dst = join(root, rel);
    if (!existsSync(dst)) {
      added.push(rel);
      continue;
    }
    if (readFileSync(join(APPS, rel), 'utf8') !== readFileSync(dst, 'utf8')) changed.push(rel);
  }

  console.log(`project:sync ${name}${opts.dry || !opts.force ? ' — plan' : ''}`);
  console.log(`  chassis surface: ${candidates.length} file(s)`);
  console.log(
    `  skipped: ${PIN_TARGETS.length} pin target(s), ${PROJECT_LOCAL.length} project-identity file(s), ` +
      `module output, env + build state`,
  );

  if (added.length === 0 && changed.length === 0) {
    console.log('\n✓ already up to date.');
    return 0;
  }
  for (const rel of added) console.log(`  + ${rel}`);
  for (const rel of changed) console.log(`  ~ ${rel}  (project copy differs — will be replaced)`);

  if (!opts.force || opts.dry) {
    console.log(
      `\n${added.length + changed.length} file(s) would change. ` +
        `Re-run with --force to apply (a '~' file's local edits are overwritten).`,
    );
    return 0;
  }

  copyFiles([...added, ...changed], APPS, root);
  // Shared libs are canonical in template/ and refcounted per project.
  const uses = new Set<string>();
  for (const mod of await installedModules(root)) {
    for (const lib of (await resolveManifest(mod)).uses) uses.add(lib);
  }
  const { copied } = await ensureShared([...uses], { root });

  console.log(`\n✓ synced ${added.length + changed.length} chassis file(s).`);
  console.log(`  shared libs refreshed: ${copied.join(', ') || 'none'}`);
  console.log('  → Delete the project\'s .next cache and restart its dev servers.');
  return 0;
}
