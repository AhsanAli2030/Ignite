# STUDIO — design spec

**Status:** draft for UI prototyping (2026-10-30). The plan is in the session plan file; this is the product spec the
prototype and the API are built against.

## 1. What it is
STUDIO turns a conversation into a running application. A person describes the software they want. A guided
**interview** fills a structured **Brief**. On approval, a **Builder** (a Claude Agent SDK session in a Docker container
per job) writes the full spec folder, the manifest, the workflows and the seed for the CodeCraft generator. It then
generates, seeds, runs and crawls the app until it is clean, and hands back a **live preview**. The compiler
(`tools/modctl`) is used, never changed.

- **Where:** `studio/{web,api,shared,builder}`, web `:3200`, API `:3201`, DB `studio_db`.
- **Who:** two roles, the chassis's `ADMIN` and `USER`. A USER owns their projects. An ADMIN also sees every project and
  Settings.

## 2. Principles
1. **A brief, not a chat log.** The conversation is a means. The product is the Brief, a document the person can read,
   edit and approve.
2. **One sharp question at a time,** with suggested answers drawn from the domain. Never a questionnaire wall.
3. **The compiler is the judge.** A build passes only when `app:check`, the seed replay and the crawl (desktop, phone,
   dark) all report 0 errors.
4. **Everything is a version.** Briefs, specs and builds are numbered and can be compared and rolled back.
5. **Editorial calm** (design §8): typographic hierarchy, warm paper, one accent. Nothing that reads as a generic AI tool.

## 3. Modules
| # | Module | Route(s) | Purpose |
|---|---|---|---|
| 0 | Shell | — | Top bar (wordmark, project switcher, theme, account), page frame, project sub-navigation (Interview · Brief · Spec · Build · Preview) |
| 1 | Projects | `/` | The editorial index of projects; "New project" asks for one line ("What are we building?") |
| 2 | Interview | `/p/[slug]` | Transcript (left) and live Brief summary with coverage (right); a composer with suggestion chips |
| 3 | Brief | `/p/[slug]/brief` | The structured Brief, editable section by section; lint results; Approve and build |
| 4 | Spec | `/p/[slug]/spec` | The generated spec folder as a reading view: tree, rendered markdown and Mermaid, version diff |
| 5 | Build | `/p/[slug]/build`, `/p/[slug]/build/[job]` | Build history; the live job: phase timeline, gates, events, screenshots, cost |
| 6 | Preview | `/p/[slug]/preview` | The running app in a device frame (desktop / phone, light / dark), demo logins, change request, versions |
| 7 | Settings | `/settings` | Admin: API key status, limits, concurrency, builder image, running containers |
| — | Auth | `/login` | The chassis sign-in, restyled |

### 3.1 Projects
- **List rows:** name (serif), one-line purpose, status chip, coverage, last build (state, when), preview thumbnail.
  Sorted by updated.
- **Statuses:** `DRAFTING` (interview), `READY` (Brief approved), `BUILDING`, `LIVE` (preview up), `FAILED`, `ARCHIVED`.
- **Empty state:** one large serif prompt and an input, "What are we building?". Pressing Enter creates the project and
  opens the interview with that line as the first answer.

### 3.2 Interview
- **Transcript:**
  - set like an interview document, not chat bubbles;
  - STUDIO's questions are in the serif, the person's answers in the sans, separated by hairline rules;
  - each question carries a small dimension label ("Roles", "Records" …).
- **Composer:** a multi-line input with 2–4 **suggestion chips** under the current question. Clicking a chip answers
  with it. "Skip" and "Decide for me" are always available.
- **Live Brief (right column, sticky):** numbered sections that fill in as the interview goes, each with a coverage tick.
  A total coverage meter, and the next weakest dimension.
- **Streaming:** the question text streams in. Brief updates animate in place (a 150 ms highlight).
- **Done:** at ≥ 85 % coverage with no blocking lint, a banner offers "Review the brief".

### 3.3 Brief
- **Sections:** Overview, Roles, Records, Lifecycles, Rules, Screens, Notifications, Reports, Design, Demo data.
- **Editing:**
  - inline per section: records show fields as rows (name, type, required, notes); lifecycles show states and moves
    with a small state diagram;
  - the Design section shows a palette swatch, a type sample and a density choice.
