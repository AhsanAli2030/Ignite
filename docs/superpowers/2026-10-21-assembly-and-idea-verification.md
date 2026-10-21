# Assembling apps and generating modules from ideas: verification

**Date:** 2026-10-21
**Branch:** `ahsan/2026-10-21-workflow-codegen`, created from `feature/workflow-codegen` at `b8671a4` with nothing committed. It carries the same 3 uncommitted generator fixes as the [edge-case report](2026-10-20-generator-edge-case-report.md).
**Scope:** report only. No generator code was changed. Finding numbers continue from that report (F-47 onwards); F-01 to F-46 are referenced, not repeated.
**Harness:** `tools/modctl/test/edge/` (untracked). New today: `assembly/` (pair matrix, app assembly, change loop) and `report/ideas.ts`.

The two questions:

1. **Assembling an app from ready-made modules.** Pick catalog modules, run `project:create`, and get a working app. Does it work, which combinations fail, and how fast is it?
2. **A new module from an idea.** Starting from a one-line idea, an agent writes the module definition, the generator builds it, and it is tested. Does the result work, how long does it take, and what gets in the way?

---

## 1. Summary

**Assembling an app from ready-made modules works, and fast, when the modules are compatible.**
- **Fast:** 3–4 modules become a project in 18–20 s, which starts in about 15 s.
- **Correct:** every seeded account logs in, roles and seed data stay separate between modules, and no new kind of failure came from combining them.
- **Extensible:** adding a module to a finished app took 7 s.
- **165 of 210 pairs of catalog modules can share an app.** The other 45 fail for exactly three reasons:
  - 7 pairs reuse a model name;
  - attendance breaks every generated module (19 pairs);
  - workforce can't run without attendance (19 pairs).
- **Root cause of the last two:** the catalog's attendance is three changes behind the copy in the main app (F-48).
- **Nothing warns before a bad combination.** The project is left half-installed and **won't start at all** (§2.3).

**A new module from a one-line idea works.**
- **Authoring:** an agent turned each of 5 ideas into a module in 15–21 minutes. Each took 228–554 lines of definition and 483–681 lines of hand-written seed and logic, and generated 53–62 files.
- **First build:** all 5 compiled, pushed and seeded first time. One first draft (petsalon) would not have, but its agent caught that itself.
- **Full tests:** 221 of 1,364 checks failed, and none traced back to the agents' definitions. 178 are known generator bugs, mostly the form and list bugs every catalog module has; helpdesk's include two security findings, F-04 and F-43. 30 are the modules' own business rules correctly refusing generic test data. 13 are test artifacts.
- **Combining:** the new modules work with the catalog, except where carrental and purchasing reuse catalog model names.
- **Gaps:** the agents had to design around known bugs, and hand-write what the format can't express: create/update validation, public pages, server-owned fields (§3.3).

**How rapid?** About 3 minutes of machine time from a finished definition to a tested, running app: a 20 s compile check, then a 1.5 to 2.5 minute automated test that creates and starts the project itself. A change to a running module takes about 4 s. Writing the definition dominates (about 17 minutes), mostly because there is no authoring reference. The two fastest checks exist only in the untracked test harness, and the documented change loop is missing a step (F-56).

**New findings** (§5):

| ID | Severity | Finding |
|---|---|---|
| F-47 | **Critical** | Anonymous visitors can list and read unpublished journal submissions. `ui.public` ignores workflow state. |
| F-48 | High | The catalog's attendance is older than the main app's copy, so attendance and workforce fail in every new project. |
| F-50 | Medium | An English `labels` rule is never called; `fill` asks for a function nothing uses. |
| F-51 | Medium | Workflow effects get the row as it was before the transition's stamps. |
| F-52 | Medium | There is no authoring reference. The docs point to a README that describes only hand-written modules, and the compatibility list is incomplete. |
| F-56 | Medium | The documented "edit → gen → restart" loop leaves out `db push`, and following it breaks the module with 500s. |
| F-49, F-53, F-54, F-55, F-57 | Low | Misleading sync plan; `fill`'s signatures and default root; a false validation warning; small CLI inconsistencies; `bun.lock` churn from projects. |

Also: the clinic seed hits the known deadlock (F-46). A test bug inflated yesterday's F-06 count by 5; the correction is in that report's §7.

**Most useful next steps, in order:**
1. Fix **F-47**: let `ui.public` name its public states. Shipped journal leaks unpublished work today.
2. Fix **F-48**: copy attendance back from `apps/` and drop `pagination.ts` from its manifest. That unblocks all 38 attendance and workforce pairs, including the HR combination.
3. Add a **collision pre-flight** to `project:create` (F-17), using the check in §2.2, so a bad combination is refused before anything is written.
4. Promote the harness's **20-second quick check and 2-minute full test** to `module:check` and `module:test`. Make `module:gen` push the schema (F-56).
5. Write the **authoring reference** (F-52), and fix the form bugs that show up in every module (F-05, F-06, F-07, F-08, F-11, F-22).

---

## 2. Assembling an app from ready-made modules

### 2.1 How it works

```bash
bun run project:create shop --modules=amazonstore,storemarket   # gen-projects/shop, its own DB and ports
bun --cwd gen-projects/shop dev                                 # web :3200 · api :3201
bun run module:install events --root=gen-projects/shop          # add a module later
bun run module:remove  events --root=gen-projects/shop --dry    # plan a removal
bun run project:sync shop --dry                                 # pull chassis fixes from apps/
```

