# The app-generator branch merged into the Studio branch

Date: 2026-11-22. Branch: `abdulrehman/2026-11-22-ahsan-merge` (one merge commit).

- Ours: `abdulrehman/2026-11-05-studio-redesign` at `84b7c811` (641 commits since the base).
- His: `origin/ahsan/2026-11-14-app-generator` at `5daa526c` (51 commits since the base).
- Base: `3c60e43e` (2026-11-05).

The rule for this merge, in the person's words: his work comes in; for Studio, our work is the base and his is
integrated into it; where he has something ours lacks, it is integrated; no needed work is lost.

This file says what came in, what was decided where the two sides could not both stay, what waits, and what was
checked. The full list of his Studio UI work against ours is in `2026-11-22-app-generator-merge-inventory.md`.

## 1. What came in whole

- **The engine** (`tools/modctl`, `docs/app-spec`): kit elements 45 to 123, the platform features, the compiler
  changes, his specs (`specs/**`, 2,160 files) and their goldens.
- **The builder's runners** (`studio/builder`): Spec and Build as one run (`spec-run --through`, `pages-run --follow`,
  the hand-over files `data.ready`, `sitemap.done`, `spec.end`), the look prepared before Approve (`--mode prelook`),
  recipes, live rounds, mappers, `screens-repair`, websites in one run, Explore (a site read from a URL) and its guard,
  the design library, film, depth and WebGL kits, the bench.
- **The API's new work** (`studio/api`): the `LOOK` and `EXPLORE` job kinds, the companion Build, the one-run approval,
  a site made from a URL, the look and demo rows saved into the Brief, kit uploads (clips, models), seeded logins,
  the three-pass crawl and the journeys proof.
- **Shared types** (`studio/shared`): the skeleton Brief (`skeleton`, `actions`, `chat`, `look`, `notNeeded`) and its
  two generators, the `components` coverage dimension, the site kit (`experience`, `kit`, `prepared`), site needs.
- `studio/sitekit`, `studio/design-library`, `site-research/`, `gen-projects/ember`, his design notes.

## 2. What stayed ours

- The whole Studio web app: every page, Kiln, the creature, pointing and comment mode, the mock, the tests.
- The interview: one question a turn (`POST :slug/messages`, our events, our `Message` columns, our prompts, the
  direct Claude API turn). Our site interview service stays; his branch deleted it.
- One guarded writer for the Brief row (`studio/api/src/studio/brief-write.ts`, `rev`). His ten direct writes go
  through it. `writeBriefRow` is new: a `rev`-guarded write of a `LOOK` result into a given version.
- Models and efforts from env only (`studio/builder/src/models.ts`). No model name is written in the API or the
  builder. His roles were mapped to the slots that exist (JUDGE, PLAN, BUILD, FIX, CHANGE; SMALL, GENERATE); no slot
  was added. His page writers ran on Opus with per-page efforts: they run on the BUILD slot now.
- The QA crawl never gets the API key (`crawlEnv` covers his new crawl passes and `proveJourneys`). `interview-key`
  is never stored as a billing value.

## 3. Where both could not stay, and what was chosen

| Place | Chosen | The other side |
|---|---|---|
| The pointing prop in generated apps | Our prop is renamed `mark` to `studio`. The DOM attribute `data-studio` is unchanged. | His chart keeps its own `mark` (`column`, `area`, `line`), which specs use. |
| `openQuestions` in a Brief | Ours: objects (`text`, `label`, `about`, `fact`). | His code that wrote strings (Explore) writes objects now. |
| `applyPatch` | Ours (`walkPatch`, `PatchConflict`, `settledQuestions`). | His version did the same walk without removals. |
| Coverage | Both: our stages and `questionsLeft`, his eleventh dimension `components`. | See 5.1. |
| The interview runner, service, routes and prompts | Ours. | See 4.1. |
| Uploads | Ours: `:slug/assets*`. | His `/site/assets*` is not served. |
| `(CURDATE())` in a Prisma default | Our spelling (a test of ours pins it). | His `(curdate())`: the same in MySQL. |
| His 56 new kit elements | Each takes the `studio` prop on its root, so pointing lands on it. | They took none. |

## 4. What waits (nothing here is lost: each piece is in the tree or in git)

### 4.1 His batched form interview (in git: `git show 5daa526c:<path>`)

- `studio/builder/src/interviewer.ts`: `ask_batch`, `formProblem`, the modes `opening` and `legacy`, the finish guards
  (every role has a sign-up, sign-in was asked, the one-liner is not the raw request, the skeleton has no problems;
  `skeleton` set to 0 after two failed tries).
