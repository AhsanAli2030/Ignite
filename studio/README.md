# Studio

Studio turns a conversation into a **running app** or a **public website**. A person describes what they want, Studio interviews them, writes a Brief, they approve it, and AI agents plus deterministic generators build it. You watch it happen live.

| | App generator | Website generator |
|---|---|---|
| Output | A full app: database, API, web, demo data (`gen-projects/<slug>`) | A public, animated, frontend-only site (`gen-sites/<slug>`) |
| Project tabs | Interview · Brief · **Build** · History · Preview · Usage | Interview (or Explore) · Brief · **Plan** · Build · Preview · Usage |
| Engine | `tools/modctl` app mode (`app:check`, `app:gen`, …) | `studio/sitekit` (a React kit), no database |

## 1. Run it

Prerequisites: [bun](https://bun.sh), Docker (MySQL), Claude access.

```bash
bun run setup:studio           # copies .env files (never overwrites), installs, generates Prisma
bun --cwd studio/api prisma:push && bun --cwd studio/api prisma:seed   # after creating the studio_db database
bun run dev:studio             # Studio web :3200 + Studio API :3201 (Swagger: :3201/apis/v1/docs)
```

- **Database:** `studio_db` on MySQL (`studio/api/.env` → `DATABASE_URL`). Schema: `studio/api/prisma/schema/*.prisma`; push with `bun --cwd studio/api prisma:push`, seed with `prisma:seed`.
- **Sign in:** `admin@studio.dev` / `admin123` (seeded by `studio/api/prisma/seed.ts`).
- **API env keys** (`studio/api/.env.example`): `DATABASE_URL`, `PORT`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `COOKIE_SECURE`, `STUDIO_CLAUDE_AUTH`, `ANTHROPIC_API_KEY`, `STUDIO_WEB_URL`. The web needs `NEXT_PUBLIC_API_URL=http://localhost:3201`.
- **Claude access:** `STUDIO_CLAUDE_AUTH=subscription` uses the logged-in Claude plan (costs shown are API-equivalent estimates); `api-key` uses `ANTHROPIC_API_KEY`.

## 2. The big picture

```
Studio web (Next.js :3200)  ──HTTP + live events──▶  Studio API (NestJS :3201, DB studio_db)
  tabs: Interview/Brief/Build/                         projects · briefs · jobs · settings · preview
        History/Preview/Usage                                          │ worker (jobs.service / worker.service)
                                                                       ▼ spawns, one process per job
                                                       studio/builder runners (bun + Claude Agent SDK)
                                                         spec-run · pages-run · sitemap · site/*
                                                                       │ writes
            studio-data/jobs/<id>/   specs/<slug>   gen-projects/<slug>   site-specs/<slug>   gen-sites/<slug>
```

Everything long-running is a **job** (table `BuildJob`). Kinds: `SPEC` (data side of an app), `BUILD` (pages + generate + start), `CHANGE` (an edit from the Preview), `LOOK` (the look and demo data prepared for a Brief), `EXPLORE` (read a site from a URL). The worker runs jobs, streams their events to the page, and records cost.

Folders: `studio/web` (UI) · `studio/api` (API, worker) · `studio/builder` (runners and agent prompts) · `studio/shared` (types, Brief, skeleton generators, coverage) · `studio/sitekit` (website kit) · `studio/design-library` (saved designs).

## 3. The app generator, step by step

### 3.1 Interview
- **Create:** `POST /studio/projects` with one description (8–12,000 characters). A Sonnet call names the project (`studio/builder/src/namer.ts`, falling back to a name from the text); the slug is unique across the database and `specs/`, `gen-projects/`, `site-specs/`, `gen-sites/`. Brief v1 is created at once and the interview starts in the background.
- **Ask first, then plan** (plan mode, like Claude Code; design `docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md`). The interviewer is `studio/builder/src/interviewer.ts` (Sonnet 5.5, run by `studio/api/src/studio/interview.service.ts`; prompt `studio/builder/prompt/interviewer.md`), one run per step:
  1. **Read** (mode `open`): a 2–4 line read-back typed in as it is written, then only the understanding (`update_brief`: name, one-liner in Studio's words, audience and industry, the modules and roles the description makes clear), then **round 1** (`ask_batch`, at most 4 questions). A description that settles everything gets no questions: the whole Brief and `finish`.
  2. **Round 1's answers** (mode `answers`): the whole plan in film order, then `finish`, or one short **follow-up** round (at most 4, only what the answers opened, never a repeat).
  3. **The follow-up's answers:** always `finish` (`MAX_ROUNDS = 2`; there is no third round).
- **What is asked:** sign-in and accounts, the look and the brand, roles and what each may do, workflows and rules; never the demo data. Each question has Studio's pick already chosen. `ask_batch` is sent back until the name and the one-liner are written; `finish` is refused while coverage is under 85, anything blocks, the skeleton has problems, the one-liner is still the raw request, or a role has no way in, and "Studio decided" must name the way in when it was neither said nor asked.
- **On screen:** one card per round with a tab per question (2–4 answers, Studio's pick preselected, an "Other" box) and a Review tab with a note; **Let Studio decide**, **Next**, **Send answers**. A blank answer keeps Studio's pick. Questions slide in one by one as they are written; on Send each answer flies to the canvas piece it is about. A sticky **stepper** (`thread/plan-steps.tsx`) sits at the top of the chat: Reading your idea · Questions (n) · Writing the plan · Follow-up (n, only when asked) · Ready to build.
- **Routes:** answers go to `POST :slug/answers` (the latest round's `questionsId`); `POST :slug/interview/retry` re-reads a `stalled` or `legacy` interview. **States:** `reading`, `asking`, `working`, `done`, `stalled` (a failed read: its reason and **Try again**), `legacy` (an interview from before plan mode: **Finish the brief**). Approve is refused while asking.
- **The end:** the approval card in the chat (title "The brief is ready to build"): what will be built, Studio's summary, what Studio decided (at most 6 lines), and what is ready for the build (data model, workflows, look, demo data). It opens when the Brief is buildable (coverage ≥ **85%**, `APPROVE_AT`, nothing blocking) and the interview is `done` or `legacy`. After that, words in the chat are **change requests**: an edit run, then Studio's reply.
- **Websites** interview the same way since 2026-11-26 (4.1). The home composer types example ideas into its empty box and offers three starter cards.

### 3.2 Brief — and the look, prepared before you approve
The Brief is the contract (`studio/shared/src/brief.ts`): roles, records, lifecycles, rules, screens, components, notifications, reports, design, demo data. Coverage is scored over 11 weighted sections (purpose, roles, records, lifecycles, rules, screens, components, notifications, reports, design, demo) and recomputed on every read. Editing an approved Brief saves a new version; older versions are read-only. A Brief with `skeleton: 1` also carries a compact skeleton, from which two **deterministic generators** (`studio/shared/src/skeleton/*`) compile the real data model and workflows in under a second, with a checker.

Once the Brief is buildable (in practice after the run that writes the whole plan, not when round 1 is shown), a background **LOOK job** (`jobs.prepareLook`, run by `spec-run --mode prelook`; asked for once per read) prepares, without touching `specs/`, `gen-projects/` or a database:
- **The look:** the design library judge rates saved designs; **7/10 or more** is reused (of those within a point of the best, the one worn least lately; with Settings' **Use saved looks only**, whatever they scored) and a tailor makes it the business's own: it keeps the finish and draws the layout, colours, type, idea and style names for this app; otherwise a new look is designed. The direction it follows is drawn for fit first (`design-seed.ts` `traitsOf`: field work, a back office, a marketplace, bookings, a community, a personal tool drop the frames, first screens, lists … that don't suit them), then away from the last apps' picks. It is not drawn during the interview (no swatches); the approval card says "Look ready" or "Being designed".
- **Demo data:** the Brief's own people and named records are used as they are; the seed generator's word lists (`tools/modctl/src/app/autoseed-lists.ts`) fill everything else. **No AI** is used for demo rows.
- **The data check:** `app:check --scope=data` on the job's own copy of the spec; its verdict is kept in the rows (`demo.seed.checked`) when they were made for the same data model ("· checked" on the card).

At **Approve** a LOOK made for another look key (`lookKey`) is stopped and none is queued: the Spec designs the look itself. A LOOK whose look still fits is followed (the worker lends it a slot), even when the data changed; the Spec remakes rows made for another data model in seconds.

### 3.3 Brief view and Build tab — the film, then one run from Approve to a running app
**Brief view (apps):** the canvas fills the panel; the Brief document is a non-modal **drawer** over it (`views/brief-drawer.tsx`, closed by default, `?sheet=brief`; the toggle, ⌘K "Read the brief", canvas presses and "Open" in the chat open it). While Studio works, the canvas plays the **interview film** (`lib/studio/brief/film.ts`, `stage.ts`) in plain words: the app (its name typed in, the one-liner, the audience chips, "Today" and "With <name>"), its modules, its roles (how they get in, where they start, what they do), then the workflows in **module lanes**, each state machine walked by a token. The intro, modules and roles play while round 1 is asked; the workflows play once the answers write the plan. On desktop the character performs it. The data model, the look, the demo data and the site map are prepared, never drawn, before Approve. The foot jumps to a scene, **Skip**s, or **Play the film again**.

Approving a skeleton Brief starts **two jobs at once**, shown as one page:
1. **SPEC** (`studio/builder/src/spec-run.ts --through`): data model and workflows (≈0.5 s) → look from the Brief (or from the LOOK it follows) → the database created and the demo rows loaded (`app:data`, told as `spec.db` creating → pushed → loaded → ready) → **site map**: a frame of every page, area and menu, then up to **10 mappers** (`sitemap.ts`) describe each designed page section by section, naming the kit elements a section is built with (`uses`, at most 4, checked against the elements this app can use: a booking business's `slotPicker`, a queue's `board`, a ticket's `thread`; the mappers and the screens agent get an element digest by job and the industry's notes, and a Brief screen of kind board or calendar is planned as a custom page built with that element); each page's writer builds those sections with exactly those elements. The frame's mechanical problems (a required field missing from a form, a filter named like a facet or a reserved word, a relation filter, an invalid `publicKey`, a component the Brief doesn't have, account-menu repeats, page words over their limit) are repaired in code (`screens-repair.ts`, logged `screens-repair:`), so the frame usually passes on its first try; once it passes, the screens agent's run ends there and mapping starts at once. (Writing rules down and proving them against the API is off: it cost tokens and minutes and only listed what wasn't proven; `STUDIO_PROVE=on` brings it back.)
2. **BUILD** (`studio/builder/src/pages-run.ts --follow`, started by the worker, `startCompanion`): a **header/footer writer per area**, then up to **12 page writers** (Opus) — each page starts the moment its map lands. Routine pages (inbox, chat, settings, staff lists/forms/records) come from **recipes** (`recipes.ts`) with no model. Every page is checked at once; failures go to a **fixer**, then a fresh rewrite, then a simpler working page.
3. **Handover:** the SPEC writes `data.ready` (the data model, workflows and demo data are final and loaded into the app's database: it always loads them, even when findings are only listed), `sitemap.done` and `spec.end` into its job folder. The BUILD takes the data in at **`data.ready`** (a 1 s watcher), usually seconds after Approve and while pages are being written, and **starts the app live**.
4. **The app, page by page** (`pages-run.ts` live rounds, `live-gen.ts`): the BUILD keeps its own copy of the spec (`<jobDir>/live`). Every 1.5 s at most, the app as it can be shown now is planned in process (`Checker.plan`: each page, header and shared view as it is when clean, else its last clean version, else a stub or the area's plain fallback header, so nothing being fixed blocks it). The first round is `app:gen --spec=<live copy>` (prune, packages, pins; the worker then starts `bun --cwd gen-projects/<slug> dev`). After that, a round that changes only the app's own web code (`web/src` outside the kit) is **written in process in 0.1–0.8 s**; anything else goes through `app:gen` again. `prisma generate`/`db push` are skipped while the schema hash in `api/prisma/.schema-hash` is unchanged.
   - **Screenshots:** each page is photographed two at a time, a second after its current version lands (signed in as a demo account whose role may open it; a picture still showing "This page is being written." is retaken). A record page (`/x/[id]`) is shot at the first matching link a list page showed the same account. The card then shows the picture and **Live · open ↗** (the worker sends `build.app {webUrl}` once the app answers).
   - **Compile check, warm:** once the app answers, `tsc --watch` runs on the web code (`web/.studio-check.tsconfig.json`: src/ and next-env.d.ts, not `.next` route types). A page whose generated code doesn't compile goes to a fixer **while the build is still writing** (once; refused again, its simpler working version). The API is compiled in the background whenever `app:gen` changed it. The watcher is killed when the build exits.
5. **Check & launch:** when the last page lands, one in-process `planApp` of `specs/<slug>` is the check (`app:check`'s own), the diff and the write (usually the last 1–3 files; `app:gen` or `app:create` only when something outside the web code changed). The compile verdict is the watcher's pass after that write, the last photos are taken beside it (the launch waits for them at most 3 s past the verdict), and the worker finds the app already running. **Measured: 4.7 s** (was 61 s); a continued build 5.3 s.

The Build tab is the **Build theater** (`components/studio/theater/*`, logic in `lib/studio/theater/*`; design `docs/superpowers/specs/2026-11-21-studio-build-theater-design.md`): one canvas (React Flow as world and camera) on which the app is drawn as it is built. It is the **build film**, the interview film's sequel, played strictly in order: **Workflows** (done from the start, "From your interview": the film drew them) → **Database** ("Database is being created…": the tables draw in and link up, gated on the real `spec.db creating` and held until `pushed`) → **Demo data** (rows type in and the people appear, held until `loaded`) → **Look** (swatches drop in, a sample page is washed in the app's colours, and the stage takes the app's accent) → **Site map** → **Pages** → **Launch**. A scene never starts before what it shows has happened, and a `DatabaseSteps` card (top right) says where the database is. Then the **site map** and the **pages** are live: page cards appear as the planner drafts them, mapper badges sit on the pages being mapped, the cards become browser frames that fill with each writer's sketch and then the screenshot, with a close-up of the page being written; the launch checklist follows, and the camera pulls back over everything made beside the ready panel (demo sign-ins, page check). A director (`lib/studio/theater/director.ts`, `schedule.ts`) decides what is on stage from the run's events and a clock: a performed scene never starts before its data exists, the site map is never more than 10 s late, and nothing is shown done before it is. A rail on the right shows every agent at work (the generator's steps say "no AI") with a sparkline of how many work at once; the line at the bottom is always the real current activity. Controls: **Skip** (to what is being built now), **Follow live** (after looking around), **Overview**, **Stop**, **Details** (`?view=details`: the page with every table, workflow, page and file, as before), and on a finished build **Watch the build** (`?watch=<spec job>`: a replay from the stored events with long waits shortened, 1×/2×/4×; `&sim=1` replays without shortening, `&from=<ms>` starts part-way). `?theater=debug` prints the director's frame. If it stops: **Continue from here** keeps every page already written and checked (and stays on this page); **Build again** starts over.

Typical run: a 33-page app live in about **3 minutes** for about **$4.30** (API-equivalent), 31 of its pages photographed while written.

### 3.4 History, Preview, Usage
- **History** lists every build (`/p/<slug>/build`).
- **Preview** runs the app as a local process (no containers) and shows it at desktop, tablet or phone width, with the demo sign-ins. The **change chat** creates `CHANGE` jobs: one Sonnet session edits the page and the app regenerates while it runs; a failed change is rolled back; **Undo** restores the manifest saved before it. A change that needs the data model links back to the Build tab.
- **Page check after Ready:** every page is opened as a visitor and as each demo account on desktop, phone and dark (`tools/modctl/test/app/crawl.ts`), listing console errors, failed requests, NaN text and access problems with a "Fix it" button; nothing is fixed automatically.
- **Usage** shows cost and tokens per job and agent.

### 3.5 Older Briefs
A Brief without a skeleton (or with `STUDIO_THROUGH=off`) keeps the two-step flow: Spec → review → **Approve spec** → Build.

## 4. The website generator, step by step
Websites are separate from apps: no database, no sign-in; forms send email (in Preview they land in `gen-sites/<slug>/.outbox`, shown as the Preview's Inbox). A website from the interview is built in **one run**, like an app (2026-11-22, `docs/superpowers/specs/2026-11-22-studio-website-one-run-design.md`): its design is made in the background while the person answers, one Approve plans every page at once and builds each the moment it is planned, and the Build tab plays it as a theater. Tabs: **Interview** · Brief · **Build** (the `/spec` route) · **History** · Preview · Usage. A site from a URL keeps its two steps: **Explore** · Brief · **Plan** · Build · Preview · Usage. Original design: `docs/superpowers/specs/2026-11-03-studio-websites-design.md`. Runners are in `studio/builder/src/site/`, the API in `studio/api/src/studio/site/`, shared types in `studio/shared/src/site/`.

### 4.1 Two ways in
- **Interview** (`site/interviewer.ts`, Sonnet; design `docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md`): the app's **plan mode** (3.1): a read-back, the site and its pages written as understood, one round of at most four questions on the tabbed card, the plan after the answers, at most one follow-up, then the end; the same routes (`:slug/answers`, `:slug/interview/retry`), states and step line. Studio adds the facts a site needs to the round itself, as **typed tabs** (`studio/shared/src/site/needs.ts` `neededBatch`): the email its forms send to (prefilled with the account's), the address of a place people visit, a venue's opening hours; code writes the answers into the Brief. A form without an address never blocks Approve (it sends to the account's email). It finishes only once the Brief can be built (80%, nothing blocking, two sections a page, the main action, the voice, the look's direction). The Brief view is the app's: the canvas plays the **website film** (the site, its pages, what visitors do, how it feels), the Brief is a drawer, Approve is in the canvas head; after the interview, words in the chat are change requests.
- **From a URL** (an `EXPLORE` job, `site/explore-run.ts`): you give a URL, an optional request, a depth (Quick 5 pages, Standard 12, Thorough 25) and tick that you own the site or have permission. It drives real Chrome behind a guard (`site/explore/guard.ts`), with agents for your request, what the site says, how it looks and its images. It writes a Brief; the interview is skipped. A site from a URL never uses kit blocks and its design is never saved to the library.

### 4.2 One kit, chosen from the interview
There are no style cards or depth pickers any more. The three heavy parts of the kit are **film** (cinematic), **depth** and **live 3D** (WebGL); they are chosen from the interview and stored in the Brief (`brief.experience`, `brief.kit`; logic in `studio/shared/src/site/kit-choice.ts`). If the person asked for a plain site, they get only what they asked for; otherwise Studio's choice plus what they asked for, minus what they ruled out. A person steers with answers, Brief edits (Motion, "what to avoid"), and uploads (clips up to 200 MB, `.glb` models up to 40 MB). After the Plan, an edit that would need a part the site wasn't planned with is refused. Kit docs: `studio/sitekit/KIT.md` always; `KIT-CINEMATIC.md`, `KIT-DEPTH.md`, `KIT-WEBGL.md` per part; `KIT-PREMIUM.md` when a site uses two or more. Spec: `docs/superpowers/specs/2026-11-19-studio-one-website-kit-design.md`.

### 4.3 Brief — and the design, made before you approve
Eight editable sections (the Motion section holds the kit summary and the uploaders). **Approve and build the site** needs **80%** coverage (`SITE_APPROVE_AT`) and nothing blocking (`studio/shared/src/site/coverage.ts`). Editing after approval makes a new version.

**The design in the background:** a `LOOK` job runs `site/plan-run.ts --mode prelook` in its own folder (`<job>/prep`): the library judge and a Sonnet tailor, or a new family and the Opus art director, who also sets the film's look and the depth world. It starts at round 1 when the round leaves the look, the motion and the voice alone (the first read writes them), else once the plan is written, and again after Brief edits or uploads. With Settings' **Use saved looks only** a saved design is always worn (a new one is designed only when none can be rated, and the note says so: `brief.prepared.savedOnly`), spread over the saved designs: the judge's shortlist also holds the four worn least lately, and of the designs rated within a point of the best the one worn least lately wins (`site/library-match.ts`). The result is kept in the Brief (`brief.prepared`, keyed by `siteLookKey`: the design wishes, motion, kit parts, uploads; not the name or the words): the film's poster washes into its colours and faces when it lands. At Approve, a design that no longer fits is made again first, and the Plan follows it.

### 4.4 Plan (a `SPEC` job, `site/plan-run.ts`)
**One run** (`--through`, a website from the interview): the design comes from the background job; the shell comes from the Brief with no model (`shellFromBrief`: the Brief's pages, navigation, footer, each form assigned to a page); a **Sonnet page writer per page** writes its words, all at once (up to 10; clips, models and depth pictures claimed per site, ≤ 6 clips, encodes 2 at a time); a composer per page lays it out the moment its words land, and the page is handed to the Build in the job folder (`design.ready`, `shell.ready`, `pages/<key>.json`, `spec.end`). The two-step Plan below remains for a site from a URL and for "Ask for a change" / "Try another look" on a plan:
1. **The design direction:** a saved design from the library rated by a Haiku judge (**7/10 or more** is reused and a Sonnet *tailor* makes it the business's own); otherwise an Opus *family inventor* makes a new one (up to 3 tries).
2. **In parallel:** a Sonnet *content agent* writes the words; an Opus *art director* draws the look (the tailor replaces it when a design is reused).
3. **A composer per page** (Opus) starts as soon as that page's words and the design language exist. It gets a digest of the kit pieces the site's style allows and the business's own pieces (`site/kit-digest.ts`, trade hints in `prompt/site/industry-needs.json`), and names each section's `kit` (at most 4 export names, checked: a gallery needs pictures, a price table prices, a countdown a date); the section writer imports and uses them (checked once at `put_section`).
   The page's opening and ending are the design family's, not a fixed hero → … → call to action: the brief's section intents are what to cover, a `cta` section closes only the home page and the pages whose job is the action, and a home may not open with the kind the last three sites all used (`structureProblems`; each home's opening is kept in `site-specs/<slug>/opening.json`). `bun studio/builder/src/site/plan-run.ts --show-prompts --slug <slug>` renders the planners' prompts for a site on disk, with no model.
4. Output in `site-specs/<slug>/` (`brief`, `plan`, `look`, `direction`, `composed`, `pieces/`). The page offers Sitemap / Words / Look / Forms views, **Ask for a change** (only pages whose words changed are recomposed), **Try another look**, and **Approve plan and build**.

### 4.5 Build (a `BUILD` job, `site/build-run.ts`)
In a one run the Build is the Plan's companion (`--follow <plan job folder>`): it sets the site up as soon as the design and the shell exist (the header and footer are written at once), takes each page the moment it is handed over (a growing pool of writers), photographs each page when it is written (`site.page … shot`), and runs the final pass once the Plan has ended. Stop stops both; Build again keeps what was written. `site/scaffold.ts` copies the kit into `gen-sites/<slug>` and the dev server starts at once, so the site fills in live (media are synced per item, never by wiping a folder). Every section gets its own writer the moment its page is handed over (no queue; `STUDIO_SITE_WRITERS` caps it on a small machine); every one is checked (`checker.ts`, `inspector.ts`). The end runs `tsc`, `next build`, visits every page and sends every form at the same time; Sonnet fixers repair findings for the configured number of rounds, then one quality polish. Output: `gen-sites/<slug>`, plus `result.json` and `shots/` in the job folder.

**On screen** (the Build tab, `studio/web/src/components/studio/views/site-stage.tsx`; design `docs/superpowers/specs/2026-12-03-website-build-page-wall-design.md`): after the design scene, a wall of pages over the whole width, with no live window beside it. A strip on top holds the ring and how many pages are ready, what is happening now in one line, the design, the agents at work, and the controls (Skip, Watch the build, the replay's own). Under it, one large card per page, two to a row (`theater/page-card.tsx` `wide`): the running page itself with each section's code typing in its place, and a rail of its sections under it. A press on a live card expands it in place (`views/site-page-focus.tsx`: Desktop/Phone, ← →, Esc). When every page is ready, the cards lift in a wave.

### 4.6 Design library
Reusable designs live in `studio/design-library` (git-tracked). A match is code filters first (parts, imagery, reuse cap, not too close to the last two sites), then a shortlist of 12 rated by the judge; the bar is `STUDIO_DESIGN_MATCH_AT` (**7**; the library README's "8 for a seed" is out of date). A newly **invented** design is saved after a build that passes with no gaps (never a reused one, never a site from a URL). Commands: `designs:list` (designs and which aren't committed), `designs:match <slug>` (dry run), `designs:calibrate`, `designs:seed`, `designs:import-brands --from <dir>`, `designs:publish` (validate and commit only the library folder; never pushes — do not commit entries by hand), `designs:remove <id>`.

### 4.7 Kit blocks and `kit:fit`
A **kit block** is one of 15 ready-made sections (`studio/sitekit/src/kit/blocks`, catalog `studio/shared/src/site/blocks.ts`) a composer may choose instead of paying a writer. It is **off by default** (`STUDIO_KIT_BLOCKS=on` enables it; interview sites only), because the whole-site comparison missed its bar (`docs/superpowers/specs/2026-11-06-studio-kit-blocks-design.md`). **`bun run kit:fit`** (no model) draws the kit's charts, blocks and effects under every real look, in four tones, at 1280 and 390 px, still, with JavaScript off and with motion played, and checks colours, contrast (4.5:1), fonts, overflow and overlaps; it must first catch every planted misfit or it stops. The Build repeats those measurements on the real site, and a Haiku block judge sends any block scoring under 7 to a writer.

### 4.8 Preview and changes
The Preview shows the live site, a chat (with image attachments) and the Inbox. A change needs a passed build; a Sonnet *change agent* (`site/change-run.ts`) edits files, pages, config or the look, and cannot finish while `tsc` fails. Each change saves what it touched; a failed change is restored; **Undo** restores without AI.

## 5. Where things are written
| Path | What |
|---|---|
| `studio-data/jobs/<id>/` (git-ignored) | One job: `brief.json`, `spec.log`, `builder.log`, `look.log`, `spec.end` / `sitemap.done` (the Spec → Build handshake), `progress.json` (what Continue resumes from), `qa.json`, `proof*.json`, `shots/` |
| `specs/<slug>/` (tracked) | An app's spec (manifest, workflows, screens, look, seed) |
| `gen-projects/<slug>/` | The generated app |
| `site-specs/<slug>/`, `gen-sites/<slug>/` | A website's plan and its generated site (git-ignored) |

## 6. Configuration (environment flags)
| Flag | Default | Effect |
|---|---|---|
| `STUDIO_CLAUDE_AUTH` | subscription | `subscription` uses the machine's `claude` login; `api-key` bills `ANTHROPIC_API_KEY` |
| `STUDIO_THROUGH` | on | `off` brings back the separate "Approve spec" step (read by the API) |
| `STUDIO_WRITERS` | 12 (1–16) | Page writers at once |
| `STUDIO_MAPPERS` | 10 (1–16) | Site-map mappers at once |
| `STUDIO_RECIPES` | on | `off` has writers write routine pages |
| `STUDIO_FIX_SMALL` | on | Smaller fixer prompt |
| `STUDIO_LIVE` | on | Page screenshots while building; `off` only stops the photos (the app is still generated page by page and running at Check & launch) |
| `STUDIO_TYPEWATCH` | `late` on 16 GB or less, else `build` | When the generated web app's compiler (`tsc --watch`) starts in a build: `build` from the app's first answer, `late` once the last page is ready (its memory goes to the dev server and the pictures while pages are written; what it would find is compiled after the launch) |
| `STUDIO_PROVE` | off | `on` (also add it to `INHERIT` in `studio/api/src/studio/proc.ts`) writes the rules down and proves them against the API |
| `STUDIO_QUALITY` | on | Rendered quality checks and polish |
| `STUDIO_KIT_BLOCKS` | off (exactly `on` enables) | Ready-made website sections |
| `PIXABAY_API_KEY` / `PEXELS_API_KEY` | — | Stock video for film sites; without one, film uses the person's own clips or photo parallax |
| `SKETCHFAB_API_TOKEN` / `MESHY_API_KEY` | — | Sources of 3D models for live-3D sites |
| `STUDIO_DESIGN_LIBRARY` | on | Reuse and save website designs |
| `STUDIO_DESIGN_MATCH_AT` | 7 | Rating needed to reuse a design |
| `STUDIO_DESIGN_REUSE_CAP` | 2 | Max uses of one structure in the last 8 sites |
| `STUDIO_DESIGN_BUILTINS` | off | Reuse the built-in families as they are |
| `STUDIO_CHROME` | macOS Chrome | Browser for screenshots |
| `STUDIO_EXPLORE_ALLOW` | empty | Test-only allowlist for the explore fixture; never set in a deployed environment |

**Not every flag in `.env` reaches the builder.** The API starts builder processes with a small environment (`childEnv` in `studio/api/src/studio/proc.ts`). A Spec run gets only the Claude auth settings, so `STUDIO_MAPPERS` is ignored there; an app's pages run also gets `STUDIO_LIVE`, `STUDIO_QUALITY` and `STUDIO_TYPEWATCH`, but not `STUDIO_WRITERS`, `STUDIO_RECIPES` or `STUDIO_FIX_SMALL` (those work when you run a builder script by hand). Site runs get the design-library, kit-blocks and quality flags. Check `proc.ts` and `paths.ts` before relying on one.

Admin settings (`studio/api/src/studio/settings.service.ts`, ADMIN only): concurrency **1** (1–4 jobs at once), **$12** and **45 minutes** per job, 120 turns (single-session builder only), 3 gate rounds. Models are fixed in the runners: Opus 5.5 for page writers, Sonnet 5.5 for the interviewer, spec, mappers and changes.

**Project statuses** (computed, `projects.service.ts`): ARCHIVED, BUILDING, SPECCING, SPEC_READY / SPEC_FAILED, LIVE, STOPPED (built but the app isn't answering), FAILED, READY (Brief approved), DRAFTING.

## 7. Operating notes
- **Ports:** each project keeps its own preview port pair, from 5100–5998 (web = even port, API = web+1), allocated in `studio/api/src/studio/jobs/jobs.service.ts`. Previews stop after 30 idle minutes.
- Editing `studio/api` or `studio/shared` **restarts the dev API and kills running jobs**; check nothing is running first.
- After merging a branch with new Prisma enum values, run `bun --cwd studio/api prisma:push`.
- Switching branches whose Prisma enums differ (e.g. `JobKind` without `LOOK`) can stop the API at boot; back up and remove the rows that use the missing value, and restore them when you switch back.
- A job stalls out after 12 minutes without output (usually a plan usage limit): use **Continue from here** later.
- Several dev servers can exhaust memory; agents then stream for hours without finishing.

## 8. Commands
`app:check` (validate, write nothing) · `app:create` (generate a new project, push the database, seed) · `app:gen` (regenerate; `--seed` also loads demo data) · `app:data` (data side only) · `app:test` (API scenarios) · `app:fmt` (compact spec format) · `app:autoseed` (demo users and rows from the model, no AI) — all as `bun run app:<name> <slug>`; · `bun run designs:*` · `bun run kit:fit` · `bun tools/modctl/test/app/views-negative.ts` (view compiler tests) · `bun studio/builder/src/bench.ts <brief>` (one brief end to end, spends real usage) · `bun studio/builder/src/studio-e2e.ts` (20 simulated clients).

## 9. Further reading
`studio/builder/README.md` (runner internals) · `docs/app-spec/*.md` (app spec format and generator) · `studio/sitekit/KIT.md` · `studio/design-library/README.md` · `docs/superpowers/specs/2026-11-19-spec-build-merge-design.md` (one-run build) · `docs/superpowers/specs/2026-11-19-studio-one-website-kit-design.md` · other `docs/superpowers/specs/2026-1*-studio-*.md`.
