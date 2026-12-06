# Technical Skills Assessment PRD, built by today's Studio: report

Date: 2026-12-05. Studio: local, unchanged code. App: **Opsgrade**, http://localhost:5686 (demo logins in `specs/opsgrade/seed/users.json`).

## Walkthrough video

`opsgrade-walkthrough.mp4` (7 min 48 s, 1440×900): a fresh private browser, signing in as a learner with no access (buys a plan,
takes a timed quiz, reviews, bookmarks, notes, reports a problem), an experienced learner, an instructor, a content admin and the platform admin,
with a caption naming the PRD requirement at each step. Recorded by `scripts/record-walkthrough.mjs`; all 43 steps passed.

## Verdict

Today's Studio produced a working exam-practice product from one prompt: 16 records, 89 pages, four roles, in two builds and about $16 of usage.
The core loop is real and safe: authoring, timed quiz, server scoring, review, access by plan, instructors limited to their own cohorts.
It does **not** meet the whole PRD. Of 126 checklist rows:

| Outcome | Rows |
|---|---|
| Built and tested | 38 |
| Built, page seen, not exercised | 10 |
| Built in a simpler form, tested | 33 |
| Partly built, defect open | 10 |
| Not possible with today's Studio | 30 |
| Outside Studio (ops) | 5 |

Every row with its result is in `checklist.md`. The prompt alone is not enough: Studio's first Brief had 8 errors that its own "coverage 100" did
not show, and they had to be corrected before the build. The recipe that works is in "How to repeat it" below.

## What works (tested as each role, through the pages and the app's API)

- **Authoring:** quiz builder with 8 question kinds; a 0-point quiz is refused; draft → published → retired; publishing needs questions and an explanation.
- **Hidden content:** a learner cannot open a draft; the answer key is in no response a learner or instructor receives.
- **Scoring on the server:** all right 10/10, all wrong 0, one question 2/10, over-selected or half-selected multiple answer = wrong, numbers by
  value, text without case. A forged score is ignored. Attempts cannot be edited or deleted.
- **Taking a quiz:** timer, one question per step, progress bar, keyboard works; result 8 of 10 was correct.
- **Rules at the door:** no active access, another pathway's quiz, or a diagnostic quiz without a plan that includes it are each refused by the server.
- **Instructor privacy:** an instructor sees 1 of 3 cohorts, 11 of 22 learners and 32 of 47 attempts, all their own; everything else is "not found";
  they cannot change attempts or quizzes.
- **Plans and access:** demo payment activates access; renewal discount applied; grant with or without a plan (no end date); revoke; access history;
  audit log with who, when, before and after.
- **Cohort work:** assign a quiz to a cohort (one assignment per learner) or one learner, due dates, learner marks done, instructor closes.
- **Quality loop:** report a problem → triage board → a fix needs a note → the learner is notified.
- **Admin:** people and invitations, plans, cohorts, pathways, expiring access, CSV export and search that follow each role's rights, spreadsheet import wizard.
- **Design:** one professional navy theme on every page, icons on every menu item and figure, side rail for staff, bottom dock for learners,
  clean phone layout, dark mode, a public home page with photographs and a practice-only notice.

## Open defects (in the generated app)

| # | Defect | Can Studio fix it today? |
|---|---|---|
| 1 | No "forgot password" link or page | Likely, by a change request (the API has reset) |
| 2 | The learner's quiz list also shows other pathways' quizzes (taking one is refused) | Page filter by change request; the API rule is not possible |
| 3 | The result page shows no right/wrong or correct answer per question, and no question text | No: a page cannot read the questions next to the answers (Studio said so) |
| 4 | The timer counts on the device only: it does not submit or block when time runs out | No |
| 5 | A double click on "Buy a plan" can pay twice (protection exists but the page sends no repeat key) | Generator |
| 6 | "Total points" is typed by the author; the score is recomputed if a quiz is edited later | No |
| 7 | The explanation can be read by a learner before the attempt (API) | No |
| 8 | Pricing table scrolls sideways on a phone; some section headings are oversized; accent is crimson, not the teal asked for | Change requests |
| 9a | The demo checkout page shows "Total US$0.00"; the payment itself is charged correctly (US$102.00 with the renewal discount) | Change request |
| 9 | Studio's polish pass left 54 of 86 layout findings (35 contrast) in build 1 | Partly |

## Demo data: Studio's weakest part here

Studio's demo generator wrote generic filler: quiz questions are survey questions ("How did you hear about us?") with no right answers, so every
demo attempt scores 0% and every chart is flat; a third pathway "Cloud Operations Foundations 2"; domains on the wrong pathway; a plan named
"Starter 30 days" that lasts 2 days; descriptions such as "Elmstead. Ready to share with anyone who asks."; pathway and domain covers are generated
placeholder pictures. Only names can be steered. The 8 real quizzes in the app (`content-quizzes.json`) are **my content, entered through the app's
authoring API**, not Studio's.

## Not possible with today's Studio (30 rows)

Question kinds beyond the 8 (grid, dropdown completion, matching, drag-and-drop, ordering, text or table selection, hotspot, multi-part, fixed-count);
linked scenarios; partial-credit, deduction and dependent scoring; frozen versions and version-exact review; assembling a test from unseen or
incorrect questions; autosave, pause and resume; highlights and crossed-out choices; adaptive tests; percentiles; item statistics and flags;
a media library; a real payment provider and webhooks; session limits.

## Defects found in Studio itself

1. The interviewer finished with "coverage 100" on a Brief that failed the generator's own check (8 errors).
2. The interviewer designed "start attempt → submit" although the kit's quiz player can only create the attempt; nothing warns about it.
3. A staff role cannot be limited to its own customers' rows; the only way is to make the role non-staff with self sign-up.
4. Demo data ignores field meaning (above).
5. After a plan edit and a second build, Studio expects the app on new ports (5688/5689) while the app still runs on 5686/5687: "Wake preview"
   fails and Studio shows the project as stopped. The app runs fine when started directly (`bun --cwd gen-projects/opsgrade dev`).
6. A plan edit that adds an Import page did not switch import on for the record (fixed by a second plan edit).
7. The API path for quizzes is `/quizes`.
8. Studio's local API file watcher stopped reacting to changes during the run.

## How to repeat it

1. Start a project with `prompt-v1.txt`; answer the three questions as in `interview-answers-1.json`.
2. Before approving, check the Brief: `bun studio/builder/src/skeleton-check.ts <brief.json> --write <scratch> --check`. Send
   `brief-fix-1.txt` … `brief-fix-5.txt` as messages until it shows 0 errors (`brief-final.json` is the result).
3. With `STUDIO_THROUGH=off`, approve; send `spec-edit-1.txt` and `spec-edit-2.txt`; approve the plan; build.
4. Change request `change-3.txt` (explanation on the result page).
5. Tests: `scripts/` (Playwright with the system Chrome; `t3` authors the quizzes, `t4`–`t12` are the checks).

## Cost and time

Interview and Brief corrections $3.0 · plan and two plan edits $3.4 · build 1 $5.0 (7 min) · build 2 $3.3 (2 min) · change requests $1.3 ·
total about $16.3. Elapsed about 1 hour 45 minutes including testing.

## Settings changed on this Mac

- `studio/api/.env`: `STUDIO_QUALITY=on` (was `off`), new line `STUDIO_THROUGH=off`.
- Studio Settings: visual review round on (was off).
- Studio's API runs from the assistant's shell, not from the `dev:studio` terminal.