- `studio/builder/src/site/interviewer.ts`: the kit choice (`kitContext`, `kitProblem`), needed facts as form questions.
- `studio/builder/prompt/interviewer.md` and `prompt/site/interviewer.md`: his sections (the skeleton, sign-in and
  accounts, what Studio's apps can and cannot do, the kit, facts).
- `studio/api/src/studio/interview.service.ts`: `run`, `once`, `deliver`, the live channel.
- Routes: `POST :slug/answers`, `POST :slug/interview/retry`, his `GET :slug/interview/events`.
- `studio/api/src/studio/projects.service.ts`: `addAnswers`, `interviewState`, `holdBrief`.

The shared types, the `Message.form` column and the web client functions for it are in the tree, unused.

**What this costs today.** The one run starts only from a Brief with `skeleton: 1`. Our interview does not write the
skeleton, so an app from our interview takes the two-step path (Spec, Approve spec, Build), which his branch keeps.
A site from our interview does not get Studio's own kit choice: it gets what the person asked for.

**What makes our interview write a skeleton** (the next piece of work):
1. Prompt: his section "The skeleton: the data model and the workflows, decided here" as an addendum to ours, with
   his sections on sign-in and on what apps can and cannot do. No tool change: `update_brief` already reaches the keys.
2. Guards as plain functions on our wrap-up: `skeletonProblems` is empty (the check exists already and is reported),
   every role has a sign-up, sign-in was asked, the one-liner was rewritten.
3. The fallback: after two refused wrap-ups with skeleton problems left, set `skeleton` to 0.
4. A real run to measure it (questions asked, tokens a turn, the Brief it writes), before it is the default.

### 4.2 His Studio UI (in the tree, not compiled, not on any page)

His UI is drawn with the old Studio components, which our tree no longer has (shadcn `components/ui`, `primitives`,
the full `foldBuild`, the old stylesheet). 20 files do not compile here. They are listed in the `exclude` of
`studio/web/tsconfig.json`; each leaves that list when it is redrawn in Kiln:

- the Build theater and the Site theater (`components/studio/theater/**`, `lib/studio/theater/**`, `run/**`);
- the Brief sheet and sections, the skeleton view (`brief/brief-sections.tsx`, `brief-sheet.tsx`, `skeleton.tsx`);
- the build card, the site build card, the question form, its stream hook (`interview/*`);
- Explore and "from a URL" (`site/explore.tsx`, `from-url.tsx`, `site/brief-sheet.tsx`), `spec/sitemap-view.tsx`.

His files that compile are in the tree as they are: the kit summary and uploaders, the avatar, the ERD and workflow
models, `one-run.ts`, `skeleton.ts`, `brief-prep.ts`, `use-approve-and-build.ts`, `explore-state.ts`, four mock routes,
the Explore mock. His rules for them are one labelled block at the end of `globals.css`; no rule of ours changed.

Left in git, because ours stayed in the same file: his full `foldBuild` (`components/studio/build/build-state.ts`) and
his `PageSketch` (`build/page-sketch.tsx`). The theater needs both.

The 28 old-tree files he changed and ours had deleted stay deleted. What he changed in each is in the inventory,
section A.

**The order the inventory proposes** (most valuable first): the look and demo data on the approval card; the one run
in our Build view, then the theater's scenes; the page check with "Fix it" (ours already has the data and draws none
of it); typed-fact questions; a website from a URL; the website kit; Brief sections for sign-in, components and the
data model; `ScreenPage.map.sections` for the plan zoom; websites in one run.

### 4.3 The person's rulings his work asks for

1. One question a turn (ours), or his form of up to ten. Only one can be the engine.
2. Plan approval: his one run has none. Ours says "Approving the brief does not approve the plan".
3. His drawn agent avatar is a third character; ours shows Gather and Bisque only.
4. The theater's motion (draws of 400 to 900 ms, camera flights, a 45 s show) against our rule that heat is the only
   slow motion; its agents rail shows model names, which ours does not.
5. `site-research/` (451 files, 244 MB: two captured sites of other companies) and `gen-projects/ember` (216
   generated files) are now in this branch's history.

## 5. Things to know

### 5.1 His coverage scoring is the scoring now, and it paces our interview

`studio/shared/src/coverage.ts` merged with no conflict: he changed lines ours had not. Every Brief scores differently:

- **Rules**: one rule counts in full (ours: three). **Roles**: one described kind of person counts in full (ours: 60%).
  **Demo data**: as many personas as there are roles, two at most. **Alerts and reports**: full when the interview
  decided the app needs none (`notNeeded`). These make a Brief ready sooner, so our interview asks less about rules.
