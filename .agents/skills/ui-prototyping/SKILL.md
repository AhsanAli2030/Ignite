---
name: ui-prototyping
description: Use when a spec with module breakdown and Prisma models exists and a UI-bearing module needs user-approved screens before implementation planning or backend work starts
---

# UI Prototyping

## Overview

Build a module's real frontend with mock data so the user previews, iterates, and approves the UI before implementation. The prototype IS the frontend implementation minus real data — approval swaps the data seam, never rewrites UI.

## When to Use

- A spec exists (docs/superpowers/specs/) with module breakdown + draft Prisma models → prototype each UI-bearing module before its writing-plans run
- First invocation in a project = "module 0": app shell only (layout, nav, sidebar)

**When NOT to use:**
- Module has no UI → skip to superpowers:writing-plans
- No spec, no module requirements, or no Prisma models → STOP. Return to superpowers:brainstorming. Do not invent a schema.

## Hard Gate

Missing module requirements OR Prisma models in the spec → refuse to proceed. Name what is missing and that superpowers:brainstorming produces it.

**No exceptions:**
- Not under time pressure ("just need something previewable today")
- Not when told to "assume a reasonable schema" — invented models make the fixtures, and therefore the UI Contract, a fiction the real API was never designed to satisfy; approval would freeze that fiction
- Distinguish scope: the module's models missing entirely → refuse. A small gap inside existing models (one screen needs a field/model the spec lacks) → mock it and record it as an open question in the spec

## Process

1. Read the module's requirements + Prisma models from the spec.
2. Derive mocks in `src/lib/mock/<module>/`:
   - `schemas.ts` — zod schemas mirroring the Prisma models
   - `fixtures.ts` — 10–20 realistic records per entity (real-looking names, dates, states — never "foo"/"test1"/lorem)
3. Mock API in `src/app/api/mock/<module>/`: route handlers serving the fixtures (GET list/detail; POST/PATCH/DELETE mutate in-memory fixtures and return success).
4. Build pages at their REAL routes (e.g. `src/app/(dashboard)/<module>/…`), composed from the template's libraries: `components/ui` (shadcn), data-table, forms, field-registry. tanstack-query hooks fetch from `/api/mock/<module>` — hooks never import fixtures directly. Use the frontend-design skill for visual choices. Use agent-browser skill if you want to view the UI built to verify. We want to make sure that UI is responsive always.
5. Self-check before showing the user: lint passes; every screen renders without console errors (agent-browser).
6. Give the user the dev URL with one line per screen. Iterate on feedback until the user explicitly approves.
7. On approval: append the UI Contract to the spec, commit, hand off to superpowers:writing-plans.

## UI Contract (appended to the spec on approval)

```markdown
## UI Contract: <module>
UI approved: <YYYY-MM-DD>

| Screen | Route | Key components |
|--------|-------|----------------|

### Data contracts
Per screen: zod schema consumed + endpoint the real API must satisfy
(method, path, params, response shape).
```

## Red Flags — STOP

- Building NestJS endpoints, Prisma migrations, or auth "while I'm at it" — prototyping ends at the mock seam
- Jumping to backend implementation right after approval — approval hands off to superpowers:writing-plans, nothing else
- Standalone HTML files or a /prototype route group — pages live at real routes
- Hooks importing fixtures directly ("nothing to tear down later") — data flows through the mock route handlers
- Skipping loading/error states as "pointless before the API exists" — the mock-API seam exists to exercise them
- Skipping the render self-check before showing the user
- Treating silence as approval — approval is the user explicitly saying so
