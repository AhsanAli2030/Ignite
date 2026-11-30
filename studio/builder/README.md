# STUDIO Builder

Turns an approved Brief into a CodeCraft spec (`specs/<slug>/`) and generates the app, by running a Claude Agent SDK
session (`claude-sonnet-5-5`, medium effort) inside the repo under strict guards. The STUDIO API's worker spawns it; it never runs
the app or the crawl itself (the worker does, then resumes it with feedback). Contract:
`docs/superpowers/specs/2026-10-30-studio-design.md` §11.

## The Spec stage and the page writers

Most apps now take two runners instead of one Builder session:

- **`src/spec-run.ts` — the Spec stage.**
  - **Its agents:** a schema agent and a workflows agent (Sonnet 5.5) and a look agent (Sonnet 5.5) work in parallel.
    A **screens agent** (Sonnet 5.5, `src/screens.ts`) then plans every page and the way around them, into
    `specs/<slug>/screens.json`. It checks that plan with the generator, with a stub for each page.
  - **From the Brief's skeleton:** a Brief with `skeleton: 1` (the interviewer writes it) skips the schema and
    workflows agents. Two deterministic generators (`studio-shared` `skeleton/`, checked by `src/skeleton-check.ts`)
    compile its data model and workflows in under a second, and only a fix round still uses an agent (the editor).
    Try a Brief by hand with `bun studio/builder/src/skeleton-check.ts <brief.json> --write <slug> --check`. Design:
    `docs/superpowers/specs/2026-11-19-brief-skeleton-generators-design.md`.
  - **What it finishes with:** the demo data is seeded and loaded into the app's database (`app:data`). Each real step of that
    load is told as a `spec.db` event, for the Build's "Database is being created": `creating` as it begins (`tables`, and `fresh`
    when the app's project is made first), `pushed` the moment `app:data` prints that the tables are in (Prisma's "in sync with
    your/the schema" line or the generator's `db: seed …`, read live through `cli(args, env, onLine)`; else just before `loaded`),
    `loaded` (`rows`, `people`), `ready` when `data.ready` is written (a one run, `--through`, only) and `failed` (`reason`) when
    the database refuses the data; a fix round then begins again with `creating`. `--mode edit` tells it too: the Build page
    leaves an edit's database out of its film. The seed lane keeps its words for older pages and runs.
  - **Before Approve (`--mode prelook`, a `LOOK` job, started as soon as the interview has written the Brief):** the look and the
    demo rows for the Brief, into the job's own folder (`look.out.json`, `demo.out.json`, each written whole: a Spec started beside
    the job reads them the moment they land), then the generator's data check of the data model those rows were made for
    (`app:check <slug> --scope=data --json --strict-behaviour --spec=<job>/spec/<slug>`, in memory) into `check.out.json` (keyed by
    the rows' seedKey, at most 20 findings), its verdict added to the rows as `checked` (the Brief's `demo.seed.checked`). When no
    rows come from it (no skeleton, one that doesn't compile, a seed that fails, rows that still fit), `demo.none` says so at once,
    so the Spec stops waiting for them. It writes nothing into `specs/` or `gen-projects/` and touches no database: the app has
    none until Approve. Approve never waits for it: the Spec starts beside it (the worker lends it a slot, even at concurrency 1)
    and follows it (`--prep <its folder>`). One still making a look for another look key (the answers changed the app's name, its
    industry, its public site or its design) is stopped at Approve, nothing is queued in its place, and the Spec designs the look
    and makes the rows itself. One whose look still fits is followed even when the data changed since: the Spec refuses rows made
    for another data model and makes them again itself, in seconds.
  - **`--mode prelook --another`** is "Try another look" on the brief's card: the look is designed anew (no saved design is reused)
    and drawn away from the look the Brief has now (`historyWithLook`: it counts as the app's newest draw, as `--mode look` counts
    the app's last one on disk). The demo rows are left alone while they still fit, and the run succeeds only if a look was made.
    Only the API passes it; it needs a Brief that already has its look.
  - **Live drafts:** every agent's work streams to the Spec page as it is written. The drafts are live-only events
    (`spec.draft`, `spec.thinking`).
- **`src/pages-run.ts` — the build of an approved spec with its look.**
  - **Writers:** every group of about three pages starts at once (at most eight Sonnet 5.5 writers), two or three
    `put_page` calls a turn. Every writer runs at medium effort
    (the user's choice for generation: Sonnet 5.5 at medium, for cost and time). All writers share one cached system
    prompt (`prompt/build-pages.md` + `pagesPack()` + the app's context), saved as
    `studio-data/prompts/<slug>.writer.md` for the Preview's page changes.
  - **Checker:** the generator checks every piece in-process the moment it lands (`src/checker.ts`, modctl's
    `planApp` on a scratch spec, about 20 ms).
  - **Repairs in code:** what the checker refuses with one right answer is fixed at once (`src/autofix.ts`: a
    setting an element doesn't have, a field its form's action doesn't take, one value where a list goes, an
    Unsplash photo written another way), and the writer is told.
  - **Fixers:** short Sonnet sessions repair the rest, in parallel (`prompt/build-fix.md`, one `put_fixed` tool for
    every kind of piece, so all of them read one cached prompt), while the writers go on.
  - **The end:** the manifest is assembled, checked and generated with `app:gen` (no seed: the data is in the
    database already).
  - **It never emits `session`:** if the app then won't start, the fix round is a fresh `builder.ts --mode fix`.
  - **`--mode change --feedback <file> [--page <path>] [--assets <file>] [--history <file>]`:** a message from the Preview's workspace
    about an app it built, made by **one Sonnet 5.5 session at medium effort** with the writers' tools and change
    tools: `add_page`, `remove_page`, `get_frontend` / `set_frontend` (menus, navbar, footer, wording, labels, brand,
    theme, design), `needs_data_change`, and `done({ summary, title })`. It answers a question itself (nothing
    changes), and sends a data change to the Spec page.
    - It is given the page the person is on (`--page`) and the conversation so far (`--history`, the last 8 exchanges,
      written by the worker).
    - **Images the person attached** (`--assets`, the job's `assets.json`; at most 6): the task names each one with its
      label, size and `/media/<file>`, and the agent is **shown up to four** (PNG, JPEG, WebP or GIF, 3.75 MB or less, as
      base64; an AVIF, an SVG and the rest are named only). A builder rule (`src/uploads.ts`) refuses a page, view or header
      that names a `/media/<file>` that is no upload of the project. `builder.ts --mode change` is told them by name only.
    - It streams its reasoning (`change.thinking`), its words (`say`) and each step (`step`; `put_page` starts its step
      while the page is still being written, so the preview can open it).
    - Each part that passes the checker is generated into the running app (`live`, debounced, one at a time).
      Before and after pictures of the pages it touches come from `src/change-shots.ts` (`change.shot`).
    - It exits 3 only for an app without a screens plan, or one already failing the checker; the worker then runs
      `builder.ts --mode change` (also Sonnet 5.5, medium).
- **Tool inputs are JSON objects** (`put_page({ page })`, `set_look({ look })`, …), never JSON in a string. The Spec
  agents fix a refused plan or look with `patch_screens` / `adjust_look`, sending only what changes.
- **The prompt cache** (`Agent.cache` in `src/agent.ts`): a prompt another run reads minutes later is cached for an
  hour (the writers', for the Preview's changes; the Spec editor's), every other one and every conversation for
  5 minutes (`CLAUDE_CODE_PROMPT_CACHE_TTL`, `CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL`). Each query logs its cache
  writes by TTL (`cache <agent> 5m=… 1h=…`).

```bash
bun studio/builder/src/spec-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir> --web-port <n> --api-port <n> [--mode build|edit|look --prompt <file>] [--mode prelook [--another]]
bun studio/builder/src/pages-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir> --web-port <n> --api-port <n> [--max-cost 12] [--mode change --feedback <file>] [--mode layout] [--layout fix|audit|off]
```

### Rendered checks and polish (`src/app-quality.ts`, `polishApp` in `pages-run.ts`)

The website's rendered checks and pixel measures, over the running app: every page a person can reach, signed in per role, desktop and phone. Generated apps carry no section markers, so each part of a page is tagged while it is measured. After the app is live, one round of fixers repairs what a page's writer can reach and what breaks a page or stops it being read (overlap, clipped, squeezed, mid-word, contrast, off the screen edge). The finer points, and anything inside a kit element, are reported for the kit. In the build's round, staff pages are measured at desktop width only. The round is undone if a page breaks or findings rise, never fails a build, and writes `<job>/quality.json`. `STUDIO_QUALITY=off` skips it.

- `bun studio/builder/src/app-quality.ts --self-test`: planted faults and a clean page.
- `bun studio/builder/src/app-quality.ts --app <slug> --web <port> --api <port> [--only a,b] [--shots dir] [--css file]`: a running app; changes nothing. `--css` tries a fix to the kit without generating.
- `bun run app:fit` (`src/app-fit.ts`): the gallery (`specs/elements`, running on :4400) under every real look, light and dark, desktop and phone. It proves itself on planted misfits first.

### Who owns which rows (`src/ownership.ts`)

Worked out from the data model every time the manifest is written, as `backend.scopes` (FORMAT §3.1): someone who signs in from outside only gets rows linked to them, or to something they own (an order's lines). A record the brief marks `ownedBy` a staff role is private to that role too, on its profile or straight on the account. The schema agent calls `mark_shared` for rows other signed-in people are meant to see. An edit keeps a scope already written and adds only entities that are new.

- `bun studio/builder/src/ownership.ts --self-test`: planted models, then every spec through the generator's check.
- `bun studio/builder/src/ownership.ts <slug> [--apply]`: who would own what in an app already built. It doesn't touch the database; run `app:gen` afterwards.

### Routine pages from recipes (`src/recipes.ts`)

The staff area's plain lists, records and forms, a profile and every inbox are written by code from the plan, before any writer starts, in the structure drawn for the app (the seed's list, record and form axes) and with the words the screens agent wrote (`lead`, `empty`). Each goes through the same checks as a writer's page, and one that fails goes to a writer. A recipe stays out of anything marked `custom` in the plan, an area's first page, a customer's own lists and records, a list inside a record, a step such as "move" or "check in", and the `object` record direction. `STUDIO_RECIPES=off` sends every page to a writer.

- `bun studio/builder/src/recipes.ts --self-test [slug ...]`: every structure on every real plan, through the generator's check.

### The design library for apps (`src/app-library.ts`)

Before the look agent starts, saved looks (`studio/design-library/apps/`) are filtered in code and rated by a Haiku judge. One that rates 7/10 or more (of those within a point of the best, the one worn least lately) keeps its finish, and a Sonnet tailor remakes its colours, type, central idea and style names (`renames`) through `adjust_look`, and draws its layout (header, console, page, account, sections: left out of what it starts from) from this app's direction, under the same checks as a new look. Otherwise the look agent designs one, as before. After a clean build a Sonnet librarian takes the client out of the look, and code checks that it did. See `studio/design-library/README.md` for what is offered and when.

- `bun studio/builder/src/app-library.ts --check`: the rules, with no model. `--list`: what is saved. `--match <brief.json>`: a dry run.

### The app while it is built (`src/build-shots.ts`, `appLive` in `pages-run.ts`)

Following a Spec whose data is loaded, the app is generated the moment the site map is known, every page a placeholder
(its API, kit and chrome go in and its API starts again once, while the writers start), and each area's first page is
opened once while the generator still prunes and pushes the schema, so the dev server has compiled the kit and the
layouts before the first ready page is asked for. As soon as pages are ready they go into it (in process, in a second),
the worker is asked to show it (`build.live`; it tells the live window, `build.app`, once the API answers and the website
serves a small file, then opens the newest pages once) and every ready page is photographed as the running app shows it —
signed in as a demo user whose role may open it, one browser kept open (its dev-server reload socket left unconnected, so
a round's rewrite never reloads a page being photographed), three pictures at a time, one that doesn't come tried again.
The Build page swaps each card's sketch for the picture (`build.shot`, files in `<jobDir>/shots/page-<id>.png`). Another
round runs when more pages are ready, and once more at the end; the pages not photographed by the launch are taken after it.
Pages with a `[param]` in their address are photographed once a picture showed a link to one of their records. Nothing in
it can fail a build; `STUDIO_LIVE=off` skips the pictures. On a machine of 16 GB or less the web's compiler starts only once
the last page is ready (`STUDIO_TYPEWATCH`, see studio/README.md).

Shared pieces:
- `src/agent.ts`: an agent session with MCP tools only, and usage priced per model (and cache TTL) as it streams.
- `src/partial-json.ts`: reads a tool input while it is still being written.
- `src/context.ts`: the approved spec, compact, for prompts.
- `src/screens-file.ts`: the plan on disk, and the plan read back from a finished app.
- `src/generator.ts`: the modctl commands, run by Studio.
- `src/shoot.ts`: Chrome, contexts and sign-in shared by the thumbnails and a change's pictures.

## Websites (`src/site/*`)

A project of kind `SITE` runs its own pipeline and shares no runner with an app. The design is
`docs/superpowers/specs/2026-11-03-studio-websites-design.md`. The API side is `studio/api/src/studio/site/*`; the kit every
site is copied from is `studio/sitekit` (its reference for the writers is `KIT.md`).

- **`site/interviewer.ts`:** the app's plan-mode interview over the site Brief (2026-11-26,
  `docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md`): read the description, a read-back, the understanding
  written in film order (the site and its pages), then one round of at most four questions (`ask_batch`), the plan after the answers,
  at most one follow-up (`MAX_ROUNDS` = 2), `finish`. It reuses the app interviewer's round checks (`checkRound`, `repairRound`,
  `questionInFor`, with a website's `RoundRules`). Studio adds the facts a site needs to the round itself as typed tabs (`neededBatch`:
  the forms' email prefilled with the owner's, an address, opening hours; the model keeps room for 2 questions of its own, a fact
  that doesn't fit is asked in the follow-up), and writes their answers by code (`applyNeeded`). It never invents facts (§16 of
  the design). The kit (film, depth, live 3D) is settled by code from the person's own words (`studio-shared` kit-choice.ts, the
  API's `settleKit`); the model is told the usual parts for the organisation and writes `experience` only for what was asked.
- **`site/invent.ts`, `site/axes.ts`, `site/families.ts`, `site/seed.ts`:** each site gets a design family invented for it,
  which decides how it is built. It declares a structural fingerprint, code refuses one too close to any earlier site on the
  machine, and the rules on written code come from that fingerprint. The ten fixed families are examples and the fallback.
  `bun studio/builder/src/site/axes.ts --check` and `families.ts --check` test them.
- **`site/library*.ts`, the design library (`studio/design-library`):** `library.ts` is the stored shape, loading (each entry
  validated alone), the keyword shortlist and the leak check (`--check`); `library-match.ts` filters in code, shortlists twelve
  and has a Haiku judge rate them (`prompt/site/plan-design-match.md`); at the bar the design is reused and the look agent runs
  as a Sonnet **tailor** (`plan-look-tailor.md`, appended to `plan-look.md`) with the stored pieces copied in and re-checked.
  `library-save.ts` is the librarian (`library-generalise.md`): after a clean Build it takes the client out of an invented
  design, code applies and checks what it says, and the result is written to the main checkout. `library-import.ts` turns
  brand design documents into `seed` designs. `library-cli.ts` is `bun run designs:*`. See the library's README.
- **`site/plan-run.ts` (a SPEC job), where the design thinking happens:** a content agent (Sonnet 5.5) writes every page
  and its words with `set_shell` and `put_page`, looking at each stock photo first with `view_photos`. An art director (Sonnet 5.5), which is shown the logo and photos, writes the
  look and design language (`set_look`), 2–4 signature pieces (`put_piece`, real code saved to `site-specs/<slug>/pieces`,
  checked against the kit) and the header and footer directions (`set_chrome`). A composer per page (Sonnet 5.5) writes each
  section's `composition` and `tone` (`set_composition`), starting as soon as that page's words and the language exist. All
  checked as they land and saved to `site-specs/<slug>/{plan,look}.json`. `--mode edit` patches them and recomposes only pages
  whose words changed; `--mode look` is a new art director and every composer again.
- **The one run (2026-11-22, `docs/superpowers/specs/2026-11-22-studio-website-one-run-design.md`):** `plan-run.ts --mode prelook
  --spec-root <job>/prep [--another] [--from-prep <dir>]` makes the design in the background (a LOOK job: `setDirection` + the
  look agent, who also sets the film's look and the depth world; in its job folder `prep.key` (the Brief it designs for) at
  its start, `direction.ready` once its family is chosen, `look.out.json` at the end: a Plan follows only a design made
  for its own Brief, and reads its direction only after `direction.ready`). `plan-run.ts --through [--prep <look job>]`
  applies that design (re-checked), writes the shell from the Brief (`shellFromBrief`), runs a Sonnet page writer per page in
  parallel (up to 10 at once; one cached prompt; `put_page` fixed to its page under a lock; media keys claimed per site; ≤ 6 clips; encodes,
  renders and depth cuts queued 2 at a time), composes each page as its words land and hands it over: `design.ready`,
  `shell.ready`, `pages/<key>.json` ({ v, page }) in the job folder. `build-run.ts --follow <plan job>` scaffolds without
  touching `src/sections`, writes the header and footer at once, takes each page as it is handed over (`addPageRoutes`, a
  growing writer pool, `build.agent` per writer slot), photographs each finished page, and runs the final pass at `spec.end`.
  The interviewer adds the needed facts (`studio-shared` `neededFacts`) to its form and records their answers by code.
- **`site/build-run.ts` (a BUILD job), which decides nothing:** `scaffold.ts` copies the kit to `gen-sites/<slug>`, links
  its installed packages (no install per site), writes `src/site/*` from the plan (`generate.ts`), every page's route and a
  skeleton for every section, all in about a second, and prints `site.scaffolded`, so the worker starts the site at once. Then
  every section, the header and the footer get a writer (Sonnet 5.5, up to 12 at once, one cached prompt; effort constants at
  the top of the file) with one tool, `put_section`, which answers in the same call: `checker.ts` (milliseconds; it also refuses what the site's family refuses; `autofix`
  repairs what has one right answer), `live-types.ts` (a warm TypeScript LanguageService, about 150 ms a file, before the file
  lands), then `inspector.ts` on the running site. When they finish, `tsc`, `next build`, all page visits and all forms run at
  the same time, and what fails gets a Sonnet fixer and is checked again alone. `.studio/sections.json` keeps finished parts on
  a retry. Writes `<dir>/result.json { gaps, fixRounds }`.
- **`site/inspector.ts`:** no model, one browser, at most four tabs. `section` is the quick look at a part that just landed
  (desktop and phone: its overflow, its broken pictures, errors naming its file or component). `visit` is the final tour of a
  page (status, console and page errors, one `<h1>`, sideways scrolling, missing pictures, parts that never appear), which
  takes the pictures on the Build page. `sendForm` sends a form once, and removes the test message.
- **Ready-made sections and charts (`STUDIO_KIT_BLOCKS=on`, spec `docs/superpowers/specs/2026-11-06-studio-kit-blocks-design.md`):** a composer can choose a kit
  block instead of writing a composition (`set_composition`'s `block`, the catalog is `studio-shared`'s `blocks.ts`). `blockChoiceProblems` in `plan-run.ts` refuses
  what doesn't fit: the family's list style, words a block has no place for, figures not in the brief, and what it would draw under the family's rules.
  `block-source.ts` compiles it to an ordinary section file. `build-run.ts` writes those at scaffold, `Inspector.fit` measures them on the running site as the
  writers start, `block-judge.ts` (Haiku) looks at each in place once its neighbours exist, and anything that fails goes to a writer (`.studio/blocks-replaced.json`).
  `result.json` counts all of it.
- **What the person asked for (`site/asks.ts`, `--check`, no model; spec `docs/superpowers/specs/2026-11-30-website-asks-design.md`; `STUDIO_ASKS`, on unless `off`):**
  the Brief keeps `said` (the description as typed, written by the interviewer's run in code) and `asks` (`{ id, said, page, piece?, cannot? }`, one a concrete
  thing asked for). The interviewer reads a catalog built from the kit's own sources (`askCatalog`: the ready-made sections, the pieces any site can name, all 16
  chart types as `Chart:<type>`, the moves, a line each) and names the piece that does each ask; `update_brief` refuses a piece that isn't in it and a page that
  isn't in the Brief (`checkAsks`), and `finish` is held while a described site has no asks. In the Plan a page writer is told its page's asks and tags the
  section that does each (`asks: ["<id>"]`; `done` is refused twice at most while one has none), the composer is told the ask and its piece, and
  `settleAskPieces` adds a piece its tagged section wasn't given when the words fit it (`checkKit`). The section's writer reads the person's words. After the
  Build `site-specs/<slug>/asks.json` says of each ask `met`, `nearest`, `cannot` or `missing`, with a summary in the job's log; an unmet ask never fails a build.
- **`site/kit-fit.ts` (`bun run kit:fit`, no model):** gate 1. The kit's gallery under every real look on the machine, four tones, desktop and phone, motion off,
  JavaScript off and motion played: colours that don't follow the look, words read against the pixels behind them, marks, type, corners, overflow, clipping, labels
  over labels, anything hidden or still moving. It proves itself first on `/kit/planted`, and stops if a planted misfit gets through. Run it after any change
  to `studio/sitekit/src/kit/blocks`, `charts` or `globals.css`, and before adding to the catalog. Takes about 40 minutes for 31 looks; `--looks a,b` for a quick pass.
- **`site/quality.ts` (`--self-test`, `--url <site> --slug <slug>`, no model):** what a reader's eye trips on, measured on the rendered page: a heading broken inside a word, lines set too close, crushed or very wide letter spacing, lines too long to read, tiny text, text at the screen's edge, words spilling out of or cramped in a box, skipped heading levels, long passages in capitals, tap targets under 24 px. `Inspector.legibility` adds what kit-fit measures against the pixels (contrast, words on words, words cut off) on the sections writers wrote. The Build gives these one polish round, a Sonnet fixer a page, once everything else passes. It is undone if it breaks anything, never fails a build, never counts as a gap, and `result.json` records `quality: { found, left, byRule, polished, undone }`. `STUDIO_QUALITY=off` skips it.
- **`site/industry.ts` (`--check`, no model):** matches the brief's words against `prompt/site/industry-needs.json` (what sites of each kind usually need and the usual mistakes, distilled from UI UX Pro Max, MIT) and hands the interviewer and the content agent short notes, which are never facts. `isTechnical` decides who may have a `ShaderField`: refused for anyone else in the family, the look, the page and in the written code.
- **`site/change-run.ts` (a CHANGE job):** one Sonnet 5.5 session at medium effort with file tools and `add_page`,
  `set_config`, `set_look`. Saves land through Next's hot reload. `done` refuses while `tsc` fails. Everything touched
  is saved to `<jobDir>/before/` + `touched.json`; the API restores it on failure and on Undo.

```bash
bun studio/builder/src/site/checker.ts --self-test   # the checker's table, no model
bun run kit:fit --looks <slug>,<slug>                 # the fit check on some looks, no model
bun studio/builder/src/site/block-judge.ts --calibrate <slug> ...   # the block judge on planted misfits, about $0.01 a section
```

Agents never run commands or write files: they call tools, and Studio runs `tsc`, `next build` and the page visits. Previews run
with `STUDIO_PREVIEW=1`, so a site's forms never send email from Studio: messages stay in `gen-sites/<slug>/.outbox/`, which
the Preview shows as its Inbox. Outside Studio a site sends through `SMTP_URL`, `MAIL_FROM` and `MAIL_TO` in its `.env`.

## Measuring variety: the before/after switches

A measurement round builds the same requests twice and compares the results. Three variables make the two rounds comparable.
All are unset in normal use, and Studio's API hands them on to the builder (`INHERIT` in `studio/api/src/studio/proc.ts`).

- `STUDIO_VARIETY2=off`: the second round of variety is off (inner-page openings, demo names, form looks, house details): the "before".
- `STUDIO_HISTORY_IGNORE`: names of apps and sites left out of history, comma-separated, or the path of a file with one name a line
  (`hiddenFromHistory` in `src/site/common.ts`). Every reader of history skips them: variety cards, design picks, recent headings,
  app seeds, saved looks and lookalikes. The "after" round is then drawn against the same past as the "before" round.
- `STUDIO_HISTORY_IGNORE_BEFORE`: a time, as an ISO date-time (`2026-11-30T09:00:00Z`) or epoch milliseconds. With it, a listed name
  is hidden only for entries older than that time. Set it to when the round starts whenever the round rebuilds requests whose names
  are on the list: the rebuilt sites get the same names, and without the cutoff they would be hidden from each other. An entry's time
  is the card's or pick's `at`, an app's `look.json` `drawnAt`, else the file's date on disk.

`bun studio/builder/src/site/variety.ts --replay=slug1,slug2 [--without=slugA,slugB]` draws website variety cards again at no cost,
in the order given, against the real record less the named sites, and prints each card and how many different values each field
took. It writes nothing.

## The benchmark (`src/bench.ts`)

One brief through the whole flow against the running Studio: the Spec stage, the Build that follows it, the page
check after Ready, then scripted Preview messages. It prints each stage's time and cost, every agent's tokens and
cost (the project's usage ledger), the cache writes by TTL, refused attempts, the checker's errors by kind and the
repairs made in code, and writes the same to `studio-data/bench/<date>-<slug>.json`.

```bash
bun studio/builder/src/bench.ts studio/builder/bench/bookshop.brief.json --changes studio/builder/bench/bookshop.changes.txt [--keep]
```

The test project is archived at the end (`--keep` leaves it, with its preview running); its spec stays in
`specs/<slug>` and its app in `gen-projects/<slug>`. Every run spends real Claude usage: a Spec and a Build are
about $3–4 API-equivalent.

## Run

```bash
# cwd = the CodeCraftStarter root; ANTHROPIC_API_KEY in the environment
bun studio/builder/src/builder.ts --job <id> --slug <slug> --brief <file.json> --web-port <n> --api-port <n>
bun studio/builder/src/builder.ts ... --mode fix    --resume <sessionId> --feedback <crawl-output.txt>
bun studio/builder/src/builder.ts ... --mode review --resume <sessionId> --feedback <screenshot-list.txt>
bun studio/builder/src/builder.ts --dry-run --job dry --slug sample --brief /dev/null --web-port 5100 --api-port 5101
```

| Flag | Meaning |
|---|---|
| `--job` | The BuildJob id (used in the prompt and logs) |
| `--slug` | The app slug: lowercase letters, digits, dashes. The agent writes only `specs/<slug>/` |
| `--brief` | Path to the approved Brief JSON (studio-shared `briefSchema`); build mode only |
| `--web-port`, `--api-port` | Written into the manifest's `app.dev`; the worker runs and crawls the app there |
| `--mode` | `build` (default), `fix` (crawl failures in `--feedback`), `review` (screenshot paths in `--feedback`) |
| `--resume` | The agent session id from an earlier run's `session` event (required for fix/review) |
| `--max-turns`, `--max-cost` | Limits passed to the SDK (`maxTurns`, `maxBudgetUsd`); defaults 120 and 12 |
| `--dry-run` | No model: exercises the guard against a table of commands and paths and the output parsers |

## Output (stdout, one JSON object per line)

Everything human goes to stderr. stdout carries studio-shared `JobEvent`s plus one extra type:

| Event | When |
|---|---|
| `{type:"session", id}` | As soon as the SDK reports the session id — store it for `--resume` |
| `phase` | `spec` (build start), `manifest` (first manifest/workflow/seed write), `check` (first app:check), `seed` (first app:create/gen), `review` (review mode) |
| `file {path, kind, bytes}` | Every Write/Edit inside `specs/<slug>/`; `path` is relative to it; kind `doc`/`manifest`/`workflow`/`seed` |
| `gate {gate:"check", ok, errors, warnings, detail?}` | After every `app:check` (and a failed check inside app:create/gen) |
| `gate {gate:"seed", ok, detail}` | After every `app:create` / `app:gen` (scenarios and steps replayed, or the failing step) |
| `note {text}` | The first sentence of the agent's replies, at most every 6 s |
| `usage {turns, costUsd}` | After each agent turn (estimated from token usage), exact at the end |
| `error {message, phase}` | When it stops without passing, crashes, or is stopped |

The Builder never emits `done`: the worker does, after it starts the app and the crawls pass.

## Exit codes

- `0` — gates passed: the last `app:check` had 0 errors and the last `app:create` / `app:gen --seed` succeeded with no
  spec edit after it.
- `2` — gave up: turn or budget limit, or the agent stopped without passing (a Stop hook nudges it up to 3 times first),
  or SIGTERM.
- `1` — crash or bad invocation (missing flags, not in the repo root, no `ANTHROPIC_API_KEY`).

## Guard (`src/guard.ts`)

Every tool call goes through a PreToolUse hook (and `canUseTool` as a backstop); nothing is pre-approved.

- **Tools:** Read, Write, Edit, Glob, Grep, Bash, TodoWrite. No web, no subagents. `settingSources: []`, so the repo's
  CLAUDE.md and settings are not loaded; the Builder's instructions are `prompt/*.md`, appended to the Claude Code
  system prompt.
- **Write/Edit:** only paths that resolve (realpath) inside `specs/<slug>/`.
- **Read:** only inside `specs/`, `docs/`, `tools/modctl/`, `studio/builder/prompt/`, `gen-projects/`, and never a `.env*`
  file. Recursive searches (Grep, Glob, `grep -r`, `find`) inside `gen-projects/` must stay in a `src` folder.
- **Bash:**
  - **Generator:** `bun run app:fmt|app:check|app:create|app:gen <slug>`, with only `--check` (fmt), `--replace`
    (create) and `--seed` (gen) as flags. `--reset-db` is never allowed.
  - **Read-only:** `ls`, `cat`, `head`, `tail`, `grep`, `wc`, `sed -n` (print only), `find` (no `-exec`/`-delete`).
  - **Composition:** `2>&1` and pipes into `head`/`tail`/`grep`/`wc`/`sed -n` are allowed. No `;`, `&&`, `||`, `&`,
    redirection or subshells.

## For the API worker

- **Environment:** `ANTHROPIC_API_KEY` (from `studio/api/.env`) plus `PATH` with `bun`. The SDK runs its bundled Claude
  Code; sessions are stored under `~/.claude/projects/` for `--resume`.
- **Free the API port first.** `app:create` and `app:gen --seed` start their own API on the manifest's `apiPort` to
  replay scenarios. Stop the app's preview before every Builder run, or the replay fails ("an API is already running
  on :port").
- **Crawls.** Set `EDGE_PLAYWRIGHT` to the path printed by `bun studio/builder/src/playwright-path.ts` (or import
  `PLAYWRIGHT_ENTRY` from it); the crawl drives the system Chrome.
- **Slugs.** Pass a slug that doesn't collide with a hand-made spec; the Builder will happily overwrite `specs/<slug>/`.

## Exploring a site (`src/site/explore-run.ts`)

A website started from a URL: an EXPLORE job visits the site in real Chrome and writes `result.json` in its job folder. The worker
saves it after a clean exit, so a run that stops leaves the project as it was. `explore/guard.ts` is a loopback proxy that every
request goes through: it refuses private and local addresses, on redirects and sub-resources too. Exit 0: passed. 2: stopped for a
reason in `result.json`. 1: a crash.

    bun studio/builder/src/site/explore/guard.ts --self-test
    bun studio/builder/test/explore-fixture.ts 26999     # a local site, with a sign-in form and a planted instruction
    bun studio/builder/src/site/explore-run.ts --job t --slug t --dir /tmp/t --url http://127.0.0.1:26999/ --request /tmp/t/request.md --depth quick --allow 127.0.0.1:26999

`--allow` (`STUDIO_EXPLORE_ALLOW` on the API, ignored in production) names exact `host:port` pairs the guard lets through, for that
fixture. It never belongs in a deployed environment.
