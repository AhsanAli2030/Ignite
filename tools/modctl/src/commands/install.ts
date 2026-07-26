/**
 * `modctl install <module>` — turn the manual install drill into one command:
 *   preflight → ensureShared → materialize → applyPins → prisma (generate/push/seed)
 *   → safe-floor "restart your dev servers".
 *
 * Two kinds of module, auto-detected:
 *   • generated — a `template/modules/<name>.def.ts` exists → the manifest is
 *     computed via `defToManifest` and the files are produced by `generate`
 *     (the codegen path); no template files are copied.
 *   • authored  — only a `<name>.config.ts` manifest → the classic copy path.
 * Everything after "materialize" (shared deps, pins, prisma) is shared.
 *
 * --dry prints the plan and changes nothing. --force skips the already-installed
 * and dirty-tree guards.
 */
import { execa } from 'execa';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadModule, isInstalled, moduleTouchesDb, APPS, TEMPLATE } from '../manifests';
import { isTreeClean } from '../git';
import { ensureShared, resolve } from '../shared';
import { copyFiles } from '../copy';
import { applyPins } from '../codemod';
import { describePins } from '../describe';
import { loadDef, validateDef } from '../gen/def';
import { defToManifest } from '../gen/manifest';
import { generate } from '../gen/gen';
import type { ModuleManifest } from '../types';
import type { CommandOpts } from './types';

const defPath = (name: string) => join(TEMPLATE, 'modules', `${name}.def.ts`);

export async function runInstall(name: string, opts: CommandOpts = {}): Promise<number> {
  // A generated module is one that authors a `.def.ts`; it wins over any
  // same-named `.config.ts` (the def is the source of truth).
  const isDef = existsSync(defPath(name));
  let manifest: ModuleManifest;
  if (isDef) {
    const def = await loadDef(name);
    validateDef(def);
    manifest = defToManifest(def);
  } else {
    manifest = await loadModule(name);
  }
  const installed = isInstalled(manifest);

  // ── Dry run (read-only; works whatever the install state) ──────────────────
  if (opts.dry) {
    const libs = await resolve(manifest.uses);
    console.log(`install ${name} — plan (dry run, nothing changed)${isDef ? ' [generated]' : ''}`);
    if (installed) console.log('  note: already installed — a real run needs --force');
    console.log(`\n  shared libs (resolve): ${libs.join(', ')}`);
    if (isDef) {
      const plan = await generate(name, { check: true });
      const willWrite = [...plan.written, ...plan.scaffolded];
      console.log(`  files to generate: ${willWrite.length}`);
      for (const f of willWrite) console.log(`    + ${f}`);
    } else {
      const willCopy = copyFiles(manifest.files, TEMPLATE, APPS, { dry: true }).files;
      console.log(`  files to copy: ${willCopy.length}`);
      for (const f of willCopy) console.log(`    + ${f}`);
    }
    console.log(`  pins:`);
    for (const line of describePins(manifest)) console.log(`    ${line}`);
    console.log(
      moduleTouchesDb(manifest)
        ? `  db: prisma generate → db push → seed (in apps/api)`
        : `  db: skipped (UI-only — no schema or seed changes)`,
    );
    console.log(`\n  then: restart your dev servers.`);
    return 0;
  }

  // ── Preflight ──────────────────────────────────────────────────────────────
  if (installed && !opts.force) {
    console.error(`✗ ${name} is already installed (use --force to reinstall).`);
    return 1;
  }
  if (!opts.force && !(await isTreeClean(['apps']))) {
    console.error('✗ apps/ has uncommitted changes. Commit them first, or pass --force.');
    return 1;
  }

  // ── Execute ──────────────────────────────────────────────────────────────
  console.log(`install ${name}${isDef ? ' (generated)' : ''}\n`);
  const { copied } = await ensureShared(manifest.uses);
  console.log(`  shared: ${copied.length ? `copied ${copied.join(', ')}` : 'all present'}`);

  if (isDef) {
    const g = await generate(name, { force: opts.force });
    console.log(`  files:  generated ${g.written.length}, scaffolded ${g.scaffolded.length}, skipped ${g.skipped.length}`);
    for (const w of g.warned) console.log(`  !       ${w}`);
  } else {
    const { files } = copyFiles(manifest.files, TEMPLATE, APPS);
    console.log(`  files:  copied ${files.length}`);
  }

  const summary = applyPins(manifest.pins, { apps: APPS });
  for (const change of summary.changes) console.log(`  pin:    ${change}`);

  if (moduleTouchesDb(manifest)) {
    console.log('\n  db: prisma generate → db push → seed …');
    await prisma(['prisma:generate', 'prisma:push', 'prisma:seed']);
  } else {
    console.log('\n  db:     skipped (UI-only — no schema or seed changes)');
  }

  console.log(`\n✓ installed ${name}.`);
  for (const w of summary.warnings) console.log(`  ! ${w}`);
  console.log('  → Restart your dev servers (web + api) to pick up the changes.');
  return 0;
}

async function prisma(scripts: string[]): Promise<void> {
  const cwd = join(APPS, 'api');
  for (const script of scripts) {
    await execa('bun', ['run', script], { cwd, stdio: 'inherit' });
  }
}
