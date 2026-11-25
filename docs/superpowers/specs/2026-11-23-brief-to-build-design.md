# Brief to Build: no Plan step

Date: 2026-11-23. Branch: `abdulrehman/2026-11-23-brief-to-build`, cut from the merge of the app generator
(`2026-11-22-app-generator-merge.md`).

## 1. The ruling

*Superseded by `2026-11-24-plan-mode-interview-and-film-design.md` (for apps: the interview is one read and at most one round of questions, and what is made while the brief is made is prepared out of sight, then shown in the Build's film).*

The person's words: "we would also want to remove the plan step as we would like to go from the brief to build and
skip the unnecessary plan step and do the things in the canvas that we do in the plan step during the brief so that
we get fast things and things done while we are making brief." Also: the interview is ours (one question a turn); the
characters are Gather and Bisque only; our motion rules stay; "other things take care of yourself without messing the
UIUX."

What follows from it:

1. A project has three views: **Brief · Build · App**. There is no Plan view and no plan approval.
2. **Approve the brief starts the build.** Nothing waits for a second approval, for an app or a website.
3. What the plan stage put on the map is made **while the brief is made**: the data model and the workflows (compiled
   from the Brief's skeleton in under a second, no model call), the look and the demo rows (the `LOOK` job, as soon
   as the brief is open for review). The Brief view's map shows them.
4. What cannot be made before Approve (the pages of the site map, written by models) is made in the build, on the
   Build view's map, as the first thing the build does.

## 2. What exists already (from the merge)

- `studio/api`: Approve of a Brief with `skeleton: 1` queues a `SPEC` job approved at creation; the worker runs
  `spec-run --through` and starts the `BUILD` beside it (`startCompanion`, `ref` = the spec's id). A website's Approve
  does the same for every site not read from an address (`siteOneRun`). `LOOK` jobs: `jobs.prepareLook`, started by
  `lookAfter` in the controller when the brief is open for review, and again at Approve when the Brief changed.
- `studio/shared`: `skeleton/*` (`checkSkeleton`, `compileSchema`, `compileWorkflows`), `lookKey`, `demoKey`.
- `studio/web`: `lib/studio/skeleton.ts` (`compileSkeleton`: the Brief compiled in the browser into a `SpecState`),
  `lib/studio/brief-prep.ts` (`lookStateOf`, `demoStateOf`), `lib/studio/one-run.ts` (`oneRunOf`, `followsSpec`).
  None is used by a page yet.
- The map is one function for every stage (`buildMap`): `mapFromBrief` while there is no plan, `mapFromPlan` once the
  plan has pages. The Build view already draws `usePlan().map`.

## 3. What is built

### 3.1 The interview writes the skeleton (`studio/builder`, `studio/api`)

Our interviewer keeps its protocol (one question a turn, our tools, our prompts) and gains what makes a Brief
buildable in one run:

1. Prompt: his section "The skeleton: the data model and the workflows, decided here", with his sections on sign-in
   and on what Studio's apps can and cannot do, as an addendum to ours (`git show 5daa526c:studio/builder/prompt/interviewer.md`).
   `update_brief` already reaches the keys (`skeleton`, `actions`, `chat`, `notNeeded`, record fields).
2. Guards on our wrap-up, as plain functions: `skeletonProblems` is empty, every kind of person has a way to sign up,
   sign-in was asked, the one-liner is not the raw request. A refused wrap-up tells the model what is missing.
3. The fallback: after two refused wrap-ups with skeleton problems left, the Brief is written with `skeleton: 0` and
   the interview ends as it does today. Such a Brief is built in two jobs with no gate (3.2).
4. The skeleton costs the person nothing: no extra question is asked only to fill it. What the person did not say,
   Studio decides, as his prompt says.

### 3.2 No gate in the API (`studio/api`)

- A `SPEC` job that passes and is not approved yet is approved by the worker and its `BUILD` queued (the code of
  `approveSpec`), unless `STUDIO_THROUGH=off`. This covers a Brief without a skeleton and a plan changed in words. The
  one run (skeleton) is untouched.
- `POST :slug/spec/approve` stays for projects that were waiting at "Plan ready" before this change.
- No schema change. The statuses stay; `SPEC_READY` is passed through in an instant, or is an old project's.

### 3.3 The web: three views (`studio/web`)

*Superseded by `2026-11-24-plan-mode-interview-and-film-design.md` (for apps the Brief view is the canvas alone, playing the interview film, with the brief in a drawer at `?sheet=brief`; websites keep this section's split).*

**Views and status** (`lib/studio/views.ts`, the frame, Home, the command menu):

- `View` is `brief | build | app`. A link with `view=plan` opens Build when the brief is approved, else Brief.
- `READY`, `SPECCING`, `SPEC_READY`, `SPEC_FAILED` open Build. `READY` and `SPECCING` read "Building"; the live dot is
  on Build. `SPEC_FAILED` reads "Needs a fix". `SPEC_READY` reads "Ready to build" (an old project waiting).
- Build is locked with "Approve the brief first" until the brief is approved; App with "Nothing built yet".

**The Build view takes over the Plan view's work.** Same panel, same map, same split:

- The newest Plan run is attached to the map together with the build: what the app keeps fires and cools as it is
  planned, the pages take their places as the site map lands, and each page then fills as it is written. One
  character, one owner at a time: the plan's run has it until the first page is being written, then the build's.
- The head says "Building" from Approve on, with the build's clock; its counts are the build's.
- Simple: a press on a page zooms into it (`plan-page-zoom.tsx`, as it is). The composer's chip and what the words
  do there are as they were on the Plan view (a change to the plan, about that page or that part).
- Technical: the side pane has the checks and the log, and the spec (`plan-spec-panel.tsx`), switched by a Kiln `Seg`
  in the pane's head. A press on a piece opens its file in the spec, as it did.
- The thread: the plan's steps and the build's steps are one turn. "Approve the plan and build" shows only for a
  project that is at `SPEC_READY` (an old one); everywhere else the plan is its one line ("Planned · 8 pages").
- A change that needs the data model (`thread/change.tsx` `toPlan`) is sent as a change to the plan at once, and the
  panel goes to Build to show it. The person is not sent to another view to say it again.

**The Brief view's map is the plan's canvas, and it is planned while the person answers.** Today the Brief view draws
the map at the engine's `brief` stage: a strip per screen and the journey, no records. The Plan view drew the same map
at the `plan` stage: each page as a cell with its parts, the Sign in gate, and "What it keeps" (every record with its
details), each piece firing as it was planned and cooling when settled. That is what the Brief view's map does now,
during the interview:

- It is drawn at the `plan` stage, from the Brief as it is at this turn: the pages with their parts (from each
  screen's kind), the gate, and the records with their details from the compiled data model (`compileSkeleton`; the
  Brief's own fields while the skeleton does not compile yet).
- A piece is `raw` until the Brief says enough about it, fires when Studio writes it (the character's spark lands on
  it, as now), and is `planned` once settled. Nothing is shown planned that the Brief does not hold.
- Once the `LOOK` job has made the look for the Brief as it is (`lookStateOf`), the map takes it, and the records show
  the demo rows as example rows (`demoStateOf`). A look made for an earlier version of the Brief is not shown as this
  one's.
- How the Brief view is used does not change: the split and its folds, the lighting both ways between sentences and
  screens, a press on a screen opening its sentence, the answer previews (ghosts), the open questions' notes, the
  character's play. The plan stage fits the pane it has (it does at 655 px on the Plan view today).

**The approval card** (`thread/interview.tsx`): "The brief is ready to build", "Approve and build". Its facts add what
will be built, in the person's words: kinds of people, kinds of things, pages, and the look when it is ready (the
palette as swatches, Kiln's own). Approve opens Build.

**The mock** (`lib/mock/studio`): Approve starts a Plan job approved at creation and its Build (`ref`), their events
interleaved as the worker's are. The fixtures keep one project at `SPEC_READY` (the old state). A mock Brief carries a
skeleton, a look and demo rows where the specs need them.

**Not in this piece** (parked as the merge left them, each for its own design): the build theater, typed-fact
questions, a website from an address, the website kit, the page check with "Fix it", his Brief sheet. His drawn agent
avatar (`components/studio/avatar/*`) is removed from the tree: the characters are Gather and Bisque.

## 4. Decisions taken here, the person's to overturn

1. The page zoom and the spec live on the **Build** view, not the Brief view. A press on a screen in the Brief view
   lights its sentences and opens the first one; that stays. The zoom needs the planned pages, which are made in the
   build.
2. The site map (the pages, written by models) is not made before Approve. It would cost a model run for every change
   to the brief. The data model, the workflows, the look and the demo rows are.
3. His coverage scoring stays as merged: it scores the skeleton Brief this flow needs.
4. `site-research/` and `gen-projects/ember` stay in the tree as his branch has them: removing them would make the
   next merge from his branch conflict.

## 5. Checks before this lands

- Unit tests and typecheck of every package; the builder's self-tests.
- The browser suite whole (`desktop`, `creature`), then the motion gates, on a production build.
- One real interview and one real build from it (Sonnet 5.5, medium): the questions asked, the tokens a turn, whether
  the Brief carries a skeleton that compiles, the time from Approve to the app answering. Before the real server.

## 6. Measured

Two real interviews on the bench (`studio/builder/src/interview-bench.ts --case=property`: a maintenance portal for
rental flats; Sonnet 5.5 at medium; every question answered with what Studio proposed), 2026-11-23.

| | Run 1 | Run 2 |
|---|---|---|
| Questions, with the wrap-up | 12 | 7 |
| Cost (API-equivalent) | $0.78 | $0.44 |
| Time a turn | 10 to 16 s, one of 37 s | 10 to 21 s |
| `skeleton` | 1 | 1 |
| `checkSkeleton`, the generators | no problems; both ran | no problems; both ran |
| Roles, tables, workflows, screens | 3, 4, 2, 6 | 3, 4, 2, 7 |
| Coverage | 89% (lifecycles 50, components 0) | 100% |
| Answer previews dropped for their shape | 4 | 0 |

Between the two runs, two things run 1 showed were fixed:

- The previews of the sign-in question's answers were dropped ("`access.inviteBy.-`: value_json is not valid JSON": a
  bare role key where a JSON string was asked for). `readJsonField` reads a bare word as that text now. An alert's `to`
  written as a list is still refused, and the prompt shows its shape.
- Six of the twelve questions were about the work's steps, and the lifecycles stayed at 50%: coverage counted every
  record with a choice field as one that changes state (a contractor's trade). A Brief with its skeleton keeps a
  record's state in its lifecycle, so there the records that change state are the ones with a lifecycle or a field
  named for it. A Brief without a skeleton is scored as before.

The system prompt grew from 19 KB to 35 KB (it is cached from the second turn on). The first whole write of the
skeleton is the long turn (5,900 output tokens in run 1).

Both Briefs, compiled into a spec and held to the app generator (`skeleton-check.ts <brief.json> --write <slug>
--check`, which runs `app:check --scope=data`): 4 entities, registration, 0 errors, 0 warnings, each.

### 6.1 Two real builds from that Brief

The Brief of run 2, built twice through a Studio of its own (`studio/builder/src/bench.ts`, the API on a spare port,
a throwaway MySQL, Sonnet 5.5 at medium, the Claude subscription), 2026-11-23. The benchmark approves the brief the
moment it is written, so the look was still being made at Approve.

| | Build 1 | Build 2 |
|---|---|---|
| The look and the demo rows (`LOOK`, starts when the brief is open) | 55 s, $0.25 | 53 s, $0.19 |
| The plan (`SPEC`) | 57 s, $0.35 | 57 s, $0.31 |
| Of it: data model, workflows, look, check | 0.6 s, 0.7 s, 0.4 s, 1.3 s | 0.8 s, 1.0 s, 0.7 s, 1.7 s |
| First page written, from Approve | 49 s | 50 s |
| **Approve to the app answering, the look ready** | **2 min 50 s** | **3 min 54 s** |
| The same when Approve is pressed at once (it waits for the look) | 3 min 45 s | 4 min 48 s |
| Pages | 27 | 26 |
| Cost: look, plan and build | $2.35 | $3.44 |
| Refused pieces mended by fixers | 4 | 12 |

- There is no gate: the plan is approved at its creation and its build starts beside it (23 ms and 41 ms after it).
  The project is never at `SPEC_READY`.
- The data model and the workflows take under a second each, compiled from the Brief. The plan's 57 seconds are the
  pages of the site map, written by models. That is the part a person no longer waits to approve.
- From the first word to an app that answers, with the interview of run 2: about $2.80 to $3.90.
- The benchmark was written for a plan that waits for its approval. It follows the plan's own build now (`buildOf`).

Found by these runs, and mended: the check of every page after Ready (`tools/modctl/test/app/crawl.ts`) launched
Chrome from a path only a Mac has, so on any other machine it failed in a second with nothing visited (it did on
both branches before the merge too). It reads `STUDIO_CHROME` now, as the builder does. Build 2's check: 90 visits in
83 s, no errors.

Seen and left as it is: under load the build's own rendered check lost its browser part of the way (13 of 27 pages
not read in build 1). Its code says so and goes on (`app-quality.ts`). The machine was busy with other work.

## 7. As built

### 7.1 The API and the interview (`35025958`, `19d80bdf`, `5b20ab24`)

As sections 3.1 and 3.2 say. The order of statuses a page sees: an app with a skeleton goes `DRAFTING`, `SPECCING`,
`BUILDING`, then `LIVE` or `FAILED`, and never `SPEC_READY`. A Brief without a skeleton, or a plan changed in words,
passes through `SPEC_READY` for the moment between the plan's end and its build's row.

### 7.2 Three views (`a579104e`)

As section 3.3 says, with these decisions taken while it was built:

1. **A passed plan reads as being built for five seconds** (`views.ts` `shown`, `PLAN_GAP`). "Ready to build", its
   card and the plan's composer show only once the newest plan job has been over that long with no build after it: an
   old project, or a build the API refused to start. The project's `spec` summary carries the job's end (`endedAt`).
   Known limit: the five seconds are the API's time against the browser's clock. A browser more than five seconds
   ahead can read "Ready to build" in the moment between a plan's end and its build's row. The time cannot be read
   from the API's replies without the API exposing its `Date` header across origins.
2. **Which plan is on the build's map:** the one the turn's build was started from (its `ref`), or a plan newer than
   the build. A build made the old way, in two steps, keeps its picture.
3. **Who draws a piece** (`build-run.ts` `buildHas`): the build, once its page shows anything, else the plan. What the
   app keeps is always the plan's. A run that fails or stops shows its unwritten pages as the plan left them.
   (Changed in 7.7: a build made the old way draws the pages it has not begun as planned, never raw.)
4. **The plan's steps in the thread** stay above the build's while the plan runs, and for the rest of a visit that
   watched it. A plan only replayed on load folds to its one line ("Planned · 8 pages").
5. **A failed plan's head** says "Didn't finish", the build's word. The status says "Needs a fix".
6. **The spec's reads** begin when the Spec is first shown in the Technical pane, not at the press of Technical.
7. **"Try another look"** was on the plan's approval card. It is a row of the command menu for a live or sleeping
   app, and stays on the card of a plan that waits.
8. **A live app's words on Build** change the plan only while a page is zoomed into. Everywhere else they change the
   app, and a change that needs new data is sent to the plan by its card ("Change the plan").
9. The mock does not build a changed plan by itself: its edits wait at `SPEC_READY`, which keeps the old card checked.

Everything the Plan view offered, and where each item is now: only the gate as a step is gone.

### 7.3 Two checks that failed only on a production build

`app-view.spec.ts` (the Usage sheet opened from its address: the focus stayed on the page) and `home.spec.ts` (a
malformed picture) passed on `next dev` and failed on a production build. The first was the product's fault (7.6),
the second the check's (it counted a line React prints only in development). Both pass on both builds now.

### 7.4 Another look before Approve

"Try another look" was on the plan's approval card. With no plan step it is on the brief's card, for an app, beside the look's swatches.

**The API.** `POST :slug/brief/look` serves an app as it served a website (`jobs.anotherLook`, then `prepareLook(p, { another: true })`).
It queues a `LOOK` job with `LOOK_REQUEST` as its prompt, and refuses in plain words, queuing nothing: the brief approved, not open for
review, a job of the project queued or running (a `LOOK` one says "A look is already being made"), or no look made for the Brief as it is.
The worker passes `--another`. `spec-run --mode prelook --another` designs the look anew (the library is not asked) and draws away from
the look the Brief has (`historyWithLook`: that look counts as the app's newest draw, as `--mode look` counts the app's last one on disk
for a planned app); the demo rows are not made again while they fit. The new look goes into the Brief through its one writer with the
Brief's own key. A run that fails leaves the look that was there.

**Decisions**

1. **Approve is refused while another look is being made** ("Another look is being made: approve when it is ready"). The Spec uses the
   look the Brief has when its key fits, and the old look fits, so Approve would build with it while the new one landed in an approved
   Brief. (A website's Plan follows a design still being made, so Approve waits for it there. That is not changed.) The card holds
   Approve the same way (below), so the refusal is for a second tab or a direct call.
2. **A look being made again reads `preparing`** in `lookStateOf`, though the Brief still holds the old one: a card or a map never
   shows it as the look the app will wear. The Brief view's map takes its look off and puts the new one on as a ripple, as it does for
   a first look. `useJobs` waits for the Brief to be read again when a `LOOK` job has passed, so no page is told the look is made while
   its Brief still has the old one.
3. **The card** (`LookRow` in `thread/interview.tsx`): "Try another look" is Kiln's ghost button under the swatches, for an app whose look is
   ready. Pressed, the swatches' place says "Choosing another look" (the words of the plan's re-look step), the button and Approve are
   `aria-disabled` (focus stays where it was), Approve says why in its tooltip, and ⌘↵ does nothing. A refusal is a toast in the API's
   words; a run that fails is one toast ("Another look couldn’t be made. The look you had is kept.") and the card is as it was.
4. **A website's card does not offer it** in our web (its API does: `useAnotherLook` is the same call). It would take the design's colours
   from `prepared` (`siteLookKey` fits) in the same row, and `preparing` from a `LOOK` job marked as another; `SiteBuildCard` (his, unused) shows how.
5. **The mock** serves the route with the same refusals; its other look takes about eight seconds and turns through three palettes.
   `_scenario` has `look: 'again'` (one under way) and `look: 'fails'` (the next one comes to nothing).

Checked in `studio/api/test/look-after.test.ts`, `design-seed.test.ts`, `web/src/lib/studio/brief-prep.test.ts` and
`web/e2e/tests/brief-look-again.spec.ts`. The real run, on the test Studio (2026-11-23, the Brief of run 2): the first look took 70 s and $0.24 (orange, a
tinted canvas, editorial). "Try another look" answered 200 with a `LOOK` job, a second ask was refused ("A look is
already being made: wait for it, then ask for another"), Approve was refused ("Another look is being made: approve
when it is ready"), and the job passed in 61 s for $0.22 with a look that differs in every facet (red, one accent on a
plain canvas, luxury, other colours), the same key, and the demo rows untouched.

### 7.5 The new web against two real runs

The web was checked against the mock only until the two real builds of 6.1 existed. Opened against them (the test
API, the web not in mock mode, read only), it was wrong in ways the mock hid, because the mock's data was tidier than
a real run's. Each is mended at its cause, the mock now carries the real shape, and a check fails without the fix.

1. **Every page was drawn in the first role's lane.** A real plan's page says its area (`surface`), and the area says
   who it is for (`surfaces[...].access`); only the mock's pages named their roles. `mapFromPlan` reads the area
   now. The lanes of one real app went from 25, 0, 2 pages to 6, 4, 17. A page's sketch shows its own lane's menu.
2. **In Technical, a press on a piece opened no file**, and the pane showed `seed/catalog.json`. A real spec folder
   has nine files and no documents. A page opens `screens.json` at that page, a record or the Sign in gate the
   manifest at it; the manifest is shown first; every real file has a plain label; the pane turns to Spec only when
   the press found a file.
3. **The page zoom said "Then tells the [object Object]"** when a step named a person of the record, roles or a list.
4. **A sleeping app was asked whether it answers** on every open (a refused request in the console). And the thread
   said "It's running" of it: it says "It's built and asleep. Wake it to try it, then tell me what to change."
5. **The Technical head's cost left out the plan.** It is the turn's: the build and the plan it was started from.
   The look is not in it: it is made before Approve and every build of that brief uses it. The Usage sheet has all.
6. **At 390 wide the Build head's counts were cut** ("2."). The Follow switch's label gives way there.
7. **A record's row lost its name** on the Brief view's narrower map when its second text was long (an email).

Seen and left, for the person or for a later piece:

- A real plan has 26 to 27 pages, 16 or 17 of them one role's. The map is then taller than its pane and scrolls: the
  engine does not draw below 0.85 of its size (`flowmap.ts`). Wrapping a long lane into two columns, or a lower
  floor, is a design decision.
- The Usage sheet names models (in Simple too), prints the API's own labels for a call ("Spec run #2 · mapper 3"),
  and counts the look's calls under "Plan". As it was before this work.
- A sketch's menu is the lane's pages, not the plan's own menu (`plan.menus`), so it lists record pages too.
- Home's picture of a finished app is the API's screenshot: one was taken before the page had painted.
- Events the web does not show: the plan's and the build's `note`s in Simple ("Polished: 2 of 3 fixed"), the
  build's live `activity` line ("Writing 4 pages at once"). Nothing breaks. They belong to the build theater.

### 7.6 Found by the sweep of the remaining checks

- **On a production build the whole frame was hidden for about 0.35 s while a view's code loaded**, and a dialog
  opened from its address lost the focus (Esc did nothing). `next dev` hides it: the code is there before the focus.
  The cause: `next/dynamic` adds no boundary of its own, so a view's load suspended into the page's `<Suspense>`,
  which has no fallback, and React hid everything under it. The frame draws each view inside its own boundary now,
  with the pane's own loading state (`Waiting`, shown after 250 ms). Measured after: no hidden frame on any of the
  project's addresses or on a switch of tabs, and the pane's box does not move when the view arrives.
- Seen and left: the pointing layer inside a generated app sets its ring's colours only once the app's frame is
  300 ms old (`themeAt` starts at 0 in `studio-point.ts`, three copies: the mock's, the generator's runtime, the
  site kit's), so an aim in that first moment is drawn in the app's text colour. Not from this work.
- `creature`, `cinder`, `motion`, `sweep`, `site` and the shots specs hold the same behaviour on the Build view.
  Removed: the sweep scene of a live app's Plan view (the old link opens Build, which is swept).

### 7.7 The Build view starts as the Brief's canvas (`8df492e2`)

*Superseded by `2026-11-24-plan-mode-interview-and-film-design.md` (at Approve the Build performs what the film never drew: the database, the demo data, the look, then the site map, each gated on its real event; only the workflows carry over as done, and plan edits still perform nothing).*

Found by the journey's rehearsal: at Approve the Build view drew the map again from nothing (every piece raw, every
record at 0, no look), a second after the Brief view had shown it all planned and in the look. Behind a look still
being designed that picture stood for up to a minute. It contradicted the ruling: what is done during the brief is
done.

1. **One function draws the canvas for both views** (`lib/studio/brief/canvas.ts` `useCanvas`): the compiled data
   model, the example rows, each piece's state (`settledOf`), the look. Until the plan has pages of its own, the Build
   map is that canvas.
2. **The plan's run changes only what changes.** A table that is the one the Brief compiled does not fire (compared
   field by field, names and kinds). A look that is the one worn does not ripple. When the site map lands, a page that
   was a Brief screen keeps its place and state, a page new to the plan arrives and fires, a screen the plan has no
   page for leaves. Then the build fills each page as before.
3. **The thread's steps for a one run**, in the order they now happen: "Set up what the app keeps" and "Chose a look"
   done from the start, then "Plan the N pages", then "Check that it all fits together". A look still being made at
   Approve is the live step ("Choosing a look"): it is what the plan waits for. A Brief without a skeleton keeps the
   plan made by agents and its steps.
4. **A build made the old way in two steps** draws the pages it has not begun as planned (it drew them raw).
5. **The mock's one run is timed as a real one** (6.1): tables, workflows and look within the first second, the site
   map at about 16 s, the first page at about 19 s. It waits behind a look still being made, as the worker does.

Checked by a trace across the press (`build-plan.spec.ts`): the Build map's first frame equals the Brief map, and no
piece that was planned is ever raw, on Approve, on a reload in the middle of a run, on a second visit, for the old
waiting plan, a failed plan, and both kinds of two-step build.

## 8. The whole journey, once, for real

`studio/web/e2e/real/journey.real.ts` against the test Studio (the web not in mock mode, the API with the builder, a
throwaway database, Sonnet 5.5 at medium), 2026-11-23, on the final code. One sentence in ("A booking app for a small
dog grooming salon: owners book a slot for their dog, groomers see their day, the manager sets prices and opening
hours."), every question answered with what Studio proposed, through the page as a person would.

| | |
|---|---|
| Questions before the card said the brief was ready | 4, about 15 s each (12 to 20 s) |
| The card | "3 kinds of people · 5 kinds of things · 8 pages" |
| The look, from the brief being ready to its swatches | 68 s |
| "Try another look" | 64 s, all three colours changed, Approve held meanwhile |
| "Approve and build" to the first page written | 52 s |
| "Approve and build" to the app answering | 4 min 4 s |
| Pages built | 37, in all three roles' lanes |
| Cost, everything (interview, two looks, plan, build) | $3.62 ($0.31, $0.46, $0.45, $2.40) |

What it held, with nothing found wrong: at every turn the Brief view's map was at the plan stage with as many
records as the Brief had and nothing left firing; the Build map's first frame was the Brief's canvas (14 pieces
planned, none drawn raw, no record fired again); 33 pages new to the plan fired in and 5 of the Brief's screens left;
every page was seen firing and then built; one clock; no sign at any moment of a plan that waits ("Approve the plan
and build", "Ready to build" on Build); the zoom, the spec's files at the pressed piece, and the app answering in the
App view. No console error and no failed request in the whole run.

A first run of the script went twenty questions: once the brief is ready the open question offers things to add, and
the script took the first each time. It approves when the card says ready now, as a person does. That run's interview
(twenty turns, about ten cents each) showed the look is not made again for a small addition: seven `LOOK` jobs of
about a second and no cost followed the first.

Seen in it and mended: a record named "Opening hours" was shown as "Opening hourses".

## 9. The review before landing

An independent read of the whole range (`e41ec7d1..`), for what would be wrong for a person or lose state. Nothing
loses or corrupts state. Five things were wrong and are mended:

1. The command menu offered "Try another look" on a live website, where the API refuses it. It is an app's row.
2. Home, the switcher and the command menu applied `shown` in the query's `select`, which is not run again when the
   list comes back the same: a plan whose build was refused could read "Building" until another project changed. It
   is applied as the list is read.
3. A page new to the plan with the title of a Brief screen whose own page was also in the plan was drawn planned at
   once and never fired (`plan-run.ts` `carry`).
4. The composer still said "⌘↵ to approve" while Approve was held for another look.
5. A build Studio starts by itself when a plan passes (a Brief with no skeleton, a plan changed in words) carries no
   `ref`, so the Build head's clock went back to 0 and its cost dropped the plan when the build's row appeared. Such
   a build is the plan's turn (`one-run.ts` `builtAfter`: made within the gap of the plan's end, both times the
   API's).

Left as a known limit: the browser's clock against the API's (7.2.1).

