/**
 * `modctl install <module>` — turn the manual install drill into one command:
 *   preflight → ensureShared → materialize → applyPins → prisma (generate/push/seed)
 *   → safe-floor "restart your dev servers".
 *
 * Two kinds of module, auto-detected:
 *   • generated — a `template/modules/<name>.def.ts` exists → the manifest is
 *     computed via `defToManifest` and the files are produced by `generate`
 *     (the codegen path); no template files are copied. That whole half —
 *     shared libs, files, pins — is `./gen.ts`'s `runGen`, called here so the
 *     two commands can never drift apart; install adds only the DB step.
 *   • authored  — only a `<name>.config.ts` manifest → the classic copy path.
 * Everything after "materialize" (shared deps, pins, prisma) is shared.
 *
 * --dry prints the plan and changes nothing. --force skips the already-installed
 * and dirty-tree guards.
 */
import { execa } from 'execa';
import { join } from 'node:path';
import { isDefModule, resolveManifest, isInstalled, moduleTouchesDb, APPS, TEMPLATE } from '../manifests';
import { isTreeClean } from '../git';
import { ensureShared, resolve } from '../shared';
import { copyFiles } from '../copy';
import { applyPins } from '../codemod';
import { describePins } from '../describe';
import { generate } from '../gen/gen';
import { runGen } from './gen';
import type { CommandOpts } from './types';

export async function runInstall(name: string, opts: CommandOpts = {}): Promise<number> {
  // A generated module derives its manifest from `<name>.def.ts`; an authored
  // one from `<name>.config.ts`. `resolveManifest` handles both (def wins).
  const isDef = isDefModule(name);
  const manifest = await resolveManifest(name);
  const root = opts.root ?? APPS;
  const installed = isInstalled(manifest, root);

  // ── Dry run (read-only; works whatever the install state) ──────────────────
  if (opts.dry) {
    const libs = await resolve(manifest.uses);
    console.log(`install ${name} — plan (dry run, nothing changed)${isDef ? ' [generated]' : ''}`);
    if (installed) console.log('  note: already installed — a real run needs --force');
    console.log(`\n  shared libs (resolve): ${libs.join(', ')}`);
    if (isDef) {
      const plan = await generate(name, { check: true, root });
      const willWrite = [...plan.written, ...plan.scaffolded];
      console.log(`  files to generate: ${willWrite.length}`);
      for (const f of willWrite) console.log(`    + ${f}`);
    } else {
      const willCopy = copyFiles(manifest.files, TEMPLATE, root, { dry: true }).files;
      console.log(`  files to copy: ${willCopy.length}`);
      for (const f of willCopy) console.log(`    + ${f}`);
    }
    console.log(`  pins:`);
    for (const line of describePins(manifest)) console.log(`    ${line}`);
    console.log(
      moduleTouchesDb(manifest)
        ? `  db: prisma generate → db push → seed (in ${join(root, 'api')})`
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
  // Generated projects are gitignored — the dirty-tree guard only protects the
  // repo's real apps/ tree.
  if (!opts.root && !opts.force && !(await isTreeClean(['apps']))) {
    console.error('✗ apps/ has uncommitted changes. Commit them first, or pass --force.');
    return 1;
  }

  // ── Execute ──────────────────────────────────────────────────────────────
  console.log(`install ${name}${isDef ? ' (generated)' : ''}\n`);

  if (isDef) {
    // Files + shared libs + pins, identical to a bare `modctl gen`.
    const code = await runGen(name, { force: opts.force, root });
    if (code !== 0) return code;
  } else {
    const { copied } = await ensureShared(manifest.uses, { root });
    console.log(`  shared: ${copied.length ? `copied ${copied.join(', ')}` : 'all present'}`);
    const { files } = copyFiles(manifest.files, TEMPLATE, root);
    console.log(`  files:  copied ${files.length}`);
    const summary = applyPins(manifest.pins, { apps: root });
    for (const change of summary.changes) console.log(`  pin:    ${change}`);
    for (const w of summary.warnings) console.log(`  !       ${w}`);
  }

  if (moduleTouchesDb(manifest)) {
    console.log('\n  db: prisma generate → db push → seed …');
    await prisma(['prisma:generate', 'prisma:push', 'prisma:seed'], root);
  } else {
    console.log('\n  db:     skipped (UI-only — no schema or seed changes)');
  }

  console.log(`\n✓ installed ${name}.`);
  console.log('  → Restart your dev servers (web + api) to pick up the changes.');
  return 0;
}

async function prisma(scripts: string[], root: string): Promise<void> {
  const cwd = join(root, 'api');
  for (const script of scripts) {
    await execa('bun', ['run', script], { cwd, stdio: 'inherit' });
  }
}
