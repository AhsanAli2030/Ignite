# PRD — Schema Atlas (ERD Viewer)

**Status:** Draft v0.1 · **Owner:** Ahmad Hassan Chaudhry · **Date:** 24 Jul 2026

---

## 1. Problem

The platform schema spans multiple bounded contexts with separate databases per module. There is no single place to see what tables a module owns, how they relate, or where a relationship crosses a module boundary. New engineers reverse-engineer this from migrations; architecture reviews happen against stale hand-drawn diagrams.

We need a read-only, always-current ERD viewer where the diagram is generated from the schema rather than maintained by hand.

## 2. Goals

- Browse the schema **one module at a time**, or all modules at once.
- **Zero table overlap**, guaranteed by layout — never by manual cleanup.
- Three **levels of detail**, switchable without losing viewport position.
- Zoom, pan, fit-to-view as first-class controls.
- Diagram regenerates from schema metadata; no diagram file to maintain.

## 3. Non-goals (v1)

- Schema editing, DDL generation, or migration authoring.
- Live query execution or data preview.
- Multi-user collaborative editing / comments.
- Reverse-ERD (drawing a diagram to produce DDL).

## 4. Users

| User | Primary need |
|---|---|
| Engineer joining a module | "What tables do I own and what do they touch?" |
| Architect / reviewer | Cross-module coupling, boundary violations |
| Product / clinical stakeholder | Table-name-only view to follow a data-flow discussion |
| Integration engineer | Which tables carry keys shared across contexts |

---

## 5. Layout & Information Architecture

```
┌──────────────┬────────────────────────────────────────────────┐
│  MODULES     │  toolbar: detail level · search · zoom · fit   │
│              ├────────────────────────────────────────────────┤
│ ▸ All (312)  │                                                │
│ ▸ Patients   │              ERD CANVAS                        │
│ ▸ Devices    │        (pan / zoom / select)                   │
│ ▸ Vitals     │                                                │
│ ▸ Billing    │                                    ┌─────────┐ │
│ ▸ Docs       │                                    │ minimap │ │
│              │                                    └─────────┘ │
├──────────────┴────────────────────────────────────────────────┤
│ inspector (slide-over, on table select)                       │
└───────────────────────────────────────────────────────────────┘
```

- **Left rail (280px, collapsible):** module list with table counts, a search box that filters modules *and* tables, and an "All modules" entry at top.
- **Canvas:** fills remaining space. Toolbar floats top-right, minimap bottom-right.
- **Inspector:** slide-over panel from the right on table select — full column list, indexes, inbound/outbound FKs, each FK clickable to navigate.

---

## 6. Functional Requirements

### 6.1 Module navigation

| ID | Requirement |
|---|---|
| FR-1.1 | Left rail lists all modules, alphabetically, with owned-table count. |
| FR-1.2 | Selecting a module renders only that module's tables. |
| FR-1.3 | "All modules" renders the full schema, with tables grouped into labelled, colour-tinted container regions per module. |
| FR-1.4 | In single-module view, a table in another module referenced by an FK renders as a **ghost node** — dashed border, module name shown, name-only regardless of detail level. Clicking a ghost node switches to that module and focuses the table. |
| FR-1.5 | Module selection is reflected in the URL (`/erd/:moduleId?detail=keys`) so views are shareable. |

### 6.2 Detail levels

| ID | Requirement |
|---|---|
| FR-2.1 | Three levels, as a segmented control: **Compact** (table name only) · **Keys** (name + PK + FK columns) · **Full** (name + all columns with type, nullability, key badges). |
| FR-2.2 | Changing level re-runs layout but **preserves the viewport centre point and zoom**; the diagram must not jump. |
| FR-2.3 | Level is per-view state, persisted in URL and local storage. |
| FR-2.4 | Level can be overridden per table — pin a single table to Full while the rest stay Compact. |

### 6.3 Auto-positioning (the core requirement)

