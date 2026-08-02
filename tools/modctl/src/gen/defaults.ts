/**
 * Shipped defaults — the third authored artifact of a module (spec:
 * docs/superpowers/specs/2026-08-03-module-platform-roadmap-design.md,
 * Phase B, "Module Standard").
 *
 * `template/modules/<name>.defaults/` mirrors the `apps/` tree and holds the
 * hand-/AI-authored content a module needs to actually WORK on install:
 * guard/effect implementations, web seam labels, seed fixtures. Every file in
 * it is written as an `[owned]` file — scaffold-once, never regenerated —
 * so it *replaces the throw-stub* the scaffold emitter would otherwise write,
 * and a project stays free to edit it afterwards.
 *
 * Without this, "instantly pluggable" is false: a fresh install throws
 * `unimplemented: …` the first time a seam is hit and seeds an empty
 * database. See the roadmap's gap analysis.
 *
 * Filesystem-touching (like `loadDef`/`loadWorkflows`); `generate` reads
 * these and hands the map to the scaffold emitter, which stays pure.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fg from 'fast-glob';

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src/gen
const REPO = join(HERE, '..', '..', '..', '..');
const TEMPLATE_MODULES = join(REPO, 'template', 'modules');

/** `apps/`-relative path -> file contents, for every file the module ships
 *  as a default. Empty when the module ships none (the pre-Phase-B norm). */
export function loadDefaults(name: string): Map<string, string> {
  const dir = join(TEMPLATE_MODULES, `${name}.defaults`);
  if (!existsSync(dir)) return new Map();
  const rels = fg.sync('**/*', { cwd: dir, dot: true, onlyFiles: true }).sort();
  return new Map(rels.map((rel) => [rel, readFileSync(join(dir, rel), 'utf8')]));
}

/** Does this module ship defaults at all? (doctor's shippable checklist). */
export function hasDefaults(name: string): boolean {
  return existsSync(join(TEMPLATE_MODULES, `${name}.defaults`));
}
