/**
 * `generate` — the orchestrator that ties every piece of the module
 * generator together into the one operation `module:gen <name>` performs
 * (spec's "Generator architecture"; plan's Task 8):
 *
 *   loadDef → validateDef → [emitPrisma, emitApi, emitWeb, emitScaffolds] → writeOutputs
 *
 * Every step it calls is already pure/deterministic (see each module's own
 * header): `loadDef`/`validateDef` never write anything, and
 * `emitPrisma`/`emitApi`/`emitWeb`/`emitScaffolds` are pure `(def) =>
 * EmitFile[]` with stable ordering and no timestamps/randomness. `generate`
 * itself adds no nondeterminism of its own (the dedup step below is a plain
 * ordered `Map`, not a `Set`/object-keyed structure with unspecified
 * iteration order), so a re-`generate` on an unchanged def is a true
 * zero-diff no-op — the round-trip guarantee (`writeOutputs`'s own `skipped`
 * classification) the whole generator depends on.
 *
 * See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("Generator architecture", "Round-trip & seams").
 *  - docs/superpowers/plans/2026-07-26-module-generator.md (Task 8).
 *  - `./def.ts` (`loadDef`, `validateDef`, `ModuleDef`, `EmitFile`),
 *    `./emit/{prisma,api,web,scaffold}.ts` (the four emitters), and
 *    `./writer.ts` (`writeOutputs`) — consumed, not duplicated. This file
 *    contains no code that could have lived in any of those instead; it only
 *    wires them together and resolves the default `root`.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectDefWarnings, loadDef, validateDef } from './def';
import type { EmitFile } from './def';
import { emitApi } from './emit/api';
import { emitPrisma } from './emit/prisma';
import { emitScaffolds } from './emit/scaffold';
import { emitWeb } from './emit/web';
import { loadDefaults } from './defaults';
import {
  loadWorkflows,
  machineWrittenFormFields,
  normalizePresentation,
  normalizeScopes,
  normalizeWorkflows,
  validateWorkflows,
} from './workflow';
import { writeOutputs } from './writer';
import type { WriteOutputsResult } from './writer';

// ---------------------------------------------------------------------------
// Default root — the repo's real `apps/` dir, derived from this file's own
// location (not the caller's cwd), mirroring every other path-resolving spot
// in modctl: `../manifests.ts`'s `APPS`/`TEMPLATE` and `./def.ts`'s
// `TEMPLATE_MODULES` both compute the repo root the same way. `gen.ts` lives
// one directory deeper than `manifests.ts` (`tools/modctl/src/gen/` vs.
// `tools/modctl/src/`), matching `def.ts`'s own four `..`s exactly (that file
// sits alongside this one).
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url)); // tools/modctl/src/gen
const REPO = join(HERE, '..', '..', '..', '..');

/** The repo's real `apps/` dir — `generate`'s default `root`. Exported so a
 *  caller (the CLI, a verify script) can report/compare against it without
 *  recomputing the same path-derivation logic. */
export const APPS = join(REPO, 'apps');

// ---------------------------------------------------------------------------
// generate
// ---------------------------------------------------------------------------

export interface GenerateOptions {
  /** Directory `EmitFile.path`s (always `apps/`-relative) resolve under.
   *  Defaults to the repo's real `apps/`. Verification passes a scratch temp
   *  dir instead, so a `generate` run never has to touch the real app tree
   *  to be exercised. */
  root?: string;
  /** Diff-only: report what *would* happen, write nothing. Forwarded
   *  verbatim to `writeOutputs`. */
  check?: boolean;
  /** Overwrite a `[gen]` file even if it's been hand-edited since it was
   *  last generated. Forwarded verbatim to `writeOutputs`. Never affects
   *  `[owned]` files — those are never overwritten, `force` or not. */
  force?: boolean;
}

/** Same shape as `writeOutputs`'s own result — `generate` adds no fields of
 *  its own, so this is a type alias, not a redeclaration. */
export type GenerateResult = WriteOutputsResult;

