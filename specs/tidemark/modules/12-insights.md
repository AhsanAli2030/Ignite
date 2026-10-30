# Module 12 — Insights

> Part of the TIDEMARK spec. Written from the reference app's source (web `apps/web/src`, API `apps/api/src/modules`)
> and a look-only exploration of the running app. Evidence: *observed* = seen in the exploration (headings, buttons,
> table headers, screenshots); *(from code)* = read in the source; *(inferred)* = a deduction. No real data is
> reproduced: people, projects and figures are described by format only.

## Purpose & users

Insights is the read side of the product: it turns work items, time entries, attendance segments and the working
calendar into answers. It never writes, with one exception (an admin can remove a leave record from the attendance
day drill).

| Question | Screen / read | Who |
|---|---|---|
| Is this sprint on track, who carries it, at what priority? | `/pulse` (Executive Pulse) | Admin |
| Who was at work on which day, and did they log it? | `/presence` (Presence Matrix) | Admin |
| Who worked where, and how much of their attended time did they log? | `/workload` (Resource Utilization) | Admin |
| Who is over- or under-assigned against their availability? | `/workload-v2` (Resource Utilization v2.0) | Admin |
| Org attendance: worked vs required, punctuality, balance, data quality, leave | `/analytics` (7 tabs) | Admin |
| Exportable attendance tables | `/reports` (CSV / Excel / Print) | Admin |
| Is the backlog growing, what is it made of, how old is it? | `GET /backlog/trend|matrix|aging` | Signed-in |
| Cross-project health and who carries which project | `GET /portfolio/overview|workload` | Signed-in (own actuals only for non-admins) |
| What needs *me* now, what is stuck anywhere, what did I do this week? | `GET /me/attention` (home board) | Signed-in |

Roles: the reference app has two roles, `ADMIN` and `EMPLOYEE` *(from code)*. Every page in this module is
`ADMIN`-only both in the API (`@Roles('ADMIN')`) and in the client (`RoleGate`), except the three read models at
the end, which any signed-in user can call.

Navigation *(from code, observed)*: the sidebar is split into "modules" picked from a switcher. Resource Utilization
(v1 and v2.0) sits under the managers' module; Presence Matrix under the attendance module; Analytics and Reports
under the admin module. **Executive Pulse is parked**: its nav entry is commented out but the route still works by URL.

## Screen inventory

| # | Screen | Route / opener | Kind |
|---|---|---|---|
| 1 | Executive Pulse | `/pulse?project=<code>&sprint=<id>` | page |
| 1a | Person sprint sheet | click a person (assignee table, heatmap row) | side sheet |
| 1b | Work item drill | click an item (items card, any drill) | dialog, re-targets in place |
| 1c | Pressure cell drill | click a heatmap cell | dialog |
| 1d | Effort breakdown | Burndown → "Breakdown" | dialog |
| 2 | Presence Matrix | `/presence?start=<YYYY-MM-DD>` | page |
| 2a | Attendance day drill | click a matrix cell (also from Pulse and Workload) | dialog |
| 2b | Colour key | "What the colours mean" | popover |
| 3 | Resource Utilization (v1) | `/workload?from&to&mode&…filters` | page |
| 3a | Person workload drawer | click a person row | side sheet |
| 3b | Person presence dialog | drawer → "Show the days behind this figure" | dialog (matrix row for one person) |
| 4 | Resource Utilization v2.0 | `/workload-v2?from&to&mode&sprint&…filters` | page |
| 4a | Person plan drawer | click a person row | side sheet |
| 4b | Person work-items dialog | drawer → "Work items" card | dialog |
| 4c | Person presence dialog | drawer → attendance card | dialog |
| 5 | Analytics | `/analytics` (tab, period, bucket, year remembered) | page with 7 tabs |
| 5a | Employee time history | Employee time → click a bar / row | side sheet |
| 6 | Reports | `/reports` | page |
| 7 | Backlog trends panel | **not mounted on any route** *(from code)* | panel (orphan) |
| 8 | Home attention board | `/home` | read model consumed by Module 01/Home |

---

## Screens

### 1. Executive Pulse — `/pulse`

- **Role:** ADMIN. **Purpose:** delivery health of one project's one sprint.
- **State in the URL** *(from code)*: `?project=<project code>&sprint=<sprint id>`. A missing or stale URL is
  rewritten to a valid pair: the first project, and its default sprint = the running sprint, else the latest one
  already started, else the last one. Changing project resets the sprint to that project's default.
