# Module platform roadmap — design

Approved direction 2026-08-03. The generator becomes an app platform: chassis
(WP-core analogue) + a catalog of instantly-installable vertical modules
(plugins) + per-project factory (sites). Superset claim: our modules are full
typed verticals — schema → API → workflows → role-aware UI → diagrams —
regenerable from def + JSON, not runtime plugins.

## Decisions (user-approved)

1. Commerce tiers are **three independent modules** (`store-lite`,
   `store-market`, `store-b2b`) — no def inheritance/composition machinery
   until maintaining separate defs actually hurts.
2. The two platform prerequisites — JSON-declared custom roles and real
   server-side ownership scoping — are greenlit and land **before tier 2**.
3. "Custom logic" = the existing seams story; made real by modules shipping
   working default implementations.
4. **Hybrid generation** (approved 2026-08-03): deterministic generator owns
   structure, an LLM owns meaning, the type system is the treaty. The LLM
   plugs in at three points — module authoring (def + JSON + defaults from a
   prompt), seam filling, and bespoke owned features — and NEVER edits a
   `[gen]` file (sha guard + tsc + doctor enforce the boundary). LLM output
   is always committed source (scaffold-once), never regenerated per
   install. Decision ladder for any request: JSON vocabulary → extend the
   vocabulary (third repeat) → seam → bespoke owned file.

## Gap analysis (from installing shop/factory/amazonstore for real)