| ID | Requirement |
|---|---|
| FR-3.1 | Table positions are computed automatically. No table bounding box may intersect another's, at any detail level. |
| FR-3.2 | Minimum gutter between adjacent tables: 60px horizontal, 40px vertical. |
| FR-3.3 | Layout is **deterministic** — same schema + same detail level always yields the same positions. |
| FR-3.4 | Edge crossings are minimised; edges route orthogonally and do not pass through table bodies. |
| FR-3.5 | Disconnected tables (no FKs) are packed into a compact grid at the edge of the canvas rather than scattered. |
| FR-3.6 | A user may drag a table; that table becomes **pinned**. Subsequent re-layouts treat pinned nodes as fixed obstacles and route the rest around them. "Reset layout" clears all pins. |
| FR-3.7 | Layout runs off the main thread. The canvas shows a skeleton state, never a frozen UI. |

See §8 for the algorithm specification.

### 6.4 Zoom & navigation

| ID | Requirement |
|---|---|
| FR-4.1 | Pan: drag on empty canvas, or two-finger scroll. |
| FR-4.2 | Zoom: `Ctrl/⌘ + scroll`, pinch, and toolbar `+` / `−`. Range 10%–250%. |
| FR-4.3 | **Fit to view** — frames all visible nodes with 48px padding. Keyboard: `F` or `⇧1`. |
| FR-4.4 | **Zoom to 100%** (`⇧0`) and **zoom to selection** (`⇧2`). |
| FR-4.5 | Minimap shows full extent with a viewport rectangle; click/drag to jump. Toggleable. |
| FR-4.6 | Below 40% zoom, all tables render name-only regardless of detail setting (level-of-detail degradation) to keep text legible and frame rate high. |
| FR-4.7 | Fit-to-view runs automatically on module switch and on first load. |

### 6.5 Relationships

| ID | Requirement |
|---|---|
| FR-5.1 | Every FK constraint renders as an edge, drawn from the FK column row to the referenced PK column row when the detail level exposes those rows; otherwise table-edge to table-edge. |
| FR-5.2 | Crow's-foot notation. Cardinality inferred: FK column carrying a unique index → 1:1, otherwise 1:N. Nullable FK renders the optional (circle) marker. |
| FR-5.3 | Composite FKs render as a single edge labelled with the column tuple. |
| FR-5.4 | Self-referencing FKs render as a loop on the table's right edge. |
| FR-5.5 | Cross-module edges are visually distinct (accent colour + dashed) in the all-modules view. |
| FR-5.6 | Hovering a table dims unrelated tables and edges to ~20% opacity; its direct neighbours stay full opacity. |

### 6.6 Search & selection

| ID | Requirement |
|---|---|
| FR-6.1 | Global search (`⌘K`) over table names, column names, and module names. |
| FR-6.2 | Selecting a search result pans and zooms to that table and opens the inspector. |
| FR-6.3 | Multi-select via `⇧`-click or marquee drag; "zoom to selection" frames the set. |
| FR-6.4 | Selecting a table highlights its full relationship path one hop out; a toggle extends this to *n* hops. |

### 6.7 Export

| ID | Requirement |
|---|---|
| FR-7.1 | Export current view as SVG and PNG (2× scale), respecting current detail level and module filter. |
| FR-7.2 | Copy a deep link to the current view (module + detail + viewport). |
| FR-7.3 | *(Stretch)* Export the current module as Mermaid `erDiagram` source. |

---

## 7. Data Contract

The UI is decoupled from the source of truth by a single schema document. Any ingestion path — `information_schema` introspection, migration parsing, ORM entity reflection — produces this shape.

```jsonc
{
  "schemaVersion": "1.0",
  "generatedAt": "2026-07-24T09:00:00Z",
  "schemaHash": "sha256:…",           // drives layout cache invalidation
  "modules": [
    { "id": "patients", "name": "Patients", "color": "#2DD4BF", "description": "…" }
  ],
  "tables": [
    {
      "id": "patients.patient",
      "name": "patient",
      "moduleId": "patients",
      "comment": "Master patient record",
      "rowCountEstimate": 184320,
      "columns": [
        { "name": "id",         "type": "BIGINT",   "nullable": false, "isPrimaryKey": true },
        { "name": "mrn",        "type": "VARCHAR(64)", "nullable": false, "isUnique": true },
        { "name": "org_id",     "type": "BIGINT",   "nullable": false, "isForeignKey": true }
      ],
      "indexes": [ { "name": "ux_patient_mrn", "columns": ["mrn"], "unique": true } ]
    }
  ],
  "relationships": [
    {
      "id": "fk_patient_org",
      "fromTable": "patients.patient",
      "fromColumns": ["org_id"],
      "toTable": "orgs.organization",
      "toColumns": ["id"],
      "onDelete": "RESTRICT",
      "crossModule": true
    }
  ]
}
```

