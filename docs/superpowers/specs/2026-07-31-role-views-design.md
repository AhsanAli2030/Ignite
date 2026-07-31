# Role-based views — design

Approved 2026-07-31. Same page, different UI per role — three layers, all
declarative, generated deterministically. Builds directly on the workflow
codegen layer (2026-07-30 spec); the authoring artifact is the **same module
JSON** (`template/modules/<name>.workflow.json`), which grows two optional
sections alongside `workflows`. The API side needs **zero changes**.

## Decisions (user-approved)

1. All three layers are in scope: capability gating (derived), per-role UI
   variants, per-role page compositions.
2. Authored in the same JSON as workflows — no new file, no rename. The doc
   requires at least one of `workflows` / `ui` / `views`.
3. Function over beauty; nothing hardcoded — every role difference comes from
   the def's `api` roles or the JSON.

## Layer 1 — capability gating (no authoring)

Generated pages hide what the signed-in roles can't do, derived from the
def's existing `api` access strings:

- Add button renders only when roles ∩ `api.create` roles ≠ ∅ (`'public'` ⇒ always).
- Edit/Delete row-menu items likewise (`api.update` / `api.delete`); with
  neither handler the actions column is omitted entirely.
- The row-actions mechanism: `get<Model>Columns` takes **optional** handlers;
  the list component passes a handler only when the role allows the op.

Server guards remain authoritative — this is UX, exactly like nav filtering.

## Layer 2 — per-role UI variants

```jsonc
"ui": [
  { "entity": "LeaveRequest", "roles": "USER",
    "list": ["startDate", "endDate", "reason"],
    "form": ["startDate", "endDate", "reason"] }
]
```

- First-declared variant whose roles intersect the user's wins; the def's own
  `ui` is the fallback. A role may match at most one variant per entity
  (validator error otherwise).
- `list` controls the data columns only — the workflow state badge, workflow
  menu, and (gated) actions column still auto-append. Naming `state`
  explicitly is an error (it is generator-owned).
- `form` hides fields; hidden fields submit their `toForm` defaults so the
  write contract never changes. Validator WARNS when a variant hides a
  required, defaultless field for an entity the variant's role can create
  (the create would 400/FK-fail).

## Layer 3 — views (per-role page compositions)

```jsonc
"views": [
  { "route": "dashboard", "nav": { "label": "Dashboard" },
    "variants": [
      { "roles": "ADMIN", "blocks": [
          { "type": "stats",   "workflow": "leaveApproval" },
          { "type": "table",   "entity": "LeaveRequest", "title": "Awaiting approval",
            "filter": { "state": ["SUBMITTED"] } },
          { "type": "table",   "entity": "Shift", "title": "Shifts" } ] },
      { "roles": "USER", "blocks": [
          { "type": "stats",   "workflow": "leaveApproval" },
          { "type": "table",   "entity": "LeaveRequest", "title": "My leave", "scope": "own" } ] } ] }
]
```

- One generated route per view: `web/src/app/(app)/<module>/<route>/page.tsx`,
  a client component; first variant whose roles intersect the user's renders
  (declaration order); no match ⇒ friendly empty state. When the def has nav,
  a nav item is auto-appended (roles = union of variant roles).
- **Block vocabulary v1** (each reuses already-generated machinery):
  - `stats` — per-state count tiles from the workflow's existing counts
    endpoint, colored by the machine's state cycle.
  - `table` — the entity's list hook + columns factory (`fields` may subset
    columns); `filter.state` and `scope:"own"` (rows.createdById === user.id;
    entity must be `audit: true`) apply **client-side over the fetched page
    (limit 100)** — a documented ceiling; server-side params are the upgrade.
  - `diagram` — embeds the existing WorkflowDiagram.
- Validation: route pattern `^[a-z][a-z0-9-]*$`, unique, no collision with
  entity route segments or the `workflows/` prefix; workflow/entity refs must
  exist (entity exposed); `filter.state` values ⊆ the subject workflow's
  states; `scope:"own"` requires audit; roles parsed like workflows
  (`'public'` rejected, unknown roles warn).

## Generated / changed web artifacts

- `<entity>.columns.tsx` **refactor**: per-field column literals in a
  `FIELD_COLUMNS` record + `get<Model>Columns({ onEdit?, onDelete?, roles?,
  fields? })` assembling data columns (role variant or explicit `fields` or
  default) + state badge + workflow menu + gated actions.
- `<entity>-list.tsx`: reads roles from `useAuthStore`, gates Add/Edit/Delete.
- `<entity>-form.tsx`: only when a form variant exists — conditional field
  blocks per role-selected fieldset.
- NEW shared (`shared: true`, like pagination.ts):
  `web/src/components/views/view-blocks.tsx` — `matchRoles()`, `StatTiles`.
- NEW per view: the route page composing blocks from existing hooks/components.
- `<name>.nav.ts`: view items appended (same mechanism as diagram items).

## Not built (named ceilings)

Custom block types/charts/free layout; runtime-editable views; cell-level
masking; server-side own/state filtering (client-side over fetched page for
now); role inference for hidden required relations (warned instead).

## Pilot (workforce)

`ui`: USER sees a slim LeaveRequest list (dates + reason [+ auto state]).
`views`: `dashboard` route — ADMIN: stats + "Awaiting approval" (SUBMITTED
filter) + Shifts table; USER: stats + "My leave" (`scope:"own"`).
Verified end-to-end in the browser as both roles.
