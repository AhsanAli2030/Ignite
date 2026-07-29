# Clothing factory module — design

**Date:** 2026-07-29
**Status:** approved
**Artifact:** `template/modules/factory.def.ts` (a `ModuleDef` consumed by `modctl gen`/`install`), plus one hand-written extension in `apps/api/src/factory-ops/`

## Purpose

The production floor of a garment factory: what is being made, on which line,
how far along it is, and what came back defective. Six generated CRUD slices
answering the question a production office asks all day — *"where is order
#412 and how much of it is done?"*

## Scope

**In scope.** Six entities — `Style`, `ProductionLine`, `WorkOrder`,
`ProductionStep`, `Operator`, `QualityCheck` — each generating a Prisma model, a
NestJS controller/service/zod schema, and a Next list page + form, plus one nav
section, four label seams, and seed fixtures. Plus one hand-written endpoint
that maintains work-order progress.

**Explicitly out of scope**, and each is its own future module:

- **Materials & BOM** — fabric, trims, consumption per style, purchase orders to
  suppliers, stock movements. Answers "can we start, and what must we buy?"
- **Buyer orders & shipments** — buyers, their POs, size/colour breakdowns,
  packing lists, dispatch. `WorkOrder.buyerName` is a plain string here
  precisely so this module does not drag commercial scope in.
- **Payroll** — `Operator.hourlyRateCents` exists for costing visibility, not
  for calculating wages. No timesheets, no piece-rate.
- **Planning & capacity** — `ProductionLine.capacityPerDay` is recorded, not
  used. No scheduler, no line balancing, no critical-path.

