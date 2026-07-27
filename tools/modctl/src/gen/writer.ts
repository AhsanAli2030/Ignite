/**
 * writer.ts — the sole place `EmitFile[]` (Tasks 4–7's emitter output) turns
 * into bytes under `apps/`. This is the round-trip safety mechanism the rest
 * of the generator depends on:
 *
 *  - `[gen]` files (no `owned`) are disposable — overwritten every run, but
 *    never silently, if a human has hand-edited one since it was last
 *    generated (`banner.ts`'s `isStale`; requires `--force`).
 *  - `[owned]` files (seams, seed) are scaffolded once, on first appearance,
 *    and never touched again — that's what makes hand-written logic survive
 *    every `module:gen`.
 *
 * See docs/superpowers/specs/2026-07-26-module-generator-design.md
 * ("Round-trip & seams", "Generator architecture", "Error handling") and
 * docs/superpowers/plans/2026-07-26-module-generator.md (Task 3).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import type { EmitFile } from './def';
import { isStale, stamp } from './banner';

export interface WriteOutputsOptions {
  /** Directory `EmitFile.path` is resolved under (`apps/`-relative paths are
   *  joined onto this). Real runs pass the repo's `apps/`; verification
   *  passes a scratch temp dir. */
  root: string;
  /**
   * The module whose `gen` run this is — stamped into every `[gen]` file's
   * banner (`Logic → <moduleName>.seams.ts`). Not part of the brief's
   * abbreviated `writeOutputs` signature; added because `stamp` needs it and
   * `EmitFile` deliberately doesn't carry a module name (see def.ts). One
   * `writeOutputs` call is always for exactly one module (`module:gen
   * <name>`), so this is a single top-level option, not per-file.
   */
  moduleName: string;
  /** Write nothing; just classify what would happen. */
  check?: boolean;
  /** Overwrite a `[gen]` file even if `isStale` says it's been hand-edited. */
  force?: boolean;
}

export interface WriteOutputsResult {
  /** `[gen]` files created, or overwritten because their stamped output
   *  actually differs from what's on disk. Apps-relative paths. */
  written: string[];
  /** Files left exactly as they were: an `[owned]` file that already
   *  existed, or a `[gen]` file whose freshly-stamped output is
   *  byte-identical to what's already on disk (the zero-diff re-gen
   *  no-op). Apps-relative paths. */
  skipped: string[];
  /** `[owned]` files written because they were absent — scaffolded once.
   *  Apps-relative paths. */
  scaffolded: string[];
  /** `[gen]` files left untouched (not overwritten) because they were
   *  hand-edited since last generated and `force` wasn't set. Each entry is
   *  a human-readable message (path + reason), matching the codebase's
   *  existing `warnings: string[]` convention (tools/modctl/src/codemod). */
  warned: string[];
}

/** mkdir -p the parent, then write. The only place this module touches the
 *  filesystem for real (both call sites gate this behind `!opts.check`). */
function writeFile(absPath: string, contents: string): void {
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, contents, 'utf8');
}

/**
 * Path-containment guard (Task 3 review's carry-forward note, addressed here
 * in Task 8 — the first task that feeds `writeOutputs` real repo paths under
 * `apps/` instead of scratch-only verification). Every `EmitFile.path` is
 * documented (`./def.ts`) as `apps/`-relative; this rejects the two shapes
 * that could escape `opts.root` once `join`ed onto it:
 *
 *  - an **absolute** path — `path.join(root, '/etc/passwd')` would actually
 *    nest it *under* `root` (join concatenates + normalizes; it doesn't
 *    splice in an absolute segment the way `path.resolve` would), but an
 *    absolute `EmitFile.path` is never legitimate regardless, so it's
 *    rejected on principle rather than relied-upon `join` behavior.
 *  - a path containing a literal **`..`** segment — `join` *does* resolve
 *    that upward and out of `root` (e.g. `join('/repo/apps', '../x')` →
 *    `/repo/x`), the real escape vector this guard exists to close.
 *
 * Checked for every file up front, before the classify/write loop below
 * touches anything — one bad `EmitFile` fails the whole `writeOutputs` call
 * before any bytes hit disk, matching the spec's "Error handling" fail-fast
 * spirit for def validation (nothing partially written on failure).
 */
function assertContained(filePath: string): void {
  if (isAbsolute(filePath)) {
    throw new Error(`writeOutputs: refusing to write outside root — path is absolute: "${filePath}"`);
  }
  if (filePath.split(/[\\/]+/).includes('..')) {
    throw new Error(`writeOutputs: refusing to write outside root — path contains a ".." segment: "${filePath}"`);
  }
}

/**
 * Applies every `EmitFile` under `opts.root`, classifying each into exactly
 * one of `written` / `skipped` / `scaffolded` / `warned`:
 *
 *  - `owned: true` → **scaffold once**. Absent -> write `file.contents`
 *    verbatim (no banner — owned files are meant to be hand-edited) and
 *    count `scaffolded`. Present -> `skipped`, unconditionally: an
 *    `[owned]` file is never overwritten, hand-edited or not.
 *  - otherwise (`[gen]`) → present **and** `isStale` (hand-edited) **and**
 *    `!opts.force` -> leave untouched, count `warned`. Otherwise, compute
 *    `stamp(file.contents, opts.moduleName)` and compare it against what's
 *    currently on disk (nothing, for a new file): identical -> `skipped`
 *    (the zero-diff re-gen no-op); different -> write it, count `written`.
 *  - `opts.check: true` → every classification above still runs (so the
 *    result reports exactly what *would* happen) but no filesystem write
 *    ever occurs.
 *
 * Creates parent directories as needed. Touches nothing outside `opts.root`.
 */
export function writeOutputs(files: EmitFile[], opts: WriteOutputsOptions): WriteOutputsResult {
  for (const file of files) assertContained(file.path);

  const result: WriteOutputsResult = { written: [], skipped: [], scaffolded: [], warned: [] };

  for (const file of files) {
    const absPath = join(opts.root, file.path);

    if (file.owned) {
      if (existsSync(absPath)) {
        result.skipped.push(file.path);
      } else {
        result.scaffolded.push(file.path);
        if (!opts.check) writeFile(absPath, file.contents);
      }
      continue;
    }

    // [gen]
    const exists = existsSync(absPath);
    if (exists && isStale(absPath) && !opts.force) {
      result.warned.push(
        `${file.path}: hand-edited since it was last generated — skipped (pass --force to overwrite).`,
      );
      continue;
    }

    const nextContents = stamp(file.contents, file.shared ? undefined : opts.moduleName);
    if (exists && readFileSync(absPath, 'utf8') === nextContents) {
      result.skipped.push(file.path); // zero-diff re-gen: nothing to do
      continue;
    }

    result.written.push(file.path);
    if (!opts.check) writeFile(absPath, nextContents);
  }

  return result;
}
