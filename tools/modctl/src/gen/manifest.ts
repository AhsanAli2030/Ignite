/**
 * `defToManifest` — the bridge from a `ModuleDef` (this generator's authored
 * artifact) to the existing, hand-written `ModuleManifest` shape (`../types.ts`)
 * that modctl's install/remove machinery already understands. `../def.ts`'s
 * own header note promises this bridge exists: "Deliberately standalone: this
 * does NOT import the hand-written `ModuleManifest`... A later task
 * (`defToManifest`) bridges the two." This is that task.
 *
 * Per the spec's "Generator architecture" (Install): "reuses modctl's codemod
 * appliers to wire the generated module into the chassis ... consuming the
 * emitted manifest." `defToManifest` is that emission — pure, in-memory,
 * computed straight from the def with no file written for it (unlike a
 * hand-authored `<name>.config.ts`, a generated module's manifest never needs
 * to exist on disk; Task 9's install calls `defToManifest(def)` directly and
 * feeds the result's `pins` to the existing `applyPins` codemod).
 *
 * Pure and in-memory only: no filesystem access, no validation of its own
 * (assumes `def` already passed `../def.ts`'s `validateDef`) — mirrors every
 * `emit/*.ts` emitter's own contract.
 *
 * See:
 *  - docs/superpowers/specs/2026-07-26-module-generator-design.md
 *    ("Authoring artifact" decision row; "Generator architecture" — Install).
 *  - docs/superpowers/plans/2026-07-26-module-generator.md (Task 7, Step 3).
 *  - `../types.ts` (`ModuleManifest`/`ModulePins`/`ApiModulePin`/`NavPin`/
 *    `SeedPin`/`IdentityPin`) and `../manifests.ts` / `../commands/install.ts`
 *    (how an existing hand-written manifest's fields get used) — read, not
 *    duplicated.
 *  - `../def.ts` (`ModuleDef`/`EntityDef`) and `./fields.ts` (`normalizeField`,
 *    `pascalCase`) — consumed, not duplicated.
 *  - `./emit/web.ts` — the actual `@/`-import surface this file's `uses`
 *    guess is checked against (see `defToManifest`'s own doc comment below).
 */
import type { ModuleDef } from './def';
import { normalizeField, pascalCase } from './fields';
// The RAW authored shape — `resolveManifest` passes `loadWorkflows()`'s doc
// straight through, before normalization. Only block types and the view count
// matter here, and those are identical either side of it.
import type { ViewDef } from './workflow';
import type { ApiModulePin, IdentityPin, ModuleManifest, NavPin, SeedPin } from '../types';

