/**
 * `modctl install <module>` — turn the manual install drill into one command:
 *   preflight → ensureShared → copyFiles → applyPins → prisma (generate/push/seed)
 *   → safe-floor "restart your dev servers".
 *
 * --dry prints the plan and changes nothing. --force skips the already-installed
 * and dirty-tree guards.
 */
import { execa } from 'execa';
import { join } from 'node:path';
import { loadModule, isInstalled, APPS, TEMPLATE } from '../manifests';
import { isTreeClean } from '../git';
import { ensureShared, resolve } from '../shared';
import { copyFiles } from '../copy';
import { applyPins } from '../codemod';
import type { CommandOpts } from './types';

export async function runInstall(name: string, opts: CommandOpts = {}): Promise<number> {
  const manifest = await loadModule(name);
  const installed = isInstalled(manifest);

  // ── Dry run (read-only; works whatever the install state) ──────────────────
  if (opts.dry) {
    const libs = await resolve(manifest.uses);
    const willCopy = copyFiles(manifest.files, TEMPLATE, APPS, { dry: true }).files;
    console.log(`install ${name} — plan (dry run, nothing changed)`);
    if (installed) console.log('  note: already installed — a real run needs --force');
    console.log(`\n  shared libs (resolve): ${libs.join(', ')}`);
    console.log(`  files to copy: ${willCopy.length}`);
    for (const f of willCopy) console.log(`    + ${f}`);
    console.log(`  pins:`);
    for (const line of describePins(manifest)) console.log(`    ${line}`);
    console.log(`  db: prisma generate → db push → seed (in apps/api)`);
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
  console.log(`install ${name}\n`);
  const { copied } = await ensureShared(manifest.uses);
  console.log(`  shared: ${copied.length ? `copied ${copied.join(', ')}` : 'all present'}`);

  const { files } = copyFiles(manifest.files, TEMPLATE, APPS);
  console.log(`  files:  copied ${files.length}`);

  const summary = applyPins(manifest.pins, { apps: APPS });
  for (const change of summary.changes) console.log(`  pin:    ${change}`);

  console.log('\n  db: prisma generate → db push → seed …');
  await prisma(['prisma:generate', 'prisma:push', 'prisma:seed']);

  console.log(`\n✓ installed ${name}.`);
  for (const w of summary.warnings) console.log(`  ! ${w}`);
  console.log('  → Restart your dev servers (web + api) to pick up the changes.');
  return 0;
}

function describePins(manifest: Awaited<ReturnType<typeof loadModule>>): string[] {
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

async function prisma(scripts: string[]): Promise<void> {
  const cwd = join(APPS, 'api');
  for (const script of scripts) {
    await execa('bun', ['run', script], { cwd, stdio: 'inherit' });
  }
}
