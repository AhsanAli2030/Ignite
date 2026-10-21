# Generator edge-case report: from module definition to working website

**Date:** 2026-10-20
**Branch:** `feature/workflow-codegen`, HEAD `b8671a4`, plus 3 uncommitted fixes made earlier in this session (project DB credentials, relation card titles, scoped workflow counts/history).
**Scope:** report only. No generator code was changed to produce it.
**Harness:** `tools/modctl/test/edge/` (new, untracked). Every finding below can be re-run with it (see *Reproducing*).

---

## 1. Summary

We asked one question: can **any** field type or complex shape written in `template/modules/<name>.def.ts` + `<name>.workflow.json` become a working website? We tested it at four depths.

| Tier | What ran | Size |
|---|---|---|
| **1 · static** | Each probe definition goes through the *real* generator stages (validate → emit → write → pins). Then real `prisma validate` / `generate`, `db push` to MySQL 8, and `tsc` on the API, seed and web code. Calibration first: the replicated pipeline is byte-identical to `module:gen` for library, amazonstore and journal, and library/todo come out clean. | **243 probes**: 122 clean · 4 rejected by validation · **111 broken** · **6 crash** |
| **2 · full depth** | Four fixture modules (`edgea` types and views, `edgeb` relations and children, `edgec` workflows and scopes, `edgesec` access edge cases) through the real CLI: `doctor` → `project:create` → `tsc` → dev server with `TZ=America/New_York` → def-driven API smoke → Playwright on Chrome in New York time. | **1,459 checks, 271 failed**. 20 of those were roles opening pages outside their own sidebar; the harness has since stopped counting those. |
| **2b · lifecycle** | Changing a module that already has data: add a required field, change a type, rename/remove an entity, add a workflow, two modules with clashing names. | 8 steps |
| **3 · catalog** | Every shipped module, in collision-free projects, through the same API smoke plus a light browser pass for each role the module uses. Also a shopper walk of the storefront, an SVG upload check, and an install-order check. | **18 of 19 modules run: 897 failed of 9,093 checks**, all explained (§6). workforce cannot be installed (F-45). |

**Bottom line.** The generator is solid on what it was built and tested for:
- all 12 field types round-trip exactly through the API;
- regeneration is byte-stable;
- the per-role access matrix is enforced as written;
- stale files are removed cleanly;
- nested lines with server-computed totals work;
- 18 of 19 shipped modules compile clean on their own. The 19th, workforce, needs attendance, and the two cannot be installed together (F-45).

Outside the shapes the shipped modules happen to use it breaks, and some failures reach the shipped modules too. They fall into six groups:

1. **The generated forms fail ordinary users.**
   - Typing a price is mangled: "12.34" becomes 1.00234, and the browser blocks the submit.
   - Leaving an optional date, link or time empty makes the save fail.
   - Saving an edit without changing anything silently rewrites data: a datetime drops to midnight, nulls become `""`/`0`.
   - A failed save closes the dialog and throws the input away.
2. **Normal data errors are 500s.** Duplicate unique values, bad links, too-long text, out-of-range numbers and deleting a referenced row all return *Internal server error*. There is no error mapping.
3. **Validation accepts many definitions that cannot build.** These include two links to one model, optional enums, `owner` on an audited entity, clashing names, and quotes in titles. The failure shows up only after files are written, often leaving a half-installed project.
4. **Access-control gaps, all confirmed against running apps:**
   - an SVG uploaded by any user runs script with the session of whoever opens it, an admin included;
   - an empty access string grants every signed-in user;
   - a scoped user can hand rows to another account;
   - a role's narrowed form is UI-only: a library member can set their own loan's fine and dates through the API;
   - relation pickers list other tenants' records;
   - public lists return hidden columns;
   - deleting one row deletes files other rows still use.
5. **Changing a module that already has data has no migration path.** Code and database drift apart silently.
6. **Shipped modules are hit directly:**
   - ecommerce's Products page crashes on an unfinished label seam;
   - the amazonstore storefront lists and sells archived products;
   - attendance overwrites a shared file every generated module needs, so workforce (which requires it) cannot be installed;
   - factory's seed can deadlock and abort `project:create`.

**Top 10 to fix first** (details in §3):

| # | Finding | Severity |
|---|---|---|
| 1 | F-41 An SVG uploaded by any user runs script with the session of whoever opens it (stored XSS, every project) | Critical |
| 2 | F-03 A scoped role can hand its rows to another account (confirmed in storemarket, storeb2b, journal) | Critical |
| 3 | F-04 Relation pickers leak rows the role may not list (confirmed in library, journal) | Critical |
| 4 | F-19 Public reads return whole rows: a `ui.public` whitelist is ignored and a missing one isn't flagged (airbnb exposes reviewer and guest e-mails) | Critical |
| 5 | F-02 Deleting a row deletes files other rows still reference (amazonstore, journal) | Critical |
| 6 | F-43 A role's narrowed form only hides fields; the API still writes them (library members set their own fines) | Critical |
| 7 | F-01 An empty access string `''` lets every signed-in user through (USER deleted a row: 204) | Critical |
| 8 | F-45 attendance overwrites a shared file every generated module needs; workforce cannot be installed | High |
| 9 | F-44 An unfinished label seam crashes the whole list page; ecommerce's Products page is broken as shipped | High |
| 10 | F-05 / F-06 / F-07 The generated forms: price typing mangled, empty optional fields fail the save, an untouched edit rewrites the row | High |

Next in line:
- F-09: constraint errors come back as 500;
- F-42: the storefront sells archived products;
- F-08: a failed save loses the input;
- F-17: no collision pre-flight;
- F-11: link/state sort → 400;
- F-12, F-13: schemas that cannot build;
- F-36: workflow dialogs blocked by a hidden time field;
- F-46: seed deadlock.

---

## 2. Reproducing

All commands run from the repo root. The harness only creates `edge_*` databases and `gen-projects/edge-*` projects, tracks them in a ledger, and removes them afterwards. It never passes `--accept-data-loss`.

```bash
export EDGE_SCRATCH=/tmp/codecraft-edge             # where Tier 1 clones live (outside the repo)
bun tools/modctl/test/edge/tier1/calibrate.ts         # must print IDENTICAL ×3 and CLEAN ×2 first
bun tools/modctl/test/edge/tier1/run.ts --jobs=4      # all probes  (--only=<regex> for one)
bun tools/modctl/test/edge/tier2/run.ts --fixture=edgea     # full depth (also edgeb, edgec, edgesec)
bun tools/modctl/test/edge/tier2/run.ts --group=g1 --modules=airbnb,delivery,clinic,amazonstore,library,todo,events --light
bun tools/modctl/test/edge/tier2/run.ts --group=g2 --modules=realty,gym,journal,restaurant,storemarket,cloud,ecommerce --light
bun tools/modctl/test/edge/tier2/run.ts --group=g3 --modules=factory,school,storeb2b,uber --light
#   flags: --smoke=a,b (test only these of the installed modules) · --keep (leave project + DB) · --no-browser
bun tools/modctl/test/edge/lifecycle/run.ts           # needs: tier2 --fixture=edgea --keep
# against a running project (e.g. one kept with --keep, web :3600 / api :3601):
bun tools/modctl/test/edge/debug/svg-xss.ts    --web=http://localhost:3600 --api=http://localhost:3601/apis/v1
bun tools/modctl/test/edge/debug/storefront.ts --web=http://localhost:3600 --api=http://localhost:3601/apis/v1 --mod=amazonstore
bun tools/modctl/test/edge/report/catalog.ts          # catalog matrix
bun tools/modctl/test/edge/report/build.ts            # appendix tables
```

Headless Chrome sometimes exits mid-run and the harness restarts it (§7). Avoid running a second Playwright script during a tier2 browser pass, since two of the exits coincided with one.

- **Tier 1 probes** live in `tools/modctl/test/edge/tier1/probes.ts`; each has an id used below (e.g. `rel-two-to-same-model`).
- **Fixtures** live in `tools/modctl/test/edge/fixtures/`.
- **Results** go to `tools/modctl/test/edge/.out/` (gitignored): per-probe JSON, per-run `checks.json`, server logs and screenshots.

---

## 3. Findings

Each finding lists:
- **Trigger:** what in a definition causes it.
- **Evidence:** observed result, with the exact error text.
- **Cause:** the generator code at `tools/modctl/src/gen/…`.
- **Fix:** the suggested change. None were applied.
- **Shipped:** which shipped modules are affected.

Hypothesis IDs (V*, A*, W*) refer to the campaign plan; see §5.

### Critical

#### F-01 · An empty access string grants every signed-in user · V8 · security
- **Trigger:** `api: { delete: '' }`. Any operation's access left as an empty string also qualifies, such as a template value that was never filled in.
- **Evidence:**
  - Tier 1 `acc-empty-delete` compiles **clean**. The generated controller is `@Roles()` + `@Delete(':id')`.
  - The chassis guard returns `true` when no roles are listed (`apps/api/src/common/guards/roles.guard.ts:16`).
  - **Runtime (fixture edgesec):** `Vault.api.delete: ''` means nobody may delete. In fact `DELETE /edgesec/vaults/:id` as a plain **USER → 204**, and the row is gone.
