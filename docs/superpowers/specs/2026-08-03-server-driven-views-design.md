# Server-driven views — honest queries, then a real block vocabulary

**Date:** 2026-08-03
**Status:** approved (design)
**Touches:** `tools/modctl/src/gen/emit/api.ts`, `tools/modctl/src/gen/emit/web.ts`, `tools/modctl/src/gen/workflow.ts`, `tools/modctl/src/gen/def.ts`, `tools/modctl/src/gen/manifest.ts`, `template/shared/views/**` (new shared lib)

## Problem

The generator produces a working app per module, but two things are wrong with it.

**1. The list API has no `LIMIT`.** `renderServiceMethod` emits:

```ts
const rows = await this.prisma.appointment.findMany({ where, include, orderBy });
return paginate(rows, page, limit);
```

`paginate()` (`api/src/common/pagination.ts`) slices an array that is *already fully loaded*. `?limit=10` shrinks the response, not the query. Every list request reads the whole table into Node memory. On top of that there is no `q`, no `sort`, no date range and no relation filter, so the `DataTable`'s search/sort are client-side over one fetched page of 100 — they silently miss row 101. `state` and `own` filters are the exception: those are correctly applied in the query.

**2. Every generated app looks the same.** `renderViewVariant` stacks `StatTiles` → `<h2>` + card grid → `<h2>` + `DataTable` in one column. A clinic front desk and a delivery dispatch board are visually indistinguishable. The block vocabulary (`stats | table | cards | diagram | custom`) has no layout dimension and no aggregate-backed tile, and the JSX is authored by `lines.push('<div className=…')` inside the emitter — where no one reviews it.

Fixing (2) before (1) means polishing screens that show untrue numbers. Data goes first.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Order | Data layer first, then presentation | Visual polish over a lying query surface is wasted work |
| Ownership | View pages stay `[gen]` forever | Quality lives in the vocabulary + hand-written shared components; regenerate freely. Ceiling = what the vocabulary expresses, accepted. |
| Aggregates | Fixed vocabulary, no query language | A closed `/summary` shape. No filter expressions, no arbitrary group-by, no trend/prior-period. |
| Blocks | `kpi`, `chart`, `queue` only | Everything else waits for a module that needs it |
| Layout | Flat block list + optional `span` on a 12-col grid | No nested rows array; authoring stays a flat list |

## Non-goals

- No trend deltas / prior-period comparison on KPI tiles.
- No `timeline` or `detail` block types.
- No sorting by a relation's label field (v1 is scalars only — see Limitations).
- No change to how modules are installed, seeded or navigated.
- No new runtime dependency. Charts use the existing hand-rolled CSS/SVG components; `recharts` stays out (see `template/shared/charts/shared.config.ts`).

## What already exists and must be reused

Confirmed present — these are wiring jobs, not build jobs:

- **`components/charts/`** — 7 hand-rolled CSS/SVG components: `bar-list`, `column-chart`, `donut-chart`, `gauge`, `mini-area`, `progress-bar`, `split-bar`. Import `cn` and nothing else.
- **`DataTable` server mode** — `data-table.types.ts:10-30` already declares `sorting`/`onSortingChange`, `pagination`/`onPaginationChange`, `pageCount`, `globalFilter`/`onGlobalFilterChange`. `DataTable.tsx:88-94` sets `manualPagination`/`manualSorting`/`manualFiltering` from their presence. The generator simply never passes them.
- **`<Wf>Actions`** (e.g. `appointment-flow-actions.tsx`) — the legal-transition menu, already generated per workflow. The `queue` block reuses it rather than emitting its own.
- **`STATE_TEXT_COLORS`** and the state badge colour cycle — a stats tile and its badge agree by construction; new blocks keep using it.

---

## Part 1 — Data layer

### 1.1 Real pagination

`renderServiceMethod`'s `list` becomes a two-query transaction:

```ts
const [rows, total] = await this.prisma.$transaction([
  this.prisma.appointment.findMany({ where, include, orderBy, skip, take }),
  this.prisma.appointment.count({ where }),
]);
return paginated(rows, total, page, limit);
```

