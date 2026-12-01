# App spec format v2 — what the app generator takes

The app generator (`tools/modctl`, app mode) turns **one manifest plus any number of workflow
files** into a complete, running web application:

- a MySQL schema,
- a NestJS API with RBAC, row ownership, workflows, timers and notifications,
- a Next.js storefront, customer account and back office,
- demo data.

Everything app-specific is JSON. There is no JavaScript in a spec and no hand-written code in the
generated app. Behaviour is compiled to typed TypeScript at generation time, so the TypeScript
compiler double-checks what the validator already checked.

| File | Required | Describes |
|---|---|---|
| `specs/<app>/<app>.manifest.json` | yes | `app` (name, title, currency, ports), `backend` (roles, data model, access, settings), `frontend` (theme, design, surfaces, navigation, pages, blocks, flows, labels, text) |
| `specs/<app>/workflows/*.workflow.json` | yes (zero or more files) | Behaviour: state machines, procedures, reusable fragments, plus the `checkout` and `registration` capabilities |
| `specs/<app>/seed/users.json` | no | Staff accounts |
| `specs/<app>/seed/catalog.json` | no | Reference data, as records keyed by a natural key |
| `specs/<app>/seed/scenarios.json` | no | Business events replayed through the running API, which gives the app a realistic history |

```bash
bun run app:check  <app>            # validate everything; writes nothing
bun run app:create <app>            # new project gen-projects/<app>: code + database + seed + scenarios
bun run app:gen    <app> [--seed]   # regenerate into the existing project, then prisma db push (+ seed)
bun --cwd gen-projects/<app> dev    # run the web app and the API together
bun run app:schemas                 # rewrite the JSON Schemas used for editor autocomplete
```

The reference app is **ShopCart** (`specs/shopcart/`). It has:

- 18 entities;
- 7 state machines and 7 procedures;
- the checkout and registration capabilities;
- 43 pages plus a checkout flow.

It is a working example of every feature on this page.

**NORDE** (`specs/norde/`) is the same backend, workflows and catalog with a different frontend
manifest: its own design (§4.7), chrome, routes, copy and pages. The two apps look nothing alike;
the difference is the manifest alone.

**VOLT** (`specs/volt/`) is a different business, a fitness studio, with its own data model and
workflows: classes, bookings with a waitlist, memberships, check-in. Every one of its screens is
written in the manifest as a view (§4.9), down to the elements and classes, and compiled into the
app's own code. That includes sign-in, the three-step join wizard, the header and the footer.
**EMBER**, **AFTERGLOW**, **FOUNDRY**, **Fluff & Co.** and **ATLAS** (`specs/ember`, `afterglow`,
`foundry`, `fluff`, `atlas`) are five more businesses written the same way, each with its own look and
flows ([GENERATOR.md](GENERATOR.md) §6).

How the generator turns these files into a project, and the full list of templates it reuses, is in
[GENERATOR.md](GENERATOR.md). Every word the UI shows is listed in [TEXT.md](TEXT.md).

**Contents**

