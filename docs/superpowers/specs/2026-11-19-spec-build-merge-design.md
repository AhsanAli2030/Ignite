# One run from Brief Approve to a working app: the Spec and the Build merged

## Why
Today, after the Brief is approved:
1. the Spec stage plans every page in one call (the screens plan: a page list with one sentence each, plus the areas, menus and landing pages);
2. it checks and tests, then **waits for the person to approve the spec**;
3. a separate Build job starts and writes every page.

Since the data model, workflows, look and demo data now come ready from the Brief, that gap is pure waiting. The user wants one run, as parallel as it can be:
- the demo data is loaded at once;
- the screens become a **site map**: a frame first, then each page mapped in detail;
- **each page starts building the moment its map is done**;
- there is no Build stage and no review gate (the user chose "No gate, one run"). The Brief is the review.

## Decisions
- **No gate.** Approve Brief → a working app in Preview. There is no Approve Spec step for a one-run Brief.
- **One "Build" tab** (the user's choice). For an app, the project tabs read Interview · Brief · **Build** · **History** · Preview: the old Spec tab (route `/spec`) is the single run page, and the old Build tab (route `/build`) keeps every build as History. The routes are unchanged; websites keep Plan · Build.
- **This path applies only to skeleton Briefs** (`skeleton: 1`), where the data model is fixed at the first second. Older Briefs keep today's Spec → Approve Spec → Build flow.
- **Quality:**
  - the same writers (Opus), fixers, checker, recipes, component round, resolve ladder, `app:check`, generator and type check, verify and QA as today;
  - the site map is richer than today's one sentence a page, and it is checked against the data model;
  - nothing is skipped to save time; only the waiting is removed.

## The run

```
Approve Brief ─┬─ SPEC job (spec-run, --through)                    BUILD job (pages-run, --follow), started with it
               │  0 s   data model + workflows compiled  ──manifest──▶ waits for: manifest (entities + look),
               │  0 s   look from the Brief                              seeded people, the site map's frame
               │  1 s   demo rows from the Brief → seed/ → app:data
               │  ~60 s site map FRAME (screens agent: pages, areas,  ──frame──▶ header/footer writers start (one per area)
               │        menus, landing; checked as today)
               │  then  MAPPERS in parallel (one per area or group):  ──map_page──▶ each mapped page → a writer at once
               │        map_page per page                                 (pool of up to 12 Opus writers)
               │  beside: rule planner → tests → proofs (as today)
               │  end   spec.done marker                              ──done──▶ (all pages written) wait for spec.done →
               │                                                          reload manifest → assemble → app:check →
               └──────────────────────────────────────────────────────── app:gen → typecheck → verify → Preview → QA
```

### 1. The site map (studio/shared/src/screens.ts, studio/builder/src/screens.ts, prompt/spec-screens.md)
- **The frame** is today's `set_screens` plan, checked exactly as now (zod, `checkScreens` against the generator with a stub per page). Once it is accepted, the frame (page ids, paths, areas, menus, navbar, auth, entity keys) is **frozen**: `patch_screens` may no longer add, remove or move pages or change areas or menus, because writers are already linking to them.
- **The map of a page** is `ScreenPage.map`, written by a new tool `map_page(id, map)`:
  - `sections` (in order): each has a `title`, `shows` (the record and the fields shown), `actions` (workflow moves and procedures), `links` (page ids) and `note`;
  - `lead` and `empty`.
- **`map_page` is checked deterministically**, and refused with the reason otherwise:
  - the page exists and isn't mapped yet;
  - the records and fields exist in the compiled data model;
  - the actions exist and the page's roles may make them;
  - the links name pages in the frame that the page's roles may open.
- **Mapping in parallel:** after the frame, the run starts several **mapper** sessions (Sonnet, the screens prompt plus the frame), each mapping one group of pages: the landing and home pages first, then the area. Each `map_page` is written to `screens.json` at once.

### 2. Spec runner in `--through` mode (studio/builder/src/spec-run.ts)
- **Order:**
  1. the data model and workflows (as now), then `mergeNeeds` and `closeCreateBypasses` at once (they ran later before);
  2. the look from the Brief;
  3. **write the manifest immediately**, so the Build can start;
  4. the seed from the Brief, then `app:data`.
- **Screens:** frame, then mappers, as in §1. `screens.json` is written on every accepted change.
- **Tests:** the planner, binder and proofs run beside, as today. Non-blocking findings are listed and never reopen the data model (as built).
- **`finishScreens`** may not change the frame in this mode. It only reports.
- **End:** it writes `specs/<slug>/.spec-done.json` with `{ ok, at }` and **never** runs `app:gen`. The live app and the final generation belong to the Build.

### 3. Build runner in `--follow` mode (studio/builder/src/pages-run.ts)
- **Start:** wait (polling) for the manifest with entities and `frontend.design`, for `seed/users.json`, and for `screens.json` with a frame.
- **Writers:** a pool of up to **12** Opus writers (today: 8 groups of about 3 pages). The chrome writers start when the frame lands; **each page joins the queue when its map lands** (recipe pages are put straight away, as today). A writer takes the next queued page; home, dashboard and record pages at medium effort, the rest at low, as today. The writer's task carries the page's map.
- **Everything after a page is written is unchanged:** checks, fixers and autofix.
- **Live preview and generation wait for `.spec-done.json`.** The data side writes the same manifest and uses `gen-projects/<slug>` for `app:data` and the proofs, so the Build must not run `app:gen` before then. The pages still show as sketches while they are written.
- **The end:**
  1. wait for all pages to be mapped and written, and for `.spec-done.json` (ok, or the run fails with the spec's reason);
  2. **reload the manifest and `screens.json` from disk** (the data side's final backend, entity keys and menus);
  3. `repairDemoData`, the component round, `resolveAll`, then assemble, check, `app:gen`, type check: all as today.

### 4. Worker and API (studio/api)
- **Approve Brief:** for a skeleton Brief, queue the SPEC job, mark it approved (`approvedAt`, because the Brief's approval stands for it), and give it a `through` flag.
- **The Build is started by the Spec, not by the queue.** When the SPEC job starts, the worker creates the BUILD job (same ports, same Brief version, `frozen`), claims it and runs it **directly**, bypassing the concurrency limit, so a limit of 1 can't deadlock.
- **Failure and stop:**
  - a SPEC run that fails cancels its BUILD;
  - a BUILD that is stopped or fails stops its SPEC's remaining work (the tests);
  - Stop on either page stops both.
- **What stays as it is:** the BUILD's verify, Preview and QA are today's code. Project status reads BUILDING while the BUILD runs.

### 5. Web
- **Approve Brief** goes to the Build page.
- **The Spec page:** for a through run, no Approve Spec button, with a line saying "Approved with the brief · the app is being built" that links to Build. Its lanes and diagrams are as today. The Screens view shows each page's map as it lands.
- **The Build page:** as today, with pages appearing as "Mapped" before "Writing".

## As built (2026-11-19)

Where the build differs from the plan above, this section is what the code does.

- **The two jobs.**
  - Brief Approve queues a SPEC that is approved as it is created (`enqueue(..., approved)`), so the worker never sees it unapproved. This holds only for a skeleton Brief with `STUDIO_THROUGH` not `off`.
  - When the worker starts that SPEC, it passes `--through` and creates the **companion BUILD** (`jobs.startCompanion`): status RUNNING, with `ref` = the SPEC's id, the same ports and the same Brief version.
  - The worker runs the companion at once, outside the queue, as `pages-run --follow <spec job folder>`.
  - `ref` on a BUILD used to mean "continue that build". `continueArgs` ignores a `ref` that points at a SPEC, so both meanings live side by side.
- **The hand-over goes through files** in the SPEC's job folder, not the database:
  - `sitemap.done`: written by spec-run once the mapping is over;
  - `spec.end` (`{ ok, reason?, at }`): written by the worker as soon as the spec-run process exits, before any row is saved. It is written once and never overwritten.
- **Ending together.**
  - A SPEC that fails or is stopped stops its BUILD.
  - A companion BUILD that fails or is stopped stops a SPEC that is still running.
  - The run page's Stop cancels both.
  - Build again re-runs the whole run when the data side didn't pass, and the Build alone when it did.
- **A rebuild never starts from the last run's files.**
  - A Build that follows its Spec counts a file in `specs/<slug>` (the manifest, `seed/users.json`, `screens.json`) only if it was written after the Spec's `brief.json`, which the worker writes before it spawns the Spec runner.
  - Without this rule, Build again on a built app started writing at once from the old frame and maps while the new Spec was planning its own.
- **Who gets a map.** The mappers map only the pages a writer designs. spec-run asks `recipeFor` itself, so recipe pages (inbox, conversations, profile settings, a staff console's plain list/form/record) are never mapped and never waited on.
  - The mappers are `STUDIO_MAPPERS` (default 10, maximum 16) Sonnet sessions, with the pages spread evenly over them.
  - Each mapper is a `build.agent` lane (`map-N`) on the SPEC job.
- **The writers.**
  - `followWriters` runs up to `STUDIO_WRITERS` (default 12) Opus writers at once.
  - Every area's header and footer goes first. Then each page goes the moment its map lands, or from its one line once the mapping is over.
  - Home, dashboard and record pages are written alone at medium effort; other pages two per writer, from the same area, at low effort.
  - `joinSpec` waits for `spec.end`, reloads the manifest, seed and maps from disk, checks every piece again, and only then lets the live app and `app:gen` run.
- **The web.**
  - For apps, the tabs read Interview · Brief · **Build** (route `/spec`) · **History** (route `/build`) · Preview.
  - A one-run SPEC (approved before it started, or with a companion) shows `RunStage`:
    - the avatar with one sentence;
    - one progress tile per part: Data model, Look, Demo data, Site map, Pages, Check & launch;
    - the agents in three collapsible groups: Pages (the writers, checker, fixer), Site map (the planner and the `map-N` mappers), Data;
    - the ready card or the stopped panel;
    - one Stop for both jobs.
  - Its first tab is the website-style **Sitemap** (`SitemapView`). Each area has its menu bar and a card per page, and each card shows the best that exists of the page: its screenshot, the writer's live sketch, its mapped sections, or a skeleton of its kind. A state badge reads Mapping / Mapped / Writing · Writer N / Checking / Fixing / Ready.
  - An older two-step SPEC keeps its page, with Sitemap in place of Screens.
  - The Brief's Approve button reads "Approve and build" for a one-run Brief.

## Verification (in the running Studio)
1. **Unit-level:**
   - `map_page` refuses a missing field, a missing action, a link to an unknown page, and an action the page's roles can't make;
   - in `--through` mode the manifest is written in the first seconds;
   - `--follow` doesn't start writing before a frame exists.
2. **End to end in Studio:**
   - a new project, a real interview, the prep job, then Approve Brief;
   - **measure:** the time to the first page writer starting, the time to the last page written, and the total time to Preview;
   - **check:** no "Approve Spec" step; both jobs pass; Preview opens with the demo data; every page in the site map is built; QA runs.
3. **Compare** with the old flow on the same Brief: the total time, the number of pages, and the checker and QA findings.
4. **An old Brief** without a skeleton still goes Spec → Approve Spec → Build.

### Results (2026-11-19, test project `secondringmobile`, the `handsethub` Brief: 6 tables, 2 workflows, 35 pages)
- **One run, from Build again to a running app: 4 min 2 s and $5.04** ($1.33 for the data side, $3.71 for the pages).
  - Data model and workflows compiled in 0.5 s; demo data loaded and the check clean within seconds.
  - The site map's frame landed at +79 s. The 12 pages that need a writer were mapped in **11 s** by 6 mappers at once; the other 23 were built from the plan.
  - Writers started at +70 s, up to 12 at a time. All 35 pages were ready by about +180 s.
  - The Spec passed at +221 s, its rule proofs having run beside the pages (14 of 21 proven; the other 7 listed, as built in an earlier round). The Build generated and started the app in the next 21 s.
- **The checks:**
  - 35 pages, every one with a view, and no unwritten placeholder;
  - the app answers on its ports, the project is LIVE, and the background page check ran;
  - there was no Approve Spec step.
- **Stop.**
  - Stopping only the Build, or only the Spec, ended both jobs within about 6 s, both "Cancelled by you", with no processes left.
  - The page then shows the stopped panel, with Build again.
- **Build again on a built app.**
  - The companion waited for this run's new site map (about 60 s) instead of starting from the last one, and wrote the pages from it: 33 pages, 13 mapped.
  - The final compile check then failed on Next's route types left by the previous version's dev server. With the fix below, the same app compiles clean.
  - Continue from here kept all 33 pages and passed in 24 s, at no extra cost. The app is LIVE.
- **Gate.** An approved Brief without a skeleton (`loanshelfstudio2`'s) made a SPEC with no `approvedAt` and no companion: the two-step flow.
- **Found and fixed while verifying:**
  - **Approve race.** The SPEC was approved in a second write, so the worker could pick it up unapproved. It is now approved as it is created.
  - **A failed Build left its Spec running.** The first run's Build was stopped by the stall watchdog, and its Spec ran on alone for another 76 minutes. A Build that ends now stops its Spec.
  - **Late hand-over.** `spec.end` was written only after the database rows, so a slow database delayed it. It is now written first, and only once.
  - **Stale files on rebuild.** Build again on a built app started writing from the last run's site map. It now counts only files this run's Spec wrote (see As built).
  - **Look jobs retrying in a loop.** A look job that failed queued another one at once, which looped while it kept failing (seen: 4 in 12 s). Only a look job that passed is re-prepared.
  - **Stale route types.** `generator.typeCheck` compiled `.next/types` and `.next/dev/types`, which name the routes the last dev server saw. A rebuild with a new site map failed on pages that no longer exist. Those folders are now removed before the check, and the dev server writes them again when it starts.
  - **The run page after a stop.**
    - The jobs list leaves out `resume`, so the Build tab never offered Continue from here. It now reads the stopped Build's own view.
    - After Continue or Build again, the Build tab kept showing the stopped companion. It now follows the run's newest Build, with that Build's own time and cost.
- **Found afterwards (squadboard, Build #4): duplicate keys from the compiler, and a compile error that stopped the build.**
  - **Cause.** The view compiler's `recordStart` wrote a record form's start as `{ <defaults or the record's values>, ...<initial> }`. A key in both was written twice, which TypeScript refuses (TS2783).
  - **Fixed at the source.** `compile.ts` now writes one merged object, each key once, with `initial` winning. Two cases in `test/app/views-negative.ts` lock this in.
  - **Never fatal again.** A compile error in a page's, header's or 404's generated code is logged as `compiler-drift`. The piece then goes to a fixer with the compiler's words and the generated code, and if it still doesn't compile, the simpler working version takes its place. Only errors no piece owns stop a build. The rule is `compileOwner` in `generator.ts`; `pages-run` calls it from `assembleAndGenerate`.
  - **Result.** Squadboard continued (Build #6) and passed in 15 s at no cost. tasknest's `task-new` had the same bug and now compiles clean.
- **The look always from the Brief; demo data without AI** (follow-up, same day).
  - **Look.** The Spec no longer redesigns a look on its own. When the Brief's look or demo rows no longer fit at Approve, `jobs.approve` starts the Brief's own look job before the Spec (the same 7/10 judge, then a tailor, else a new look), and the Spec follows it with `--prep`.
  - **No wasted judge.** A look job whose look still fits makes no judge call: `prepared` in `spec-run` is lazy for `--mode prelook`.
  - **The Brief page.** It says when its look was "made for an earlier version of this brief", or that it is being updated.
  - **Demo data.** The Brief's own people and named records are used as they are, and the seed generator's word lists give everything else. The AI namer no longer runs. Names whose links changed are dropped, so the generator's words take their place.
  - **Rows in the Spec.** The Spec now loads the look job's fresh rows even when the Brief still carries older ones.
  - **Verified.**
    - A stale look and stale rows at Approve: the look job ran before the Spec (judge + tailor, no namer), and the Spec made no look or namer calls. Its Look lane read "From your brief".
    - A look that still fits with stale rows: the look job passed in 1 s with 0 AI calls, and the Spec loaded its 37 rows.
- **Environment note.** The first attempt never got past the agents: the machine was swapping hard (16 GB of RAM, 21 GB of swap in use, load average 83, with other sessions' dev servers running). Agents streamed for two hours without finishing. That was a resource problem, not the run's logic.
