# TIDEMARK — spec folder

**What it is.** TIDEMARK is a work, time and attendance workspace for product teams. It covers:
- work items in a hierarchy (Epic → Feature → Story → Task / Bug) with an explicit lifecycle, a board, a backlog, a pre-sprint pipeline, sprints and a timeline;
- daily attendance with a ledger of worked vs required hours, leave, adjustments and paid hours;
- time logged against items, never more than was attended, plus a daily progress ledger;
- dashboards (pulse, presence, workload, analytics, reports), notifications, an Ask page, AI-usage telemetry and admin tools.

It was written from a deep, **look-only** exploration of an existing internal app ("the reference app"): its front-end
and API code, its design docs, and a headless browser that blocked every write except sign-in. It is rebuilt here with a
**completely new design** (a calm professional workspace) and a model re-shaped for the CodeCraft generator.

**Status.** The spec, manifest, workflows and seed are written. The compiler generates the app (`gen-projects/tidemark`).
Nothing in `tools/modctl` was changed: what the kit and the compiler lack is listed in [elements.md](elements.md).

## How to read it

| File | What it holds |
|---|---|
| [SPEC.md](SPEC.md) | The product: personas, roles, glossary, module map, lifecycles, business and computation rules, notifications, non-goals, open questions |
| [modules/](modules/) | 14 files, one per module. Each covers every screen, field, column, filter, action, dialog, state, endpoint and rule of the reference app, its pain points, and the TIDEMARK section (what changes, which kit elements draw it, which gaps apply) |
| [data-model.md](data-model.md) | The 53 reference models re-modelled into 22 generator entities, with the reasons |
| [access.md](access.md) | Roles, role × page, role × action, scopes |
| [flows.md](flows.md) | End-to-end journeys (Mermaid) |
| [redesign.md](redesign.md) | The new visual language, information architecture, page patterns, and the fixes to the reference app's pain points |
| [elements.md](elements.md) | **The kit-gap list**: reused elements (A), variants (B), new elements (C, 29 entries) and compiler/runtime gaps (D) |
| [tidemark.manifest.json](tidemark.manifest.json), [workflows/](workflows/), [seed/](seed/) | The generator inputs |

## Running it

```bash
bun run app:check tidemark            # validate (writes nothing)
bun run app:create tidemark           # first time: generate, create tidemark_db, seed
bun run app:gen tidemark --seed       # after a spec change (stop the dev API first)
bun --cwd gen-projects/tidemark dev   # web http://localhost:4700 · API http://localhost:4701
```

Demo logins all use the password `tidemark123`:

| Who | Email | What they see |
|---|---|---|
| Admin | `admin@tidemark.dev` | Everything: plan, people & time, insights, admin |
| Engineer | `maya@tidemark.dev` | Home, my items, time, daily progress, Ask, board |
| QA | `omar@tidemark.dev` | The same as an engineer, with QA work on the board |

There are eight more employees (`kofi`, `lena`, `sofia`, `arjun`, `chen`, `noah`, `ayesha`, `tomas` @tidemark.dev).
`chen` is seeded **locked**, to show the attendance lock. New employees join at `/join` with the invite code
`tidemark-2026` (see elements.md D15 and D20).

## Route map: reference app → TIDEMARK

The module files describe the reference app's routes. TIDEMARK puts everything under `/app`, in five menu groups.

| Reference route(s) | TIDEMARK page | Path | Who |
|---|---|---|---|
| `/login`, `/change-password` | login, join | `/`, `/join` | everyone |
| `/home` | home | `/app` | everyone |
| `/my-items` | my-items | `/app/my-items` | employee |
| `/time-log` | time | `/app/time` | employee |
| `/progress` | progress | `/app/progress` | employee |
| `/ask`, `/ask/[id]` | ask, conversation | `/app/ask`, `/app/ask/[id]` | employee |
| bell panel | inbox | `/app/inbox` | everyone |
| `/settings` | settings | `/app/settings` | everyone |
| `/board` | board | `/app/board` | everyone |
| `/pipeline` | pipeline | `/app/pipeline` | admin |
| `/work-items`, `/work-items/[id]` | items, item, item-new | `/app/items`, `/app/items/[id]`, `/app/items/new` | everyone |
| `/backlog` | backlog | `/app/backlog` | everyone |
| `/projects` (sprints), `/sprint-planning`, `/sprint-log` | sprints, sprint | `/app/sprints`, `/app/sprints/[id]` | everyone (admin actions) |
| `/projects` (projects, team) | projects | `/app/projects` | admin |
| `/gantt` | timeline | `/app/timeline` | everyone |
| `/attendance` | attendance | `/app/attendance` | everyone (own rows for employees) |
| `/dashboard-v2`, `/dashboard`, `/summaries` | ledger (admin); "Your standing" in settings (employee) | `/app/ledger` | admin |
| `/leaves` | leave | `/app/leave` | admin |
| `/quality` | quality | `/app/quality` | everyone |
| `/presence` | presence | `/app/presence` | admin |
| `/calendar` | calendar | `/app/calendar` | everyone (admin edits) |
| `/pulse` | pulse | `/app/pulse` | admin |
| `/workload`, `/workload-v2`, `/work-distribution` | workload | `/app/workload` | admin |
| `/analytics` | analytics | `/app/analytics` | admin |
| `/reports` | reports | `/app/reports` | admin |
| `/employees`, `/employees/[id]` | employees, employee | `/app/employees`, `/app/employees/[id]` | admin |
| `/expertise` | expertise | `/app/expertise` | admin |
| `/payouts` | payouts, adjustments | `/app/payouts`, `/app/adjustments` | admin |
| `/workplace-lock` | lock | `/app/lock` | admin |
| `/claude-code` | ai-usage | `/app/ai-usage` | admin |
| `/work-item-import`, `/import`, `/plans` | import (gap notice) | `/app/import` | admin |
| `/deleted-items` | bin | `/app/bin` | admin |
| — (new) | flows (workflow diagrams), staff | `/app/flows`, `/app/staff` | admin |

Where a module file's TIDEMARK section proposes a different name (for example "Balances" for the merged ledger pages),
this table is what the manifest builds. The module text stays as the design intent.

## Conventions
- **Evidence markers:**
  - *observed*: seen in the look-only exploration;
  - *(from code)*: read from the reference app's source or design docs;
  - *(inferred)*: what an action would do, because nothing was submitted.
- **No real data.** The reference app holds a real organisation's records, so this folder only describes formats. Every
  person, project, number and sentence in the seed is invented. The reference app's brand is never named.

## Sources
The exploration ran on 29 Oct 2026:
- **Code:** the reference app's `apps/web` and `apps/api` (53 Prisma models, about 30 API modules), its 78 design docs, and its navigation doc.
- **Browser:** a headless browser signed in as an admin. It rendered all 43 routes and opened 37 sets of menus, dialogs and tabs. The guard aborted the only 3 write attempts (a lock-settings switch, a progress confirm and an assistant message).

Screenshots and page captures hold real data, so they stay in the session scratchpad and are not in the repo.