`common/pagination.ts` gains `paginated(rows, total, page, limit)` — builds the envelope from a count instead of slicing. The existing `paginate()` is deleted once no emitter calls it; its `positiveOr` clamping (`?page=abc` → NaN, `?limit=0` → divide-by-zero) moves into `paginated` unchanged. That clamping is load-bearing and must not be dropped.

The `PaginatedResponse<T>` wire shape is unchanged: `{ data, pagination: { page, limit, total, totalPages } }`. No frontend type churn.

### 1.2 Query surface

`ListFilters` (`api.ts:342`) gains fields; `listFiltersFor` decides which an entity offers.

| Param | Derivation | Prisma |
|---|---|---|
| `q` | string/text fields in `ui.list`, plus each relation's `relationLabel.fields` | `where.OR = [{ f: { contains: q } }, { rel: { labelField: { contains: q } } }]` |
| `sort` | `field:dir`; whitelist = sortable scalars in `ui.list` + `createdAt` | `orderBy: { [field]: dir }`, default `{ createdAt: 'desc' }` |
| `from` / `to` | applied to `ui.dateField` ?? first `date`/`datetime` in `ui.list` ?? `createdAt` | `where[dateField] = { gte, lte }` |
| `<rel>Id` | one per relation field in `ui.list` | `where[relFk] = value` |

Existing `state`, `own`, `page`, `limit` keep their current behaviour.

**Validation is fail-closed, matching the existing `state` handling.** An unknown `sort` field is a `BadRequestException`, not a silent fallback — a typo that quietly sorts by the wrong column is worse than a 400, and the generated client only ever sends whitelisted values. An unparseable `from`/`to` is likewise a 400.

**MySQL note:** no `mode: 'insensitive'` on `contains`. Prisma rejects it on MySQL, and the default `utf8mb4_0900_ai_ci` collation is already case-insensitive.

`def.ts` `EntityDef.ui` gains an optional `dateField?: string` and `search?: string[]` (override for the derived set). Both optional; the derivations above are the default. `validateDef` checks each names a real field of the entity, and that `dateField` is a `date`/`datetime`.

### 1.3 `/summary`

```
GET /<module>/<entities>/summary?period=today|7d|30d|all
```

```ts
{
  total: number,
  by:  { [enumOrStateField: string]: Record<string, number> },
  sum: { [moneyOrIntField: string]: number },
  avg: { [moneyOrIntField: string]: number },
}
```

Implementation: one `count`, one `groupBy` per enum/state field, one `aggregate` for all money/int fields — issued in a single `$transaction`. `period` filters on the same `dateField` as §1.2; `all` omits the date clause. Access = the entity's `api.list` access, so `/summary` can never leak more than the list it summarises. Row scoping (`ScopeDef`) and the `own` rule apply identically — a scoped role's summary counts only rows it can see.

Emitted for every entity that declares `list`. An entity with no enum and no numeric field still gets `{ total, by: {}, sum: {}, avg: {} }`; uniformity is worth more than the twenty saved lines.

> ⚠️ **Route order.** `CANONICAL_OPS` is `['list','detail','create','update','delete']` and `ROUTE_PATH.detail` is `':id'`. `@Get('summary')` must be emitted **between the list and detail methods**, or Nest matches `/summary` against the detail route and treats it as an id. Silent when wrong.

### 1.4 Frontend data wiring (`emit/web.ts`)

- `emitApiClient` / `emitHooks`: `use<Entity>List` accepts `q`, `sort`, `from`, `to`, `<rel>Id`; new `use<Entity>Summary(period)`. Both keep the existing query-key discipline so mutations still invalidate correctly — the new params join the key.
- `emitList` (the per-entity CRUD page) switches `DataTable` into server mode: local `pagination` / `sorting` / `globalFilter` state feeds the hook, `pageCount` comes from `pagination.totalPages`, `q` is debounced (~300ms), and the query uses `placeholderData: keepPreviousData` so paging doesn't blank the table. Component untouched — only props.
- The `limit: 100` fetch-and-hope in view blocks goes away with it.

---

## Part 2 — Presentation

### 2.1 Vocabulary (`gen/workflow.ts`)

`ViewBlockDef` / `ViewBlockSchema` gain:

