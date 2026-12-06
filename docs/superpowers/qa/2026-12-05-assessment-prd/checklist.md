# Requirement checklist: Technical Skills Assessment PRD → Studio

Source: `Technical_Skills_Assessment_PRD.docx`, version 1.0. One row per requirement, numbered by PRD section.

**Target** is what today's Studio is expected to deliver: **Full**, **Simpler** (a reduced form, described), **No** (Studio has no part for it today),
**Outside** (not part of an app's code; a person does it). **Result** is filled in after testing the generated app.

## 1–3 Product, scope, content model

| Id | Requirement | Target | Look for | Result |
|---|---|---|---|---|
| R1.1 | Browser-based service for a fictional Cloud Operations Foundations assessment | Full | App runs in the browser; pathway exists | Built, tested |
| R1.2 | Second pathway (Cybersecurity) can be added later | Full | Pathway is a record an admin can add | Built, seen, not exercised (admin "New pathway" page) |
| R1.3 | Never presented as an official certification | Full | No such claim on any page; a disclaimer on public pages | Built, tested (notice on home, sign-up, every footer) |
| R1.4 | Four kinds of people: independent learner, group learner, instructor, administrators | Full | Four roles with their own areas | Built, tested |
| R1.5 | Access bought (time-limited) or received through an institution | Simpler | Plan purchase; instructor or admin grant | Simpler form, tested |
| R2.1 | Responsive, original interface | Full | Desktop and phone screenshots | Built, tested (1440 px and 390 px) |
| R2.2 | Out of scope: native apps, flashcards, AI coaching, proctoring, white-label | Full | None of these built | Built, tested |
| R2.3 | 1,000 accounts planning figure, verified by load test | Outside | — | Outside Studio |
| R3.1 | Eight cloud domains | Full | Demo data has all eight | Partly: defect open: the 8 domains exist, but demo data hangs them on the wrong pathways |
| R3.2 | Cybersecurity domains configured independently | Full | Domains belong to a pathway | Built, tested |
| R3.3 | Items tagged by pathway, domain, subtopic, difficulty, reasoning skill (six) | Simpler | Tags on the quiz, not on each question | Simpler form, tested |
| R3.4 | Pathway pools isolated | Full | A learner of one pathway cannot see or open another's quizzes (page and API) | Partly: defect open: taking another pathway's quiz is refused (409), but the learner's list still shows them |
| R3.5 | Original content only | Full | Demo questions and pictures are original or licensed stock | Built, tested (the 8 real quizzes are mine, entered through the app) |

## 4–6 Learner experience

| Id | Requirement | Target | Look for | Result |
|---|---|---|---|---|
| R4.1 | Email and password registration and login | Full | Learner signs up and signs in | Built, tested (sign-in); sign-up page seen, not submitted |
| R4.2 | Password reset | Full | Reset flow works (dev mailbox) | Partly: defect open: no "forgot password" link or page was built |
| R4.3 | Profile and pathway selection | Full | Profile page; pathway chosen at sign-up or in profile | Simpler form, tested: profile page; pathway is not asked at sign-up |
| R4.4 | Role and entitlement checks on the server | Full | API refuses a learner with no access and a wrong role | Built, tested (409 without access, 403/404 for other roles) |
| R4.5 | Configurable time-limited plans | Full | Plan has price and length; admin edits them | Built, seen, not exercised (demo plan lengths are random: "30 days" lasts 2) |
| R4.6 | Renewals with optional non-stackable discount | Simpler | Renewal discount field on the plan, applied on renewal | Simpler form, tested (175.99 → 140.79 at 20%) |
| R4.7 | Instructor-issued access | Simpler | Instructor grants access to a cohort learner | Simpler form, tested: refused outside the cohort (404); inside not exercised |
| R4.8 | Administrator-managed indefinite access | Full | Admin grants access with no end date | Built, tested (after plan edit 2) |
| R4.9 | Optional inactivity expiry and reactivation for eligible plans | Simpler | Admin reactivates expired access; no inactivity timer | Simpler form, tested: Reactivate move exists, not exercised; no inactivity timer |
| R4.10 | Hosted payment provider: checkout, renewal, verified webhooks | No | Demo payment only | Not possible today |
| R4.11 | Entitlement activated once per confirmed payment | Simpler | Paying twice quickly gives one access | Partly: defect open: one payment when the request repeats its key; the page sends no key |
| R4.12 | Manual grants, extensions, audit records | Full | Grant and extend actions; history of changes | Built, tested |
| R5.1 | Guided practice: feedback after each item | Simpler | Practice mode; feedback after the quiz is submitted | Simpler form, tested: feedback after the whole quiz, not per question |
| R5.2 | Simulation: feedback after submission | Full | Simulation mode | Built, tested |
| R5.3 | Adaptive assessment (later release) | No | — | Not possible today |
| R5.4 | Timed or untimed practice | Simpler | Time limit per quiz | Simpler form, tested |
| R5.5 | Filter items: unseen, previously incorrect, bookmarked, all | Simpler | Quiz filters; bookmarked list; attempt history shows not-yet-taken | Simpler form, tested |
| R5.6 | Choose domains, formats, length | Simpler | Filter quizzes by domain, mode, difficulty | Simpler form, tested |
| R5.7 | Length and time limits configurable per pathway | Simpler | Per quiz | Simpler form, tested |
| R5.8 | Simulation freezes item versions and scoring configuration | No | — | Not possible today |
| R5.9 | Navigation and remaining time shown | Full | Step navigation and countdown | Built, tested |
| R6.1 | Bookmarks | Simpler | Bookmark a quiz | Simpler form, tested |
| R6.2 | Private notes | Simpler | Notes on a quiz, private to the learner (and their instructor) | Simpler form, tested |
| R6.3 | Text highlighting | No | — | Not possible today |
| R6.4 | Eliminated-choice markings | No | — | Not possible today |
| R6.5 | Item-quality feedback | Full | Report a problem with a question | Built, tested |
| R6.6 | Answers and annotations kept with the attempt; visible to assigned instructors under a privacy notice | Simpler | Answers on the attempt; privacy notice shown | Simpler form, tested |
| R6.7 | Autosave and recovery after a lost connection | No | — | Not possible today |
| R6.8 | Pause and resume where policy permits | No | — | Not possible today |
| R6.9 | Timer, submission and navigation rules per mode | Simpler | Countdown; submit | Partly: defect open: the timer counts on the device only; it neither submits nor blocks |
| R6.10 | After submission: per-item points, correct responses, explanations, resources | Simpler | Review page: right and wrong, correct answers, explanation, resources | Partly: defect open: total points, own answers and the explanation (after change 3); no right/wrong or correct answer per question |
| R6.11 | Historical review reproduces the version attempted, with annotations and timing | No | Review shows the quiz as it is now | Not possible today |

## 7–9 Assessment engine

| Id | Requirement | Target | Look for | Result |
|---|---|---|---|---|
| R7.1 | Single-answer selection | Full | Authored, taken, scored | Built, tested |
| R7.2 | Multiple-answer selection (unrestricted) | Full | Authored, taken, scored | Built, tested |
| R7.3 | Multiple-answer with fixed count | No | — | Not possible today |
| R7.4 | Grid items | No | — | Not possible today |
| R7.5 | Dropdown completion and matching | No | — | Not possible today |
| R7.6 | Drag-and-drop placement and ordering | No | — | Not possible today |
| R7.7 | Text or table selection | No | — | Not possible today |
| R7.8 | Structured multi-part answers (issue, action, evidence) | No | — | Not possible today |
| R7.9 | Numeric entry with tolerance | Simpler | Number question, exact match | Simpler form, tested |
| R7.10 | Image-region selection | No | — | Not possible today |
| R7.11 | Sequence ordering | No | — | Not possible today |
| R7.12 | Items with diagrams, logs, audio or video | Simpler | Media shown above the quiz's questions | Built, seen, not exercised |
| R7.13 | Keyboard alternatives to pointer-only interactions | Full | The quiz can be taken with the keyboard alone | Built, tested (first question answered by keyboard) |
| R7.14 | Time-series interpretation with monitoring data | Simpler | A chart picture as the quiz's diagram | Built, seen, not exercised |
| R7.15 | Linked scenario sets with staged evidence | No | — | Not possible today |
| R8.1 | Exact-match scoring | Full | All right, all wrong, part answered | Built, tested (8 cases) |
| R8.2 | Additive partial credit | No | — | Not possible today |
| R8.3 | Deduction-based partial credit with zero floor | No | — | Not possible today |
| R8.4 | Dependent-response scoring | No | — | Not possible today |
| R8.5 | Max points, policy, key and version stored per item | Simpler | Points and key per question | Simpler form, tested |
| R8.6 | Rules validated at authoring | Simpler | The builder refuses a choice question with no answer | Simpler form, tested (0 points refused) |
| R8.7 | Scoring on the server, deterministic | Full | Score set by the server; a learner cannot write it | Built, tested (a forged score is ignored) |
| R8.8 | Earned and available points aggregated consistently | Full | Score and total match the questions' points | Partly: defect open: "total points" is typed by the author, not added up from the questions |
| R8.9 | Past attempts not reinterpreted after an item revision | Simpler | An attempt keeps its stored score after the quiz is edited | Not possible today: the score is worked out from the quiz as it is now |
| R9.1 | Explanations per option or component, with media and a learning summary | Simpler | One explanation per quiz, rich text | Simpler form, tested |
| R9.2 | Report: points, item credit, duration, difficulty, by domain, subtopic, reasoning skill | Simpler | Dashboard by domain and skill; duration on the attempt | Simpler form, tested: by domain and skill; no duration |
| R9.3 | Filters for incorrect and bookmarked items | Simpler | Bookmarked quizzes; attempts sorted by score | Simpler form, tested |
| R9.4 | Historical progress | Full | Trend of scores over time | Built, tested (flat in the demo: every demo attempt scores 0) |
| R9.5 | Population timing comparisons and percentiles only with enough data | No | — | Not possible today |
| R9.6 | Diagnostic estimates labelled; no claim of exam equivalence | Full | "Practice estimate" label | Built, tested |

## 10–12 Diagnostics and instructors

| Id | Requirement | Target | Look for | Result |
|---|---|---|---|---|
| R10.x | Adaptive assessment (estimate, selection, stopping rules, calibration, outcome) | No | — | Not possible today |
| R11.1 | Reserved item pool excluded from routine practice | Simpler | Diagnostic quizzes not in the practice list | Simpler form, tested: labelled Diagnostic in the same list; taking is refused without the plan |
| R11.2 | Fixed-form diagnostics to a blueprint, including scenarios | Simpler | Authored diagnostic quizzes | Simpler form, tested |
| R11.3 | Plan entitlements control attempts | Simpler | Only plans with diagnostics can open them | Simpler form, tested (409 without diagnostics in the plan); no attempt count |
| R11.4 | Performance against an internal benchmark | Simpler | Score shown against a pass mark, if built | Not possible today (no pass mark was built) |
| R11.5 | No answer exposure before submission | Full | Answer key absent from every response before submit | Built, tested (no key in any learner response) |
| R12.1 | Instructors restricted to assigned learners and groups | Full | Another cohort's learner returns nothing (page and API) | Built, tested (1 of 3 cohorts, 11 of 22 learners, 32 of 47 attempts; others 404) |
| R12.2 | Review of attempts, answers, notes, highlights, eliminated options, timing | Simpler | Attempts, answers, notes, timing | Simpler form, tested |
| R12.3 | Assignments from a question selection or saved template | Simpler | Assign an existing quiz | Simpler form, tested |
| R12.4 | Assign to individuals or cohorts with due dates; track submission status | Full | Assignment with due date and status | Built, tested (after plan edit 2: 11 assignments for a cohort of 11) |
| R12.5 | Cohort comparisons; weak-area summaries by domain and skill | Simpler | Cohort page charts | Simpler form, tested: attempts per learner chart |
| R12.6 | Instructors cannot edit learner responses | Full | API refuses an instructor's write to an attempt | Built, tested |

## 13–15 Administration and content

| Id | Requirement | Target | Look for | Result |
|---|---|---|---|---|
| R13.1 | Format-specific authoring forms with validation, key, scoring choice, preview | Simpler | Quiz builder with question kinds and answers | Simpler form, tested |
| R13.2 | Numeric tolerances, hotspot regions, ordering keys | No | — | Not possible today |
| R13.3 | Media attachments and text alternatives | Simpler | Upload a diagram, log, audio, video; alt text if built | Built, seen, not exercised |
| R13.4 | Rich explanation editor | Full | Rich text editor on the explanation | Built, seen, not exercised |
| R13.5 | Reusable media library | No | — | Not possible today |
| R13.6 | Linked scenarios with shared context and staged evidence | No | — | Not possible today |
| R13.7 | Spreadsheet import with row-level errors | Simpler | Import of flat records (by spec edit); not of questions | Simpler form, tested: wizard page live for domains and resources (after plan edit 2); no file run |
| R13.8 | Draft, published, retired | Full | Lifecycle; learners see only published | Built, tested |
| R13.9 | Immutable published versions | No | — | Not possible today |
| R13.10 | Separate diagnostic-pool designation | Full | Diagnostic mode | Built, tested |
| R14.1 | Search accounts, review activity and access status | Full | Admin account list with search | Built, seen, not exercised (People page with search) |
| R14.2 | Grant or extend entitlements; reactivate | Full | Admin actions | Built, tested |
| R14.3 | Administrator, instructor, learner permissions enforced | Full | Role checks per area | Built, tested |
| R14.4 | Configure plan duration, price, provider ids, discount, diagnostic quotas | Simpler | Plan fields (no provider ids, no quota count) | Simpler form, tested |
| R14.5 | Create cohorts, assign instructors, enrol learners | Full | Cohort admin | Built, seen, not exercised |
| R14.6 | Pathway settings without code changes | Simpler | Pathway and domain records editable | Simpler form, tested |
| R15.1 | Item feedback triage queue with status, reviewer notes, link to the item | Full | Kanban board | Built, tested (a fix needs a note; the learner is told) |
| R15.2 | Item usage, average points, duration, discrimination | Simpler | Attempts and average score per quiz; no discrimination | Built, seen, not exercised |
| R15.3 | Anomalous items flagged for human review | No | — | Not possible today |
| R15.4 | Active users, enrolments, expiring access, transactions by plan, outcomes | Simpler | Admin reports | Built, seen, not exercised (admin home: expiring access, figures) |
| R15.5 | Permission-controlled CSV exports | Simpler | Export on lists a role may see | Simpler form, tested (admin 49 rows, learner 26 own, instructor 12) |
| R15.6 | Payment reconciliation separate from scoring | Full | Payments and attempts are separate records | Built, tested |

## 16–18 Architecture, privacy, delivery

| Id | Requirement | Target | Look for | Result |
|---|---|---|---|---|
| R16.1 | Web frontend, API, relational database | Full | Generated app has all three | Built, tested |
| R16.2 | Object storage, background workers | Outside | Files on disk; timers exist | Outside Studio |
| R16.3 | Dev and prod environments, infrastructure in version control, deployment checks, managed secrets, deploy/rollback/recovery docs | Outside | — | Outside Studio |
| R17.1 | Least privilege, secure sessions | Full | Deny by default; httpOnly cookies | Built, tested |
| R17.2 | Rate limits; audit trail for admin actions | Simpler | Built-in rate limits; history on access changes | Simpler form, tested (audit log: who, when, before and after) |
| R17.3 | Encryption at rest, restricted database network, daily backups, restore tests, retention and consent policies | Outside | — | Outside Studio |
| R17.4 | No payment card details stored | Full | Demo payment keeps no card number | Built, tested (last 4 digits only) |
| R17.5 | Unpublished content protected by server-side authorisation | Full | A learner's API call for a draft quiz is refused | Built, tested |
| R17.6 | Session limits, watermarking (optional) | No | — | Not possible today |
| R18.1 | WCAG 2.1 AA: keyboard, focus, labels, contrast | Simpler | Keyboard path through sign-in and a quiz; contrast spot-check | Partly: defect open: keyboard path works; Studio's polish left 54 layout findings, 35 of them contrast |
| R18.2 | Automated tests: scoring, access control, webhooks, recovery, versions | Simpler | Studio's own safety checks pass (access control) | Simpler form, tested (Studio's 4 safety checks passed) |
| R18.3 | Browser, load and security checks; latency and availability targets | Outside | — | Outside Studio |

## Design (Ahsan's request)

| Id | Requirement | Target | Look for | Result |
|---|---|---|---|---|
| D1 | Professional, consistent theme | Full | Same colours, type and spacing on every page | Built, tested: one theme on every page; section headings are oversized on some pages |
| D2 | Pictures | Full | Photographs on the public home and pathway pages; cover pictures | Partly: defect open: 2 photographs on the home page; pathway and domain covers are generated placeholders |
| D3 | Icons | Full | Icons in menus, stats, domains, features | Built, tested (15–80 icons a page) |
| D4 | Works on phone | Full | No overlap or cut-off text at 390 px | Partly: defect open: clean at 390 px except the pricing table, which scrolls sideways |
| D5 | Light and dark | Simpler | Dark mode if the look includes it | Built, tested (dark mode switches) |
