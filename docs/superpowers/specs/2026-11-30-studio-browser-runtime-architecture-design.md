# Studio architecture: small core, builds on Fargate, generated apps and sites run in the user's browser

## Context

You want: Studio itself on a small EC2, builds on ECS Fargate only while they run, and the **generated
application running in a WebContainer in the user's browser**, with its database as files inside that
container instead of a MySQL server. I tested each uncertain piece on this Mac; all of them work. This
plan is the final architecture, what the tests showed, and the order to build it.

On approval I (1) save this as `docs/superpowers/specs/2026-11-30-studio-browser-runtime-architecture-design.md`
and (2) start Phase 1 below (the generator's file-database target, proven on one reference app, locally).
AWS setup is Phase 3; your AWS checklist is in §8.

## 1. What the tests showed (real WebContainer in Chrome, your real generated code)

| Test | Result |
|---|---|
| Generated **website** in a WebContainer (Next 16 `--webpack`, Tailwind 4, images) | **Works**, fully styled. Cold start ~2 min (94 s of it installing packages) |
| Generated **app's web half** in a WebContainer | **Runs**; data calls fail without the API + database |
| **File database in a WebContainer**: your app's real 20-table schema on **PGlite** (Postgres compiled to WebAssembly, data in a folder) with Prisma 7 | **Works.** Schema applied in 0.1 s; relations, enums, decimals, JSON, a 25-row transaction and unique constraints all correct; queries ~20–30 ms |
| Does the data survive a restart? | **Yes**: second run opened the same folder in 95 ms and found everything |
| Converting the app's Prisma schema from MySQL to Postgres | Mechanical: 4 text substitutions for this app; client and table SQL generated with no errors |
| One behaviour difference found | Text search is case-sensitive on Postgres: `contains` found 0, `contains` + `mode: 'insensitive'` found 1. The generator must emit the insensitive mode |
| Static export of a website | Works: 15 s, 3.8 MB, renders with no errors |
| App in production mode on a server (for comparison / fallback) | web 181 MB + API 262 MB; starts in 1.4 s |

Not yet tested (first tasks of the phases that need them): the generated Nest API booting in the
WebContainer (expected to work: plain JavaScript, no native parts once MySQL is gone), and a prebuilt
package snapshot to replace the 1.5–3.5 minute in-browser install.

## 2. Architecture

```
 USER'S BROWSER
 ┌──────────────────────────────────────────────────────────────────────┐
 │ Studio UI                                                            │
 │ Preview = WebContainer (runs on this computer's CPU and memory)      │
 │    website:  Next dev server                                         │
 │    app:      Next web  +  Nest API  +  PGlite database folder        │
 │    files arrive from Studio; the data folder is saved back to Studio │
 └───────────────▲───────────────────────────────────┬──────────────────┘
        project  │ files, live changes               │ data snapshots
                 │                                   ▼
 ┌───────────────┴──────────────────────────────────────────────────────┐
 │ CORE — one small EC2 (t4g.small/medium), always on                   │
 │  Caddy → Studio web, Studio API                                      │
 │  API: sign-in, projects, queue, live events, LLM gateway (Claude key)│
 │       build dispatcher, project file + snapshot endpoints            │
 │  MySQL for Studio's own data (studio_db only)                        │
 └───────┬───────────────────────────────────────────┬──────────────────┘
  start  │ one task per build                        │ state
 ┌───────▼────────────────────────┐        ┌─────────▼──────────────────┐
 │ ECS FARGATE (Spot), 0 → N      │        │ S3                         │
 │ BUILD task: AI writers,        │        │ per project: source, built │
 │ generator, checks, screenshots │◄──────►│ app, data snapshot,        │
 │ App runs here on PGlite too:   │        │ published static site      │
 │ no database container          │        │ + package snapshot per kit │
 └────────────────────────────────┘        └────────────────────────────┘
```

| Part | Runs where | Cost |
|---|---|---|
| Studio (sign-in, projects, interviews, queue) | Small EC2, always on | ~$15–30 / month |
| Builds and changes (AI, generator, checks) | Fargate Spot task, only while running | ~$0.02–0.05 per build |
| A generated **website** while editing | User's browser (WebContainer) | $0 |
| A finished **website** | Static files (served by the core, CDN later) | ~$0 |
| A generated **app** (web + API + database) | User's browser (WebContainer + PGlite) | $0 |
| App on a device that cannot run WebContainers | Small Fargate task, same code, sleeps when idle | ~$0.02 / hour while open |
| Claude | Through the core's gateway | $2–4 per build (unchanged) |

## 3. The key change: generated apps use a file database

Today a generated app's API talks to a MySQL server. It will instead use **PGlite**: a real Postgres
engine in WebAssembly whose data is a folder (`./pgdata`). The same app then runs unchanged in three places:

| Place | Database |
|---|---|
| The user's browser (WebContainer) | PGlite folder in the container |
| A Fargate build task | PGlite folder on the task's disk (no MySQL sidecar) |
| A published, real deployment (later) | A real Postgres server (same SQL dialect, one env var) |

What changes in the generator (`tools/modctl`), kept behind an option so today's MySQL output keeps working:

| Area | Change | Where |
|---|---|---|
| Dialect option | `db: 'mysql' \| 'postgres'` on the app model / `--db` flag; Studio uses `postgres` | `tools/modctl/src/commands/app.ts`, `project.ts` |
| Schema emit | `provider`, type map (`MediumText`→`Text`, `DateTime(n)`→`Timestamp(n)`), no `@@fulltext`, `CURDATE()`→`CURRENT_DATE` | `tools/modctl/src/app/emit/prisma.ts`, `tools/modctl/runtime/api/**/*.prisma` |
| Driver | `create-prisma-adapter.ts` picks PGlite (folder from `DATABASE_DIR`) or `pg` (URL) or MariaDB | `apps/api/src/prisma/create-prisma-adapter.ts`, `prisma/seed.ts` |
| Table creation | `prisma migrate diff … --script` on the server → `schema.sql`, applied by the app at start (the Prisma schema engine is native and cannot run in a browser) | `tools/modctl/src/commands/app.ts` (`dbPushAndSeed`) |
| Search | `contains` gets `mode: 'insensitive'`; full-text falls back to it | `tools/modctl/src/app/emit/api.ts`, `runtime/api/crud.ts` |
| Raw SQL (4 places) + JSON path filter | Postgres forms (distance formula, `||`, `FOR UPDATE` is the same) | `runtime/api/crud.ts`, `values.ts`, `calls.ts` |
| DB tooling | Throwaway test databases become throwaway folders | `tools/modctl/src/app/proof-db.ts`, `db-name.ts` |

## 4. How a project lives (start, stop, resume)

**State of a project** (all small; S3 is the source of truth, versioned, pointer switched only after a
successful upload):

| Part | Size (measured) | Changes when |
|---|---|---|
| Source + spec | 0.4–2 MB | A build or change passes |
| Built app (web production build + API JavaScript) | ~6 MB | Per source version |
| Data snapshot (PGlite folder, compressed) + uploads | a few MB (39 MB raw) | The owner uses the app |
| Published static website | ~4 MB | A site build passes |
| Conversation, brief, jobs, owner | in `studio_db` | Always |

**First build** — owner approves → build task starts on Fargate → AI writes, generator runs, checks run
with the app on PGlite inside the task → live preview streams from the task → on pass the task saves
source, built app and the seeded data snapshot to S3 and exits.

**Opening the app** — browser boots a WebContainer → mounts the kit's package snapshot (browser-cached)
+ this project's built app + its data snapshot → starts the API and web → the app appears. Everything from
here runs on the owner's machine.

**Closing / idle** — every few minutes and when the tab closes, the page exports the data folder and
uploads it; the pointer moves to the new snapshot.

**Coming back next week, or on another computer** — same as opening: the latest snapshot is restored,
so records, accounts and uploads are as the owner left them.

**Asking for a change** — a build task starts with the current source *and the latest data snapshot*,
applies the change, migrates the data if the schema changed, saves new versions; the open preview
receives the changed files and reloads.

**Safety rules** — one writer per project (a second tab opens read-only); a snapshot is only accepted if
it was based on the current version (otherwise the owner chooses which to keep); Spot interruption → the
build re-queues from its checkpoint.

## 5. Things to know before committing

| Topic | Fact |
|---|---|
| **Licence** | WebContainers are free on `localhost` and for non-commercial use. A paid product needs StackBlitz's commercial licence. Get a quote before Phase 2 ships to users |
| **Start time** | Cold start is dominated by installing packages in the browser (94–206 s measured). The plan replaces that with a prebuilt package snapshot per kit version, downloaded once and cached; target is under ~20 s, to be proven in Phase 2's first task |
| **User's machine** | Chrome used ~2.7–2.9 GB in total during the tests (Chrome's own baseline not subtracted). Phones and low-memory laptops need the server fallback |
| **Sharing with clients** | A client should not wait for a WebContainer. Shared links use the published website (static) or, for apps, the server fallback / a real deployment |
| **Builds stay on servers** | They need Claude, the generator, type checks and screenshots |
| **Data lives in the browser between saves** | A crash loses at most the minutes since the last snapshot |