- **Components**, the eleventh dimension (weights sum to 106 and are scaled): a Brief whose words ask for a component
  that is not recorded under `components` loses up to six points. The detector reads words: "One row per person per
  day" (an attendance record) reads as a schedule.

Our mock briefs: tidemark 93 to 88, harbour 91 to 86, northwind-kitchen 97 to 91, fieldnote 37 to 41 (its count of
questions left: 6 to 5). Our interviewer is told the catalogue now (an addendum in `interviewer.ts`) and its report
names the unrecorded components, so it can record them. None of this was measured in a real interview. Briefs made
before the merge score differently on the real server from the first read. The person's ruling: keep his scoring
(as merged), or keep ours and take only `components` and `notNeeded`.

### 5.2 Other

- A `LOOK` result that lands in the instant of an Approve gives the usual "the brief changed" answer; the person
  approves again.
- The docked chat's mark is one past the end of the manifest's footer list. `pattern`, `grain`, `gradientField` and
  `shaderField` take the prop and show no mark (decorative, no pointer events).
- `studio/builder/src/site/model-source.ts` runs `bunx @gltf-transform/cli@4.5.1`, which fetches from npm at run time.
- `interview-bench.ts` and `studio-e2e.ts` speak his form protocol and do not run against our interview.
- His `seedExplored` mock project ("larkinreed") is exported and not seeded: Home's specs count the projects.

## 6. The real server (nothing here was done)

By hand, after a dump, before the update (`update.sh` stops at the changed schema):

```sql
ALTER TABLE `UsageEntry` MODIFY `stage` ENUM('INTERVIEW', 'SPEC', 'BUILD', 'CHANGE', 'EXPLORE') NOT NULL;
ALTER TABLE `Message` ADD COLUMN `form` JSON NULL;
ALTER TABLE `BuildJob` MODIFY `kind` ENUM('SPEC', 'BUILD', 'CHANGE', 'EXPLORE', 'LOOK') NOT NULL DEFAULT 'BUILD';
```

Also: `STUDIO_CHROME` set in the conf (the default in `shoot.ts` is the macOS path), `ffmpeg` and `ffprobe` installed,
npm reachable. Optional keys: `PIXABAY_API_KEY`, `PEXELS_API_KEY`, `SKETCHFAB_API_TOKEN`, `MESHY_API_KEY`.
`STUDIO_THROUGH=off` keeps the "Approve spec" step for every app.

## 7. Checks on the merged tree

| Check | Result |
|---|---|
| `studio/api`: `tsc`, `bun test` | 0 errors; 620 pass, 1 skip, 0 fail |
| `studio/builder`: typecheck, `bun test`, no model name | 0 errors; 24 pass; none |
| `studio/shared`: `bun test` | 368 pass |
| `studio/web`: `tsc`, `bun test src` | 0 errors (with the exclude); 317 pass |
| `studio/sitekit`: `tsc` | 0 errors |
| Engine: plan goldens, view goldens, `views-negative`, `negative`, `data-scope` | 96/96, 15/15, 129/129, 54/54, 520/520 |
| Engine: `app:check` on nine apps (five of ours, four of his) | 0 errors |
| Builder self-tests (checker, axes, families, guard, ownership) | pass |

Four of our tests follow his changes on purpose: the closing-line test's scores (83 and 93 are 78 and 88 under his
scoring), the design seed's sentence (his "frame" axis), a fake database completed for his new reads, Fieldnote's
count of questions left in the browser suite (6 is 5).

**The browser suite is not finished.** The `desktop` project (1,072 checks, mock mode) was stopped by the machine
running out of memory after 701 checks: 691 passed, 10 failed. One is explained and followed (Fieldnote's count,
above). `app-view.spec.ts:713` (words sent while an image uploads) is a timing check and failed under a load average
of 12. Eight are in `resilience.spec.ts` (819, 884, 904, 912, 926 for build, app and site-brief, 936 for site-brief),
all in the last minutes before the stop; the run ended before it printed why. 371 checks did not run. The `creature`
project, the motion gates and `next build` were not run. They are owed before this branch goes into the Studio branch.

Failing before the merge on his side, not caused by it: `neutrality.ts` (23 hits on his branch; 9 more in our
`studio-point.ts` because he has specs named `website` and `wanted`); `tsc` over `tools/modctl/src` (71 errors on both
sides); `recipes --self-test` (43 of 263 combinations refused with "a list or a group can't be shown as text"; a plain
extract of his branch gives the same 43).

Not run: anything that needs Claude, a database or a running app (`*.api.ts`, `*.journey.ts`, `crawl.ts`, the benches,
a real interview, a real build).
