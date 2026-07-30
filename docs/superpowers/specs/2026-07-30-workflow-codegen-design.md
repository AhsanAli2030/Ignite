# Workflow / state-machine codegen — design

Approved 2026-07-30. Adds a second, optional input to the module generator
(`tools/modctl/src/gen/`): **workflows as JSON**, compiled deterministically into
Prisma schema, NestJS transition endpoints, web UI, and an interactive state
diagram. Logic the JSON can't express is carried as **natural-language
annotations** that become typed `[owned]` stubs a human/Claude implements later.

## Decisions (user-approved)

1. Workflows model **multi-step business processes** (approval chains). Authored
   as standalone JSON: `template/modules/<name>.workflow.json`, auto-discovered
   next to the def; may hold several workflows.
2. **Compile-time codegen** extending the existing deterministic pipeline. Zero-
   diff regen must hold; with no workflow file, output is byte-identical to the
   pre-workflow generator.
3. State lives on the **subject entity** (a model in the module's def): a
   generated `state` enum column plus a `<Workflow>Transition` history model
   (from, to, action, actorId, note?, createdAt).
4. NL guard/effect annotations → typed **API-side `[owned]` seam stubs** + a
   contract md. The generator stays 100% deterministic; implementing the stubs
   is a separate step.
5. Generated UI: state badge column, row actions menu showing only currently-
   legal transitions, transition dialog with optional note, history dialog.
6. **Interactive diagram**: a generated page per workflow rendering the machine
   with React Flow + elkjs (pattern lifted from the template ERD showcase),
   reading a generated machine const so it can never drift from the code.

Deliberate ceilings (validator errors, named upgrade paths): fixed `state`
column name (`stateField` key later), one workflow per subject, no runtime
engine, no timers/nested states/event bus.

## The authored artifact

```jsonc
// template/modules/workforce.workflow.json
{
  "workflows": [
    {
      "name": "leaveApproval",          // camelCase; drives all generated names
      "subject": "LeaveRequest",        // model in the def, expose !== 'none'
      "initial": "DRAFT",
      "states": ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"],
      "final": ["APPROVED", "REJECTED", "CANCELLED"],
      "transitions": [
        { "action": "submit",  "from": "DRAFT",     "to": "SUBMITTED", "roles": "ADMIN|USER",
          "guard": "Reject when endDate is before startDate, or when the employee already has an APPROVED leave overlapping the requested range." },
        { "action": "approve", "from": "SUBMITTED", "to": "APPROVED",  "roles": "ADMIN",
          "effect": "Nothing else yet — attendance's status engine reads APPROVED rows; see records.service." },
        { "action": "reject",  "from": "SUBMITTED", "to": "REJECTED",  "roles": "ADMIN",
          "guard": "Require a non-empty note explaining the rejection." },
        { "action": "cancel",  "from": ["DRAFT", "SUBMITTED"], "to": "CANCELLED", "roles": "ADMIN|USER" }
      ]
    }
  ]
}
```

Rules: `from` is `string | string[]`; `roles` is the def DSL's `'|'`-joined
`Access` string with `'public'` rejected (a transition needs an actor for
`actorId`); one optional `guard` and one optional `effect` NL string per
transition.

## Validation (`tools/modctl/src/gen/workflow.ts`)

zod `strictObject` meta-schema + cross-field graph checks, in `validateDef`'s
fail-fast style. Errors: identifier patterns, duplicate names/states/actions,
`initial`/`final`/`from`/`to` not in `states`, unknown or `expose:'none'`
subject, subject already authoring a `state` field, `<Pascal>Transition`
colliding with a def model, two workflows sharing a subject, `'public'` role,
state unreachable from `initial` (BFS). Warnings (ride the existing
`result.warned` channel): non-final dead-end state, role outside the chassis
`Role` enum (a typo'd role never matches at runtime).

## Generated surface (pilot names: workflow `leaveApproval`, subject `LeaveRequest`)

- **Prisma** (inside the module's own `<name>.prisma`): `LeaveRequestState`
  enum (entity-prefixed convention), `state LeaveRequestState @default(DRAFT)`
  on the subject + `leaveApprovalTransitions LeaveApprovalTransition[]`
  back-relation, and a history model `LeaveApprovalTransition` (FK →
  subject `onDelete: Cascade`, `from`/`to` state enum, `action`, `actorId`
  (plain string, like audit columns), `note String? @db.Text`, `createdAt`,
  `@@index` on the FK).
- **API** (`api/src/<name>/`): `leave-approval.machine.ts` (machine `as const`
  incl. NL strings, `State`/`Action` types, transition body zod, `Ctx` type),
  `leave-approval.controller.ts` (same base path as the subject controller; one
  `@Roles(...)` `@Post(':id/transition/<action>')` per transition + legal-
  transitions and history GETs), `leave-approval.service.ts` (single
  `$transaction` apply: 404 → from-state 409 → guard → race-proof
  `updateMany({ where: { id, state } })` count check → history insert → effect;
  `legal()` filters by row state + caller role; `history()` findMany desc).
  Subject **response** schema gains `state: z.enum([...])`; Create/Update stay
  untouched — state only changes through transitions.
- **NL stubs** (`[owned]`, write-once): `leave-approval.seams.ts` with one
  `guard<PascalAction>` / `effect<PascalAction>` per annotation typed against
  the machine's `Ctx` (veto = throw; runs inside the `$transaction`), plus
  `leave-approval.seams.contract.md` carrying the NL text verbatim.
- **Web** (`web/src/modules/<name>/`): machine const copy, api wrappers +
  hooks (mutation invalidates subject + workflow prefixes), state badge column
  (same enum badge/color-cycle/filter machinery as authored enum fields) + a
  self-contained row-actions column on the subject's columns file,
  `leave-approval-actions.tsx` (legal-only dropdown via client-side machine +
  `useAuthStore` roles — cosmetic; the server stays authoritative),
  transition + history dialogs.
- **Diagram**: shared `web/src/components/workflow/{workflow-machine.ts,
  workflow-diagram.tsx}` (ERD lift: ReactFlow canvas, elk layered layout,
  state pill nodes, transition edges with action+roles chips, inspector Sheet
  showing the guard/effect NL contract and stub location) + per-workflow route
  `web/src/app/(app)/<name>/workflows/<wf>/page.tsx`, auto-added to the module
  nav when the def has one.

## UI contract

All generated workflow UI lifts already-approved template patterns: the enum
`Badge` column with soft-token color cycle, `DataTable` row dropdown
(`DropdownMenu` primitives), shadcn `Dialog` with toast feedback, and the ERD
viewer canvas (React Flow + elkjs, theme-aware, Controls + fit view). No new
UI surfaces are invented.

## modctl integration

`generate()` auto-detects the JSON (no CLI flags); every new emitted path falls
inside `defToManifest`'s existing globs, so install/remove/list need zero
changes and removal cleans everything module-scoped. The shared diagram files
persist after removal exactly like `api/src/common/pagination.ts`. `doctor`
gains: workflow validation report + a check that every expected guard/effect
export exists in the `[owned]` seams file (catches annotations added after
first scaffold).

## Risks

- `from`/`to` as Prisma field names — caught by `prisma validate` in the
  verify step; fallback rename `fromState`/`toState` keeping `from`/`to` on
  the wire.
- Write-once seams vs late-added annotations — caught by doctor + `tsc` (the
  generated service imports the stubs by name).
- Attendance semantics: once the pilot lands, only `APPROVED` leave should
  count in the hand-owned attendance status engine — human follow-up outside
  the generator.
- New roles (e.g. MANAGER) warn instead of wiring a roles pin — a later,
  small addition.
