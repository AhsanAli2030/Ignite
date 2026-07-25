/**
 * File copy / delete for module install & remove. Globs are expanded per-file
 * with fast-glob (so dir globs and single files are handled uniformly, and the
 * literal `(app)` route-group parens are preserved), then each match is copied to
 * — or deleted from — the identical relative path under the destination root.
 */
import { cpSync, rmSync, rmdirSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import fg from 'fast-glob';
import { fgGlob } from './manifests';

const expand = (globs: string[], cwd: string): string[] =>
  fg.sync(globs.map(fgGlob), { cwd, dot: true, onlyFiles: true }).sort();

/**
 * Copy every file matched by `globs` under `from` to the same path under `to`.
 * With `missingOnly`, skip files that already exist at the destination — per-file
 * sync for shared libs: additions only, never clobbers a file already in apps/.
 */
export function copyFiles(globs: string[], from: string, to: string, opts: { dry?: boolean; missingOnly?: boolean } = {}): { files: string[] } {
  const matched = expand(globs, from);
  if (opts.dry) return { files: matched };
  const written: string[] = [];
  for (const rel of matched) {
    const dst = join(to, rel);
    if (opts.missingOnly && existsSync(dst)) continue; // per-file sync: never clobber an existing shared file (additions only)
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(join(from, rel), dst);
    written.push(rel);
  }
  return { files: written };
}

/** Delete every file matched by `globs` under `root`, then prune ancestor dirs left empty. */
export function deleteFiles(globs: string[], root: string, opts: { dry?: boolean } = {}): { files: string[]; dirs: string[] } {
  const files = expand(globs, root);
  if (opts.dry) return { files, dirs: [] };

  const ancestors = new Set<string>();
  for (const rel of files) {
    rmSync(join(root, rel), { force: true });
    for (let d = dirname(rel); d && d !== '.'; d = dirname(d)) ancestors.add(d);
  }
  // Deepest-first so a parent can be pruned once its last child dir is gone.
  // Use rmdirSync (not rmSync) — it removes an *empty* dir and is the correct
  // syscall for a directory; rmSync with recursive:false errors on dirs.
  const dirs: string[] = [];
  for (const rel of [...ancestors].sort((a, b) => b.length - a.length)) {
    const abs = join(root, rel);
    if (existsSync(abs) && readdirSync(abs).length === 0) {
      rmdirSync(abs);
      dirs.push(rel);
    }
  }
  return { files, dirs };
}
