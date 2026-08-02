/**
 * `modctl remove <module>` — the inverse of install, in reverse order:
 *   revertPins → deleteFiles → gc(shared) → prisma db push --accept-data-loss
 *   → prune SQL (clean rows the seed added to shared tables) → safe-floor refresh.
 *
 * --dry prints the reverse plan and changes nothing. --force skips the
 * not-installed and dirty-tree guards. The destructive `db push` inherits the
 * caller's PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION — remove never sets it.
 */
import { execa } from 'execa';
import { join } from 'node:path';
import { resolveManifest, isInstalled, moduleTouchesDb, APPS } from '../manifests';
import { isTreeClean } from '../git';
import { gc } from '../shared';
import { deleteFiles } from '../copy';
import { revertPins } from '../codemod';
import { describePins } from '../describe';
import type { CommandOpts } from './types';

export async function runRemove(name: string, opts: CommandOpts = {}): Promise<number> {
  const manifest = await resolveManifest(name);
  const root = opts.root ?? APPS;
  const installed = isInstalled(manifest, root);

  // ── Dry run (read-only) ────────────────────────────────────────────────────
  if (opts.dry) {
    const willDelete = deleteFiles(manifest.files, root, { dry: true }).files;
    const { collected, kept } = await gc(manifest.uses, { dry: true, exclude: [name], root });
    console.log(`remove ${name} — plan (dry run, nothing changed)`);
    if (!installed) console.log('  note: not currently installed');
    console.log('\n  revert pins:');
    for (const line of describePins(manifest)) console.log(`    ${line}`);
    console.log(`  files to delete: ${willDelete.length}`);
    for (const f of willDelete) console.log(`    - ${f}`);
    console.log(`  shared GC: collect [${collected.join(', ') || '—'}]  keep [${kept.join(', ')}]`);
    if (moduleTouchesDb(manifest)) {
      console.log('  db: prisma db push --accept-data-loss (in apps/api)');
      if (manifest.pins.prune?.length) {
        console.log('  prune SQL:');
        for (const sql of manifest.pins.prune) console.log(`    ${sql}`);
      }
    } else {
      console.log('  db: skipped (UI-only — no schema or seed changes)');
    }
    console.log('\n  then: restart your dev servers.');
    return 0;
  }

  // ── Preflight ──────────────────────────────────────────────────────────────
  if (!installed && !opts.force) {
    console.error(`✗ ${name} is not installed.`);
    return 1;
  }
  // Generated projects are gitignored — the dirty-tree guard only protects the
  // repo's real apps/ tree.
  if (!opts.root && !opts.force && !(await isTreeClean(['apps']))) {
    console.error('✗ apps/ has uncommitted changes. Commit them first, or pass --force.');
    return 1;
  }

  // Reverting a roles pin drops enum members. If any User still holds one,
  // the column's value stops being a legal enum member and every read of the
  // table fails — so removal blocks until those users are reassigned.
  if (manifest.pins.roles?.length && !opts.force) {
    const holders = await usersHoldingRoles(manifest.pins.roles, root);
    if (holders === null) {
      console.log(`  ! could not check role holders (db unreachable) — continuing`);
    } else if (holders > 0) {
      console.error(
        `✗ ${holders} user(s) still hold ${manifest.pins.roles.join('/')}. ` +
          `Reassign them (or pass --force to drop the enum member anyway).`,
      );
      return 1;
    }
  }

  // ── Execute ────────────────────────────────────────────────────────────────
  console.log(`remove ${name}\n`);
  const summary = revertPins(manifest.pins, { apps: root });
  for (const change of summary.changes) console.log(`  pin:    ${change}`);

  const { files, dirs } = deleteFiles(manifest.files, root);
  console.log(`  files:  deleted ${files.length} (+${dirs.length} empty dir(s))`);

  const { collected } = await gc(manifest.uses, { exclude: [name], root });
  console.log(`  shared: ${collected.length ? `collected ${collected.join(', ')}` : 'none collectible'}`);

  if (moduleTouchesDb(manifest)) {
    console.log('\n  db: prisma db push --accept-data-loss …');
    await execa('bunx', ['prisma', 'db', 'push', '--accept-data-loss'], {
      cwd: join(root, 'api'),
      stdio: 'inherit',
    });
    await runPrune(manifest.pins.prune ?? [], root);
  } else {
    console.log('\n  db:     skipped (UI-only — no schema or seed changes)');
  }

  console.log(`\n✓ removed ${name}.`);
  console.log('  → Restart your dev servers (web + api) to pick up the changes.');
  return 0;
}

/** How many users hold any of `roles` — `null` when the database can't be
 *  reached (a project may legitimately not have one yet). Raw SQL, because
 *  the generated client's enum type no longer has to match what's in the DB. */
async function usersHoldingRoles(roles: string[], root: string): Promise<number | null> {
  const list = roles.map((r) => `'${r.replace(/'/g, "''")}'`).join(', ');
  const script = [
    "import 'dotenv/config';",
    "import { PrismaClient } from '@prisma/client';",
    "import { createPrismaAdapter } from './src/prisma/create-prisma-adapter';",
    'const prisma = new PrismaClient({ adapter: createPrismaAdapter() });',
    `const rows = await prisma.$queryRawUnsafe('SELECT COUNT(*) AS n FROM User WHERE role IN (${list})');`,
    'console.log(String(rows[0].n));',
    'await prisma.$disconnect();',
  ].join('\n');
  try {
    const { stdout } = await execa('bun', ['-e', script], { cwd: join(root, 'api') });
    const last = stdout.trim().split('\n').pop() ?? '';
    // Empty output means the probe produced nothing, NOT "zero holders" —
    // Number('') is 0, which would let removal proceed on a failed check.
    if (last.trim() === '') return null;
    const n = Number(last);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Run the prune statements through the app's own Prisma adapter (same wiring as seed.ts). */
async function runPrune(statements: string[], root: string): Promise<void> {
  if (!statements.length) return;
  console.log(`  prune:  ${statements.length} statement(s) …`);
  const script = [
    "import 'dotenv/config';",
    "import { PrismaClient } from '@prisma/client';",
    "import { createPrismaAdapter } from './src/prisma/create-prisma-adapter';",
    'const prisma = new PrismaClient({ adapter: createPrismaAdapter() });',
    `for (const sql of ${JSON.stringify(statements)}) await prisma.$executeRawUnsafe(sql);`,
    'await prisma.$disconnect();',
  ].join('\n');
  await execa('bun', ['-e', script], { cwd: join(root, 'api'), stdio: 'inherit' });
}