## 6. Security

- The Claude key exists only in the core's gateway; build tasks get a one-job token.
- Each build runs in its own Fargate micro-VM; generated code runs as an unprivileged user.
- In the browser, a project runs inside the WebContainer's sandboxed origin, separate from Studio's
  cookies; only its owner (or an admin) can fetch its files and snapshots.
- No shared database server holds user apps' data any more.

## 7. Phases

| Phase | Delivers | Proves |
|---|---|---|
| **1. File-database target** (local, starts on approval) | `--db=postgres` in the generator; PGlite adapter; schema SQL at build; search/raw-SQL/JSON fixes. Reference app `specs/booking` then `specs/shopcart` generate, seed and pass `app:test` on PGlite with **no MySQL running** | Generated apps no longer need a database server |
| **2. Browser runtime** (local) | Package snapshot per kit; Studio preview boots a WebContainer for websites and apps (web + API + PGlite); project file endpoint; data snapshot save/restore; live file updates; fallback detection | The generated app runs fully in the user's browser and resumes from saved state |
| **3. AWS core + Fargate builds** | Runner image, dispatcher (ECS RunTask), internal events/files API, LLM gateway, S3 state, Terraform; core on a small EC2 | Many people build at once; nothing heavy runs when idle |
| **4. Publish + hardening** | Static website publishing, server fallback task for apps, budgets/quotas, alarms; WebContainer licence in place | Ready for public sign-up |

