/**
 * `modctl gen <module>` — bring a generated module's *files and their wiring*
 * up to date with its `.def.ts`. Three steps, in install's order:
 *   ensureShared → generate → applyPins
 *
 * All three are idempotent, so this is the safe inner loop: edit the def, rerun
 * `gen`, restart the servers. It is `install` minus the database, and minus
 * install's already-installed / dirty-tree guards.
 *
 * The DB half (`prisma generate → push → seed`) deliberately stays in
 * `install`: it is the only step that is NOT safe to repeat — `prisma:seed`
 * re-runs its fixtures, and `prisma:generate` rewrites the single hoisted
 * Prisma client that every gen-project shares, breaking whichever project is
 * currently running. That asymmetry is the whole reason the two commands exist.
 *
 * History: `gen` used to run `generate` alone. The emitted code was correct but
 * unreachable — no `app.module.ts` registration, no nav entry, no `Role` enum
 * member — so every def change was followed by hand-edits to the chassis. Pins
 * are computed from the def by `defToManifest`; nothing was missing but the
 * call. See `../codemod`'s round-trip tests for the idempotence this relies on.
 *
 * Regression check for that (no fixture needed — any installed gen-project):
 *   delete the `<Mod>Module` import + imports-array entry from the project's
 *   `api/src/app.module.ts`, run `module:gen <mod> --root=gen-projects/<p>`,
 *   and diff — the file must come back byte-identical.
 *
 * --check is read-only: it plans the files and *describes* the pins without
 * applying them (and without syncing shared libs), matching `install --dry`.
 */
import { isDefModule, resolveManifest, APPS } from '../manifests';
import { ensureShared } from '../shared';
import { applyPins } from '../codemod';
import { describePins } from '../describe';
import { generate, type GenerateResult } from '../gen/gen';
import type { CommandOpts } from './types';

export async function runGen(name: string, opts: CommandOpts & { check?: boolean } = {}): Promise<number> {
  // An authored module has no def to generate from — its files are copied, not
  // emitted, and `install` is the only command that knows how.
  if (!isDefModule(name)) {
    console.error(`✗ ${name} has no template/modules/${name}.def.ts (authored module) — use \`modctl install ${name}\`.`);
    return 1;
  }
  const manifest = await resolveManifest(name);
  const root = opts.root ?? APPS;

  if (opts.check) {
    printGenResult(name, true, await generate(name, { check: true, root }));
    console.log(`  pins (described only — --check applies nothing):`);
    for (const line of describePins(manifest)) console.log(`    ${line}`);
    return 0;
  }

  // Shared libs first: an emitted file may legitimately overwrite a shared-lib
  // path (e.g. `api/src/common/pagination.ts`), and the generator must win.
  const { copied } = await ensureShared(manifest.uses, { root });
  console.log(`  shared: ${copied.length ? `synced ${copied.join(', ')}` : 'none'}\n`);

  printGenResult(name, false, await generate(name, { force: opts.force, root }));

  const summary = applyPins(manifest.pins, { apps: root });
  for (const change of summary.changes) console.log(`  pin:    ${change}`);
  for (const w of summary.warnings) console.log(`  !       ${w}`);
  console.log(`  → Restart your dev servers to pick up the changes.`);
  return 0;
}

/** Mirrors `runInstall`'s dry-run listing style (`+`-prefixed file lists, a
 *  `! warning` line, a one-line summary), scoped to `writeOutputs`'s four-way
 *  classification instead of install's copy/pin summary. `check` only relabels
 *  "written" as "would write" — every other bucket already reflects a real
 *  classification whether or not anything was actually written (see
 *  `../gen/gen.ts`'s `generate` / `../gen/writer.ts`'s `writeOutputs`). */
export function printGenResult(name: string, check: boolean, result: GenerateResult): void {
  console.log(check ? `gen ${name} — plan (--check, nothing written)` : `gen ${name}`);

  const section = (title: string, items: string[]) => {
    if (items.length === 0) return;
    console.log(`  ${title} (${items.length}):`);
    for (const item of items) console.log(`    + ${item}`);
  };

  section(check ? 'would write' : 'written', result.written);
  section('scaffolded', result.scaffolded);
  section('skipped (unchanged)', result.skipped);
  section(check ? 'would remove' : 'removed', result.removed);

  if (result.warned.length > 0) {
    console.log(`  warned (${result.warned.length}):`);
    for (const w of result.warned) console.log(`    ! ${w}`);
  }

  const changed = result.written.length + result.scaffolded.length;
  console.log(
    check
      ? `\n${changed} file(s) would change; ${result.removed.length} would be removed; ${result.skipped.length} already up to date; ${result.warned.length} warning(s).`
      : `\n✓ ${changed} file(s) written; ${result.removed.length} removed; ${result.skipped.length} already up to date; ${result.warned.length} warning(s).`,
  );
}
