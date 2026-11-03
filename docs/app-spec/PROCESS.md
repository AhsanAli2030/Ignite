# From spec to running app: the process, step by step

This page follows **one real app, EMBER** (a wood-fired restaurant), from the files we wrote to the
website that runs on http://localhost:3800. It shows:

- what we feed the generator;
- what the generator does with it, stage by stage;
- what comes out.

Every snippet is taken from the real files. Long ones are shortened with `…`, and generated code is
re-wrapped so it can be read.

For the full format reference, see [FORMAT.md](FORMAT.md). For the generator's internals and the list of
reused templates, see [GENERATOR.md](GENERATOR.md). The UI's words are listed in [TEXT.md](TEXT.md).

To present this walkthrough, use **[generator-process.pptx](generator-process.pptx)**: 26 slides with screenshots of the
running app and speaker notes on every slide.

**Contents**

1. [The short version](#1-the-short-version)
2. [What we feed the generator](#2-what-we-feed-the-generator)
3. [The commands](#3-the-commands)
4. [What the generator does, stage by stage](#4-what-the-generator-does-stage-by-stage)
5. [What is generated and what is reused](#5-what-is-generated-and-what-is-reused)
6. [How the five new apps were made](#6-how-the-five-new-apps-were-made)
7. [Make your own app](#7-make-your-own-app)

---

## 1. The short version

```
 WE WRITE (JSON only)                  THE GENERATOR (tools/modctl)             WE GET (a complete app)
 specs/ember/                          bun run app:create ember                 gen-projects/ember/

 ember.manifest.json   ─┐              1  load + parse     (schemas)            MySQL database  ember_db
   app · backend ·      │              2  validate         (cross-checks)       api/  NestJS + Prisma
   frontend             ├────────────▶ 3  emit             (compile)  ───────▶  web/  Next.js + React
 workflows/*.json      ─┤              4  write · 5 prune · 6 pins              demo accounts + data
 seed/users.json       ─┤              7  database: push, seed,                 a history of past events
 seed/catalog.json     ─┤                 replay scenarios
 seed/scenarios.json   ─┘
```

- **We write JSON only.** A spec has no JavaScript, no React, no SQL and no CSS files.
- **The generator is a compiler.** It checks every reference in the spec, then compiles it into typed
  TypeScript: the database schema, the API and its business rules, and every screen.
- **The output is a normal project,** which you run with `bun --cwd gen-projects/ember dev`.
- **Fix the spec, not the output.** Every generated file says where it comes from, and the next generation
  overwrites hand edits.

---

## 2. What we feed the generator

### 2.1 The spec folder

| File | Lines | What it holds |
|---|---:|---|
| `specs/ember/ember.manifest.json` | 8,167 | The whole app as data: settings, roles, data model, access rules, design, and every screen |
| `specs/ember/workflows/reservation.workflow.json` | 383 | The reservation's life: requested → confirmed → seated → completed, and the timers |
| `specs/ember/workflows/seating.workflow.json` | 223 | A seating's life, plus the `reserve` procedure (what "Reserve a table" does) |
| `specs/ember/workflows/fragments.workflow.json` | 59 | Reusable step lists: take covers, release covers |
| `specs/ember/workflows/registration.workflow.json` | 41 | Self sign-up: a new account becomes a GUEST, with a welcome message |
| `specs/ember/seed/users.json` | 26 | Staff accounts |
| `specs/ember/seed/catalog.json` | 1,309 | Reference data: 4 menu sections, 15 dishes, 13 service days, 104 seatings |
| `specs/ember/seed/scenarios.json` | 449 | Past events replayed through the API: guests sign up, book, dine and cancel |
| `specs/ember/README.md` | 61 | Notes for people (not read by the generator) |

The manifest has three sections: `app`, `backend` and `frontend`.

### 2.2 The manifest: `app`

Name, title, money and language, time zone, and the ports for development:

```json
"app": {
  "name": "ember", "title": "EMBER",
  "description": "A wood-fired restaurant: sixty covers around one oven. …",
  "currency": "GBP", "locale": "en-GB", "timezone": "Europe/London",
  "dev": { "webPort": 3800, "apiPort": 3801 }
}
```

### 2.3 The manifest: `backend` (who, what, and who may do what)

**Roles and groups.**
- Roles: GUEST (the customer), HOST and CHEF, plus ADMIN, which every app has.
- Groups name a set of roles: `"STAFF": "ADMIN|HOST|CHEF"`, `"FOH": "ADMIN|HOST"`.
- A **scope** says a GUEST only ever sees their own reservations:

```json
"scopes": [{ "role": "GUEST", "principal": "Guest", "userField": "user",
             "entities": [{ "entity": "Reservation", "via": "guest" }] }]
```

**Settings** are numbers and durations the rules read, so staff can change them without a deploy:
`largePartyFrom: 7`, `lateCancelWindow: "PT4H"`, …

**Entities** are the data model. Here is one, `Seating` (a dinner slot with covers), shortened:

```jsonc
{
  "model": "Seating",
  "label": ["name"],
  "fields": {
    "code": "string!unique",          // text, unique
    "name": "string",
    "startsAt": "datetime",
    "endsAt": "datetime",
    "area": { "values": ["DINING_ROOM", "BAR", "TERRACE"], "default": "DINING_ROOM" },
    "coversTotal": "int",
    "coversLeft": "int=0",            // number, default 0
    "coversBooked": "int=0",
    "cancelledAt": "datetime?"        // optional
  },
  "system": ["coversLeft", "coversBooked", "cancelledAt", "cancelReason"],   // only the server writes these
  "api": { "list": "@STAFF", "detail": "@STAFF", "create": "@FOH", "update": "@FOH" },
  "ui": {
    "list":   ["startsAt", "name", "area", "coversBooked", "coversLeft", "coversTotal", "state"],
    "form":   ["code", "name", "startsAt", "endsAt", "area", "coversTotal"],
    "public": ["code", "name", "startsAt", "endsAt", "area", "coversTotal", "coversLeft", "state"],
    "dateField": "startsAt", "publicKey": "code"
  },
  "publicWhere": { "state": "OPEN" },                       // visitors only ever see open seatings
  "invariants": [
    { "test": { "$row.endsAt": { "gt": "$row.startsAt" } }, "message": "A seating has to end after it starts" }
  ],
  "hooks": { "afterWrite": [ /* recount coversBooked from the reservations, then coversLeft */ ] }
}
```

This one block decides:
- the database table;
- the API's routes and who may call them;
- which fields lists, forms and the anonymous API show;
- the rules that every write must pass.

### 2.4 The manifest: `frontend` (how it looks, and every screen)

**Design.** The look is data. Here are part of the palette, the fonts and the shape:

```jsonc
"theme":  { "font": "figtree", "mode": "dark", "radius": "lg" },
"design": {
  "colors": { "background": "#F5EEE4", "foreground": "#21170F", "primary": "#BC4425", …,
              "dark": { "background": "#14100C", "foreground": "#F1E7DA", "primary": "#E0613F", … } },
  "typography": { "heading": "instrument-serif", "body": "figtree", "headingTracking": "tight", "scale": "large" },
  "shape": { "corners": "rounded", "buttons": "pill", "shadows": "soft" },
  "customCss": [ "… 39 lines: film grain, dotted menu leaders, the ember glow …" ]
}
```

**Surfaces** are areas of the site. Each has its own access rule and its own header and footer, which it
draws itself (the `chrome`):

| Surface | Who | Paths |
|---|---|---|
| `site` | everyone | `/`, `/menu`, `/reserve`, `/sign-in`, … |
| `guest` | GUEST | `/table`, … |
| `host` | STAFF | `/host`, … |

**Pages** are written as **views**: trees of HTML elements with Tailwind classes. Here is the sign-in
form from the `login` page (`/sign-in`), shortened:

```jsonc
{ "el": "form", "class": "mt-8 grid gap-5", "action": { "auth": "signIn" },
  "children": [
    { "el": "label", "class": "grid gap-2", "children": [
      { "el": "span", "class": "text-sm font-medium text-foreground", "text": "Email" },
      { "el": "input", "name": "email", "placeholder": "you@example.com",
        "class": "h-12 w-full rounded-xl border border-border bg-background/60 px-4 …" } ] },
    { "el": "label", "class": "grid gap-2", "children": [ … "Password" … ] },
    { "el": "error", "class": "rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm" },
    { "el": "button", "action": "submit", "text": "Sign in", "pendingText": "Signing in…",
      "class": "inline-flex h-12 … rounded-full bg-primary …" } ] }
```

Besides plain HTML, views have elements that bring data and behaviour:
- `each` repeats over data;
- `stat` shows a live number;
- `button` runs an action;
- `form` and `wizard` collect input;
- `choice` draws radio cards;
- `menu` opens a dropdown or drawer;
- `block` embeds a ready-made kit block.

**Labels and text** are the app's own words for its entities, states and enums (`labels`), and for any
word the UI kit says (`text`, keys listed in [TEXT.md](TEXT.md)).

### 2.5 Workflow files (the behaviour)

A **state machine** lists the states a record moves through and who may move it. Here is the
reservation's `seat` step:

```json
{ "action": "seat", "label": "Seat the table", "from": "CONFIRMED", "to": "SEATED", "roles": "HOST|ADMIN",
  "pre": { "where": [ { "test": { "$now": { "gte": { "shift": ["$row.seatingStartsAt", "-PT30M"] } } },
                        "message": "Tables open 30 minutes before the seating" } ] },
  "ui": { "successToast": "Seated. Enjoy the fire." },
  "effects": [ { "set": { "seatedAt": "$now" } } ] }
```

States: PENDING, REQUESTED, CONFIRMED, SEATED, COMPLETED, NO_SHOW, DECLINED, CANCELLED. Timers move
some of them on their own: completed when the seating ends, and a no-show 20 minutes in.

A **procedure** is a named action that does several things. This is what "Reserve a table" runs:

```jsonc
{ "name": "reserve", "subject": "Seating", "roles": "GUEST", "when": ["OPEN"],
  "input": { "partySize": { "type": "int", "required": true, "min": 1, "max": 12, "label": "Guests" },
             "occasion":  { "type": "enum", "values": ["JUST_DINNER", "DATE_NIGHT", "BIRTHDAY", …] },
             "notes":     { "type": "text", "max": 500 } },
  "pre": {
    "within":    [ { "since": "$row.startsAt", "for": "PT0S", "message": "This seating has started. …" } ],
    "where":     [ { "test": { "$row.coversLeft": { "gte": "$input.partySize" } },
                     "message": "Not enough room left at this seating for your party. …" } ],
    "notExists": [ { "entity": "Reservation", "message": "You already have a table at this seating.", … } ] },
  "steps": [
    { "create": "Reservation", "as": "r", "data": { "guest": "$actor.guest.id", "seating": "$row.id",
                                                    "partySize": "$input.partySize", … } },
    { "if": { "$input.partySize": { "lt": "$settings.largePartyFrom" } },
      "then": [ { "transition": { "workflow": "reservationFlow", "action": "confirm", "target": "$r.id" } } ],
      "else": [ { "transition": { "workflow": "reservationFlow", "action": "request", "target": "$r.id" } } ] },
    { "find": "Reservation", "id": "$r.id", "as": "placed" } ],
  "returns": { "reservationId": "$r.id",
               "message": { "if": { "$placed.state": "REQUESTED" },
                            "then": { "fmt": "Request sent to the host: a table for {$placed.partySize}, …" },
                            "else": { "fmt": "You're confirmed: a table for {$placed.partySize}, …" } } } }
```

The language here is a closed set of steps and expressions:
- steps: `create`, `set`, `find`, `if`, `transition`, `notify`, `adjust`, `charge`, …
- expressions: `$paths`, `add`, `shift`, `if`/`then`/`else`, `fmt`, …

There is no code to write and no code to get wrong.

### 2.6 Seed files (the demo data)

**Staff accounts** (`users.json`, passwords left out here):

```json
{ "email": "host@ember.dev", "password": "…", "firstName": "Theo", "lastName": "Marsh", "role": "HOST" }
```

**Reference data** (`catalog.json`). Dates are relative to the moment of seeding, so the demo always
looks current:

```json
{ "code": "M3-1230", "name": "Lunch 12:30", "startsAt": "now-3d@12:30", "endsAt": "now-3d@14:30",
  "area": "DINING_ROOM", "coversTotal": 24, "coversLeft": 24, "coversBooked": 0 }
```

**Scenarios** (`scenarios.json`) are past events, replayed through the real API with the clock shifted.
Every seeded reservation therefore went through the real rules:

```json
{ "at": "-60d", "do": "register", "with": { "email": "isla@example.com", "firstName": "Isla", …, "allergies": "Shellfish" } }
{ "at": "-6d", "do": "reserve", "as": "isla@example.com", "on": "Seating:code=M3-1930",
  "with": { "partySize": 2, "occasion": "ANNIVERSARY", "notes": "Our tenth. A quiet corner if you have one." } }
```

---

## 3. The commands

Run them from the repo root:

| Command | What it does |
|---|---|
| `bun run app:check ember` | Loads and validates everything, and writes nothing. Every problem is printed as `file#/json/pointer: message`. |
| `bun run app:create ember` | Creates the project `gen-projects/ember`, then the database, demo data and history (once). |
| `bun run app:gen ember` | Regenerates into the existing project after a spec change. The running dev servers pick it up. |
| `bun run app:gen ember --check` | Reports what would change and writes nothing. On an unchanged spec it says "0 file(s) would change". |
| `bun run app:gen ember --seed` | Also syncs the reference data and replays scenarios not yet replayed. |
| `bun run app:test ember` | Runs the API checks on a separate test database (`ember_test_db`). |
| `bun --cwd gen-projects/ember dev` | Runs the app: web on :3800 and API on :3801. |

---

## 4. What the generator does, stage by stage

```
load + parse ─▶ validate ─▶ emit ─▶ write ─▶ prune ─▶ pins + own client ─▶ database
   (zod)        (refs,       (compile   (banners,  (drop     (roles, modules,       (push schema, seed,
                 rules,       to TS,     skip       unused    seed into the          replay scenarios)
                 views)       CSS)       unchanged) files)    base project)
```

### Stage 1: Load and parse

Each file is read and checked against its schema (`tools/modctl/src/app/schema.ts`). The shapes, names and
allowed values are all checked here. A wrong one reports exactly where it is:

```
ember.manifest.json#/frontend/pages/3/view/0/class: Tailwind classes only (no quotes, backticks, braces or line breaks)
```

### Stage 2: Validate (the cross-checks)

Next, every reference is checked against everything else:
- each field a list, form or view reads exists and is visible to whoever sees it;
- each link points to a page that exists, with the right parameters;
- each state a workflow names exists, and each role is real;
- each `$path` in a rule or template leads somewhere;
- every input an action requires is asked for in its form or wizard;
- anonymous pages only read public data.

Typical messages (these come from the generator's own test suite):

```
…/pages/home/view/6/to: unknown page "shop" (did you mean "home"?)
…/pages/schedule/view/1/children/0/text: ClassSession.cancelledAt is not public (ui.public) — a public list or page can't show it
…/pages/join/view/0/children/1/steps/1/run: step "about" runs an action that needs "lastName" (Last name), but no step up to here asks for it
```

**Nothing is written while there are errors.** That is what `app:check` runs.

### Stage 3: Emit (compile the spec into code)

Each emitter returns a list of files, still in memory.

**3a. Database.** Each entity becomes a Prisma model. Here is `Seating` from above:

```prisma
model Seating {
  id           String @id @default(cuid())
  code         String @unique
  name         String
  startsAt     DateTime
  endsAt       DateTime
  area         SeatingArea @default(DINING_ROOM)      // the enum, from "values"
  coversTotal  Int
  coversLeft   Int @default(0)
  coversBooked Int @default(0)
  cancelledAt  DateTime?
  cancelReason String? @db.Text
  state        SeatingState @default(OPEN)            // added: the workflow's states
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  reservations Reservation[] @relation("Reservation_seating")

  @@index([state])
  @@index([startsAt])                                 // the ui.dateField
}
```

**3b. API.** Each entity gets a controller: list, detail, create, update and delete, each with the `api`
role rules, the scopes, the `public` fields and `publicWhere`. Each workflow and procedure is
**compiled to TypeScript** that runs in one database transaction. Here is the `reserve` procedure from
§2.5, as generated in `api/src/ember/procedures/reserve.ts` (wrapped for reading):

```ts
input: z.object({
  partySize: zf.int({ min: 1, max: 12 }),
  occasion: zf.enum(["JUST_DINNER", "DATE_NIGHT", "BIRTHDAY", "ANNIVERSARY", "CELEBRATION", "BUSINESS"], { optional: true })
              .transform((v) => v ?? "JUST_DINNER"),
  notes: zf.text({ optional: true, max: 500 }),
}),
pre: async (ctx) => {
  if (!(ctx.row?.coversLeft >= ctx.input.partySize))
    rt.fail(409, "Not enough room left at this seating for your party. Try another time, or a smaller table.");
  …
},
run: async (ctx) => {
  const a_r = await tx.reservation.create({ data: { guestId: …, seatingId: ctx.row?.id, partySize: ctx.input.partySize, … } });
  if (ctx.input.partySize < S.largePartyFrom) {
    await rt.fire(tx, ctx, "reservationFlow", a_r?.id, "confirm", { … require: true });
  } else {
    await rt.fire(tx, ctx, "reservationFlow", a_r?.id, "request", { … require: true });
  }
  const a_placed = await tx.reservation.findFirst({ where: { id: a_r?.id ?? '' } });
  return { reservationId: a_r?.id,
           message: a_placed?.state === "REQUESTED"
             ? "Request sent to the host: a table for " + rt.str(a_placed?.partySize) + …
             : "You're confirmed: a table for " + rt.str(a_placed?.partySize) + … };
},
```

Because the rules are compiled, TypeScript checks the generated code too. A mistake the validator missed
still fails the type check.

**3c. Demo data.** A seed script (`api/prisma/seed-ember.ts`) for the staff accounts and the catalog. Rows
are matched by their natural key (here `code`), so seeding again updates rather than duplicates.

**3d. Web.** The generator writes:
- `web/src/app-gen/spec.ts`: the frontend as data (pages, menus, labels, words);
- `web/src/app-gen/design.css`: the design, compiled to CSS;
- `web/src/app/layout.tsx`: loads the two fonts with `next/font`;
- **one React file per view page**, plus a small route file for each.

The design compiles to CSS variables and a few classes:

```css
:root:not(.dark) {
  --background: #F5EEE4 !important;
  --foreground: #21170F !important;
  --primary: #BC4425 !important;
  …
}
.ds-display { font-family: var(--font-heading), serif; font-weight: 400; letter-spacing: -0.02em; }
```

```ts
import { Figtree, Instrument_Serif } from 'next/font/google';
const appFont = Figtree({ subsets: ['latin'], variable: '--font-app', display: 'swap' });
const headingFont = Instrument_Serif({ subsets: ['latin'], variable: '--font-heading', display: 'swap', weight: ["400"] });
```

The sign-in form from §2.4 compiles to its own React component
(`web/src/app-gen/views/pages/login.tsx`):

```tsx
function SignIn_1({ v }: { v: ViewCtx }) {
  const signIn = useSignIn(v);
  const f = useViewForm({ required: { email: "Email", password: "Password" }, submit: (x) => signIn(x.email, x.password) });
  return (
    <form onSubmit={f.submit} noValidate className="mt-8 grid gap-5">
      <label className="grid gap-2">
        <span className="text-sm font-medium text-foreground">{"Email"}</span>
        <input type="email" {...f.input("email")} autoComplete="email" placeholder={"you@example.com"} aria-required className="h-12 w-full rounded-xl …" />
      </label>
      …
      {f.error ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm …">{f.error}</p> : null}
      <button type="submit" disabled={f.pending} aria-busy={f.pending} className="inline-flex h-12 … rounded-full bg-primary …">
        {f.pending ? "Signing in…" : <>{"Sign in"}</>}
      </button>
    </form>
  );
}
```

The generator added several things the spec never spelled out:
- the right `type="email"` and `autoComplete` for each field;
- `aria-required` on required fields, and `role="alert"` on the error;
- the busy state while signing in;
- the hooks that do the work (`useSignIn`, `useViewForm`).

The route file is a small server component:

```tsx
export const metadata: Metadata = { title: "Sign in" };

export default async function Page({ params }: { params: Promise<Record<string, string>> }) {
  return (
    <Suspense>
      <LoginView params={await params} />
    </Suspense>
  );
}
```

### Stage 4: Write

Files are written into `gen-projects/ember`. Every generated file starts with a banner saying where it
came from, plus a checksum:

```ts
// GENERATED by codecraft — do not edit. Source: specs/ember — change the spec, then run app:gen.
// codecraft:sha 0753f6cab9c464c61b7918500252b6236d210f92d5d31c9b5cc4d45f600e675c
```

- Unchanged files are skipped.
- A file edited by hand is not overwritten without `--force`.
- A file the spec no longer produces is deleted (only if its banner says it belongs to this app).
- The same spec always produces the same bytes: `--check` reports 0 changes.

### Stage 5: Prune

`app:create` starts from a copy of the base project (`apps/`). The prune step follows the imports of
everything generated and deletes the base project's web files that nothing uses, such as its own login
screen and dashboard.

### Stage 6: Pins and the app's own database client

Small code edits wire the app into the base project:
- the app's roles go into the `Role` enum;
- its modules go into the API;
- its seed goes into the seed script.

Each project also gets **its own Prisma client**, so apps with different data models run side by side.

### Stage 7: Database, demo data and history

1. `prisma generate`, then `prisma db push`: creates or updates the tables in `ember_db`.
2. **Seed:** staff accounts and the catalog. A re-seed only updates what the catalog fixes. It never
   touches counters the server maintains, workflow states, or dates written relative to "now".
3. **Scenario replay** (on create, or with `--seed`):
   - an API instance starts with test hooks on;
   - each step sets the platform clock to its `at` (60 days ago, 6 days ago, …) and calls the real API
     as the named person;
   - every reservation, confirmation and cancellation goes through the same rules a real visitor
     meets, and leaves a real history.

Each scenario runs once per database.

At the end, `app:create` prints the URLs and the demo accounts.

---

## 5. What is generated and what is reused

EMBER's 119 generated files:

| Where | Files | Comes from |
|---|---:|---|
| `api/src/ember/**`: controllers, compiled workflows and procedures, settings, registry | 18 | **the spec** |
| `api/prisma/schema/ember.prisma`, `api/prisma/seed-ember.ts` | 2 | **the spec** |
| `web/src/app-gen/views/**`: one file per page (20), 3 surface chromes, the 404 | 24 | **the spec** (the screens) |
| `web/src/app/(surface)/**`: route files and surface layouts | 23 | **the spec** |
| `web/src/app-gen/{spec.ts, icons.ts, design.css}`, root layout, 404 route, `/login` alias | 6 | **the spec** |
| `web/src/appkit/**`: the UI kit | 57 | reused, identical in every app |
| `api/src/platform/**`: the API runtime (workflow engine, CRUD, payments, timers, notifications) | 20 | reused, identical in every app |
| the app's own Prisma client wiring | 2 | reused |

The rest of the project (sign-in sessions, guards, shadcn primitives) comes from the base project.

**What is reused is the engine, not the look.** In a views app like EMBER, the kit provides only
behaviour:
- loading data, sessions and actions with their confirm dialogs;
- forms and wizards;
- formatting money and dates.

Every element and class on the screen comes from EMBER's manifest. Kit blocks (tables, record editors,
the notifications list) appear only where the spec embeds them, on staff management pages, and EMBER's
design styles them.

---

## 6. How the five new apps were made

EMBER, AFTERGLOW, FOUNDRY, Fluff & Co. and ATLAS were built at the same time by five AI agents, one per
app. They all followed one shared brief, and each wrote only its own spec.

1. **Brief.** Each app got:
   - a business with a backend sketch (entities, workflows, roles);
   - a design direction (palette, fonts, shapes, signature details);
   - its own sign-in and sign-up flows;
   - a navigation pattern;
   - ports.

   They were chosen so that no two apps look or behave alike.
2. **Write the spec.**
   - Each agent wrote three small Python scripts that generate its JSON: backend and workflows, frontend
     views, seed.
   - It used VOLT's spec as a worked example and FORMAT.md as the reference.
   - It ran `app:check` until there were 0 errors and 0 warnings.
3. **Create.** `app:create` ran once per app. A lock made the five creates take turns, because each runs
   one `bun install` for the whole repo.
4. **Look and fix.**
   - Each agent took screenshots of every page at desktop and phone size, as a guest and as each demo
     account, in both colour schemes.
   - It looked at them and fixed what was wrong in the spec: clipped text, weak contrast, broken photos,
     awkward spacing.
   - Then it regenerated with `app:gen`, which takes seconds and needs no restart.
5. **Check.**
   - The crawler visited every page as every demo account, at desktop, phone size and dark mode.
   - `app:test` ran the generic API checks and the scenario replay.
   - TypeScript checked web and API.
   - `app:gen --check` confirmed nothing would change.
   - Each agent drove its main flow end to end through the real UI.
6. **Fix the generator.** Where several apps hit the same gap, the generator was fixed once. All nine
   apps were then regenerated and checked again. The fixes:
   - forms show the procedure's own message;
   - `$now` no longer breaks pages for visitors in another time zone;
   - wizards check required fields at each step;
   - re-seeding keeps live counters;
   - scenarios accept clock times and relative dates.

The result:

| App | Business | Entities | Workflows | Procedures | Pages | Files | Web |
|---|---|---:|---:|---:|---:|---:|---|
| EMBER | Restaurant reservations | 6 | 2 | 1 | 20 | 119 | :3800 |
| AFTERGLOW | Live music venue tickets | 5 | 2 | 1 | 18 | 114 | :3900 |
| FOUNDRY | Coworking space | 6 | 3 | 2 | 21 | 123 | :4000 |
| Fluff & Co. | Pet grooming salon | 6 | 1 | 2 | 22 | 123 | :4100 |
| ATLAS | Small-group travel | 5 | 2 | 2 | 23 | 125 | :4200 |
| VOLT | Fitness studio | 8 | 3 | 2 | 26 | 135 | :3700 |
| ShopCart | Online store (kit blocks) | 18 | 7 | 7 | 43 | 142 | :3300 |
| NORDE | ShopCart's backend, another frontend | 18 | 7 | 7 | 44 | 144 | :3600 |

---

## 7. Make your own app

1. **Start from the closest spec.**
   - Copy `specs/volt/` (or EMBER, ATLAS, …) to `specs/<name>/`.
   - Rename the files to `<name>.manifest.json`.
   - Set `app.name`, `app.title` and fresh `app.dev` ports.
2. **Model the business.**
   - Entities in `backend`; who may do what in `api`; what the public may see in `ui.public`.
   - The life of each record in a workflow file, and each multi-step action as a procedure.
3. **Design the screens — say what, not how.** Every byte you write is a token a model pays for, so
   - `design`: palette, fonts and shape; the page containers (`page`); each element's look for the whole
     app (`elements`); and any class string you'd use twice as a named style (`styles`, used as `"@name"`);
   - one `chrome` per surface, composed in the app's own markup from the chrome blocks (`headerBar`, `brand`,
     `navLinks`, `accountMenu`, `mobileNav`, `themeToggle`, `footerLinks`, `socialLinks`, `smallPrint`), which read
     `navbar.account`, `menus` and `footer`; `siteHeader` / `siteFooter` are the one-node default that looks the
     same in every app;
   - one `view` per page: `layout: "wide"` or `"narrow"`, a `pageHeader` first, then elements; a `form` with no
     children draws its own fields;
   - copy patterns from HAVEN or EMBER: lists with `each` and `card`, actions with `button`, details with `facts`
     and `status`, empty lists with `emptyState`;
   - photos as `unsplash:<id>`, icons as lucide names.
   - **Reach for a kit element before writing markup.** A date picker, party-size steppers, a search bar,
     filters, a map, a photo gallery, a message thread, step indicators, tabs, a chart: each is one node with a
     simple and a professional tier ([ELEMENTS.md](ELEMENTS.md)), restyled by your `design`. HAVEN
     (`specs/haven`) shows them on 48 screens; its builder wrote each page's markup and used elements for
     everything interactive.
   - Repeated card and row markup goes into a fragment with params (`frontend.views`), used with
     `{ "el": "use", "view": "listingCard", "with": { "p": "$x" } }`.
4. **Add demo data:** staff in `users.json`, reference data in `catalog.json`, history in
   `scenarios.json`, and one demo account per role in `frontend.auth.demoAccounts`.
5. **Check.** Run `bun run app:check <name>` until it says 0 errors. The messages point at the exact
   JSON location. Then `bun run app:fmt <name>` puts the files in the compact house format, and
   `bun tools/modctl/test/app/manifest-bytes.ts --only=<name>` shows what the spec costs.
6. **Create and run:** `bun run app:create <name>`, then `bun --cwd gen-projects/<name> dev`.
7. **Iterate.** Edit the spec, run `bun run app:gen <name>`, and refresh the browser. Never edit files in
   `gen-projects/<name>`: they come from the spec and are overwritten.
8. **Verify:**
   ```bash
   bun tools/modctl/test/app/crawl.ts <name> [--mobile] [--dark]
   bun run app:gen <name> --design-from=volt      # a preview of the screens in another app's look (app:gen <name> restores)
   bun run app:test <name>
   bun run app:gen <name> --check
   ```

For every key you can use, see [FORMAT.md](FORMAT.md): §3 backend, §4.7 design, §4.9 views, §5–§7
workflows and expressions, §10 seed.