- **Lint panel:** blocking items (e.g. "Lifecycle *Visit* has no record") and advisory items. Approve is disabled while
  anything is blocking.
- **Approve and build:** freezes the Brief version, creates a BuildJob and goes to Build.

### 3.4 Spec
- A tree of the spec folder: `README`, `SPEC`, `modules/*`, `data-model`, `access`, `flows`, `design`, `elements`,
  the manifest and workflows.
- **Reading view:** rendered markdown, Mermaid diagrams, JSON with folding.
- A version picker with a diff against the previous version. Download as a zip.

### 3.5 Build
- **History:** job number, Brief version, status, duration, cost, gates.
- **Live job:**
  - **Phase timeline:** Queued → Writing spec → Writing manifest → Checking → Seeding → Starting → Crawling (desktop,
    phone, dark) → Visual review → Done;
  - **Gates:** check (errors/warnings), seed (steps replayed), crawl ×3 (visits/errors);
  - an **event stream** (readable lines, not raw logs);
  - **screenshots** arriving as a grid;
  - **meters:** turns, cost, elapsed.
- **Actions:** Cancel (running), Retry (failed), Open preview (passed).

### 3.6 Preview — the workspace
_Rewritten 2026-11-03; the full design is `2026-11-03-studio-workspace-design.md`._
- **A full-screen workspace** (`/p/[slug]/preview`, its own `(workspace)` route group: no project header). The running
  app is on the left and a chat with Studio on the right, with a resizable split; on small screens the two are tabs.
- **One slim bar:** back to the project, its stages, Versions (any change can be put back), the device, Reload, the
  page (an address bar that follows clicks inside the app), Follow, demo sign-ins, "Open in new tab", and "Wake".
- **The preview link:** each generated app renders `StudioBridge` (`tools/modctl/runtime/web/studio-bridge.tsx`).
  Inside Studio's frame it reports the open page and goes where Studio asks, without a reload.
- **Changes are agentic.** One Sonnet 5.5 session at medium effort makes the change with typed tools (`pages-run.ts`
  change mode). It is given the conversation so far and the page the person is on. It streams its reasoning, its words
  and each step. The app is regenerated as each part passes the checker, so the preview, following the agent, opens
  the page being edited and refreshes as the change lands. Data-model changes still go to the Spec page.
- **Each change is a card:** its title, the pages it touched, Compare (before/after pictures), Undo, and time · cost.

### 3.7 Settings (ADMIN)
- **API key:** present or missing, never shown.
- **Limits:** turns, cost (USD), wall-clock (minutes) and gate rounds per job.
- **Concurrency.** The builder image tag and when it was built.
- **Running containers:** project, ports, uptime, with Stop.

## 4. The Brief (shared zod schema, `studio/shared/brief.ts`)
```ts
Brief = {
  app: { name, slug, oneLiner, audience, locale, currency, timezone },
  roles: [{ key, label, description, staff: boolean, landsOn? }],
  records: [{ key, label, description, fields: [{ key, label, type: 'text'|'longText'|'number'|'money'|'date'|'datetime'|'boolean'|'enum'|'email'|'phone'|'url'|'image'|'relation', required, options?, relation?: { to, many }, notes? }], ownedBy?: roleKey }],
  lifecycles: [{ record, states: [{ key, label, final? }], moves: [{ key, label, from: [], to, roles: [], needsNote?, guard? }] }],
  rules: [{ text, kind: 'validation'|'permission'|'computation'|'automation' }],
  screens: [{ key, title, roles: [], purpose, kind: 'dashboard'|'list'|'record'|'board'|'calendar'|'form'|'public' }],
  notifications: [{ when, to }],
  reports: [{ title, measures, roles: [] }],
  design: { direction, palette: { canvas, ink, accent }, typeface: { heading, body }, density: 'compact'|'comfortable', corners: 'sharp'|'rounded'|'pill', darkMode: boolean },
  demo: { personas: [{ name, role, story }], volume: 'small'|'medium'|'large' },
  openQuestions: [string],
}
```

### 4.1 Coverage (deterministic, `studio/shared/coverage.ts`)
Ten dimensions with weights:

| Dimension | Weight | Full when |
|---|---|---|
| Purpose | 8 | name, one-liner, audience |
| Roles | 12 | ≥ 2 roles, each described |
| Records | 16 | ≥ 3 records, each with ≥ 3 fields |
| Lifecycles | 12 | every record with a status has states and moves |
| Rules | 10 | ≥ 3 rules |
| Screens | 12 | every role has a landing screen; every record has a list or record screen |
| Notifications | 6 | ≥ 1 |
| Reports | 6 | ≥ 1 for a staff role |
| Design | 10 | direction, palette, typeface |
| Demo data | 8 | ≥ 2 personas |

### 4.2 Lint (deterministic, `studio/shared/lint.ts`)
**Blocking:**
- a lifecycle names an unknown record;
- a move names an unknown role or state;
- a relation targets an unknown record;
- a screen names an unknown role;
- duplicate keys.

**Advisory:**
- a record with no screen;
- a role with no screen;
- no final state.

## 5. Data model (draft Prisma, `studio_db`)
```prisma
model Project   { id String @id @default(cuid()) slug String @unique name String oneLiner String? status ProjectStatus @default(DRAFTING)
                  ownerId String owner User @relation(fields:[ownerId], references:[id]) createdAt DateTime @default(now()) updatedAt DateTime @updatedAt
                  messages Message[] briefs Brief[] jobs BuildJob[] @@index([ownerId, updatedAt]) }
model Message   { id String @id @default(cuid()) projectId String project Project @relation(fields:[projectId], references:[id], onDelete: Cascade)
                  role MessageRole content Json dimension String? createdAt DateTime @default(now()) @@index([projectId, createdAt]) }
model Brief     { id String @id @default(cuid()) projectId String project Project @relation(fields:[projectId], references:[id], onDelete: Cascade)
                  version Int data Json coverage Int approvedAt DateTime? createdAt DateTime @default(now()) @@unique([projectId, version]) }
model BuildJob  { id String @id @default(cuid()) number Int projectId String project Project @relation(fields:[projectId], references:[id], onDelete: Cascade)
                  briefVersion Int status JobStatus @default(QUEUED) phase String @default("queued") sessionId String? containerId String?
                  webPort Int? apiPort Int? costUsd Decimal @default(0) @db.Decimal(10,4) turns Int @default(0) error String? @db.Text
                  startedAt DateTime? endedAt DateTime? createdAt DateTime @default(now())
                  events JobEvent[] artifacts Artifact[] @@unique([projectId, number]) @@index([status, createdAt]) }
model JobEvent  { id String @id @default(cuid()) jobId String job BuildJob @relation(fields:[jobId], references:[id], onDelete: Cascade)
                  seq Int type String data Json at DateTime @default(now()) @@unique([jobId, seq]) }
model Artifact  { id String @id @default(cuid()) jobId String job BuildJob @relation(fields:[jobId], references:[id], onDelete: Cascade)
                  kind ArtifactKind path String label String? createdAt DateTime @default(now()) @@index([jobId, kind]) }
enum ProjectStatus { DRAFTING READY BUILDING LIVE FAILED ARCHIVED }
enum MessageRole   { STUDIO PERSON SYSTEM }
enum JobStatus     { QUEUED RUNNING PASSED FAILED CANCELLED }
enum ArtifactKind  { SPEC_DOC MANIFEST WORKFLOW SEED SCREENSHOT ZIP }
```

## 6. Events (shared, `studio/shared/events.ts`)
The Builder writes NDJSON to stdout; the API stores each line as a `JobEvent` and relays it over SSE.

| type | data |
|---|---|
| `phase` | `{ phase, label }` |
| `note` | `{ text }`, a readable line ("Wrote 6 workflow files") |
| `file` | `{ path, kind, bytes }` |
| `gate` | `{ gate: 'check'|'seed'|'crawl-desktop'|'crawl-mobile'|'crawl-dark', ok, errors, warnings, detail? }` |
| `screenshot` | `{ path, page, mode }` |
| `usage` | `{ turns, costUsd }` |
| `done` | `{ ok, summary, webPort?, apiPort?, gaps: [string] }` |
| `error` | `{ message, phase }` |

The interview stream (SSE) carries `question.delta`, `question.done {dimension, suggestions}`, `brief.patch {path, value}`,
`coverage {total, byDimension}` and `error`.