Phase 1 work, concretely: add the dialect option → emit Postgres schema → adapter switch →
`schema.sql` generation and apply-at-start → fix the 6 `contains`, 4 raw-SQL and 1 JSON-path sites →
run `bun run app:create booking --db=postgres`, start it with `DATABASE_DIR=./pgdata` and MySQL stopped →
`bun run app:test booking` → repeat for `shopcart`. MySQL remains the default until both pass.

## Phase 1 results (2026-11-30, done)

`--db=pglite` is in the generator. A file-database app is made with
`bun run app:create <app> --db=pglite` (or `MODCTL_DB=pglite`); later `app:gen`/`app:data` keep the project's own database.
MySQL stays the default and is unchanged.

| Check | Result |
|---|---|
| `booking` on a file database, `app:test --fresh` | 12/12 |
| `capprobe` on a file database (full-text search, map distance, tree moves, rollups under parallel writes, schedules, audit, export) | 53/53 |
| `shopcart` (the reference app) on a file database | 37/37 |
| Chat and calls (unread counts, groups, files, reactions, calls) against a file-database API reading its own `.env` | 40/40 |
| MySQL regression: `capprobe` regenerated with the new runtime | 53/53 |
| MySQL databases created for file-database apps | none |

What it took:

| Piece | Where |
|---|---|
| Schema written for Postgres (provider, `MediumText`→`Text`, `DateTime(n)`→`Timestamp(n)`, no index prefix lengths, no `@@fulltext`, `CURRENT_DATE`) | `tools/modctl/src/app/dialect.ts` (applied to the plan, so generated files keep valid stamps) |
| Tables without a server: Prisma writes the SQL between the last-applied schema and the new one, PGlite runs it; data-losing changes refused unless accepted | `tools/modctl/src/app/pglite-db.ts`, `dbPushAndSeed` in `tools/modctl/src/commands/app.ts` |
| `DATABASE_URL="pglite:./pgdata"`; adapter chosen at run time | `apps/api/src/prisma/create-prisma-adapter.ts` |
| Case-insensitive text matching, as MySQL's collation gives | `insensitiveWhere` in `apps/api/src/prisma/prisma.service.ts` |
| One connection: a query made inside a transaction through the plain client runs on the transaction instead of deadlocking (found by the chat test) | `apps/api/src/prisma/pglite-adapter.ts` (AsyncLocalStorage scope per `$transaction`) |
| Raw SQL in Postgres form: nearest rows, subtree moves, row locks, chat unread counts; JSON path for calls | `tools/modctl/runtime/api/platform/{dialect,crud,values,chat,calls}.ts` |
| Throwaway test databases become throwaway folders | `tools/modctl/src/app/proof-db.ts`, `test-runner.ts` |