/**
 * Loads and validates `template/modules/<name>.def.ts`, runs every emitter
 * over it, and writes the combined output via `writeOutputs`.
 *
 * `validateDef` throws before any emitter runs (fail-fast, no partial emit —
 * matches the spec's "Error handling": "nothing is written on a validation
 * failure"). Emitter output is merged into a single ordered `Map` keyed by
 * `path` before being handed to `writeOutputs` — a defensive dedup, not a
 * response to any real collision: by inspection, `emitPrisma` only ever
 * writes under `api/prisma/schema/`, `emitApi` under `api/src/<name>/*.{module,
 * schema,controller,service}.ts` (plus the one shared `zod-validation.pipe.ts`),
 * `emitWeb` under `web/src/modules/<name>/**` and the route wrappers under
 * `web/src/app/(app)/<name>/**`, and `emitScaffolds` owns the four
 * `*.seams*.{ts,md}` / `seed-<name>.ts` paths none of the others touch — no
 * two emitters target the same path for the pilot def. A `Map` (last write
 * for a given path wins, original first-seen position preserved — deterministic,
 * unlike a plain object's key-ordering edge cases) means a future emitter bug
 * that *does* collide fails safely — `writeOutputs` sees one `EmitFile` per
 * path, never two silently-redundant writes to the same file — rather than
 * corrupting `writeOutputs`'s own per-path classification.
 *
 * `root` defaults to the repo's real `apps/`; `check`/`force` are forwarded
 * to `writeOutputs` unchanged. Returns `writeOutputs`'s own classification —
 * see `./writer.ts`'s `WriteOutputsResult` for what `written`/`skipped`/
 * `scaffolded`/`warned` each mean.
 */
/** Every `custom` view block's component, deduped and declaration-ordered —
 *  each gets an `[owned]` placeholder so a custom block never dangles. */
function customComponents(presentation: { views: { variants: { blocks: { type: string; component?: string }[] }[] }[] }): string[] {
  const seen = new Set<string>();
  for (const view of presentation.views) {
    for (const variant of view.variants) {
      for (const block of variant.blocks) {
        if (block.type === 'custom' && block.component) seen.add(block.component);
      }
    }
  }
  return [...seen];
}

export async function generate(name: string, opts: GenerateOptions = {}): Promise<GenerateResult> {
  const def = await loadDef(name);
  validateDef(def);

  // Workflows are a second, optional input: auto-detected next to the def
  // (`<name>.workflow.json`), validated fail-fast like the def itself. With
  // no workflow file, `workflows` is `[]` and every emitter's output is
  // byte-identical to the pre-workflow generator (zero-diff guarantee held).
  const doc = loadWorkflows(name);
  const workflowWarnings = doc ? validateWorkflows(def, doc) : [];
  const workflows = doc ? normalizeWorkflows(doc) : [];
  // The doc's presentation half (per-role ui variants + views) — consumed by
  // the web emitter only; prisma/api/scaffold are presentation-blind.
  const presentation = doc ? normalizePresentation(doc) : { ui: [], views: [] };
  // Per-role row ownership — consumed by the API emitter, which enforces it
  // on every read and write surface.
  const scopes = doc ? normalizeScopes(doc) : [];

  const files: EmitFile[] = [
    emitPrisma(def, workflows),
    ...emitApi(def, workflows, scopes, presentation.storefront),
    ...emitWeb(def, workflows, presentation, scopes),
    ...emitScaffolds(def, workflows, loadDefaults(name), customComponents(presentation)),
  ];

  const byPath = new Map<string, EmitFile>();
  for (const file of files) {
    // An `[owned]` file must never displace a `[gen]` one: owned files are
    // written once with no banner and are unrecoverable by --force, so a
    // stray path in `<name>.defaults/` would quietly freeze generated output.
    const prior = byPath.get(file.path);
    if (prior && !prior.owned && file.owned) {
      throw new Error(
        `template/modules/${name}.defaults/${file.path} collides with a generated file — ` +
          `shipped defaults may only cover [owned] paths (seams, seeds, custom components)`,
      );
    }
    byPath.set(file.path, file);
  }

  const result = writeOutputs([...byPath.values()], {
    root: opts.root ?? APPS,
    moduleName: def.name,
    check: opts.check,
    force: opts.force,
  });
  // Validation warnings (dead-end states, unknown roles, computed-field drift)
  // ride the existing warned channel the CLI already prints — they never fail
  // the run.
  result.warned.unshift(...workflowWarnings.map((w) => `workflow: ${w}`));
  result.warned.unshift(...collectDefWarnings(def).map((w) => `def: ${w}`));
  // Controls the web emitter refused to render (a transition stamps the column,
  // or a scope stamps the owner). Said out loud on every run: a missing control
  // the author asked for must never be discovered by its absence.
  result.warned.unshift(
    ...machineWrittenFormFields(def, workflows).warnings.map((w) => `form: ${w}`),
  );
  return result;
}