## 7. API (sketch; finalised in the design pass after UI approval)
- **Projects:** `GET/POST /projects`, `GET/PATCH /projects/:slug`.
- **Interview and Brief:**
  - `GET /projects/:slug/messages`;
  - `POST /projects/:slug/messages` (SSE response);
  - `GET /projects/:slug/brief?version=`, `PATCH /projects/:slug/brief`;
  - `POST /projects/:slug/brief/approve`.
- **Jobs:**
  - `GET /projects/:slug/jobs`, `GET /jobs/:id`;
  - `GET /jobs/:id/events` (SSE, resumable with `Last-Event-ID` = seq);
  - `POST /jobs/:id/cancel`, `POST /jobs/:id/retry`.
- **Files and preview:**
  - `GET /jobs/:id/files?path=`, `GET /jobs/:id/zip?what=spec|project`;
  - `POST /projects/:slug/preview/wake`.
- **Admin:** `GET /admin/settings`, `PATCH /admin/settings`, `GET /admin/containers`, `POST /admin/containers/:id/stop`.

## 8. Design language: "Editorial studio"
| Token | Light | Dark |
|---|---|---|
| canvas (paper) | `#F7F4EE` | `#141311` |
| surface | `#FFFDF9` | `#1B1A17` |
| ink | `#1A1814` | `#EDE8DF` |
| muted | `#6B655C` | `#A39C90` |
| rule | `#E3DDD2` | `#2C2A26` |
| accent (oxblood) | `#7A2E2E` | `#D08A7E` |
| ok / warn / bad | `#2F5D3A` / `#8A5A12` / `#9B2C2C` | `#8DBF96` / `#D9A955` / `#E08A8A` |

- **Type:**
  - Newsreader (display serif): page titles, questions, project names;
  - Geist: UI and body text;
  - Geist Mono: IDs, ports, paths, numbers in meters.
- **Scale:** 13 / 14 / 16 / 20 / 28 / 40 / 56.
- **Layout:**
  - a 12-column grid with generous margins (max 1200 px);
  - hairline rules instead of boxes where possible;
  - cards only for discrete objects (a project, a gate, a screenshot);
  - radius 6 px for controls, 10 px for cards.
- **Motion:** 150–200 ms opacity and translate only, and `prefers-reduced-motion` is respected.
- **Never:** gradients, glows, sparkle or robot icons, purple, "AI" badges, chat bubbles, emoji, or centred hero blobs.
- **One exception, on websites:** the agent avatar (`components/studio/avatar`), a small drawn figure, not a robot, that acts out what the agents are doing. Its loops may run past 200 ms; they use transforms only and hold a still pose under reduced motion.
- **A second exception, the app Build stage (2026-11-21):** the Build theater (`components/studio/theater`,
  `docs/superpowers/specs/2026-11-21-studio-build-theater-design.md`) draws the app as it is built on one canvas. On that
  stage only, things are drawn (strokes, 400–900 ms), typed (a stepped reveal), filled, counted (≤800 ms), washed in the
  app's own colours (one clip-path sweep), and flown to by the camera (600–1800 ms); the stage's accent becomes the app's
  primary once its look is set. Transforms, opacity, stroke and clip-path only — no glows, gradients or sparkles; reduced
  motion shows every end state at once and the camera cuts. The interview's build card counts its numbers up and the home
  composer types example ideas, under the same rules. Nothing else in Studio moves this way.
- **States:** every list has a designed empty state; every async view has a skeleton that matches its layout; every
  error has a sentence and a next step.
- **A11y:** AA contrast, visible focus (a 2 px accent ring with an offset), full keyboard paths. Composer: Enter sends,
  Shift+Enter adds a new line, and chips are reachable with arrow keys.

## 9. Open questions
1. Should a person be able to start from an existing site or repo (the explore flow used for TIDEMARK), or from the
   interview only, for now?
2. Is there billing or a per-user cost cap, or only the global limits in Settings?
3. Should projects be shareable with teammates (read-only links to a preview)?

## 10. UI Contract
UI approved: 2026-10-30 (the user asked for everything to run for real).