- **Cause:** `emit/api.ts:185-192` `accessDecorator` drops empty segments and emits `@Roles()` with no arguments. `def.ts:236` accepts any string as access.
- **Fix:**
  - reject empty or whitespace-only access in `validateDef`;
  - have `accessDecorator` throw on an empty role list;
  - make `RolesGuard` deny an explicitly empty `@Roles()` (distinguish "decorator absent" from "decorator with no roles").
- **Shipped:** none today. One typo away for any module.

#### F-02 · Deleting (or updating) a row deletes upload files that other rows still use · A7 · data loss / security
- **Trigger:** two records whose `image`/`file` field holds the same storage key. Any client can send any key; keys are not tied to their uploader or record.
- **Evidence:**
  - **Runtime (edgesec), targeted:** upload one image, create two Vault rows with that key, delete one row. `GET /uploads/<key>` then returns **404** for the surviving row. This holds for both the optional `photo` and the required `scan` field.
  - Seen first in edgea: after the API smoke deleted some rows, every other row sharing the key showed a broken image (`GET /api/files/654d96d2-…-edge.png → 404`).
- **Cause:** `emit/api.ts:1057-1071` calls `deleteUpload(existing.<field>)` on update/delete with no reference check. Upload keys carry no owner (`apps/api/src/uploads`).
  - A signed-in user can set their own record's image to another record's key, then delete their record to delete the other file.
- **Fix:**
  - record uploads in a table with an owner and a reference count, or with the owning record;
  - accept only keys the caller uploaded;
  - delete a file only when its last reference goes.
- **Shipped:** amazonstore (`Product.image`) and journal (`Article.manuscript`), the only shipped modules with `image`/`file` fields.

#### F-03 · A scoped role can hand its rows to another account · A5 · security
- **Trigger:** any `scopes` entry (e.g. AGENT → Ticket via `agent`, CLIENT → Request via `client`) where the scoped role has `api.update`, or runs a transition whose `pre.requireFields` names the owner relation.
- **Evidence (fixture edgec, runtime):**

| Who | Call | Result |
|---|---|---|
| AGENT | `PATCH /edgec/tickets/<own>` `{ agentId: <other agent> }` | **200**, ticket now belongs to the other agent |
| AGENT | `POST /edgec/tickets/<own>/transition/assign` `{ fields: { agentId: <other> } }` | **201**, same |
| CLIENT | `PATCH /edgec/requests/<own>` `{ clientId: <other client> }` | **200**, the request is planted in another client's account |

  - By contrast, **create** correctly re-stamps the owner: CLIENT posting `clientId: <other>` is stored as itself.
  - Reads are correctly scoped: lists show own rows only, another principal's row → 404, a login without a principal → 403.
- **Cause:** the update path writes `dto.<via>Id` verbatim after `assertOwned` (`emit/api.ts` ≈1324-1332). Transition `requireFields` writes `dto.fields.<via>Id` (≈2004-2010).
- **Fix:** for a scoped role, strip the `via` FK from update and transition bodies (or re-stamp it to the caller's principal), exactly as create does.
- **Shipped:** storemarket (VENDOR on `Listing`, `VendorOrder`), storeb2b (SUPPLIER on `Quote`, BUYER on `Rfq`), journal (REVIEWER on `Review`). amazonstore's CUSTOMER scope is not affected (no update access).
  - **Confirmed at runtime:**
    - storemarket (edge-g2): a VENDOR's `PATCH` moves its own `Listing` and `VendorOrder` to another vendor (**200**);
    - journal (edge-g2): a REVIEWER's `PATCH` moves its own `Review` to another reviewer (**200**);
    - storeb2b (edge-g3c): a SUPPLIER moves its own `Quote`, and a BUYER its own `Rfq`, to another account (**200**).

#### F-43 · A role's narrowed form only hides fields; the API still writes them · A6 · security
- **Trigger:** a `ui` variant with a `form` for a role that may create or update. The write contract is the same for every role (`workflow.ts:150-152`: *"hidden fields submit their toForm defaults, so the write contract never changes"*).
- **Evidence (runtime, library in edge-g1b):**
  - A **MEMBER**, whose Loan form shows only the book and notes, creates a loan with `issuedAt`, `returnedAt` and `fineCents: 424242` in the body → **201**, and all three are stored.
  - The owner link (`member`) *is* correctly re-stamped to the caller (also confirmed by `test_library.py`).
  - System and computed fields (`id`, `createdById`, computed totals) are ignored everywhere.
- **Cause:** one Create/Update schema per entity in `<m>.schema.ts`, shared by every role. Role variants only shape the web form.
- **Fix:**
  - derive a per-role write schema from the variant form (strip or reject fields outside it, server-side);
  - always strip workflow-stamped fields (`post.stamp`) and fields guards or effects own from client writes.
- **Shipped:** library (MEMBER on Loan: `dueDate`, `issuedAt`, `returnedAt`, `fineCents`). storeb2b and storemarket hide only the owner link, which create re-stamps; their update path is F-03.

#### F-04 · Relation pickers leak rows to roles that may not see them · A4 · security
- **Evidence (edgec, runtime):**

| Who | Endpoint | Rows returned | Who may list that entity |
|---|---|---|---|
| CLIENT | `GET /edgec/options/tickets` | **20 rows** of ticket titles across all agents | ADMIN, AGENT only |
| CLIENT | `GET /edgec/options/clients` | **every client's name** | ADMIN only |
| AGENT | `GET /edgec/options/agents` | every agent's name | ADMIN only |

  - **Confirmed in the shipped library module** (edge-g1b): a MEMBER, who may not list members, gets **20 member names** from `GET /library/options/library-members`.
- **Cause:** `options.ts:93-154` grants the picker to the union of the *write* roles of every form using it. The generated `<m>-options.controller.ts` applies no scope and ignores the target's own `api.list`.
- **Fix:** authorize pickers with the target's `api.list` roles; apply the scope where-clause for scoped roles (a CLIENT's ticket picker should return only tickets reachable from its own principal).
- **Shipped:** library (MEMBER → `options/library-members`) and journal (AUTHOR → `options/authors`; REVIEWER → `options/reviewers`, `options/articles`).

#### F-19 · `ui.public` whitelists are not applied to the normal routes · A7 · security
- **Trigger:** `api.list` / `api.detail: 'public'` together with `ui.public: [...]`.
- **Evidence (edgec `Notice`, `ui.public: ['headline','body','author']`):**
  - anonymous `GET /edgec/notices` returns **`internalNote`, `costCents`, `createdById`, `updatedById`, `createdAt`, `updatedAt`** as well;
  - anonymous `GET /edgec/notices/summary` returns `sum.costCents = 28147`, a hidden money column.
- **Cause:** the whitelist is only enforced on the storefront-style public controller. The ordinary list/detail/summary routes get `@Public()` with their normal full `select` (`emit/api.ts` ≈745-760).
- **Fix:** when an op is `public`, project to `ui.public` for anonymous callers on every surface (list, detail, summary, nested relations).
- **Shipped:** public reads exist in airbnb (`Property`, `Review`, `Favorite`), ecommerce (`Category`, `Product`), events (`Event`) and uber (`Promotion`). None of these entities declares `ui.public`.
  - **Confirmed at runtime in airbnb:** anonymous `GET /airbnb/reviews` returns every reviewer's `authorEmail`; `GET /airbnb/favorites` returns every guest's `guestEmail`; the anonymous summaries return sums of ratings, prices and booking counts.
  - **Confirmed in events:** anonymous `GET /events/events` returns `createdById` / `updatedById`.
  - Writing `public` without a whitelist is a definition choice, but nothing warns about it. Validation should require `ui.public` (or an explicit "all") whenever a read is public.

#### F-41 · An uploaded SVG runs script as whoever opens it · W11 · security (stored XSS)
- **Trigger:** none needed in a definition. `POST /uploads` is open to every signed-in user in every project, whether or not a module has `image`/`file` fields.
- **Evidence (runtime, catalog project edge-g1):**
  1. Plain **USER** (`sam@codecraft.dev`) uploads `avatar.svg` containing a `<script>` with `?kind=image` → **201**. `image/svg+xml` passes the `image/` check.
  2. `GET http://localhost:3600/api/files/<key>` → **200** `content-type: image/svg+xml`, with no `Content-Disposition`, no CSP and no `X-Content-Type-Options`. It is served from the **web app's own origin**.
  3. **ADMIN** opens that URL in Chrome (a shared link, or "open image in new tab") → the script runs in `http://localhost:3600`. From that page, `fetch('/apis/v1/users', { credentials: 'include' })` → **200**, so the planted script acts with the admin's session.
- **Cause:** chassis code that `project:create` copies into every project:
  - `apps/api/src/uploads/uploads.controller.ts:38` maps `.svg` to an inline `image/svg+xml`;
  - `:59` accepts any `image/*` for `kind=image`;
  - `:72` sets only `Content-Type`;
  - `apps/web/src/app/api/files/[key]/route.ts:30` re-serves it unchanged on the app origin.
- **Fix:**
  - serve uploads with `Content-Disposition: attachment` unless the type is on a raster allow-list (png/jpeg/gif/webp);
  - add `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox` on the proxy;
  - reject (or sanitize) SVG for `kind=image`;
  - longer term, serve user files from a separate origin.
