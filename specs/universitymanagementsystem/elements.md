# Elements

## A. Kit elements and blocks used

| Element / block | Where |
|---|---|
| `pageHeader` | Every desk page (eyebrow, serif title, lead, actions) |
| `queue` block | Enrolment requests — inline Approve / Reject |
| `kpi` block | Enrolment requests, My courses |
| `table` block (tabs, facets, search, row actions) | Enrolments, Students |
| `crud` block | Courses (registry), Programmes (+ *Admit a student* row action), Lecturers |
| `record`, `workflowActions`, `related`, `timeline` blocks | Enrolment, Course and Student records |
| `notifications` block | Inbox |
| `meter` | Course fill (queue page), course cards (My courses, catalogue) |
| `status` | Course fill rows, student request rows |
| `card` | Course catalogue, My courses |
| `tabs` | Catalogue by term |
| `dataTable` | Marks to enter, My timetable, Grades |
| `facts` | My studies (programme, year, credits, average) |
| `emptyState` | Admission pending banner, empty catalogue, no courses |
| `field`, `form`, `error`, `each` over `$auth.demoAccounts` | Sign-in and both sign-up pages |
| view fragments with params | `authPhoto` (three auth pages), `catalogue` (one per term) |

## B. Variants wanted

| Want | Fallback used |
|---|---|
| A `meter` that reads "38 / 40" in the bar itself | `label` template with `format: hidden` |
| A `queue` row showing a course-fill meter beside each request | Course fill panel beside the queue |
| `facts` with a relation shown as the related row's label on a principal load | Used as is; if it prints an id, swap the field for a text item |

## C. New elements the kit lacks

| Element | Why | Fallback |
|---|---|---|
| `weekGrid` (timetable) | A student's week as Mon–Fri columns from `schedule` strings | `dataTable` of course, when, room, credits |
| `gradeBadge` | A letter grade badge with its band | Plain grade label (decision 12) |

## D. Compiler and runtime gaps

| # | Gap | Effect here | Fallback |
|---|---|---|---|
| D1 | **Resolved 2026-11-13: the folder and manifest were renamed to `universitymanagementsystem`.** Originally: **`app.name` must match `/^[a-z][a-z0-9]*$/` and equal the spec folder name.** A kebab-case slug like `university-management-system` can never pass both. | `app:check` always reports 1 error, so `app:create` refuses to run. | Manifest uses `universitymanagementsystem`. Rename the folder and manifest file to that, or let the compiler accept kebab slugs (and derive the DB name and API prefix from a sanitised name). |
| D2 | Source Serif 4 isn't in `fonts.ts` | Heading face differs from the brief | Libre Baskerville |
| D3 | No role-specific row filter other than scopes | Students can read Draft courses through the API | Catalogue filters Open/Closed; `requestEnrolment.when = OPEN` |
| D19 | No field-level read permissions | Students' and lecturers' Enrolment rows expose every field (all their own) | Nothing sensitive is stored on enrolments |
| D20 | `$settings` unavailable in registration `after` steps | Staff code is a literal | `ASHCOMBE-STAFF-2026` in `lecturer-signup.workflow.json` |
| D21 | Console page `roles` don't gate rendering | Restricted pages would draw for every role | `roles` on every block and view node |
| D4 | Registration can't set relation fields (it writes `field`, not `fieldId`) | Programme can't be chosen at sign-up | Registry sets it with *Admit* |
| D5 | Scenario `each` varies only `with`, not `on` or `as` | 14 individual request steps; bulk work goes through by-number procedures | `addStudent`, `recordMark`, `admitStudent` |
| — | `app:check` scope warnings for Programme and Course | Intended shared reference data | Left as warnings |
