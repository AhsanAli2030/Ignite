# How the app generator works

The app generator (`tools/modctl`, app mode) is a compiler. Its input is a spec folder: a manifest,
workflow files and optional seed files. Its output is a complete project in `gen-projects/<app>`:
database, API, web app and demo data.

The rule it is built on: **every screen comes from the manifest**. There is no hand-built login page,
dashboard or account area that every app shares. The generator reuses generic templates only (a UI
kit, an API runtime, base-project primitives), and none of them knows any app. This page lists every
one of them.

A manifest can go further and write a screen's markup itself, as a **view** (FORMAT.md §4.9). The
generator then compiles that markup into the app's own code, and the kit supplies only behaviour.

The spec format itself is in [FORMAT.md](FORMAT.md). The words the UI shows are listed in
[TEXT.md](TEXT.md). For a walkthrough of one real app (EMBER), from its spec files to the generated
code, see [PROCESS.md](PROCESS.md).

**Contents**

1. [Inputs](#1-inputs)
2. [The pipeline](#2-the-pipeline)
3. [Output](#3-output)
4. [Reused templates](#4-reused-templates)
5. [What keeps the templates generic](#5-what-keeps-the-templates-generic)
6. [The apps](#6-the-apps)

---

## 1. Inputs

| File | What it holds |
|---|---|
| `specs/<app>/<app>.manifest.json` | **`app`**: name, title, currency, locale, ports. **`backend`**: roles and role groups, row-ownership scopes, settings, and the entities (fields, relations, access per role, which fields lists, forms and the public API show). **`frontend`**: theme, `design`, brand, sign-in pages and landing pages, surfaces, navbar, footer, menus, reusable blocks, pages, flows, labels and `text`. |
| `specs/<app>/workflows/*.workflow.json` | Behaviour: state machines (states, transitions, roles, preconditions, effects, timeouts), procedures, reusable fragments, and the `checkout` and `registration` capabilities. |
| `specs/<app>/seed/users.json`, `catalog.json`, `scenarios.json` | Staff accounts, reference data, and business events replayed through the running API. |

Nothing else goes in. A spec has no JavaScript, and the generated project has no hand-written code.

## 2. The pipeline

```
specs/<app>/                                     gen-projects/<app>/
  manifest + workflows + seed                       api/  web/  (+ database)
        │                                                  ▲
        ▼                                                  │
  1 load + parse      src/app/schema.ts (zod), src/app/model.ts
  2 validate          src/app/validate.ts + the emitters' checks + src/app/text.ts + src/app/views/compile.ts
  3 emit              emitPlatform · emitAppApi · emitSeed · emitAppWeb   (src/app/emit/*)
  4 write             src/gen/writer.ts with src/app/owner.ts (banners, unchanged files skipped, stale files removed)
  5 prune             src/app/prune.ts (unused base-project web files deleted, needed ones restored)
  6 pins              src/codemod (roles, User back-relations, modules and seed into the base project)
                      src/app/prisma-client.ts (the base files' Prisma imports → the project's own client)
  7 database          prisma generate → prisma db push → seed → (app:create) replay scenarios
```

| Command | Steps |
|---|---|
| `bun run app:check <app>` | 1–3. Writes nothing; prints every problem as `file#/json/pointer: message`. |
| `bun run app:create <app>` | Copies the base project (`apps/`) into `gen-projects/<app>`, then 1–7. |
| `bun run app:gen <app> [--check] [--seed] [--keep-chassis]` | 1–7 into the existing project. `--check` reports what would change. `--keep-chassis` skips step 5. |
| `bun run app:test <app>` | The API suite against `<app>_test_db` (FORMAT.md §13). |
| `bun run app:schemas` | Rewrites the JSON Schemas (editor autocomplete, including every text key) and [TEXT.md](TEXT.md). |
| `bun run app:fmt <app> [--check]` | Rewrites the spec's JSON files in the compact house format (`src/app/fmt.ts`, FORMAT.md §1): data unchanged, a third as many lines. |

**1–2. Load and validate.** Every file is parsed against its schema, then cross-checked. The checks
cover names, paths in expressions, reachable states, links between pages, the fields each block reads,
who can see which block, checkout inputs and text overrides. Generation stops while there are errors.

**What the compiler infers, so a spec doesn't have to say it.** A spec states what an app *is*; the compiler and the
kit decide how it is drawn:
- named styles (`@name` in a class) and `design.elements` presets are expanded at compile time and merged with
  tailwind-merge (`src/app/views/tw.ts`), so the classes after a style or preset win where they clash;
- a `pageHeader` takes the page's title, a page's `layout` takes the design's container, a form with no children
  draws a field per input of its action (label, control, bounds, options and required from the action), `facts` take
  their labels from the model and format each value by its type, a `featureList` takes each field's label and icon,
  and a `status` pill or a card's status takes its workflow from the state it shows;
- a photo given as `unsplash:<id>` is sized where it is drawn (`runtime/web/image.ts`);
- a workflow fragment's params are filled in and its steps checked at each use (`src/app/model.ts`).

**3. Emit.** Each emitter returns a list of files (`EmitFile`: path + contents); nothing is written yet.

| Emitter | Produces |
|---|---|
| `emitPlatform` (`emit/platform.ts`) | The reused templates of §4.1 and §4.2, copied verbatim. |
| `emitAppApi` (`emit/api.ts`, `prisma.ts`, `steps.ts`) | The Prisma schema; the NestJS module; one controller per entity; the shop, checkout, registration, staff and profile routes; compiled workflows, procedures, triggers and timers; the registry. |
| `emitSeed` (`emit/seed.ts`) | The seed script for staff accounts and reference data. |
| `emitAppWeb` (`emit/web.ts`) | `app-gen/spec.ts` (the whole frontend as data: pages, blocks, menus, labels, text, workflows), `app-gen/icons.ts`, `app-gen/design.css` (the compiled `design`), the root layout (fonts, title template), one route file per page and flow, one layout per surface, the 404 page, and the `/login` alias. From views (`views/compile.ts`): each view page's own component and server route, each chrome surface's header, footer and layout, and the 404. |

**4. Write.** Every generated file starts with a banner that says where it comes from:

```ts
// GENERATED by codecraft — do not edit. Source: specs/shopcart — change the spec, then run app:gen.
// GENERATED by codecraft — do not edit. Source: tools/modctl/runtime/web/ui.tsx — fix it there, then run app:gen.
```

The second line is a checksum. A file edited by hand is not overwritten without `--force`. A file the
spec no longer produces (a removed page, a removed surface) is deleted, but only if its banner says it
belongs to this app. Base-project files, other apps' files and hand-made files are never deleted. A
second run on an unchanged spec writes nothing.

**5. Prune.** `app:create` copies the whole base project, but an app renders only through what it
generates and the UI kit. `pruneChassis` follows the imports of `web/src/app/**`, `web/src/app-gen/**`
and `web/src/appkit/**` (through `tsconfig` aliases and relative paths) and deletes base files outside
that closure:
- On `app:create` it deletes every such file.
- On `app:gen` it deletes only files still byte-identical to `apps/`. A changed file is kept and
  reported, along with what it imports.
- It never touches `*.d.ts`, `globals.css`, `favicon.ico`, `app/api/**`, or anything outside `web/src`.
- If a template starts importing a base file again, the file is restored from `apps/`.

It prints `chassis: pruned N · restored M · kept K`.

## 3. Output

ShopCart (`specs/shopcart`) produces 142 files:

| Where | Files | Banner |
|---|---|---|
| `api/src/shopcart/**` | 42 | app |
| `api/prisma/schema/shopcart.prisma`, seed | 2 | app |
| `web/src/app-gen/{spec.ts, icons.ts, design.css}` | 3 | app |
| `web/src/app/layout.tsx`, `not-found.tsx` (and `login/page.tsx` when sign-in lives elsewhere) | 2–3 | app |
| `web/src/app/(<surface>)/**/page.tsx` + one `layout.tsx` per surface | 47 | app |
| `web/src/appkit/**` | 24 | kit |
| `api/src/platform/**` + `platform.prisma` | 20 | kit |
| `api/prisma/schema/schema.prisma`, `api/src/prisma/client.ts` (the project's own Prisma client, §4.2) | 2 | kit |

The rest of the project is the base project, minus what step 5 removed: about 47 web files (§4.3) and
the API's auth, users and common code (§4.4).

Every route file is one line that names its page. All content is in `spec.ts`:

```tsx
export default function Page() {
  return <Suspense><PageRenderer id="admin-orders" /></Suspense>;
}
```

VOLT (`specs/volt`) writes its screens as views and produces 135 files. Its 30 view files are its own
code, in `web/src/app-gen/views/`: 26 pages, 3 surface chromes and the 404. Each route is a server
component that renders its page's view:

```tsx
export const metadata: Metadata = { title: "Schedule" };

export default async function Page({ params }: { params: Promise<Record<string, string>> }) {
  return <Suspense><ScheduleView params={await params} /></Suspense>;
}
```

## 4. Reused templates

These are the only things an app does not get from its spec. They are generic: they render whatever
the spec describes and contain no app's names, routes or wording.

### 4.1 UI kit — `tools/modctl/runtime/web/` → `web/src/appkit/`

| File | Role |
|---|---|
| `page.tsx` | `PageRenderer`, `FlowRenderer`, `NotFoundPage`: loads a page's records, lays its blocks on the 12-column grid, and maps each block type to its component. |
| `view-runtime.tsx` | Behaviour for views (FORMAT.md §4.9): page loads, lists and counts, the session, actions with the kit's dialogs, forms, wizards, links, menus, role gates and formatters. It draws no markup; the compiled views do. |
| `view-hooks.tsx` | The data side both views and elements use: list and count queries (with `live` polling), actions (`useRun`), the view context, and formatting (money, dates, plurals). Elements import it, never `view-runtime.tsx`. |
| `el-kit.tsx`, `el-*.tsx` | The 45 **kit elements** ([ELEMENTS.md](ELEMENTS.md)): `el-header` (page header), `el-nav` (the default site header and footer), `el-chrome` (the chrome blocks a header and footer are composed from: brand, links, the account control, the phone menu, the theme switch, the bell, the header bar, the side bar and the footer's pieces), `el-field` (form fields), `el-card`, `el-facts` (facts, feature list), `el-status` (status, empty state), `el-table`, `el-calendar`, `el-counter`, `el-range`, `el-combobox`, `el-toggle`, `el-search`, `el-filters`, `el-price`, `el-reviews`, `el-rating`, `el-thread`, `el-gallery`, `el-rail`, `el-map`, `el-tabs`, `el-dialog`, `el-accordion`, `el-steps`, `el-pagination`, `el-meter`, `el-countdown`, `el-avatar` and `el-chart`, with `el-kit.tsx`'s shared parts (`part()`, money and day math, tones). One flat file each, drawn from design tokens, every word through `t()`. Their contract (props, parts, variants, ARIA, keyboard) is the table in `src/app/views/widgets.ts`, which also feeds the manifest schema, the compiler's checks and ELEMENTS.md. |
| `layouts.tsx` | The surface shells, chosen by the surface's `layout` and the manifest's `design`: storefront header (classic or centred) and footer, account area (side card or tabs), back office (sidebar or top bar), role gates, notification bell, theme toggle. |
| `auth.tsx` | The `auth` page layout (centred, photo panel left or right, or full photo cover) and the sign-in / register form. |
| `blocks-marketing.tsx` | `hero`, `features`, `promo`, `testimonials`, `brandStrip`, `cta`, section headings. |
| `blocks-shop.tsx` | `banner`, `richText`, `categoryTiles`, `productGrid`, `productDetail`, `reviews`, `cart`, `payment`. |
| `blocks-account.tsx` | `welcome`, `progress`. |
| `blocks-data.tsx` | `table`, `crud`, `cards`, `record`, `related`, `form`, `kpi`, `chart`, `stats`, `queue`, `diagram`, `erd`, `staffUsers`, `workflowActions`, `timeline`, `procedureForm`, `notifications`. |
| `checkout.tsx` | The checkout flow: choose steps, review, quote, place order, pay. |
| `actions.tsx` | Which transitions and procedures a viewer may run on a row, their dialogs and confirmations. |
| `forms.tsx`, `inputs.tsx` | Entity forms and every input control (relations, enums, money, dates, lines, card). |
| `page-header.tsx` | Page titles, eyebrows, icons, breadcrumbs and header actions. |
| `ui.tsx` | Small parts: `Panel`, badges, stars, avatars, images, empty and loading states. |
| `format.ts` | Labels and formatting: states, enums, money, dates, relative times. |
| `image.ts` | Image references → URLs: `unsplash:<id>` and Unsplash URLs sized by the CDN for the place that draws them (`imageUrl`, `imageSet` for a `srcset`); every `<img>` in the kit and the compiled views goes through it. |
| `spec.ts`, `types.ts` | Reading `SPEC`, links between pages, role checks; the types of `SPEC`. |
| `text.ts`, `text-defaults.ts` | `t()` / `tn()` / `tr()`: every word above comes from here, with the defaults in `text-defaults.ts` and the manifest's `text` over them. |
| `api.ts`, `cart.ts`, `boot.tsx` | API calls, the client cart, React Query and theme boot. |
| `brand-icons.tsx` | Social and payment-network marks (trademarks, never translated). |
| `index.ts` | The kit's exports. |

**Pointing marks.** The compiler writes each node's address in the manifest (`pages/<id>/view/0/children/2`, relative to `frontend`) on its element as `data-studio`. A kit element or runtime component takes it as the `studio` prop (`ElBase.studio`) and writes it on its root element; a page block, a table column, a facet, a tab and a form field are marked where their list is written in the manifest. `studio-point.ts`, started by `studio-bridge.tsx` inside Studio's preview, reads the marks to point at a part, and the page carries the manifest's revision as `<body data-studio-rev>`. The prop is `studio`, never `mark`: the `chart` element has a `mark` of its own (`column`, `area`, `line`). A decorative effect that draws no element of its own (`pattern`, `grain`, `gradientField`, `shaderField`) takes the prop and does not show it.

**The 34 block types** (`page.tsx`):

| Group | Blocks |
|---|---|
| Storefront | `hero`, `banner`, `richText`, `categoryTiles`, `productGrid`, `productDetail`, `reviews`, `cart`, `payment`, `authForm` |
| Marketing | `features`, `promo`, `testimonials`, `brandStrip`, `cta` |
| Account | `welcome`, `progress` |
| Data | `table`, `crud`, `cards`, `record`, `related`, `form`, `kpi`, `chart`, `stats`, `queue`, `diagram`, `erd`, `staffUsers` |
| Workflow | `workflowActions`, `timeline`, `procedureForm`, `notifications` |

**From Studio's website kit (`runtime/web/site/`).** Charts, sections, motion and effects are copied from `studio/sitekit` by `bun run app:kit-sync` (`--check` reports drift), never edited here: the script follows each piece's imports and rewrites the names the two kits use differently (`text-muted` becomes `text-muted-foreground`, `bg-accent` becomes `bg-primary`, and so on), so old and new projects both work without new theme names. `kit.css` holds the four tones on the shadcn variables, `site-config.ts` stands in for a website's `site.ts`, `chart-kit.tsx` loads each chart's drawing when a page first needs it, and `el-sections.tsx`, `el-motion.tsx`, `el-effects.tsx` are the kit elements over them. `app:gen` adds the `motion` package to a project that lacks it.

### 4.2 API runtime — `tools/modctl/runtime/api/platform/` → `api/src/platform/`

| File | Role |
|---|---|
| `crud.ts` | Generic list / detail / create / update / delete for every entity: access per role, filters, search, sort, paging, summaries. |
| `workflow.ts`, `runtime.ts` | The state-machine engine: checks preconditions, runs effects, writes history, fires triggers. |
| `procedures.ts` | Named actions that are not a single state change. |
| `checkout.ts`, `payments.ts` | The checkout capability (quote, place) and the simulated payment provider. |
| `dispatch.ts`, `reads.ts` | The `dispatch` capability (FORMAT.md §5.9): nearest-first timed offers on a tick that keeps nothing in memory, positions, the quote and track reads, and the demo simulator. `reads.ts` runs named reads: rows the server works out, which a view can list (`GET /<app>/reads/<name>`). |
| `stay.ts` | The `stay` capability (FORMAT.md §5.8): quotes with nightly, weekend and custom prices, discounts, fees and taxes; one hold per night (a taken night is a 409, not a crash); block, open and price runs of nights; the public availability and the owner's calendar; the "free for these dates" search filter. |
| `registration.ts` | Self sign-up into a role, with its principal row. |
| `scope.ts` | Row ownership: a scoped role only sees and edits its own rows. |
| `notifications.ts` | In-app notifications, written in the caller's transaction. |
| `timers.ts`, `clock.ts`, `test-hooks.controller.ts` | Timeout transitions, the one source of "now", and test time control. |
| `sequence.ts` | Human-readable numbers (SC-100001). |
| `tx.ts`, `errors.ts`, `zod.ts`, `types.ts`, `registry.ts` | Transactions, business errors, field validators, the platform contract, the app registry. |
| `platform.module.ts`, `platform.prisma` | The Nest module and the platform's own tables (history, sequences, notifications). |

**Each project's own Prisma client.** `api/prisma/schema/schema.prisma` generates the client into
`api/src/generated/prisma`, and `api/src/prisma/client.ts` re-exports it. The platform, the generated
code and the base project's files all import it from there: `app:create` and `app:gen` rewrite the
base files' `@prisma/client` imports (`src/app/prisma-client.ts`). Each project therefore builds
against its own data model, and apps with different models run at the same time.

### 4.3 Base-project web files kept after pruning

These come from `apps/web` and are shared with the main app.

| Group | Files | Used for |
|---|---|---|
| shadcn/ui primitives | `components/ui/{badge, button, command, dialog, dropdown-menu, input, label, popover, select, separator, sheet, sonner, switch, table, tabs, textarea}` | Every control the kit draws. |
| Charts | `components/charts/{donut-chart, bar-list}` | `chart` blocks. |
| Diagrams | `components/workflow/workflow-diagram`, `components/erd/erd-diagram` | `diagram` and `erd` blocks. |
| Session | `components/auth/*`, `lib/services/{api-client, auth.service, auth.types}`, `lib/stores/*` | Cookies, silent refresh, the signed-in user. The API client sends an expired session to `/login`; the generator adds a `/login` redirect when the spec's sign-in page lives elsewhere. |
| Theme | `components/theme/*`, `components/theme-preset-provider`, `config/{theme-presets, fonts}`, `lib/hooks/*` | Light and dark mode and the theme preset (`design.colors` replaces the preset's palette). |
| Support | `lib/utils`, `lib/suppress-next-themes-warning`, `app/globals.css`, `app/favicon.ico`, `app/api/files/[key]/route`, `types/*.d.ts` | Class merging, base styles, uploaded files. |

Projects created before pruning existed may keep a few more: base files changed since the copy are
kept and reported, never deleted.

### 4.4 Base-project API files

`api/src/{main.ts, app.module.ts, health.controller.ts}`, `auth/` (login, refresh rotation, logout,
`/auth/me`), `users/`, `common/` (global guards, `@Roles`, `@Public`, `@CurrentUser`), `prisma/`
(the Prisma service), `uploads/`. Step 6 (pins) adds the spec's roles to the `Role` enum, back-relations
to `User`, the platform and app modules to `app.module.ts`, and the app's seed to the seed script.

## 5. What keeps the templates generic

| Guard | What it enforces |
|---|---|
| `bun tools/modctl/test/app/neutrality.ts` | No file under `tools/modctl/runtime/` mentions a spec's app name, title or brand, or a `specs/<app>` path. |
| `bun tools/modctl/test/app/text-lint.ts` | No word a person reads is a literal in the kit: JSX text, `aria-*` / `placeholder` / `title` / `alt`, toasts and confirms all go through `t()`. Every key used exists, and every key is used. |
| `bun tools/modctl/test/app/text.ts` | The text table, its plural and placeholder rules, and that TEXT.md is current. |
| `bun tools/modctl/test/app/negative.ts` | The validator catches typical mistakes: an unknown text key, a placeholder or plural form that does not fit, an unknown layout option, a checkout input the UI never sends, a staff list non-admins could open, … |
| `bun tools/modctl/test/app/banner.ts`, `removal-app.ts`, `prune.ts` | Banners, stale-file removal and pruning (§2). |
| `bun tools/modctl/test/app/views.ts`, `views-negative.ts` | The view compiler: VOLT's compiled code, determinism, recorded fingerprints, apps without views untouched; one planted mistake per rule. |
| `bun tools/modctl/test/app/data-scope.ts` | The Spec stage's check (data scope: no frontend yet) runs over every spec with its frontend stripped without the generator crashing — a crash there stops a new project at its Spec stage. |
| `bun tools/modctl/test/app/prisma-filters.ts` | What Prisma is sent for a yes/no field filtered by a list: `[true]` an equality, `[true, false]` no condition, `nin` a negation — never `in`, which Prisma refuses at run time (a 500 on every public list). |
| `bun tools/modctl/test/app/behaviour-baseline.ts` | The behaviour lints (`src/app/behaviour-lint.ts`) over every spec, Studio's builds against the hand-built apps. Fails if an app proven by its own suite is flagged, because then the lint is wrong. |
| `bun tools/modctl/test/app/plan-golden.ts` | Fingerprints every file each app's plan writes (kit copies summarised), so a generator change shows exactly which apps' own files it moves. `--update` records after an intended change. |
| `bun tools/modctl/test/app/manifest-bytes.ts` | Each manifest's size by part (backend, views, chrome, fragments, design, classes), against a recorded baseline: what elements and fragments save. |
| `bun tools/modctl/test/app/elements.keyboard.ts` | Every kit element in the gallery driven by the keyboard alone, against its keyboard map in ELEMENTS.md: the keys move, pick, open and close, opened things take focus and closed things give it back. Then every gallery page is walked with Tab: each stop shows a focus ring, is visible and is not inside `aria-hidden`. Leaves the data as it was. |
| `bun tools/modctl/test/app/elements.matrix.ts` | The element gallery regenerated in every app's design (`app:gen elements --design-from=<app>`) and photographed at desktop and phone size, with a contact sheet. Fails on console errors, sideways scrolling, missing elements, NaN or undefined text. |

**What the manifest decides on every screen:**
- **Structure:** which blocks, in which order and width (`pages`, `blocks`, `flows`).
- **Chrome:** header layout, footer tone, account menu (side card or tabs), back office menu (sidebar
  or top bar), sign-in layout (centred, photo panel left or right, full photo cover) and the demo
  accounts (`design`, page `aside`, `authForm.demo`).
- **Look:** palette, fonts, corners, shadows, spacing (`design`, compiled to `design.css`).
- **Markup** (views): a page's elements and classes, a surface's header and footer, and the 404,
  compiled into the app's own code.
- **Words:** labels of entities, fields, states and enums (`labels`); every other word (`text`,
  [TEXT.md](TEXT.md)). Precedence: a block's own property (`title`, `empty`, `addLabel`, …), then
  `text`, then the default.

**Known limits**
- The diagram components (§4.3) come from module mode and keep their own English labels. The screen
  reader text "Close" inside shadcn's dialog and sheet is English too.
- `module:install` into an app project is not supported (pruning removed what modules expect).

## 6. The apps

`specs/norde/` is ShopCart's backend, workflows and catalog with its own frontend manifest. Only the
manifest differs, and the screens differ as a result:

| | ShopCart | NORDE |
|---|---|---|
| Sign-in | Photo panel beside the form | Full photo cover, copy on the right, form on a card |
| Back office | Light sidebar; Overview · Sales · Fulfillment · Catalog · Customers · Settings | Dark top bar; Today · Orders · Catalogue · Clients · Studio |
| Dashboard | Today's orders and 30-day revenue, the order pipeline, status and payment charts, work queues | A greeting with to-dos, 7-day KPIs with change, "To pack", latest orders, "Running low", payment mix |
| Account | Side menu, tables | Tabs, cards, recomposed order and return pages |
| Words | Cart, Customers, Brands, Coupons | Bag, Clients, Makers, Offers (`labels`, `text`) |
| Look | `theme`: the violet-bloom preset, Plus Jakarta Sans, rounded corners | `design`: cream and ink, Cormorant and Jost, square corners, no shadows |

No NORDE page definition is identical to ShopCart's.

`specs/volt/` is a different business with its own backend, and its screens are views: the markup
itself is in the manifest.

| | VOLT |
|---|---|
| Domain | A fitness studio: class types, coaches, rooms, two weeks of timetabled classes, members, plans, memberships and bookings. |
| Workflows | Classes complete on a timer, which marks no-shows and closes the waitlist. The desk can cancel a class with a note, refunding everyone. Bookings join a waitlist when a class is full; a cancellation promotes the first waitlister, who gets a message. A cancellation inside 12 hours keeps the credit. Check-in opens 30 minutes before class. Memberships pause (and resume on a timer) and expire. A plan is bought with a card. |
| Sign-up | A three-step join wizard: account; about you (this step registers); plan and card (this step pays). A declined card keeps the person on the step. |
| Screens | 26 pages in three surfaces, each with its own chrome. A public site: giant type, a marquee, the week's timetable. A member area: next class, membership card, bookings, a bottom tab bar on phones. A front desk: a side rail, today's classes, rosters with check-in, management pages around embedded kit blocks. |
| Look | `design`: near-black with an electric-lime accent, Anton and Archivo, square corners, no shadows; `customCss` for the marquee and outlined type. |

Five more apps, each a different business, are written entirely in views. Each has its own backend,
workflows, seed, design, navigation and sign-in and sign-up flows:

| App | Business | Look | Sign-up | Web / API |
|---|---|---|---|---|
| EMBER (`specs/ember`) | A wood-fired restaurant: seatings, reservations, large-party requests, a host stand | Candlelit: espresso and ember orange, Instrument Serif, film grain | Reserve first: a 3-step wizard (when → who → confirm) | :3800 / :3801 |
| AFTERGLOW (`specs/afterglow`) | A live music venue: shows, ticket tiers, door check-in, refunds | Neon nightlife: glass cards, magenta and cyan glow, Unbounded | One page, with genre chips | :3900 / :3901 |
| FOUNDRY (`specs/foundry`) | Coworking: applications approved by staff, room bookings with credits | Swiss brutalist: black, white, one red, Space Grotesk and JetBrains Mono, a terminal sign-in | An "Apply" wizard | :4000 / :4001 |
| Fluff & Co. (`specs/fluff`) | A pet grooming salon: pets, a groom pipeline, report cards, stamp cards | Playful pastel neo-brutalism: Fredoka, chunky offset shadows, sticker buttons | "Join the pack": you → your pet | :4100 / :4101 |
| ATLAS (`specs/atlas`) | Small-group travel: departures, deposits and balances, passport stamps | An editorial travel magazine: paper, forest and sunset, Gloock, boarding passes | A one-page "passport application" | :4200 / :4201 |

They all run at once, each on its own Prisma client, alongside ShopCart :3300/:3301, NORDE
:3600/:3601 and VOLT :3700/:3701.

Two more apps were built with the kit elements:

| App | What it is | Web / API |
|---|---|---|
| HAVEN (`specs/haven`) | An Airbnb-class stays marketplace: guests, hosts and a trust team; search with dates, map and filters; Instant Book and Request to Book on the `stay` capability; double-blind reviews; payouts, claims, reports; 48 screens in views built from the kit elements — its four chromes from data (`siteHeader`, `siteFooter`), its page headings, cards, forms, feature lists and empty states included. Its product spec is `specs/haven/SPEC.md`; `test/app/haven.api.ts` (21 API tests) and `test/app/haven.journey.ts` (a 25-step browser journey) check it. | :4300 / :4301 |
| CodeCraft Elements (`specs/elements`) | The living style guide: every element's simple and professional tier, its states, at phone width and in dark mode, on a small backend with real data. | :4400 / :4401 |