**Module assignment.** Tables map to modules by explicit config (a `module → table-prefix / schema-name / allowlist` mapping file) rather than heuristics. Unmapped tables land in a synthetic `Unassigned` module so nothing silently disappears.

**Refresh.** The document is generated by a job and served from cache; the UI shows `generatedAt` in the toolbar with a manual refresh action. No live DB connection from the browser.

---

## 8. Layout Algorithm Specification

### 8.1 Node sizing (deterministic, pre-layout)

Sizes must be computed *before* layout, from the detail level — never measured from the DOM after render.

| Level | Height | Width |
|---|---|---|
| Compact | 44px | `clamp(160, 24 + textWidth(name), 320)` |
| Keys | `40 + 26 × (pkCount + fkCount)` | `clamp(200, widest key row, 360)` |
| Full | `40 + 26 × columnCount`, capped at 560px with internal scroll | `clamp(220, widest column row, 420)` |

Text width via a canvas `measureText` cache keyed by `(text, font)`.

### 8.2 Engine

**ELK.js, `layered` algorithm**, run in a Web Worker.

```js
{
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.spacing.nodeNode": 60,
  "elk.layered.spacing.nodeNodeBetweenLayers": 120,
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
  "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
  "elk.separateConnectedComponents": true,
  "elk.spacing.componentComponent": 100
}
```

Layered (Sugiyama) is chosen over force-directed because it is deterministic, produces stable rank structure for FK hierarchies, and guarantees non-overlap by construction. Force-directed layouts need collision forces and still settle differently run to run — which breaks FR-3.3.

For the **all-modules** view, use ELK hierarchical nodes: one container per module, layered inside, layered between. This yields module clustering for free.

### 8.3 Determinism

Sort tables and relationships by ID before handing them to ELK. ELK's output is a pure function of input order + options, so a stable sort gives a stable diagram.

### 8.4 Overlap assertion (belt and braces)

FR-3.1 is a hard guarantee, so verify rather than assume. Post-layout, run a sweep-line AABB intersection check (O(n log n)). In development this throws; in production it triggers a separation pass — repeatedly translate the offending pair apart along the minimum-translation vector until clear, capped at 20 iterations. Log every occurrence with the schema hash so real failures surface.

### 8.5 Pinned nodes

When any node is pinned, switch to `elk.layered.nodePlacement.strategy: INTERACTIVE` with `elk.layered.cycleBreaking.strategy: INTERACTIVE`, and seed pinned nodes with their fixed coordinates plus `elk.position`.

### 8.6 Caching

Cache the layout result keyed by `(schemaHash, moduleId, detailLevel, pinnedSetHash)` in IndexedDB. Module switching and detail toggling should be instant on repeat visits.

### 8.7 Disconnected tables

ELK's component separation handles these, but the default packing leaves gaps. Post-process: extract components with a single node and no edges, then bin-pack them into a right-hand grid column sized to the tallest connected component.

---

## 9. Visual Design

Follow the established dark design system.

| Token | Value | Use |
|---|---|---|
| `BG_MAIN` | `#04060C` | Canvas background |
| `SURFACE` | `#0B1220` | Table body, rail |
| `BORDER` | `#1E293B` | Table border, grid dots |
| `TEAL` | `#2DD4BF` | Primary accent, PK badge, selection |
| `SKY` | `#38BDF8` | FK badge, hover state |
| `INDIGO` | `#6366F1` | Cross-module edges, module tint |
| `TEXT` / `MUTED` | `#E2E8F0` / `#64748B` | Column names / types |