A fresh install today gives working CRUD but: seams throw `unimplemented`
(shop's catalog crashed on `priceCentsLabel`; factory guards 500), seeds are
empty stubs, only 4/15 defs have workflow/views JSON, and there is no ERD
(the showcase reads a mock fixture). These four gaps define the roadmap.

## Phase A — admin diagrams in every generated app (small; first)

- Shared `web/src/components/erd/erd-diagram.tsx` (`shared: true`), lifted
  from the showcase ERD exactly as the workflow viewer lifted its canvas:
  table nodes (columns, PK/FK markers), crow's-foot relation edges, elk
  layout, theme-aware, inspector.
- Per module: generated `web/src/modules/<name>/<name>.erd.ts` const built
  from the normalized def — entities with columns (including the generated
  `state` column), relations (external relations rendered as ghost nodes) —
  plus an ADMIN-only route `/(app)/<name>/system/erd` and a "Data Model" nav
  item next to the workflow-diagram items.
- `system` joins the views validator's reserved route prefixes.

## Phase B — the Module Standard + platform upgrades

A module is **shippable** when: def + module JSON (workflows/ui/views) +
shipped seam defaults + shipped seed fixtures + diagrams + doctor green.

1. **Shipped defaults.** A module may ship `template/modules/<name>.defaults/`
   (seam implementations, seed fixtures). Install copies them as `[owned]`
   files; the scaffold emitter writes throw-stubs only when no shipped
   default exists. Owned semantics unchanged — projects override freely.
2. **JSON roles.** Top-level `"roles": ["VENDOR"]` in the module JSON →
   `defToManifest` emits the existing roles pin (Role enum member added on
   install, reverted on remove). Validator: declared roles are known — the
   unknown-role warning applies only to undeclared ones. Backend guards need
   no change (`@Roles` is string-based; the enum member makes it real).
3. **Ownership scoping (server-side).**
   - Views' `scope:"own"` becomes a real `?own=1` param on audited entities'
     generated list endpoints (`createdById = caller`), replacing the
     client-side-only filter.
   - The JSON gains per-role row scoping (a VENDOR sees only rows reachable
     through their vendor record) enforced in generated services — across
     EVERY surface at once: list, detail, create (owner stamped), update,
     delete, and workflow transitions. Half-done scoping is a security bug,
     not a UX bug; the phase's deep design pass is adversarial. Identity
     linkage from User to the scoping entity is the subtle piece; see
     docs/rbac-implementation-plan.md's extension seams.
   - **State filters go server-side too**: views' `filter.state` becomes a
     real query param on subject entities' list endpoints. The client-side
     limit-100 ceiling is acceptable for demos, silently wrong at
     marketplace scale.
4. **Role-removal safety.** Removing a module whose JSON declared a role
   must not orphan data: remove blocks (or prompts a migration) while any
   User row still holds that role — reverting the enum member under live
   rows breaks every read of the table.
5. **Doctor.** A `shippable` checklist section: JSON present, defaults
   present, seeds non-empty, diagrams, zero warnings.
6. **Hybrid layer.**
   - `modctl fill <module> [--root]` — the LLM step as a command: reads the
     seam contracts + typed ctx, writes the owned implementations and seed
     fixtures, gated on a tsc + doctor loop before acceptance (neighboring
     generated code is the style guide). Fill authors a module's shipped
     defaults at authoring time; installs stay deterministic.
   - `{ "type": "custom", "component": "<Name>" }` view block — the
     deterministic side scaffolds the page and slot; the component is an
     owned file (LLM- or hand-authored) consuming generated hooks/schemas.
   - An owned extensions convention (`web/src/modules/<name>/custom/`,
     `api/src/<name>/custom/`) the generator never writes into.
7. **`project:sync`.** Re-copy chassis + shared-lib files into an existing
   generated project (sha-guarded like [gen] writes, so hand-edited chassis
   files warn instead of clobbering). Today projects are snapshots — a
   chassis fix (e.g. the tw-animate scanner bug) reaches new projects only.

## Phase C — the commerce line (flagship; three modules)

**Framing (explicit):** all three tiers are the **seller/operations console**
of a Daraz/Alibaba-class business — staff, vendor, and buyer *back-office*
surfaces. The public storefront (anonymous browsing, buyer signup, cart,
checkout, payments, webhook/system actor) is a separate, large effort named
**Phase E (storefront) — possible, not planned**. Naming this prevents the
demo-expectation gap.

- **store-lite** — single-vendor store: curated amazonstore (catalog,
  fulfillment + moderation workflows, dashboard/catalog views) brought to
  the standard with shipped defaults. May ship before B completes. The old
  `ecommerce` def + config are **retired** when it lands (catalog hygiene).
- **store-market** — marketplace (Daraz-class): `Vendor` entity + `VENDOR`
  role, vendor onboarding workflow (APPLIED → VERIFIED → SUSPENDED),
  commission fields, vendor-scoped products/orders, vendor dashboard view
  variant. First consumer of B's roles + scoping.
- **store-b2b** — B2B trade (Alibaba-class): `BUYER`/`SUPPLIER` roles,
  RFQ → Quote → Order workflows, tiered/MOQ pricing entities,
  buyer/supplier view variants.

Tier defaults (seams/seeds) are authored via `modctl fill` — the tiers are
the first proof of the full hybrid loop: JSON → deterministic app →
LLM-filled meaning → frozen as a shippable module. The three defs share
Prisma model names and are never co-installed (one store per project).

## Phase D — breadth sweep (the catalog)

Bring remaining defs (uber, clinic, restaurant, realty, gym, school,
delivery, cloud, events, airbnb, todo) to the Module Standard. The catalog
is `modctl list` + per-module doc; a browsable in-app catalog page is a
possible later addition, deliberately not in scope now.

**Definition of done per module:** doctor `shippable` green AND one honest
browser pass (install → login both roles → exercise each workflow + view).
The instant-install promise transfers the QA burden to the catalog; a wide
but quietly-broken catalog is WordPress's plugin-quality disease, inherited.

## Order & ceilings

A → B → C → D; store-lite may run ahead of B. Known pressure points, revisit
when hit: one-workflow-per-subject (returns/disputes on Order at tier 3 may
force the `stateField` upgrade path), no timers/system actor (auto-cancel
unpaid orders; payment webhooks run as an interactive role), and
`emit/web.ts` (~2.4k lines) wants a per-concern file split before Phase C
piles on. Not in scope anywhere: def inheritance, runtime plugin loading,
app-wide cross-module ERD aggregation (per-module ERD only in A), in-app
catalog storefront page. Public storefront = Phase E, possible/unplanned.