`project:create` copies `apps/`, strips its modules, runs one `bun install`, then installs each listed module in order. Each install generates the module's files and wiring, then runs `prisma generate → db push → seed`. The seed re-runs every installed module's seed each time.

### 2.2 Which modules can be combined

Every pair of the 21 catalog modules was installed into one project the way `project:create` does it, in a scratch copy:
- install A, then `prisma generate`, `db push` and seed;
- the same for B;
- then `tsc` for the API, the seeds and the web app.

Pairs that include a hand-written module (attendance, chat) ran in both orders. Each module also ran alone as a baseline: 270 runs, with a median of 19 s and a 90th percentile of 25 s.

**Result: 165 of 210 pairs (79%) work together.** The other 45 fail for three reasons and no others:

| Reason | Pairs | What happens |
|---|--:|---|
| **Same model name.** Prisma refuses the second schema: *"The model "X" cannot be defined because a model with that name already exists"* | 7 | airbnb + gym (`Booking`), airbnb + journal (`Review`), airbnb + realty (`Property`), amazonstore + ecommerce (`Category`), clinic + cloud (`Invoice`), delivery + restaurant (`OrderFlowTransition`, two workflows both named `orderFlow`), delivery + storemarket (`Vendor`) |
| **attendance with any generated module** (F-45, F-48) | 19 | Either attendance overwrites the generator's `pagination.ts`, or the generator skips it as "hand-edited". Either way, the API fails `tsc` with 4 to 52 errors depending on the other module (`TS2724 … no exported member named 'paginated'`), in both install orders. |
| **workforce without attendance** | 19 | Install crashes on `pin target not found` (F-26). With attendance installed first, its seed fails instead: *"Unknown argument `shiftId`"* (F-48). |