**Out of scope for the generator specifically.** A stage board (cut/sew/finish
as columns of moving cards), cross-entity sequencing rules ("sew cannot start
before cut completes"), and grid entry for size/colour matrices. The generator's
UI vocabulary is a list table plus a dialog form per entity; none of those three
are expressible in it. They are hand-built on these tables if wanted.

## Generator constraints that shaped the model

Each was confirmed by reading the emitter, not assumed.

**1. No aggregation.** `emit/api.ts` emits `findMany`/`findUnique` with
`include` of relation *stubs* only — there is no `_count`, `aggregate`,
`groupBy` or `sum` anywhere in it. A work order's progress therefore cannot be
summed from its child steps at read time.

*Consequence:* `WorkOrder` carries **`completedQty`** and **`rejectedQty`** as
denormalised columns. A `completedQtyLabel` seam then renders `312 / 500 · 62%`
from the single loaded row, so the progress display is fully generated. What is
*not* generated is the code that keeps those columns true — see
[The one hand-written piece](#the-one-hand-written-piece).

**2. Relation labels are resolved, not assumed.** The resolver
(`gen/fields.ts`) picks a target model's display column in this order:
`name`/`title`/`label` → `firstName`+`lastName` → `code` → first string-or-text
field → `id`.

*Consequence:* `ProductionStep` has **`stepRef`**, declared first. Without it the
resolver falls through to `notes`, and `QualityCheck`'s step column renders a
paragraph of free text (or an em-dash). `stepRef` also gives floor staff a
referenceable identifier, so the constraint produced a better model.

**3. Roles are a flat set.** `accessDecorator` in `emit/api.ts` splits on `|`
and emits `@Roles('A', 'B')`; there is no hierarchy, so `@Roles('USER')` alone
**excludes** an ADMIN. Every read meant for both spells out `'ADMIN|USER'`.

**4. Relations are many-to-one only.** A relation field emits one FK to one
target. All five relations below respect that; no many-to-many appears.

**5. Generated directories are wholly owned.** `gen/manifest.ts`'s file globs are
`api/src/factory/**`, `web/src/modules/factory/**`,
`web/src/app/(app)/factory/**` — `module:remove` deletes everything inside them.
Separately `emitModule` rebuilds `factory.module.ts` from the entity list alone,
so a hand-written controller registered there is wiped by the next `module:gen`.

*Consequence:* the extension lives in `api/src/factory-ops/`, outside every glob.

## Naming

Checked against the traps the generator does not validate:

| Check | Result |
|---|---|
| Model-name collisions | None. `auth.prisma` holds only `User`, `RefreshToken`. |
| SQL keywords | `Style`, `Operator`, `WorkOrder`, `QualityCheck` are all safe. Avoided `Order` (reserved) in favour of `WorkOrder`. |
| Enum stutter | `ProductionStep.section` → `ProductionStepSection`. Naming the field `stage` would have produced `ProductionStepStage`. |
| Plurals | "Styles", "Production Lines", "Work Orders", "Production Steps", "Operators", "Quality Checks" — all read correctly. |
| Module name | `factory`, one lowercase word: it becomes `factoryNav`, `FactoryModule`, `seedFactory`. |

## Entities

### Product definition

**Style** — the garment being manufactured.

`styleCode!unique`, `name`, `category` (TOP, BOTTOM, DRESS, OUTERWEAR,
KNITWEAR, ACCESSORY), `season`, `description?`, `standardMinutes`,
`targetCostCents` money, `sampleApprovedOn?`, `status` (DEVELOPMENT, APPROVED,
IN_PRODUCTION, DISCONTINUED).

`standardMinutes` is SAM — the standard allowed minutes to make one unit, the
basic unit of garment costing and line planning.

### Capacity

**ProductionLine** — a physical line or room.

`lineCode!unique`, `name`, `section` (CUTTING, SEWING, FINISHING, PACKING),
`capacityPerDay`, `operatorCount`, `supervisor`, `status` (ACTIVE, IDLE,
MAINTENANCE, CLOSED).

**Operator** — a worker assigned to a line.

`firstName`, `lastName`, `employeeCode!unique`, → `ProductionLine` (SetNull),
`skill` (TRAINEE, JUNIOR, SENIOR, SUPERVISOR), `operation`, `hourlyRateCents`
money, `joinedOn`, `status` (ACTIVE, ON_LEAVE, INACTIVE).

### Production

**WorkOrder** — an order to produce a quantity of one style.

`orderNumber!unique`, → `Style` (Restrict), `quantity`, `completedQty=0`,
`rejectedQty=0`, `priority` (LOW, NORMAL, HIGH, URGENT), `status` (PLANNED,
RELEASED, IN_PROGRESS, ON_HOLD, COMPLETED, CANCELLED), `buyerName`,
`plannedStart`, `dueDate`, `notes?`.

**ProductionStep** — one routing step of a work order.

`stepRef!unique`, → `WorkOrder` (Cascade), → `ProductionLine` (SetNull),
`section` (CUTTING, SEWING, FINISHING, PACKING), `sequence`, `status` (PENDING,
IN_PROGRESS, COMPLETED, BLOCKED), `qtyIn=0`, `qtyOut=0`, `qtyRejected=0`,
`startedAt?`, `completedAt?`, `notes?`.

`sequence` orders the routing (10, 20, 30, 40). The line is SetNull because a
line can be decommissioned while its historical steps remain.

### Quality

**QualityCheck** — a defect record against a step.

`inspector`, → `ProductionStep` (Cascade), `defectType` (STITCHING, FABRIC,
MEASUREMENT, STAIN, TRIM, PRINT, OTHER), `severity` (MINOR, MAJOR, CRITICAL),
`quantity`, `disposition` (REWORK, REJECT, ACCEPT_AS_IS, PENDING), `checkedAt`,
`notes?`.

`severity` uses AQL terms, which is what a garment QC department already speaks.
`disposition` records what happened to the defective units, which is the part
that matters commercially — a MAJOR defect sent to REWORK costs labour; one
sent to REJECT costs the garment.

## Relation graph

```
WorkOrder      → Style           Restrict   a style in production cannot be deleted
ProductionStep → WorkOrder       Cascade    steps have no meaning without their order
ProductionStep → ProductionLine  SetNull    lines are decommissioned; history remains
Operator       → ProductionLine  SetNull    same
QualityCheck   → ProductionStep  Cascade    defects belong to the step that caused them
```

Resolved display columns: Style → `name`, ProductionLine → `name`, WorkOrder →
`orderNumber`, Operator → `firstName lastName`, ProductionStep → `stepRef`.

## Access

| Entity | list / detail | create / update / delete |
|---|---|---|
| Style, ProductionLine, WorkOrder, ProductionStep, QualityCheck | `ADMIN\|USER` | `ADMIN` |
| Operator | `ADMIN` | `ADMIN` |

Floor staff read what they must make; planners and supervisors write. `Operator`
is admin-only on both sides because it carries `hourlyRateCents`.

## Seams

The generator wires a seam only when it is named `<field>Label` **and** `<field>`
appears in that entity's `ui.list`. Each returns `{ text, tone }`.

The emitted cell is `seamName(row.original)` — the seam receives the **whole
row**, not just its own field. That is what makes the progress column possible:
`completedQtyLabel` reads `completedQty`, `quantity` and `dueDate` together.

`tone` is passed straight to `<Badge variant={tone}>`, so it must be one of the
four variants `components/ui/badge.tsx` actually defines — **`default`,
`secondary`, `destructive`, `outline`**. There is no `warning` or `success`
variant; anything else fails.

Seams are **module-scoped, not entity-scoped** — the seams file holds one
function per name, imported by every entity that declares it. `WorkOrder` and
`ProductionStep` both declare `statusLabel`, so there is **one** implementation
handling the union of both status vocabularies, not two.

That makes three functions, not four:

| Seam | Used by | Text | Tone |
|---|---|---|---|
| `completedQtyLabel` | WorkOrder | `312 / 500 · 62%` | `destructive` if past `dueDate` and incomplete; `default` at 100%; `outline` if cancelled; else `secondary` |
| `statusLabel` | WorkOrder **and** ProductionStep | humanized status | `destructive` for ON_HOLD/CANCELLED/BLOCKED; `default` for COMPLETED; else `secondary` |
| `severityLabel` | QualityCheck | humanized severity | `destructive` for CRITICAL; `default` for MAJOR; `secondary` for MINOR |

All four are pure functions of the row handed to them. None needs data the
generated endpoints do not already return.

## The one hand-written piece

```
POST /factory-ops/production-steps/:id/report   { qtyOut, qtyRejected }
```

Lives in `api/src/factory-ops/` — its own Nest module, imported by hand in
`apps/api/src/app.module.ts`. It is outside the generated globs for the reasons
in [constraint 5](#generator-constraints-that-shaped-the-model), so
`module:gen factory` cannot overwrite it and `module:remove factory` cannot
delete it.

Behaviour:

1. Write `qtyOut`/`qtyRejected` onto the step; set `status` and `completedAt`.
2. Recompute the parent work order:
   - **`completedQty` = `qtyOut` of the `PACKING` step; `0` if the order has
     none.** A unit passes through cutting → sewing → finishing → packing;
     summing every step would count the same garment four times, so only the
     terminal step counts.

     Not "the highest-`sequence` step" — that was the rule in an earlier draft
     and it is wrong for an abandoned route. WO-4088 in the seed was cancelled
     after cutting: its highest-sequence step reports 300 cut panels, but the
     order produced zero finished garments. Goods are complete when they are
     packed, not when the last *recorded* step ends.
   - **`rejectedQty` = sum across all steps.** A unit can only be rejected once,
     so summing is correct here — the asymmetry with `completedQty` is
     deliberate.
   - Advance `status`: RELEASED → IN_PROGRESS on first output; → COMPLETED when
     `completedQty >= quantity`.
3. Reject a `qtyOut` greater than the preceding step's `qtyOut` — you cannot
   finish more units than you received.

Its web surface is `web/src/app/(app)/factory-ops/report/page.tsx`: pick a step,
enter counts, submit. Deliberately not a row action on the generated Production
Steps table, since that file is regenerated — and a dedicated screen is closer
to how a floor supervisor works anyway.

## Wiring

Three standard pins, applied by `module:install`:

- `apiModule` — `FactoryModule` into `apps/api/src/app.module.ts`
- `nav` — `factoryNav` into `apps/web/src/config/modules.registry.ts`
- `seed` — `seedFactory` into `apps/api/prisma/seed.ts`

Nav section **Factory**: Styles, Work Orders, Production Steps, Lines,
Operators, Quality Checks.

`FactoryOpsModule` is imported into `app.module.ts` by hand. `module:remove
factory` reverts only the three pins above, so that import must be removed
manually — the one maintenance cost of keeping the extension regeneration-proof.

## Acceptance

1. `bun run module:doctor factory` exits 0.
2. Swagger lists 30 factory routes (6 entities × 5 ops).
3. `Factory` nav section shows six items; each list page loads seeded rows.
4. Work Orders shows the progress column as `312 / 500 · 62%` with tone.
5. Quality Checks' step column shows a `stepRef`, not a notes paragraph.
6. Production Steps resolves both its relation columns (work order, line).
7. Sorting and per-column filters work on Work Orders.
8. Re-running `module:gen factory` reports every file `skipped (unchanged)` —
   proving the round trip and that nothing hand-written sits inside a generated
   glob.
9. After the extension: POSTing a report moves the parent order's progress
   column, and a `qtyOut` above the preceding step's output is refused.

## Open items

- **Rework loops are not modelled.** A garment sent to REWORK re-enters an
  earlier step; `sequence` is linear, so the re-entry is not represented. It
  would need either a step-level `attempt` counter or a rework step in the
  routing. Deferred until the reporting endpoint shows whether it matters.
- **`capacityPerDay` is recorded but unused.** It becomes meaningful only
  alongside a scheduler, which is out of scope.
- **Size and colour breakdown.** A 500-unit order is usually a matrix (S/M/L ×
  colours). Modelling it as a child entity works, but entry through per-row
  dialogs is poor; it wants a grid, which the generator cannot emit. Left out
  rather than shipped in a form nobody would use.
