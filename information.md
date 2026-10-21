# CodeCraftStarter — Information & Setup Guide

> A plain-English guide to **what this project is**, **how it works**, and **how to run it**.
> The setup and the start commands below were actually run and tested on this machine on
> **19 Oct 2026**.

---

## Table of contents

1. [The 30-second version](#1-the-30-second-version)
2. [What is this project? (simple explanation)](#2-what-is-this-project-simple-explanation)
3. [How the pieces talk to each other](#3-how-the-pieces-talk-to-each-other)
4. [Folder map](#4-folder-map)
5. [The tech stack in plain words](#5-the-tech-stack-in-plain-words)
6. [The two apps: Main app vs Template app](#6-the-two-apps-main-app-vs-template-app)
7. [Login, users & roles](#7-login-users--roles)
8. [Modules — add features like Lego bricks](#8-modules--add-features-like-lego-bricks)
9. [The code generator — describe a feature, get the code](#9-the-code-generator--describe-a-feature-get-the-code)
10. [Building a new product with Claude Code](#10-building-a-new-product-with-claude-code)
11. [Setup — what has already been done on this machine](#11-setup--what-has-already-been-done-on-this-machine)
12. [How to start the project (every day)](#12-how-to-start-the-project-every-day)
13. [Starting from zero on another computer](#13-starting-from-zero-on-another-computer)
14. [Environment variables — the complete list](#14-environment-variables--the-complete-list)
15. [Command cheat sheet](#15-command-cheat-sheet)
16. [Gotchas & troubleshooting](#16-gotchas--troubleshooting)
17. [Glossary](#17-glossary)

---

## 1. The 30-second version

- **What:** a starter kit for building business web apps (admin panels, booking systems,
  stores, HR tools…) very quickly, with **Claude Code** doing most of the typing.
- **Inside:** a ready-made app (login, roles, sidebar, tables, forms, themes) + a set of
  plug-in **modules** (Todo, Factory, Attendance, Workforce, eCommerce, …) + a **code
  generator** that turns a short feature description into database tables, an API and screens.
- **Stack:** Next.js + React (website) · NestJS (API) · Prisma + MySQL (database) · Bun (tooling).
- **Run it:** `bun run dev` → open <http://localhost:3000> → click **Admin** on the login page
  (full steps in [section 12](#12-how-to-start-the-project-every-day)).
- **API keys you must add:** **none.** Everything needed is already configured.
  (A Stripe key and a form webhook are *optional* — see [section 14](#14-environment-variables--the-complete-list).)

---

## 2. What is this project? (simple explanation)

### The analogy

Building a web app from zero is like building a house from zero: foundations, walls,
plumbing, electricity — weeks of work before you can even start on the rooms you actually
care about.

**CodeCraftStarter gives you the house already built** (foundations = database, walls =
login & security, electricity = API, furniture = tables/forms/charts), **plus a factory that
prints new rooms on demand** (modules + code generator), **plus an instruction manual for
Claude Code** (`CLAUDE.md`) so the AI builds new rooms the same careful way every time.

### It is three things in one box

| # | Part | What it gives you | Example |
|---|------|-------------------|---------|
| 1 | **Ready-made app skeleton** | Login, roles (Admin/User), sidebar layout, light/dark theme, data tables with sort + search, forms with validation, charts, file uploads, API docs | You get a working "Users" admin screen on day one without writing code. |
| 2 | **Plug-in modules** | Whole features you can add or remove with one command | `bun run module:install todo` adds Todo lists, task board, workflow screens, API and DB tables. |
| 3 | **Code generator** | Describe a feature in one small TypeScript file → get ~40–50 files of code | Describe `Member`, `Plan`, `Booking` for a gym → get the tables, API endpoints with role checks, and admin screens. |

### A concrete example

Say you want a **clinic appointment app**:

1. You open Claude Code in this folder and paste a one-line idea
   ("an app where patients book appointments and doctors manage their schedule").
2. Claude writes a PRD (requirements), then a spec, then shows you **clickable screens
   running on fake data** — before any backend exists.
3. You say "yes, this is what I want" (or ask for changes — cheap, because nothing is built yet).
4. Only then does Claude design the database + API and implement them, re-using the ready
   kit (login, tables, forms) instead of writing them again.

The result is a real app with a real database — built in hours, not weeks, and built
the same consistent way every time.

---

## 3. How the pieces talk to each other

```
     You, in the browser
            │   http://localhost:3000
            ▼
  ┌────────────────────┐   HTTP + cookies    ┌────────────────────┐   Prisma   ┌──────────────┐
  │  apps/web          │ ──────────────────▶ │  apps/api          │ ─────────▶ │  MySQL 8     │
  │  Next.js (the UI)  │ ◀────────────────── │  NestJS (the API)  │ ◀───────── │  app_db      │
  │  port 3000         │       JSON          │  port 3001         │    SQL     │  port 3306   │
  └────────────────────┘                     └────────────────────┘            └──────────────┘
                                             Every URL starts with /apis/v1
                                             Swagger docs: /apis/v1/docs
```

### Example: what happens when you click "Sign in"

1. The login page (port 3000) sends `POST http://localhost:3001/apis/v1/auth/login`
   with your email + password.
2. The API finds your user in MySQL and checks the password against its **bcrypt hash**
   (passwords are never stored in plain text).
3. The API answers with two **httpOnly cookies** (JavaScript can't read them, so they
   can't be stolen by malicious scripts):
   - `access_token` — valid **15 minutes**, sent with every request.
   - `refresh_token` — valid **7 days**, sent only to `/apis/v1/auth/*`.
4. Every later request, e.g. `GET /apis/v1/todo/todos`, carries the cookie automatically.
   A global guard checks it → **401** if missing/invalid. If the route is marked
   `@Roles('ADMIN')` and you're a normal user → **403**.
5. After 15 minutes the API says 401; the web app quietly calls `/auth/refresh`, gets a
   fresh pair of cookies (the old refresh token is revoked), and retries. You never notice.

This was checked against the running API on this machine: login → 201 with both cookies,
`/users` without a cookie → 401, `/users` as a normal user → 403, `/auth/refresh` → 201.

---

## 4. Folder map

```
CodeCraftStarter/
├── apps/                   ← YOUR REAL PRODUCT
│   ├── web/                  Next.js website   → http://localhost:3000
│   └── api/                  NestJS API        → http://localhost:3001  (database: app_db)
│       └── prisma/
│           ├── schema/         one .prisma file per module (auth, todo, factory, …)
│           └── seed*.ts        demo data loaders
│
├── template/               ← THE REFERENCE / SHOWCASE APP + MODULE SOURCE
│   ├── web/                  showcase website  → http://localhost:3100  (40+ demo pages)
│   ├── api/                  showcase API      → http://localhost:3101  (database: template_db)
│   ├── modules/              module definitions: *.def.ts, *.workflow.json, *.config.ts
│   └── shared/               shared libraries modules depend on (ui, data-table, charts, forms…)
│
├── tools/modctl/           ← the module installer + code generator (CLI)
├── docs/                   ← design specs and build plans (history of how things were designed)
├── quickstart/             ← short how-tos (get a PRD, use the module generator)
├── .claude/                ← Claude Code config: plugins, skills, launch configs
├── CLAUDE.md               ← the rulebook Claude Code follows in this repo
├── README.md               ← short official readme
└── package.json            ← root scripts: dev, dev:template, setup, module:*, project:*
```

The repo is a **Bun workspace** (a "monorepo"): several apps live in one repo and share
one `node_modules` store, so `bun install` once at the root installs everything.

---

## 5. The tech stack in plain words

| Layer | Tool (version) | What it does, simply |
|-------|----------------|----------------------|
| Package manager & runner | **Bun** 1.3 | Installs packages and runs scripts — like npm, but faster. |
| Website framework | **Next.js** 16 (App Router) + **React** 19 | Builds the pages you see. Each folder under `src/app/` is a URL. |
| UI components | **shadcn/ui** + **Radix** + **Tailwind CSS** 4 | Ready-made buttons, dialogs, menus, styled with utility classes. |
| Tables | **TanStack Table** + the kit's `data-table` | Sortable, searchable, paginated tables. |
| Data fetching | **TanStack Query** 5 | Loads data from the API, caches it, refreshes it. |
| Validation | **zod** 4 | Checks data has the right shape (forms, API payloads). |
| API framework | **NestJS** 10 | The backend: controllers (URLs), services (logic), guards (security). |
| Database toolkit | **Prisma** 7 | Describes tables in `.prisma` files; gives type-safe DB queries. |
| Database | **MySQL** 8 (in Docker) | Stores everything. |
| Auth | JWT + httpOnly cookies + bcrypt | Secure login sessions with refresh-token rotation. |
| API docs | **Swagger** | Interactive docs: <http://localhost:3001/apis/v1/docs>. |
| Module tooling | **modctl** (uses ts-morph) | Installs/removes/generates modules by editing code safely. |
| AI workflow | **Claude Code** + plugins *superpowers*, *frontend-design* + skills *ui-prototyping*, *shadcn* | The build process described in `CLAUDE.md`. |

---

## 6. The two apps: Main app vs Template app

There are **two separate full apps** in this repo. They use different ports and different
databases, so they never mix data.

| | **Main app** (your product) | **Template app** (reference showcase) |
|---|---|---|
| Folders | `apps/web` + `apps/api` | `template/web` + `template/api` |
| Purpose | The real product you build and ship | A catalog to copy patterns from, and the *source* modules are installed from |
| Website | <http://localhost:3000> | <http://localhost:3100> |
| API | <http://localhost:3001/apis/v1> | <http://localhost:3101/apis/v1> |
| Swagger | <http://localhost:3001/apis/v1/docs> | <http://localhost:3101/apis/v1/docs> |
| Database | `app_db` | `template_db` |
| Start command | `bun run dev` | `bun run dev:template` (see [section 12](#12-how-to-start-the-project-every-day) — needs one extra step) |

### What you'll see in the Main app (today)

After logging in, everyone lands on **Admin › Users**. The sidebar is built from the
installed modules, in this order (★ = visible to ADMIN only):

| Sidebar section | Menu items | URLs |
|---|---|---|
| **Admin** (built in) | Users ★ | `/admin/users` |
| **Chat** | Messages (mock data) | `/chat` |
| **Factory** | Shop Floor · Work Orders · Production Steps · Quality Checks · Styles · Lines · Operators ★ · Work Order Flow · Data Model ★ | `/factory/...` |
| **Attendance** | Records · Employees ★ · Calendar ★ | `/attendance/...` |
| **Todos** | Board · Tasks · Lists · Todo Lifecycle · Data Model ★ | `/todo/...` |
| **Workforce** | Dashboard · Shifts ★ · Leave · Leave Approval · Data Model ★ | `/workforce/...` |

- **"… Flow" / "… Lifecycle"** pages draw the module's workflow as a diagram.
- **"Data Model"** pages draw the module's database tables and their links (an ERD).
- Signed in as **Sam** (USER), the landing page says *"Couldn't load users."* — expected:
  the user list is admin-only. Just pick something from the sidebar.
- The **`</>`** icon in the header opens a launcher that embeds the Template app.

### What you'll see in the Template app

A design showcase with 40+ pages you can copy from, under `/template/...`:
dashboards (main, CRM), apps (calendar, email, kanban, gantt, ERD diagram, ERD atlas),
charts, forms (elements, layouts, pickers, validation, wizard, editor), tables (basic,
data-table), pages (pricing, invoice, FAQ, profile, timeline, empty states), settings,
system pages (403/404/500/maintenance/coming soon), a UI kit — plus a working
**eCommerce** module (`/ecommerce/dashboard`, products, orders, customers, cart).

Start at <http://localhost:3100/template/dashboard>.

---

## 7. Login, users & roles

### Demo accounts (already seeded)

| App | Email | Password | Role |
|---|---|---|---|
| Main + Template | `admin@codecraft.dev` | `admin123` | **ADMIN** |
| Main + Template | `sam@codecraft.dev` | `user123` | USER |
| Main only | `priya.sharma@attendance.demo` | `attendance123` | USER (attendance employee) |
| Main only | `marcus.chen@attendance.demo` | `attendance123` | USER (attendance employee) |
| Main only | `elena.popescu@attendance.demo` | `attendance123` | USER (attendance employee) |
| Template only | 10 shop customers, e.g. `chloe.watson@example.com` | `shop1234` | USER (eCommerce customer) |

The login page has one-click **Admin** and **User** buttons (they use the first two accounts).

### How roles work

- Roles are defined **in code**, in the Prisma enum `Role` in
  `apps/api/prisma/schema/auth.prisma` (today: `ADMIN`, `USER`).
- **Example — adding a `DOCTOR` role:** add `DOCTOR` to the enum, protect routes with
  `@Roles('DOCTOR', 'ADMIN')`, push the schema, restart the API. There is no "roles admin
  screen" on purpose: access rules ship as code, reviewed like code.
- The **backend is the real gatekeeper.** Every API route needs a valid login unless it is
  marked `@Public()` (login, refresh, logout, health). Hiding a button in the UI is only
  for convenience — the API still says 403.

---

## 8. Modules — add features like Lego bricks

### What is a module?

A **module** is one complete feature, packaged so it can be added or removed in one go:
its **database tables + API endpoints + screens + sidebar entry + demo data**.

**Analogy:** your phone and its apps. The **chassis** is the phone (login, layout, menu,
security). Modules are apps you install and uninstall. Installing never requires you to
hand-edit the phone itself.

**How an install works:** modules live in `template/` (the catalog). `modctl` copies the
module's files into the same paths under `apps/`, then makes a few tiny, reversible edits
called **pins** to the chassis — for example:

| Pin | Edits | Example |
|---|---|---|
| `apiModules` | `api/src/app.module.ts` | adds `TodoModule` to the API |
| `nav` | `web/src/config/modules.registry.ts` | adds the "Todos" sidebar section |
| `seed` | `api/prisma/seed.ts` | adds `await seedTodo(prisma)` |
| `roles` | `api/prisma/schema/auth.prisma` | adds a role such as `BUYER` to `enum Role` |
| `identity` | `api/prisma/schema/auth.prisma` | links a `User` to e.g. an `Employee` profile |
| `env` | `.env.example` | asks you to fill in a new variable |

Removing a module undoes every pin exactly, byte for byte.

### Two kinds of modules

| Kind | Defined by | Examples |
|---|---|---|
| **Hand-written** | `template/modules/<name>.config.ts` — a manifest listing files + pins | `attendance`, `chat`, `chassis` (the frame itself) |
| **Generated** | `template/modules/<name>.def.ts` (+ optional `<name>.workflow.json` and `<name>.defaults/`) | `todo`, `factory`, `workforce`, `gym`, `clinic`, … |

### The catalog (from `bun run module:list`)

| Module | Real-world app it models | Main data | Workflows (state machines) | In `apps/`? |
|---|---|---|---|---|
| `attendance` | Employee attendance tracking | Employee, AttendanceRecord, CalendarDay | — (hand-written module) | ✅ installed |
| `chat` | Team messaging (UI only, mock data) | conversations, messages | — (hand-written module) | ✅ installed |
| `factory` | Clothing factory floor | Style, ProductionLine, WorkOrder, ProductionStep, Operator, QualityCheck | workOrderFlow | ✅ installed |
| `todo` | Shared task lists | TodoList, Todo | todoLifecycle | ✅ installed |
| `workforce` | Shifts & leave requests | Shift, LeaveRequest (+ attendance's Employee) | leaveApproval | ✅ installed |
| `airbnb` | Holiday rentals | Property, Booking, Review, Favorite | stayFlow | available |
| `amazonstore` | Amazon-style store, incl. a public `/shop` | 12 models: Product, ProductVariant, Warehouse, Order, Shipment, ProductReview, … | orderFulfillment, reviewModeration | available |
| `clinic` | Medical clinic | Patient, Doctor, Appointment, Prescription, Invoice | appointmentFlow | available |
| `cloud` | AWS-style cloud console | Account, Instance, Volume, Bucket, FileSystem, AccessKey, Invoice | instanceLifecycle | available |
| `delivery` | foodpanda-style food delivery | 11 models: Vendor, Dish, Diner, Courier, DeliveryOrder, Voucher, … | orderFlow, courierRun | available |
| `ecommerce` | The generator's first pilot — a tiny catalog | Category, Product | — | available ⚠️ |
| `events` | Event listings (small proof module) | Event | eventLifecycle | available |
| `gym` | Gym & classes | MembershipPlan, Member, Trainer, GymClass, Booking | classSchedule, bookingFlow | available |
| `journal` | Journal publishing with peer review | Author, Reviewer, Article, Review | articleLifecycle, reviewFlow | available ⚠️ |
| `realty` | Real-estate agency | Agent, Client, Property, Viewing, Offer | offerFlow | available |
| `restaurant` | Restaurant operations | MenuItem, DiningTable, StaffMember, Reservation, FoodOrder, OrderLine | reservationFlow, orderFlow | available |
| `school` | School administration | Student, Teacher, Class, Enrollment, Grade | enrollmentFlow | available |
| `storeb2b` | Alibaba-style B2B buying | Buyer, Supplier, Rfq, Quote | rfqFlow, quoteFlow | available |
| `storemarket` | Daraz-style multi-vendor marketplace | Vendor, Listing, VendorOrder | vendorOnboarding, vendorFulfilment | available |
| `uber` | Ride hailing | Driver, Trip, Promotion | tripLifecycle | available |

**Extra roles some modules add:** `amazonstore` → CUSTOMER · `journal` → EDITOR, AUTHOR,
REVIEWER · `storeb2b` → BUYER, SUPPLIER · `storemarket` → VENDOR. The rest use ADMIN/USER.

**Know this before installing** (modctl does not check these for you):

- ⚠️ `ecommerce` and `journal` aren't finished — they install with hand-written functions
  that still throw `unimplemented`, and with empty seeds.
- Some pairs can't live in one app because they define the same model name:
  `airbnb` + `gym` (Booking), `airbnb` + `realty` (Property), `airbnb` + `journal` (Review),
  `clinic` + `cloud` (Invoice), `delivery` + `storemarket` (Vendor),
  `amazonstore` + `ecommerce` (Category, Product).
- `workforce` needs `attendance` installed first (its leave requests point at `Employee`).
- The **template app's** big eCommerce section is a separate, hand-built module — not the
  2-model `ecommerce` def above.

Modules also pull in **shared libraries** from `template/shared/` as needed
(`ui`, `data-table`, `common`, `views`, `charts`, `forms`, `shop`). These are
reference-counted: `charts` is removed only when no installed module still uses it.

### Example: adding the gym module

```bash
bun run module:install gym --dry   # 1. preview: lists every file + pin, changes nothing
bun run module:install gym         # 2. copy files, wire pins, prisma generate → push → seed
# 3. restart `bun run dev` → the gym section appears in the sidebar
bun run module:remove gym          # (later) undo it
```

`module:install` refuses to run if `apps/` has uncommitted changes (commit first, or add
`--force`). Right now `apps/api/prisma/seed-todo.ts` has an uncommitted fix — see
[section 11](#11-setup--what-has-already-been-done-on-this-machine).

---

## 9. The code generator — describe a feature, get the code

Instead of hand-writing 40–50 files for a feature, you describe it once. Here is the real
(slightly shortened) definition of the **Todo** module:

```ts
// template/modules/todo.def.ts
export const todo: ModuleDef = {
  name: 'todo',
  entities: [
    {
      model: 'Todo',
      expose: 'crud',                       // create / read / update / delete API + screens
      audit: true,                          // remembers who created / updated each row
      fields: {
        title: 'string',
        notes: 'text?',                     // ? = optional
        list: { relation: 'TodoList', onDelete: 'Cascade' },
        priority: { values: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },   // a dropdown
        dueDate: 'date?',
        position: 'int=0',                  // =0 is the default value
      },
      api: { list: 'ADMIN|USER', create: 'ADMIN|USER', delete: 'ADMIN' },  // who may do what
      ui: {
        list: ['title', 'list', 'priority', 'dueDate'],   // table columns
        form: ['title', 'notes', 'list', 'priority', 'dueDate'],  // form fields
      },
      seams: ['dueDateLabel'],              // a hook YOU write: "Overdue by 3d", "Today", …
    },
    // …plus a TodoList entity
  ],
  nav: { section: 'Todos', items: [{ label: 'Tasks', to: 'todo', roles: ['ADMIN', 'USER'] }] },
  seed: true,
};
```

Field types: `string`, `text`, `int`, `money` (stored as cents), `boolean`, `date`,
`datetime`, enums (`{ values: [...] }`) and relations (`{ relation: 'Model' }`).

### Workflows: statuses with rules (`<name>.workflow.json`)

A task isn't just data — it moves through **states**. `todo.workflow.json` describes that
as a small state machine:

| Action | From | To | Who | Built-in rule |
|---|---|---|---|---|
| `start` | TODO | IN_PROGRESS | ADMIN, USER | — |
| `block` | TODO, IN_PROGRESS | BLOCKED | ADMIN, USER | `requireNote` — you must say what it's blocked on |
| `unblock` | BLOCKED | IN_PROGRESS | ADMIN, USER | — |
| `complete` | TODO, IN_PROGRESS | DONE | ADMIN, USER | `stamp` — fills `completedAt` automatically |
| `cancel` | TODO, IN_PROGRESS, BLOCKED | CANCELLED | ADMIN, USER | `requireNote` — reason required |
| `reopen` | DONE, CANCELLED | TODO | ADMIN, USER | effect: clears `completedAt` |

From that JSON the generator builds: a `state` column, a **history table** of every
transition, an API that rejects illegal moves (you can't "complete" a CANCELLED task), a
row menu that only shows legal actions, the note dialog, a history dialog, and a
**diagram page** (`/todo/workflows/todo-lifecycle`).

The same file also defines **role-based views**: on the `/todo/board` page an ADMIN sees
stats tiles plus "Blocked — needs a decision" and "In flight" tables, while a USER sees
stats plus "My open tasks" cards filtered to tasks they own.

### What gets generated

`bun run module:gen todo --check` (read-only) lists ~43 files. They're organised into
**zones** so you always know what you may edit:

```
apps/api/src/todo/
├── crud/        [gen]   controllers + services for TodoList and Todo
├── workflows/   [gen]   state machine, rules, transition endpoint
├── seams/       [owned] YOUR hand-written hooks (never overwritten)
└── custom/      [owned] YOUR extra endpoints, already wired in
apps/web/src/modules/todo/
├── crud/        [gen]   table columns, forms, list pages
├── workflows/   [gen]   actions menu, transition + history dialogs
└── seams/       [owned] YOUR UI hooks (e.g. dueDateLabel)
apps/api/prisma/schema/todo.prisma   [gen]   the tables
apps/api/prisma/seed-todo.ts         [owned] demo data
```

- **`[gen]`** files are rewritten on every `module:gen` — don't edit them (if you do, the
  generator notices via a checksum and skips them with a warning).
- **`[owned]`** files are yours and are never overwritten. A module's
  `<name>.defaults/` folder holds the ready-made versions of these (seed + seams) so a
  freshly installed module works out of the box.

**The everyday loop:** edit the `.def.ts` / `.workflow.json` → `bun run module:gen <name>`
→ restart the API. Use `module:install` only the first time (it also creates the tables).

### Rules you can switch on without writing code

Workflow transitions take small rule keys that the generator turns into real checks
(examples are real, from `template/modules/*.workflow.json`):

| Rule | What it does | Real example |
|---|---|---|
| `requireNote` | Refuses the move unless the user writes a note | todo: say what a task is blocked on |
| `requireFields` | Named fields must be filled first (the dialog asks for them) | uber: a trip can't be *accepted* without a `driver` |
| `range` | A number must be between min and max | amazonstore: a review's `rating` must be 1–5 to *publish* |
| `relatedState` | A linked record must be in a given state | storeb2b: "Award the request before accepting a quote against it" |
| `stamp` | Sets date/time fields to *now* | todo: *complete* fills `completedAt` |
| `cascade` | Moves linked records along too | gym: *completing* a class marks still-booked bookings NO_SHOW |
| `labels` (tone / text / bands) | Badge colours and text, e.g. "Low · 3" when stock is under a threshold | amazonstore, clinic |

Anything the vocabulary can't express you write as a plain-English sentence in the JSON
(e.g. `"effect": "Clear completedAt — …"`). The generator turns it into a **seam**: a small,
typed, empty function in `seams/` for you (or Claude) to implement. To list the ones still
missing, with a brief for each:

```bash
bun tools/modctl/src/cli.ts fill todo
```

(`fill` only prints a checklist — it doesn't call any AI model, so it needs no API key.)

### Stand-alone "gen projects" (`project:create`)

Want to try a module without touching your main app? Make a throw-away copy:

```bash
bun run project:create shop --modules=amazonstore   # creates gen-projects/shop/
bun --cwd gen-projects/shop dev                      # web :3200 · api :3201 · db shop_db
```

It copies `apps/`, strips it back to the bare chassis (login + Users), installs only the
modules you list (in that order), gives the copy its own ports and database, and keeps it
out of git. Log in with `admin@codecraft.dev` / `admin123`. Options:
`--web-port=3300 --api-port=3301` (flags need the `=`). Later chassis fixes can be pulled
in with `bun run project:sync shop` (`--dry` to preview).

> ⚠️ **On this machine:** `project:create` always writes the password `root` into the new
> project's `DATABASE_URL`, but your MySQL root password is different, so its database
> step would fail. Give it the right URL up front (a value set in the shell beats the
> `.env` file), then fix the file it wrote:
>
> ```bash
> DATABASE_URL="mysql://root:<your-mysql-password>@localhost:3306/shop_db" \
>   bun run project:create shop --modules=amazonstore
> sed -i '' 's#mysql://root:root@#mysql://root:<your-mysql-password>@#' gen-projects/shop/api/.env
> ```
>
> Your password is the one already inside `apps/api/.env`. Note: a gen project's `dev`
> script regenerates the shared Prisma client for itself — see gotcha #1.

---

## 10. Building a new product with Claude Code

`CLAUDE.md` defines a **fixed pipeline**. Claude follows it every time; you just steer:

| Step | What happens | Your job |
|---|---|---|
| 1. PRD | Paste the prompt from `quickstart/prompt-to-get-prd.md` with your idea | Read and refine until it says what you mean, then say **"Let's build this"** |
| 2. Brainstorm → spec | Claude (via the *superpowers* plugin) asks questions and writes a spec: modules + draft database models | Answer questions, approve the spec |
| 3. UI prototype | The *ui-prototyping* skill builds the app shell, then each module's screens on **mock data** (`src/lib/mock/<module>/` + `src/app/api/mock/<module>/`) | Click through it; ask for changes |
| 4. UI approval | Your approved screens are written into the spec as a "UI Contract" | Approve |
| 5. API + DB design | Endpoints, DTOs, Prisma models, relations, indexes are designed **before** any backend code | Review |
| 6. Plan → build | Claude writes a plan and implements it; real API endpoints replace the mock ones; UI code doesn't move | Test the result |

**Why this order?** Changing a screen while it's still fake data costs minutes. Changing it
after the database and API exist costs days. You approve what you'll *see* first.

**Example kick-off message:**

```
Give me a very proper PRD for an app where gym members book classes and trainers
manage their schedules. Do not try to give me the code or implementation details;
instead focus on the bigger picture and general requirements of the software.
```

Plugins and skills load automatically: `.claude/settings.json` enables *superpowers* and
*frontend-design* (accept the prompt the first time), and the *ui-prototyping* and *shadcn*
skills live in `.claude/skills/`.

---

## 11. Setup — what has already been done on this machine

| # | Step | Result |
|---|------|--------|
| 1 | Checked tools | Bun 1.3.14 ✅ · Node 24.19 ✅ · Docker 29 via **Colima** ✅ · Claude Code 2.1.303 ✅ · openssl ✅ |
| 2 | Installed all dependencies (`bun install`) | 2,173 packages ✅ |
| 3 | Created the 4 env files with working values (secrets generated, DB password filled in) | ✅ see [section 14](#14-environment-variables--the-complete-list) |
| 4 | Database: re-used your **existing** MySQL container `mysql-db` (port 3306) instead of creating a new one (the README's `docker run … -p 3306:3306` would clash with it) | ✅ |
| 5 | Created + filled `template_db` (schema push + seed: 2 demo users, 5 categories, 12 products, 12 customers, 12 orders) | ✅ |
| 6 | Created + filled `app_db` (schema push + seed: 5 users, factory, attendance, 14 todos, workforce data) | ✅ |
| 7 | **Fixed a bug** in `apps/api/prisma/seed-todo.ts`: the Todo model's field was renamed `status` → `state` (it is now a workflow state), but the seed still wrote `status`, so seeding crashed. Renamed the 14 keys. | ✅ seed + type-check pass — **change is not committed**, review with `git diff` |
| 8 | Ran the main app and tested: API health, Swagger, login/refresh, role checks (401/403), all 8 module API endpoints, and all 17 main-app pages compile | ✅ |
| 9 | Ran the template app and tested: health, admin + customer login, products/orders/customers endpoints, all 48 template pages | ✅ |
| 10 | Stopped both apps; left the Prisma client generated for the **main** app | ✅ |

Nothing else on your MySQL server was touched — only the two new databases `app_db` and
`template_db` were created (your other databases are untouched).

> **Optional — nicer Todo demo data.** The seed in `apps/` is an older copy. The module's own
> default seed (`template/modules/todo.defaults/api/prisma/seed-todo.ts`) is newer: it gives
> every task an owner and adds transition history. With the current seed, all 14 tasks
> have no owner, so **Sam's "My open tasks" board is empty**. To switch:
>
> ```bash
> cp template/modules/todo.defaults/api/prisma/seed-todo.ts apps/api/prisma/seed-todo.ts
> bun --cwd apps/api prisma:seed
> ```

---

## 12. How to start the project (every day)

### Before you start: make sure MySQL is running

Docker on this Mac runs through **Colima**. The `mysql-db` container has restart policy
`always`, so it comes back by itself whenever Colima is running.

```bash
colima status            # if it says not running → colima start
docker ps | grep mysql-db   # should show "Up …"
```

### Start the Main app (your product)

```bash
cd /Users/ahsanali/work/chi/repos/code-craft/CodeCraftStarter
bun --cwd apps/api prisma:generate && bun run dev
```

The first half takes a fraction of a second and makes sure the shared Prisma client
belongs to the main app (see [gotcha #1](#16-gotchas--troubleshooting)). If you only ever
run the main app, plain `bun run dev` is enough.

You'll see both servers in one terminal (prefixes `[web]` and `[api]`). Wait for:

```
[web] ✓ Ready in …
[api] 🚀 API running on: http://localhost:3001
```

Then open:

| What | URL |
|---|---|
| Website | <http://localhost:3000> → redirects to `/login` → click **Admin** |
| API docs (Swagger) | <http://localhost:3001/apis/v1/docs> |
| API health check | <http://localhost:3001/apis/v1/health> → `{"status":"ok"}` |

Stop with **Ctrl + C**.

### Start the Template app (showcase)

The two APIs share **one** generated Prisma client (see [gotcha #1](#16-gotchas--troubleshooting)),
so regenerate it for the template first:

```bash
# stop the main app first (Ctrl + C), then:
bun --cwd template/api prisma:generate && bun run dev:template   # web :3100, api :3101
# open http://localhost:3100/template/dashboard
```

When you go back to the main app, use the main start command above — its
`prisma:generate` switches the client back.

### Browse the database

Your existing **phpMyAdmin** container (<http://localhost:3310>) points at this same MySQL
server — look for the `app_db` and `template_db` databases. Or try Prisma Studio:
`bun --cwd apps/api prisma:studio`.

---

## 13. Starting from zero on another computer

```bash
# 1. Prerequisites: bun (https://bun.sh), Docker, Claude Code
git clone <this-repo> my-app && cd my-app

# 2. Install deps + create env files + generate Prisma client
bun run setup
#    ⚠️ Then FIX the copied env files (the examples are wrong — see gotcha #4):
#       apps/api/.env       → PORT=3001 and database app_db (not 3101 / template_db)
#       apps/api/.env       → put real random values in JWT_ACCESS_SECRET / JWT_REFRESH_SECRET
#                             (generate with: openssl rand -hex 32)
#    For the template app, also create template/api/.env and template/web/.env.local
#    (copy the shapes from section 14).

# 3. Start MySQL (skip if you already have MySQL on port 3306)
docker run --name app-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=app_db \
  -p 3306:3306 -d mysql:8

# 4. Create tables + demo data (template first, main last — so the main client wins)
bun --cwd template/api prisma:generate && bun --cwd template/api prisma:push && bun --cwd template/api prisma:seed
bun --cwd apps/api prisma:generate     && bun --cwd apps/api prisma:push     && bun --cwd apps/api prisma:seed

# 5. Run
bun run dev
```

`prisma:push` creates the database automatically if it doesn't exist.

---

## 14. Environment variables — the complete list

### Good news: no API keys are required

Nothing in this project needs a paid service or an API key to run. The only "secrets" are:

- **JWT secrets** — random strings used to sign login tokens. ✅ Already generated
  (64-character random hex, a separate pair for each app).
- **MySQL password** — ✅ already filled in, taken from your `mysql-db` container's
  settings. If you ever change that password, update `DATABASE_URL` in both
  `apps/api/.env` and `template/api/.env` (special characters must be URL-encoded,
  e.g. `@` → `%40`).
- **Claude Code** — the AI build pipeline runs inside Claude Code, which uses *your*
  Claude login. Nothing in the project's own code calls an AI API, so there is no
  `ANTHROPIC_API_KEY` (or any other AI key) to set.

All env files are **gitignored** (never committed) and readable only by your user account.

### 🔑 Keys you MAY add (all optional)

| Key | File | When you need it | Where to get it |
|---|---|---|---|
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | `template/web/.env.local` | Only if you build a Stripe checkout. Today `src/lib/stripe.ts` reads it but **no page uses it yet**, so blank is fine. | Stripe Dashboard → Developers → API keys → *Publishable key* (`pk_test_…`) |
| `FORM_WEBHOOK_URL` | `template/web/.env.local` | Only if you set `FORM_PROVIDER=webhook` to send showcase form submissions somewhere (Zapier, Make, n8n, Slack webhook, your own endpoint) | Your webhook service |
| `FORM_WEBHOOK_AUTH_TOKEN` | `template/web/.env.local` | Only if that webhook needs auth, e.g. `Bearer abc123` | Your webhook service |
| `NEXT_PUBLIC_SPECS_URL` | `apps/web/.env.local`, `template/web/.env.local` | Only if you want the launcher's "Specs" tile to open a URL | Any URL you like |

### `apps/api/.env` — Main API

| Variable | Value now | Required? | What it does |
|---|---|---|---|
| `DATABASE_URL` | `mysql://root:<your-mysql-password>@localhost:3306/app_db` | **Yes** | Which MySQL database the API uses |
| `PORT` | `3001` | Yes | API port (the website expects 3001) |
| `JWT_ACCESS_SECRET` | random 64-char hex | **Yes** | Signs the 15-minute access token |
| `JWT_REFRESH_SECRET` | random 64-char hex (different) | **Yes** | Signs the 7-day refresh token |
| `JWT_ACCESS_TTL` | `15m` | No (default `15m`) | Access token lifetime |
| `JWT_REFRESH_TTL` | `7d` | No (default `7d`) | Refresh token lifetime |
| `COOKIE_SECURE` | `false` | No | Set `true` in production behind HTTPS |
| `UPLOAD_DIR` | `./uploads` | No (default) | Where uploaded files are stored (`apps/api/uploads`, gitignored) |
| `UPLOAD_MAX_MB` | `5` | No (default) | Max upload size in MB |

### `apps/web/.env.local` — Main website

| Variable | Value now | Required? | What it does |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001` | **Yes** | Where the browser finds the API (no `/apis/v1` — added automatically) |
| `NEXT_PUBLIC_TEMPLATE_URL` | `http://localhost:3100/template/dashboard` | No | What the `</>` launcher embeds |
| `NEXT_PUBLIC_SPECS_URL` | *(blank)* | No | Launcher "Specs" tile link |
| `AUTH_JWT_SECRET` | same as the API's `JWT_ACCESS_SECRET` | No (reserved) | For a future edge middleware; no code reads it yet. Must never get a `NEXT_PUBLIC_` prefix. |

### `template/api/.env` — Template API

Same variables as the main API, but: `PORT=3101`, database **`template_db`**, and its own
pair of JWT secrets. (No upload variables — the template API doesn't use them.)

### `template/web/.env.local` — Template website

| Variable | Value now | What it does |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:3101` | The **template** API (not 3001!) |
| `NEXT_PUBLIC_TEMPLATE_URL` / `NEXT_PUBLIC_SPECS_URL` | same as main | Launcher links |
| `FORM_PROVIDER` | `log` | `log` = print form submissions in the terminal; `webhook` = POST them to `FORM_WEBHOOK_URL` |
| `FORM_ALLOWED_FORMS` | *(blank = allow all)* | Optional allow-list, e.g. `contact,quote,support` |
| `FORM_WEBHOOK_URL`, `FORM_WEBHOOK_AUTH_HEADER`, `FORM_WEBHOOK_AUTH_TOKEN` | blank / `Authorization` / blank | Webhook target + optional auth header |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | *(blank)* | Optional Stripe key (unused today) |

### Going to production? Change these

- New random `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (`openssl rand -hex 32`).
- `COOKIE_SECURE="true"` (HTTPS). If web and API end up on different sites, the cookie
  code must also switch to `SameSite=None` (it is `lax` today, in
  `apps/api/src/auth/auth.cookies.ts`).
- A real database user/password instead of `root`.
- `NEXT_PUBLIC_API_URL` → your public API URL.
- Know that uploaded files can be downloaded by any signed-in user who has the file's key —
  fine for demos, review it before storing private documents.

---

## 15. Command cheat sheet

All commands run from the repo root.

| Command | What it does |
|---|---|
| `bun run dev` | Start the **main** app (web :3000 + api :3001) |
| `bun run dev:template` | Start the **template** app (web :3100 + api :3101) |
| `bun run setup` | First-time setup on a fresh clone (env copies + install + Prisma client) |
| `bun --cwd apps/api prisma:generate` | Rebuild the Prisma client from the main schema |
| `bun --cwd apps/api prisma:push` | Make the database match the schema files |
| `bun --cwd apps/api prisma:seed` | Load demo data (safe to re-run) |
| `bun --cwd apps/api prisma:studio` | Open a visual database browser |
| `bun --cwd apps/api typecheck:seed` | Type-check the seed scripts |
| `bun run module:list` | List all modules and whether they're installed |
| `bun run module:install <name> [--dry]` | Install a module into `apps/` (`--dry` = preview only) |
| `bun run module:remove <name> [--dry]` | Remove a module from `apps/` |
| `bun run module:gen <name> [--check]` | Re-generate a module's code from its def (no DB changes) |
| `bun run module:doctor <name>` | Validate a module definition |
| `bun tools/modctl/src/cli.ts fill <name>` | List the hand-written seam functions a module still needs |
| `bun run project:create <name> --modules=a,b` | Make a stand-alone copy with only those modules (section 9) |
| `bun run project:sync <name> [--dry]` | Pull newer chassis files into an existing gen project |

(For the template app, swap `apps/api` for `template/api`.)

---

## 16. Gotchas & troubleshooting

**1. Only one Prisma client exists at a time — the last `prisma:generate` wins.**
`apps/api`, `template/api` and every gen project resolve `@prisma/client` to the *same*
folder in Bun's store. Tested here: with the template's client generated, the main API
shows **206 type errors**. That's why the start commands in
[section 12](#12-how-to-start-the-project-every-day) run `prisma:generate` first. A running
server keeps the client it started with, so two apps *can* run side by side if you
generate → start → generate → start, but the first one breaks on its next restart. (The
proper fix — a separate client output per app — is an open task in the repo's own Todo
demo data.)

**2. Logging into both apps at once in the same browser logs you out of one.**
Cookies are shared per host (`localhost`), not per port, and both apps use the cookie names
`access_token`/`refresh_token`. Use a second browser or a private window for the template.

**3. `bun install` modifies `bun.lock`.**
The committed lockfile lists 30 `gen-projects/*` workspaces that exist only on the machine
that generated them, so Bun removes them. It's harmless; undo with `git checkout bun.lock`.

**4. Two `.env.example` files have wrong values.**
`apps/api/.env.example` says `PORT=3101` and `template_db` (those belong to the template);
`template/web/.env.example` points at `:3001` (should be `:3101`). The real env files on
this machine are correct — this only matters for a fresh `bun run setup`.

**5. Some docs are out of date.** `CLAUDE.md` and `README.md` describe `apps/` as just a
`/home` page + login. Today signed-in users land on `/admin/users` and five modules are
installed. Trust the code (and this guide) over those descriptions.

**6. Port 3306 is already taken by your `mysql-db` container.**
Don't run the README's `docker run … app-mysql … -p 3306:3306` on this machine.

**7. Changed a `.prisma` file? Restart the API.**
`nest start --watch` doesn't notice a regenerated Prisma client; you'll see fake errors
like `Property 'x' does not exist on type 'PrismaService'`. Stop and start it.

**8. `prisma:seed` can fail once right after `prisma:generate`** with a client error, then
work on the second run. Re-run before investigating.

**9. `module:remove` really deletes things.** It drops the module's tables
(`prisma db push --accept-data-loss`) **and** deletes its `[owned]` files — your seed
fixtures and seam code. Commit first. If the module added roles, it refuses while users
still hold them. (The note in `quickstart/module-generator.md` saying tables are left
behind is out of date — that bug was fixed in `tools/modctl/src/shared.ts`.)

**10. In the Template app, the Attendance pages aren't wired to the template API**
(the API answers 404, and they're not in the template's menu). They are installer source
files; use Attendance in the main app.

**11. On this branch the generator is newer than the generated code in `apps/`.**
`bun run module:gen todo --check` reports 11 files that *would* change (e.g. a new
`todo-options.controller.ts` and transition dialogs from the latest commit). Nothing is
broken — the app runs as committed — but running `module:gen` will update those files.

**12. `project:create` assumes the MySQL password is `root`.** On this machine it isn't —
use the `DATABASE_URL=… bun run project:create …` form shown in
[section 9](#9-the-code-generator--describe-a-feature-get-the-code).

**Quick fixes**

| Symptom | Fix |
|---|---|
| `Can't reach database server` / `ECONNREFUSED 3306` | `colima start`, then `docker start mysql-db` |
| `EADDRINUSE :3001` (or 3000/3100/3101) | Something is still running: `lsof -i :3001` then stop it |
| Login works but the page bounces back to `/login` | Check `NEXT_PUBLIC_API_URL` points at the right API, and see gotcha #2 |
| API compile errors about missing Prisma properties | Run the right `prisma:generate` (gotcha #1), then restart |
| Changed an env var but nothing changed | Restart the dev server (Next.js reads `NEXT_PUBLIC_*` at start) |

---

## 17. Glossary

| Word | Meaning |
|---|---|
| **API** | The backend server the website calls for data (`apps/api`). |
| **Endpoint** | One API URL + method, e.g. `GET /apis/v1/todo/todos`. |
| **Monorepo / workspace** | Several apps in one repository sharing dependencies. |
| **ORM (Prisma)** | A library that lets code talk to the database with objects instead of raw SQL. |
| **Schema** | The description of database tables (`*.prisma` files). |
| **Push (`prisma db push`)** | Make the real database match the schema files. |
| **Seed** | A script that fills the database with demo data. |
| **JWT** | A signed token that proves who you are; stored in an httpOnly cookie here. |
| **httpOnly cookie** | A cookie JavaScript can't read — protects tokens from malicious scripts. |
| **Guard** | NestJS code that runs before a route and allows (or blocks with 401/403) the request. |
| **RBAC** | Role-Based Access Control — what you may do depends on your role (ADMIN/USER…). |
| **Module** | A self-contained feature (DB tables + API + screens + nav) you can install/remove. |
| **Pin** | A small, reversible edit modctl makes to a core file to wire a module in. |
| **Seam** | A hand-written function the generated code calls for custom logic. |
| **Mock data** | Fake data used while prototyping screens, before the real API exists. |
| **PRD** | Product Requirements Document — what the product should do, in plain words. |
| **Swagger** | Auto-generated, clickable API documentation. |