- **Everything else works.** Every other pair passed `prisma validate`, `generate` and `db push`, both seeds, and 0 `tsc` errors in the API, the seeds and the web app. That includes amazonstore + storemarket: only amazonstore has a public storefront (storemarket's "storefront" is an in-app page).
- **Seeds behave.**
  - `project:create` re-runs every installed module's seed after each install. In none of the 270 runs did an earlier module's rows grow when its seed re-ran.
  - 2 pairs (clinic + gym, clinic + uber) failed first time on the known seed deadlock (F-46: P2034 in `seedClinic`) and passed on a re-run.
- **Modules don't overwrite each other's files**, except attendance overwriting `api/src/common/pagination.ts` (all 19 attendance pairs).
- **Nothing warns you first.** `project:create` installs the modules in order and stops at the first failure. The project is left half-built (F-17). `module:list` and `module:doctor` don't mention conflicts. `information.md` §8 lists 6 of the 7 name collisions, missing restaurant + delivery.

The full grid is in the appendix.

### 2.3 Real apps, built with the real CLI

Five apps were built the way a user would build them: `project:create` timed phase by phase, then `tsc` and `dev`. Then every account the seeds create tried to log in, and each module's rows were compared with the same module installed alone. Roles declared by one module were sent against every other module's list routes. Last came the light browser pass: for ADMIN and each module role, every page in its sidebar, sortable headers, and opening and cancelling the create dialog. Three apps combine modules never tested together before: campus and commerce mix yesterday's three catalog groups, and office adds helpdesk, written today from an idea. Two are known-bad combinations, to show what a user is left with.

| App | Modules | `project:create` | `tsc` api / seed / web | Start (API · login page) | Seeded accounts | Browser checks failed |
|---|---|---|---|---|---|---|
| campus | school, library, journal, events, then todo added later | ✓ 19.1 s | 0 / 0 / 0 | 9.1 s · 13.5 s | 6 of 6 log in (ADMIN, USER, LIBRARIAN, MEMBER) | 82 of 253, all known |
| commerce | amazonstore, storemarket, storeb2b | ✓ 17.6 s | 0 / 0 / 0 | 11.1 s · 15.7 s | 7 of 7 (ADMIN, USER, VENDOR, BUYER, SUPPLIER) | 90 of 227, all known |
| office | **helpdesk (new)**, todo, events | ✓ 19.7 s | 0 / 0 / 0 | 12.3 s · 18.2 s | 7 of 7 (ADMIN, USER, AGENT, EMPLOYEE) | 37 of 133, all known |
| hospitality | restaurant, delivery | ✗ exit 1 after 10.5 s | 203 / 58 / 0 | **does not start** | — | — |
| hr | attendance, workforce, todo | ✗ exit 1 after 6.2 s | 8 / 1 / 0 | **does not start** | — | — |

"All known" means every failed browser check is F-11 (sorting a link or state column returns 400), F-22 (facet filters missing) or F-38 (a block the role may not load), plus 4 page visits lost to the known Chrome exits.

**The three good apps:**
- **Nothing broke from combining modules.** No new failure type appeared.
- **Roles stay apart.** 373 requests sent a role from one module to another module's list routes, and all were refused with 403 (156 in campus, 195 in commerce, 22 in office).
- **Seeds stay apart.** Every module's rows matched the same module installed alone; nothing was duplicated.
- **Every seeded account logs in.** The passwords are scattered across seed files (`librarian123`, `member123`, `vendor123`, `trade123`, `agent123`, …) and documented nowhere.
- **Some roles have no demo account.** journal's EDITOR, AUTHOR and REVIEWER can only be tried after creating users by hand. amazonstore's CUSTOMER has none either, but shoppers can register in the shop.
- **F-47 was found here:** the campus app's public journal lists unpublished articles.

**The two bad apps:**
- **The user ends up with a project that won't start, including the modules that did install.**
- **hospitality:**
  - `project:create` installs restaurant, writes all of delivery's files and pins, then stops at `prisma generate` (`OrderFlowTransition` exists twice).
  - The project's `dev` script runs `prisma generate` first, so it fails before anything starts, and restaurant is unusable too.
- **hr:** attendance and workforce install, then workforce's seed throws *"Unknown argument `shiftId`"* (F-48), and todo is never installed. The API doesn't compile (8 errors, F-45).
- **Recovery:** the tested way back is to delete the project folder by hand and create it again. Its `bun.lock` entries go at the next `bun install`, and its database stays (F-57). Removing the bad module with `module:remove … --root` runs `prisma db push --accept-data-loss`. It was not tried, because the harness never passes data-loss flags.

### 2.4 Changing an assembled app

- **Adding a module later works.**
  - `module:install todo --root=gen-projects/edge-asm-campus` took 6.8 s: 0.1 s for files and pins, 6.2 s for Prisma `generate`, `push` and seed.
  - `tsc` stayed at 0 / 0 / 0, and the app restarted in 12 s. Every earlier module's list still answered ADMIN with 200, and no earlier module's rows changed.
  - todo's pages passed the light browser pass, apart from known findings.
- **Planning a removal is accurate.**
  - `module:remove todo --dry --root=…` lists only todo's own files and pins.
  - It keeps every shared library another module still uses.
  - It misreports where its `db push` will run (F-55).
- **Syncing chassis fixes:** `project:sync <p> --dry` on a brand-new project lists two shared UI files as changes, which is misleading but harmless (F-49).
- **Changing a module's definition in a running app (`assembly/loop.ts`, one-entity module):**
  - Following `information.md` §9's everyday loop exactly breaks the module. The loop is "edit the def → `module:gen` → restart the API": an optional `note` field was added, `module:gen --root` ran (0.3 s), and the app restarted (3 s). After that the module's list and create both returned **500** *"The column `LoopItem.note` does not exist in the current database."*
  - The regenerated client expects a column that nothing created. `bun run prisma:push` in the project's `api/` fixes it in 0.6 s, with no restart (F-56).
  - The complete loop is gen 0.3 s, push 0.6 s, restart 3 s: **about 4 s per change**.
  - Changes that need existing data migrated still have no path (F-18), for example a required field on a populated table or a type change.

---

## 3. A new module from an idea

### 3.1 Method

Five agents worked in parallel. Each received a one-line idea, in the words a user might use, and these instructions:
- write the module the way a developer on this repo would;
- use only the repo's docs, the generator's types and the existing modules as examples;
- validate with the repo's own read-only commands: `module:doctor`, `module:gen --check` and `fill`;
- don't install anything, run Prisma, start servers or touch the generator.

Their output then went through the same tests as yesterday's fixtures:
1. a **quick check**: generate, Prisma, `db push`, seed and `tsc` in a scratch copy;
2. a **full test**: `project:create`, then `tsc`, boot, API smoke and browser smoke.

| Idea, as given | Module | What the agent built |
|---|---|---|
| "An IT helpdesk: employees raise tickets, agents pick them up and resolve them; employees only see their own; priority and an SLA due time; a queue of what's urgent." | `helpdesk` | Requester, SupportAgent, SlaPolicy, Ticket. One 6-state / 9-transition workflow. Roles AGENT and EMPLOYEE, with EMPLOYEE scoped to its own tickets. A computed SLA deadline, a desk page and a my-tickets page. |
| "A car rental company: fleet with photos and daily rates, customers, rentals reserved → picked up → returned (or cancelled); total = days × rate; available cars on a public page." | `carrental` | Car, Customer, Rental. One workflow. Computed days, rate, total and reference. A public car list with a hand-written public `/cars` page and endpoint. |
| "A pet grooming salon: owners and pets, a service menu with prices and durations, appointments a groomer checks in and completes; groomers see only their own." | `petsalon` | PetOwner, Pet, GroomingService, Groomer, GroomingAppointment. One workflow. Role GROOMER, scoped to its own appointments. A computed end time and price, plus double-booking checks. |
| "Purchasing for a small warehouse: suppliers, stock items with a reorder level, purchase orders with lines draft → submitted → approved → received; stock goes up on receipt; highlight low stock." | `purchasing` | Supplier, StockItem, PurchaseOrder, PurchaseOrderLine (nested lines). One workflow whose receive effect raises stock. Computed totals, PO numbers and stock status, plus a low-stock label. |
| "A donation tracker: campaigns with a goal and end date, donors, donations; staff record donations; a public page lists active campaigns and how much each has raised." | `charity` | Campaign, Donor, Donation. Two workflows. A computed receipt number, a dashboard, and a hand-written public `/campaigns` page and endpoint. |

### 3.2 Results

**Authoring.**

| Module | Agent time | Written by the agent | Generated | Repo checks (doctor · gen --check · fill) |
|---|--:|---|--:|---|
| charity | 14 min 50 s | 260 lines of definition; 8 defaults files (681 lines: seed, compute and guard seams, a custom API, a public page) | 62 files, ≥ 3,808 lines | pass, first draft |
| helpdesk | 15 min 50 s | 554 lines; 5 files (550 lines) | 57 files, ≥ 4,325 lines | pass, first draft; one false warning (F-54) |
| purchasing | 17 min 09 s | 334 lines; 4 files (502 lines) | 55 files, ≥ 3,939 lines | pass, first draft |
| carrental | 19 min 57 s | 228 lines; 6 files (671 lines, including a public page and endpoint) | 53 files, ≥ 3,414 lines | pass, first draft |
| petsalon | 20 min 31 s | 469 lines; 3 files (483 lines) | 61 files, ≥ 4,839 lines | pass, **but the first draft didn't compile** (F-16); the agent found it with its own `tsc` |

- **Doctor's verdict:** it calls every module with computed fields "shippable: not yet", because of its wrong seams path (F-30).
- **Generated counts:** the line counts include only files that carry the generator's header, so they are lower bounds.
- **What `fill` needed:** for an uninstalled module, `fill` only passes with `--root=template/modules/<m>.defaults`. The agents' brief pointed at that flag. Without the hint, `fill` reports every implementation as missing, and nothing in the docs mentions the flag (F-53).

**Quick check** (generate, Prisma, `db push`, seed and `tsc` in a scratch copy): **5 of 5 passed first time.**
- Every module had 0 `tsc` errors in the API, the seeds and the web app.
- Every seed loaded: charity 38 rows, helpdesk 34, purchasing 35, carrental 22, petsalon 40, plus users.
- Each check took 17–22 s.

**Full test** (`project:create`, `tsc`, boot, API smoke with every role, browser smoke with forms, untouched edits and workflow dialogs):

| Module | Run | `tsc` api / seed / web | Checks failed | Known generator findings | Module's own rules | Test artifacts | Unexplained |
|---|--:|---|--:|---|--:|--:|--:|
| charity | 91 s | 0 / 0 / 0 | 40 / 194 | F-11 ×12, F-22 ×6, F-05 ×4, F-09 ×3, F-07 ×2, F-06, F-08, F-27 | 7 | 3 | 0 |
| helpdesk | 152 s | 0 / 0 / 0 | 53 / 376 | F-11 ×11, F-09 ×10, F-22 ×9, F-06 ×7, F-08 ×2, F-04, F-07, F-27, **F-43** | 7 | 3 | 0 |
| purchasing | 91 s | 0 / 0 / 0 | 38 / 226 | F-11 ×13, F-09 ×7, F-22 ×6, F-06 ×4, F-07 ×4 | 4 | 0 | 0 |
| carrental | 89 s | 0 / 0 / 0 | 38 / 192 | F-11 ×10, F-09 ×5, F-22 ×4, F-02 ×3, F-07 ×3, F-05 ×2, F-08 | 5 | 5 | 0 |
| petsalon | 155 s | 0 / 0 / 0 | 52 / 376 | F-11 ×16, F-09 ×9, F-22 ×7, F-07 ×4, F-27 ×3, F-05 ×2, F-06, F-08 | 7 | 2 | 0 |
| **all five** | | | **221 / 1,364** | **178** | **30** | **13** | **0** |

**No failure traced back to a mistake in what the agents wrote.** `report/ideas.ts` sorts every failed check into one of three groups:

- **Known generator findings (178).** Mostly the same form and list bugs every catalog module has:
  - F-11: sorting a link or state column gives 400 and an empty table;
  - F-22: facet filters missing;
  - F-09: a constraint error surfaces as a raw 500;
  - F-06: an empty optional date or link makes the save fail;
  - F-07: an untouched edit rewrites nulls;
  - F-05: money typing gets mangled;
  - F-08: a failed save loses the input.

  The security findings reached the modules that use the features behind them:
  - helpdesk's EMPLOYEE can list other requesters through a picker (F-04), and can post fields the ticket form doesn't show: `pickedUpAt`, `resolvedAt` and `closedAt` were stored (F-43);
  - when two cars reference the same uploaded photo, deleting one car deletes the file under the other (F-02).
- **The module's own rules (30).** The smoke's generic data was refused by the business rules the agents wrote: no gifts to a draft campaign, no launch with an end date in the past, only a login with an agent profile picks up tickets, no orders to an inactive supplier, no booking a retired car, no double-booking a groomer. These refusals show the hand-written guards and compute seams are wired and run inside the right transactions.
- **Test artifacts (13).** One role's row was deleted by an earlier check before another role read it, or a workflow walk reused a row an earlier check had already moved on. One more was a browser save that sent nothing once; a reproduction on a fresh helpdesk app sent it 3 times out of 3 (`debug/edit-untouched.ts`).

Apart from those known generator bugs, every module behaved through the API as its definition says: create, read, update and delete, role access, scopes, workflow transitions, history and counts. In the browser, the modules have exactly the catalog's known form problems.

**Can the new modules join the catalog?** Each new module was paired with all 21 catalog modules and with the other new modules, the same way as §2.2 (125 runs).
- charity, helpdesk and petsalon work with every module except attendance and workforce, which fail with any generated module (§2.2).
- carrental also collides with amazonstore (`Customer`), and purchasing with storeb2b (`Supplier`). No tool warns about this (F-17). The carrental agent noticed by reading the catalog; the purchasing agent didn't.
- All 10 pairs of new modules work together, and no seed duplicated rows.

### 3.3 What the agents had to work around

**Known generator bugs changed the designs.** All five agents found yesterday's edge-case report in `docs/` and worked around the bugs it lists:

| Bug | Workaround | Cost |
|---|---|---|
| F-06: an empty optional date or link in a form → 500 | helpdesk took `assignee` off the ticket form; petsalon dropped `Pet.birthDate` and made `Groomer.user` required; purchasing made `preferredSupplier` required and asks for `expectedDate` only in the approve dialog | Fields are required that shouldn't be, or are missing. charity kept an optional donor (cash tins have none), and its donation form fails with a 500 whenever no donor is picked. |
| F-16: a link named `owner` on an audited entity doesn't compile | petsalon renamed `owner` to `petOwner` | Doctor, `gen --check` and `fill` all passed the first draft. The agent found the error only by running its own `tsc`. |
| F-14: the compute-seam scaffold imports wrong paths | every agent with computed fields shipped its own seams file with correct imports | None, once known |
| F-30: doctor looks for compute seams in the wrong place | none possible | Doctor never reports these modules as shippable |
| F-43: hidden or stamped fields stay writable through the API | none possible | `submittedAt`, `closedAt`, `checkedInAt` and similar can be set by any caller who may create |
| F-51: effects see the pre-stamp row | `row.completedAt ?? new Date()` | Subtle; found only by reading generated code |

**What the format could not express.** Each line is something more than one agent needed:
- **Validation on create or update** (4 of 5 agents). There is no create/update hook, so double-booking, "return after pickup", "only DRAFT orders can be edited" and "gifts only to active campaigns" were all put inside *compute* seams. Those are the only hand-written code that runs in the create transaction.
- **Public pages** (2 of 5).
  - Without a full shop (cart, checkout, customer accounts) there is only `ui.public`'s JSON list, with no row filter (F-47), no page and no public image route.
  - charity and carrental each hand-wrote a page and an endpoint. `module:remove` will leave those behind, because they sit outside the module's file globs (F-29).
- **Server-owned fields** (5 of 5): read-only columns, and fields only a workflow may set.
- **View blocks:** they filter only by workflow state, with no sort, date window or other filter (4 of 5). "Urgent queue by SLA", "low stock", "today's appointments" and "30-day total excluding refunds" needed custom blocks, were dropped, or were labelled as approximate.
- **Cross-entity values** (3 of 5): totals across entities (raised per campaign), comparing two fields in a label (stock vs reorder level), and defaults taken from another record (line cost from the item).
- **Scopes** (2 of 5):
  - `own` means "created by me";
  - a scope follows only one link;
  - USER can't be scoped, so helpdesk needed a new EMPLOYEE role.
- **Smaller gaps:**
  - field display labels: users see "Total Cents";
  - sequences, so numbers are allocated by hand in a seam and can race;
  - time-based transitions (auto-close, escalation);
  - per-module model names, to avoid catalog collisions.

---

## 4. How fast is the loop?

Measured on this machine (8-core Apple Silicon, MySQL 8 in a local container, Next dev server):

| Step | Time | Notes |
|---|--:|---|
| Write a module from a one-line idea (agent) | **15–21 min** (median 17) | Most of it reading generator source, because there is no authoring reference (F-52) |
| `module:doctor`, `module:gen --check`, `fill` | 0.3–0.7 s each | Read-only. They don't compile anything, so they pass definitions that don't build (F-16, F-20). |
| Quick check: generate, Prisma, `db push`, seed, `tsc` in a scratch copy | **17–22 s** | `assembly/pairs.ts --only=<module>`. This catches what the repo's checks miss. |
| `project:create` with 3–4 modules | **18–20 s** | copy and strip 0.5–1.3 s, `bun install` 1–3 s, then per module 0.04–0.15 s for files and pins plus 3.6–6.4 s for Prisma `generate`, `push` and seed |
| First start (`bun --cwd gen-projects/<p> dev`) | API 9–12 s, login page 13–18 s | includes `prisma generate`; the first module page then answers in 0.5–1 s |
| Full automated test of one module | **89–155 s** | create, `tsc`, boot, API smoke and browser smoke (`tier2/run.ts`); the create and start above are part of this |
| Add a module to a running app | 7 s, plus a 12 s restart | `module:install <m> --root=gen-projects/<p>` |
| Check that two modules can share an app | 19 s median | one pair in `assembly/pairs.ts` |
| Change a module in a running app | **~4 s** | `module:gen --root` 0.3 s, `prisma:push` 0.6 s, restart 3 s. The documented loop leaves out the push and breaks the module (F-56). |

**From idea to a tested, running app took about 20 minutes, of which about 3 are machine time**: the 20 s quick check, then a full test of 1.5 to 2.5 minutes that includes creating and starting the project. The authoring dominates, and better docs (F-52) and a create/update validation hook (§3.3) are what would shorten it.

**The repo has no built-in command for the two fast checks.**
- The quick check and the full test exist only in the untracked harness.
- Without them, a definition that passes `doctor` can still fail at `project:create`, or later at runtime.
- Promoting them would give a loop that tells you within 20 s whether a definition builds, and within about 2 minutes whether it works:
  - `bun run module:check <m>` (the quick check);
  - `bun run module:test <m>` (the full test, with a `--light` mode).

---

## 5. New findings

Severity uses the same scale as the edge-case report. Findings F-01 to F-46 still apply; §3.2 shows which ones the new modules hit.

### Critical

#### F-47 · Public lists ignore workflow state: journal shows unpublished submissions to anonymous visitors · security
- **Trigger:** any entity with `ui.public` and a workflow.
  - The generated public controller (`<module>/shop/<plural>`) lists and opens every row in every state.
  - There is no way to declare "only PUBLISHED rows are public".
- **Evidence (runtime, campus app):**
  - As ADMIN, created a journal article "CONFIDENTIAL draft under review" (state SUBMITTED).
  - Anonymous `GET /apis/v1/journal/shop/articles` → **200**, and the list contains it.
  - Anonymous `GET /apis/v1/journal/shop/articles/<slug>` → **200**, with its title and abstract.
  - The journal definition's own comment says the public whitelist is for "a Reader sees the published…" (`journal.def.ts:130`).
- **Cause:** the public service's query has no state filter: `const where = {}` plus optional search (`emit/api.ts:746-758`). `ui.public` controls only which columns are public, not which rows.
- **Fix:**
  - let `ui.public` name the public states (e.g. `publicStates: ['PUBLISHED']`), and have validation require it on any entity with a workflow;
  - filter on that state in both the public list and the public detail.
- **Shipped:** journal (unpublished manuscripts readable by anyone). Also affects:
  - carrental's generated `/carrental/shop/cars`, whose query has no filter at all, so retired and rented cars are listed too; its agent hand-wrote a filtered endpoint instead;
  - charity, whose agent avoided `ui.public` for the same reason.
- Same family as F-42, where the storefront sells archived products.

### High

#### F-48 · The catalog's attendance module is older than the main app's copy, and every new project gets the old one
- **Evidence:**
  - `template/api/src/attendance/` was last changed on 2026-07-26 (`8e7b4ba`).
  - The copy in `apps/` has since gained:
    - the daily status engine (`4d69da5`, 07-30: `attendance.status.ts`, `status/`, `attendance.scope.ts`);
    - the move to the generator's `paginated` helper (`ade2206`, 08-04);
    - `Employee.shiftId` in `attendance.prisma`.
  - `project:create` and `module:install` copy from `template/`, so every project gets the 07-26 version. That old code imports `paginate`, which the generator's `pagination.ts` no longer has.
- **Consequence:** this is the root cause of F-45.
  - attendance breaks every generated module installed with it: 19 of 19 pairs in §2.2;
  - workforce's seed fails on the missing `shiftId`.
  - attendance + workforce work in the main app only because of edits there that were never copied back.
- **Fix:**
  - copy `apps/` attendance back into `template/`;
  - drop `api/src/common/pagination.ts` from `attendance.config.ts:19`;
  - have `module:doctor` flag a hand-written module whose installed copy in `apps/` differs from its catalog copy.

### Medium

#### F-50 · An English `labels` rule is never called
- **Trigger:** a `labels` entry written as an English sentence (for example purchasing's `quantityOnHand`) without the same name in the entity's `seams`.
- **Evidence:**
  - `fill` asks for a `<field>Label` function in `web/src/modules/<m>/seams/` (`fill.ts:101-120`);
  - the generated column calls only functions listed in `entity.seams` (`emit/web.ts:937-950`, `labelSeamsByField` at `:856`), so the function is written and never used;
  - the purchasing agent found this by reading the emitters, and declared the seam a second time as a workaround.
- **Docs disagree:** the `LabelsDoc` comment (`workflow.ts:257-268`) and `information.md` §9 say an English label is "scaffolded as an [owned] seam, exactly as before".
- **Fix:** have `labelSeamsByField` include English `labels` entries, or have validation reject an English label that `entity.seams` does not name.

#### F-51 · A workflow effect gets the row as it was before the transition's stamps
- **Evidence:**
  - the generated service reads `updated`, runs the post-rules (which write stamps such as `completedAt`), then passes that same `updated` to the effect (`emit/api.ts:2193-2195`);
  - inside the effect, the stamped field is still null;
  - `fill`'s brief promises the opposite: "ctx.row is the POST-transition row … runs AFTER the compiled post-rules" (`fill.ts:92-93`);
  - two agents hit this independently (petsalon `effectComplete`, carrental `effectReturnCar`) and worked around it with `row.completedAt ?? new Date()`.
- **Fix:** re-read the row after `postRules` (one more `findUnique` inside the same transaction), or merge the stamped values into `ctx.row`.

#### F-52 · There is no reference for writing a generated module, and the docs point to the wrong place
- **Evidence:** all 5 agents had to read the generator's source (`def.ts`, `workflow.ts`, the emitters) to write their module.
  - `CLAUDE.md` calls `tools/modctl/README.md` the "full reference + 'adding a new module' recipe". That README covers only hand-written `.config.ts` modules. It never mentions `.def.ts`, `.workflow.json`, `.defaults/`, `module:gen`, `fill` or `project:create`.
  - `information.md` §9 shows one example, but leaves out:
    - the `time`, `image` and `file` field types;
    - `computed`, `children` and `ui.public`;
    - search and date fields, scopes, view blocks, storefront and labels;
    - the defaults folder for custom pages and endpoints;
    - reserved names such as `owner` (F-16);
    - collisions with catalog model names.
  - The `information.md` §8 compatibility list misses restaurant + delivery (the user's `food` app). Its advice that "workforce needs attendance installed first" doesn't help: that order also fails (F-48).
  - The `todo.def.ts` header still says a generated module cannot reference `User`. library, journal, helpdesk and petsalon do.
- **Fix:** write `tools/modctl/AUTHORING.md`, a field-by-field reference with one worked example per feature and a list of reserved names. Point `CLAUDE.md` at it, and generate the compatibility list from §2.2.

#### F-56 · The documented everyday loop leaves out `prisma db push`, so following it breaks the module
- **What the docs say:**
  - `information.md` §9: *"The everyday loop: edit the `.def.ts` / `.workflow.json` → `bun run module:gen <name>` → restart the API."*
  - The header of `commands/gen.ts` calls it "the safe inner loop" and keeps the database half in `install`.
  - Nothing tells the user to push the schema afterwards.
- **Evidence (`assembly/loop.ts`):** an optional field was added and the loop run exactly as documented. The module's list and create returned 500 with *"The column `LoopItem.note` does not exist in the current database."* `bun run prisma:push` (0.6 s, no data-loss flag needed) fixed it.
- **Fix:**
  - when `module:gen` changes a module's `.prisma` file, run `prisma generate` and a plain `db push`, without data-loss flags so destructive changes still stop and ask; or at least print the exact command;
  - correct `information.md` §9.

### Low

#### F-49 · `project:sync` plans to downgrade two shared files on every new project
- **Evidence (campus and commerce):**
  - On a project that was just created, `project:sync <p> --dry` lists `web/src/components/form/index.ts` and `web/src/components/ui/combobox.tsx` as *"project copy differs — will be replaced"*.
  - The replacements are the main app's older copies: no `LineItemsField`, and no `onSearchChange` on the combobox.
  - `--force` does replace them. It then prints "shared libs refreshed", which copies the template versions back, so the project still compiles (commerce: `tsc` 0 / 0 / 0 after sync).
- **Cost:** a user reading the plan sees a downgrade of the files every generated form depends on, on a project with nothing to sync.
- **Cause:** sync counts shared-library files under `apps/` as chassis, and `apps/` holds older copies of two of them. All five idea agents hit the same thing: their forms only type-check against the template's copies.
- **Fix:** leave shared-library files out of sync's chassis surface (ensureShared already manages them), and refresh the two stale copies in `apps/`.

#### F-53 · `fill` is easy to misread
- Its brief gives every computed field the signature `(dto, tx): Promise<number>` (`fill.ts:129`). In fact:
  - string, date and enum fields return those types;
  - a parent with nested lines receives `(dto, lines, tx)`;
  - on update the seam receives the stored row merged with the new values, cast to the create type.
- By default it reads `apps/`, so for a module that isn't installed yet it reports everything as missing (`fill.ts:212`). `--root=template/modules/<m>.defaults` works, but isn't documented.
- `fill` is missing from the CLI usage text (`cli.ts`) and has no `bun run` script.
- Its effect note says the transition is "committed" when the effect runs. Effects run inside the transaction.

#### F-54 · A computed field triggers a false warning that hiding it breaks creates
- `workflow.ts:1100-1106` warns *"hides required field "slaDueAt" … creates by EMPLOYEE will fail without it"* for a `computed` field, which the server fills and no form ever shows.
- Doctor and `gen --check` both print it (helpdesk).

#### F-55 · Smaller tooling inconsistencies
- `module:remove --dry --root=…` prints "db: prisma db push --accept-data-loss (in apps/api)" (`remove.ts:37`). The real run correctly uses the project's own `api/` (`remove.ts:90-93`), but the plan names the main app.
- `manifest.ts:58-61` reads a definition's `description`, but `validateDef` rejects the key (`Unrecognized key: "description"`), so a module can't describe itself.
- A nav item pointing to a page that doesn't exist (`to: 'does-not-exist'`) passes validation.
- `cards` blocks show `image` fields as their file name, not a picture (`emit/web.ts:3929-3932`).

#### F-57 · Every project changes the repo's tracked `bun.lock`, and there is no command to delete a project
- **Evidence:**
  - `project:create` registers `gen-projects/*/*` as workspaces and runs `bun install` at the repo root (`project.ts:142-153`). Each project therefore adds its `api` and `web` packages to the tracked `bun.lock`.
  - Deleting a project folder leaves its entries in the lockfile until the next `bun install`, which prunes them. After two test projects were deleted, their entries were still there; one `bun install` reported "2 packages removed" and the lockfile returned byte for byte to its earlier state.
  - There is no `project:delete`. Removing a project is three separate manual steps: the folder, its database (which no command ever drops), and a later `bun install`.
- **Cost:**
  - the working tree is dirty after any `project:create`;
  - committing `bun.lock` at that point would commit references to local, gitignored projects.
- **Fix:**
  - give `gen-projects/` its own workspace root and lockfile, kept out of the repo's;
  - add a `project:delete <name>` that removes the folder and drops the database.

### Updates to existing findings
- **F-46 (seed race):** also hits clinic's seed. In the pair matrix, clinic+gym and clinic+uber failed with **P2034** `TransactionWriteConflict` in `seedClinic` on the first run. Both passed on a re-run.
- **F-17 (no collision pre-flight):** now fully mapped; §2.2 lists all 7 colliding pairs. A new module can also collide with the catalog: carrental's `Customer` clashes with amazonstore.
- **F-06, F-43 and F-05** shaped every new module's design (§3.3).

---

## 6. Limitations

- **Who wrote the modules:** the five idea modules were written by agents running the same model as the coordinator, not by people. Five ideas is a small sample, chosen to cover different features: scopes, a public page, nested lines, computed fields and images.
- **The agents had help:**
  - All five found yesterday's edge-case report in `docs/` and designed around its bugs. Without that report, expect more failures at first: F-06 forms, F-16 `owner`.
  - The agents were not allowed to run `project:create` or Prisma. That job fell to the quick check and the full test.
- **Pair matrix:** each pair was generated, compiled, pushed and seeded, but not started. Runtime behaviour was checked on 5 assembled apps and the 5 idea modules.
- **Browser coverage:**
  - Assembled apps got the light pass only: render, sortable headers, open and cancel the create dialog.
  - Forms, untouched edits and workflow dialogs were exercised on the idea modules.
  - 4 page visits were lost to the known headless-Chrome exits.
- **Removal:** `module:remove` was only planned (`--dry`). A real removal makes Prisma ask an agent for data-loss consent. Recovering the two broken apps was not attempted.
- **Seed comparisons** count rows per table; they don't compare contents.
- **Sorting failures into groups is automatic.** `report/ideas.ts` matches each failed check against the known findings, the module's own message text and two test-artifact patterns, so a few checks could be misfiled. "Unexplained" is 0 because anything unmatched would have been listed for review.
- **Harness fixes made today:**
  - the API smoke's untouched-form payload sent fields the form doesn't have (correction added to the edge-case report §7);
  - its search check used a computed field.
  - Idea modules first tested before the fix were re-run, and §3.2 shows the re-run.
- **One unexplained leftover:** after the campus assembly's cleanup reported success, a 140 MB `gen-projects/edge-asm-campus` folder was found on disk. It was removed. Its cause is not established: a later `bun install` was tested with the stale lockfile entries and did not recreate any deleted project. The harness's cleanup (`lib/ledger.ts` `sweep`) removes any `gen-projects/edge-*` folder it has recorded.
- **One environment:** this machine, headless Chrome 155, MySQL 8 in a local container, and Next and Nest dev servers.

---

## 7. Reproducing

From the repo root. Everything is created as `edge_*` databases and `gen-projects/edge-*` projects and removed afterwards; nothing passes `--accept-data-loss`.

```bash
export EDGE_SCRATCH=/tmp/codecraft-edge       # scratch copies live here, outside the repo
cd tools/modctl/test/edge

# Which modules can share an app (270 runs, ~30 min with 3 jobs) → .out/assembly/matrix.md
bun assembly/pairs.ts --jobs=3 && bun assembly/summary.ts

# Quick check of one module, or of a pair (~20 s each); --tag keeps its databases apart
bun assembly/pairs.ts --only=charity --tag=gate
bun assembly/pairs.ts --only=amazonstore+carrental --tag=gate

# Build a real app, time it, check logins/rows/roles/pages (web :3600 · api :3601)
bun assembly/app.ts --name=campus   --modules=school,library,journal,events --add=todo
bun assembly/app.ts --name=commerce --modules=amazonstore,storemarket,storeb2b --sync-force

# Full test of a module in template/modules, then classify the idea runs → .out/ideas/summary.md
bun tier2/run.ts --group=idea-charity --modules=charity
bun report/ideas.ts

# The everyday change loop, timed
bun assembly/loop.ts

# F-47 by hand, against any running project with journal (e.g. app.ts … --keep)
#   create a journal article as ADMIN (state SUBMITTED), then, signed out:
#   GET http://localhost:3601/apis/v1/journal/shop/articles   → lists it
```

The five idea modules are in `template/modules/` (`carrental`, `charity`, `helpdesk`, `petsalon`, `purchasing`, each with `.def.ts`, `.workflow.json` and `.defaults/`). They are uncommitted, can be installed like any catalog module, and can be kept or deleted.

---

## Appendix: pair matrix

One cell per pair of catalog modules, installed together as in §2.2. Pairs with attendance or chat were run in both orders, and the cell shows the worse result. Results are after the two seed-race re-runs.

✓ compatible · **N** same model name · **P** attendance overwrites or blocks the generator's `pagination.ts` (F-45, F-48) · **D** workforce without attendance

| | airbn | amazo | atten | chat | clini | cloud | deliv | ecomm | event | facto | gym | journ | libra | realt | resta | schoo | store | store | todo | uber | workf |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| **airbnb** | · | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **N** | **N** | ✓ | **N** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **amazonstore** | ✓ | · | **P** | ✓ | ✓ | ✓ | ✓ | **N** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **attendance** | **P** | **P** | · | ✓ | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** | **P** |
| **chat** | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **clinic** | ✓ | ✓ | **P** | ✓ | · | **N** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **cloud** | ✓ | ✓ | **P** | ✓ | **N** | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **delivery** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **N** | ✓ | ✓ | **N** | ✓ | ✓ | **D** |
| **ecommerce** | ✓ | **N** | **P** | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **events** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **factory** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **gym** | **N** | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **journal** | **N** | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **library** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **realty** | **N** | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **restaurant** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | **N** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | ✓ | **D** |
| **school** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | ✓ | **D** |
| **storeb2b** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | ✓ | **D** |
| **storemarket** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | **N** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | ✓ | **D** |
| **todo** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | ✓ | **D** |
| **uber** | ✓ | ✓ | **P** | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | · | **D** |
| **workforce** | **D** | **D** | **P** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | **D** | · |