```ts
span?: 1..12                       // any block; default 12 (full width)
type: … | 'kpi' | 'chart' | 'queue'

// kpi
entity: string
metric: 'total' | `by.${field}.${value}` | `sum.${field}` | `avg.${field}`
period?: 'today' | '7d' | '30d' | 'all'   // default 'all'
label?: string

// chart
entity: string
kind: 'donut' | 'bar' | 'column' | 'gauge' | 'progress' | 'split'
metric: `by.${field}`               // the grouped record feeds the chart
period?: …

// queue
entity: string
titleField?: string
fields?: string[]
filter?: { state?: string[] }
scope?: 'own'
actions?: boolean                   // inline workflow transitions
```

`validateWorkflowDoc` additions, all fail-closed at generate time:
- `kpi`/`chart` `metric` must resolve against the entity's normalized fields (`by.` → an enum/state field, and for `by.x.y` a declared value of it; `sum.`/`avg.` → a money/int field).
- `chart.kind` must be one of the six mapped kinds.
- `queue` with `actions: true` requires the entity to be a workflow subject.
- `span` must be 1–12; a block naming a field the entity doesn't expose is an error, as today.

### 2.2 Shared components (`template/shared/views/`, hand-written and reviewed)

New files under `web/src/components/views/`, shipped as a shared lib like `charts`:

