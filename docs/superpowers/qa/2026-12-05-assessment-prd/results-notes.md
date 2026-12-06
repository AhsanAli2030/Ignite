# Opsgrade: test notes (working file)

Local Studio project `opsgrade`, app on http://localhost:5686 (API :5687). Demo logins are in `specs/opsgrade/seed/users.json`.

## Run log

| Step | Result | Cost |
|---|---|---|
| Prompt v1 → interview (1 round, 3 questions) | Brief: 17 records, 26 screens; Studio said "coverage 100" | $0.60 |
| Free check of the Brief (`skeleton-check.ts --check`) | 8 errors, 8 warnings: attempt never scored, `$me` steps invalid, instructors see every learner | $0 |
| 5 correction messages to the interviewer | 0 errors; quiz taken with Studio's quiz player; instructors limited to their cohorts | $2.40 |
| Plan (Spec), paused for review (`STUDIO_THROUGH=off`) | 16 records, 86 pages, safety 4/4, no gaps, 231 s | $1.97 |
| Plan edit 1: spreadsheet import + audit log | 89 pages, 60 s | $0.71 |
| Build 1 | passed, 7 min; polish found 86 layout findings, 54 left (35 contrast) | $4.96 |
| Plan edit 2: five rule fixes found in testing | passed, 132 s | $0.71 |
| Build 2 | (running) | |

## Passed in build 1 (tested through the app's API and pages, as each role)

- Authoring: a quiz worth 0 points is refused; 8 real quizzes created as drafts; publish works (needs questions and an explanation).
- A learner cannot open a draft (404). The answer key is in no response a learner gets (list, detail, attempt).
- Scoring on the server, exact match: all right 10/10; all wrong 0; one question 2/10; multiple-answer over-selected = wrong; one of two = wrong;
  number as text or 2.0 = right; text ignores case and spaces. A learner sending `score: 10` gets 0. Attempts cannot be edited or deleted.
- Taking a quiz needs: active access (409 otherwise), the learner's own pathway (409), a plan with diagnostics for a diagnostic quiz (409).
- The quiz in the browser: timer, one question per step, progress bar; first question answered by keyboard only; result 8 of 10 (80%), correct.
- Instructor privacy: sees 1 of 3 cohorts, 11 of 22 learners, 32 of 47 attempts, all their own; another cohort's attempt or learner is 404;
  cannot edit or create attempts, cannot edit quizzes, gets no answer key, no payments, no problem reports.
- Learner is refused cohorts, access history, plans (create), granting access; another learner's attempt is 404.
- Payment (demo): activates access; renewal discount applied (175.99 → 140.79 at 20%); only the card's last 4 digits kept.
- Revoke stops access; access history rows written.
- Bookmark (once per quiz), private note (instructor of the cohort reads it, content admin cannot), problem report → triage board → fix needs a
  note → the learner is notified.
- CSV export follows what the role may see (admin 49 attempts, learner 26 own, instructor 12 learners). Search follows it too.
- Pages exist and load in 2–4 s: admin home, people, audit log, teaching home, cohort, studio board, quiz editor.

## Defects in build 1

| # | Defect | Fix asked |
|---|---|---|
| 1 | Two clicks on "Buy a plan" at once → two payments, two access records | plan edit 2 |
| 2 | "Grant access" without a plan fails ("Plan not found") | plan edit 2 |
| 3 | "Assign a quiz" to a whole cohort fails ("LearnerProfile not found") | plan edit 2 |
| 4 | Revoking one access record cuts the learner off though another is active | plan edit 2 |
| 5 | Import pages say "Spreadsheet import isn't switched on" | plan edit 2 |
| 6 | Attempt review shows only "Q1 … Q5" and the learner's answers: no question text, no right/wrong per question, no correct answers, no explanation | change request (text + explanation); right/wrong per question not possible |
| 7 | The learner's quiz list (API) includes other pathways' quizzes (taking one is refused) | change request for the page; the API rule is not possible |
| 8 | The quiz's explanation is readable by a learner before they take it | not possible (no "visible after" rule) |
| 9 | Learner dashboard: the two donut cards draw no ring and their legend spills out of the card | change request |
| 10 | Quiz page shows empty "No video yet / No recording yet" boxes to learners | change request |
| 11 | API path is `/quizes` (misspelt plural) | generator; not visible to people |

## Demo data (Studio's generator)

Generic and inconsistent: quiz questions are survey questions with no right answers, so every demo attempt scores 0%; a third pathway "Cloud
Operations Foundations 2"; domains attached to the wrong pathway and nested at random; "Starter 30 days" lasts 2 days; descriptions such as
"Elmstead. Ready to share with anyone who asks."; pathway and domain covers are generated placeholder pictures, not photographs. Only names can be
steered (the Brief's demo names). Real quizzes were entered through the app's authoring API (`content-quizzes.json`).