1. [Conventions](#1-conventions)
2. [The manifest: `app`](#2-the-manifest-app)
3. [The manifest: `backend`](#3-the-manifest-backend)
4. [The manifest: `frontend`](#4-the-manifest-frontend)
5. [Workflow files](#5-workflow-files)
6. [Steps](#6-steps)
7. [Expressions, predicates and templates](#7-expressions-predicates-and-templates)
8. [Runtime semantics](#8-runtime-semantics)
9. [The generated API](#9-the-generated-api)
10. [Seed files](#10-seed-files)
11. [Validation](#11-validation)
12. [A minimal complete example](#12-a-minimal-complete-example)
13. [Checking a generated app](#13-checking-a-generated-app)

---

## 1. Conventions

| Thing | Case | Example |
|---|---|---|
| Model (entity) names | PascalCase | `Order`, `ProductVariant` |
| Fields, actions, procedures, workflow names, aliases | camelCase | `placedAt`, `startProcessing`, `orderFulfillment` |
| States, enum values, roles, groups | SCREAMING_SNAKE | `PENDING_PAYMENT`, `FULFILLMENT` |
| Page and flow ids | kebab-case | `admin-order`, `checkout` |

**Role expressions.** Any key that takes roles (`api.list`, `transition.roles`, `page.roles`, …)
takes a string such as `"FULFILLMENT|ADMIN|@STAFF"`.

- Roles are separated by `|`.
- `@NAME` expands a group declared in `backend.groups`.
- `system` is only allowed in transition roles. It means the action can be fired by another
  workflow or a timer.
- Every access rule is **deny by default**. An operation with no roles is closed, even to `ADMIN`.

**Money.** The `money` type is an integer number of minor units (cents). The currency comes from
`app.currency`. Arithmetic never uses floats.

**Durations.** Durations are ISO-8601 strings (`PT30M`, `P30D`, `-PT24H`) or a reference to a
`duration` setting (`"$settings.returnWindow"`).

**Strict keys.** Every object is strict: an unknown key is an error, never silently dropped.

**The house format.** Spec files are compact JSON: whatever fits in 120 columns stays on one line, a view node
keeps its other keys on its first line with its `children` below (it reads like a line of HTML), and a node of
short values stays on one line however long. `bun run app:fmt <app>` rewrites a spec this way (`--check` lists
the files that aren't). A model writing a spec pays for every line break and indent, so write specs in this style.

**Images by reference.** A photo is `"unsplash:<photo id>"` (the id from `images.unsplash.com/photo-<id>`)
anywhere an image goes: a view's `img.src`, a block's image, a seed row's field. The kit turns it into a URL at the
size the place that draws it needs, with a `srcset`; full `https://` URLs and `/paths` work too. Icons are
[lucide](https://lucide.dev/icons) names. Nothing in a spec draws an icon or embeds an image.

**Editor support.** Add a `"$schema"` key to get autocomplete and inline errors:

| File | `$schema` value |
|---|---|
| Manifest | `"../../tools/modctl/schema/app/manifest.v2.schema.json"` |
| Workflow files | `"../../../tools/modctl/schema/app/workflow.v2.schema.json"` |
| Seed files | `"../../../tools/modctl/schema/app/seed.v2.schema.json"` |

**Third-party integrations are not built yet.** A spec that asks for one is refused with what the app does
instead, never with a bare "unknown key":

| Asked for | What the app does instead |
|---|---|
| Sign-in with Google, Apple, Microsoft, GitHub or SSO | email and password; magic links with the account features |
| Confirming an email at sign-up | none: `auth.verify` is still read, so older specs stay valid, and ignored (2026-12-01); a person who signs up is in at once |
| Two-factor sign-in | none: `auth.twoFactor` is still read, so older specs stay valid, and ignored (switched off in every app, 2026-12-01) |
| A real payment provider (Stripe, PayPal …) | simulated payments: the `checkout` capability takes a test card and keeps the records |
| A real email provider (SMTP, Resend, SES …) | the Outbox and the dev Mailbox (`backend.emails`, §3.4) |
| Text messages, WhatsApp, phone push | notifications in the app and by email (`notify.channels`, §6) |
| Webhooks from other services; HTTP calls out | API keys for machines (later); steps, procedures and background jobs inside the app |
| Google or Outlook calendar sync | calendar files and a feed (later) |
| Geocoding, routes, places search | an `address` field typed in, a `geo` point picked on the map, straight-line distances |
| Cloud storage or a CDN | files on the app server's disk (file and image fields, attachments) |
| A captcha service | a hidden honeypot field and rate limits |
| AI features | none yet: it will be the first integration, through a server-side adapter |

---

## 2. The manifest: `app`

```jsonc
{
  "$schema": "../../tools/modctl/schema/app/manifest.v2.schema.json",
  "version": 2,
  "app": {
    "name": "shopcart",            // one lowercase word: project folder, DB name (<name>_db), API prefix /<name>/…
    "title": "ShopCart",           // browser title, emails, notifications
    "description": "Online store",
    "currency": "USD",             // ISO 4217; every money field is formatted with it
    "locale": "en-US",             // number/date formatting
    "timezone": "UTC",
    "dev": { "webPort": 3300, "apiPort": 3301 }
  },
  "backend": { … },
  "frontend": { … }
}
```

- **`timezone`** is where the business is. Everything the server works out or writes uses it: what "today" and
  "this month" are, schedules (§5.12), timers at a clock time, dates in notifications and emails. Pages show times
  in the viewer's own zone.
- **`money: "int64"`** (beside `currency`) keeps money in 64 bits, for amounts past 21 million in major units. Choose
  it for a new app: it changes every money column. It can't be combined with `checkout`, `stay` or `dispatch`.

---

## 3. The manifest: `backend`

```jsonc
"backend": {
  "roles":    [ { "name": "FULFILLMENT", "label": "Fulfillment", "staff": true } ],
  "groups":   { "STAFF": "ADMIN|CATALOG_MANAGER|FULFILLMENT|SUPPORT", "OPS": "ADMIN|FULFILLMENT|SUPPORT" },
  "scopes":   [ … ],
  "settings": { … },
  "entities": [ … ],
  "emails":   { … },   // §3.4
  "reports":  { … },   // §3.5
  "reads":    { … }    // §3.5
}
```

### 3.1 Roles, groups and scopes

**Roles.** `ADMIN` and `USER` always exist; they come from the auth chassis. List your own roles
under `roles`. `staff: true` marks back-office roles, which can sign in to the console surface.

**Scopes (row ownership).** A scope makes a role see only its own rows:

```json
"scopes": [{
  "role": "CUSTOMER",
  "principal": "Customer",
  "userField": "user",
  "entities": [ { "entity": "Order", "via": "customer" }, { "entity": "Address", "via": "customer" } ]
}]
```

| Key | Meaning |
|---|---|
| `principal` | The entity that represents a signed-in person of that role. Here, `Customer`. |
| `userField` | Its relation to the chassis `User`. Here, `Customer.user`. |
| `entities[].via` | The relation from each scoped entity to the principal. It may be optional (a guest's order has no owner, and only staff see it). It may also be a **path** of up to four relations that ends at the principal (`"appointment.patient"`: an invoice is the patient's whose appointment it is), or a **list** of them (`["sender", "recipient"]`: a message is its sender's and its recipient's). On create, the first one that points straight at the principal is filled in with the caller. |
| `entities[].reads` | `"all"`: every person of the role reads every row (a community's posts, its comments), and the scope limits only what they change, delete or move: their own. Creates still stamp the owner. |
| `entities[].through` | Instead of `via`: the relation to a row this role already owns, for the parts of it (`{ "entity": "OrderLine", "through": "order" }`). The parent must come earlier in the list. |

`"principal": "User"` (no `userField`) is for rows that point straight at the signed-in account, with no
profile entity (`{ "entity": "Note", "via": "author" }`, where `Note.author` is a relation to `User`).

What the generated API enforces for the scoped role:

- **Lists** contain only the person's own rows.
- **Detail reads** of another person's row return **404**, not 403. This avoids revealing that the
  record exists.
- **Creates** fill the owner relation automatically. The client never sends it, and generated forms
  hide that field for the scoped role. A row owned `through` a parent names that parent, which must be
  the person's own (404 otherwise).
- **Updates** can never move a row to another owner.
- **Every id a request sends** names a row the caller could read (S2): a relation in a create or an update, a `ref`
  input of an action (checked against its `where` too), a field sent with a transition, a card's neighbours on a
  board. Another person's row answers 404 with the field named (`{ "errors": [{ "path": ["appointment"] }] }`), as
  if it didn't exist. A trigger or a timer keeps the `where` and skips the ownership part.

**Row filters (`rows`, on an entity).** Some rows are no role's business at all, whoever owns them:

```json
"rows": { "CUSTOMER": { "internal": false } }
```

A role's filter (a literal condition; a group like `@STAFF` applies to each of its roles) restricts its lists,
reads, actions and notifications like a scope. On a create by that role its equalities are filled in (a customer's
note is never internal); on an update they can't be changed.

**Notifications to a role** about a record (`"to": { "roles": ["CUSTOMER"] }` in a step on that record) reach only
the people of that role who may read it: its owners for a scoped role, nobody outside the role's row filter.

In expressions, `$actor.customer` is the signed-in person's principal row (see §7).

- **One scope per role.** A second scope for the same role, or an entity scoped twice for one role, is an
  error. Several roles may each have their own principal (HAVEN: `GUEST` → `Guest`, `HOST` → `Host`).
- **`GET /<app>/me/<principal>`** (kebab-case, e.g. `/me/guest`) returns the caller's own principal row; a
  caller of another role gets 404. A page loads it with `{ "principal": "Guest" }` (§4.3). A record that is one
  per user without being a scope (a unique relation to `User`) gets the same route when a page loads it so.

### 3.2 Settings

Settings are typed constants used by behaviour and capabilities. Each one can be overridden by an
environment variable.

```json
"settings": {
  "taxRateBps":   { "type": "int",      "value": 825,    "env": "TAX_RATE_BPS" },
  "unpaidExpiry": { "type": "duration", "value": "PT30M" },
  "returnWindow": { "type": "duration", "value": "P30D", "public": true },
  "codMaxTotalCents": { "type": "money", "value": 50000, "public": true }
}
```

| Key | Meaning |
|---|---|
| `type` | `int`, `money`, `string`, `boolean` or `duration`. |
| `value` | The default value. |
| `env` | An environment variable that overrides the value. |
| `public` | When `true`, the value is exposed to the web app at `GET /<app>/settings`. |
| `editable` | Roles that may change it while the app runs (a yes/no one is a feature flag): `"editable": "ADMIN"`. |
| `hint` | A line shown under it where it is changed. |

Read a setting as `$settings.<key>` (§7). An `editable` setting is changed with `PATCH /settings/<key> { "value": … }`
(its type checked; who and when kept), listed for its editors at `GET /settings/editable`, and counts at once
everywhere: every rule, condition and default that reads it. A saved value survives a restart; the spec's value
is what "reset" returns to. A field may default to one (`"maxKg": "int=$settings.defaultMaxKg"`).

### 3.3 Entities

```jsonc
{
  "model": "Order",
  "label": ["orderNumber"],                          // how a row is shown in pickers, links and notifications
  "audit": true,                                     // + createdById / updatedById
  "fields": {
    "orderNumber":   "string!unique",
    "customer":      { "relation": "Customer", "onDelete": "Restrict", "inverse": "orders" },
    "paymentMethod": { "values": ["CARD", "COD"], "default": "CARD" },
    "subtotalCents": "money",
    "customerNote":  "text?",
    "placedAt":      "datetime=now",
    "unitsReturned": "int=0"
  },
  "system":    ["orderNumber", "subtotalCents", "placedAt", "unitsReturned"],
  "numbering": { "field": "orderNumber", "prefix": "SC-", "pad": 6, "start": 100001 },
  "unique":    [["customer", "checkoutKey"]],
  "api":       { "list": "CUSTOMER|@OPS", "detail": "CUSTOMER|@OPS", "update": "@OPS" },
  "ui": {
    "list":   ["orderNumber", "customer", "totalCents", "state", "placedAt"],
    "form":   ["customerNote"],
    "search": ["orderNumber", "shipToName"],
    "dateField": "placedAt"
  },
  "detail":     { "include": { "lines": ["sku", "productName", "quantity", "lineTotalCents"] } },
  "invariants": [ { "on": ["create", "update"], "test": { "$row.totalCents": { "gte": 0 } }, "message": "Total can't be negative" } ],
  "hooks":      { "afterWrite": [ … steps … ], "afterDelete": [ … steps … ] }
}
```

#### Fields

**Scalar shorthand.** A scalar field is a string of the form `<type>[!unique][?][=default]`.

| Type | Stored as | Notes |
|---|---|---|
| `string` | VARCHAR(191) | single line |
| `text` | TEXT | multi-line |
| `int` | INT | |
| `money` | INT | minor units of `app.currency`: cents for USD (2 decimals), yen for JPY (0), fils for KWD (3) |
| `boolean` | BOOLEAN | |
| `date` | DATE | shown without a time; never shifted by time zone |
| `datetime` | DATETIME(3) | |
| `decimal`, `decimal(p,s)` | DECIMAL(p,s), 12,2 by default | a number with places (a weight, hours, a rate); a number in JSON, `"0,45"` accepted from a form |
| `percent` | DECIMAL(7,4) | `12.5` is 12.5 % |
| `time` | CHAR(5) | a time of day, `"14:30"` |
| `duration` | INT | seconds; shown as "1 h 30 min" |
| `email`, `url`, `phone`, `color` | VARCHAR(191) | checked text of that kind (a colour is `#rrggbb`) |
| `slug<-title` | VARCHAR(191), unique | made by the server from another field, kept unique (`summer-sale`, `summer-sale-2`) |
| `code`, `code(n)` | VARCHAR(191), unique | a code the server makes: `n` (4–32, 8 by default) letters and digits, never 0/O or 1/I |
| `secret` | VARCHAR(191), hashed | write-only: stored hashed, never read back (a PIN, a door code) |
| `json` | JSON | a structured value |
| `address` | JSON | `{ line1, line2?, city, region?, postcode?, country }` |
| `geo` | two FLOAT columns, `<name>Lat` and `<name>Lng` | a point, `{ "lat", "lng" }`; lists take `?near=<lat>,<lng>&within=<metres>`, nearest first |
| `markdown` | TEXT, plus `<name>Html` | rendered and sanitised on the server when written |
| `richtext` | MEDIUMTEXT | HTML, sanitised on the server; edited with the `richText` element, shown with `prose` |
| `file`, `image` | JSON | `{ url, name, size, mime, width?, height? }`, uploaded first (`POST /attachments?entity=&field=`) and checked against the field |
| `signature` | JSON | a drawn signature (a PNG): forms draw a signature pad, the record shows the signature; `signaturePad` places one |
| `video`, `audio` | JSON | a film or a recording: forms take an upload, the record plays it (`mediaPlayer`, which remembers where each person stopped) |
| `pdf` | JSON | a PDF document: forms take an upload, the record shows it page by page (`pdfViewer`) |
| `source` | MEDIUMTEXT | program code, a formula, a query: edited with highlighting (`codeEditor` names the language) |
| `area` | JSON | a zone on the map: a closed outline `[[lat, lng], …]` (3–500 points), drawn on a `map` with `draw: "area"` |
| `form` | JSON | a form someone builds (`formBuilder`): `{ title?, questions: [{ id, label, kind, choices?, required?, answer?, points? }] }`, filled in with `formRenderer` (a form, a scored quiz or a poll) |
| `recurrence` | JSON | how something repeats: `{ freq: DAILY\|WEEKLY\|MONTHLY\|YEARLY, interval, byDay?, start?, until?, count?, except? }`; the `recurrence` element edits it and lists the next dates |
| `string[]`, `int[]`, `file[]`, `image[]`, `video[]`, `audio[]`, `pdf[]` | JSON | a list (at most 200 items); a list of strings (tags) or ints filters with `?<name>=a,b` (rows holding any of them) |

- `?` makes the field optional.
- `!unique` adds a unique index (`string`, `int`, `date` and `datetime` only).
- `=…` sets the default:
  - `int` and `money` take an integer, `decimal` a number;
  - `boolean` takes `true` or `false`;
  - `date` and `datetime` take `now`, `today`, or one shifted by an ISO duration (`now+P3D`, `today-P1D`), worked out
    by the server on create;
  - any type but a list, a file, a point, JSON or a secret takes `$settings.<key>` (§3.2);
  - other types take a literal string (`time` as `HH:MM`, `color` as `#rrggbb`); a slug and a code have none.
- `money(currency)` and translated content come later.

**Enum.** An enum field is written as an object:

```json
{ "values": ["HOME", "WORK"], "default": "HOME", "optional": false }
```

The generated Prisma enum is named `<Model><Field>`, for example `AddressKind`. With `"many": true` it holds several
of its values (a list: `["MON", "WED"]`), and a list filters with `?days=MON,WED` (rows holding any of them).

**Relation.** A relation field is also an object:

```json
{ "relation": "Customer", "onDelete": "Cascade|Restrict|SetNull|NoAction", "optional": true, "unique": true, "inverse": "orders" }
```

- The foreign-key column is `<field>Id`.
- `inverse` names the list on the other side, so `Customer.orders` is usable in `detail.include`,
  `related` blocks, `each` steps and `aggregate`. The default is the pluralised model name.
- `unique: true` makes the relation one-to-one.
- A relation to `"User"` links to the chassis user. For example, `Customer.user` with
  `"unique": true` is how a principal is bound to a login. `"default": "$actor"` fills it with whoever creates the row.
- **`"many": true`** makes a many-to-many list (a task's tags, a course's teachers), kept in a join table: written as
  the ids under the field's own name (`"tags": ["id1", "id2"]`), read as the rows (id and label), filtered with
  `?tags=<id>,<id>` (rows linked to any of them). Every id sent must name a row the writer may read. `"fromText":
  "body"` fills it from the `#hashtags` in a text field.
- **`"tree": true`** on a relation to the same entity makes a tree (folders, categories, org units): a move that
  would make a loop is refused, every row keeps its `treePath` and `treeDepth`, and `?under=<id>` reads a subtree
  (`&self=1` with the row itself).

**Values the server keeps (`computed`, `count`, `sum` …).** A field may be worked out by the server, never written by
anyone:

```json
"fullName":  { "computed": "{firstName} {lastName}" },
"lineCount": { "count": "lines" },
"total":     { "sum": "lines.amountCents" },
"openTasks": { "count": "tasks", "where": { "state": ["OPEN"] } },
"lastVisit": { "max": "visits.startsAt" }
```

- `computed` is a template (§7.4) or an expression (§7.2) over the row's own fields, worked out on every write; its
  type is inferred (give `"type"` when it can't be, such as a decimal). Plain arithmetic over `$row` fields and numbers
  (`"$row.subtotal + $row.deliveryFee"`, `"($row.hours * 65) / 100"`) is read as the operators it means.
- `count`, `sum`, `avg`, `min` and `max` total a child list (an inverse relation), optionally only the rows matching
  `where`. They stay right whoever writes the children (a person, a workflow, a job), even when two people write at
  once: the parent row is locked and recounted in the same transaction. Rows written before the field existed are
  filled in when the app starts.
- Both are readable, sortable and filterable like any field, and may be read by rules and invariants (a wallet's
  balance that may not go below zero).

**Who may see and set a field (`see`, `edit`).** Any field can name the roles that may see it and the roles that
may set it. A shorthand field takes the object form `{ "type": "<shorthand>", "see": …, "edit": … }`; an enum or a
relation takes the two keys beside its own:

```json
"costCents": { "type": "money?", "see": "@STAFF", "edit": "ADMIN" },
"assignee":  { "relation": "Staff", "onDelete": "SetNull", "optional": true, "see": "@STAFF" }
```

A role outside `see` never receives the field: not in lists, records, included children, history entries, totals or
exports. It can't sort, filter or search by it, and can't write it (403, with the field named). A role outside `edit`
reads the field but can't set it. Leave both out and every role that may read the record sees the field. A field
in `ui.public` can't have `see` (every visitor sees it).

**Generated columns.** Every entity gets `id` (a cuid), `createdAt` and `updatedAt`.
- `audit: true` adds `createdById` and `updatedById`. `audit: "log"` does too, and keeps an **audit log**: every
  write to the entity, by a person, a workflow, a timer or a sign-up, with who, when, from which address, what caused
  it, and each field that changed (before → after). `GET /audit?entity=Order&recordId=…` returns a record's history,
  newest first, to whoever may read the record, without the fields they may not see.
- The subject of a state machine also gets `state`, which defaults to the machine's initial state.
- `version: true`: an edit must say which version it saw. `PATCH` sends `_ifUnchangedSince` (the record's `updatedAt`
  as it was read); a stale one gets **409** instead of overwriting someone else's change; one without it gets 400.
  Any entity's edit may send `_ifUnchangedSince`; `version: true` makes it required.

#### Entity keys

| Key | Meaning |
|---|---|
| `expose` | `"crud"` (default) generates `/<app>/<entities>` endpoints. `"none"` keeps the model internal: workflows can still read and write it. |
| `label` | Display fields. The default is the first of `name`, `title`, `code`, `label` or `number`, otherwise the first string field. |
| `system` | Server-owned fields. Clients can never write them; only workflows, procedures and capabilities can. They are excluded from create and update DTOs and forms. |
| `numbering` | Human-readable numbers (`SC-100001`), allocated inside the creating transaction from `AppSequence`. `"per": "year"` starts again each year (`INV-2026-0001`); `"per": "<relation>"` counts within each parent (a project's tasks 1, 2, 3). |
| `indexes` | Extra database indexes for the reads the entity serves: `[["state", "dueAt"]]`. |
| `search` | `{ "fulltext": ["title", "body"] }`: a full-text index; `?q=` then finds the rows holding every word typed (or a word starting with it) in those fields, rich text and markdown by their words. |
| `unique` | Composite unique constraints: a list of field lists. Relations are given by field name. |
| `api` | Roles per operation: `list`, `detail`, `create`, `update`, `delete`. An operation that is missing is closed. |
| `ui.list` | Default table columns. A relation column shows the related row's label. Use `field.sub` to show one field of the related row instead. |
| `ui.form` | The create and edit form, which is also the **write whitelist**. The default is every non-system field. |
| `ui.search` | Fields searched by `?q=`. The default is up to three string fields. |
| `ui.dateField` | The field used by date-period filters, KPIs and charts. The default is `createdAt`. |
| `ui.public` | Fields readable **without signing in**, via `GET /<app>/shop/<entities>`. When empty, the entity is not public. |
| `ui.publicKey` | The field used to address a public record in a URL. The default is `slug` when it is unique, otherwise `id`. |
| `ui.filters` | Named list filters, accepted as query params on the signed-in **and** public lists: `{ "minPrice": { "field": "nightlyCents", "op": "gte" }, "type": { "field": "placeType", "op": "in" } }`. `op` is `eq`, `gte`, `lte` or `in` (comma-separated values). Only declared names are read, so a client can't filter on an arbitrary column. Boolean fields in `ui.public` filter by name without a declaration (`?pool=true`). |
| `publicWhere` | An entity-relative predicate that limits what anonymous reads can see, e.g. `{ "state": ["ACTIVE"] }` or `{ "published": true }` (a list on a yes/no field means its value: `[true]` is `true`). Required when a workflow subject is public. |
| `detail.include` | Child lists (inverse relations) and their fields, returned with `GET /<app>/<entities>/:id`. A list brings at most 100 rows, oldest first, and `_count` says how many there are in all (`{ "lines": 100 of 340 }`). A one-to-one back-relation is one row. |
| `invariants` | `{ on?, test, message, status? }`. A predicate over `$row` (and `$old`, the row before the write). It holds **whoever writes**: a person editing the record, a workflow step, a transition, a procedure, a sign-up, a capability or a code module (`on` defaults to create + update). `on: ["edit"]` is a lock that applies only when someone edits the record directly (`"no edits once shipped"`), never to the workflow's own writes. A failure returns `status` (default 409) with the `message`. |
| `rows` | Per role, the rows it may see at all (§3.1). |
| `hooks.onCreate` / `onUpdate` / `onDelete` | Steps (§6) that run after **every** write of that kind, whoever writes, in the **same transaction**, with `$row` the written row and `$old` the row before (null on create). |
| `hooks.onChange` | `{ "<field>": [ …steps… ] }`: steps that run after an update that changed that field (`state` for a workflow move). |
| `hooks.afterWrite` / `hooks.afterDelete` | Steps that run after someone creates, edits or deletes the record **directly** (the CRUD endpoints), as they always did: a workflow's own writes keep their counters themselves. ShopCart uses them to keep one default address and to recompute a product's "from" price. |

**The order of a write.** Every write of an entity's rows goes through one gateway in the API, so its rules hold
whoever writes:

1. the write itself;
2. `onCreate`, or `onUpdate` then each `onChange.<field>` whose field changed;
3. `afterWrite` (direct edits only);
4. the invariants, on the finished row (and the `edit` ones, for direct edits);
5. the audit log (`audit: "log"`).

A hook that writes to the very row whose rules are running doesn't run them again: the outer run checks the finished
row. A transition or a row procedure holds its record's rules until it has finished, then runs them once. Two `set`
steps may therefore pass through a state no invariant allows. Hooks that write, whose writes run hooks, stop at depth 6.
`APP_RULES=warn` (an environment variable, for a sweep of older apps) logs an invariant broken by a non-CRUD write
instead of refusing it.

### 3.4 Emails (the Outbox)

An app sends email through its **Outbox**: each message is kept, sent by the server in the background, tried again
when sending fails, and shown in the **dev Mailbox** at `/dev/mailbox` (to whom it was sent; an admin sees all) —
until a real email service is plugged in, that is where it arrives. Templates live in `backend.emails`:

```json
"emails": {
  "confirmed": { "subject": "Your visit on {date:$data.startsAt}", "body": "Hi {$data.name},\n\nSee [your visits](/me).",
                 "cta": { "label": "Open your visits", "url": "/me" } }
}
```

- `subject` and `body` are templates (§7.4) over `$data`, what the sender passes; the body is markdown, sent as
  HTML and as plain text, with `cta` as a button.
- Send one with the `email` step (§6), or let a notification go by email too: `"channels": ["app", "email"]` on a
  `notify` (its title and body become the email's).
- `GET /outbox` lists the caller's mail (an admin's: everyone's), `GET /outbox/<id>` one message in full.

### 3.5 Reports and named reads

**Reports** are totals over an entity's rows, grouped by a field or a stretch of time, over every row the reader may
see (not a page of them), at `GET /<app>/reports/<name>`:

```json
"reports": {
  "ordersByMonth": { "entity": "Order", "label": "Orders by month", "by": "placedAt:month", "measures": ["count", "sum:totalCents"], "roles": "@STAFF" },
  "bigOrders":     { "entity": "Order", "label": "Big orders", "by": "customer", "measures": ["count"], "where": { "totalCents": { "gte": 100000 } }, "period": "ytd", "roles": "ADMIN" }
}
```

- `by` is a field (an enum, a boolean, a relation: grouped by its label) or `<date field>:day|week|month|quarter|year|hour|weekday`, in the app's time zone.
- `measures`: `count`, `sum:<field>`, `avg:<field>`, `min:<field>`, `max:<field>`, `distinct:<field>`, `median:<field>`, `p90:<field>`.
- `period` (`today`, `yesterday`, `7d`, `30d`, `90d`, `12m`, `week`, `lastWeek`, `month`, `lastMonth`, `quarter`, `lastQuarter`, `year`, `ytd`, `lastYear`: calendar ones in the app's time zone) and `where` narrow it.
- Any list also answers `GET /<app>/<entities>/aggregate?by=…&measures=…` with its own filters; charts and figures read it.

**Named reads** are rows the server picks for this moment — the busiest, what is due, a leaderboard — at
`GET /<app>/reads/<name>`, which a page lists like any source (`{ "read": "bigSupplies", "input": { "min": 500 } }`):

```json
"reads": {
  "bigSupplies": { "entity": "Supply", "where": { "quantityKg": { "gte": "$input.min" } }, "orderBy": "quantityKg:desc", "limit": 20,
                   "input": { "min": { "type": "int", "required": true } }, "roles": "@STAFF" }
}
```

- `where` may use `$input.<name>`, `$actor.id`, `$now` and `$settings.<key>`; the reader's own access always applies.
- `roles: "public"` lets visitors read it (then only public fields, and only rows `publicWhere` allows).

---

## 4. The manifest: `frontend`

The frontend is semantic. You choose typed **blocks** and bind them to entities, workflows and
procedures. The generator ships one reviewed React implementation of each block. Pages contain
no components and no code. A page may instead write its own markup as a **view** (§4.9), which the
generator compiles into the app's own code.

```jsonc
"frontend": {
  "theme":    { "preset": "violet-bloom", "font": "plus-jakarta", "mode": "light", "radius": "lg" },
  "brand":    { "name": "ShopCart", "tagline": "Everyday tech, delivered", "logoIcon": "ShoppingBag" },
  "design":   { … },                        // the look, compiled to CSS (§4.7)
  "auth":     { "signInPage": "login", "registerPage": "register",
                "landing": { "CUSTOMER": "account-home", "*": "admin-dashboard" },
                "demoAccounts": [ { "label": "Customer · Alice", "email": "alice@example.com", "password": "customer123",
                                    "icon": "ShoppingBag", "description": "Orders, returns & reviews" } ] },
  "surfaces": { … },
  "navbar":   { … },
  "footer":   { … },
  "menus":    { … },
  "blocks":   { "<id>": { …block… } },   // reusable blocks, referenced as { "block": "<id>" }
  "pages":    [ … ],
  "flows":    [ … ],
  "views":    { "<name>": [ … ] },        // view fragments, included with { "el": "use" } (§4.9)
  "notFound": [ … ],                      // the 404 page as a view (§4.9)
  "labels":   { … }
}
```

**Theme.** It is applied on every load, so editing the manifest reaches returning visitors too.
- `preset`: `default`, `modern-minimal`, `violet-bloom`, `nature`, `graphite` or `bold-tech`.
- `font`: the body font.
  - Sans-serif: `inter`, `plus-jakarta`, `manrope` (alias `modern-sans`), `roboto`, `geist`, `dm-sans`,
    `jost`, `work-sans`, `space-grotesk`, `outfit`, `archivo`, `sora`, `figtree`, `rubik`.
  - Rounded: `fredoka`, `nunito`, `baloo`.
  - Serif: `fraunces` (alias `serif-display`), `cormorant`, `playfair`, `eb-garamond`, `dm-serif`,
    `libre-baskerville`, `bodoni`, `instrument-serif`, `young-serif`, `gloock`.
  - Monospace: `jetbrains-mono`, `ibm-plex-mono`, `space-mono`, `dm-mono`.
  - Display faces, for headlines: `anton`, `bebas`, `oswald`, `barlow-condensed` (condensed), `syne`,
    `unbounded`, `bricolage`, `righteous`, `shrikhand`. Script: `caveat`, `pacifico`.
  - `system` loads no web font.
  Every font except `system` is a real web font, loaded with `next/font`.
- `mode`: `light`, `dark` or `system`. It is the default until the visitor picks one with the toggle.
- `radius`: corner rounding, `sm`, `md`, `lg` or `xl`.

**Brand.** `logoUrl` is an image. Without one, `logoIcon` (a lucide name) is drawn as the mark, and
without either the brand's initial is.

**Auth.**
- `landing` maps each role to the page it opens after sign-in. `"*"` is the fallback.
- `auto: "<ROLE>"` — **no sign-in**: the app opens already signed in as the seeded person of that role (a private
  one-person tool on a trusted device). It needs exactly one role of its own, no sign-up, no invitations and no
  workspaces; the sign-in page only forwards (it shows its form only if no such person is seeded), and nobody signs out.
- `demoAccounts` become one-click role cards on the sign-in page: `label`, `email`, `password`, and
  optionally `icon` and `description`.

**Console (V16).** Every app with `backend.auth` gets a back office at `/console` with no page written for it:
- an overview of every entity its people may list, with counts;
- a list per entity: the professional `dataTable` (search, status and enum filters, sort, saved views, export,
  select + bulk moves and delete, 25 rows a page), New, Import (when the entity takes imports) and its Trash
  (restore, delete for good);
- a record page: every field, the moves it may make now (in each of its state machines), edit, delete, its
  child rows, comments and history.

The server's rules decide what each person sees and may do there, as everywhere. Who uses it:
- by default, the account admins (`backend.auth.admin`, else `ADMIN`); in a workspace app, the workspace's
  managers (`backend.tenancy.manage`), and the console works inside the active workspace;
- `"console": { "roles": "OWNER|MANAGER" }` names them;
- `"console": false` leaves it out, and `"console": true` adds it to an app without `backend.auth`.

They reach it from their account menu and from every side menu. Pages the spec writes stay the app's real
screens; the console is for everything no page was written for.

### 4.1 Surfaces

A surface is an area of the site with its own layout and access rule. Each surface becomes a
Next.js route group.

```json
"surfaces": {
  "shop":    { "layout": "storefront", "access": "public",   "basePath": "/",        "home": "home" },
  "account": { "layout": "account",    "access": "CUSTOMER", "basePath": "/account", "home": "account-home", "menu": "account" },
  "admin":   { "layout": "console",    "access": "@STAFF",   "basePath": "/admin",   "home": "admin-dashboard", "menu": "admin" }
}
```

**Layouts**

| Layout | What it renders |
|---|---|
| `storefront` | Header with brand, category menu, search, cart and account menu, plus a footer. |
| `account` | Storefront header plus a side menu. |
| `console` | Back-office shell with a side menu, notification bell and theme toggle. |

On phones the account side menu becomes a scrollable row of pills above the page.

**Canvas.** `canvas: "plain" | "tinted"` sets the page background. A tinted canvas sets white cards
off the page. The default is `plain` for `storefront` and `tinted` for `account` and `console`.

**Access.** When someone outside `access` opens a page:
- a signed-out visitor goes to the sign-in page with `?next=`;
- a signed-in person goes to their own landing page.

**Where signing in leads.** After signing in, `?next=` wins only when it names a page the person came for (a
shared record, a page behind the sign-in): never a sign-in, sign-up or email page, never a public area's home (they
clicked "Sign in" there, they didn't come for it), never a page their roles can't open. Otherwise they go to their
`auth.landing` page; a role with no rule goes to the home of the first signed-in area it may open, not to "/".
Someone already signed in who opens the sign-in page goes on to their landing page too.

**An app with no public pages.** "/" can be the sign-in page itself: one public area at basePath "/" whose `home`
is the sign-in page (a page with `layout: "auth"` at path "/"), holding only sign-in and sign-up. Nobody sees a
landing page they didn't ask for, and a signed-in visit to "/" goes straight to the person's landing page.

**Chrome.** `chrome` replaces the layout's header and footer with the surface's own markup, written
as a view (§4.9).

**Frames.** `chrome.frame` names the shape of a signed-in area: where its navigation, its account control and its
page title live. The compiler checks the chrome is that shape (it has the frame's blocks, with the variant the frame
means, and none of another frame's), places the side and bottom bars, pads the page above a bottom bar, and marks the
area's root with `data-frame`.

| `frame` | The area | Made of | Links one person sees |
|---|---|---|---|
| `sidebar` | a grouped side menu beside the page | a top-level `sideBar` (`open` or `toggle`) | any |
| `rail` | an icon rail that opens to labels, a page-title strip | a top-level `sideBar` (`rail`) | any |
| `dual` | section icons, and the chosen section's pages beside them | a top-level `dualSide` | any |
| `topbar` | one top bar holding the links | a `navLinks` row | 7 |
| `tabs` | a brand bar over a row of section tabs | a `navLinks` (`tabs`) | 9 |
| `dock` | a slim title bar and a floating dock at the bottom | a top-level `tabBar` (`floating`) | any |
| `tabbar` | a bottom tab bar on phones, side tabs from md up | a top-level `tabBar` (`bottom` or `side`) | any |
| `launcher` | no lasting menu: a home of section tiles, breadcrumbs on every page | `breadcrumbs`, and a `launcher` on the home page | any |
| `drawer` | full-width pages, the menu in a drawer on every screen | a `mobileNav` with `show: "always"` | any |
| `column` | one narrow centred column with centred links | its own markup (the page is narrow) | 6 |

The account control holds the person's own things (profile, settings, another area they work in, sign out); people get
around through the frame's menu.

### 4.2 Navigation

```jsonc
"navbar": {
  "announcement": { "text": "Free shipping on orders over $75", "icon": "Truck", "link": { "label": "Shop now", "page": "catalog" } },
  "links":      [ { "label": "Shop all", "page": "catalog" } ],
  "categories": { "entity": "Category", "title": "name", "image": "imageUrl", "link": { "page": "category" }, "sort": "sortOrder:asc" },
  "search":     { "page": "catalog", "param": "q", "placeholder": "Search products" },
  "cart":       { "page": "cart" },
  "notifications": { "roles": "CUSTOMER", "page": "account-notifications" },
  "account": {
    "signedOut": [ { "label": "Sign in", "page": "login" }, { "label": "Create account", "page": "register" } ],
    "byRole":    { "CUSTOMER": [ { "label": "My orders", "page": "account-orders", "icon": "Package" } ], "*": [ { "label": "Back office", "page": "admin-dashboard" } ] }
  }
},
"footer": {
  "note": "Free delivery over $50",
  "about": "Thoughtfully designed tech and everyday essentials.",
  "columns": [ { "title": "Help", "links": [ { "label": "Returns", "page": "account-returns" } ] } ],
  "social": [ { "network": "instagram", "href": "https://instagram.com" } ],   // instagram, facebook, x, youtube, linkedin
  "payments": ["visa", "mastercard", "amex", "paypal", "applepay", "googlepay"],
  "trust": [ { "icon": "Truck", "title": "Free shipping over $75", "text": "Tracked delivery on every order" } ]   // up to 4
},
"menus": {
  "admin": [
    { "label": "Sales", "items": [
      { "label": "Orders", "page": "admin-orders", "icon": "ShoppingBag", "roles": "@OPS",
        "badge": { "entity": "Order", "states": ["PAID"] } },     // live count of rows in those states
      { "label": "Messages", "page": "account-inbox", "badge": "unread" }   // the viewer's unread notifications
    ] }
  ]
}
```

- `announcement` is a slim bar above the storefront header.
- `categories.image` turns the category menu into a mega-menu with thumbnails.
- A link in `navbar.account` may take an `icon`.
- The same data draws a view app's chrome (§4.9): `accountMenu` (and `siteHeader`'s account menu) is
  `navbar.account`, `navLinks` / `mobileNav` take a `menus` key (badges included), `bell` is
  `navbar.notifications`, and `footerLinks`, `socialLinks` and `smallPrint` (and `siteFooter`) show `footer`.

**Icons.** Every `icon` (and `logoIcon`) anywhere in the frontend takes a
[lucide](https://lucide.dev/icons) icon name. `app:check` verifies each name against lucide-react
and suggests the closest match for a typo.

**Images.** The fixed images of `promo`, `cta` and an auth page's `aside` are `unsplash:<id>`, an
`https://` URL or a `/path`. A hero's `imageUrl` may also be a template, e.g. `"{$page.category.imageUrl}"`.
For Unsplash photos the kit requests responsive sizes (`srcset`).

### 4.3 Pages

```jsonc
{
  "id": "admin-order",
  "surface": "admin",
  "path": "/admin/orders/[id]",                 // Next.js route; [param] segments
  "title": "Order {$page.order.orderNumber}",   // template (§7.4)
  "roles": "@OPS",                              // optional; narrows the surface's access
  "load": {
    "order": { "entity": "Order", "by": { "id": "$param.id" } }     // → $page.order
  },
  "content": [
    { "type": "record", "record": "order", "header": { "title": "orderNumber", "state": true }, "span": 8 },
    { "type": "workflowActions", "record": "order", "workflow": "orderFulfillment", "procedures": ["createShipment"], "span": 4 },
    { "type": "related", "record": "order", "include": "lines", "columns": ["sku", "quantity", "lineTotalCents"] },
    { "type": "timeline", "record": "order", "workflow": "orderFulfillment" },
    { "block": "lowStock", "span": 6 }          // a reusable block from frontend.blocks
  ]
}
```

**`load`** names the records a page needs. Blocks refer to them by name (`"record": "order"`) and
templates read them as `$page.<name>`.
- `{ entity, by, source? }` loads one record. `by` maps a field to a route parameter.
  `source: "public"` reads it through the anonymous `/shop` API, so `by` must use `ui.publicKey`.
- `{ "principal": "Customer" }` loads the signed-in person's own row: a role's scope principal (§3.2), or any
  record that is one per user (a `unique` relation to `User`, e.g. a `CustomerProfile`), which gets its own
  `GET /<app>/me/<entity>`. Anything else is a check error. Add `"detail": true` to load its detail includes as well. Add `"live": 3` to read a record again every 3 seconds, for one someone else is changing.

**`roles`** narrows the surface's access, and is enforced: anyone signed in without one of the page's roles is
sent to their own landing page (`auth.landing`) before the page loads. So each role's landing page must be one it
may open (a check error otherwise).

**`view`** takes the place of `content`: the page's own markup (§4.9). A page has one or the other.
A view page takes no `header` or `aside`, and `layout: "auth"` draws it without the surface's chrome.

**`query`** declares the page's URL parameters and their types, for views: `{ "checkIn": "date", "guests":
"int", "minPrice": "money", "instantBook": "boolean", "type": { "of": "Listing.placeType", "multiple": true } }`.
A view reads them as typed `$query.<name>` values (a list for `multiple`); an undeclared one reads as the raw
string. Search forms (`form.action: { query }`), the search bar and filters write them.

**Grid.** The content is laid out on a 12-column grid; `span` defaults to 12. Every block also
accepts `title`, `description` and `roles`. A block whose `roles` exclude the viewer is not rendered.

**`layout`** sets the page's width and chrome.

| Value | Effect |
|---|---|
| `default` | The standard container. |
| `wide` | A wider container (1440px). |
| `narrow` | A reading-width container. |
| `full` | Storefront only: one section per block with generous spacing; a `hero` spans the full width. |
| `auth` | No store header or footer. With an `aside`: a photo panel beside the page's blocks, or a full photo behind them (sign-in, register). Without one: a centred column. |

**`header`** dresses the page title. The title itself stays in `title`.

```jsonc
"header": {
  "eyebrow": "Overview",                               // small caps above the title
  "subtitle": "Placed {date:$page.order.placedAt}",    // template (§7.4)
  "icon": "ShoppingBag",
  "breadcrumbs": true,                                 // home → the parent list page → this page
  "actions": [ { "label": "View orders", "page": "admin-orders", "icon": "ShoppingBag" },
               { "label": "Inventory", "page": "admin-inventory", "variant": "outline" } ],   // up to 3
  "hidden": false
}
```

The title is not shown when the first block brings its own heading: `hero`, `productDetail`,
`authForm` or `welcome`. A storefront `full` page and the home page show none either.

**`aside`** is allowed only with `layout: "auth"`. It is the photo side of the screen.

```jsonc
"aside": {
  "style": "panel",                     // panel: a photo card beside the form · cover: a full photo, the form on a card
  "side": "left",                       // where the photo card (panel) or the copy (cover) sits; the form takes the other side
  "image": "https://images.unsplash.com/photo-…",
  "heading": "Everything you love, delivered.",
  "text": "Sign in to track your orders, manage returns and check out in seconds.",
  "highlights": [ { "icon": "Truck", "title": "Free shipping over $75", "text": "Tracked delivery" } ],   // up to 4
  "quote": { "text": "Ordered on Monday, unboxed on Wednesday.", "author": "Maya Rodriguez", "role": "Verified buyer", "rating": 5 }
}
```

A flow takes a `header` too.

### 4.4 Blocks

`PageLink` is `{ "page": "<page id>", "param": { "<param>": "<field or $path>" } }`. When a
`rowLink` points at a page with a single `[id]` parameter, the row's id is filled in automatically.

**Storefront blocks**

| Block | Purpose | Key props |
|---|---|---|
| `hero` | Large banner | `heading`, `subheading`, `imageUrl`, `cta { label, page, query, icon }`, `secondaryCta`, `eyebrow`, `icon`, `stats` (up to 4 `{ value, label }`), `tone`, `variant`: `overlay` (text over a full-bleed photo), `split` (text beside the photo), `compact` (a short banner, e.g. a category header) or `centered` (an icon, heading and buttons, e.g. a thank-you page) |
| `banner` | One-line notice | `text`, `tone`, `link` |
| `richText` | Markdown text | `markdown` |
| `categoryTiles` | Grid of public records with image tiles | `entity`, `titleField`, `imageField`, `link`, `sort`, `limit` |
| `productGrid` | Public catalogue with search, facets, sorting and paging | `entity`, `card { title, price, compareAt, image, subtitle, brand, sale, new { field, days }, rating { avg, count, scale }, badge { field, text } }`, `link`, `filter`, `exclude`, `search`, `facets`, `sortOptions`, `sort` (defaults to the first option), `limit`, `pageSize`. `card.brand` is a relation shown above the title; `sale: true` shows a −% badge from `compareAt`; `new` badges rows whose `field` date is within `days`. |
| `productDetail` | Gallery, variant picker, stock badge, add to cart and buy now | `record`, `title`, `description`, `highlights`, `image`, `brand`, `category { field, link }`, `rating`, `variants { from, label, price, compareAt, stock, image, options, maxQty, swatches { "<option value>": "#hex" } }`, `cart` (cart page id), `gallery { from, url, alt }` (a `detail.include` of photo rows), `breadcrumbs`, `perks` (up to 4 `{ icon, title, text }`), `tabs` (description and highlights as tabs) |
| `reviews` | Published reviews plus a "write a review" dialog | `record`, `entity`, `via`, `rating`, `heading`, `body`, `author`, `date`, `verified`, `summary`, `write { procedure }` |
| `cart` | Client-side cart with live prices and stock | `variant { entity, label, price, stock, image, product { field, title, image, link } }`, `checkout` (flow or page id), `continue`, `freeShipping: true` (a progress bar towards the lowest `freeOver` of the checkout's shipping methods), `perks` |
| `payment` | Card form bound to a payment procedure; can show test cards | `procedure`, `payment` (`$page.x` path), `testCards`, `done` |
| `authForm` | Sign-in or registration form | `mode: signIn \| register`, `registration` (the app's registration capability; register forms only), `heading`, `subheading`, `demo` (sign-in only; `false` hides the demo-account buttons) |

**Marketing blocks** (storefront pages, typically with `layout: "full"`)

| Block | Purpose | Key props |
|---|---|---|
| `features` | Icon benefits, steps or quick links | `items` (up to 12 `{ icon, title, text, link }`), `style`: `bar` (a trust strip), `cards`, `steps` or `list`; `columns` (2–4) |
| `promo` | A photo beside a pitch | `eyebrow`, `heading`, `text`, `image`, `cta`, `align: left \| right`, `tone: light \| dark \| primary` |
| `testimonials` | Quotes from published reviews | `entity`, `quote`, `author`, `heading`, `rating { field, scale }`, `product { field, title, link }`, `filter`, `sort`, `limit`. On a public page every field must be in `ui.public`. |
| `brandStrip` | Brand wordmarks or logos | `entity`, `name`, `logo`, `link`, `limit` |
| `cta` | A call-to-action band | `eyebrow`, `heading`, `text`, `primary`, `secondary`, `image`, `tone: primary \| dark \| light` |

**Account blocks**

| Block | Purpose | Key props |
|---|---|---|
| `welcome` | A greeting with an avatar and live counts of the viewer's rows | `heading` (template), `text`, `record` (e.g. the loaded principal), `stats` (up to 4 `{ label, icon, entity, filter { state }, link }`) |
| `progress` | A tracker for one record's workflow | `record`, `workflow`, `path` (2–8 states). Each step shows when it was reached. An end state off the path (cancelled, expired, returned) is a flagged last step, and steps the record will never reach are shown as skipped. |

**Data blocks**

| Block | Purpose | Key props |
|---|---|---|
| `table` | Server-paged list | `entity`, `columns`, `tabs [{ label, state, where }]`, `filter { state, where }`, `scope: "own"`, `search`, `facets`, `sort` (`"field:desc"`), `pageSize`, `limit`, `rowLink`, `rowActions { transitions: true \| [..], procedures }`, `create`, `empty` |
| `crud` | `table` plus create, edit and delete dialogs built from `ui.form` | `table` props plus `edit`, `remove` |
| `cards` | Card list | `entity`, `titleField`, `fields`, `image`, `iconField` (an enum whose `labels.enums` icons head each card), `filter`, `scope`, `sort`, `limit`, `rowLink`, `rowActions`, `create`, `edit`, `remove`, `empty` |
| `record` | One record as sections of fields, with an optional edit dialog | `record`, `header { title, subtitle, state, facts }` (`facts`: up to 4 fields shown as a strip of key figures), `sections [{ title, icon, fields }]`, `edit`, `audience` |
| `related` | A child list of a loaded record | `record`, then either `include` (from `detail.include`) or `entity` + `via`; `columns`, `rowLink`, `rowActions`, `create`, `empty` |
| `form` | Stand-alone create or edit form | `entity`, `mode`, `record`, `fields`, `onSuccess { page, toast }`, `layout`: `columns` (two columns in a card, the default) · `single` (one column, no card) · `sections` (fields grouped under headings beside them, no card) · `inline` (labels beside the fields, ruled rows) · `aside` (the form beside a checklist of what is filled, no card) · `steps` (one group of fields at a time with a progress line; one group gives `single`). Groups are by kind of field: details, linked records, dates, amounts, then longer text and files |
| `kpi` | One number | `entity`, `metric` (`total`, `sum.<field>`, `avg.<field>` or `by.state.<STATE>`), `filter { state }`, `period` (`today`, `7d`, `30d`, `all`), `format` (`count` or `money`), `link`, `icon`, `tone`, `compare: true` (a change pill against the previous period of the same length) |
| `chart` | Part-to-whole by state or enum value | `entity`, `metric` (`by.<field>`), `kind` (`donut` or `bar`), `period`, `filter`. A donut is drawn only when the field has at most 4 possible values, with colours fixed per value. With more values it becomes a bar list in declared order, e.g. the lifecycle order of states. |
| `stats` | Count per state of a workflow | `workflow` |
| `queue` | Work queue with inline actions | `entity`, `filter`, `titleField` (a relation shows the related record's label), `fields`, `actions` (`true` or a list), `procedures`, `rowLink`, `limit`, `empty`. Each row leads with its state's icon. |
| `diagram` | Live state-machine diagrams, with each transition's roles, conditions and effects listed under the diagram | `workflows` |
| `erd` | Entity-relationship diagram of the backend | none |
| `staffUsers` | The staff accounts (roles marked `staff`), from `GET /<app>/staff` | `show` (only these staff roles), `columns` (`name`, `email`, `role`, `status`, `joined`), `search`, `empty`. Admins only: the validator rejects it on a page or block other roles can see. |

**Workflow blocks**

| Block | Purpose | Key props |
|---|---|---|
| `workflowActions` | The buttons for a record: the transitions and procedures the viewer may run now. Dialogs are built from each action's `input`, and an "unavailable" action shows the server's reason. | `record`, `workflow`, `procedures`, `exclude`, `audience`, `links` |
| `timeline` | Workflow history, with notes and the cause of triggered changes | `record`, `workflow`, `audience`, `showNotes` |
| `procedureForm` | A form for a collection procedure (e.g. "Receive stock") | `procedure`, `record`, `submitLabel`, `onSuccess` |
| `notifications` | The signed-in person's notifications | `limit` |

**`audience: "customer"`** makes a block customer-facing:
- `labels.states.*.customerText` is shown instead of `text`;
- internal notes are hidden;
- system fields are shown read-only.

### 4.5 Flows (wizards)

A flow is a multi-step page bound to a capability. ShopCart's checkout:

```jsonc
{
  "id": "checkout", "surface": "shop", "path": "/checkout", "title": "Checkout", "roles": "CUSTOMER",
  "binds": { "checkout": "checkout" },                           // the checkout capability (§5.5)
  "steps": [
    { "id": "address", "kind": "choose", "title": "Delivery address", "input": "addressId",
      "source": { "entity": "Address", "scope": "own", "title": "recipient", "lines": ["line1", "city"], "default": { "isDefault": true } },
      "create": { "entity": "Address", "label": "Add a new address" } },
    { "id": "delivery", "kind": "choose", "title": "Delivery option", "input": "shippingMethodId",
      "source": { "entity": "ShippingMethod", "source": "public", "title": "name", "price": "priceCents", "sort": "sortOrder:asc" } },
    { "id": "method", "kind": "choose", "title": "Payment method", "input": "paymentMethod", "options": "payment.methods" },
    { "id": "review", "kind": "review", "title": "Review & place order",
      "fields": [ { "input": "couponCode", "label": "Coupon code", "apply": "quote" }, { "input": "customerNote", "label": "Delivery instructions", "type": "text" } ],
      "submit": { "label": "Place order" } },
    { "id": "pay", "kind": "pay", "title": "Pay", "procedure": "pay", "when": { "input": "paymentMethod", "equals": "CARD" } }
  ],
  "onSuccess": { "redirect": { "page": "thank-you", "param": { "id": "$result.order.id" } }, "toast": "Order placed" }
}
```

**Step kinds**

| Kind | What it does |
|---|---|
| `choose` | Pick a record (`source`), with an optional inline create form, or pick one of the capability's options. |
| `review` | Shows the server's quote and collects extra inputs. `apply: "quote"` re-quotes as the value is applied, e.g. a coupon. |
| `pay` | Runs a payment procedure on the created payment, only when the `when` condition holds. |

### 4.6 Labels

```jsonc
"labels": {
  "entities": { "ReturnRequest": { "name": "Return", "plural": "Returns", "icon": "RotateCcw" } },
  "states":   { "orderFulfillment": { "PAID": { "text": "Paid", "tone": "info", "customerText": "Payment received", "icon": "BadgeCheck" } } },
  "enums":    { "Order.paymentMethod": { "COD": { "text": "Cash on delivery", "icon": "Banknote" } } },
  "bands":    { "ProductVariant.stockOnHand": [ { "lt": 1, "text": "Out of stock", "tone": "danger" }, { "lt": 6, "text": "Low stock", "tone": "warning" }, { "text": "In stock", "tone": "success" } ] },
  "fields":   { "Order.totalCents": "Total" },
  "icons":    { "Listing.wifi": "Wifi", "Listing.hotTub": "Bath" },             // a field's icon (featureList)
  "formats":  {
    "ProductReview.rating": { "rating": { "scale": 5 } },
    "OrderLine.imageUrl":   { "image": { "size": "sm", "shape": "square" } },   // a thumbnail in tables and records
    "Order.customer":       { "avatar": true }                                   // initials avatar beside the name
  }
}
```

- **Tones:** `neutral`, `muted`, `primary`, `info`, `success`, `warning`, `danger`.
- **Icons:** an entity icon heads its pages, panels and empty states. State icons appear in badges,
  timelines, trackers and queues, and enum icons wherever the value is shown.
- **Formats:** `image.size` is `xs`, `sm`, `md` or `lg`; `image.shape` is `square` or `circle`.
- **States:** give every state of every workflow a label. A missing one is a warning: the UI falls back to the humanized state name in a neutral tone.
- **Bands:** these turn a number into a badge. The first matching `lt` wins.
- **Field labels and icons:** `fields` names a field wherever the kit shows it (forms, tables, `facts`);
  `icons` gives a field its icon, which a `featureList` shows beside the label. Both keys are `"Entity.field"`
  and are checked against the model.

### 4.7 Design

`design` is the site's look as data. The generator **compiles** it into the app's own stylesheet,
`web/src/app-gen/design.css`: the palette, fonts, corners, shadows, type scale and spacing. It also
passes the layout choices (header, footer, cards, admin, account) to the components. Every key is
optional. Anything left out keeps the default look, so two manifests with different `design`
sections produce two different websites from the same blocks.

The shape of the section — every value below is a choice, written as its alternatives; an app's own
`design` fills each one for its business:

```jsonc
"design": {
  "colors": {                                    // hex; unset tones are mixed from foreground/background
    "background": "<hex>", "foreground": "<hex>", "primary": "<hex>", "primaryForeground": "<hex>",
    "card": "<hex>", "muted": "<hex>", "mutedForeground": "<hex>", "accent": "<hex>", "border": "<hex>",
    "dark": { "background": "<hex>", "foreground": "<hex>", "primary": "<hex>", "accent": "<hex>" }
  },
  "typography": { "heading": "<font key>", "body": "<font key>", "headingWeight": <300–700>, "headingTracking": "tight | normal | wide",
                  "headingCase": "normal | upper", "labels": "normal | upper", "scale": "standard | large" },
  "shape":   { "corners": "square | rounded", "buttons": "square | rounded | pill", "shadows": "none | soft" },
  "spacing": "compact | comfortable | airy",
  "page":    { "wide": "<classes>", "narrow": "<classes>" },
  "styles":  { "<a name from this business>": "<classes>", "…": "…" },
  "elements": {
    "<element>":   { "variant": "<one of its variants>", "parts": { "<part>": "<classes>" } },
    "accountMenu": { "variant": "<trigger>", "face": "<shape>", "panel": "dropdown | sheet" }
  }
}
```

| Key | Values | Effect |
|---|---|---|
| `colors` | `background`, `foreground`, `primary` required; the rest optional | The palette. It replaces the theme preset. `accent` colours eyebrows, stars, focus rings and the first chart series. `dark` is the dark-mode palette; without it, dark mode uses the default dark colours (a warning). **In a view's classes, a named style or an element preset, `accent` is this colour**: `bg-accent`, `text-accent/80` and `hover:border-accent` compile to it (`var(--ds-accent)`). The kit's own components use their `accent` as a quiet hover surface; for that surface in your classes, write `muted`. |
| `typography.heading` / `body` | a font from §4 | Headlines (hero, section and page titles, the wordmark) and body text, each loaded with `next/font`. `body` overrides `theme.font`. |
| `typography.headingWeight` | `300`–`700` | Headline weight. |
| `typography.headingTracking` / `headingCase` | `tight`, `normal`, `wide` / `normal`, `upper` | Headline letter-spacing and case. |
| `typography.labels` | `normal`, `upper` | `upper` sets navigation, buttons, tabs, badges and eyebrows as small tracked capitals. Hero eyebrows then become type rather than pills. |
| `typography.scale` | `standard`, `large` | `large` sets larger, display-sized headlines. |
| `shape.corners` | `square`, `rounded` | `square` sets every corner to zero except true circles (avatars, switches, colour swatches). `rounded` follows `theme.radius`. |
| `shape.buttons` | `square`, `rounded`, `pill` | Every button's corners. |
| `shape.shadows` | `none`, `soft` | `none` removes card and panel shadows; menus and dialogs keep a faint one. Focus rings are unaffected. |
| `spacing` | `compact`, `comfortable`, `airy` | The gap between sections on `full` pages and above the footer. |
| `header.layout` | `classic`, `centered` | Kit chrome only (a surface without `chrome`). `classic`: brand, links and search on one row. `centered`: search, brand and account on one row, with the navigation centred below and the categories menu first. |
| `header.logo` | `mark`, `wordmark` | Kit chrome only. `wordmark`: the brand name set in the heading font, letter-spaced. |
| `footer.tone` | `light`, `dark` | Kit chrome only. `dark` renders the footer with the dark palette. |
| `productCard.style` / `image` | `standard`, `minimal` / `square`, `portrait` | `minimal`: an unframed photo with one quiet tag, and the name and price set small underneath. |
| `sections.align` | `left`, `center` | Section headings, and minimal product cards, are centred. |
| `console.nav` | `sidebar`, `topbar` | Kit chrome only. The back office's menu: down the side, or across the top with each menu section as a dropdown (its badges summed on the section). Phones get a sheet either way. |
| `console.sidebar` | `light`, `dark` | Kit chrome only. The colour of the back office's menu bar, side or top. |
| `account.nav` | `sidebar`, `tabs` | Kit chrome only. The account area's menu: a side card, or underlined tabs across the top. |
| `page` | `wide`, `narrow`: classes | The container of a view page with `layout: "wide"` or `"narrow"` (§4.9): its width, gutters and padding. Defaults: `max-w-7xl` and `max-w-3xl`. |
| `styles` | name → classes | **Named styles.** Any view class may use one as `@name` (`"class": "@panel grid gap-3"`), and a style may use others. The classes after a style win where they clash (the compiler merges with tailwind-merge). A page then says *what* a thing is and the design says how it looks, once. An unknown name is an error with a suggestion. |
| `house` | `tabMore`: `more`·`menu`·`scroll`·`account`; `brandMark`: `tile`·`circle`·`outline`·`bare`·`none`; `formActions`: `end`·`start`·`full`·`split`·`bar`; `back`: `link`·`crumb`·`button`·`chip`; `smallPrint`: `standard`·`plain`·`bare`·`split` | **The app's own habits for the small parts every app has**, so two apps don't share them: what a `tabBar`'s last tab is ("More" over what doesn't fit, "Menu" opening everything, no last tab and a bar that scrolls, or the person's own face and name), how the `brand`'s mark is drawn, where a form's buttons sit, how a `pageHeader`'s `back` is drawn, and what the `smallPrint`'s © line says. Unset: the kit's own (the first value of each). Studio sets it from the app's drawn direction. |
| `elements` | element → `variant`, its literal props, `parts`, `class` | **The app's look for each kit element** (ELEMENTS.md), under every use: a use's own `variant` and props win; part and root classes add up, the use's last — and a use's `class` beats the preset's root classes it clashes with (a preset's `bg-transparent` never wipes a use's `bg-background`). One line here restyles every page header, card or table in the app. A preset's settings (a zoom, a density) go with the variant it chose: a use that picks another variant keeps the preset's `parts` and `class` but not its settings. Presets for the chrome blocks carry type and colour only: every area arranges its own chrome, so position, size, margins, display, overflow and see-through backgrounds belong on the use (a warning otherwise). |
| `customCss` | a string, or a list of lines | Raw CSS appended to `design.css`, for what classes can't express: keyframes (a marquee), outlined text, textures. |

`design.css` is not in a CSS layer, so it wins over Tailwind's utilities.
- Square corners and no shadows also override the `rounded-*` and `shadow-*` classes of a view (§4.9).
- The `customCss` rules are unlayered too, so a class that sets `display` beats `hidden` and `sm:flex`.
  Wrap such classes in `@layer components { … }` when utilities should still win.

**Copy and composition** stay in the pages:
- Every block takes an `eyebrow` (a small overline above its title).
- A CTA (`cta`, `secondaryCta`, `primary`, `secondary`) takes `style: "link"` for an underlined text
  link, and `params` for fixed route values, e.g. `{ "page": "category", "params": { "slug": "home-kitchen" } }`.
- `hero` takes `align: "center"`; `categoryTiles` takes `style: "caption"`, `aspect` and `columns`.
- `testimonials` takes `style: "quote"` for one large pull quote.
- `productDetail` takes `addLabel` / `buyLabel` (e.g. "Add to bag"), and the `cart` block's `title` is
  its heading.

#### Tones, type and marks

Every design gets what a band of a page needs, worked out when the app is generated: `--mark` and `--mark-text` (the accent sure to read: 3:1 as a drawn mark, 4.5:1 as words), four **tones** (`canvas`, `surface`, `ink`, `accent`; the `band` element, or `data-tone` on anything), and a fluid type scale (`text-display`, `text-title`, `text-lede` in a class). Inside a tone everything follows with no further classes. Status colours are moved until they read on their own tints.

### 4.8 Text

Every word the UI shows that is not data has a key: button labels, empty states, toasts, form hints,
ARIA labels, the checkout, the 404 page. `text` overrides any of them. The keys, their defaults and
their placeholders are listed in [TEXT.md](TEXT.md); editors complete them from the JSON Schema.

```jsonc
"text": {
  "cart.title": "Your bag",
  "auth.demo.title": "Explore as a guest",
  "productDetail.added": { "other": "Added to your bag — {product}" },
  "shell.cart": { "one": "Bag ({n} piece)", "other": "Bag ({n} pieces)" },
  "page.notFound.title": "This page has moved on"
}
```

- **Placeholders.** `{name}` is filled in by the UI. `{name|lower}`, `{name|upper}` and `{name|cap}`
  change its case. `{brand}` works in every text, and a count-dependent text also has `{n}`. An override
  may use only the placeholders its default has, and may leave any of them out.
- **Counts.** A count-dependent key (marked *plural* in TEXT.md) takes a string, or plural forms: the
  CLDR categories `zero`, `one`, `two`, `few`, `many`, `other` (`other` is required) and exact counts
  (`"0": "No items"`). A form the app's `locale` never uses is a warning.
- **Precedence.** A block's own property wins (`title`, `empty`, `addLabel`, `submitLabel`, …), then
  `text`, then the default. Labels of entities, fields, states and enums stay in `labels` (§4.6).
- **Validation.** An unknown key is an error, with a suggestion: a near spelling, or the same leaf under
  another area (`cart.placeOrder` → `checkout.placeOrder`). So are an unknown placeholder or filter,
  plural forms on a text that does not depend on a count, and plural forms without `other`.
- The root layout's title template (`page.documentTitle`, default `{title} · {brand}`) and the 404 page's
  title are resolved at generation time from the same table.

### 4.9 Views

On a block of a public or customer page, `"motion": "reveal"` makes the node enter as it scrolls into view, and `"motion": "stagger"` its children, one after another. The node itself becomes the moving one, so the layout stays as written. Refused on a table's parts, inside text and in staff areas (a working screen doesn't perform).

A page can write its own markup instead of picking blocks. Its `view` is a tree of elements styled
with Tailwind classes, and the generator **compiles** it into the app's own React code: one file per
page, plus a server route that renders it. A surface can draw its own header and footer the same way
(`chrome`), and so can the 404 page (`frontend.notFound`). Nothing in a view is interpreted at
runtime, and no other app shares its markup. **VOLT** (`specs/volt/`) is written entirely in views.

```jsonc
{
  "id": "schedule", "surface": "site", "path": "/schedule", "title": "Schedule",
  "view": [
    { "el": "section", "class": "mx-auto max-w-7xl px-6 py-16", "children": [
      { "el": "h1", "class": "ds-display text-8xl", "text": "The week" },
      { "el": "each", "as": "day", "groupBy": { "day": "startsAt" },
        "source": { "entity": "ClassSession", "public": true, "range": { "days": 7 }, "sort": "startsAt:asc", "limit": 100 },
        "empty": [ { "el": "p", "text": "No classes on the board this week." } ],
        "children": [
          { "el": "h2", "text": "{weekday:$day.date}" },
          { "el": "each", "tag": "ul", "source": "$day.items", "as": "s", "children": [
            { "el": "li", "class": "flex items-center gap-6 py-5", "children": [
              { "el": "time", "class": "ds-display text-4xl text-primary", "text": "{time:$s.startsAt}" },
              { "el": "p", "text": "{$s.title} · {$s.coachName}" },
              { "el": "button", "roles": "MEMBER", "when": { "$s.spotsLeft": { "gt": 0 } },
                "action": { "procedure": "book", "record": "$s" }, "text": "Book", "pendingText": "Booking…" },
              { "el": "a", "when": "signedOut", "to": { "page": "login", "next": true }, "text": "Sign in to book" }
            ] } ] } ] } ] } ]
}
```

**Every element** takes:

| Key | Meaning |
|---|---|
| `el` | The element (below). |
| `class` | Tailwind classes. Quotes, backticks, braces and line breaks are refused. |
| `classIf` | `[{ "when": <condition>, "class": "…" }]`: classes added while the condition holds. |
| `when` | A condition (below). The element is left out while it is false. |
| `roles` | A role expression (§3.1). Only those roles see the element. |
| `text` or `children` | The content, not both. `text` is one template; `children` is a list of elements and template strings. |
| `name` | Names the generated component, for elements that become one (lists, numbers, actions, forms). |

**Plain HTML:** `div section header footer nav main aside article figure figcaption ul ol li dl dt dd
blockquote details summary table thead tbody tr th td p span h1`–`h6 strong em small s label time
code hr br`. These also take `id`, `label` (the `aria-label`) and, on a `label`, `for` (an input's
name). HTML's content rules are checked:
- a `p`, heading, `span`, link or button holds only inline content: text, `span strong em small s time
  code br label`, images, icons, links and buttons;
- a `td` or `th` sits in a `tr`, and a `tr` in a `thead` or `tbody`;
- there is no link or button inside another.

**Special elements**

| `el` | Keys | What it does |
|---|---|---|
| `a` | `to` or `href`; `exact`, `newTab`, `label` | A link. `to` is a page id, or `{ page, params, query, next }`; the page and its `[param]`s are checked. `next: true` adds `?next=` with the current path, for a sign-in page to return to. `href` is for `https://`, `mailto:`, `tel:` and `#` links. A link to the current page (or one below it) gets `aria-current="page"`; with `exact`, only the exact path does. |
| `img` | `src`, `alt`, `eager`, `width` | An image. `src` is `unsplash:<id>`, an `https://` URL, a `/path` or a template. `width` is the widest it is drawn, in CSS px: a resizable photo then loads the size each screen needs (`srcset`). |
| `icon` | `icon`, `label` | A lucide icon. |
| `each` | `source`, `as`, `groupBy`, `tag`, `empty`, `loading`, `live`, `scroll` | Repeats its children for each row of `source`, with the row as `$<as>`. The source is a data source (below) or a list in scope: `$day.items`, `$wizard.steps`, `$auth.demoAccounts`. `groupBy: { "day": "<date field>" }` groups the rows by local day, as `$<as>.date` and `$<as>.items`. `tag` is the element around the rows (`div` when the `each` has a class, otherwise none). With `tag: "tbody"` the rows are `tr`s, and the `empty` and `loading` slots are rows in a `tbody` of their own. `empty` and `loading` stand in for the list when it has no rows or is still loading. `live: <seconds>` re-reads the rows on that interval without a spinner, paused while the tab is hidden; `scroll: "end"` keeps the list scrolled to its newest row (a chat). |
| `stat` | `source`, `metric`, `hideZero` | A live number. `source` is a data source, or `"notifications"` for the viewer's unread count. `metric` is `total` (the default), `sum.<field>` or `avg.<field>`. |
| `button` | `action`, `pendingText`, `label`, `unavailable`, `onDone` | Runs an action (below). It is hidden while the viewer may not run it; with `unavailable: "disable"` it is disabled instead. |
| `form` | `action`, `onDone` | A form for an action, with its `input`s, `choice`s, an `error` and a `submit` button — or **no children**: then the kit draws a `field` for each input of the action, the error line and the submit button (below). |
| | `create`, `edit` | Instead of an `action`: a form that makes a record (`"create": "Task"`) or changes one (`"edit": "$page.task"`), through the entity's own routes (below). |
| | `fields`, `submit`, `columns` | A form with no children: which inputs, in order (a name, or `{ "name", "label", "hint", "type", "placeholder", "rows", "wide", "when", "requiredWhen", "where" }`); the button's words (default: the action's label); `1` or `2` columns. |
| | `initial` | Starting values: `{ "checkIn": "$query.checkIn", "adults": 2 }` (a `wizard` takes it too). |
| `input` | `name`, `type`, `placeholder`, `autoComplete`, `rows`, `label`, `part` | A field for one of the action's inputs. `type` defaults from the input's type: `text`, `email`, `password`, `tel`, `url`, `textarea`, `select`, `checkbox`, `number`, `date` or `datetime`. A number field takes the input's `min` and `max`. A `card` input is drawn in parts, each with `part`: `number`, `expiry`, `cvc` or `name`. |
| `choice` | `name`, `as`, `source`, `option`, `label`, `multiple` | Radio cards for an input (checkboxes with `multiple`, for a list param of a search form). Without a `source` they are the input's enum values (`$<as>.value`, `$<as>.label`); an `enumOf` input takes its field's values, labelled from `labels` (§4.6). With one, they are its rows, for an input that picks a record. `option` (`class`, `classIf`, `children`) draws one card. The chosen card has `aria-checked`, so `aria-checked:` classes style it. |
| `error` | | Where the form's error appears: a declined card, a refused rule. |
| `wizard` | `steps`, `header`, `onDone`, `create`, `edit`, `draft`, `param` | A form in steps (below). |
| `menu` | `label`, `trigger`, `panel`, `kind`, `side` | A `dropdown` (the default) or a `drawer` that slides in from `side`. `trigger` holds the elements of the button that opens it; `panel` (`class`, `children`) is its content. |
| `block` | `block` | Embeds a kit block (§4.4): written in place, or the id of one in `frontend.blocks`. Use it for a `crud` table, a `record` with edit, `notifications` or a `diagram`. |
| `use` | `view`, `with` | Includes a fragment from `frontend.views` (below). It takes only `when` and `roles`. |
| `pageHeader`, `card`, `calendar`, … | see ELEMENTS.md | One of the 123 **kit elements**: professional UI the kit draws from design tokens — a page's heading, the chrome blocks a header and footer are composed from, form fields, cards, tables, facts, status pills, calendars, a search bar, filters, a map, a message thread, charts … Each binds to the page with props checked at compile time; `variant`, `parts` and `class` restyle it per use, and `design.elements` for the whole app. The catalog, with simple and professional JSON for each, is [ELEMENTS.md](ELEMENTS.md). **Use an element before writing markup.** |

**Data sources:** `{ "entity", "public"?, "filter"?, "sort"?, "limit"?, "range"?, "period"? }`.
- **`public: true`** reads through the anonymous API and may show only `ui.public` fields. Without it,
  rows come from the signed-in API, limited by the viewer's access and scope.
- **On a page anyone can open,** a source must be public, or its element must be limited with `roles`.
- **`filter`** is `{ "state": [states], "where": { "<field>": <value> } }`. A `where` field is an enum,
  boolean or relation. A value may be a `$path`; the list waits until it is known.
- **`sort`** is `"field:asc"` or `"field:desc"`. **`limit`** is 1–100.
- **`range`** is `{ "days": 7, "from"?: "today" | "$path" }`: the rows whose `ui.dateField` falls within
  that many days from `from` (local midnight today by default).
- **`period`** (`"today"`, `"7d"` or `"30d"`) is a `stat`'s time window.
- **A read:** `{ "read": "dispatch.quote", "input": { "pickupLat": "$form.pickupLat", … } }`. These are rows the server works
  out for this moment rather than rows of a table, and any `each`, `map` or `choice` can list them. An `input` may be a `$path`:
  the read waits until its required inputs are known and runs again when they change, so a price follows the form with no
  arithmetic in the browser. References to a read's rows are checked like any other, and a `choice` over rows that stand for a
  real entity fills a reference to it.

A path crosses at most one relation, and a related row carries only its label fields (on a public
source, its public fields). Copy anything else onto the row, or `load` the record.

**Scope.** Templates and conditions read these roots:

| Root | Holds |
|---|---|
| `$page.<name>` | A record from the page's `load` (§4.3). A `principal` load is `null` for a signed-out visitor, so a page anyone can open may show "your" things inside `when: "signedIn"`. |
| `$params.<seg>` / `$query.<key>` | A route `[seg]` value / a query-string value: typed when the page declares it in `query` (§4.3), the raw string otherwise. |
| `$result` | In `onDone` (its `to` and its `toast`): what the action returned, or the record a `create`/`edit` form saved, e.g. `{ "page": "trip", "params": { "id": "$result.id" } }`, `"toast": "Added {$result.name}"`. |
| `$user` | The signed-in person: `id`, `email`, `firstName`, `lastName`, `fullName`. |
| `$<as>` | The current row of an `each`, or option of a `choice`. |
| `$form.<input>` | The current value of an input in the enclosing form or wizard. |
| `$wizard` | `step`, `count`, and `steps`, each with `id`, `title`, `index` and `state` (`done`, `current` or `todo`). A step passed over on a branch isn't counted. |
| `$<name>` | A value worked out by a `let` on this node or one around it (below). |
| `$auth.demoAccounts` | The demo accounts: `label`, `email`, `password`, `icon`, `description`. |
| `$now` | The current time, by the visitor's clock. It is blank while the page renders on the server, so server and browser agree in any time zone. It fills in once the page is live and refreshes every minute; until then, conditions on it are false. |

A surface chrome reads only `$user` and `$auth`.

**Templates.** In `text`, in a template string and in `img.src`, `{$path}` shows a value formatted
by its type: money, a date, an enum or state label (§4.6), a related row's label.
- `{fmt:$path}` picks the format: `money`, `date`, `datetime`, `time`, `weekday`, `day`, `month`,
  `number`, `relative`, `raw`, or the server's (§7.4) `decimal`, `percent`, `duration` (seconds) and `clock` (`"14:30"`).
- `{plural:$path|# night|# nights}` picks the form for the count (the locale's plural rules); `#` is the
  number. Use it wherever a count meets a noun, so "1 nights" never shows.
- Dates show in the viewer's time zone; a date-only field shows its calendar date.
- A brace that is not a placeholder is an error.
- Templates compile to typed code; they are never interpolated at runtime.

**Values worked out on the page (`let`).** Any element may work out values from the expression language
(§7.1) and name them; it and everything inside it read them as `$<name>`, and a later one may read an earlier one:

```jsonc
{ "el": "dl", "let": { "grams": { "mul": ["$page.gear.weightKg", 1000] },
                       "perTag": { "div": ["$page.gear.weightKg", { "max": [{ "len": "$page.gear.tags" }, 1] }] },
                       "band": { "if": { "$page.gear.weightKg": { "gte": 20 } }, "then": "heavy", "else": "light" } },
  "children": [ "{$grams} g, {decimal:$perTag} kg a tag: {$band}" ] }
```

- The names and meanings are the server's (§7.1): `add`, `sub`, `mul`, `div`, `mod`, `round`, `min`, `max`,
  `coalesce`, `if`, `fmt`, the text functions, `days`, `diff`, `startOf`, `endOf`, `part` and `shift` (an ISO
  duration). A missing value stays missing.
- `count`, `exists`, `sum`, `avg`, `min` and `max` read a list the page holds (`{ "sum": "$page.order.lines", "field": "qty" }`).
- Inside a form, `$form.<input>` keeps them live as the person types.
- Dates are the viewer's. What only the server can know is refused with where it belongs: rows the page
  hasn't loaded (a read, §4.9 data sources), a new code or `random` (a workflow step), the app's code functions
  (a procedure's answer), `$settings`.

**Conditions** (`when`, `classIf`) are `"signedIn"`, `"signedOut"`, or a predicate over `$paths`
(§7.3) with `all`, `any` and `not`:
- `{ "$s.spotsLeft": { "gt": 0 } }`
- `{ "$b.state": ["BOOKED", "WAITLISTED"] }`
- `{ "$page.me.endsAt": { "gt": "$now" } }`

A literal is checked against the field's enum values or states.

**Actions** (`button.action`, `form.action`, a wizard step's `run`):

| Action | What it runs |
|---|---|
| `{ "procedure": "book", "record": "$s" }` | A procedure (§5.4) on a row. A collection procedure takes no `record`. |
| `{ "transition": "bookingFlow.cancel", "record": "$b" }` | A transition (§5.1) on a row. |
| `{ "auth": "signIn" }`, `{ "auth": "register" }` | Signs in, or registers through the `registration` capability (§5.7). Forms and wizard steps only. |
| `{ "auth": "register", "registration": "hostSignup" }` | Registers through a named registration, when an app has several (§5.7). |
| `{ "query": "search", "params"?: { "slug": "$page.listing.slug" } }` | A search form: its values become the target page's URL query (empty ones left out, lists comma-joined, paging reset) and the browser goes there. Forms only. |
| `{ "fill": "body", "text": "{$r.body}" }` | Puts text into an input of the enclosing form (saved replies, suggestions). Buttons only. |
| `"submit"`, `"back"` | Submits the form; goes back one wizard step. Written with no `class`, either is drawn as the kit draws its own buttons (filled for submit, outlined for back), never as bare text. |
| `"signOut"`, `"toggleTheme"` | Signs out; switches between light and dark. |
| `{ "signInAs": "$a" }` | Signs in as a demo account, inside an `each` over `$auth.demoAccounts`. |

- A button on a row uses the kit's confirm and note dialogs. It is offered only while the viewer's
  roles and the row's state allow the action. An action that needs input belongs in a form.
- In a form, `"record": "$form.<name>"` lets the `choice` called `<name>` pick the row the action runs
  on, such as the plan to buy.
- `onDone: { "to": <page>, "toast": "…" }` goes to a page and shows a message after success, on a
  button, a form or a wizard. Both may read `$result` (`"toast": "Added {$result.name}"`).
  - Without a `toast`, the action's own wording shows: its `ui.successToast`, or the `message` a procedure
    returns (§5.4).
  - For a wizard, that is the wording of the last step that ran an action.
  - So drop the `toast` when the procedure says something more specific, like an order code or "you're on
    the waitlist".

**Forms.** Every required input of the action must have an `input`, `field` or `choice` in the form:
- sign-in needs `email` and `password`;
- registering also needs the registration's required fields.

A form with **no children** draws them itself: `{ "el": "form", "action": { "auth": "signIn" } }` is a whole
sign-in form. Each input becomes a `field` — its label, hint and the right control for its type (text, long text,
number with its bounds, money, a date, a choice of an enum's values, a switch, a card, a record to pick) — followed
by the form's error and its submit button, in the app's look for fields (`design.elements.field`). An input that
picks a record is a searchable picker (or a `choice`, for cards); a record given by `initial` is context, not asked
for. `{ "el": "field", "name": "message", "hint": "…" }` draws one input the same way inside a form with markup.

**Forms that make and change records.** `{ "el": "form", "create": "Task" }` is a whole "new task" form, and
`{ "el": "form", "edit": "$page.task" }` one that changes the loaded task — no procedure, no block:
- Its inputs are the entity's form fields (`ui.form`), or the ones `fields` lists. Each field is drawn by its type:
  decimals, percents, durations, times, colours, links, tags, several choices, files and images, a point, an
  address, JSON, markdown, rich text, a secret, and a **searchable picker** for a related record (several, for a
  many-to-many list).
- The server's fields are never asked: the owner a role always is (a patient booking for themselves), slugs,
  codes, kept and worked-out values. Listing one is an error that says why. A field a role may not set (`edit`,
  §3.2) is left out.
- A new record starts from its fields' defaults. An edit starts from the record and sends only what changed (with
  the version it read, for an entity with `version: true`).
- What the server refuses shows under each field it names; a required field left empty is marked too.
- `create` requires every required field to be asked; a picker's own condition narrows the rows it offers:
  `{ "name": "project", "where": { "colour": ["TEAL", "AMBER"] } }` (fields and plain values; the person's own
  access still applies).
- A drawn field may depend on the answers: `"when"` shows it (and sends it) only while a condition holds,
  `"requiredWhen"` makes it required only then.

```jsonc
{ "el": "form", "create": "Gear", "columns": 2,
  "fields": [ "name", "weightKg",
    { "name": "setupTime", "when": { "$form.weightKg": { "gte": 20 } } },
    { "name": "manual", "requiredWhen": { "$form.weightKg": { "gte": 50 } } },
    "tags" ],
  "onDone": { "to": { "page": "gear", "params": { "slug": "$result.slug" } }, "toast": "Added {$result.name}" } }
```

A declined payment or a refused rule appears in the form's `error`, and the person stays on the page.

A `money` input is typed in the currency's units (`180`, `1,250.50`) and held in cents. A link's `query` may use
`$paths` (`"query": { "checkIn": "$query.checkIn" }`, to carry a search on to a detail page); a value that is
not set is left out of the URL.

**Wizards.** `steps` holds two or more `{ "id", "title", "children", "run"?, "skip"?, "when"?, "class"? }`:
- A step's `run` happens when the step is submitted. The wizard moves on only if it succeeds.
- A step with its own `children` goes on only through a `{ "el": "button", "action": "submit" }` inside it. When it
  holds none, the kit adds Back (after the first step) and Continue (the last step: the wizard's finishing words) at
  its end, with a warning; place them yourself to put them elsewhere.
- Each required input must be asked at or before the step that runs its action. A step can't be left
  until the inputs it asks for are filled, if its own action or any later step's needs them.
- `skip: "signedIn"` skips the step for someone already signed in.
- `when` makes a step a branch: it is taken only while its condition holds of the answers so far
  (`{ "$form.weightKg": { "gte": 20 } }`), and isn't counted otherwise.
- `header` is drawn above every step, e.g. progress from `$wizard` (or a `steps` element).
- `create` / `edit` (as on a form) make the wizard save a record when its last step is done; each step then
  lists its `fields` (drawn by the kit, with Back and Continue) instead of holding children.
- `draft: true` keeps what was typed in this browser (per person) until the wizard is done, and says so when it
  comes back, with a way to start over. `param: "step"` puts the step in the URL: the browser's Back steps back,
  and a link or a reload lands on it (once the steps before it are answered).

```jsonc
{ "el": "wizard", "create": "Gear", "draft": true, "param": "step", "header": [ { "el": "steps", "variant": "bar" } ],
  "steps": [
    { "id": "basics", "title": "Basics", "fields": ["name", "weightKg"] },
    { "id": "setup", "title": "Setting up", "when": { "$form.weightKg": { "gte": 20 } }, "fields": ["setupTime", "manual"] },
    { "id": "look", "title": "Look", "fields": ["colour", "tags"] } ] }
```

```jsonc
{ "el": "wizard", "onDone": { "to": "me", "toast": "You're in. Let's train." },
  "header": [ { "el": "p", "text": "Step {$wizard.step} of {$wizard.count}" } ],
  "steps": [
    { "id": "account", "title": "Account", "skip": "signedIn", "children": [ … email, password … ] },
    { "id": "about", "title": "About you", "skip": "signedIn", "run": { "auth": "register" },
      "children": [ … firstName, lastName, a choice of goal … ] },
    { "id": "plan", "title": "Your plan", "run": { "procedure": "buyPlan", "record": "$form.plan" }, "children": [
      { "el": "choice", "name": "plan", "as": "p", "source": { "entity": "Plan", "public": true, "sort": "sortOrder:asc" },
        "option": { "class": "border-2 border-border p-5 aria-checked:border-primary", "children": [ "{$p.name} · {$p.priceCents}" ] } },
      { "el": "input", "name": "card", "part": "number", "label": "Card number" },
      { "el": "error" },
      { "el": "button", "action": "submit", "pendingText": "Charging…", "text": "Pay & start" } ] } ] }
```

**Page shells and headings.** A view page with `layout: "wide"` or `"narrow"` sits in the design's page
container (`design.page`); its own `class` adds to it (a grid, another padding — the page's classes win). Its
heading is the `pageHeader` element, whose title is the page's `title` unless it gives one:

```jsonc
{ "id": "host-replies", "surface": "hosting", "path": "/hosting/quick-replies", "title": "Quick replies", "layout": "wide", "view": [
  {"el": "pageHeader", "eyebrow": "Inbox", "lead": "Saved answers you can drop into any conversation."},
  {"el": "block", "block": {"type": "crud", "entity": "QuickReply"}}
]}
```

**Chrome.** A surface's `chrome` replaces the kit's frame for every page of the surface: its header and footer,
written as the app's own markup with the **chrome blocks** placed in it. Each block draws one piece and owns its
behaviour (who is signed in, roles, the current page, closing on navigation, focus, the theme, the words) and has
no layout of its own, so the arrangement — rows, columns, where the account sits, what shows on a phone — is the
app's, and no two apps need share it:

| Block | Draws | Reads |
|---|---|---|
| `headerBar` | the header landmark: sticky, static, over the first section, or hiding while scrolling down | — |
| `brand` | the mark and the name as a link home: inline, mark, name or stacked | `brand` |
| `sideBar` | side navigation beside the page, in its flow: always open, an icon rail with its names as tooltips and a button that opens it beside the page, or one that folds to its icons; collapsed, the blocks in it hide their words instead of being cut off; hidden on phones | its children (`brand`, a `navLinks` list, the account control …) |
| `navLinks` | a row or list of links, the current page marked; hidden, scrolling or shown on phones | its `links`, or a `menus` key (badges) |
| `mobileNav` | a menu button opening a sheet or the whole screen: the links, actions, the account, notes, the theme | the header's `navLinks` (when it has none of its own), `navbar.account` |
| `accountMenu` | the account control: a face, a pill, a name, words, an icon or a button, opening a dropdown or a sheet; signed out a menu, links, a button or nothing | `navbar.account` |
| `themeToggle` | the light / dark switch: an icon, a switch, words, or Light \| Dark | — |
| `bell` | the notifications bell | `navbar.notifications` |
| `footerLinks` | titled columns, one row, or a list of links and lines | `footer.columns` (or its own) |
| `socialLinks` | the social links: icons, icons and names, names | `footer.social` |
| `smallPrint` | © year and brand, the note, the payment marks | `footer.note`, `footer.payments` |

```jsonc
"<surface>": { "layout": "<layout>", "access": "<access>", "basePath": "<path>", "home": "<page id>",
  "chrome": { "class": "<classes>", "main": "<classes>",
    "header": [ { "el": "headerBar", "variant": "<sticky | static | overlay | autoHide>", "children": [
      { "el": "div", "class": "<classes>", "children": [
        { "el": "mobileNav" }, { "el": "brand" },
        { "el": "navLinks", "links": [ { "label": "<words>", "to": "<page id>" } ] },
        { "el": "accountMenu", "variant": "<trigger>" } ] } ] } ],
    "footer": [ { "el": "footer", "class": "<classes>", "children": [
      { "el": "brand", "variant": "name" }, { "el": "footerLinks" }, { "el": "socialLinks" }, { "el": "smallPrint" } ] } ] } }
```

- `class` styles the wrapper, and `main` the element that holds the page.
- Arrange the blocks with any markup; style them with `parts`, `class` and `design.elements.<block>`.
- A `navLinks` row is hidden on phones unless it scrolls or shows (`phone`); a header whose links are hidden needs a
  `mobileNav` (an error otherwise), and a `mobileNav` without links of its own takes the header's.
- Every signed-in area needs an account control (`accountMenu`, or a `mobileNav` with the account), and a public
  area offers sign-in (warnings otherwise). Never hand-build an account menu or a phone drawer: they are blocks.
- Side navigation is a top-level `sideBar` in `header`: the compiler sets it beside a column with the rest of the
  header, `main` and the footer, so nothing sits under it and nothing is offset. Never hand-build a rail — fixed or
  sticky at full height, a width that changes on hover, or `main` offset to make room (warnings; Studio refuses them).
  A sideBar is hidden on phones: its links need a `mobileNav` in a bar shown below `md` (an error otherwise).
- **A header row holds at most 7 links.** A `navLinks` row (not a `variant: "list"`, not inside a `sideBar`) in a signed-in
  area is an error when any role sees 8 or more links in it; in a public area it is a warning. Give that area a side menu
  instead: `sideBar` (brand, `navLinks` `variant: "list"`, account) plus the `md:hidden` phone bar with `mobileNav`. A row
  of links is one line: what does not fit folds into a "More" menu (`overflow: "none"` turns that off), so links never wrap
  or get cut off. `bun studio/builder/src/fix-nav.ts <app> [--fix]` lists or converts an existing spec.
- `siteHeader` and `siteFooter` are the one-node quick default: every app that uses them gets the same header and
  footer.
- A block's dropdown or sheet opens over the page, in the page's light or dark mode, not its header's.
- The surface's `access` still guards it; its `layout` and `canvas` no longer frame it.
- A page with `layout: "auth"` is drawn without the chrome (sign-in, join).
- Kit blocks don't belong in a chrome.

**Fragments.** `frontend.views` maps names to lists of elements; `{ "el": "use", "view": "<name>" }`
includes one. A fragment sees the scope where it is used. A fragment that includes itself is an error.

A fragment can take **params**: `{ "params": { "p": {}, "target": { "default": "trip" } }, "children": [ … ] }`,
used as `{ "el": "use", "view": "listingCard", "with": { "p": "$x" } }`. A `$path` param becomes an alias
inside the fragment (`$p.title`); a literal is written into its strings wherever `{@name}` appears, and the
result is checked at each use. That includes icons: `{ "el": "icon", "icon": "{@icon}" }` takes each use's
`with.icon` and checks that name against lucide (HAVEN's `amenity` card). A param without a `default` is required.

**The 404 page.** `frontend.notFound` is a list of elements. It is drawn inside the chrome of the
surface at `/`, when that surface has one.

**Design classes.** `design.css` (§4.7) gives views the design's type: `ds-display` (the heading
font, weight, tracking and case), `ds-eyebrow`, `ds-nav` and `ds-pill`. Colour classes such as
`bg-primary`, `text-muted-foreground` and `border-border` follow the palette in both modes. A look used
more than once is a named style (`"class": "@panel"`, from `design.styles`). CSS that classes can't express,
such as keyframes or outlined text, goes in `design.customCss`.

**What the generator writes**

| File | Contents |
|---|---|
| `web/src/app-gen/views/pages/<page-id>.tsx` | The page's markup, as a client component. Each element that loads data or runs an action becomes a small component of its own. |
| `web/src/app/(<surface>)/<path>/page.tsx` | A server route: the page's `metadata` (its title), and the view inside `<Suspense>`. |
| `web/src/app-gen/views/chrome/<surface>.tsx`, `web/src/app/(<surface>)/layout.tsx` | The surface's header, footer and gate. |
| `web/src/app-gen/views/pages/_not-found.tsx`, `web/src/app/not-found.tsx` | The 404 page. |

The views use the kit's view runtime (`web/src/appkit/view-runtime.tsx`) for behaviour only: queries,
the session, actions and their dialogs, forms, wizards and formatting. Every element and class comes
from the manifest. The output is deterministic, and nothing is written while a view has errors.

---

## 5. Workflow files

Every file in `workflows/` declares a `kind`. Files are merged by name and the output does not
depend on file order. Names must be unique across files.

| `kind` | Contents |
|---|---|
| `stateMachine` | The lifecycle of one entity, plus optional `procedures` and `fragments`. |
| `procedures` | Actions outside a lifecycle. |
| `fragments` | Reusable step lists. |
| `checkout` | The commerce capability: quote and place an order. |
| `registration` | Public sign-up. |

### 5.1 State machines

```jsonc
{
  "$schema": "../../../tools/modctl/schema/app/workflow.v2.schema.json",
  "kind": "stateMachine",
  "name": "orderFulfillment",
  "label": "Order fulfillment",
  "subject": "Order",                                   // adds Order.state
  "initial": "PENDING_PAYMENT",
  "states": ["PENDING_PAYMENT", "PAID", "PROCESSING", "SHIPPED", "DELIVERED", "COMPLETED", "CANCELLED", "EXPIRED", "RETURNED"],
  "final":  ["COMPLETED", "CANCELLED", "EXPIRED", "RETURNED"],
  "transitions": [
    {
      "action": "cancel",
      "label": "Cancel order",
      "from": ["PENDING_PAYMENT", "PAID"],
      "to": "CANCELLED",
      "roles": "CUSTOMER|SUPPORT|ADMIN",
      "pre": { "requireNote": "Tell us why you're cancelling" },
      "effects": [
        { "set": { "cancelledAt": "$now" } },
        { "use": "releaseOrder" },
        { "notify": { "to": "$row.customer.user", "title": "Order {orderNumber} cancelled", "link": "account-order" } }
      ],
      "ui": { "danger": true, "confirm": "Cancel this order?" }
    },
    {
      "action": "expire",
      "from": "PENDING_PAYMENT", "to": "EXPIRED", "roles": "system",
      "timeout": { "after": "$settings.unpaidExpiry", "since": "placedAt", "where": { "paymentMethod": "CARD" } },
      "effects": [ { "use": "releaseOrder" } ]
    }
  ],
  "procedures": [ … ],
  "fragments":  { … }
}
```

**Transition keys**

| Key | Meaning |
|---|---|
| `action` | camelCase name. HTTP route: `POST /<app>/<entities>/:id/transition/<action>`. |
| `from` / `to` | A state or a list of states (`"*"`: any state), and the target state. |
| `roles` | Who may fire it. An action whose roles are only `system` has **no HTTP route**: only other workflows (`transition` steps) and timers can fire it. |
| `input` | Typed dialog fields (§5.2), read as `$input.<name>`. Never persisted unless a step writes them. |
| `pre` | Preconditions (§5.3), checked inside the transaction before anything is written. |
| `effects` | Steps (§6) that run after the state change, in the same transaction. |
| `timeout` | Fire automatically as `system`, for rows in `from` that match `where`: `{ "after": "PT30M", "since": "placedAt" }` once that long has passed since a date field (or `createdAt`); `{ "at": "startsAt", "before": "PT1H" }` an hour before a date field (a reminder), `{ "at": "startsAt", "after": "PT2H" }` two hours after it. Durations are ISO (`P1W`, `P1M` and `P1Y` count by the calendar) or a duration setting. `where` may use `$now`, `$today` and `$settings.<key>` (§7.1). |
| `ui` | `confirm` (confirmation text), `successToast` (the message shown after it runs), `danger` (red button), `noteLabel`. |

### 5.2 Input fields

These are used by transitions, procedures and flows.

| `type` | Extra keys | Value |
|---|---|---|
| `string`, `text` | `required`, `min`, `max`, `pattern`, `default` | string |
| `int`, `money` | `required`, `min`, `max`, `default` | integer (money in minor units) |
| `boolean` | `default` | boolean |
| `date`, `datetime` | `required` | ISO string |
| `enum` | `values`, `default` | one of `values` |
| `enumOf` | `of: "Model.field"` | one of that enum field's values |
| `ref` | `entity`, `where` | the id of a row the caller can read that matches `where` |
| `lines` | `from: "$row.<inverse>"`, `quantity { min, max }`, `min`, `max`, `display` | `[{ item, quantity }]`, picked from a child list of the subject. `max` is an expression over `$item`, e.g. `{ "sub": ["$item.quantity", "$item.returnedQty"] }`. |
| `card` | none | `{ number, expMonth, expYear, cvc, name }`. Luhn-checked and passed to the gateway; **never stored**. |

Every input also takes `label`.

### 5.3 Preconditions (`pre`)

| Rule | Meaning |
|---|---|
| `requireNote: true \| "<prompt>"` | A non-empty note is required. It is stored in history and read as `$note`. |
| `requireFields: [field…]` | These subject fields must be set: already on the record, or sent with the move (`fields`, and its dialog asks for them). |
| `where: [{ test, message, status? }]` | An absolute predicate (§7.3) that must hold. |
| `exists` / `notExists: [{ entity, where, message, status? }]` | Some row must (or must not) match an entity-relative predicate. |
| `within: [{ since, for, message }]` | `$now` must be within `for` (a duration) of the `since` datetime path. |

A failure returns `status` (default **409**) with `message`, except for a missing note, which returns
**400** because it is bad input.

When the UI lists available actions (`GET …/:id/actions`), each action is evaluated against these
rules. A disabled action is shown with its reason.

### 5.4 Procedures

```jsonc
{
  "name": "requestReturn",
  "label": "Request a return",
  "subject": "Order",                       // row procedure → POST /<app>/orders/:id/actions/request-return
  "roles": "CUSTOMER|SUPPORT",
  "when": ["DELIVERED"],                    // subject states in which it is offered
  "input": {
    "reason": { "type": "enumOf", "of": "ReturnRequest.reason", "required": true },
    "lines":  { "type": "lines", "from": "$row.lines", "min": 1,
                "quantity": { "min": 1, "max": { "sub": ["$item.quantity", "$item.returnedQty"] } },
                "display": ["productName", "variantName"] }
  },
  "pre":   { "within": [ { "since": "$row.deliveredAt", "for": "$settings.returnWindow", "message": "The return window has closed" } ] },
  "steps": [ { "create": "ReturnRequest", "as": "rma", "data": { "order": "$row.id", "reason": "$input.reason" } }, … ],
  "returns": { "returnRequestId": "$rma.id" },
  "ui": { "successToast": "Return requested" }
}
```

- **Collection procedure.** Without a `subject`, a procedure is a collection action at
  `POST /<app>/actions/<kebab-name>`, e.g. `receiveStock`.
- **Response.** The response is `{ ok: true, ...returns }`.
- **Idempotent.** `"idempotent": true` answers a repeated `Idempotency-Key` header (a retry after a dropped
  connection, a double click) with the first answer, plus `"replay": true`, instead of doing the work twice. The key
  is taken before the work starts, so a second request with it while the first still runs gets 409; answers are kept
  for a day.
- **`charge` steps.** A procedure that contains a `charge` step instead responds with
  `{ approved, message, … }`. A declined payment is committed, not rolled back.
- **The message after a run.** The UI shows `ui.successToast`. Without one, it shows the `message` the
  procedure returns, which can depend on the outcome (`if`, §7.2). VOLT's `book` re-reads the booking
  it made and returns `{ "if": { "$placed.state": "WAITLISTED" }, "then": { "fmt": "The class is full:
  you're #{$placed.position} on the waitlist." }, "else": "You're booked. See you there." }`.

### 5.5 Fragments

A fragment is a named list of steps. You inline it with `{ "use": "<name>" }`. Fragments may live
in their own file (`"kind": "fragments"`) or inside a state machine. ShopCart's `releaseOrder`
restocks every line, gives the coupon back, and voids or refunds the payment. It is shared by
`cancel`, `abort` and `expire`.

A fragment can take **params**: `{ "params": { "text": { "doc": "…" } }, "steps": [ … ] }`, used as
`{ "use": "systemMessage", "with": { "text": "The request expired. Nothing was charged." } }`. Inside its steps,
`{@text}` is replaced by the param: a whole `"{@name}"` string takes the value as it is (a number, an object), an
embedded one its text. The steps are checked once the params are in; an unknown or missing param is an error at the
use (a param with a `default` may be left out). HAVEN posts every system line in a guest's thread with one
`systemMessage` fragment.

### 5.6 The `checkout` capability

Checkout is built in. Your spec **maps it onto your own entities**; it does not define new ones.

| Section | Maps |
|---|---|
| `catalog` | The variant entity and its product, price, stock, active, sku and label fields, plus the product's title and the product `states` that may be sold. |
| `limits` | `maxLines` and `maxQuantityPerLine`. |
| `address` | The address entity and its owner relation. Address fields are snapshotted onto the order via `order.addressSnapshot`. |
| `shipping` | The shipping-method entity, with `price`, `freeOver` and `active`. |
| `coupon` | The coupon entity: `code`, `active`, `kind` with `percent` / `fixed` value fields, `minSubtotal`, `startsAt` / `endsAt`, `maxUses`, `usedCount`, `maxUsesPerCustomer`, and `activeOrderStates` (orders that still count as a use). |
| `tax` | `rateBps` (an expression, usually `$settings.taxRateBps`) and `base`: `subtotalMinusDiscount` or `subtotalMinusDiscountPlusShipping`. |
| `payment` | `methods { CARD: { label }, COD: { label, maxTotalCents } }` and the payment `record` to create (entity, order, customer, method, amount). |
| `order` | The order entity and where to write customer, `placedAt`, `idempotencyKey`, shipping method, coupon, payment method, note, totals, counts and the address snapshot. |
| `line` | The line entity, plus `snapshot` (expressions over `$variant`, e.g. product name and sku at the time of sale). |
| `stock` | `ledger` (a movement row per line, with `balanceAfter`) and `onLine` steps (`$order`, `$line`, `$variant`). |
| `after` | Steps run once the order exists (`$order`, `$payment`), e.g. notifications. |

What the generated `POST /<app>/checkout/quote` and `/place` endpoints guarantee:

- Prices come from the database, never from the client. Only sellable products and active
  variants are accepted.
- Stock decrements are guarded and taken in a stable order. Two buyers can never both get the last
  unit: the loser gets 409 and nothing is written.
- Tax is computed with half-up rounding. Coupons give precise reasons when rejected.
- `checkoutKey` makes placing an order idempotent: a retried request returns the same order.
- Everything happens in one transaction: order, lines, ledger, coupon count and payment row.

### 5.7 The `registration` capability

```json
{
  "kind": "registration", "name": "customerSignup",
  "role": "CUSTOMER", "principal": "Customer", "userField": "user", "email": "email",
  "password": { "minLength": 8 },
  "fields": { "firstName": { "required": true, "max": 60, "user": "firstName" }, "lastName": { "required": true, "user": "lastName" }, "phone": {} },
  "after": [ { "notify": { "to": "$user.id", "title": "Welcome to ShopCart, {$principal.firstName}!" } } ]
}
```

`POST /<app>/account/register` is public. In one transaction it creates:
- the `User` with the given role;
- the principal row with the listed fields.

In `after`, `$user` is the new User and `$principal` the new principal row (`$user.id`, `$principal.firstName`).

It then signs the new user in by setting the session cookies. This is the only public write in an
app.

**Several registrations.** An app may declare one per self-registering role (HAVEN: `guestSignup` for GUEST,
`hostSignup` for HOST). The first (or the one marked `"default": true`) answers
`POST /<app>/account/register`; each one also answers `POST /<app>/account/register/<name>`. A view form picks
one with `{ "auth": "register", "registration": "hostSignup" }`, an `authForm` block with `registration`, and
a scenario with `"do": "register:hostSignup"`.

### 5.8 The `stay` capability

Date-range bookings of a resource (homes, rooms, desks, equipment), race-free:

```jsonc
{ "kind": "stay", "name": "stays",
  "resource": { "entity": "Listing", "states": ["LISTED"],                 // what is booked, and when it can be
                "price": "nightlyCents", "weekendPrice": "weekendCents", "cleaningFee": "cleaningCents",
                "extraGuest": { "fee": "extraGuestCents", "after": "guestsIncluded" },
                "maxGuests": "maxGuests", "minNights": "minNights", "maxNights": "maxNights",
                "advanceDays": "advanceNoticeDays", "prepNights": "prepNights", "windowMonths": "availabilityMonths",
                "weeklyDiscount": "weeklyDiscountPct", "monthlyDiscount": "monthlyDiscountPct", "instant": "instantBook" },
  "holds":  { "entity": "Night", "resource": "listing", "date": "date", "kind": "kind", "booking": "reservation",
              "bookingLabel": "guestName", "bookingImage": "guestAvatarUrl" },                // what the owner's calendar shows
  "prices": { "entity": "CalendarDay", "resource": "listing", "date": "date", "price": "priceCents" },  // custom prices only
  "fees":   { "guestBps": "$settings.guestFeeBps", "hostBps": "$settings.hostFeeBps", "taxBps": "$settings.occupancyTaxBps" } }
```

- **One hold per night.** The `holds` table is unique on (resource, date), with kind `NIGHT` (booked) or
  `BLOCKED` (the host's). A double booking is refused by the database and answered as a clear 409.
- **Steps** (§6): `quote` prices a stay and binds `$q` (`nights`, `guests`, `checkIn`, `checkOut`,
  `nightlyCents` (the average night), `subtotalCents`, `discountCents`, `discountPct`, `discountKind`,
  `cleaningCents`, `extraGuestCents`, `baseCents`, `guestFeeCents`, `taxCents`, `totalCents`, `hostFeeCents`,
  `payoutCents`, `instant`) or stops with the reason the stay can't be booked; `hold`, `release`, `block`,
  `unblock` and `price` write the calendar.
- **Endpoints:** public `POST /<app>/stay/quote` and `GET /<app>/stay/availability`, and
  `GET /<app>/stay/calendar` for the resource's owner. The owner's calendar also lists each booking on screen as
  `bookings: [{ id, from, to, label, image }]`: its whole run of nights (`to` is the check-out day) and the
  booking's `bookingLabel` / `bookingImage` fields (optional; both must be fields of the booking's entity). The
  `calendar` element draws each run as a bar with that label, and its `bookingPage` opens the booking.
- **Search:** the resource's public list accepts `checkIn`, `checkOut` and `guests` and returns only what is
  free for the whole stay (preparation nights, minimum and maximum stay, notice and window included).
- **Booking** is an ordinary procedure: quote → create the reservation → hold → charge
  (`onFailure: assert` rolls everything back) → confirm by a system transition when instant.

### 5.9 The `dispatch` capability

On-demand matching: a request is offered to the nearest free providers for a few seconds at a time until one accepts
(ride-hailing, delivery, couriers, home services). The spec maps it onto the app's own entities:

```jsonc
{ "kind": "dispatch", "name": "rides",
  "request":  { "entity": "Ride", "tier": "rideType", "pickup": ["pickupLat", "pickupLng"], "dropoff": ["dropoffLat", "dropoffLng"], "provider": "driver",
                "searching": "MATCHING", "since": "searchingSince", "noneFound": "noDrivers", "onboard": ["IN_PROGRESS"],
                "requester": { "entity": "Rider", "slot": "currentRide" } },
  "provider": { "entity": "Driver", "tier": "rideType", "position": { "lat": "lat", "lng": "lng", "seenAt": "seenAt", "heading": "heading" },
                "slot": "currentRide", "states": ["ONLINE"], "simulated": "isSimulated" },
  "offer":    { "entity": "Offer", "request": "ride", "provider": "driver", "expiresAt": "expiresAt", "pending": "PENDING", "expire": "expire",
                "copy": { "pickupAddress": "pickupAddress", "fareCents": "fareCents" } },   // what a provider may read before accepting
  "tier":     { "entity": "RideType", "base": "baseCents", "perKm": "perKmCents", "perMin": "perMinCents", "minimum": "minCents", "active": "active" },
  "match":    { "batch": 2, "offerFor": "PT15S", "radiusM": [2000, 16000], "widenEvery": "PT20S", "staleAfter": "PT45S", "giveUpAfter": "PT3M" },
  "travel":   { "roadFactorPct": 130, "speedKph": 30 },
  "simulate": { "accept": "accept", "arrive": "arrive", "start": "start", "complete": "complete" },
  "demo":     { "center": [51.5074, -0.1278], "places": [{ "name": "…", "address": "…", "lat": 51.53, "lng": -0.12 }] } }   // where the demo data goes
```

- **Places** are `int` columns, degrees × 1,000,000. **Distance** is the straight line times `roadFactorPct`; time follows from `speedKph`. There is no road routing.
- **Matching** is a tick every 2 seconds that keeps nothing in memory, so a restart carries on. A provider is offered work only if they are in one of `states`, have nothing in `slot`, sent a position within `staleAfter`, match the tier and are inside the radius, which doubles every `widenEvery`. The `batch` nearest get it at once; the first to accept takes it. After `giveUpAfter` the system runs `noneFound`.
- **Offers are ordinary rows with their own state machine.** `Offer` needs `"unique": [["ride", "driver"]]`. Accepting is a normal transition whose effects claim the provider's slot (`update` with `require`) and fire the request's assignment (`transition` with `require`), so roles, scopes, history and buttons all work as usual.
- **Slots are freed for you.** Every transition of the request's state machine into a final state frees both slots, and one back into `searching` frees the provider's.
- **Reads** a view can list (§4.9): `dispatch.quote` (public: `pickupLat`, `pickupLng`, `dropoffLat`, `dropoffLng`; a row per tier with its fields, `fareCents`, `distanceM`, `km`, `minutes`, `etaS`, `etaMin`), `dispatch.track` (`request`; the parties only: rows `pickup`, `dropoff` and `provider` with `kind`, `lat`, `lng` in degrees, `heading`, `ageS`, `etaS`, `etaMin`, `label`) and `dispatch.nearby` (the free providers, unnamed).
- **Routes:** `POST /<app>/dispatch/position` (the provider's own browser, through the `locationReporter` element; one small write, no history), `GET /<app>/reads/<name>` and `GET /<app>/time`.
- **The demo simulator** runs only with `APP_DISPATCH_SIM=on` (generated dev projects set it): providers with the `simulated` field set answer offers and drive the job through the `simulate` actions, so one person can watch a whole trip.
- Every app with this capability also gets the checks `DP1`–`DP6` in `app:test`.

### 5.10 Checked TypeScript modules

For the one thing steps can't express. Modules live in `specs/<app>/code/api/` and are copied into the project.

A **procedure** runs a module instead of steps. It declares its roles and inputs as usual, so its callers are still checked:

```jsonc
{ "name": "settle", "label": "Settle up", "roles": "ADMIN", "code": "settle", "input": { "weeks": { "type": "int", "required": true } } }
```

```ts
// specs/<app>/code/api/settle.ts
import type { CodeCtx } from '../../platform/code';

export async function run(c: CodeCtx<{ weeks: number }>) {
  if (c.input.weeks < 1) c.fail(409, 'At least one week');
  return { done: await c.tx.payout.count() };
}
```

A **function** is declared in a `kind: "code"` file and called from any expression:

```jsonc
{ "kind": "code", "name": "helpers", "functions": [{ "name": "triple", "file": "maths", "args": ["int"], "returns": "int", "why": "…" }] }
// used as { "call": "triple", "args": ["$input.n"] }
```

A module gets the transaction, the actor, its input, the record, the time, the settings and `fail`. It may import only `../../platform/code`, `zod` and its neighbours, and may not use `process`, `fetch`, `eval` or `require`: `app:check` refuses it otherwise. That catches mistakes and is not a sandbox, because a module runs inside the API. The project's compiler checks the code itself.

A module writes the app's rows through `c.write`, so the entity's hooks, invariants and audit log run as for any other
write: `await c.write.create('Payout', () => c.tx.payout.create({ data }))`, `await c.write.update('Payout', id, () => c.tx.payout.update({ where: { id }, data }))` (the record's id comes second), `c.write.updateMany`, and `await c.write.delete('Payout', id)`.
Writing them straight through `c.tx` still works, and is reported once in the API's log, since it skips those rules.

---

### 5.11 Working together: live updates, chat and calls, files, order and links

These are built into every generated app; a manifest switches each on where it needs it.

**Live updates.** A signed-in tab keeps one server-sent event stream (`GET /apis/v1/live`). It hears that a table
changed (`record.changed`, to the roles that may list it), new notifications, chat messages and calls, always after the
write has committed (a rolled-back write tells nobody). Pages re-read through the normal API, so the stream carries no
data anyone couldn't read. Lists and counts with `live` poll slowly while the stream is open and at their own pace when
it is down. The browser opens the stream once the page has gone quiet (no new request for 1.5 s). One API process: the
stream, the calls in progress and the typing indicators live in its memory; a restart is seen by clients as a resync.

**Chat** (`backend.chat`, the `chat` element):

```jsonc
"chat": {
  "direct": ["@STAFF", ["CUSTOMER", "SUPPORT"]],   // who may start a conversation with whom (a role expression talks among itself)
  "groups": "@STAFF",                               // who may start a group (at most 20 people)
  "records": [{ "entity": "Booking", "members": ["$row.guest.user", "$row.host.user"], "staff": "OPS" }],
  "calls": true,                                    // voice and video, up to 4 people, with screen sharing
  "files": true                                     // or { "accept": ["image", "pdf"], "maxMb": 20 }
}
```

- A conversation is its members': anyone else gets 404, its files too. A record's members are worked out from the
  record each time it is opened (someone taken off the booking loses its chat); `staff` roles that may see the record
  join it when they open it.
- Messages page newest first, are kept once however often they are retried, can be replied to, edited for 15 minutes,
  removed and reacted to. Reading moves a marker forward (unread counts, "seen by"). Someone with no tab open gets a
  notification (`kind: "messages"`) that opens the page holding `{ "el": "chat" }`.
- Calls are peer to peer in the browsers (WebRTC); the API only rings and relays connection details. Address finding:
  `RTC_STUN` (default Google's public STUN server; `none` turns it off), and a relay for strict networks from
  `RTC_TURN_URL` with `RTC_TURN_USER`/`RTC_TURN_PASS`, or `RTC_TURN_SECRET` for short-lived passwords. `CALL_RING_S`
  sets how long a call rings (45 s).
- Step `{ "chat": { "say": "<template>", "on": "$row"? } }` posts a message from the app into a record's chat. Menu
  item `"badge": "chat"` shows the unread total.

**Files on a record** (`attachments` on an entity, the `attachments` element):

```jsonc
"attachments": true   // images and PDFs, 20 MB, 20 files; or:
"attachments": { "accept": ["image", "pdf", "office", "text", "archive", "media"], "maxMb": 10, "max": 50, "add": "@STAFF", "remove": "uploader" }
```

What a file is gets read from its bytes (SVG and HTML are never accepted). Who may read one: whoever added it, or whoever
may see its record (the record's role and ownership checks). `add` defaults to the roles that may update the record and
its owner; `remove` to whoever added it plus the roles that may update the record. Files are removed with their record.
A create form stages files before its record exists (`{ "el": "attachments", "name": "files", "entity": "Task" }`); a
procedure hands them over with the step `{ "attach": { "stage": "$input.files", "to": "$created" } }` (a CRUD create
form does it by itself). Settings: `ATTACH_MAX_MB` (default 20), `ATTACH_HARD_MAX_MB` (200).

**Hand-kept order** (`"ui": { "rank": true }`): the compiler adds a system field `rank` (or name an optional string
field). New rows go last; `POST /<app>/<entities>/:id/move { after?, before?, transition?, set? }` places a row between
two others and, in the same write, runs a transition (checked as if pressed) or sets a field (an enum column). The
`board` element uses it.

**Links that may not close a loop**: on a link entity with two relations to the same entity,
`"invariants": [{ "acyclic": { "from": "task", "to": "blocker" }, "message"?: "…" }]` refuses a link that would make a
cycle (409), checked one at a time so two links made together can't close one either. The `gantt` element draws them.

**Lists over a window**: a list read with `from`/`to` and `rangeBy=<start field>&rangeEnd=<end field>` returns the rows
that overlap the window (a task that began last month and runs into it); a bounded window (up to 400 days) may read up
to 500 rows, other lists 100. A relation filter takes a comma list of ids (`?taskId=a,b,c`).

### 5.12 Schedules

A `schedule` file holds steps the app runs by itself on a timetable, as the system, in the app's time zone:

```json
{ "kind": "schedule", "name": "dailyDigest", "every": "day at 09:00",
  "steps": [ { "forEach": { "entity": "Task", "where": { "dueOn": { "lt": "$today" }, "state": ["OPEN"] } }, "as": "t",
               "do": [ { "notify": { "to": "$t.owner", "title": "{$t.title} is overdue" } } ] } ] }
```

- `every`: `"day at 09:00"`, `"hour"`, `"hour at :15"`, `"15 minutes"`, `"week on mon at 08:30"`, `"month on 1 at 06:00"`,
  or a five-part cron (`"0 9 * * 1-5"`).
- Each due time runs **once**, even with several servers. One missed while the app was down runs when it starts (the
  latest only); a schedule never runs for times before it existed.
- In tests, `POST /platform/test/work { "asOf": "<iso>" }` runs every due schedule, timer, email and job at that moment.

### 5.13 Background jobs

A `job` file is work too long for one request — recalculating thousands of rows, a bulk change — walked in the
background a batch at a time, each batch its own transaction, its progress readable as it goes:

```json
{ "kind": "job", "name": "tidySupplies", "label": "Tidy supplies", "roles": "ADMIN",
  "input": { "prefix": { "type": "string", "required": true } },
  "each": { "entity": "Supply", "where": { "name": { "startsWith": "$input.prefix" } } }, "as": "item", "batch": 100,
  "do": [ { "set": { "name": { "upper": "$item.name" } } } ] }
```

- Start one with an `enqueue` step (§6), inside the write that asks for it, or `POST /jobs/<name>` (its `roles`).
- `GET /jobs/<id>` says how far it is (`queued`, `running`, `done`, `failed`; done of total); `GET /jobs` lists the
  caller's own. A failure keeps what earlier batches did and says why it stopped.
- `do` runs for each row as `$<as>` (`$item` by default); a `set` there writes that row. Every row's work goes
  through its entity's rules, like any write.

---

## 6. Steps

Steps are the single behaviour vocabulary. They are used in transition `effects`, procedure
`steps`, entity `hooks`, fragments, and capability `after` / `onLine`. Steps run in order, inside
the caller's database transaction.

| Step | Shape | Effect |
|---|---|---|
| `assert` | `{ "assert": <predicate>, "message": "…", "status": 409 }` | Stop with `status` unless the predicate holds. |
| `set` | `{ "set": { field: expr }, "on": "$alias"? }` | Write fields on the subject (or on an alias, or on `$actor.<principal>`). |
| `update` | `{ "update": "Model", "where": <entity predicate>, "set": { … }, "require"?: true, "message"?: "…", "status"?: 409 }` | Bulk update. With `require`, it is an **atomic claim**: the condition is decided by the database as it writes, so of two people at the same moment exactly one succeeds and the other is stopped with `message`. Use it for "one active ride per person". A rule that reads first and writes afterwards can be passed by both. |
| `adjust` | `{ "adjust": "Model", "id": expr, "field": "stockOnHand", "by": expr, "min": 0, "max": expr?, "message": "…", "as": "alias"? }` | Guarded atomic increment or decrement. If the result would leave `[min, max]`, nothing is written and 409 is returned. `$alias.before` / `$alias.after` hold the values. |
| `create` | `{ "create": "Model", "data": { … }, "as": "alias"? }` | Create a row. Numbering is applied. A workflow subject starts in its initial state with a history entry. |
| `find` | `{ "find": "Model", "id"?: expr, "where"?: <entity predicate>, "orderBy"?: "field:desc", "as": "alias", "require"?: false, "message"?: "…" }` | Load one row into an alias. A missing row stops with a 409 and `message`, unless `"require": false` or a later step tests the alias with `isNull` (then it is simply empty). |
| `each` | `{ "each": "$row.lines" \| "$input.lines", "as": "line", "do": [ … ] }` | Loop over a child list or a `lines` input (every item; keep such lists small). |
| `if` | `{ "if": <predicate>, "then": [ … ], "else": [ … ] }` | Branch. |
| `transition` | `{ "transition": { "workflow": "paymentFlow", "action": "refund", "target": "$payment.id" \| "targets": "$row.payments", "when": ["CAPTURED"], "where"?: …, "note"?: "…", "input"?: { … }, "require"?: true } }` | Fire another workflow's action on related rows in the **same transaction**. It runs that action's full pipeline: pre, effects and history, with `cause` set. `when` skips rows in other states. `require` makes a skip an error. |
| `notify` | `{ "notify": { "to": "$row.customer.user" \| { "roles": ["SUPPORT"] } \| [ … ], "title": "<template>", "body"?: "<template>", "link"?: "<page id or path>", "kind"?: "approvals", "channels"?: ["app", "email"] } }` | In-app notification. The link opens that page for the subject record. With `"email"` in `channels` it is emailed too (§3.4). A role's notification reaches only the people of that role who may read the record. |
| `email` | `{ "email": { "to": "$row.customer.user" \| "$input.email" \| [ … ], "template": "confirmed", "data"?: { "name": "$row.name", … } } }` | An email from `backend.emails` (§3.4) through the Outbox, to a user id or an address. |
| `forEach` | `{ "forEach": { "entity": "Invoice", "where"?: <entity predicate>, "orderBy"?: "dueOn:asc", "limit"?: 100 }, "as": "inv", "do": [ … ] }` | Every row a query finds (at most `limit`, 1000), one at a time. For more, use a job (§5.13). |
| `delete` | `{ "delete": "$inv" }`, `{ "delete": "Tag", "id": expr }` | Remove a row, through its rules. |
| `upsert` | `{ "upsert": "Tag", "where": { "name": "$input.name" }, "data": { … }, "as"?: "tag" }` | The row matching `where` changed by `data`, or, when there is none, one made from `where`'s plain values and `data`. |
| `stop` | `{ "stop": true }` | Nothing after it runs; what ran stays done. A procedure still answers, from what is known there. |
| `enqueue` | `{ "enqueue": { "job": "tidySupplies", "input"?: { … } }, "as"?: "jobId" }` | Start a background job (§5.13) once this write commits; `as` holds its id. |
| `aggregate` | `{ "aggregate": { "entity": "Product", "id": "$row.product", "set": { "ratingAvg": { "fn": "avg", "of": "Review.rating", "via": "product", "where": { "state": ["PUBLISHED"] }, "scale": 10 } } } }` | Recompute `count`, `sum`, `avg`, `min` or `max` over a relation into a field. `of` is `Child.field` (`Child` alone for `count`); `via` is the child's relation back to the parent. `scale` stores `avg × scale` as an integer. |
| `charge` | `{ "charge": { "amount": "$row.amountCents", "card": "$input.card", "reference": expr?, "onSuccess": [ … ], "onFailure": [ … ] } }` | Call the payment gateway. `$charge.reference`, `.brand`, `.last4`, `.message` and `.code` are available in both branches. `onFailure` runs only when the card was declined, so it needs no test of its own; `.code` is then `card_declined` or `insufficient_funds`. |
| `dispatch` | `{ "dispatch": { "quote": { "tier", "pickupLat", "pickupLng", "dropoffLat", "dropoffLng" } }, "as"?: "q" }` | What a trip costs, worked out on the server (§5.9). Binds `$q.fareCents`, `$q.distanceM` and `$q.durationS`. |
| `use` | `{ "use": "releaseOrder" }` | Inline a fragment. |
| `chat` | `{ "chat": { "say": "<template>", "on": "$row"? } }` | Say something in a record's chat as the app (§5.11). |
| `attach` | `{ "attach": { "stage": "$input.files", "to": "$created" } }` | A form's staged files become this record's (§5.11). |
| `stay` | `{ "stay": { "quote": { "listing", "checkIn", "checkOut", "guests"?, "exclude"? } }, "as"?: "q" }`; `{ "stay": { "hold": { "listing", "checkIn", "checkOut", "booking" } } }`; `release: { booking }`; `block` / `unblock: { listing, from, to? }`; `price: { listing, from, to?, price }` (each value an expression) | The `stay` capability (§5.8). `quote` binds `$q` (`exclude` leaves a booking's own nights out, for a date change); the others write the calendar and answer 409 on a taken night. |

---

## 7. Expressions, predicates and templates

Expressions are plain JSON. They are type-checked against your entities (money vs int, enum values,
optionality) and compiled to TypeScript.

### 7.1 Paths

| Path | Available in | Value |
|---|---|---|
| `$row.<field>` | transitions, row procedures, hooks, invariants | The subject row. A relation field gives the related id. (In a registration `after`: `$user` and `$principal`.) |
| `$row.<relation>.<field>` | same | Through relations, up to four of them: `$row.customer.email`, `$row.patient.clinic.name`. Each hop is one read. A deeper path is an error: re-root it with a `find` step. A `where` key may nest the same way (`"patient.clinic.city": "Leeds"`). |
| `$row.<inverse>` | `each`, `aggregate`, `targets`, `lines.from` | A child list. It may only be the last segment. |
| `$input.<name>` | transitions and procedures with `input` | A dialog value. Inside `each` over a `lines` input, `$<as>.item` is the picked row id and `$<as>.quantity` the quantity. |
| `$note` | transitions | The note given with the action. |
| `$actor.id`, `$actor.role` | everywhere | The caller. Timers run as `system`. |
| `$actor.<principal>` | everywhere | The caller's principal row, e.g. `$actor.customer`. |
| `$now` | everywhere | The current time from the platform clock, which tests can shift. |
| `$settings.<key>` | everywhere | A setting (an `editable` one as it is now). |
| `$now±<ISO>`, `$today` | fixed conditions: `publicWhere`, `rows`, a timeout's `where`, a report's or a read's `where` | The moment it is read, shifted: `{ "dueAt": { "gte": "$now-P365D" } }`, `{ "startsOn": "$today" }` (the app's today). `$settings.<key>` and `$actor.id` work there too. |
| `$<alias>…` | after the step that defined it | Rows from `create` / `find` / `adjust` (`as`), `each` loop variables, and `$charge` inside a charge branch. |
| `$order`, `$line`, `$variant`, `$payment` | checkout `onLine`, `after`, `line.snapshot` | The capability's rows. |

### 7.2 Operators

```jsonc
{ "add": [a, b, …] }   { "sub": [a, b] }   { "mul": [a, b] }   { "neg": a }
{ "min": [a, b, …] }   { "max": [a, b, …] }   { "coalesce": [a, b, …] }
{ "mulDiv": [a, b, c], "round": "floor" | "halfUp" }       // a × b ÷ c in integer math
{ "shift": ["$row.deliveredAt", "P30D"] }                   // datetime + duration (ISO, or a duration setting)
{ "shift": ["$now", { "days": "$plan.durationDays" }] }     // datetime + whole days / hours / minutes from data
{ "days": ["$input.checkIn", "$input.checkOut"] }           // whole calendar days from a to b (int)
{ "if": { "$b.state": "WAITLISTED" }, "then": a, "else": b } // a or b, by a predicate (§7.3)
{ "fmt": "Order {orderNumber} — {money:totalCents}" }       // a string template (§7.4)
{ "lit": <any JSON> }                                       // a literal that would otherwise look like an expression

// over a child list or a many-to-many list (a task's `dependsOn`), optionally only the rows matching `where`
{ "count": "$row.lines" }   { "count": "$row.tasks", "where": { "state": ["OPEN"] } }   { "exists": "$row.notes" }
{ "sum": "$row.lines", "field": "qty" }   { "avg": …, "field": … }   { "min": …, "field": … }   { "max": …, "field": … }

// text
{ "upper": a }  { "lower": a }  { "trim": a }  { "len": a }  { "slugify": a }  { "concat": [a, b, …] }
{ "slice": [a, start, end?] }  { "replace": [a, find, by] }  { "pad": [a, length, char?] }    // pad: 7 → "007"

// numbers (decimals keep their places)
{ "div": [a, b] }  { "mod": [a, b] }  { "abs": a }  { "round": [a, places?] }  { "floor": a }  { "ceil": a }
{ "random": [min, max] }  { "uuid": true }  { "code": 6 }                                      // a code: no 0/O, 1/I

// dates, in the app's time zone
{ "startOf": ["$now", "month"] }  { "endOf": [a, "week"] }       // day, week, month, quarter, year
{ "part": [a, "weekday"] }        // year, month, day, weekday (Monday 1 … Sunday 7), hour, minute
{ "diff": [a, b, "months"] }      // whole minutes, hours, days, weeks, months or years from a to b

// a quiz's points: the answers given (json) marked against a built form's right answers (a form field)
{ "score": ["$row.quiz.form", "$row.answers"] }   // as a computed int field: "score": { "computed": { "score": … }, "type": "int" }
```

A plain value (`5`, `"CARD"`, `true`, `null`) is a literal. A string starting with `$` is a path.

- **`shift` with data.** `days`, `hours` and `minutes` are whole-number expressions; a null amount counts
  as zero. `P1M` and `P1Y` shift by the calendar (the 31st plus a month is the 30th), in the app's time zone.
- **A missing value stays missing:** text, number and date functions give null for null.
- **`if`** takes an absolute predicate. Both branches must give the same type, except that int and
  money, date and datetime, and text and enum mix. Enum literals in either branch are checked against
  the field they are assigned to.

ShopCart's prorated refund is computed with `mulDiv` and floor rounding:
`{ "mulDiv": [ { "mul": ["$line.quantity", "$ol.unitPriceCents"] }, { "sub": ["$row.totalCents", "$row.shippingCents"] }, "$row.subtotalCents" ], "round": "floor" }`.
Because it rounds down, refunds can never add up to more than the customer paid.

### 7.3 Predicates

A predicate is an object whose keys are AND-ed:

```jsonc
{ "$row.paymentMethod": "COD",                       // equality
  "$row.state": ["PAID", "PROCESSING"],              // membership
  "$row.totalCents": { "gt": 0, "lte": "$settings.codMaxTotalCents" },
  "any": [ { "$input.restock": true }, { "not": { "$row.reason": "DEFECTIVE" } } ] }
```

- **Operators:** `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `in`, `nin`, `isNull`, and for text `contains`,
  `startsWith`, `endsWith`. Combinators: `all`, `any`, `not`.
- **Absolute predicates** have keys that are `$paths`. They are used by `assert`, `if`,
  `pre.where` and invariants.
- **Entity-relative predicates** have keys that are field names of the target entity. They are
  used by `update.where`, `find.where`, `pre.exists` / `notExists`, `publicWhere`, timeouts,
  `aggregate.where` and `ref.where`. A dotted key filters through a relation:

```json
{ "order": "$row.id", "state": { "nin": ["REJECTED", "WITHDRAWN"] }, "product.slug": "aria" }
```

### 7.4 Templates

Templates are used by notification `title` and `body`, page `title`, and `fmt`.

| Token | Value |
|---|---|
| `{field}` | A field of `$row`, or of the row the block shows. |
| `{$path}` | Any path. On pages, `$page.<load>.<field>` and `$param.<name>`. |
| `{money:x}`, `{date:x}`, `{datetime:x}` | Formatted with the app's currency and locale; dates and times in the app's time zone (§2). |
| `{decimal:x}`, `{percent:x}`, `{duration:x}`, `{clock:x}`, `{relative:x}`, `{number:x}` | A number with its places, a percent, seconds as "1 h 30 min", a time of day, "in 3 days", a grouped number. |
| `{plural:x\|# night\|# nights}` | The form for the count, by the app's locale; `#` is the number. |

---

## 8. Runtime semantics

**Transactions and retries**
- Every HTTP call runs in **one interactive transaction** (15 s timeout). This covers a transition,
  a procedure, a CRUD write with its hooks, checkout and registration.
- On a MySQL deadlock or serialization failure the whole call retries, up to 3 times.

**The transition pipeline.** Each transition runs these steps in order:
1. Ownership: scoped roles only ever reach their own rows.
2. Role check.
3. From-state check.
4. `pre` rules.
5. A compare-and-set state write. Of two concurrent clicks, exactly one wins; the other gets 409.
6. A history row in `WorkflowEvent`: from, to, action, actor, role, note, cause and time.
7. `effects`.

**Triggers.** A `transition` step runs the target action's full pipeline as `system`, in the same
transaction.
- Its history row records `cause` (e.g. `paymentFlow.capture:<paymentId>`), so the timeline shows
  why something happened.
- The validator rejects trigger cycles, and the runtime caps nesting at depth 6.

**Rules hold whoever writes.** Every write of an app's rows goes through the write gateway (§3.3, "The order of a
write"): a CRUD call, a step, a transition, a procedure, a sign-up, checkout, dispatch, a code module.

**Accounts.** A signed-in request is checked against the account as it is now (a short cache keeps it cheap). A
deactivated account gets 401, and so does a changed role, so the web app refreshes its session, which carries the new
role, and tries again. Changes count on the next request, not when the 15-minute token runs out.

**Protections** (every API, no setup):
- security headers on every answer (`X-Content-Type-Options`, `X-Frame-Options`, a strict `Referrer-Policy`);
- a request budget per address and minute: sign-in and sign-up 30, visitors' writes 60, the rest 3000.
  `APP_RATE=off` turns it off; the test harness does, since a test run signs up many people at once;
- five wrong passwords for one email lock it for 15 minutes, whoever tries (`APP_LOCKOUT=off`).
  A 429 answer says when to try again (`Retry-After`).

**Timers.** A scheduler inside the API fires due timeouts as `system`. A double fire is harmless,
because the compare-and-set write rejects it.
- It runs every 30 s, set by `APP_TIMER_INTERVAL_MS`.
- `APP_TIMERS=off` disables it.

**Notifications.** `notify` rows appear in the bell and on notification pages. They are delivered
in-app only; there is no email or SMS. Only an app that sends or shows them gets the `Notification` table and its
routes: a `notify` step, chat, `comments`, `share`, or a bell, notification centre, notifications block or count on a
page. An app with none of these has no notifications at all (an app that already has the table keeps it).

**Payments.** The simulated gateway responds to these test cards:

| Card number | Result |
|---|---|
| `4242 4242 4242 4242` | Approved |
| `4000 0000 0000 0002` | Declined |
| `4000 0000 0000 9995` | Insufficient funds |

It implements a `PaymentGateway` interface, which a real provider can replace.

**Errors**

| Situation | Status |
|---|---|
| Not found or not yours | 404 |
| Role not allowed | 403 |
| Wrong state, rule violated, out of stock, duplicate | 409 |
| Bad input | 400 |
| Declined charge | 200 with `{ "approved": false }`; the failed attempt is committed |

---

## 9. The generated API

Everything lives under `http://localhost:<apiPort>/apis/v1`. Swagger is at `/apis/v1/docs`.

| Route | From |
|---|---|
| `GET/POST /<app>/<entities>`, `GET/PATCH/DELETE /<app>/<entities>/:id` | Entity `api` access (`?q=`, `?state=`, `?<fk>Id=`, `?<uniqueField>=` (an exact match, which a page `load` by that field uses), `?sort=field:desc`, `?page=`, `?limit=`, `?from=&to=` on `ui.dateField`) |
| `GET /<app>/<entities>/summary`, `/options` | Counts by state (badges, KPIs) and picker options. `summary?period=…&compare=1` adds `previous { total, sum }` for the window just before the period. |
| `POST /<app>/<entities>/:id/transition/<action>` | HTTP transitions, body `{ note?, input? }` |
| `GET /<app>/<entities>/:id/actions`, `/history` | Available actions with reasons, and the workflow timeline |
| `POST /<app>/<entities>/:id/actions/<procedure>` | Row procedures |
| `POST /<app>/actions/<procedure>` | Collection procedures |
| `GET /<app>/shop/<entities>[/:key]` | Anonymous reads of `ui.public` fields, filtered by `publicWhere` |
| `POST /<app>/checkout/quote`, `/place` | The checkout capability |
| `POST /<app>/account/register` | The registration capability |
| `GET /<app>/me/<principal>` | The caller's principal row |
| `GET /<app>/settings` | Public settings |
| `GET /notifications` (`?unread=1&kind=&before=<cursor>`), `/notifications/unread-count`, `/notifications/kinds`, `POST /notifications/:id/read`, `/:id/unread`, `/read-all`, `DELETE /notifications/:id` | Notifications |
| `GET /live` | The live channel (server-sent events) |
| `POST /<app>/<entities>/:id/move` | A row's place in a hand-kept order (`ui.rank`), with a transition or a field set |
| `POST /attachments?entity&recordId\|stage\|chat`, `GET /attachments`, `GET /attachments/:id/file`, `DELETE /attachments/:id`, `POST /attachments/claim` | Files (§5.11) |
| `/chat/conversations[/:id[/messages\|/read\|/typing\|/members\|/files\|/call]]`, `/chat/records/:entity/:id`, `/chat/messages/:id[/reactions/:emoji]`, `/chat/people`, `/chat/unread`, `/chat/calls[/:id/join\|leave\|decline\|signal\|media]`, `/chat/ice` | Chat and calls (§5.11) |
| `/auth/login`, `/auth/logout`, `/auth/me`, `/auth/refresh` | Chassis authentication (httpOnly cookies) |

---

## 10. Seed files

**`seed/users.json`**: staff accounts. They are upserted by email on every `--seed`.

```json
{ "users": [ { "email": "admin@shopcart.dev", "password": "admin123", "firstName": "Ada", "lastName": "Admin", "role": "ADMIN" } ] }
```

**`seed/catalog.json`**: reference data, keyed by model name and upserted by natural key.
- The natural key is the `publicKey`, otherwise the first unique string field.
- A relation is given by the related row's natural key.
- A workflow subject may set `state`, which is recorded in history as a `seed` event.
- A date may be relative: `"now-10d"`, `"now+1d12h"`. `@HH:MM` sets the local clock time on that
  day, so `"now+2d@07:00"` is 07:00 two days from now on the machine that seeds. `app:check` reports a
  malformed date.
- **Re-seeding (`--seed`) updates an existing row with what the catalog fixes, and nothing the server or the
  clock has moved since.** It leaves alone:
  - `system` fields: counters and copies kept by workflows and hooks, such as seats left;
  - the workflow `state`;
  - dates written relative to "now".

  New rows get every field.

```json
{ "Category": [ { "slug": "audio", "name": "Audio", "sortOrder": 1 } ],
  "Product":  [ { "slug": "aria-wireless-earbuds", "title": "Aria Wireless Earbuds", "category": "audio", "brand": "sonora", "state": "ACTIVE" } ] }
```

**`seed/scenarios.json`**: ordered business events, replayed through the **running API** with the
platform clock shifted to each step's `at`. Every seeded order, payment, shipment and return
therefore went through the real workflows, rules and notifications.

```jsonc
{ "scenarios": [ { "name": "Alice orders earbuds and reviews them", "steps": [
  { "at": "-45d", "as": "alice@example.com", "do": "checkout", "save": "a1",
    "with": { "items": [ { "sku": "AUD-ARIA-BLK", "quantity": 1 } ], "shipping": "STANDARD", "payment": "CARD", "coupon": "WELCOME10" } },
  { "as": "alice@example.com", "do": "pay", "on": "$a1.payment", "with": { "card": { "number": "4242424242424242", "expMonth": 12, "expYear": 2030, "cvc": "123" } } },
  { "at": "-44d", "as": "fulfillment@shopcart.dev", "do": "orderFulfillment.startProcessing", "on": "$a1.order" },
  { "as": "support@shopcart.dev", "do": "customerAccount.suspend", "on": "Customer:email=bob@example.com", "with": { "note": "Chargeback" } },
  { "at": "now", "do": "timers" }
] } ] }
```

**Step keys**

| Key | Meaning |
|---|---|
| `at` | When the step happens: an offset from now (`-45d`, `-2h`, `-20m`, `-1d+3h`) or `now`. Add a local clock time with `@`: `-3d@19:00` is 19:00 three days ago. The default is the previous step's time. `app:check` reports a malformed one. |
| `as` | The account to act as. The default is the first ADMIN in `users.json`. |
| `do` | What to do (see the next table). |
| `on` | The target record: `$alias[.path]`, or `Entity:field=value`. |
| `with` | The request body. A procedure's `lines` input can be given by `sku`. A date or datetime input may be relative, in the catalog's syntax (`"now+1d@10:00"`), counted from the step's own time: in a step at `-3d`, that is 10:00 two days ago. |
| `each` | The same step once per item, each item's values over `with`: `{ "do": "create:ListingPhoto", "as": "marta@example.com", "with": { "listingId": "$loft.id" }, "each": [ { "url": "unsplash:…", "caption": "The window seat" }, { "url": "unsplash:…", "caption": "The kitchen" } ] }`. A listing's photos or a host's rooms are one step, not one per row. An item's `at`, `as`, `on` and `save` set that run's own (several guests sign up, each at their own time and saved under their own name); the step itself can't `save`. |
| `save` | Keep the response as `$alias` for later steps, in this scenario and the ones after it. On a resumed replay, a later scenario that names an alias saved by one that already ran says so: replay on a fresh database, or name the row by a key (`Entity:field=value`). |
| `expect` | The expected HTTP status. The default is any 2xx. |

**Values of `do`**

| Value | Action |
|---|---|
| `register` | Sign up through the registration capability. |
| `checkout` | Place an order. |
| `timers` | Run due timeouts now. |
| `create:<Entity>` | Create a record through the CRUD API. |
| `update:<Entity>` | Update a record through the CRUD API. |
| `<workflow>.<action>` | Fire a transition. |
| `<procedure>` | Run a procedure. |

**Replay**
- Scenarios run in file order, so put them in date order: order numbers then rise with the dates.
- Each scenario runs once per database, recorded by a marker per scenario.
- `bun run app:gen <app> --seed` replays only the scenarios that are not in the database yet.

---

## 11. Validation

`bun run app:check <app>` loads and checks everything, and writes nothing.

Every problem is reported as `file#/json/pointer` with a message and, where possible, a
"did you mean …?" suggestion. Generation refuses to run while there are errors.

| Area | Checks |
|---|---|
| Structure | Every file against its schema. Unknown keys and duplicate keys are errors. `JSON.parse` would silently keep the last of two equal keys. |
| Names | Reserved model names (`User`, `Notification`, `WorkflowEvent`, …), duplicates, and case rules. |
| Data | Relation targets and `onDelete` rules; `system` fields are not writable through forms; required fields are creatable; `publicKey`, `publicWhere` and `dateField` refer to valid fields; scopes resolve. |
| Expressions | Every path resolves, with "did you mean" suggestions; at most one relation hop; every value written by `set` / `create` fits its field (money vs int vs boolean vs datetime, enum literals, a record where an id is needed). |
| Workflows | States are reachable and there are no dead ends; final states have no outgoing transitions; timeouts use datetime fields; `system`-only actions are fired by something; no trigger cycles (reported at the effect that closes the loop). |
| Capabilities | Checkout and registration mappings point at fields of the right type. |
| Frontend | Page ids, routes and parameters are unique; every link targets an existing page; surfaces and menus resolve; every block's entity, fields, record, workflow and procedure exist; blocks on anonymous pages use only `ui.public` fields; a role that can see a block can also read its data; checkout steps set only the inputs the checkout UI sends; the staff list is admin-only; a register form names the app's registration. |
| Text | Keys, placeholders, filters and plural forms of `text` (§4.8). |
| Seeds | Users have known roles; scenario actors and steps exist. |

`bun tools/modctl/test/app/negative.ts` plants 32 typical mistakes in a copy of the ShopCart spec, one
at a time, and asserts each is reported at the right file and pointer.

---

## 12. A minimal complete example

An appointment-booking app, in two files.

**`specs/booking/booking.manifest.json`**

```json
{
  "$schema": "../../tools/modctl/schema/app/manifest.v2.schema.json",
  "version": 2,
  "app": { "name": "booking", "title": "Booking", "currency": "USD", "dev": { "webPort": 3500, "apiPort": 3501 } },
  "backend": {
    "roles": [
      { "name": "RECEPTION", "label": "Reception", "staff": true },
      { "name": "PATIENT", "label": "Patient", "staff": false }
    ],
    "groups": { "STAFF": "ADMIN|RECEPTION" },
    "scopes": [ { "role": "PATIENT", "principal": "Patient", "userField": "user",
                  "entities": [ { "entity": "Appointment", "via": "patient" } ] } ],
    "entities": [
      { "model": "Patient", "label": ["fullName"],
        "fields": { "user": { "relation": "User", "onDelete": "Cascade", "unique": true }, "fullName": "string", "email": "string!unique" },
        "api": { "list": "@STAFF", "detail": "@STAFF" } },
      { "model": "Appointment", "label": ["startsAt"],
        "fields": { "patient": { "relation": "Patient", "onDelete": "Cascade", "inverse": "appointments" },
                    "startsAt": "datetime", "reason": "text?", "confirmedAt": "datetime?" },
        "system": ["confirmedAt"],
        "api": { "list": "PATIENT|@STAFF", "detail": "PATIENT|@STAFF", "create": "PATIENT|@STAFF" },
        "ui": { "list": ["patient", "startsAt", "state"], "form": ["patient", "startsAt", "reason"], "dateField": "startsAt" } }
    ]
  },
  "frontend": {
    "theme": { "preset": "nature", "font": "inter" },
    "brand": { "name": "Booking" },
    "auth": { "signInPage": "login", "registerPage": "register", "landing": { "PATIENT": "my-appointments", "*": "desk" } },
    "surfaces": {
      "site":  { "layout": "storefront", "access": "public", "basePath": "/", "home": "home" },
      "me":    { "layout": "account", "access": "PATIENT", "basePath": "/me", "home": "my-appointments", "menu": "me" },
      "admin": { "layout": "console", "access": "@STAFF", "basePath": "/admin", "home": "desk", "menu": "admin" }
    },
    "navbar": { "account": { "signedOut": [ { "label": "Sign in", "page": "login" } ], "byRole": {} } },
    "menus": {
      "me":    [ { "label": "Me", "items": [ { "label": "Appointments", "page": "my-appointments", "icon": "Calendar" } ] } ],
      "admin": [ { "label": "Desk", "items": [ { "label": "Today", "page": "desk", "icon": "CalendarCheck",
                                                  "badge": { "entity": "Appointment", "states": ["REQUESTED"] } } ] } ]
    },
    "pages": [
      { "id": "home", "surface": "site", "path": "/", "title": "Book a visit",
        "content": [ { "type": "hero", "heading": "See a doctor this week", "cta": { "label": "Book now", "page": "my-appointments" } } ] },
      { "id": "login", "surface": "site", "path": "/login", "title": "Sign in", "content": [ { "type": "authForm", "mode": "signIn" } ] },
      { "id": "register", "surface": "site", "path": "/register", "title": "Create account",
        "content": [ { "type": "authForm", "mode": "register", "registration": "patientSignup" } ] },
      { "id": "my-appointments", "surface": "me", "path": "/me", "title": "My appointments",
        "content": [ { "type": "crud", "entity": "Appointment", "scope": "own", "create": true,
                       "rowActions": { "transitions": true } } ] },
      { "id": "desk", "surface": "admin", "path": "/admin", "title": "Front desk",
        "content": [ { "type": "queue", "entity": "Appointment", "filter": { "state": ["REQUESTED"] },
                       "titleField": "patient", "fields": ["startsAt", "reason"], "actions": true },
                     { "type": "diagram", "workflows": ["appointmentFlow"] } ] }
    ],
    "labels": { "states": { "appointmentFlow": {
      "REQUESTED": { "text": "Requested", "tone": "warning" }, "CONFIRMED": { "text": "Confirmed", "tone": "success" },
      "CANCELLED": { "text": "Cancelled", "tone": "muted" }, "DONE": { "text": "Done", "tone": "info" } } } }
  }
}
```

**`specs/booking/workflows/appointment.workflow.json`**

```json
{
  "$schema": "../../../tools/modctl/schema/app/workflow.v2.schema.json",
  "kind": "stateMachine",
  "name": "appointmentFlow",
  "subject": "Appointment",
  "initial": "REQUESTED",
  "states": ["REQUESTED", "CONFIRMED", "CANCELLED", "DONE"],
  "final": ["CANCELLED", "DONE"],
  "transitions": [
    { "action": "confirm", "from": "REQUESTED", "to": "CONFIRMED", "roles": "@STAFF",
      "effects": [ { "set": { "confirmedAt": "$now" } },
                   { "notify": { "to": "$row.patient.user", "title": "Your visit on {date:startsAt} is confirmed" } } ] },
    { "action": "cancel", "from": ["REQUESTED", "CONFIRMED"], "to": "CANCELLED", "roles": "PATIENT|@STAFF",
      "pre": { "requireNote": true } },
    { "action": "finish", "from": "CONFIRMED", "to": "DONE", "roles": "system",
      "timeout": { "after": "PT2H", "since": "startsAt" } }
  ]
}
```

**`specs/booking/workflows/signup.workflow.json`**

```json
{ "kind": "registration", "name": "patientSignup", "role": "PATIENT", "principal": "Patient", "userField": "user",
  "email": "email", "password": { "minLength": 8 }, "fields": { "fullName": { "required": true } } }
```

This example is checked in as `specs/booking/`. `bun run app:create booking` turns these three files
into a running app (web :3500, API :3501) with:

- patient sign-up;
- patients booking and cancelling their own appointments;
- a reception queue with a Confirm button and a red badge;
- confirmation notifications;
- an automatic `DONE` two hours after the start time;
- a live workflow diagram.

Sign in to the desk as the chassis admin (`admin@codecraft.dev` / `admin123`). Patients register at `/register`.

---

## 13. Checking a generated app

| Command | What it proves |
|---|---|
| `bun run app:check <app>` | The spec is valid. Nothing is written while there are errors. |
| `bun run app:gen <app> --check` | Generation is deterministic: a second run reports 0 changes. |
| `bun run app:test <app> [--only=T05,G3]` | Runs the API suite. See below. |
| `bun tools/modctl/test/app/crawl.ts <app> [--login=email:password] [--shots] [--mobile] [--dark]` | Visits every page as anonymous and as every demo account, against the running app, at desktop size or at phone size (`--mobile`, 390×844), in light or dark mode. Reports console errors, failed API calls, pages that never finish loading, blocks that say "no access", NaN / Invalid Date / `[object Object]`, and role gates that don't hold. |
| `bun tools/modctl/test/app/shopcart.journey.ts` | ShopCart only. Clicks through the real UI from browse to returns (30 steps), with screenshots and a GIF. |
| `bun tools/modctl/test/app/ridehail.journey.ts` | The ride-hailing reference app in two browsers at once: a rider books, a driver takes the timed offer, both follow the trip, the rider rates, the office sees it, then a simulated driver serves a second rider. `ridehail.restart.ts` restarts the API mid-offer and checks matching carries on. |
| `bun tools/modctl/test/app/volt.journey.ts` | VOLT only. Joins through the wizard (a declined card, then an approved one), books a class, puts a second member on a one-spot class's waitlist, cancels so they are promoted and told, checks them in at the desk, cancels the class, and checks the gates and the 404 (21 steps, screenshots and a GIF). |
| `bun tools/modctl/test/app/{neutrality,text-lint,text,banner,removal-app,prune}.ts` | The generator itself: the reused templates name no app and hold no literal words, the text table, banners, stale-file removal and pruning ([GENERATOR.md](GENERATOR.md) §5). |
| `bun tools/modctl/test/app/views.ts [--update]`, `views-negative.ts` | The view compiler: spot checks of VOLT's compiled code, determinism, recorded fingerprints of every view file (`--update` after an intended change), apps without views untouched; and one planted mistake per rule (§4.9). |

**Behaviour lints.** `app:check` also reports what compiles but can't work, as warnings marked with their rule. `--strict-behaviour`
makes them errors (except `dead-stamp`), which is how Studio's builds run it.

| Rule | What it means |
|---|---|
| `dead-field` | A number nothing ever writes: no step, form or capability sets it. |
| `dead-stamp` | A date nothing ever stamps, so what it records can't happen. Advisory. |
| `unasked-input` | An optional number a calculation reads, which no form asks for. |
| `customer-writes-money` | A customer can type a payment figure directly. |
| `demo-no-profile` | A demo account has no profile row, so it can't do its job. |
| `decorative-steps` | A step indicator fixed at one step beside a plain form. |
| `check-then-act` | A rule reads whether something is free and then writes, so two people can both pass. |

`bun tools/modctl/test/app/behaviour-baseline.ts [--details]` measures them over every spec, and fails if an app proven by its
own suite is flagged.

**Acceptance cases** (`specs/<app>/acceptance.json`, optional) are the app's rules written down with the numbers they must come
to. `app:check` checks their references and `app:test` runs them:

```jsonc
{ "actors": { "admin": { "role": "ADMIN" } },
  "cases": [
    { "id": "F1", "title": "The price shown is what is recorded", "rules": ["pricing"],
      "actors": { "r": { "register": true }, "d": { "register": "driverSignup" } },
      "steps": [
        { "get": "reads/dispatch.quote", "as": "anonymous", "query": { … }, "save": "q", "check": [{ "path": "$q.data.0.fareCents", "equals": 850 }] },
        { "do": "requestRide", "as": "r", "with": { … }, "save": "ride" },
        { "parallel": [{ "do": "offerFlow.accept", "as": "a", "on": "$oa.data.0" }, { "do": "offerFlow.accept", "as": "b", "on": "$ob.data.0" }], "wins": 1 },
        { "clock": "+16s" }, { "do": "timers" },
        { "read": "Ride", "as": "r", "on": "$ride", "save": "row", "check": [{ "path": "$row.state", "equals": "ASSIGNED" }] },
        { "list": "Offer", "as": "d", "query": { "state": "PENDING" }, "save": "o", "check": [{ "path": "$o.total", "equals": 0 }] },
        { "post": "dispatch/position", "as": "d", "with": { "lat": 51.5, "lng": -0.1 }, "expect": 403 } ] } ] }
```

An actor is a fresh sign-up (`register`), a seeded account (`seed`) or the next seeded account of a `role`. A step is a scenario
step (§10) with `check`s on what it returned, `parallel` steps of which `wins` must succeed, a `clock` move, a `read` or `list`, or
a capability's own route (`get`, `post`). A check compares a saved value with `equals`, `ne`, `gt`, `gte`, `lt`, `lte`, `isNull`,
`length` or `contains`, and `equals` and `ne` can name another saved value (`"$before.total"`). `expect` 401, 403 and 404 count as the same
answer, because all of them turn someone away. A move whose `requireFields` are still empty answers 409 (the record isn't ready); 400 is only for a bad input. `{uid}` in a value is unique to the case.

`--fresh` runs on a throwaway database made for that run and dropped after it (`<app>_proof_<id>`); `--out=<file>` writes the
results as JSON.

**What `app:test` does**
- It runs against an isolated `<app>_test_db`, on a second API instance at `apiPort + 10` with test
  hooks on and timers off.
- It runs these checks:
  - **Generic, for any app:** public fields only, `publicWhere` honoured, list access per role,
    no route for system-only actions, state = last history entry, a customer can't see or act on another's rows,
    server-owned fields refuse writes, and the same action pressed twice at once has at most one winner.
    Nobody writes these per app, so a build can't bend them. `dispatch` adds its own (§5.9).
  - **Scenario replay.**
  - **The spec's acceptance cases** (above).
  - **The app's own business tests**, in `tools/modctl/test/app/<app>.api.ts`. ShopCart's cover checkout
    math, coupons, the last-unit race, idempotency, payments, fulfilment, COD, cancellation, the 30-minute
    expiry, prorated returns, reviews, suspension, security, inventory and ledger invariants. VOLT's
    cover capacity, waitlist order and promotion, late cancels, the check-in window, no-shows, class
    cancellation, plans (declined and approved) and pauses.
- The tests make their own data, so the test database is never reset.

**Browser tools.** The crawler and the journey drive the installed Chrome through `playwright-core`.
Install it outside the repo and point `EDGE_PLAYWRIGHT` at its `index.mjs`.

**Running several generated apps at once.** Each project has its own Prisma client, generated into
`api/src/generated/prisma` and imported through `api/src/prisma/client.ts`. Apps with different data
models therefore run side by side: ShopCart (:3300 / :3301), NORDE (:3600 / :3601) and VOLT
(:3700 / :3701). Sign-in cookies are kept per host, not per port, so signing in to one `localhost` app
signs you out of another in the same browser profile. Use a separate profile, or a private window, per
app.
