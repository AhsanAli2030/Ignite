# Process Rules

- Pipeline (mandatory): superpowers:brainstorming → spec with module breakdown + draft Prisma models → ui-prototyping skill (app shell first, then per module) → user approves (UI Contract appended to spec) → deep design pass on API contract + database schema (think hard: endpoints, DTOs, Prisma models, relations, indexes — finalized before any backend code) → superpowers:writing-plans → implementation.
- No implementation of a UI-bearing module before its UI Contract exists in the spec.
- No TDD / per-step tests during implementation: behavior is already validated against mock data during prototyping. Optimize for speed; skip writing tests unless explicitly requested.
- **Repo layout.** `apps/{web,api}` is the **real product** — slimmed to the `/home` app + auth only. The full design showcase (dashboards, tables, forms, ERD, eCommerce, …) lives as a **standalone reference app** in `template/{web,api}` on its own ports + `template_db`. Lift patterns/components FROM the template; don't rebuild them.
- **Modules install via `modctl`, not by hand.** Vertical-slice modules (eCommerce, …) are defined by a manifest at `template/modules/<name>.config.ts` and installed into `apps/` with `bun run module:install <name>` / removed with `bun run module:remove <name>` (`module:list`, `module:doctor <name>` too). It copies the module's files + wires its pins via codemod, so the manual copy-and-wire drill is obsolete — reach for the tool. Full reference + "adding a new module" recipe: `tools/modctl/README.md`.
- Frontend foundation (in both apps): Next.js app router, shadcn `components/ui`, `data-table`, tanstack-query, zod. Backend: NestJS + Prisma. Build on this kit, never rescaffold.
- Mock seam during prototyping: fixtures + zod in `src/lib/mock/<module>/`, mock route handlers in `src/app/api/mock/<module>/`. Promotion = real NestJS endpoints replace the mock handlers; UI code does not move.

## Generating whole apps (app mode)

- **A spec in, an app out.** A complete app (DB + API + web + demo data) is generated from
  `specs/<app>/<app>.manifest.json` plus `specs/<app>/workflows/*.workflow.json`:
  `bun run app:check|app:create|app:gen|app:test <app>` (`app:data <app>`: the data part only — schema in the DB, demo data loaded, no web).
- **Docs.** The format reference is `docs/app-spec/FORMAT.md`; how the generator works and every template
  it reuses is `docs/app-spec/GENERATOR.md`; the UI's words (`frontend.text` keys) are `docs/app-spec/TEXT.md`;
  a step-by-step walkthrough of one app from spec to running code is `docs/app-spec/PROCESS.md`.
  The reference spec is `specs/shopcart/` (ShopCart). The minimal example is `specs/booking/`.
  `specs/norde/` is ShopCart's backend and workflows with its own frontend manifest (design, screens,
  menus, wording). `specs/volt/` (VOLT, a fitness studio) has its own backend and writes every screen as a **view**:
  the markup is in the manifest and compiles to the app's own code (FORMAT.md §4.9). So do
  `specs/{ember,afterglow,foundry,fluff,atlas}`: five more businesses, each with its own look and flows.
  `specs/haven/` (HAVEN, an Airbnb-class stays marketplace, :4300/:4301) builds its screens from the **kit
  elements** (`docs/app-spec/ELEMENTS.md`): 123 reusable, professional UI elements (calendar, search bar,
  filters, map, gallery, thread, chart, and the chrome blocks a header and footer are composed from …) that
  restyle with any app's design; `specs/elements/` (:4400/:4401)
  is their living gallery. Output goes to `gen-projects/<app>`.
- **Elements before markup.** In a view, use a kit element for anything interactive or data-heavy before
  hand-writing it; add a new element through `src/app/views/widgets.ts` + `runtime/web/el-<name>.tsx`
  (ELEMENTS.md, "Adding an element"), never as markup copied between apps.
- **Specs hold the what, the compiler the how.** Every byte of a spec is a token a model writes, so keep specs
  minimal (FORMAT.md §1, §4.7, §4.9):
  - chrome composed in the app's own markup from the chrome blocks (`headerBar`, `sideBar` for side navigation, `brand`,
    `navLinks`, `accountMenu`, `mobileNav`, footer blocks — never hand-rolled fixed rails or `main` offsets), which read `navbar.account`, `menus` and `footer` — `siteHeader` / `siteFooter`
    are the one-node default that looks the same in every app; a page's heading as `pageHeader`, its
    container as `layout: "wide" | "narrow"`, forms with no children (the kit draws the fields), `card`, `facts`,
    `status`, `emptyState`, `dataTable`;
  - an app's look once, in `design.elements` (per element) and `design.styles` (named classes used as `@name`) —
    never the same class string pasted on every page;
  - photos as `unsplash:<id>`, icons as lucide names; repeated workflow steps as fragments with params;
  - specs in the compact house format: `bun run app:fmt <app>`. Measure with `bun test/app/manifest-bytes.ts`.
- **Fix the source, not the output.** Fix generated-app bugs in `tools/modctl/src/app/**` or
  `tools/modctl/runtime/**` (or in the spec), then `app:gen`. Never hand-edit `[gen]` files.

## Studio websites

