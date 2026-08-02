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
     through their vendor record) enforced in generated services. The exact
     declaration shape (identity linkage from User to the scoping entity,
     relation paths) gets its own deep design pass when this phase starts —
     it is the subtle piece; see docs/rbac-implementation-plan.md's
     extension seams.
4. **Doctor.** A `shippable` checklist section: JSON present, defaults
   present, seeds non-empty, diagrams, zero warnings.

## Phase C — the commerce line (flagship; three modules)

- **store-lite** — single-vendor store: curated amazonstore (catalog,
  fulfillment + moderation workflows, dashboard/catalog views) brought to
  the standard with shipped defaults. May ship before B completes.
- **store-market** — marketplace (Daraz-class): `Vendor` entity + `VENDOR`
  role, vendor onboarding workflow (APPLIED → VERIFIED → SUSPENDED),
  commission fields, vendor-scoped products/orders, vendor dashboard view
  variant. First consumer of B's roles + scoping.
- **store-b2b** — B2B trade (Alibaba-class): `BUYER`/`SUPPLIER` roles,
  RFQ → Quote → Order workflows, tiered/MOQ pricing entities,
  buyer/supplier view variants.

## Phase D — breadth sweep (the catalog)

Bring remaining defs (uber, clinic, restaurant, realty, gym, school,
delivery, cloud, events, airbnb, todo) to the Module Standard. The catalog
is `modctl list` + per-module doc; a browsable in-app catalog page is a
possible later addition, deliberately not in scope now.

## Order & ceilings

A → B → C → D; store-lite may run ahead of B. Not in scope anywhere: def
inheritance, runtime plugin loading, app-wide cross-module ERD aggregation
(per-module ERD only in A), in-app catalog storefront.