- **Type:** Syne for the rail and module labels, Figtree for UI chrome, **JetBrains Mono for all table and column names** — this matters for scan-ability of identifiers.
- Table header carries a 3px top border in its module colour; that single cue makes module membership readable in the all-modules view without a legend lookup.
- Canvas uses a subtle dot grid at 24px that fades out below 50% zoom.
- PK badge: filled teal key glyph. FK badge: outlined sky glyph. Nullable columns render their type in muted italic.

---

## 10. Technical Approach

| Concern | Choice | Rationale |
|---|---|---|
| Canvas | **React Flow (@xyflow/react)** | Pan/zoom, minimap, edge routing, node virtualisation, selection out of the box. |
| Layout | **elkjs** in a Web Worker | Deterministic layered layout; see §8. |
| Rendering | SVG nodes ≤ 150 tables; consider canvas node renderer beyond that | SVG keeps text crisp and export trivial. |
| State | URL as source of truth for view state; Zustand for interaction state | Shareable links (FR-1.5) fall out naturally. |
| Ingestion | Backend job → `information_schema` query → schema JSON → object storage | Keeps DB credentials server-side; browser only sees metadata. |

**No PHI is involved** — the artefact is schema metadata only: table names, column names, types, constraints. Explicitly exclude row samples and any `rowCountEstimate` from exports if table names alone could be considered sensitive in a customer-facing context.

---

## 11. Performance Targets

| Scenario | Target |
|---|---|
| Single module (≤ 40 tables), cold layout | < 400ms |
| All modules (300 tables / 600 FKs), cold layout | < 2.5s, non-blocking, skeleton shown |
| Cached layout load | < 150ms |
| Pan / zoom | 60fps at ≤ 150 visible nodes |
| Detail-level switch (cached) | < 200ms |

---

## 12. Edge Cases

- **Table with 80+ columns** — Full view caps node height at 560px with an internal scroll region and a "…42 more" affordance.
- **Hub table with 30+ inbound FKs** — layered layout will make it very tall in rank; provide a "collapse relationships" toggle that hides edges to leaf tables.
- **No FKs declared at all** (application-level referential integrity) — falls back to the disconnected-grid packing, which is a legitimate and honest view. Offer an optional inferred-relationship mode based on naming convention (`<table>_id`), clearly marked as inferred with dotted edges.
- **Circular FK chains** — ELK's cycle breaker handles; the reversed edge renders with a subtle direction marker.
- **Module with one table** — skip layout, centre it.
- **Schema document fails to load or is stale > 7 days** — banner, not a blank canvas.

---

## 13. Phasing

**MVP (v1)** — FR-1.1/1.2/1.4, FR-2.1/2.2, all of FR-3 except pinning, FR-4.1–4.4, FR-5.1/5.2/5.4, FR-6.1/6.2. Single-module views plus all-modules, three detail levels, deterministic non-overlapping layout, zoom + fit.

**v1.1** — Minimap, pinning and manual override, inspector panel, hover dimming, SVG/PNG export.

**v1.2** — Cross-module coupling report, inferred relationships, Mermaid export, module container regions with drag-to-reorder.

---

## 14. Open Questions

1. **Source of module→table mapping** — does a canonical mapping already exist in the codebase (module folders, schema prefixes), or does this config need to be authored from scratch?
2. **Databases per module** — with separate databases per bounded context, are cross-module FKs actually declared as constraints, or are they logical only? If logical, inferred relationships (§12) move from optional to core.
3. **Deployment target** — a module inside the existing internal ops portal, or a standalone tool? Affects auth, shell, and nav.
4. **Refresh cadence** — nightly job, per-deploy hook, or on-demand?
5. **Audience breadth** — if non-engineers are a real audience, Compact view needs table *labels* (human-readable names) rather than raw identifiers, which requires a description layer in the schema document.

---

## 15. Success Criteria

- A new engineer can answer "what tables does my module own and what does it touch" in under 60 seconds, unassisted.
- Zero manual repositioning required to get a readable diagram for any module.
- The diagram is never wrong, because it is never hand-maintained — regenerated within one cycle of any migration.