function lowerFirst(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// description
// ---------------------------------------------------------------------------

/**
 * The shared `ModuleDef` contract (`../def.ts`) doesn't declare a
 * `description` field today — every hand-written `*.config.ts` manifest has
 * one, but a def doesn't. Read it defensively (an explicit narrowing cast,
 * not `any`) rather than typing `def.description` directly, so this keeps
 * working, and starts honoring an authored description, the moment a future
 * def (or someone's ad hoc one) adds the field — without another edit here.
 */
function authoredDescription(def: ModuleDef): string | undefined {
  const raw = (def as { description?: unknown }).description;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw : undefined;
}

/** No authored description → a short, mechanically-derived one (just lists
 *  the entities this module manages) rather than inventing marketing copy a
 *  def never supplied. */
function defaultDescription(def: ModuleDef): string {
  const models = def.entities.map((e) => e.model).join(', ');
  return `${models} (generated module).`;
}

// ---------------------------------------------------------------------------
// identity — one IdentityPin per field that relations to the auth `User`
// model. None in the pilot: neither Category nor Product names a
// `relation: 'User'` field (Product's only relation targets Category).
// ---------------------------------------------------------------------------

/**
 * Mirrors the two existing hand-written identity pins this codebase already
 * has (`template/modules/attendance.config.ts`'s `Employee -> User.employee`,
 * `template/modules/ecommerce.config.ts`'s `Customer -> User.customer`):
 * the back-reference field added to `User` is named after the *entity*
 * (`lowerFirst(entity.model)`), not the relation field's own name — matching
 * both examples exactly (Employee's FK field and Customer's FK field are
 * never literally named "employee"/"customer" either; the entity name is
 * always what the `User` back-reference is called).
 *
 * Known limitation (no def in this generator's scope exercises it): two
 * distinct fields on the *same* entity both relating to `User` would collide
 * on this naming rule (both would want `field: lowerFirst(entity.model)`) —
 * not disambiguated here, since nothing in the pilot needs it and inventing
 * a disambiguation scheme with no real case to validate it against would be
 * guessing, not deriving.
 */
/** Minimal English pluralizer for an external back-reference field name —
 *  mirrors `./emit/prisma.ts`'s own (each emitter-adjacent module stays
 *  standalone per the generator architecture, so this is deliberately
 *  duplicated rather than imported across files). */
function pluralize(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

function identityPins(def: ModuleDef): IdentityPin[] {
  const pins: IdentityPin[] = [];
  for (const entity of def.entities) {
    for (const [fieldName, raw] of Object.entries(entity.fields)) {
      const nf = normalizeField(fieldName, raw);
      if (nf.type !== 'relation') continue;
      // External relation (e.g. LeaveRequest.employee -> attendance's
      // Employee): Prisma requires the opposite relation field on the target
      // model, which lives in ANOTHER module's schema file — exactly what an
      // identity pin does (a reversible single-line insert into a model block
      // in a named schema). One pin per external relation, an array-typed
      // back-reference named after this entity, pluralized (`leaveRequests
      // LeaveRequest[]`), matching emit/prisma.ts's own internal
      // back-relation naming.
      if (nf.external) {
        pins.push({
          schema: nf.external.schema,
          model: nf.relation!,
          field: pluralize(lowerFirst(entity.model)),
          type: `${entity.model}[]`,
          comment: `${def.name} module back-reference`,
        });
        continue;
      }
      if (nf.relation === 'User') {
        pins.push({
          schema: 'api/prisma/schema/auth.prisma',
          model: 'User',
          field: lowerFirst(entity.model),
          type: `${entity.model}?`,
          comment: `${def.name} module profile`,
        });
      }
    }
  }
  return pins;
}

// ---------------------------------------------------------------------------
// files — apps/-relative globs: prisma schema, api module glob, web module
// glob, route wrappers, seed (brief's own listed order). One glob per
// directory the emitters actually write under (`../emit/{prisma,api,web}.ts`
// + `./emit/scaffold.ts`), not a per-file enumeration — matching every
// existing hand-written manifest's own granularity
// (`template/modules/{attendance,ecommerce}.config.ts`).
// ---------------------------------------------------------------------------

function fileGlobs(def: ModuleDef): string[] {
  const globs = [
    `api/prisma/schema/${def.name}.prisma`, // ../emit/prisma.ts
    `api/src/${def.name}/**`, // ../emit/api.ts + ./emit/scaffold.ts's api seams placeholder
    `web/src/modules/${def.name}/**`, // ../emit/web.ts + ./emit/scaffold.ts's web seams/contract
    `web/src/app/(app)/${def.name}/**`, // ../emit/web.ts's route wrappers
  ];
  if (def.seed) globs.push(`api/prisma/seed-${def.name}.ts`); // ./emit/scaffold.ts, only if def.seed
  return globs;
}

// ---------------------------------------------------------------------------
// pins
// ---------------------------------------------------------------------------

/** `../emit/api.ts`'s `emitModule` always emits `<name>.module.ts` exporting
 *  `<Name>Module` — unconditional, so this pin always exists. */
function apiModulePins(def: ModuleDef): ApiModulePin[] {
  return [{ name: `${pascalCase(def.name)}Module`, from: `./${def.name}/${def.name}.module` }];
}

/** `../emit/web.ts`'s `emitNav` only emits `<name>.nav.ts` when `def.nav` is
 *  set (`if (!def.nav) return null;`) — mirror that gate here so this pin
 *  never points at a file that was never generated. */
function navPins(def: ModuleDef): NavPin[] {
  if (!def.nav) return [];
  return [{ export: `${def.name}Nav`, from: `@/modules/${def.name}/${def.name}.nav`, into: 'moduleNav' }];
}

/** Only when `def.seed` is truthy — the field's own documented meaning
 *  (spec: `seed?: boolean | string; // true → scaffold an [owned]
 *  seed-<name>.ts`) — matching `./emit/scaffold.ts`'s own `emitSeedScaffold`
 *  gate, so this pin never references a seed file that was never scaffolded. */
function seedPins(def: ModuleDef): SeedPin[] {
  if (!def.seed) return [];
  const name = `seed${pascalCase(def.name)}`;
  return [{ name, from: `./seed-${def.name}`, call: `await ${name}(prisma);` }];
}

// ---------------------------------------------------------------------------
// defToManifest
// ---------------------------------------------------------------------------

/**
 * Projects a `ModuleDef` into the modctl `ModuleManifest` shape.
 *
 * `uses: ['ui', 'data-table', 'common']` — the shared libraries
 * `../emit/web.ts`'s actual output imports from, verified against that
 * file's own `@/`-prefixed imports (not guessed): `ui` (Badge/Dialog/Form/
 * Button/Input/Textarea/Switch/Select/Combobox, every `@/components/ui/*`
 * import `emitColumns`/`emitForm` emit), `data-table` (`DataTable`/
 * `DataTableRowActions`, `@/components/data-table`), `common` (`PageHeader`/
 * `ConfirmDialog`, `@/components/common`, in `emitList`). `forms` is
 * deliberately excluded: `emitForm` never imports from `@/components/form/**`
 * or `@/lib/field-registry/**` (the `forms` shared lib's own file globs —
 * see `template/shared/forms/shared.config.ts`) — it hand-builds real
 * `<FormField>` wiring per field type instead (see `../emit/web.ts`'s own
 * header note on why `formControl` fragments are adapted, not spliced). This
 * exact triple also matches `template/modules/chassis.config.ts`'s own
 * `uses` (`ui`/`data-table`/`common` are permanently present, never
 * garbage-collectible, in any `apps/web`), so resolving/syncing them for a
 * generated module is always a no-op against the real app.
 *
 * Two libs are CONDITIONAL on the module's presentation, because unlike the
 * triple above they are not already present in every `apps/web`:
 *  - `views` — `components/views/**`, imported only by a generated view page,
 *    so a module declaring no `views` must not drag it (or its own dep,
 *    `charts`) in.
 *  - `charts` — pulled directly when some block is `type: 'chart'`. `views`
 *    already depends on it, so this is belt-and-braces for readability; the
 *    shared resolver dedupes the closure either way.
 *
 * `identity: []` for the pilot (no entity relations to `User`); `roles: []`/
 * `env: []` — the pilot introduces neither a new `Role` enum member nor a
 * new required env var, and nothing in `../def.ts`'s `ModuleDef` shape has a
 * slot to author either from, so there is nothing to derive.
 */
export function defToManifest(
  def: ModuleDef,
  declaredRoles: string[] = [],
  views: ViewDef[] = [],
  hasStorefront = false,
): ModuleManifest {
  const blocks = views.flatMap((v) => v.variants.flatMap((variant) => variant.blocks));
  return {
    name: def.name,
    description: authoredDescription(def) ?? defaultDescription(def),
    uses: [
      'ui',
      'data-table',
      'common',
      ...(views.length > 0 ? ['views'] : []),
      ...(blocks.some((b) => b.type === 'chart') ? ['charts'] : []),
      // `forms` is otherwise excluded on purpose (see the note above —
      // `emitForm` hand-builds its FormField wiring). Two cases need it:
      // a parent with children (LineItemsField) and any image/file field
      // (ImageField/FileField), since neither can be hand-built inline.
      ...(hasStorefront ? ['shop'] : []),
      ...(def.entities.some(
        (e) =>
          (e.children ?? []).length > 0 ||
          Object.values(e.fields).some((f) => f === 'image' || f === 'file' || f === 'image?' || f === 'file?'),
      )
        ? ['forms']
        : []),
    ],
    files: fileGlobs(def),
    pins: {
      identity: identityPins(def),
      apiModules: apiModulePins(def),
      nav: navPins(def),
      seed: seedPins(def),
      // Roles a module's JSON declares (`"roles": ["VENDOR"]`) become enum
      // members via the existing roles pin — added on install, reverted on
      // remove (guarded against orphaning rows; see commands/remove.ts).
      roles: declaredRoles,
      env: [],
    },
  };
}