- **Shipped:** every project, including the main app (`apps/`).
- **Repro:** `bun tools/modctl/test/edge/debug/svg-xss.ts --web=<web url> --api=<api url>/apis/v1`, against any running project with the seeded demo accounts. Reproduced twice.

### High

#### F-05 · Money inputs mangle what the user types, so forms with prices cannot be submitted · W6
- **Evidence (Chrome, edgea and edgeb):**
  - Typing `12.34` one key at a time into any money field leaves **`1.00234`** in the box.
  - The browser's own validation then blocks submit: *"Please enter a valid value. The two nearest valid values are 1 and 1.01."*
  - No form message is shown, so the user sees nothing happen.
  - Confirmed on `priceCents`, `discountCents`, `feeCents` (edgea) and `unitPriceCents` (edgeb).
- **Cause:** the generated `MoneyInput` re-formats its text from the numeric value on every change (`emit/web.ts:732`, `useEffect(..., [value])`). After the first key, the cursor sits inside the formatted string.
- **Fix:**
  - keep the raw text in local state while focused;
  - convert to cents on blur/submit, not on every keystroke;
  - drop `step=0.01` or validate in zod instead.
- **Shipped:** 13 of 19 modules have money in a form: airbnb, amazonstore, clinic, cloud, delivery, ecommerce, factory, gym, realty, restaurant, storeb2b, storemarket, uber.

#### F-06 · Leaving an optional date, link or time field empty makes the save fail · A1, W4
- **Evidence:** the generated forms send `''` for untouched optional fields (`toForm` / `defaultLiteral`).

| Untouched optional field | Result | Observed |
|---|---|---|
| `date?` / `datetime?` | **500** `Invalid value for argument … Provided Date object is invalid` (`new Date('')`) | edgea `expiresOn`, `endsAt`; Stamp form sends `stampedAt: ""` |
| relation with `SetNull` | **500** `Foreign key constraint violated on the fields: (keeperId)` | edgea `keeper`; edgeb Branch `manager`, Part `buyer`, Gauge `sensor`. The browser create forms for Branch, Part and Gauge all fail this way. |
| `time?` | **400** `Invalid string: must match pattern /^([01]\d\|2[0-3]):[0-5]\d$/` | Client and server zod use `.regex(...).nullish()`, which rejects `''`. The create form cannot be submitted until the user fills a field they were told is optional. |

- **Also: a *required* link is not enforced.** If the user never opens the picker, client and server zod (`z.string()`) both accept `''`. The edgec Ticket form sent `projectId: ""` for a required project, and the answer was a P2003 **500**, not "required".
- **Cause:**
  - `emit/api.ts:104-108`: `dto.x != null ? new Date(dto.x) : null` lets `''` through;
  - relation FKs are written verbatim;
  - `fields.ts:335`: optional time regex has no `''` allowance;
  - `emit/web.ts` `defaultLiteral` / `toForm` produce `''` for every empty optional.
- **Fix:** normalize `'' → null` for optional date/time/relation/file in one place, both on the client (form → payload) and in the API zod schemas (`z.preprocess(v => v === '' ? null : v, …)`).
- **Shipped:**
  - 10 modules have an optional date, time or link in a form: todo (`dueDate`, `completedAt`), restaurant (`FoodOrder.diningTable`, i.e. takeaway orders), realty (`Offer.expiresOn`), delivery, amazonstore, factory, cloud, journal, ecommerce, uber.
  - 16 of 19 have a required link that accepts `''`.

#### F-07 · Opening an edit form and saving without changes corrupts the row · W2, W3
- **Evidence:**

| Field | Before → after one untouched save | Observed |
|---|---|---|
| PurchaseOrder `placedAt` (datetime) | `2024-03-10T19:45:00.000Z` → `2024-03-10T00:00:00.000Z` | edgeb, Chrome |
| `notes` | `null` → `""` | edgeb, Chrome |
| Supplier `rating` | `null` → `0` | edgeb, simulated edit |
| Contact `lastName` | `null` → `""` | edgeb, simulated edit |
| Shelf `aisle` | `null` → `""` | edgea |
| Keeper `lastName` | `null` → `""` | edgea |

  - With an optional relation or optional time in the form, the untouched save fails instead (500 / 400, F-06).
- **Cause:**
  - `emit/web.ts` `toForm` (≈1518-1531) fills `datetime-local` with `toISOString().slice(0,10)`, i.e. the date only;
  - every null becomes the field's empty literal (`''`, `0`, `false`, first enum value);
  - the update schema then writes them all.
- **Fix:**
  - format datetimes as `YYYY-MM-DDTHH:mm` in local time;
  - keep `null` as `null`;
  - send only dirty fields on update (react-hook-form `dirtyFields`).
- **Shipped:** 18 of 19 modules (all but events) have a `datetime` or optional field in an edit form.

#### F-08 · A failed save closes the dialog and discards everything typed · W5
- **Evidence:** edgea Stamp, edgea Specimen, edgeb Branch/Part/Gauge. After a 4xx/5xx the dialog is gone, and the only trace is a toast such as *"Could not save part"*.
- **Cause:** `emit/web.ts:1636-1639`. The form awaits `onSubmit` and then always calls `onOpenChange(false)`, but the list's `handleSubmit` catches the error, so the form never learns it failed.
- **Fix:** rethrow from `handleSubmit` (or return a success flag), and keep the dialog open on failure with the server's message.
- **Shipped:** every generated module.