- **Layout** *(observed)*: page header "Executive Pulse" with, on the right, a **Project** select, a **Sprint**
  select (each option: sprint name + `YYYY/MM/DD – YYYY/MM/DD` + "· now" for the running one) and **Refresh**
  (spins while fetching; invalidates every `pulse` query). Body, top to bottom:
  1. **KPI band** (4 tiles, each with a meter and a foot line):

     | Tile | Value | Meter | Foot | Tone |
     |---|---|---|---|---|
     | Effort complete | `round(completed / target × 100)%`, "—" with no target | completed of max(target, completed) | "Xh of Yh target · estimate Zh" | — |
     | Stories done | `done/total` | done of total | "N stories missing estimates" or "N active · all estimated" | warning if any story lacks an estimate |
     | Remaining effort | hours | — | "N items missing estimates" or "of Xh estimated" | — |
     | Attendance | `ratePct%` | worked of max(required, worked) | "Xh worked of Yh required · Zh deficit" | warning if deficit > 0, else positive |
  2. **Burndown** (2/3 width): line chart, x = day of month, series *remaining* (solid, hours, stops before today)
     and *ideal* (dashed). Header action **Breakdown** opens 1d.
  3. **Team effort distribution** (1/3): bar list of logged hours per person, top 8, the rest folded into
     "Others (N)". Empty: "No time logged yet."
  4. **Sum of work per assignee**: filter box ("Filter people…"), view tabs **Integrated · By story · By task ·
     By state**. Capped at 8 people with "Show all N people / Show fewer". Empty filter: "No people match the filter."

     | View | Columns |
     |---|---|
     | Integrated | Assignee · Items · Estimate · Logged · Remaining · Share of team (bar) |
     | By story / By task | Assignee (expandable) · total; expanded rows list the groups (story or task title, kind icon, minutes) most-logged first |
     | By state | Assignee · New · Active · Done · Removed · Total |
  5. **Priority pressure** (people × priority heatmap): columns Person · Critical · High · Medium · Low · Items ·
     Logged; tabs **Breakdown** (each cell = share of that person's sprint minutes at that band; a row sums to 100%)
     and **Cumulative** (cells run up from Critical: "High & above" …; the Low column is always 100%; adds a **Team**
     totals row). Single-hue ramp legend "0 → 100% of their time". Cell tooltip: "name — band: Xh of their Yh (P%)
     across N items". Below: **Hours by priority** bar list (team time at each band / at band or above, with %).
     Capped at 8 people. Empty: "No time logged in this sprint."
  6. **Sprint work items**: **Tree / Flat** tabs; columns Item (kind icon, title, fold chevron in tree view) ·
     State · Assignee · Estimate · Logged · Remaining · Done (% bar).
- **States:** skeleton (band + 2 cards + table); error "Couldn't load the dashboard — Pick another sprint or
  refresh."; empty sprint shows the KPI band plus "Nothing scheduled yet — No work items in <sprint>. Assign items
  to this sprint in Work Items."
- **Drills** *(from code)*:
  - **1a Person sprint sheet** — header person + timezone; totals (estimate, logged, remaining, attended,
    required); the person's items (assigned or logged on), sorted priority first then most-logged, columns Item ·
    Priority · State · Est · Logged · Left; a **days** table (Day · Attended · Logged · Coverage bar). Working days
    always listed, off days only when something was worked or logged.
  - **1b Work item drill** — breadcrumb path (ancestors root-first), item metrics, children table, time entries
    (Person · Day · Minutes · Note). Clicking a child or an ancestor re-targets the same dialog. Uses the sprint
    being viewed as scope so a parent whose children slipped to another sprint does not read zero.
  - **1c Pressure cell drill** — person × band (or band-and-above) item list: Item · Priority · State · Their time ·
    Est · Left · Done; most-logged first.
  - **1d Effort breakdown** — "Sprint — logged Xh of Yh target"; per-story table Story · Estimate · Logged ·
    Remaining · Done; stories without estimates say "no estimate".

### 2. Presence Matrix — `/presence`

- **Role:** ADMIN. **Purpose:** every active employee × a 14-day window, independent of projects.
- **URL:** `?start=<YYYY-MM-DD>`; default = Monday of last week, so today falls in the second week *(from code)*.
  The view tab (Attendance / Coverage) is remembered per user, not in the URL.
- **Layout** *(observed)*: one 40 px control band (no page title; an sr-only H1) then a single scroller with a
  sticky header row and a sticky person column.
  - Band: ‹ "Earlier two weeks" · range label `YYYY/MM/DD – YYYY/MM/DD` · "Later two weeks" › (steps ±14 days);
    tabs **Attendance | Coverage**; a **holiday note** naming each holiday in the window (date + label; hidden when
    none); search ("Search employees", expands inline); **colour key** popover; Refresh.
  - Table: `PERSON` (avatar + name) · 14 day columns headed by weekday letter + day number (weekend / holiday columns
    dimmed, holiday name in the header tooltip) · a total column `WORKED / REQ` (attendance) or `LOGGED / WORKED`
    (coverage), amber when short *(observed)*.
- **Cell rendering** *(from code)*:

  | View | Status | Cell text | Tone |
  |---|---|---|---|
  | Attendance | present | worked `h:mm` | green |
  | | leave (full) | `L` | amber |
  | | half-leave (half or short leave) | worked `h:mm`, or `½` | violet |
  | | absent | `A` | red |
  | | off (weekend/holiday) | blank, or worked `h:mm` in green when someone worked that day | muted / holiday tint |
  | | future | blank | — |
  | Coverage | logged = attended | `100%` | darkest green |
  | | partial | `P%` | green ramp (light → dark by P) |
  | | over (logged > attended), or logged with no attendance | `P%` or `+h:mm` | red |
  | | nothing attended or logged | blank | muted |

  Key popover: attendance = Present, Leave, Half leave, Absent, Off, Holiday; coverage = "Logged 0 → 100% of
  attended" (ramp chip), Over, None, Holiday. Cell tooltip: `date — holiday · worked h:mm · logged h:mm`.
- **2a Attendance day drill** *(from code)*: title = person + date; description "Attendance segments vs logged work
  (gap over 1h flagged)". Metric band Attended · Logged · Gap (absolute; red when |gap| > 60 min; foot "attended
  over logged" / "logged over attended"). **Attendance segments** list: type chip (Office, Home, Break, Holiday,
  Full/Half/Short leave, Probation variants), `h:mm am – h:mm pm`, minutes (full leave shows "—"); admins see a
  **remove** button on leave segments ("Remove this leave record" → `DELETE` on the attendance record, toast
  "Leave removed", refreshes pulse, records and workload caches). Empty: "No attendance records — absent."
  **Logged work** list: item title, kind, minutes, note.