Known limits: two processes must not open the same data folder at once (the API and a schema change), so a schema
change on a running file-database app is applied with the API stopped (the build task's agent controls that order);
`modctl remove` still writes MySQL SQL.

## Phase 2 results (2026-12-01, done) — the browser runtime in Studio

`/run/<project>` ("Run in your browser" in the preview bar and the command menu) runs a file-database app or a website in
the person's browser. Measured in Chrome with Studio's own pages:

| Step | Result |
|---|---|
| First open of a kind of app: its package kit built on the server, inside WebContainers | app 10 min (web 290.8 MB + api 118.1 MB → 98.5 MB gzipped), website 2.5 min (308 MB → 69 MB gzipped); once per set of packages |
| App running after the kit exists | ~20 s (packages from cache, data restored, API + web started, first page compiled) |
| A patient signs up and books, then **Save data** | saved to Studio (PGlite dump, ~4.4 MB) |
| A **fresh** browser (no cache, no data) opens the app again | running in **10.5 s**; the patient signs in and the appointment is there |
| A generated website | running and rendered |

Gotchas found and fixed: WebContainer's own export drops files (pglite.data, Next's font metrics) → node_modules is packed
with tar inside the container; @webcontainer/snapshot runs out of memory on 290 MB → 40 MB chunks; a snapshot mounts only
into an existing folder; Next ignores an installed WASM compiler → `NEXT_TEST_WASM_DIR`; pruning type declarations made
Next reinstall @types → kept; a kit build longer than the 15-minute session → the page renews its session.

## Phase 3 results (2026-12-01, code done and tested locally; AWS not yet applied)

| Piece | Result |
|---|---|
| `STUDIO_ROLE=web|worker` (default `all`), BuildJob `workerId` / `heartbeatAt` / `cancelRequest` | a worker process claimed a real job; its events reached a stream opened on the web process; a job whose worker stopped beating was failed by the web process (~1.5 min); a cancel sent to the web process stopped the worker's runner (CANCELLED) |
| Worker scaler (`studio/api/src/studio/cloud/worker-scaler.ts`) | 0 when idle, up at once, down after 5 quiet minutes, capped; rules checked |
| `deploy/aws/` Terraform (VPC, EFS, EC2 core, ECR, ECS Fargate Spot workers, IAM, SSM secrets, budget) | `terraform validate` passes |
| `deploy/aws/Dockerfile`, `entrypoint.sh`, `push-image.sh` | written; not built on AWS yet |

Step-by-step: `docs/studio-aws-guide.md`. Not done yet: a worker's live preview during a build is not routed to the person
on AWS (they see progress and pictures; the finished project runs in their browser).

## 8. What you set up in AWS (needed at Phase 3; you can do 1–4 any time)

1. **Account safety:** MFA on the root user, an admin IAM user, Budget alarms at $10 / $50 / $100.
2. **Region:** Asia Pacific (Mumbai), `ap-south-1`.
3. **Quota request:** Service Quotas → Fargate On-Demand vCPU and Fargate Spot vCPU → 64 (new accounts start very low; approval can take a day).
4. **A domain** (~$10/year) in Route 53 or Cloudflare.
5. **Core server:** EC2 `t4g.medium`, Ubuntu 24.04 ARM, 40 GB gp3, Elastic IP; security group: 80/443 from anywhere, 22 from your IP. Installed with `deploy/setup-server.sh` + `deploy/deploy.sh` (already written).
6. **S3:** one private bucket with versioning (project state, snapshots, static sites).
7. **ECR:** one repository for the build image.
8. **ECS:** one cluster with `FARGATE` + `FARGATE_SPOT`; one task definition (4 vCPU / 8 GB, ARM64); a security group that only the core can reach; a log group with 14-day retention.
9. **IAM:** a role for the core (run/stop tasks, read/write the bucket); a minimal task role.

Steps 5–9 will be created by one Terraform folder (`deploy/aws/`) written in Phase 3, so you run one command.

## Verification

- Phase 1: with the MySQL container stopped, the `booking` and `shopcart` apps generate, seed, start and
  pass `app:test` on PGlite; the MySQL build of the same specs still passes (no regression).
- Phase 2: in Studio locally, open a built app → it runs in the browser with the server showing no
  preview processes; add a record; reload → still there; open in a second browser profile → the saved
  record appears; ask for a change → preview updates. Same for a website.
- Phase 3: five accounts build at once on AWS; five Fargate tasks run and disappear; core stays small.

## Sources

- [WebContainer API](https://developer.stackblitz.com/platform/api/webcontainer-api) · [commercial licence](https://webcontainers.io/enterprise)
- [PGlite](https://github.com/electric-sql/pglite) · [PGlite Prisma adapter](https://app.unpkg.com/pglite-prisma-adapter@0.6.1/files/README.md) · [Prisma driver adapters](https://prisma.io/docs/orm/overview/databases/database-drivers)
- [AWS Fargate pricing](https://aws.amazon.com/fargate/pricing/) · [Graviton Spot on Fargate](https://aws.amazon.com/about-aws/whats-new/2024/09/amazon-ecs-graviton-based-spot-compute-fargate) · [Fargate quotas](https://aws.amazon.com/blogs/containers/migrating-fargate-service-quotas-to-vcpu-based-quotas)
