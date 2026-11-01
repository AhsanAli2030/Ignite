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
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, sep } from 'node:path';
import type { EmitFile } from './def';
import { banner, isStale, matchesBanner, stamp, type Stamp } from './banner';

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
  /** Whose run this is: the banner each file gets and the folders the removal scan covers.
   *  Defaults to `moduleOwner(moduleName)` (module mode). */
  owner?: Owner;
  /** The caller vouches that an unstamped file at an emitted path may be replaced without
   *  `force` (app mode: an untouched copy of a base-project file the generator now emits). */
  adopt?: (path: string) => boolean;
  /** Skip the removal pass: the emit set is only part of the whole (app:data writes the data part of an
   *  app that may already have its pages). */
  partial?: boolean;
}

/** One folder the removal scan covers. */
export interface ScanRoot {
  /** Root-relative directory. */
  dir: string;
  /** The banner lines that prove a file in it belongs to this run (current form first, then legacy). */
  accepts: (rel: string) => string[];
  /** Warn about files here that this run neither emits nor owns? (Off where other files live too.) */
  reportForeign: boolean;
  /** Skip `custom/` segments: module mode's hand-written zone. */
  skipCustom?: boolean;
}

/** Who a `writeOutputs` run belongs to. */
export interface Owner {
  stampFor(file: EmitFile): Stamp;
  roots: ScanRoot[];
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
  /** `[gen]` files deleted (or, under `check`, that would be) because the
   *  current emit set no longer produces them. Apps-relative paths. */
  removed: string[];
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
/** The dirs a module's generated output is confined to — the removal scan
 *  never looks anywhere else, so chassis and shared-lib files are out of
 *  reach by construction. */
function namespaceDirs(moduleName: string): string[] {
  return [
    `api/src/${moduleName}`,
    `web/src/modules/${moduleName}`,
    `web/src/app/(app)/${moduleName}`,
  ];
}

/** Module mode: module-named banners, shared ones for shared files, and the module's namespace dirs. */
export function moduleOwner(moduleName: string): Owner {
  return {
    stampFor: (f) => (f.shared ? { kind: 'shared' } : { kind: 'module', module: moduleName }),
    roots: namespaceDirs(moduleName).map((dir) => ({ dir, accepts: (rel: string) => [banner(moduleName, rel)], reportForeign: true, skipCustom: true })),
  };
}

/** Every file currently on disk under one scan root, sorted for deterministic
 *  report order. With `skipCustom`, `custom/` segments are skipped entirely —
 *  that zone is never scanned, reported, or removed. */
function scanDir(root: string, r: ScanRoot): { rel: string; abs: string; nsRoot: string }[] {
  const out: { rel: string; abs: string; nsRoot: string }[] = [];
  const nsRoot = join(root, r.dir);
  if (!existsSync(nsRoot)) return out;
  for (const sub of (readdirSync(nsRoot, { recursive: true }) as string[]).sort()) {
    const abs = join(nsRoot, sub);
    if (!statSync(abs).isFile()) continue;
    const rel = `${r.dir}/${sub.split(sep).join('/')}`;
    if (r.skipCustom && rel.split('/').includes('custom')) continue;
    out.push({ rel, abs, nsRoot });
  }
  return out;
}

/** Remove now-empty directories a deletion left behind, walking up to (but
 *  never including) the namespace root the scan started from. */
function pruneEmptyDirs(dir: string, stopAt: string): void {
  let current = dir;
  while (current !== stopAt && readdirSync(current).length === 0) {
    rmdirSync(current);
    current = dirname(current);
  }
}

export function writeOutputs(files: EmitFile[], opts: WriteOutputsOptions): WriteOutputsResult {
  for (const file of files) assertContained(file.path);
  const owner = opts.owner ?? moduleOwner(opts.moduleName);

  const result: WriteOutputsResult = { written: [], skipped: [], scaffolded: [], warned: [], removed: [] };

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
    if (exists && isStale(absPath) && !opts.force && !opts.adopt?.(file.path)) {
      result.warned.push(
        `${file.path}: hand-edited since it was last generated — skipped (pass --force to overwrite).`,
      );
      continue;
    }

    const nextContents = stamp(file.contents, owner.stampFor(file), file.path);
    if (exists && readFileSync(absPath, 'utf8') === nextContents) {
      result.skipped.push(file.path); // zero-diff re-gen: nothing to do
      continue;
    }

    result.written.push(file.path);
    if (!opts.check) writeFile(absPath, nextContents);
  }

  // Removal pass — the current emit set is the whole truth about what should
  // exist; anything [gen]-stamped for this owner that it no longer contains
  // is a corpse from an earlier def/JSON and gets deleted. [owned] files have
  // no banner and other owners' files a different one, so neither can ever match.
  if (opts.partial) return result;
  const emitted = new Set(files.map((f) => f.path));
  const seen = new Set<string>();
  for (const r of owner.roots) for (const { rel, abs, nsRoot } of scanDir(opts.root, r)) {
    if (emitted.has(rel) || seen.has(rel)) continue;
    seen.add(rel);
    if (!matchesBanner(abs, r.accepts(rel))) {
      if (r.reportForeign) {
        result.warned.push(
          `${rel}: not produced by the current def/JSON and not [gen]-stamped — left alone (stale [owned]? delete by hand).`,
        );
      }
      continue;
    }
    if (isStale(abs) && !opts.force) {
      result.warned.push(`${rel}: stale [gen] file, but hand-edited — left alone (pass --force to remove).`);
      continue;
    }
    result.removed.push(rel);
    if (!opts.check) {
      rmSync(abs);
      pruneEmptyDirs(dirname(abs), nsRoot);
    }
  }

  return result;
}