- **States:** skeleton block; error "Couldn't load the matrix — Try refreshing, or step to a different window.";
  search miss "No employees match "…"".

### 3. Resource Utilization (v1) — `/workload`

- **Role:** ADMIN. **Purpose:** people × projects of *logged* time, with each person's coverage of attended time.
- **URL** *(from code)*: `?from&to&mode=week|month|range` plus filters `projects`, `employees`, `bands`,
  `includeUnprioritised`. Filters are also remembered per user and restored when the URL carries none.
- **Toolbar** *(observed)*: window stepper (‹ label ›) for Week/Month, or a date-range picker for Range; mode menu
  **Week · Month · Range**; unit tabs **Hours | %** (percent = share of the person's *attended* time, so a row sums
  to their coverage); divider; "Search employees…"; filter pills **People** (multi, avatar, unfiltered minutes per
  person), **Projects** (multi, by code, minutes per project), **Priority** (Critical, High, Medium, Low, "No
  priority", each with its band range and minutes); Refresh.
- **Grid** *(observed, from code)*: sticky header; columns `EMPLOYEE` (sortable) · `COVERAGE` (sortable, sticky) ·
  one column per project (header = project code; tooltip name and team size), ordered heaviest first. Cells: hours
  or %; zeros blank. Coverage cell = window-level coverage verdict on the same ramp as the matrix (red `A` when
  nothing attended; red when over). Rows with no logged time carry an empty reason: "present, nothing logged"
  (amber), "absent or on leave", "no activity" (faint).
- **3a Person drawer:** capacity (required, present, logged) and per project: minutes, share (largest-remainder
  rounding so shares sum to 100), and the **item tree** (Epic → … → Task) with own and subtree logged minutes,
  effective priority (marked when inherited), estimate; items with no parent in an "unparented" group. A button
  opens **3b**, the person's own matrix row over the window, built from the same filtered rows so it cannot
  contradict the drawer's figure.
- **States:** skeleton; error "Couldn't load the workload…"; "Nobody to show — No one matches these filters. Try
  widening them." / "No employees fall in this window."

### 4. Resource Utilization v2.0 — `/workload-v2`

- **Role:** ADMIN. **Purpose:** v1's logged side plus **assigned** (planned) work against **availability**.
- **Toolbar** *(observed)*: same as v1 without the Hours/% tabs, plus **sprint mode**: the Projects filter is a
  project ⇄ sprint picker ("Search projects and sprints…", each project unfolds its sprints); picking a sprint sets
  the window to its dates, narrows Projects to its project, shows the sprint name in the stepper with a "Clear
  sprint" × ("Back to the month"), and the arrows step to the previous/next sprint.
- **Table** *(observed)* — one row per person, all sortable:

  | Column | Meaning |
  |---|---|
  | Employee | avatar + name |
  | Working days | working days in the window; a leave chip "Xh leave" when leave reduced availability |
  | Availability | required hours less leave (from the attendance summaries read) |
  | Assigned | prorated planned hours + a load pill `P%` of availability |
  | Attendance | attended hours (office + home) |
  | Logged | hours booked on work items |
  | Assignment | "Xh assigned of Yh available", bar with a tick at 100%, verdict + %, foot "N work items · M without estimate · Zh logged" |
  | Coverage | "Xh logged of Yh attended", bar, verdict + %, foot "Zh attended, not logged" / "logged beyond attendance" / "every attended hour logged" |

  Verdicts *(from code)*: Assignment = **Under-assigned** (< 70%), **Well-assigned** (70–100%), **Over-assigned**
  (> 100%), **No availability**. Coverage = **Fully covered**, **Partly covered**, **Not logged**, **Over-logged**,
  **Logged without attendance**, **Nothing attended**.
  With a project filter, people with nothing assigned or logged on it sink below a divider row: "N people with
  nothing assigned or logged on this project / these projects".
- **4a Plan drawer:** cards Availability · Assigned · Work items (opens 4b) · attendance (opens 4c); per project,
  each item's plan beside its logged time, items with no estimate badged "Assigned with no estimate, so it adds no
  hours". **4b Work-items dialog:** items grouped by reason — "No time logged", "No estimate" (counts as 0h), and
  "Estimated, with time logged"; each row shows its ancestor path. Empty: "Nothing assigned".
- **States:** as v1, plus "Couldn't load assigned work".

**v1 / v2 duplication** *(from code)*: both pages live side by side in the nav. `lib/workload-v2` is a copy of
`lib/workload` (range, URL, palette, copy, derive files byte-identical; schemas and prefs diverged); the v2
components re-implement v1's toolbar, filters, presence dialog and hours formatter. Both call the same
`GET /workload/summary`; v2 adds `/workload/assignments*`, `/workload/sprints` and the attendance summaries read.

### 5. Analytics — `/analytics`

- **Role:** ADMIN. Header "Analytics" with a **period** select (This month · Last month · Last 30 days · This
  quarter · Year to date · This year · Month… · Year… · Range… *observed*), plus **Weekly/Monthly** on Trends and a
  **year** select on Leave. Tab, period, bucket and year are remembered together per user.
- Six tabs share one `GET /analytics/attendance` result; Leave reads `GET /analytics/leave`.

| Tab | Content |
|---|---|
| Overview | Tiles **Worked** ("of X required", progress), **Balance** (signed `±h m`, "overtime − shortfall, team"), **On-time rate** ("first check-in ≤ 09:15 local"), **Data quality** ("N invalid · M missing"); **Time composition** (office / home / break / leave split with legend); **Worked by employee** bar list |
| Trends | **Worked vs required** per week/month bucket (worked solid, required dashed); stacked composition by bucket |
| Punctuality | **Team on-time** radial gauge ("First check-in at or before 09:15 local, per working day"); **By employee**, worst first: Employee · On time · Late · Rate |
| Employee time | **Office vs home hours** stacked columns per person, with a median "Required" reference line; tooltip Required + Overtime; **Time by employee** table (Employee · Worked · Required · Overtime · Coverage) with search; click → **5a** sheet "Office vs home time · <period>" with a day or week chart (Day kind incl. "Working day · WFH", Required, Overtime, In/out) |
| Balance | **Balance & payable**, shortfalls first: Employee · Worked · Required · Balance · Payable (signed, toned) |
| Data quality | Tiles **Invalid records** ("check-out ≤ in, or > 12h/day") and **Missing days** ("working day, no record"); By employee: Employee · Invalid · Missing; empty "All clear" |
| Leave | Band: Entitlement · team ("N employees × 18d"), Accrued (year to date), Used ("full + ½·half"), Remaining ("≈ h value"); **Remaining by employee** bars; **Leave standing** table Employee · Accrued · Used · Remaining |

States: tile skeletons; "Couldn't load analytics — The request failed. Adjust the period or try again."

### 6. Reports — `/reports`

- **Role:** ADMIN. Toolbar: report type tabs **All employees · Employee · Missing days**; **Print**, **Excel**,
  **CSV** (disabled with no columns or rows). Filter row: period select (same presets), an employee combobox for
  the Employee report (defaults to the first person), "N rows", and **Columns** popover (`selected/total`, All ·
  Clear, a checkbox per column). Columns are remembered per report type per user.
- A summary band (independent of the chosen columns), then the table with a totals footer for numeric columns.

| Type | Columns (catalog order) | Summary band |
|---|---|---|
| All employees | Employee · Worked · Required · Leave deduction · Required (net) · Adjustment · Balance · Payable | Employees · Worked · Balance · Payable |
| Employee | Date · Working day (Yes/No) · Holiday · Required · Worked · Leave · Net | Days · Worked · Required · Net |
| Missing days | Employee · Date · Weekday · Required | Missing days · Employees affected · Required lost |

- Cell formats *(from code)*: minutes as `Xh Ym` / `Xh` / `Ym`; signed keys (Balance/extra, Adjustment, Net,
  Payable) with `+` / `−` and green/red; dates `YYYY/MM/DD`; empty `—`.
- Exports: CSV and Print are built in the browser from the shown columns; Excel streams from
  `GET /reports/export?format=xlsx&columns=…` (one sheet "Report", bold header). File name `<type>-<from>.<ext>`.
  All three use the same column projection, so they always match the screen.
- States: "No columns selected — Pick at least one column…"; "Nothing to report — No rows match this report for the
  selected period."

### 7. Backlog trends — read model (panel not mounted)

A `BacklogTrendsPanel` exists with a chart picker **Trend · Compare · Aging**, Project, Type (kinds), Period,
Grouping (weekly/monthly), Rows / Columns / Measure (compare), "Measured from" (aging) — but **no route renders
it** *(from code)*. Its views:
- **Trend:** tiles Open now (with delta), Resolved ("moved into Done"), Opened ("newly created"), Reopened; the
  open level line beside its "recorded history only" twin; a diverging flow chart (Opened + Reopened above,
  Resolved + Dropped below); a coverage note saying how much is inferred.
- **Compare:** stacked bars + a cross-tab table with row/column totals. Empty "Nothing to compare".
- **Aging:** tiles Open items, Oldest band in use, From recorded history; stacked Recorded / Inferred bars per band.

### 8. Portfolio — read models

`/portfolio/overview` and `/portfolio/workload` are consumed only by Ask answer panels (portfolio tiles, risk
board, cross-project load) *(from code)*, not by a page. Described under rules below.

### 9. Home attention board — `GET /me/attention`

The home page's tables and cards come from one read *(from code)*, polled every 60 s and invalidated by the
notification stream. Cards: **My week** (attended vs logged per day, link to Time log), **My work** (active items
plus blocked ones, blocked first, then due soon), three org tables with a **Mine** toggle — **Risks** (Risk · Age ·
Project), **Blocked** (Item · Why), **Overdue** (Item · Late) — each "See all"; **Activity** with tabs
Notifications (unread count, "Mark all read") and My activity (empty "No activity in the last 7 days"). Lists
render "20+" when full.

---

## Endpoints

| Method + path | Role | Query / params | Returns |
|---|---|---|---|
| GET `/pulse/context` | ADMIN | — | projects (id, code, name) with sprints (id, name, startsOn, endsOn, current) |
| GET `/pulse/dashboard` | ADMIN | `project` (code), `sprint` (id), both required | `PulseDashboard`: project, sprint, effort, stories, attendance, burndown[], assignees{integrated, byStory, byTask, byState}, pressure[], items[], matrix{days, rows} |
| GET `/pulse/person/:employeeId` | ADMIN | `project`, `sprint` | employee, sprint, totals, items[], days[] |
| GET `/pulse/work-item/:id` | ADMIN | `sprint?` (viewing scope) | item, path[], children[], entries[] |
| GET `/pulse/attendance-day` | ADMIN | `employee`, `date` | employee, date, status, segments[], entries[], attended/logged/gap minutes |
| GET `/pulse/presence` | ADMIN | `start` (window length 14, server side) | `{days[], rows[]}` matrix |
| GET `/workload/summary` | ADMIN | `from`, `to`, `projects`, `employees`, `bands`, `includeUnprioritised` | range, projects, allProjects, people, totals, bands tally, rows[] |
| GET `/workload/person/:employeeId` | ADMIN | same | employee, capacity, projects[{project, minutes, pct, tree, unparented}], presence{days, cells} |
| GET `/workload/sprints` | ADMIN | — | every sprint with dates and project (v2 picker) |
| GET `/workload/assignments` | ADMIN | same as summary | range, rows[{employeeId, assignedMinutes, itemCount, unestimatedCount, byProject[]}], projects[] |
| GET `/workload/assignments/:employeeId` | ADMIN | same | row + projects[] + items[] (span, source, ancestors) ; 404 unknown person |
| GET `/analytics/attendance` | ADMIN | `from?`, `to?` (default this month), `bucket?` week/month (default week if ≤ 92 days) | period, org, trend[], punctuality[], byEmployee[] |
| GET `/analytics/leave` | ADMIN | `year?` (default current) | year, org, byEmployee[] |
| GET `/reports/data` | ADMIN | `type`, `from?`, `to?`, `employeeId?` (required for employee-summary → 400) | type, period, columns[], rows[] |
| GET `/reports/export` | ADMIN | above + `format` csv/xlsx, `columns?` | file download |
| GET `/backlog/trend` | signed-in | `from`, `to`, `bucket`, `projectId?`, `kinds?` | window, coverage, points[], totals |
| GET `/backlog/matrix` | signed-in | `rows`, `cols` ∈ state/kind/priority/project/assignee, `measure` ∈ count/estimateMinutes/remainingMinutes, `includeClosed?`, scope | rows, cols, cells[][], rowTotals, colTotals, total |
| GET `/backlog/aging` | signed-in | `metric` ∈ age/stale, scope | metric, coverage, bands[] |
| GET `/portfolio/overview` | signed-in (non-admin: own logged only; no employee link → 403) | `from`, `to` | projects[] health rows |
| GET `/portfolio/workload` | signed-in (same scoping) | `from`, `to` | employees, projects, cells[], coverage, plannedSpan, actualsScope |
| GET `/me/attention` | signed-in | — | today, needsMe, org, done |

Shared validation *(from code)*: dates must be `YYYY-MM-DD` **and** a real calendar day (`2027-02-30` → 400);
`from > to` → 400 (workload, backlog, portfolio). Comma lists: empty = "not narrowed". Unknown project/sprint/
employee/item → 404. The portfolio DTOs reject unknown parameters.

---

## Business rules & computations

### Pulse *(from code)*
- **Scope:** the sprint's items plus their ancestor closure. **Loggable leaves** = in-sprint Task/Bug, or an
  in-sprint Story with no in-sprint children. **Team** = leaf assignees ∪ anyone who logged on a sprint item.
- **Effort:** `estimate = Σ leaf.estimate`; `target = estimate`; `completed = Σ minutes logged on any in-sprint item
  (containers included, each entry once)`; `remaining = Σ leaf (remaining ?? max(0, estimate − logged))`;
  `missingEstimates = leaves with no estimate`.
- **Stories:** in-sprint stories; done = in a complete state (Done, Ready for release, Released); active = ACTIVE.
- **Burndown:** for day i of n sprint days, `ideal = round(estimate × (1 − i/(n−1)))`; `actual = max(0, estimate −
  cumulative logged)` for days before today, else null.
- **Item roll-ups:** estimate/remaining sum the *leaves* under an item (never parent + children); logged sums the
  whole *subtree* including the item's own entries; `pctDone = round(logged / estimate × 100)`.
- **By story:** an entry belongs to its nearest Story ancestor, else to the item itself (so groups partition the
  person's total). **By state:** minutes bucketed by the logged item's current state.
- **Pressure:** priority bands P1–P2 Critical, P3–P4 High, P5–P6 Medium, P7–P10 Low; **unset counts as P5
  (Medium)** here. Row order = Σ band minutes × weight (4/3/2/1) descending, then logged, then name.
- **Attendance snapshot (per person, elapsed days < today in the person's timezone):** worked = office + home
  minutes on every day (off days included); required per working day = calendar `expectedMinutes` ?? person's
  committed daily minutes ?? 480, then full leave → 0, half leave → minus half the day, short leave → minus its
  span. `deficit = max(0, required − worked)`; `presentDays` = working days with worked > 0; `expectedDays` =
  elapsed working days − full-leave days; `ratePct = round(present / expected × 100)`.
- **Matrix day kind:** holiday (named) > weekend/non-working > future (≥ today) > working; no calendar row → weekday
  rule. **Cell status ladder:** off → full leave (future days too, so planned leave shows) → any other leave
  (half-leave) → future → present (worked > 0) → absent.
- **Day drill:** gap = attended − logged; flagged when |gap| > 60 min.

### Coverage (shared by presence, workload, time log) *(from code)*
`none` when attended = logged = 0; `over` with no pct when attended = 0 and logged > 0; `full` (100) when equal;
else `pct = round(logged / attended × 100)` with `over` if logged > attended, else `partial`.

### Workload v1 *(from code)*
- **Capacity is flat:** `required = elapsed working days × 480 − leave relief` (full = 480, half = 240, short =
  span), days ≥ today excluded. This **deliberately differs** from the calendar ladder used by Pulse, Presence and
  the attendance summaries.
- **Present** = office + home span from the instants (midnight-crossing shifts count correctly); breaks are not
  subtracted. **Utilisation** = `round(logged / required × 100)`, null when required = 0.
- **Effective priority** = own priority else the nearest ancestor's (cycle-safe). **Unset is its own bucket
  `NONE`**, never Medium (unlike Pulse).
- **Filters:** Projects narrow *entries*, never rows (everyone stays listed at 0%); People is the only filter
  that chooses rows (a named person always shows); Priority bands act inside the project scope; the band tally
  moves with people and project filters but never with the band filter. Deactivated employees never appear.
- **Empty reason** (only when the person logged nothing in the whole window): present-unlogged (attended > 0) →
  absent (has attendance rows, e.g. leave) → dormant.
- **Drawer shares:** largest-remainder rounding so project percentages sum to 100.

### Workload v2 assignments *(from code)*
- Items: assigned, state ≠ Removed, not deleted, **leaf** (no live child).
- Span: own schedule (both ends, as office days) else the sprint's dates; no span → never in a window.
- `assigned = round(estimate × weight(span ∩ window) / weight(span))`, day weight = `expectedMinutes` (default 480)
  on a working day, 0 otherwise; an uncovered weekday = 480. A zero-weight span puts the whole estimate in any
  window it touches. No estimate → 0 minutes, counted in `unestimatedCount`.
- Same project/priority filters as the logged side. Row = Σ item minutes.
- **Availability** (client) = attendance summary `requiredFull − leaveDeduction` (calendar ladder), clamped ≥ 0.
- **Load pill:** `pct = assigned / available` (one decimal); > 100 over, ≥ 70 healthy, else under; available ≤ 0 →
  none.

### Analytics *(from code)*
- Figures reuse the attendance-summary builders, so analytics equals the summaries page for a period.
- **Punctuality rule:** for each employee and each day in range before their local today, take the **earliest
  office/home check-in**; on time when its wall-clock `HH:MM ≤ 09:15` (workday start 09:00 + 15 min grace, a
  code-level constant, not configurable); `onTimeRate = onTime / (onTime + late)`, 0 with no days. Days with no
  worked segment are not counted. Org rate pools all days.
- **Trend buckets:** week = Monday start, month = 1st; labels `YYYY/MM` or `YYYY/MM/DD`; required adds each
  working day's `expectedMinutes ?? committed ?? 480` per employee from join date up to their today.
- **Leave:** entitlement = active employees × 18 days; accrued/used/remaining summed and rounded to 0.1; value in
  minutes.
- Only active employees are included everywhere.

### Reports *(from code)*
Missing = working days with no record (quality builder); employee-summary = daily detail; all-employees = summary
per active employee. Payable needs lifetime history (adjustments, payouts), so those reads are not date-bounded.

### Backlog *(from code)*
- The state-change log is append-only; **state at time t** = `fromState` of the first change after t, else the
  current state; an item with no history is held at its current state for the whole window and counted in a
  separate "observed" twin series only when it has history.
- Days are bucketed in a fixed office UTC offset (a constant), buckets are whole weeks (Mon–Sun) or months, never
  clipped.
- **Flow:** opened = created into an open state; resolved = open → any complete state; removed = open → Removed;
  reopened = terminal → open (Removed → Active counts). `net = opened + reopened − resolved − removed`, so Σ net
  reproduces the level change. Totals: openNow, openStart (day before the first bucket), openEnd, delta.
- **Matrix:** open items unless `includeClosed`; canonical axis orders for state, kind, priority (P1…P10); missing
  values form a last row/column labelled None / Unprioritised / No project / Unassigned.
- **Aging bands:** 0–7, 8–14, 15–30, 31–90, over 90 days; `age` from the first change, `stale` from the last change,
  else `createdAt` (inferred). Coverage = items, withHistory, conflicting (last logged state ≠ current state).

### Portfolio *(from code)*
- Leaves per project = not Removed and (Task/Bug, or childless container).
- **overview** per active project: `itemCounts` by state; `overdue` = `{count, maxDays}` of incomplete leaves whose
  scheduled end (UTC day) < today, **null when nothing is scheduled** (not 0); `blocked.count` and `downstream` =
  breadth-first dependents of blocked leaves within the project; effort `estimated`, `logged` (only on estimated
  leaves, window-bounded, own entries for non-admins), `remaining`; coverage pairs `[estimated, leaves]`,
  `[assigned, leaves]`, `[scheduled, leaves]`.
- **workload** cells (person × project): items, `plannedMinutes` = Σ estimates of items both estimated and
  scheduled overlapping the window (**null when the person has items but none are quantified**), `loggedMinutes`
  (null when hidden from a non-admin); deliberately minutes, never a % of capacity; `plannedSpan` over all quantified
  items (not windowed).

### Attention *(from code)*
- Every list capped at 20; nothing is stored, each row is a live predicate.
- **needsMe** (only when the user has an employee record): overdue = my open items with scheduled end before today
  (`daysLate`); blocked = my Blocked items; dueSoon = my open items ending today…+3 days (`daysLeft`); risks = open
  delivery risks addressed to me, oldest first; attendance card when locked, a missing streak, or any invalid/
  missing records (admins are never evaluated for the lock); `dayLogPending` = my items offered today in the daily
  progress ledger with no entry; unread notifications.
- **org** (everyone sees it): all Blocked items (latest change first; Epics/Features carry an open-descendant
  `downstream` count, depth-capped at 8); overdue items (earliest end first, then number); overdue projects (late
  item count, max days late, or a past project deadline), most late first; open risks with addressee names;
  unassigned P1–P3 items in running sprints.
- **done** (last 7 days, mine): state changes (`closed` when the target is complete, else `moved`, detail
  `FROM → TO`), time entries (`logged`, `Xh Ym`), progress-day entries (`N days · note`), comments (first 80 chars).
- `today` is in the viewer's timezone (UTC when none).

---

## Data touched (read-only)

`WorkItem` (kind, state, priority, parent, sprint, assignee, estimate, remaining, scheduled start/end, blocked
reason, deletedAt, createdAt), `WorkItemStateChange`, `WorkItemDependency`, `TimeEntry`, `WorkItemDayEntry`,
`WorkItemComment`, `Sprint`, `Project` (+ deadline, active), `ProjectMember`, `Employee` (timezone, committed
daily minutes, joined on, active, photo), `AttendanceRecord` (type, check-in/out instants), `CalendarDay`
(isWorkingDay, expectedMinutes, holidayName), `Adjustment`, `Payout`, `DeliveryRisk` (+ items, addressees),
`Notification`, attendance-lock settings. Write: `DELETE` of a leave `AttendanceRecord` from the day drill (admin).

## Pain points in the reference app

1. **Two utilization pages** (v1 and v2.0) in the nav, sharing one summary endpoint, with copied client libraries
   and components that have started to drift.
2. **Three definitions of "required"**: v1 uses a flat 8 h day; Pulse, Presence and analytics use the calendar
   ladder; v2's availability uses the summaries read. The same person and window read differently across screens
   (documented in code as accepted).
3. **Two definitions of unset priority**: Medium on Pulse, a separate "No priority" bucket on Workload.
4. **Backlog trend views are built and tested but mounted nowhere**; portfolio endpoints only feed Ask panels.
5. **Executive Pulse is parked** from the nav yet still live by URL.
6. Everything is computed on every read over whole tables (analytics and reports load lifetime attendance for
   payable); manual Refresh buttons everywhere; no live update except the home board's polling.
7. The workload summary computes `lastLoggedDate` to explain empty windows, but the page never shows it.
8. Excel export authenticates with a bearer token from browser storage while the rest of the app uses cookies
   *(from code)*; CSV/Print run client-side, Excel server-side.
9. Punctuality's 09:15 cutoff is a code constant, not a setting; analytics leave entitlement is a hard-coded
   18 days.
10. Presence and workload heatmaps signal by colour first (green/amber/red); letters `A`/`L`/`½` help, but the
    coverage ramp has no non-colour cue beyond the %.

---

## TIDEMARK

**Design.** Calm pro workspace: off-white canvas, white cards with hairline borders, ink text, one indigo accent
(selection, primary action, the "now" marker); status colours only for verdicts (success / attention / danger),
always paired with a word or letter. Slim dark sidebar; this module sits in **Insights** (Pulse, Utilization,
Backlog trends, Analytics, Reports, Admin-only items hidden for employees), with **Presence** under **People &
time** and the attention board as **My work → Home**.

**What changes**
- **One Utilization page** (`/insights/utilization`) replaces v1 and v2: a mode switch **Logged | Plan**. *Logged*
  shows the people × project grid (v1); *Plan* shows the v2 table (availability, assigned, attendance, logged,
  assignment and coverage verdicts). One drawer with tabs Projects · Work items · Days.
- **One required-minutes rule** everywhere: the calendar ladder (`expectedMinutes ?? committed ?? 480`, minus leave
  relief). **One unset-priority rule**: its own "No priority" bucket on every screen.
- Pulse returns to the nav as **Sprint pulse**; Backlog trends gets its own page (Trend · Compare · Aging tabs).
- Punctuality cutoff and leave entitlement become organisation settings (seeded at 09:00 + 15 min and 18 days).
- `lastLoggedDate` is shown as a note on Utilization when the window extends past the last logged day.

**Screens → kit**

| Screen | Elements / blocks | elements.md |
|---|---|---|
| Sprint pulse | `pageHeader` + 2 `combobox` (project, sprint); `kpiCard`/`statGrid` with meters; `chart` line with **compare** dashed ideal; `barList`; `tabs` + `dataTable` (B4 grouped, foldable rows for By story/task); pressure **`heatmap`** (ramp, cumulative mode); items **`treeView`**; drills as `dialog` (B11 stacked: item → child → parent) and side sheet | C17, B1, C18, B4, B11, **C4**, C2 |
| Presence | `heatmap` categorical (attendance) and ramp (coverage) with sticky headers, window stepper (C12 `periodPicker`, 14-day step), inline search (B10), legend popover; day drill `dialog` with `facts`, segment list, remove-leave action (admin) | **C4**, C12, B10, B3 |
| Utilization | `filters` with active chips (B8: People, Projects-with-sprints, Priority); `dataTable` B4 (sticky first columns, sortable, **sunk rows** below a divider, totals); `meter` B2 **splits** and ticked bar for Assignment / Coverage verdicts; `status` pill for verdict words | B8, B4, B2, C5 (optional lanes view) |
| Analytics | `tabs`; `periodPicker` presets; `kpiCard`; `chart` B1 (compare, **stacked** office/home, reference line); `meter` B2 semicircle gauge (on-time); `dataTable` | C12, C17, B1, B2 |
| Reports | `tabs` (type); `periodPicker`; `combobox` (employee); column picker (B4); `dataTable` with totals row; export buttons | B4, **D12** |
| Backlog trends | `chart` B1 **diverging** flow + level line with dashed "recorded" twin; `heatmap` cross-tab mode (rows × cols × measure); stacked bars recorded/inferred; coverage note | B1, C4 |
| Home attention | `kpi`/`card` stack: My week `chart`, My work `dataTable`, Risks/Blocked/Overdue tables with a **Mine** `toggle`, Activity `tabs` (notifications via C8) | C17, C8 |

**Gaps and generator fallbacks**
- **D1 computed-on-read views** carry nearly everything here (burndown, roll-ups, coverage, utilisation,
  punctuality, backlog state-at-time, aging, portfolio, attention). Fallback today: `aggregate` steps keep per-day
  totals (`DaySheet`: attended, logged, per person per day) and per-sprint item roll-ups as stored fields; pages
  read them with `stat`/`kpi` sums. Burndown falls back to a stored daily snapshot row written by a timer; backlog
  state-at-time to a weekly snapshot row; punctuality to a stored `firstCheckIn` per DaySheet compared in a filter.
- **C4 heatmap** missing → markup grid of `each` rows with tinted cells and a letter per state (the fallback named
  in elements.md); cross-tab Compare falls back to a `dataTable` with row totals.
- **C12 periodPicker** missing → typed `query` dates with preset links (This month, Last month, Last 30 days, This
  quarter, YTD, This year).
- **B1 chart** variants missing → one series per chart (remaining only; worked only).
- **B4** sunk rows / column picker missing → plain sorted `dataTable`; the Reports column picker becomes three
  fixed report views.
- **D12 exports** missing → no CSV/Excel; Print via the browser on a print-styled view.
- **D9 live** missing → `each.live` polling on the home board (60 s, matching the reference).
- **D16 prefs** missing → filters, tabs and periods live in the URL only.
- **D17 sweeps** are not needed here (reads only).
- Role gating: every page in this module is `ADMIN` except Home, Backlog trends and the portfolio reads; the
  portfolio rule "non-admins see only their own logged minutes" becomes a scope filter on `TimeEntry.employee =
  me` in the view.
