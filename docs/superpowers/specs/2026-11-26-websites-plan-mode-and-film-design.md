# Websites in plan mode: the interview, the website film, the build film, saved looks

> **2026-11-27:** the motion, the poster, the scene grammar, the role cards, Approve → Build and the app Ready card are now set by `2026-11-27-studio-motion-and-variety-design.md` §3 (UI Contract); where this note differs, that one wins.

Date: 2026-11-26. Branch: `ahsan/2026-11-26-websites-flow-correction` (a replica worktree forked from `ahsan/2026-11-24-studio-canvas` @ f9c49e91).
Plan: `~/.claude/plans/i-wanted-you-to-iridescent-pebble-of-eb5bf94e-26d8-432d-b6a3-7c5dee15b508.md`.
Extends `2026-11-24-plan-mode-interview-and-film-design.md` (the app's plan mode, film and build film) and
`2026-11-22-studio-website-one-run-design.md` (the website's one run). Where they differ for websites, this note wins.

## 1. What the person asked for

Ahsan (2026-11-26): look at how the app flow now interviews (plan mode), how its canvas plays what is being planned, and how the design is taken
only from the saved designs when Settings says so; then change the website flow completely to match: the information taken from the person in an
engaging way on the canvas, and a Build that is very fast and engaging, like the app's.

Decisions (asked the same day):
1. **"Use saved looks only" applies to websites:** a website wears the best-matching saved design, tailored, never a new one; only when no saved design
   can be used does Studio design one, and it says so.
2. **Pages are written after Approve,** as for apps; nothing is spent on pages before Approve. Speed comes from the design being ready at Approve,
   more writers at once, and each page shown live the moment it is done.
3. **Websites from a URL** keep their steps (Explore → Brief → Plan → Build) and their Brief view; their Build gets the new build film.

## 2. What it was (measured on this machine)

- The interview asked one question a turn (healthcarewebsite: 8 questions), ending "add the clinic name, phone, address, hours and form email there".
  `neededFacts` and `SITE_MAX_ROUNDS` existed but were used nowhere; the batched website interviewer of 5daa526c had been left unwired at 6b1bc493.
- The Brief view was a document beside a FlowMap tree; the Build view the same FlowMap filling with sections. A website build theater
  (`theater/site-theater.tsx` and friends) was parked, excluded from the build, and did not compile.
- `STUDIO_LOOK_SAVED_ONLY` reached only the app's SPEC and LOOK.
- One-run websites (Approve = 0): design ready 5.7 s when prepared, 41–49 s when the LOOK ran at Approve; first section 19–69 s; site live 25–77 s;
  done 182–220 s (427–432 s with film or depth).

## 3. The interview (plan mode, as the app's)

### 3.1 Shared (`studio/shared`)
- `interview.ts`: a round's question may be a **typed fact** (`input: { kind: email|phone|text, placeholder?, value? }`), Studio's own: its control
  is `{kind:'words'}` with no answers (the app's rounds still refuse `words` from the model). `studioPick` is the prefilled value, else
  `TYPED_BLANK` ("Leave it for now"); `answersText` writes "Email: you@x (as prefilled)" / "Address: left for now". `SITE_MAX_ROUNDS = MAX_ROUNDS`.
  (The plan said `BATCH_KINDS += 'text'`; the `words` control with an `input` says the same without a new control kind.)
- `site/needs.ts`: `neededBatch(brief, { accountEmail, asked })` (the email, prefilled with the owner's; the address of a place people visit; a venue's
  opening hours), `applyNeeded(brief, answers, questions)` (a blank email keeps the prefilled one).
- `site/plan-gaps.ts` (new): `siteUnderstandingGaps` (the name; the one-liner in Studio's words), `siteFinishGaps` (coverage ≥ `SITE_APPROVE_AT` 80,
  nothing blocking, a home page, two sections a page, the main action, the voice, the look's direction), `siteBriefReady`, `siteDecidedOf`,
  `describeSitePatch` (the chat's noted lines).
- `site/brief.ts`: `prepared.savedOnly?` (Settings asked for saved looks only when the design was made).

### 3.2 Builder (`studio/builder/src/site/interviewer.ts`, `prompt/site/interviewer.md`)
- The app's protocol over a website's Brief: modes `open` [update_brief, ask_batch, finish] · `answers` round 1 [the same] · round 2 [update_brief,
  finish] · `edit` [update_brief]; 20 turns (edit 6); `endOnDone`; NDJSON `say · noted · question · retract · questions · finish · brief.patch ·
  coverage · thinking · writing · usage · error`; exits 0 finished, 3 asked, 2 neither, 1 crash. Input: the app's plus `accountEmail`.
- The round machinery is the app's, shared by export (not a new `plan-mode.ts` as the plan said: exports and a rule hook carry less risk for
  the app): `checkRound`, `repairRound`, `questionInFor`, `RoundRules` (`APP_ROUND` refuses guest and social sign-in answers; a website's refuses
  nothing of the sort: it has no accounts).
- **Studio's facts on the round:** the model asks `roomFor(facts) = max(2, 4 − facts)` questions of its own; the facts fill what is left of the four,
  the email first; a fact that does not fit is asked in the follow-up (a `finish` while facts are open and a round is left ends on a round of them).
  A model question that asks for one of them is left out. Typed answers are written by code at the start of the answers run (`applyTyped`).
- Film order: the site (name, one-liner, type, audience, main action, context) and the pages proposed (key, title, path, purpose) in the first run;
  the sections, forms and content, then voice, look, motion and kit after the answers. When round 1 does not ask about the look, the motion or the
  voice, the first run writes them too, so the design can start while the person answers (3.3); the answers run leaves them unless an answer
  changes them.
- Server-owned paths are refused: `assets`, `kit` (but `kit.why`), `prepared`, `source`. The kit is settled by code from the person's words (the
  API's `settleKit`); the interviewer is told the usual parts for this kind of organisation (`kitContext`, from 5daa526c).
- Measured (one real open + answers run, a seaside café): open 17.7 s, $0.07, round of 4 (the look + email, address, hours); answers 18.4 s, $0.06,
  coverage 91%, finished.

### 3.3 API (`studio/api/src/studio`)
- `InterviewService` serves both kinds through `kindOf(project)` (the entry, the brief's reader and writer, readiness, the decided lines, the patch
  filter `sitePatch`, the reply's describer, the extra input). `SiteInterviewService` and its per-turn `turn`, `SITE_FIRST_QUESTION` are gone;
  `sitePatch` lives in `site/site-patch.ts`.
- Routes: a website without a source is created and read like an app (`readRun`); `POST :slug/messages` takes its words the app's way (a website
  from a URL takes them as changes); `answers` and `interview/retry` accept it (404 only for a website from a URL); approve refuses BRIEF_ASKING.
- The project view: `interview` for a website from the interview (null for one from a URL); `briefReady` = `briefBuildable` && interview ∈
  {done, legacy}. Older per-turn website interviews read `legacy` (Finish the brief).
- The design starts early: `read`'s `onSaved(ended)` asks for a website's LOOK at round 1 when no question touches dimensions look, motion or voice
  (`lookAfter(p, true)`, gated by `briefDrafting`); otherwise once per read after the plan is written (`briefOpen`). Approve follows a running LOOK.

## 4. Saved looks for websites
- `SiteWorker` passes `SettingsService.lookEnv()` to LOOK and SPEC runners.
- `builder/src/look-settings.ts` `savedLooksOnly()` (the app's `app-library.ts` re-exports it).
- `site/library-match.ts` `matchDesign(…, { savedOnly })`: the variety rules (reuse cap, too close to the last sites) are lifted, the site's own saved
  design is offered only when it is the only one that fits, and the best-rated is chosen whatever its score.
- `site/plan-run.ts setDirection` passes it and notes either "Reusing the “X” design … (the best of the saved designs: Settings allow saved looks
  only)" or "Settings allow saved looks only, but no saved design … so Studio designs a new one"; the prelook's `look.out.json` carries `savedOnly`.

## 5. Speed
- Section writers 8 → 12 (`build-run.ts MAX_WRITERS`), page writers 6 → 10 (`plan-run.ts MAX_PAGE_WRITERS`).
- The design ready at Approve (3.3).
- Targets: design ready ≤ 6 s, first section ≤ 20 s, site live ≤ 30 s, a 4–6 page site done ≤ 2.5 min. Not met in the runs: see §7.2 for the
  numbers and why.

## 6. The web (as built)

### 6.1 Interview and Brief view
- `thread/batch-host.ts` `planMode(p)`: an app, and a website without a `source`. `useInterviewHost` and `Interview` (thread/interview.tsx) pick the
  plan-mode host and thread for both; `useTurnsHost` / `TurnsInterview` stay only for a website read from its address (its request and approval card).
  The host applies a website's patches with `applySitePatch` and reads its Brief from the shared brief query.
- The round's card (thread/batch.tsx, Kiln `ask-batch.tsx` `BatchTyped`): a typed fact is a field of its kind (email, phone, text) with its icon,
  prefilled with Studio's pick and a hint ("Prefilled with your account’s email…" / "Leave it blank to add it later"); it reuses the card's Other-field
  classes, so Kiln's generated CSS is unchanged. Answers fly to the website film's pieces (`siteAnswerTargets`).
- `views/brief-view.tsx`: `mapped` (a website from a URL) keeps the Brief|Map split; every other project is the canvas with the Brief as a drawer, the
  head's Brief toggle and Approve (`approve-button.tsx`, now for interview websites too). The board's lookups (`keys`, `told`, `of`, `about`) have a
  website branch (`siteKeyOfRef`), the film owns the character on desktop, and the per-turn question count is hidden in plan mode.
- `frame/workspace-frame.tsx`, `frame/command-menu.tsx`: the drawer (`sheet=brief`), the panel's floor, "Read the brief" and Approve → `enterBuild`
  for interview websites.

### 6.2 The website film (Brief canvas)
- `lib/studio/brief/site-film.ts` (`siteFilmOf`, signatures, `siteSays`, `lookFrom`), `lib/studio/brief/site-stage.ts` (`siteStageOf`, `SITE_FILM`,
  `siteAnswerTargets`, `siteKeyOfRef`, `siteCanvasPieces`, `siteActsOf` and the blank/idea-only/intro-only/filmless helpers),
  `lib/studio/theater/site-film-world.ts` (`layoutSiteFilm`, `siteShape`, `SITE_SCENES`, `isSiteScene`), `components/studio/theater/site-film-nodes.tsx`
  (`SiteIntroNode`, `SitePageNode`, `SiteVisitorsNode`, `SiteFormNode`, `SiteFeelNode`).
- Hooks in the shared engine, each a line or two: `WorldInput.site` and the website node types, `layoutWorld`/`worldShape` dispatch, `ROWS` += the
  website's regions (world.ts); `NODE_TYPES` and a scene zoom for the website's scenes (canvas.tsx); `Cue.scene` takes a website scene (stage.ts);
  `actsFor`, `introOnlyFor`, `filmlessFor`, `blankFor`, `ideaOnlyFor`, the website's foot (Site · Pages · Visitors · Feel), `regionOf`/`sceneOf` for its
  keys, `tokensOf` = the prepared design's key, no notes overlay (brief-canvas.tsx).
- The poster washes into the site's own palette and faces when the background design lands (`--site-*` variables, a 1.2 s cross-fade); its panes then
  take the site's surface and ink, so its words keep their contrast. Step 4 shows the swatches, a type specimen and where the design came from, or
  "Studio is designing the look" while the LOOK runs.

### 6.3 The website build film (Build view)
- `lib/studio/theater/site-run.ts` (`foldSiteRun`, `designOrigin`, `lookTokens`, `siteMilestones`, `siteTile`, `chromeTile`, `siteCrew`),
  `lib/studio/theater/site-director.ts` (`siteSchedule`, `boardOf`, `launchSteps`, `directSite`, `siteReplayMap`), `lib/studio/theater/use-site-film.ts`,
  `components/studio/views/site-stage.tsx` (+ css), `site-live-window.tsx`, `site-build-end.tsx`; `build-view.tsx` renders `SiteStage` for every
  website; `build-header.tsx` `SiteHead` is the rail (Design · Site map · Pages · Launch), the clock (a replay's own), Stop and Show chat.
- The parked theater (`site-theater.tsx`, `site-nodes.tsx`, `theater/site.ts`, `site-world.ts`) is deleted, its pure model ported.
- Builder: a section writer's `build.agent` carries `page` (its page, or `chrome`), and a design saved to the library after a clean build is said in a
  `note`, which the Ready card reads.

## 7. Verification

### 7.1 Static
- `bun test`: web 426 pass, api 619 pass, shared 379 pass, builder 33 pass, 0 fail. `tsc --noEmit` clean in web, api and builder.
- eslint on every web file touched: the new website files are clean; the shared files (canvas.tsx, brief-canvas.tsx, workspace-frame.tsx, brief-view.tsx)
  report the same 8 errors and 3 warnings as their committed versions (react-hooks rules on Abdul's camera code), none added.

### 7.2 Real runs in the replica (Sonnet; Studio web :41200, API :41201)
Two websites, each through the UI with a Playwright driver (`drive-build.mjs`, `drive-home.mjs` in the session's scratchpad), which approves the moment
Approve appears.

| run | interview | kit | design |
|---|---|---|---|
| Harbour Hearth (seaside café and bakery), saved looks only ON | round 1: the look, film, email (prefilled), address; follow-up: opening hours | film (the person's answer) | saved "Framed Full-Bleed Rows", 8/10, with the saved-only note |
| Ledger & Line (bookkeeping firm), from Home | project 13 s after Start, round 1 at 41 s (pages, look, movement, email); plan written 33 s after the answers | depth (Studio's default for a practice, `kitFit`) | saved "Big Windows Off-Centre", made before Approve |

The Build, in seconds from Approve (JobEvent rows; `phase` "Setting up the site" = scaffolded):

| run | design ready | set up | first section | site live | final checks | done | cost (LOOK · SPEC · BUILD) |
|---|---|---|---|---|---|---|---|
| wantedstudio (the old flow, for comparison) | 51 | 53 | 71 | 79 | 192 | 222 | |
| Harbour Hearth (film) | 20 | 25 | 55 | 132 | 277 | 314 | $0.11 · $1.30 · $0.54 |
| Ledger & Line (depth) | 59 | 65 | 101 | 136 | 1141 | 1238 | $0.11 · $0.60 · $0.58 |

- The film site finished in 314 s against 427–432 s for film and depth sites before (27% faster), with 12 section writers.
- **The targets of §5 were not met.** Why, from the rows:
  - *Design ready at Approve* needs the LOOK done by then. Both round 1s asked about the look, so the LOOK started only when the plan was written
    (3.3) and took 45–60 s; the driver approved within 10 s. A person who reads the plan for a minute finds it ready; one who approves at once waits.
  - *Site live* is the scaffold plus the site's first page compile. The site's `next dev` was ready in 5–6 s, but its first compile took 17 s (Ledger)
    and 31–42 s (Harbour Hearth), beside 12 starting writers and film encoding, on a loaded machine (below). The old run went live 25 s after its
    scaffold; these went live 71 s and 107 s after theirs.
  - *Ledger & Line's 20 minutes* are four depth photo cuts (transformers.js, two at a time) that took 4–13 minutes each: the machine's 15-minute load
    average was 11.8 on 8 cores, it was swapping heavily, and the replica's database pool timed out for 30 s (Prisma P45028). Its pages' words waited
    on the cuts (`prepare_picture` returns the cut for the writer to look at).
- Run screenshots (interview card, film scenes, Approve, the build film from Design to the Ready card) showed no console errors in either run. A React
  Flow warning (node types not found, then "a new nodeTypes object") was logged once, in the overloaded minute; it needs `canvas.tsx` evaluated a second
  time (Fast Refresh), and no load of the Brief or Build view, direct or from Home, repeats it.

### 7.3 Found by the runs, and fixed
- The build film's Design scene drew blank cards until the Plan restated the look: it now starts from the Brief's prepared look (`foldSiteRun(…, prepared)`).
- "Built in" said two times (the head from the plan job's start, the Ready card from Approve): both say the film's time from Approve, and the head's
  clock counts from Approve, as its tooltip says.
- A page writer on a long errand said only "Words · Home" for minutes: its badge says the errand ("Words · Giving a photo depth", "Finding film clips",
  "Making a 3D model", `errandOf` in site-run.ts).
- The nav card cut the site's name ("Ledger…") and a link mid-word in a narrow stage: the name stays whole (to half the bar), and a link that doesn't fit
  is left out whole.
- The website window in a slim column showed an empty address (the app's rule hides the path for its signed-in chip): a website's keeps its path.
- The Ready card's sample-words example ("…prices on the menu") was a café's: it now fits any site.

### 7.4 Not done
- The mock's website interview is still the per-turn one, and the website e2e spec (`e2e/tests/site.spec.ts`, 99 tests) and `interview-turn.spec.ts`
  test the old screens (the Brief's map, one question a turn, the FlowMap build). They need rewriting around the canvas, the drawer and the build film.
- The API's per-turn helpers `applyPick` and `sayAsked` (`interview-ask.ts`) are unused by websites now; left for the cleanup with the mock.
- Next for speed: start the LOOK on the open run's recommended feel at round 1 even when the round asks about the look (most people keep the
  recommendation), and run it again only when an answer changes it; and measure the site's first compile on an idle machine.