#### F-09 · Database constraint errors surface as 500 Internal server error · A2
- **Evidence:** API smoke across edgea and edgeb (each 500 classified from that request's own server log):

| Input | Prisma error | Response |
|---|---|---|
| duplicate unique value | P2002 | 500 |
| unknown foreign key | P2003 | 500 |
| deleting a parent still referenced (`onDelete: Restrict`) | P2003 | 500 |
| string over 191 characters | P2000 | 500 |
| int beyond 32-bit | out of range | 500 |

- **Cause:** there is no Prisma exception filter in the chassis or the generated code. zod has no `.max(191)` and no int bounds (`fields.ts` `writeZodLine`).
- **Fix:**
  - add a global filter mapping P2002 → 409, P2003 → 409/400, P2000/P2020 → 400, P2025 → 404;
  - emit `.max(191)` for `string`;
  - emit 32-bit bounds for `int` / `money`.
- **Shipped:** all modules.

#### F-10 · `datetime=now` / `date=now` defaults cannot be used · A1, V3
- **Evidence:**
  - `datetime=now`: create without the field → **500** (`new Date(undefined)`). The generated form sends `''` → **500**. So the create form always fails unless the user types a date (edgea Stamp, Chrome).
  - `date=now`: `prisma db push` fails with *"Invalid default value for 'loggedOn'"*, because MySQL has no `CURRENT_TIMESTAMP` default on `DATE` (Tier 1 `def-date-now`).
- **Cause:**
  - `emit/api.ts:108` always wraps a required date in `new Date(dto.x)`, even when the field has a default and was omitted;
  - `fields.ts:391-412` emits `@default(now())` for `@db.Date`.
- **Fix:** omit the column when the value is absent so the DB default applies; reject `date=now` in validation, or emit it as an application-side default.
- **Shipped:** airbnb (`Review.createdAtDate`, `Favorite.savedAt`), gym (`Booking.bookedAt`), restaurant (`FoodOrder.placedAt`).

#### F-11 · Sorting by a link, state or role-variant column returns 400, and the table shows "No results" · A3
- **Evidence:**
  - Every relation column header in edgea (Shelf, Keeper) and edgeb (Region, Manager, Supplier, Buyer, Sensor, Branch, Purchase Order, Part) → `400 unknown sort field`. Chrome shows an empty table.
  - Same for the workflow `state` column and for columns that only exist in a role's ui variant *(edgec)*.
- **Cause:** the web makes these headers sortable (`fields.ts` `sortableHeader`) but the API whitelist only holds `ui.list` scalars + `createdAt` (`list-query.ts:93`). The list page never shows API errors.
- **Fix:** support relation sort (`orderBy: { rel: { labelField } }`) and `state`; or emit non-sortable headers for anything not whitelisted. Show list errors.
- **Shipped:** all 19 modules have a sortable link or state column (e.g. library Loans: Book, Member, State).

#### F-12 · Any optional enum field breaks the web build · V10
- **Evidence:** Tier 1 `enum-optional-in-list`, `enum-optional-form-only`, `type-enum`, `fixture-edgea` (first version). All fail with `TS2538 Type 'null' cannot be used as an index type`, even when the enum is not in `ui.list`, because the columns file covers every field.
- **Cause:** `fields.ts:586` indexes the colour map with `row.original.<field>` without a null guard.
- **Fix:** `(map)[row.original.x ?? '']` and render `—` for null.
- **Shipped:** none today; no shipped module uses an optional enum.

#### F-13 · Two links to one model, self-links and mutual links produce an invalid Prisma schema · V1
- **Evidence (Tier 1, `prisma validate`):**

| Probe | Prisma error |
|---|---|
| `rel-two-to-same-model` | `Field "widgets" is already defined on model "Category"` |
| `rel-self-optional` / `rel-self-required` | `Ambiguous self relation detected` |
| `rel-mutual` | `Ambiguous relation detected` |
| `rel-two-external-user` | `Ambiguous relation detected. The fields owner and reviewer…` |

- **Cause:** `emit/prisma.ts:234-256` derives the back-relation name from the source model only and never emits `@relation("name")`. Validation does not reject the shape.
- **Fix:** name relations `@relation("<Source>_<field>")` and derive back-relation names from the field (`fromAccountTransfers`). Until then, reject these shapes in `validateDef` with a clear message.
- **Shipped:** none. This blocks common designs: sender/recipient, parent/child categories, manager/employee, from/to accounts.

#### F-14 · The compute-seam scaffold has stale import paths, so a new module with `computed` fields does not compile · V11
- **Evidence:** Tier 1 `ch-computed-money`, and fixture edgeb before seams were supplied: `TS2307 Cannot find module '../common/tx'` and `'./probe.schema'` in `api/src/<m>/seams/<m>.seams.ts`.
- **Cause:** `emit/scaffold.ts:319-322` writes the file into `seams/` but keeps the pre-"four-zone" relative imports. The guards scaffold was updated (`scaffold.ts:417-418`); this one was not.
- **Fix:** `'../../common/tx'` and `'../<m>.schema'`.
- **Shipped:** hidden. amazonstore is the only shipped module with `computed` fields, and it ships its seams. Every *new* module with `computed` hits it.

#### F-15 · Storefront modules only compile with hand-written seams, and checkout hard-codes `prisma.customer` · V11, W12
- **Evidence:**
  - Tier 1 `shop-without-defaults`: `TS2305 Module '"../seams/amazonstore.seams"' has no exported member 'buildCheckoutOrder'`.
  - `shop-customer-renamed`: `TS2339 Property 'customer' does not exist on type 'PrismaService'`, in generated `crud/checkout.service.ts:33`.
- **Cause:**
  - `emit/api.ts:2541` imports `buildCheckoutOrder`, `findOrCreateShopCustomer` and `registerShopCustomer`, which the scaffold never stubs;
  - `emit/api.ts:2560` hard-codes the `customer` delegate.
- **Fix:** scaffold the three storefront seams; derive the customer model from the storefront's scope principal; validate it in `validateStorefront`.
- **Shipped:** amazonstore works only because its seams ship.

#### F-16 · A relation named `owner` on an audited entity does not compile · V4
- **Evidence:** Tier 1 `rel-external-user-one`: `TS1117 An object literal cannot have multiple properties with the same name` and `TS2300 Duplicate identifier 'ownerId'`. The same field on a non-audited entity is clean (`rel-owner-unaudited`).
- **Cause:** audited lists get a built-in `?own` filter whose parameter is `ownerId` (`emit/api.ts:561, 1089, 1146`). A relation `owner` adds its own `ownerId` filter.
- **Fix:** rename the internal parameter (e.g. `__own`), or reserve `owner` in validation.
- **Shipped:** none. `owner` is the most natural name for "the user this belongs to".

#### F-17 · No pre-flight name-collision check, so a failed install leaves a half-applied project · K
- **Evidence:**
  - Lifecycle L7: `project:create … --modules=edgea,edgecollide` (both declare `Specimen`) installs edgea and writes 16 edgecollide files, then fails at `prisma generate`: `The model "Specimen" cannot be defined because a model with that name already exists`. The project is left with both modules' code and an invalid schema.
  - The same happened to the user's `food` app (restaurant + delivery both own `OrderFlowTransition`).
  - Catalog collisions today: `Booking` (airbnb/gym), `Category`+`Product` (amazonstore/ecommerce), `Invoice` (clinic/cloud), `OrderFlowTransition` (delivery/restaurant), `Property` (airbnb/realty), `Review` (airbnb/journal), `Vendor` (delivery/storemarket).
- **Cause:** `install` / `project:create` validate each module alone. Model, enum and `<Wf>Transition` names live in one Prisma namespace.
- **Fix:** before writing, compute every name the module claims (models, `<Model><Field>` enums, `<Subject>State`, `<Wf>Transition`, storefront routes) and compare it with the target root's existing schema files. Refuse with the clashing names.

#### F-18 · Changing a module that already has data has no migration path · lifecycle
- **Evidence (populated edgea):**

| Step | `module:gen` | `prisma db push` (no data-loss flag) |
|---|---|---|
| Add required `weightGrams: 'int'` (50 rows) | writes 7 files | refused: *"Added the required column … without a default value. There are 50 rows"* |
| Rename `Keeper` → `Custodian` | writes 16 files, removes 6 | refused: *"You are about to drop the Keeper table, which is not empty (45 rows)"* |
| Remove `Bulk` (163 rows) | removes its files | refused, so the table is left orphaned |
| Add a workflow to `Shelf` | ✓ | ✓ (`state` gets a default); removing it again is refused |

  - After the first two, the code expects columns the database does not have. The developer gets no warning from `module:gen` and no migration to edit.
- **Fix:** have `gen` diff the schema it is about to change and warn (or block) on destructive or required-column changes; offer `prisma migrate dev` migrations instead of `db push`; support `renamedFrom` hints.

#### F-36 · One transition with an optional time field makes every workflow dialog unsubmittable · W4
- **Trigger:** any transition with `pre.requireFields` naming an optional `time` field (edgec: `block` → `followUpAt`).
- **Evidence:**
  - In Chrome, the **`wait`** dialog (needs only a note) on a ticket in `IN_PROGRESS`: note typed, *Submit* clicked → **nothing is sent and no message is shown**.
  - The API accepts the same transition (201), so the block is purely client-side.
- **Cause:** the generated `<wf>-transition-dialog.tsx` has a single zod schema for all actions. It includes `followUpAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish()`, pre-filled from the row as `''`. The hidden field fails validation for every action (`emit/web.ts` ≈2168, 2400).
- **Fix:** build the schema per action (only that action's `requireFields`), and normalize `''` → `null` (see F-06).
- **Shipped:** none today; no shipped transition requires an optional time.

#### F-42 · The storefront lists and sells draft and archived products · W12
- **Trigger:** any `storefront` whose product entity has a lifecycle field. The storefront mapping has no way to say which products are published.
- **Evidence (amazonstore in project edge-g1b, runtime, reproduced twice):**
  - Anonymous `GET /amazonstore/shop/products` lists **34 products: 31 ARCHIVED, 1 DRAFT, 2 ACTIVE**.
  - An ARCHIVED product's page `/shop/p/<slug>` opens with **"Add to cart" enabled**.
  - A guest checkout of it → **201**, order `SO-MVGYPB5C`.
  - The rest of the shopper walk is clean:
    - the catalog renders;
    - an unknown slug shows "Product not found";
    - the empty cart renders, and an empty checkout offers no "Place order";
    - anonymous `/shop/account` goes to `/shop/login`;
    - no page errors and no 5xx.
- **Cause:**
  - `StorefrontDef` (`workflow.ts:243-254`) has no published predicate;
  - the public service starts from `where = {}` (`emit/api.ts:745-760`);
  - checkout (`emit/api.ts` ≈2541-2563, through the `buildCheckoutOrder` seam) does not check it either.
- **Fix:**
  - add `storefront.product.publishedWhen` (e.g. `{ status: 'ACTIVE' }`) and apply it to list, detail, shop files and checkout;
  - have `validateStorefront` require it when the product entity has a status enum.
- **Shipped:** amazonstore, the only storefront module.
- **Repro:** `bun tools/modctl/test/edge/debug/storefront.ts --web=<web url> --api=<api url>/apis/v1 --mod=amazonstore`.

#### F-44 · A label seam left as its stub crashes the whole list page, and install still reports success · W13
- **Trigger:** `seams: ['<field>Label']`, or an English `labels` rule, with no implementation in `<m>.defaults/`. The scaffold writes `throw new Error('unimplemented: <name>')`, and the generated column calls it for every row.
- **Evidence (runtime, shipped ecommerce in project edge-g2):**
  - `/ecommerce/product` shows **"Something went wrong — unimplemented: stockLabel"** for ADMIN and USER; the page is unusable.
  - `module:doctor ecommerce` says *"shippable: not yet"*, yet `project:create` prints *"✓ 27 file(s) written … 0 warning(s)"* and *"✓ installed ecommerce."*
- **Cause:**
  - `emit/scaffold.ts:183-195`: the stub throws;
  - `emit/web.ts:968-980`: the cell renderer calls the seam with no fallback;
  - `install` does not run the doctor's shippable check.
- **Fix:**
  - scaffold label stubs that return the raw value with a TODO instead of throwing (a label is presentation; the page should still work);
  - have `install` / `project:create` print doctor's "not yet shippable" items as warnings, or refuse without an explicit opt-in.
- **Shipped:** ecommerce (`Product.stockLabel`). Its Products page is broken as shipped.

#### F-45 · attendance and the generated modules fight over one shared file, and workforce cannot be installed · K
- **Trigger:** any project with the hand-written `attendance` module plus any generated module. That includes `workforce`, which requires attendance.
- **Evidence:**
  - **attendance installed last:** `project:create edge-att --modules=todo,attendance` prints *"✓ project edge-att ready"* (exit 0). But attendance's install copied the template app's old `api/src/common/pagination.ts` over the generator's, so the already-installed todo module now fails `tsc` with 8 errors (`TS2305`/`TS2724`: no exported member `paginated`, `periodSince`, `positiveOr`, `tally`).
  - **attendance installed first** (catalog G3: `attendance,workforce,…`): workforce's gen skips the file as *"hand-edited since it was last generated — skipped (pass --force to overwrite)"*, with the same 8 errors. `--force` would break attendance instead, because it imports `paginate`, which only the old copy has.
  - **Removal:** `module:remove attendance --dry` plans to delete `api/src/common/pagination.ts`, which every generated module imports.
  - **workforce's seed:** it sets `Employee.shiftId`, a column that `workforce.def.ts:21-24` says must be hand-added to `attendance.prisma`. Nothing adds it, so the seed throws *"Unknown argument `shiftId`"* and `project:create` exits 1. workforce is left half-installed, and the modules after it (factory, school, storeb2b, uber) never install.
- **Cause:**
  - `template/modules/attendance.config.ts:19` lists the shared `api/src/common/pagination.ts` among attendance's own files;
  - `copy.ts:19-30` overwrites unconditionally;
  - the generator's writer treats a file without its header as hand-edited;
  - workforce depends on a manual schema edit that no pin applies.
- **Fix:**
  - remove `common/pagination.ts` from attendance's manifest and move attendance onto the generator's helpers (or keep `paginate` and `paginated` in one shared file);
  - make `copyFiles` refuse to overwrite a file the generator or another module owns;
  - give workforce a pin that adds `shiftId` to `Employee`, or keep the assignment in a workforce-owned table.
- **Shipped:** attendance and workforce. Any project that combines attendance with a generated module fails to compile.

### Medium

#### F-37 · A required `image` / `file` field accepts an empty value
- **Evidence:** edgesec `Vault.scan: 'image'` (required). `POST` with `scan: ""` → **201**. edgea's browser form also submitted `cover: ""` for a required image without complaint.
- **Cause:** the write schema is `z.string()` with no `.min(1)` (`fields.ts` `writeZodLine`).
- **Fix:** emit `.min(1)` for required string-backed types (`string`, `image`, `file`, relation FKs).

#### F-38 · A block or list the user may not read loads forever
- **Evidence:** edgec CLIENT dashboard: the **"All tickets"** KPI tile (CLIENT may not list Ticket) stays a grey skeleton indefinitely. List pages render a 403 the same way, as "No results" or a skeleton.
  - Validation only warns for table/cards/queue variants (`workflow.ts` ≈1210), not kpi/chart/diagram.
  - `stats` and `diagram` blocks read `<subject>/workflow/counts`. That route is guarded by the workflow's **transition** roles (`emit/api.ts:1976, 2039-2041`), not by who may list the subject, so a read-only role never gets numbers.
  - **Shipped, both seen in Chrome:**
    - amazonstore USER dashboard: `orderFulfillment` diagram → `GET /amazonstore/orders/workflow/counts` **403**;
    - journal AUTHOR desk: `articleLifecycle` stats → `GET /journal/articles/workflow/counts` **403**. AUTHOR may list its own articles but runs no transition.
- **Fix:**
  - render query errors ("You don't have access" / "Couldn't load");
  - guard `workflow/counts` with the subject's list roles (applying the scope), not the transition roles;
  - make `validateWorkflows` reject any view block whose roles cannot read its data.

#### F-20 · Validation accepts definitions that fail Prisma, MySQL or TypeScript · V2–V7, V9, V10
All of these pass `validateDef` / `validateWorkflows` (so `module:doctor` says OK), then fail after files are written. Tier 1 probe ids in brackets.

| Area | Input | Failure |
|---|---|---|
| enums | value list with a duplicate, hyphen, space or leading digit [`enum-duplicate-values`, `enum-invalid-values`] | P1012 |
| | default not among the values [`enum-default-not-in-values`] | P1012 |
| | model named like a generated enum: `WidgetStatus`, `WidgetState` [`enum-model-collision`, `enum-subject-state-collision`] | P1012 |
| | `Widget.typeCode` + `WidgetType.code` share `WidgetTypeCode` [`enum-cross-field-collision`] | TS2322, the second model's values silently dropped |
| | enum field named `URL` [`enum-uppercase-field`] | P1012 |
| defaults | `text!unique` | *"Native type Text cannot be unique in MySQL"* |
| | `text=…` | MySQL *"TEXT column can't have a default value"* |
| | `int=1.5`, `money=9.99`, `datetime=2026-01-01`, `date=2026-01-01` | P1012 |
| | `int=99999999999` | MySQL invalid default |
| | `{type:'int', default:'abc'}` | `@default(NaN)` |
| | `{type:'boolean', default:'false'}` | silently becomes **`@default(true)`** |
| field names | `id`, `createdAt`, `updatedAt`, `createdById`, `<rel>Id` | P1012 duplicate field |
| | boolean/enum list fields named `page`, `limit`, `sort`, `q`, `from`, `own` | TS2300 duplicate parameter |
| | … named `delete` / `public` | TS1359 / TS1213 |
| | `fooBar` + `foo_bar` | TS2451 |
| | `constructor` | TS2353 |
| | `first-name`, `2fa` | P1012 |
| | `Name` next to `name` | MySQL duplicate column |
| model names | `User`, `Role`, `RefreshToken` | P1012, chassis clash |
| | `Prisma` | generate fails |
| | `Form` | TS2300 |
| | `Summary`, `List`, `Create` | TS2300 |
| | `WidgetCreate` | wrong types, TS2339 |
| | `APIKey` + `Apikey` | same file paths, silently overwritten |
| | lowercase `gadget` | JSX treats `<gadgetList>` as an HTML tag |
| | workflow subject named `Note`, `Action`, `Actor` | duplicate fields in `<Wf>Transition` |
| module names | `my-mod`, `my mod` | TS1005 syntax |
| | `2mod` | TS1005 |
| | `auth`, `schema`, `prisma`, `uploads` | generated files collide with chassis files; `--force` would overwrite them |
| workflow names | named after its subject model (`widget`) | TS2300 duplicate `WidgetController` |
| | named after one of its actions | TS2300 |
| | `delete` / `class` / `new` / `default` | TS1359 |
| | actions `history`, `legal`, `counts` | TS2393 |
| | action `constructor` | TS2392 |
| | cascade into an entity whose back-relation isn't `<subject>Id` [`wf-cascade-via-mismatch`] | TS2353 |
| roles | transition role `MANAGER` not declared (only a *warning*) | TS2345 |
| | def access `'admin'` / `'STAFF'` / `'ADMIN\|public'` | TS2345 |
| | role containing `'` | TS1005 |
| ui | `ui.search` on int/enum/date/boolean | TS2353 `contains` |
| | cards `titleField` of type date | TS2322 |
| | required field left out of `ui.form` | TS2741 |
| | `scope:'own'` block on a public list | TS2353 |
| | custom block component `Page` / `PageHeader` | TS2440 / TS2300 |
| | `ui.list: []` or entity without `ui` | TS7034, TS2739, missing `../money` |
| children | `as` equal to an existing field, or with a hyphen | P1012 |
| | `computed: ['category']` (a relation) | TS2559 |
| files | `image!unique`, object-form `{type:'image'}` / `{type:'file'}` | TS2305 `ImageField` not exported: the `forms` shared lib is only pulled in for the exact shorthand strings (`manifest.ts:249-255`) |
| scale | ~85+ string fields on one entity | MySQL *"Row size too large"* |
| | identifiers over 64 chars | MySQL *"Identifier name … is too long"* |

- **Fix:** move these checks into `validateDef` / `validateWorkflows`:
  - one reserved-name list (generated columns, query parameters, controller members, chassis models/modules, JS keywords);
  - identifier regexes for module, model, field and enum values;
  - per-type default coercion;
  - a name-claims map shared with F-17.
- Make unknown roles an error.

#### F-21 · Titles, labels and notes are pasted raw into generated code · V9
- **Evidence (Tier 1):**

| Input | Result |
|---|---|
| view block title or view nav label containing `"` [`inj-view-title-quote`] | TS1003 |
| nav `to: "wid'get"` | TS1005 |
| label band text with a backtick | TS1005 |
| cascade note with a backtick | TS1005 |
| band text `${process.pid}` | **compiles and executes in the browser** (`{`${process.pid}`}` in `widget.columns.tsx:23`) |

  - Def nav labels/sections, enum text labels and requireNote messages *are* escaped correctly.
- **Cause:** `emit/web.ts:880` (band template literal), `emit/web.ts` view titles (`title="${b.title}"`), `emit/api.ts:1879-1883` (cascade note).
- **Fix:** emit every authored string through `JSON.stringify` (or a JSX expression `{"…"}`). Never splice it into a template literal.

#### F-22 · Faceted filters never render · W1
- **Evidence:** edgea Specimen (Is Active, Is Featured, Tier, Mood) shows no filter controls for ADMIN or USER, though the emitter wires `meta.filterOptions` (`emit/web.ts` ≈839-854).
- **Cause:** the shared data-table toolbar no longer reads it (reverted in commit `d17110f`).
- **Fix:** restore `DataTableFacetedFilter` rendering from column meta.
- **Shipped:** all 19 modules have list pages with enum/boolean/state columns.

#### F-23 · Dates display one day early for users west of UTC · W3
- **Evidence (Chrome in `America/New_York`):** a row saved with `bornOn = 2024-03-10` shows **3/9/2024** in the table and cards, and today's row shows yesterday.
  - `datetime-local` values are sent without an offset, so the server parses them in *its* time zone.
- **Cause:** `@db.Date` is stored at UTC midnight and rendered with `new Date(x).toLocaleDateString()` (`fields.ts:510-515`, card renderer).
- **Fix:** render date-only values with `timeZone: 'UTC'` (or format the `YYYY-MM-DD` string directly); send datetimes with an offset.
- **Shipped:** 17 of 19 modules show a date-only field (all but ecommerce and storemarket).

#### F-24 · `expose: 'readonly'` still mounts create/update/delete routes · V8
- Tier 1 `acc-readonly-with-writes` emits `@Post()`, `@Patch(':id')`, `@Delete(':id')`.
- **Runtime (edgesec):** the "readonly" `Ledger` accepts `DELETE` from **USER (204)**.
- **Fix:** honour `expose` (emit no write routes for `readonly`), or reject write access on a readonly entity in validation.

#### F-25 · A model named `Option` silently breaks every relation picker in its module
- **Evidence:** Tier 1 `mdl-Option`: `GET /<m>/options/:id (OptionController)` shadows `/<m>/options/categories`, because the CRUD controller is registered before the options controller (`emit/api.ts` ≈2387).
- **Fix:** reserve `Option`, or mount options under a path a model can't take (`/<m>/_options/…`).

#### F-26 · A module whose dependency isn't installed crashes halfway · K
- **Evidence:** `rel-external-missing-module` and `catalog-workforce` (without attendance): `pin target not found: …/attendance.prisma`. This is thrown from `applyPins` **after** files were written.
- **Fix:** declare and check dependencies (external schemas) before writing.

#### F-27 · List-query edge cases · A9
- `?isActive=1` is treated as **false** (1 row instead of 48).
- `limit=100000` is not capped (160 rows returned).
- `?from=today&to=today` on a `datetime` date field misses rows from later today.
- **Fix:** accept `1|true`; cap `limit` (e.g. 100); make `to` inclusive to end-of-day for datetimes.

#### F-28 · Money label rules are ignored outside the table
- Label `money: {currency: 'EUR'}` is honoured in the table but KPIs and cards show `$`.
- `JPY` (and anything except USD/EUR/GBP) shows `$`.
- A null optional money cell shows `$0` instead of `—` when a label rule applies.
- **Cause:** `emit/web.ts` ≈898-904 and the hard-coded `$` in the card/KPI renderers.

#### F-29 · `module:remove` leaves storefront pages behind; `install --force` overwrites hand edits · K
- **Storefront pages:** `remove amazonstore --dry` plans 115 deletions and **none** under `web/src/app/(shop)/shop/**` (emitted at `emit/web.ts` ≈4794, outside the manifest globs). The orphaned pages import deleted modules.
- **`install --force`:** forwards `force` into `gen` (`commands/install.ts:82`), so hand-edited `[gen]` files are overwritten without a separate opt-in.

#### F-46 · Shipped seeds insert rows in parallel; on MySQL one deadlocked and aborted `project:create`
- **Evidence:**
  - Catalog G3 retry (`factory,school,storeb2b,uber`, fresh database): `seedFactory` failed with **P2034** *"Transaction failed due to a write conflict or a deadlock"* (`modelName: 'Operator'`). `project:create` exited 1, with the later modules uninstalled.
  - The identical retry passed. It is a race, not a data error.
- **Cause:** `template/modules/factory.defaults/api/prisma/seed-factory.ts:141` creates several `Operator` rows on the same production line inside one `Promise.all`. Prisma's MariaDB adapter does not retry P2034.
  - 12 of the shipped seeds use the same pattern (`seed-cloud`, `clinic`, `airbnb`, `events`, `delivery`, `gym`, `realty`, `factory`, `school`, `restaurant`, `uber`, `todo`).
  - `project:create` re-runs the whole seed after every module install, so each project runs these many times.
- **Fix:** create dependent rows sequentially, or with `createMany`; or wrap the seed in a transaction with a P2034 retry. Have `project:create` report which module's seed failed and continue or roll back cleanly.

### Low

- **F-30 `doctor` reports compute seams as missing for shipped modules.** It reports amazonstore *"shippable: not yet · compute seam defaults (4 computed fields)"* although they ship. It checks the pre-`seams/` path (`commands/doctor.ts:193`).
- **F-31 `fill` counts placeholder stubs as implemented.** It reports *"nothing to do (6 … all present)"* for journal while all 6 seams still `throw new Error('unimplemented: …')`.
- **F-32 Late validation.** `'string!'`, `'int=abc'`, `'boolean=yes'` and `'time=09:00'` pass `validateDef` (doctor OK) and then crash inside the emitters (6 CRASH probes). `ui.dateField` naming an object-form datetime is wrongly *rejected*.
- **F-33 Name labels.** A first+last label with a null last name renders `"Cher null"` in tables (`part.columns.tsx`). Picker search matches one column at a time, so "Grace Hopper" finds nothing.
- **F-34 Cosmetic naming.**
  - Routes pluralise naïvely: `persons`, `childs`, `serieses`.
  - Column headings come from field names: "Price Cents", "Count Opt".
- **F-35 Pages reachable without access.** The PurchaseLine page (nested-only child, list ADMIN only) is reachable by USER through its URL and renders an error-filled empty table (`403 GET /edgeb/purchase-lines`).
- **F-39 Workflow state labels are ignored.** `labels.<Subject>.state` tone/text validate but are not used. edgec Tickets shows CLOSED in red and DONE in orange, although only BLOCKED was set to red; the `IN_PROGRESS` → "Working" text never appears. Colours follow the state's position in the list.
- **F-40 An unimplemented English guard/effect returns a bare 500.** edgec `qa` (effect left as an English sentence) → `500 Internal server error` (`unimplemented: effectQa` in the server log only). Expected for an unfinished seam, but the user gets no hint. `doctor` / `fill` should block "shippable" (see F-31).

---

## 4. What works (verified)

- **Regeneration:** byte-stable (`module:gen --check`: 0 changes on an unchanged def). The replicated pipeline is byte-identical to the CLI.
- **Field types:** all 12 types × required / optional / unique / default (except the defaults in F-10, F-20) compile, migrate, and **round-trip exactly** through the API. That covers string, text, int, money, boolean, date, datetime, time, enum, relation, image and file.
- **Access:** the role × operation matrix (ANON / ADMIN / USER, plus custom roles in edgec) matches the definition on every list, summary, detail, create, update and delete route tested. `'ADMIN|'` is handled safely.
- **System fields:** `id`, `createdById` and computed fields sent by a client are ignored on create.
- **Nested writes and computed totals:** purchase order + lines + server-computed total work.
- **Relation labels:** fallbacks (`name`, `code`, first+last, id-only) render.
- **Schema features:** unique 1:1, Cascade / NoAction / Restrict and expose-none picker targets are all clean.
- **Workflows:** 12 states, self-loops, `requireNote`, `requireFields` of every type, `range`, `relatedState`, `stamp` and `cascade` compile clean.
  - At runtime (edgec, 14 ticket transitions + project archive), every transition succeeds for allowed roles, and USER gets 403.
  - A missing note or field → 400; an illegal source state → 409.
  - Stamps are set and one history row is written per move.
  - The project → ticket cascade runs, and `workflow/counts` works.
- **Scoped reads:** a scoped role lists only its own rows, gets 404 on another principal's row, and 403 when its login has no principal record. Create re-stamps the owner.
- **Stale files:** removed correctly on entity rename/removal.
- **Text handling:** unicode/Urdu/emoji in labels, titles and data; HTML in labels is escaped by React; JS keywords as enum values or string field names; model names `Class`, `Order`, `Group`, `Event`, `File`, `Image`, `Date`, `Map`, `Record`, `Error`, `Transition`.
- **Catalog:** 18 of 19 shipped modules are clean in Tier 1 on their own. `workforce` needs `attendance`, and with attendance installed it still fails (F-45).
  - At runtime, 18 modules install and boot together in collision-free groups with **0 tsc errors**.
  - Every sidebar page renders for every role without crashing, except ecommerce Products (F-44). Two dashboards have one block that never loads (F-38).
  - Module guards correctly refuse illegal workflow moves (43 refusals for generated data).
  - library's own rules all pass the reference `test_library.py`.
  - The storefront's cart, checkout, not-found and login redirects behave (F-42 aside).

---

## 5. Hypothesis status

| ID | Hypothesis (from the read-only exploration) | Status | Where |
|---|---|---|---|
| V1 | Two links to one model / self / mutual links → invalid schema | **CONFIRMED** | Tier 1 (5 probes) · F-13 |
| V2 | Enum name / value / default problems | **CONFIRMED** | Tier 1 · F-20 |
| V3 | Bad defaults pass validation | **CONFIRMED** (incl. `'false'` → `@default(true)`) | Tier 1 · F-10, F-20 |
| V4 | Field names that collide with generated names | **CONFIRMED** (+ `owner`, F-16) | Tier 1 · F-16, F-20 |
| V5 | Model names that collide with chassis or generated names | **CONFIRMED** (+ `Option` route shadow) | Tier 1 · F-20, F-25 |
| V6 | Module names: syntax / chassis overwrite | **CONFIRMED** for `my-mod`, `2mod`, `my mod`, `auth`, `schema`, `prisma`, `uploads`; `users`, `common`, `admin`, `class`, `shop`, `health` are clean | Tier 1 · F-20 |
| V7 | Workflow / action names; cascade `via` | **CONFIRMED** | Tier 1 · F-20 |
| V8 | Unknown roles / empty access / readonly writes | **CONFIRMED**, empty access and readonly at runtime | Tier 1 + edgesec · F-01, F-24 |
| V9 | Raw string interpolation | **CONFIRMED** for view titles, view nav labels, nav `to`, band text (backtick and `${}`), cascade notes. **REFUTED** for def nav labels/sections, enum text labels, requireNote messages (escaped) | Tier 1 · F-21 |
| V10 | ui config type errors | **CONFIRMED** (+ `ui.list: []`, entity without `ui`) | Tier 1 · F-12, F-20 |
| V11 | Children / computed / files / storefront | **CONFIRMED**: computed relation key, `image!unique`, storefront `prisma.customer`; **NEW**: compute-seam imports, storefront seams not scaffolded. **REFUTED**: grandchildren (validation rejects them in both orders, with a clear message) | Tier 1 · F-14, F-15, F-20 |
| A1 | `=now` defaults and `''` for optional date/link → 500 | **CONFIRMED** (+ optional time → 400; required link `''` → 500) | edgea, edgeb, edgec · F-06, F-10 |
| A2 | No Prisma error mapping | **CONFIRMED** (P2002, P2003, P2000, range) | all fixtures · F-09 |
| A3 | Link / state / variant columns not sortable | **CONFIRMED** in API and browser | all fixtures · F-11 |
| A4 | Pickers leak across roles / scopes | **CONFIRMED**, also in shipped library and journal | edgec, edge-g1b, edge-g2 · F-04 |
| A5 | Scoped role reassigns ownership | **CONFIRMED** via update and via `requireFields`, also in shipped storemarket, storeb2b and journal. Nested-child path not exercised | edgec, edge-g2, edge-g3c · F-03 |
| A6 | Mass assignment beyond the form | **CONFIRMED** for role-variant forms: a library MEMBER stores `issuedAt`, `returnedAt` and `fineCents`, which its form hides. **REFUTED** for system/computed fields (ignored on every entity) | all fixtures + edge-g1b · F-43 |
| A7 | Public whitelist bypass; file keys reusable | **CONFIRMED**, also in shipped airbnb, events, ecommerce, uber (whole rows, no whitelist declared) and amazonstore/journal files | edgec, edgesec, catalog · F-19, F-02 |
| A8 | Anonymous create on an audited entity → 500 | **REFUTED**: returns 201 with `createdById: null`. This works by accident: for guests the guard leaves `request.user = false`, and `false.id` is `undefined`. The scoped-public variant was not run. | edgec |
| A9 | `?bool=1`, uncapped `limit`, date ranges, `period=today` | **CONFIRMED** for `?bool=1`, `limit`, `to=` on datetime. **NOT REPRODUCED** for `period=today` on a date field (passed at the time of day we ran) | edgea, edgeb · F-27 |
| A10 | Cascade `field` check; nested writes drop grandchildren / wipe child history | **NOT RUN** (grandchildren are rejected by validation; no child-workflow fixture at runtime) | — |
| W1 | Faceted filters never render | **CONFIRMED** | browser · F-22 |
| W2 | Untouched edit rewrites nulls | **CONFIRMED** | browser + API · F-07 |
| W3 | Datetime edit truncates; dates a day early | **CONFIRMED** | browser · F-07, F-23 |
| W4 | Optional time blocks the transition dialog | **CONFIRMED** in both ordinary forms and workflow dialogs | browser · F-06, F-36 |
| W5 | Failed save closes the dialog | **CONFIRMED** | browser · F-08 |
| W6 | MoneyInput mangles typing | **CONFIRMED** | browser · F-05 |
| W7 | State label tone/text ignored | **CONFIRMED** | browser · F-39 |
| W8 | Blocks for roles without access; nav problems | **CONFIRMED** for the endless-loading KPI (edgec) and the workflow-counts blocks in shipped amazonstore and journal. The catalog runs opened every sidebar link of every role; only F-38 and F-44 pages failed | browser · F-38, F-44 |
| W9 | List errors shown as empty; view tables stop at 50 | **CONFIRMED** for errors shown as empty/skeleton. **NOT RUN** for the 50-row truncation | browser · F-38 |
| W10 | Pickers share search state / can't be cleared | **INCONCLUSIVE** (picker automation unreliable) | — |
| W11 | SVG uploads served inline (XSS) | **CONFIRMED**: a USER-uploaded SVG runs script in the app origin when an ADMIN opens it, and reaches `GET /users` (200) | edge-g1 · F-41 |
| W12 | Storefront runtime breaks | **CONFIRMED (new shape)**: draft and archived products are listed and can be bought. **REFUTED** for an empty cart, an unknown slug, `$NaN` and redirect loops (all behave) | edge-g1b · F-42 |
| W13 | Unimplemented label seams crash the list | **CONFIRMED** in the shipped ecommerce module: the Products page shows "unimplemented: stockLabel" | edge-g2 · F-44 |
| K1–K4 | doctor path, storefront pages on remove, `fill` stubs, `install --force` | **CONFIRMED** | F-29, F-30, F-31 |

---

## 6. Catalog impact

Every shipped module was checked two ways:

- **Static reach** (`report/catalog.ts`): the generator's own normalizers decide, from each module's definition, which findings it can trigger and where.
- **Runtime:** the modules were installed into collision-free projects and run through the same API smoke, plus a light browser pass. For ADMIN and each role the module uses, the pass visits every page the role can reach from its sidebar, checks the render, clicks every sortable header, and opens and cancels the create dialog.

### 6.1 Installs

| Project | Modules | `project:create` | tsc errors (api / seed / web) |
|---|---|---|---|
| G1 | airbnb, delivery, clinic, amazonstore, library, todo, events | ✓ | 0 / 0 / 0 |
| G2 | realty, gym, journal, restaurant, storemarket, cloud, ecommerce | ✓ | 0 / 0 / 0 |
| G3 | attendance, workforce, factory, school, storeb2b, uber | **✗** workforce's seed crashes; factory, school, storeb2b, uber never install (F-45) | 8 / 1 / 0 |
| G3 retry | factory, school, storeb2b, uber | **✗** first try: factory's seed deadlocked (F-46). ✓ on the second try | 0 / 0 / 0 |
| order check | todo, then attendance | prints "ready", but todo no longer compiles (F-45) | 8 / – / – |

G1 ran as four projects (`g1`, `g1b`, `g1c`, `g1d`). Headless Chrome sometimes exits by itself (`exitCode=0`) a few seconds into a run, and the browser driver under bun does not notice. The harness now detects this and restarts Chrome. Each module is reported from its last complete run; Appendix B marks the superseded rows.

### 6.2 Results per module

| Module | API checks failed | Browser checks failed | Findings seen at runtime |
|---|---|---|---|
| airbnb | 38 / 362 | 9 / 38 | F-06, F-07, F-09, F-10, F-11, F-19, F-22, F-27 |
| amazonstore | 80 / 683 | 30 / 107 | F-02, F-06, F-07, F-09, F-11, F-22, F-27, F-38; storefront F-42 |
| clinic | 30 / 467 | 12 / 51 | F-07, F-09, F-11, F-22, F-27 |
| cloud | 52 / 773 | 17 / 71 | F-06, F-07, F-09, F-11, F-22, F-27 |
| delivery | 80 / 1001 | 28 / 121 | F-06, F-07, F-09, F-11, F-22, F-27 |
| ecommerce | 13 / 210 | 3 / 9 | F-06, F-07, F-09, F-11, F-19, F-22, F-27, **F-44** (Products page crashes) |
| events | 7 / 97 | 4 / 19 | F-09, F-11, F-19, F-22 |
| factory | 42 / 490 | 22 / 109 | F-06, F-07, F-09, F-11, F-22, F-27; seed F-46 |
| gym | 33 / 553 | 12 / 48 | F-06, F-07, F-09, F-10, F-11, F-22, F-27 |
| journal | 34 / 451 | 28 / 81 | F-02, **F-03**, **F-04**, F-06, F-07, F-09, F-11, F-22, F-27, F-38 |
| library | 22 / 287 | 17 / 80 | **F-04**, F-06, F-07, F-09, F-11, F-22, F-27, **F-43** |
| realty | 31 / 544 | 12 / 49 | F-06, F-07, F-09, F-11, F-22, F-27 |
| restaurant | 49 / 666 | 15 / 56 | F-06, F-07, F-09, F-10, F-11, F-22, F-27 |
| school | 27 / 398 | 10 / 49 | F-07, F-09, F-11, F-22 |
| storeb2b | 26 / 324 | 16 / 71 | **F-03**, F-07, F-09, F-11, F-22 |
| storemarket | 27 / 339 | 17 / 47 | **F-03**, F-07, F-09, F-11, F-22, F-27 |
| todo | 12 / 133 | 7 / 30 | F-06, F-07, F-09, F-11, F-22, F-27 |
| uber | 27 / 248 | 6 / 31 | F-06, F-07, F-09, F-11, F-19, F-22, F-27 |
| workforce | not installable | — | F-45 |
| attendance (hand-written) | — | — | F-45 (breaks every generated module it is installed with) |

**Totals:** 18 runnable modules, **897 failed of 9,093 checks** (API 630 / 8,026; browser 265 / 1,067). Every failure is accounted for:
- 852 belong to findings in §3;
- 43 are workflow paths that a module's own guard refused for the generated test data, e.g. *"Check-out must be at least one night after check-in"* or *"vendor is suspended — the order cannot be accepted"*. These are the guards working as designed;
- 2 are harness timeouts.

**Reference check:** `test_library.py`, written earlier in this session against the library app, passes 22 of 23 against the same build. The one failure is a row-count assertion that the smoke's extra rows invalidate. It agrees with the smoke: library's own rules (owner stamping, issue/return, stock, fines) work, and its failures are the generic ones above.

### 6.3 Which findings each shipped definition can reach

○ *n* = reachable from the definition in *n* places · **●** = also seen failing at runtime. The light browser pass types into no forms, so F-05, F-06b and F-23 show ○ only; the fixtures prove them (§3).

Findings not in the table apply to every module (F-08, F-09, F-27, F-41) or to none in the shipped catalog (F-01, F-12, F-13, F-16, F-24, F-28, F-36, F-37, F-39). Per-module evidence is in `tools/modctl/test/edge/.out/catalog-matrix.md`.

| Module | F-02 | F-03 | F-04 | F-43 | F-05 | F-06 | F-06b | F-07 | F-10 | F-11 | F-14 | F-15 | F-19 | F-22 | F-23 | F-29 | F-38 |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| airbnb |  |  |  |  | ○ 2 |  | ○ 3 | **●** 4 | **●** 2 | **●** 4 |  |  | **●** 3 | **●** 3 | ○ 2 |  |  |
| amazonstore | **●** 1 |  |  |  | ○ 4 | **●** 5 | ○ 10 | **●** 13 |  | **●** 14 | ○ 4 | ○ 1 |  | **●** 11 | ○ 1 | ○ 1 | **●** 1 |
| clinic |  |  |  |  | ○ 2 |  | ○ 5 | **●** 6 |  | **●** 6 |  |  |  | **●** 5 | ○ 6 |  |  |
| cloud |  |  |  |  | ○ 6 | **●** 2 | ○ 6 | **●** 4 |  | **●** 8 |  |  |  | **●** 7 | ○ 7 |  |  |
| delivery |  |  |  |  | ○ 11 | **●** 3 | ○ 10 | **●** 14 |  | **●** 13 |  |  |  | **●** 10 | ○ 4 |  |  |
| ecommerce |  |  |  |  | ○ 1 | **●** 1 |  | **●** 1 |  | **●** 1 |  |  | **●** 2 | **●** 1 |  |  |  |
| events |  |  |  |  |  |  |  |  |  | **●** 1 |  |  | **●** 1 | **●** 1 | ○ 1 |  |  |
| factory |  |  |  |  | ○ 2 | **●** 5 | ○ 3 | **●** 7 |  | **●** 6 |  |  |  | **●** 6 | ○ 4 |  |  |
| gym |  |  |  |  | ○ 2 |  | ○ 4 | **●** 6 | **●** 1 | **●** 6 |  |  |  | **●** 5 | ○ 4 |  |  |
| journal | **●** 1 | **●** 1 | **●** 5 |  |  | **●** 2 | ○ 3 | **●** 4 |  | **●** 7 |  |  |  | **●** 3 | ○ 4 |  | **●** 1 |
| library |  |  | **●** 2 | **●** 1 |  |  | ○ 3 | **●** 3 |  | **●** 3 |  |  |  | **●** 3 | ○ 2 |  |  |
| realty |  |  |  |  | ○ 4 | **●** 1 | ○ 6 | **●** 6 |  | **●** 7 |  |  |  | **●** 5 | ○ 5 |  |  |
| restaurant |  |  |  |  | ○ 5 | **●** 1 | ○ 4 | **●** 8 | **●** 1 | **●** 7 |  |  |  | **●** 6 | ○ 1 |  |  |
| school |  |  |  |  |  |  | ○ 5 | **●** 5 |  | **●** 6 |  |  |  | **●** 4 | ○ 4 |  |  |
| storeb2b |  | **●** 2 |  | ○ 1 | ○ 2 |  | ○ 3 | **●** 2 |  | **●** 4 |  |  |  | **●** 2 | ○ 2 |  |  |
| storemarket |  | **●** 2 |  | ○ 1 | ○ 2 |  | ○ 1 | **●** 2 |  | **●** 4 |  |  |  | **●** 3 |  |  |  |
| todo |  |  |  |  |  | **●** 2 | ○ 1 | **●** 3 |  | **●** 2 |  |  |  | **●** 2 | ○ 1 |  |  |
| uber |  |  |  |  | ○ 1 | **●** 1 |  | **●** 4 |  | **●** 2 |  |  | **●** 1 | **●** 3 | ○ 1 |  |  |
| workforce |  |  |  |  |  |  | ○ 1 | ○ 1 |  | ○ 2 |  |  |  | ○ 2 | ○ 2 |  |  |

### 6.4 What the catalog runs added

- **New findings that only showed up in the catalog:**
  - F-41: SVG stored XSS, every project;
  - F-42: the storefront sells archived products;
  - F-43: library members write hidden loan fields;
  - F-44: ecommerce's Products page crashes;
  - F-45: attendance/workforce cannot be installed with generated modules;
  - F-46: factory's seed can deadlock.
- **Fixture findings confirmed in shipped modules:**
  - F-03: storemarket, storeb2b and journal; every scoped role with update access can hand rows away;
  - F-04: library, journal;
  - F-19: airbnb exposes reviewer and guest e-mails; also ecommerce, events, uber;
  - F-38: amazonstore, journal;
  - F-02: amazonstore product images, journal manuscripts;
  - F-10: airbnb, gym, restaurant.
- **Definition choice worth a warning:** airbnb `Favorite` is `public` for list, detail, create *and* delete. Any anonymous caller can read every guest's e-mail and delete anyone's favourite. The module asked for it, but nothing warns about `public` writes or public reads without `ui.public`.

---

## 7. Limitations

- **Single environment:** one machine, one browser (headless Chrome 155), one MySQL (8.0), and a Next dev server, not a production build.
- **Browser coverage:**
  - On the fixtures, browser checks cover page rendering, sortable headers, create forms, untouched edits and one workflow dialog per list.
  - Catalog modules got a light pass only: render, sortable headers, and opening/cancelling the create dialog, for each role on the pages in its own sidebar.
  - Not covered: every dialog, drag/drop, mobile layouts.
- **Browser driver:** the system Chrome sometimes exits by itself (`exitCode=0`) seconds into a run, and Playwright under bun keeps reporting it as connected. The harness now restarts Chrome after a 90–150 s timeout. Two route checks were lost this way (todo's list, storeb2b's quotes) and are recorded as harness errors, not findings.
- **Harness bugs found and fixed along the way:**
  - In an aborted first G1 run, roles from other modules opened every page, which inflated failure counts. That run was discarded.
  - Optional user links were not set on scope principals, so amazonstore's CUSTOMER looked denied. Re-run as `g1d`.
  - Late responses to a previous page's sort clicks were attributed to the next page. Those few rows are classified as F-11 in §6.
  - **Correction, found 2026-10-21:** the API smoke's untouched-form payload ("create FORM") also sent optional fields that the entity's `ui.form` leaves out. 5 of the 32 "create FORM" 500s came only from such fields: library `Loan`, amazonstore `Customer`, journal `Article` and `Review`, uber `Driver`. F-06 still holds (the other 27 cases and the browser runs), but library's F-06 entry in §6.2 rests only on this artifact. The smoke now sends only the form's own fields.
- **Not run at runtime:** workforce (cannot be installed, F-45). attendance is hand-written, so only its install interaction was tested.
- **Pickers:** one Keeper picker interaction could not be driven reliably and is marked inconclusive. The behaviour it would have shown (an empty optional relation → 500) is proven at API level.
- **Time zones:** only `America/New_York` (browser) and New York server time were exercised.
- **No regression suite:** the harness is new, untracked test code. No generator code was changed.

---

## Appendix

The raw tables are in a separate file: [`2026-10-20-generator-edge-case-appendix.md`](2026-10-20-generator-edge-case-appendix.md). It is generated by `bun tools/modctl/test/edge/report/build.ts` and contains:
- **A:** every Tier 1 probe with its result and first error;
- **B:** every failed check of every Tier 2 / Tier 3 run, with superseded catalog rows marked;
- **C:** the lifecycle steps.

The catalog matrix with per-module evidence is generated by `bun tools/modctl/test/edge/report/catalog.ts` (`.out/catalog-matrix.md`).

**Artifacts** (gitignored, under `tools/modctl/test/edge/.out/`):
- `tier1/` per-probe JSON;
- `tier2/<run>/` `checks.json`, `result.json`, `create.log`, `dev.log`, `shots/*.png`, `module-files.tgz`;
- `storefront/` shopper-walk screenshots and results;
- `lifecycle/`.