| Screen | Route | Key components |
|---|---|---|
| Sign in | `/login` | brief specimen, form, demo accounts |
| Projects | `/` | composer, filters, `AppThumb`, project rows |
| Interview | `/p/[slug]` | transcript, suggestion chips, composer, `BriefOutline` |
| Brief | `/p/[slug]/brief` | contents, section views/editors, versions, lint, approve |
| Spec | `/p/[slug]/spec` | file tree, `MarkdownView` + Mermaid, `JsonView` |
| Builds | `/p/[slug]/build` | history table, running banner |
| Build | `/p/[slug]/build/[job]` | phase timeline, gates, usage, shots, result |
| Preview | `/p/[slug]/preview` | device frame, health probe, demo logins, versions |
| Settings | `/settings` | key status, limits, concurrency, image, previews |

**Data contracts.** The response shapes are the zod schemas in `studio/web/src/lib/mock/studio/schemas.ts` (`Project`, `Message`,
`BriefVersion` + `detail`/`lint`/`versions`, `Job`, `SpecNode`, `Settings`, `Container`). Streams use the event types in `studio/shared/src/events.ts`. The
endpoints are §7, under `/apis/v1/studio`, cookie-authenticated (the chassis guards). A USER sees their own projects; an ADMIN sees all of them, plus `/admin/*`.

## 11. The real build pipeline
The runner is a **local process** for now. The Docker VM on the development machine has 2 CPUs and 2 GB, too small for a build; a Docker runner goes behind
the same interface later.

1. **Approve.** `POST /projects/:slug/brief/approve` freezes the brief and creates a `BuildJob` (`QUEUED`) with assigned ports (pool `5100–5998`, even = web,
   odd = API). A slug that collides with an existing hand-made spec gets a `-studio` suffix.
2. **Worker** (in the API, concurrency from Settings, default 1). It takes the oldest `QUEUED` job and marks it `RUNNING`.
3. **Builder.** The worker spawns:
   `bun studio/builder/src/builder.ts --job <id> --slug <slug> --brief <jobDir>/brief.json --web-port <n> --api-port <n> [--resume <session> --feedback <file>]`,
   with cwd = `CodeCraftStarter/`, env `ANTHROPIC_API_KEY`, and the limits.
   - The builder runs a Claude Agent SDK session (`claude-opus-5-5`). Its system prompt is `studio/builder/prompt/` (pipeline, house format, gotchas, design
     rubric). The repo's CLAUDE.md is not loaded.
   - **Tools:** Read, Write, Edit, Glob, Grep, Bash.
   - **Writes** are allowed only under `specs/<slug>/`.
   - **Bash** is allowed only for `bun run app:fmt|app:check|app:create|app:gen <slug> …` and read-only `ls`/`cat`/`grep`/`head`/`sed -n`.
   - It writes the spec docs, the manifest, workflows and seed. It loops on `app:check` (0 errors), then `app:create <slug>` (or `app:gen <slug> --seed` when
     it already exists) until the seed replays.
   - **Stdout:** NDJSON — `JobEvent`s plus `{ "type": "session", "id": … }`. **Exit codes:** 0 when its gates pass, 2 when it gave up (limits), 1 on crash.
4. **Start.** The worker starts `bun --cwd gen-projects/<slug> dev` (the preview manager owns the process), waits for the web and API to answer, then emits
   `phase start`.
5. **Crawl.** The worker runs `bun tools/modctl/test/app/crawl.ts <slug> [--mobile|--dark] --shots` three times, one after another, and turns each summary
   line into a `gate` event.
   - On a failure, while rounds are left: stop the preview, resume the builder with the crawl output as feedback (it fixes the spec and runs
     `app:gen <slug> --seed`), then go back to 4.
6. **Review.** One resumed builder round reads the desktop and phone screenshots against the design rubric and polishes the spec. Then `app:gen` again,
   restart, and a final desktop crawl.
7. **Done.** `done { ok, summary, webPort, apiPort, gaps }`. The preview keeps running; it stops after 30 idle minutes, and **Wake** restarts it.

The **Interviewer** is the Messages API (`claude-opus-5-5`, adaptive thinking, effort `medium`, streamed, with `fallbacks: "default"` under beta
`server-side-fallback-2026-07-01`):
- **Tools:** `update_brief { patches: [{ path, value_json }] }` and `ask { dimension, suggestions[] }`, both `strict`.
- **Each turn** is a fresh request: a cached system prompt, the brief JSON with coverage and lint, the transcript, and the new answer.
- **Output:** it patches the brief, writes the next question as text (streamed as `question.delta`), then calls `ask`.