| Component | Role |
|---|---|
| `SectionCard` | Uniform chrome for every block: title, optional description, action slot, and the **loading / empty / error** states in one place |
| `KpiTile` | One metric. Formats by metric type (money → the module's `money.tsx` formatter, counts → `tabular-nums`) |
| `ChartBlock` | Thin adapter: `Record<string, number>` + `kind` → the matching existing chart component's props |
| `QueueList` | Dense actionable rows: title, state badge, meta line, right-aligned `<Wf>Actions` |

`StatTiles` stays (existing `stats` blocks keep working) and is restyled to sit consistently beside `KpiTile`.

**These are real `.tsx` files under review — not strings in the emitter.** After this change `renderViewVariant` picks a component and passes props; it no longer authors layout markup.

**Delivery.** These ship as a new **shared lib**, `template/shared/views/shared.config.ts` (`deps: ['ui']`, files `web/src/components/views/**`) — exactly the `charts` pattern. That means:

- `emitViewBlocksShared` in `web.ts` is **deleted**; today's `view-blocks.tsx` (`StatTiles`, `STATE_TEXT_COLORS`) moves into the lib as an authored file. This is the change that gets JSX out of template literals and under tsc/prettier/review.
- `defToManifest` (`gen/manifest.ts:219`) currently hard-codes `uses: ['ui','data-table','common']`. It gains the module's presentation as an argument and appends `'views'` when the def declares any view, and `'charts'` when any block is `type: 'chart'`. Conditional, so a module with no views drags in no files.

Two different delivery paths are in play and a plan must not confuse them:

| Artifact | Kind | Reaches a project via |
|---|---|---|
| `api/src/common/pagination.ts` | emitted file, `shared: true` | `module:gen --root=<project>` |
| `web/src/components/views/**`, `charts` | shared lib (`ensureShared`) | `install` (fresh) or `project:sync` (existing) — **`gen` does not call `ensureShared`** |

### 2.3 Layout

`renderViewVariant` wraps blocks in `<div className="grid grid-cols-12 gap-4">`, each block in a `col-span-*` cell defaulting to 12.

> ⚠️ **Span classes must come from a static literal map**, e.g. `{ 1: 'col-span-12 md:col-span-1', … }`. A computed `col-span-${n}` is invisible to Tailwind's scanner and produces an unstyled grid — the same failure mode as the CSS corruption fixed in `ebdc879`.

### 2.4 Worked example — clinic front desk

```json
{ "blocks": [
  { "type": "kpi",   "entity": "Appointment", "metric": "by.state.SCHEDULED", "label": "Scheduled today", "period": "today", "span": 3 },
  { "type": "kpi",   "entity": "Appointment", "metric": "by.state.CHECKED_IN", "label": "Waiting", "span": 3 },
  { "type": "chart", "entity": "Appointment", "kind": "donut", "metric": "by.appointmentType", "period": "30d", "span": 6 },
  { "type": "queue", "entity": "Appointment", "title": "Waiting room", "titleField": "reason",
    "filter": { "state": ["CHECKED_IN", "IN_PROGRESS"] },
    "fields": ["patient", "doctor", "scheduledAt"], "actions": true, "span": 5 },
  { "type": "table", "entity": "Appointment", "title": "Today's schedule",
    "filter": { "state": ["SCHEDULED"] }, "span": 7 }
] }
```

Two KPI tiles and a donut on one row; the actionable queue beside the schedule table on the next. Staff can check a patient in from the queue without navigating to the appointments table — today they cannot.

---

## Found during implementation

Four things the design did not anticipate, all now handled:

1. **`orderBy` needs a unique tiebreaker.** OFFSET pagination issues one query per page, so rows tied on the sort column can swap between them — pages 1 and 2 of the test data shared two rows while two others were unreachable. `createdAt` ties constantly (anything bulk-inserted shares a timestamp). Every generated `orderBy` now ends `{ id: 'asc' }`. Caught by running it against 158 rows; `tsc` cannot see this.

2. **Faceted column filters had to become server-side too.** They filtered client-side over the fetched page — defensible while the page held every row, indefensible once the query has a real `LIMIT`, at which point a facet filters the ten rows on screen and calls it the answer. Enum/boolean columns of `ui.list` gained `?<field>=A,B` with an emitted whitelist, mirroring `?state=`.

3. **`groupBy` will not compile inside `$transaction([...])`.** Prisma cannot resolve `GetHavingFields` in the array form; every call fails with *"Type of property 'AND' circularly references itself"*. `/summary` uses the interactive `$transaction(async (tx) => …)` instead — same single snapshot, clean inference.

4. **The derivation had to be shared, not duplicated.** `gen/list-query.ts` now feeds the controller's `@Query()` set, the api client's params type and the hook signature from one place. Deriving it separately per emitter is how a client ends up sending a param the server never reads: unfiltered results, no error, and nothing type-checks across HTTP to catch it.

Also fixed in passing: `ui/chart.tsx` left the `charts` lib on 2026-08-03, but it lives under `components/ui/` so the **`ui`** lib's `**` kept redistributing it — `apps/web` deleted its copy and `ensureShared` restored one in every project, costing ~10 tsc errors each. The `ui` lib now excludes it.

## Limitations (deliberate, documented)

- **Sort is scalar-only.** `orderBy: { patient: { lastName: 'asc' } }` is expressible in Prisma but needs relation-aware whitelisting; deferred until a module asks. Relation columns render unsorted.
- **`q` is `contains`, not full-text.** No relevance ranking, no index assist on large tables. Fine at catalog-demo scale; the upgrade path is a MySQL `FULLTEXT` index behind the same param.
- **`/summary` issues N+2 queries** (one per enum field). Bounded by the def's field count, all inside one transaction.
- **Vocabulary ceiling is real.** A view needing something the six block types can't say uses the existing `custom` block seam. That escape hatch is the design's pressure valve — if it starts getting used routinely, the vocabulary is wrong and should grow.

## Rollout

1. Part 1 lands and is verified on its own — it fixes a correctness bug in all 14 generated apps and is worth shipping independently.
2. Part 2 pilots on **clinic** (front desk) and **delivery** (dispatch) — deliberately different shapes, to catch a vocabulary that only fits one.
3. Regenerate all 14 gen-projects.

## Verification

Per project, **sequentially — never concurrently** (gen-projects share one Prisma client, so two running at once verify nothing):

```
bun run module:gen <module> --check --root=gen-projects/<p>   # read the diff first
bun run module:gen <module> --root=gen-projects/<p>           # brings pagination.ts (emitted shared file)
bun run project:sync <p> --force                              # brings components/views/** (shared lib — gen does NOT)
bun --cwd gen-projects/<p>/api prisma:push && bun --cwd gen-projects/<p>/api prisma:seed
bunx tsc --noEmit                                             # in gen-projects/<p>/api and .../web
bun run module:doctor <module>
```

The `project:sync` step is not optional for existing projects: `gen` never calls `ensureShared`, so without it the regenerated view pages import `@/components/views/*` files that were never copied in, and web `tsc` fails.

Plus, on the two pilots, a manual pass against seeded data confirming: page 2 returns different rows than page 1; search finds a row seeded past position 100; a KPI tile's number equals the table's own count for the same filter; and a queue transition button moves a row and updates the tiles.

No new automated tests — per `CLAUDE.md`, behaviour is validated against real seeded data, not a suite.