Studio builds two kinds of project: **App** (the app mode above) and **Website**: public, animated, frontend-only sites
(no database, no sign-in; forms send email). A website has its own pipeline and shares no runner with an app:
interview (plan mode, as an app's: a round of questions, then the plan, while the canvas plays a film of the site) → brief → one run (the design made
before Approve; every page planned at once and built as it lands, played as a build film; `docs/superpowers/specs/2026-11-22-studio-website-one-run-design.md`,
`docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md`) → preview, or from a URL and a prompt instead of the
interview: explore → brief → plan → build → preview (`docs/superpowers/specs/2026-11-04-studio-website-from-url-design.md`). The design is `docs/superpowers/specs/2026-11-03-studio-websites-design.md`;
the runners are `studio/builder/src/site/*` (see `studio/builder/README.md`), the API `studio/api/src/studio/site/*`, the
kit `studio/sitekit` (`KIT.md` is its reference). A plan lives in `site-specs/<slug>`, a site in `gen-sites/<slug>`
(git-ignored). Designs are shared through the **design library** (`studio/design-library`, git-tracked; spec
`docs/superpowers/specs/2026-11-05-studio-design-library-design.md`): an interview site's Plan reuses a saved design that rates
7/10 or more and otherwise invents one, which is saved after a clean Build. Commands: `bun run designs:list|match|calibrate|seed|import-brands|publish|remove`;
never commit its entries by hand, use `designs:publish`. Sites are real TSX written by agents through checked tools, not generated by modctl: don't route websites
through `tools/modctl`, and fix the kit in `studio/sitekit`, never in a generated site.

The kit also draws charts (`<Chart>`, 16 types from a plain table) and whole **ready-made sections** (`src/kit/blocks`, catalog in `studio/shared/src/site/blocks.ts`) that a Plan can choose with a line of JSON instead of paying a writer, behind `STUDIO_KIT_BLOCKS` (spec `docs/superpowers/specs/2026-11-06-studio-kit-blocks-design.md`). Nothing joins the kit's catalog until it passes **`bun run kit:fit`**: the gallery measured under every real look, on all four tones, on desktop and phone, with JavaScript off and motion played, and refused if the check misses a planted misfit. With `STUDIO_SITE_CHECKS=full` the Build repeats those measurements on the real site, and a block that fails goes to a writer; by default (`none`) a website is Ready the moment its last section is written, with no checks after the writers (`docs/superpowers/specs/2026-11-27-website-build-speed-and-film-design.md`). Vendor only MIT or Apache-2.0 source, into the kit, after reading it (`src/kit/charts/README.md`).

## Running the app

- First time: `bun run setup` (creates .env files, installs deps, generates Prisma client).
- `bun run dev` (repo root) runs the **main app**: web on `:3000`, API on `:3001` (Swagger at `/apis/v1/docs`), DB `app_db`.
- `bun run dev:template` runs the **standalone template**: web on `:3100`, API on `:3101`, DB `template_db`. Both app pairs can run at once (distinct ports/DBs).
- Web env var: `NEXT_PUBLIC_API_URL=http://localhost:3001` (main) / `:3101` (template) — no `/apis/v1` suffix, `apiClient` appends it.
- MySQL via Docker: `docker run --name app-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=app_db -p 3306:3306 -d mysql:8`. The template needs a second DB: `CREATE DATABASE template_db;`.
- Push schema: `bun --cwd apps/api prisma:push` (or `--cwd template/api`). Seed: `… prisma:seed`.

## Auth & RBAC

- **Prisma schema is multi-file** (Prisma 7): `apps/api/prisma/schema/` — `schema.prisma` holds the datasource/generator, and each module gets its own file (`auth.prisma`, …). `prisma.config.ts` points at the folder.
- **Model: roles-only, code-defined.** Roles live in the Prisma `enum Role` (`apps/api/prisma/schema/auth.prisma`). To add a role (e.g. `DOCTOR`), add the enum member, gate routes with `@Roles('DOCTOR', ...)`, and rebuild — access is not runtime-configurable by design. No permission tables; no per-user ownership scoping (see `docs/rbac-implementation-plan.md` for those extension seams).
- **Backend is the boundary.** Guards are global (`APP_GUARD` in `app.module.ts`): every route requires a valid access token unless marked `@Public()` (login, refresh, logout, health). `@Roles('ADMIN')` enforces role (→ 403). Get the principal with `@CurrentUser()`.
- **Session: httpOnly cookies + refresh rotation.** `POST /auth/login` sets `access_token` (~15m) + `refresh_token` (~7d, scoped to `/apis/v1/auth`); `POST /auth/refresh` rotates (revokes the old `jti` in the `RefreshToken` table, issues a new pair); `POST /auth/logout` revokes + clears; `GET /auth/me` returns the session user. Tokens are never in the response body or JS.
- **App structure.** The main `apps/web` is **only the real app**: `/home` (`app/home/`) + login, gated by `AuthProvider` + `AuthGuard`. (The `/template/*` public design showcase was extracted to `template/web`; it no longer exists in the main app.) Login and root (`/`) redirect signed-in users to `/home`. `HomeShell` renders a role-based nav: **ADMIN → the real Users table** (`components/home/users-table.tsx`, fetches the admin-only `GET /users`); everyone else → a placeholder menu (Menu 1/2/3, each `UnderConstruction`).
- **Frontend auth.** The `apiClient` sends `credentials: 'include'` and silently refreshes once on 401. `AuthProvider` establishes the session via `/auth/me`. Role gating on the client is UX only (the backend guard is authoritative); there are no admin-only *routes* today — admin content is role-adaptive at `/home`. Add an admin-only route + edge guard (`middleware.ts` reading the cookie via `jose`, using `AUTH_JWT_SECRET`) if you need one.
- **Secrets/env.** API needs `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `COOKIE_SECURE` (set `true` behind HTTPS in prod, and use `SameSite=None` when web/api are cross-site). Web keeps `AUTH_JWT_SECRET` (= the API's `JWT_ACCESS_SECRET`, server-only) reserved for a future edge middleware.
- **Seeded demo accounts** (from `prisma/seed.ts`, used by the login quick-access buttons): `admin@codecraft.dev` / `admin123` (ADMIN), `sam@codecraft.dev` / `user123` (USER).
