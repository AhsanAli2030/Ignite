# Module 10 — Gantt & scheduling

> Part of the TIDEMARK spec. Written from the reference app's code (web `components/gantt/**`, `lib/gantt/**`;
> API `modules/gantt`, `modules/scheduling`, `modules/sprint-report`, `common/work-item-rank.ts`; Prisma schema; the
> gantt, utilization, done-window, priority-focus, date/assignee-filter, search, tagged-project, chat-driven-gantt and
> work-item-links design docs) and from a look-only browser walk of `/gantt` (one small project with two rows).
> Markers: *observed* = seen in the walk or a screenshot · *(from code)* = read from source · *(inferred)* = deduced,
> not exercised. Nothing was dragged, saved or generated during the walk. No real names, projects, sprints or items
> appear here; formats are given instead ("an item number like `#412`", "a sprint name like `Sprint 12`").

Related modules: **Module 06 — Projects & sprints** (sprints, membership, project tags), **Module 07 — Work items**
(the editor dialog this chart opens, date rules, outside-parent confirmation, multi-sprint slices, stars, risks,
day ledger), **Module 08 — Board & pipeline** (stages and planning tracks), **Module 09 — Sprint planning**
(capacity per person).

---

## Purpose & users

**What it is.** The delivery roadmap: one screen that draws a project's (or several projects') whole work-item tree
against a time axis, colours each bar by state or by delivery health, shows dependencies, sprints, planning stages,
risks and a resources strip on the same axis, and lets people reschedule work by dragging bars. Two server features
sit behind it:

1. an **auto-scheduler** (`POST /scheduling/run`) that places every open leaf on the working calendar by
   dependencies, priority and skills — built, tested and working, but **parked**: no screen calls it *(from code)*;
2. a **sprint-report generator** (`POST /sprint-reports`) that writes a PowerPoint deck for a sprint's review
   meeting, opened from the chart's settings menu.

**Who uses it.**

| Role | What they do here |
|---|---|
| Delivery leads / managers (ADMIN) | Read the portfolio across projects, find late or blocked deliverables, drag work to new dates, read everyone's logged time and attendance in the Resources strip, generate the sprint deck with everyone's hours |
| Team members (EMPLOYEE) | Read the plan, find their own work (assignee filter, stars, person focus), open items in the editor, drag bars (see the gating note in §1.12), see their **own** logged time in the strip, generate a sprint deck for a project they belong to (their own hours only) |

**Where it lives.** First page of the "delivery tracking" module in the reference app's sidebar (label "Gantt
Chart", roles ADMIN and EMPLOYEE, landing page of that module) *(from code: nav config)*. The same chart is also
embedded read-only in the AI "Ask" pane, where the assistant can only change the view, never write *(from code:
chat-driven-gantt design)*.

---

## Screens

### Screen inventory

| Screen | Route / opened from | ADMIN | EMPLOYEE | Kind |
|---|---|---|---|---|
| Gantt chart (toolbar · tree + timeline · Resources strip) | `/gantt` (sidebar) | ✓ | ✓ | page |
| Projects popover (tag-grouped checklist) | toolbar, first control | ✓ | ✓ | popover |
| Project team panel | avatar stack beside the project control, or a project group header | ✓ | ✓ | popover |
| Chart settings menu | toolbar gear | ✓ | ✓ | popover |
| Legend ("What the chart's colours and lines mean") | toolbar ⓘ | ✓ | ✓ | popover |
| Hover cards (leaf, container, planning, milestones, risks, end marks, day, person, skill span, band) | hover / keyboard focus on any mark | ✓ | ✓ | single shared tooltip layer |
| Work-item editor | click a bar or a row title | ✓ | ✓ | dialog (Module 07's, reused) |
| Create child item | "+ Feature / + Story / + Task" pill on a container row | ✓ | ✓ | dialog (Module 07's, preset) |
| Sprint report | gear → "Sprint report" | ✓ (member or admin) | ✓ (project members) | dialog → PPTX download |
| Auto-scheduler | — (no UI; API only) | API only | ✗ (403) | — |

---

### 1. `/gantt` — the chart

#### 1.1 Layout *(observed + from code)*

```
┌ app shell: dark slim sidebar · 40px top bar (breadcrumb "Home", Ask, bell, theme, avatar) ───────────────────┐
│ TOOLBAR (one row, wraps; 48px, card background, hairline border)                                            │
│  Filters ─ [▣ Project ▾][avatar stack] 🔍 [All priorities ▾][Any tag ▾][Assignees ▾] ☆ │ [📅 Dates][Sprints ▾] │
│  View  ─────────────────────────── [1 2 3 4] [Children|All below] [Delivery|+ Planning|Planning] │ − 146% + ⟲ │ ⚙ ⓘ │
├──────────────────────────────────────────────┬──────────────────────────────────────────────────────────────┤
│ LABEL STRIP (sticky left)                    │ TIMELINE (scrolls horizontally, synced)                      │
│ ID │ ⌄ TITLE │ STATE │ SPRINT │ PRI ⇅        │ 2026/10        TODAY        2026/11                          │
│                                              │ 27 28 [29] 30 31 1 2 3 …   (weekend columns shaded)          │
│ #412 ☆ ⌄ ▣ Epic title      ○ New  Sprint 12  │        ●━━━━━━━━━━━━━━━━━━━━  (container pill, rolled up)   │
│ #413 ☆ › ▣ Feature title   ○ New  Sprint 12  │                                                              │
├──────────────────────────────────────────────┴──────────────────────────────────────────────────────────────┤
│ RESOURCES STRIP (optional; same axis) — one row per person / skill, per-day columns                          │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- The toolbar is one bar with two ends: **Filters** hug the left, **View** controls are pushed right and drop as a
  group to a second line when width runs out *(observed: second line at 1440px wide)*.
- Fixed-meaning actions (Today, Frame range, Clear filters) are 30×30 icon buttons with the name on a tooltip; value
  controls show their value as text; every select names its category with a leading icon *(from code)*.
- Row height 34px, bar height 20px, header 52px, indent 12px per level, minimum drawn bar width 2px; title column
  250px; trailing priority cell 52px *(from code)*.
- The chart opens **scrolled so today sits mid-pane**, once, after the pane is measured; later zoom/axis changes
  never move the scroll *(from code)*.
- Dark theme supported *(observed)*.

#### 1.2 Data loading & endpoints

| Call | Method + path | Role | When | Notes |
|---|---|---|---|---|
| Project catalogue | `GET /projects` | any signed-in | mount | The picker never comes from the board, so an unknown project id cannot strand the picker |
| Board | `GET /gantt/board?projectId=` | any signed-in | one query **per selected project**, merged client-side; all-or-nothing (the chart waits for every board) | 404 for an unknown project; `projectId` must be a string |
| Actuals | `GET /gantt/utilization?projectId=&from=YYYY-MM-DD&to=YYYY-MM-DD` | any signed-in; **non-admins receive only their own rows** | only when the Resources strip is open in Person/Progress mode, or a person is focused | Separate query so logging an hour never invalidates the board; a failure leaves the plan intact. 400 on a non-calendar date (e.g. Feb 30) |
| Team per project | `GET /projects/:id/members` | any signed-in | per selected project, 5-min cache | Feeds avatar stacks and the team panel |
| Per-sprint slices | `GET /work-items/sprint-slices?ids=…` | any signed-in | only for items attached to more than one sprint; chunked | Estimates and logged minutes per sprint segment |
| Stars | `GET` / `PUT` star endpoints of Module 07 | any signed-in | "Starred only" view and the row star | Starring cascades (ancestors / subtree) |
| Assignee options | Module 07 assignees endpoint | any signed-in | mount | Also the avatar source |
| Reschedule (drag) | `PATCH /work-items/:id` `{startsOn, endsOn}` (ISO instants) | any signed-in *(from code; see §1.12)* | drag end on a primary bar | Writes a HUMAN date-change row; may be refused 400 `OutsideParent` |
| Move one sprint's segment | `PATCH /work-items/:id` `{extraSprints:[…]}` | any signed-in | drag end on a non-primary segment | Sends the **whole** slice set (see §1.12) |
| Move a planning target | `PATCH /planning-tracks/:id` `{planningStartsOn, planningEndsOn}` (bare dates) | per Module 08 | drag end on a planning bar | |
| Edit / create item | Module 07 endpoints | — | editor dialog | Invalidates every selected board |
| Sprint report | `POST /sprint-reports` | project member or ADMIN | dialog | §2 |
| Auto-schedule | `POST /scheduling/run` | **ADMIN** | — (no UI) | §B.3 |

**Board payload** (`GET /gantt/board`) *(from code)* — assembled server-side in two rounds (items first, then the
per-item link tables scoped to those ids):

| Part | Fields |
|---|---|
| `sprints[]` | `id, projectId, name, startsOn, endsOn` (YYYY-MM-DD), ordered by start |
| `items[]` (live only, `deletedAt` null, stable order) | `id, number, projectId, sprintId, parentId, kind, title, state, blockedReason` (only while BLOCKED), `doneAt` (see below), `priority` (P1–P10 or null), `assignee {id,name}`, `estimateMinutes, remainingMinutes`, `startsOn, endsOn` (**ISO instants**, not days), `dateChangeCount` (all human date moves), `blockedCount` (times put into BLOCKED, entries not items), `extendedCount` (human moves where the new end is strictly later than a previous end that existed), `netLostDays` (2 dp), `ledgerDays`, `dependsOn[]` (in-project predecessor ids only), `extraSprintIds[]` (own pins besides the primary, dangling ids dropped), `expertise[]` (skill names), `tags[] {id,name,color}` sorted by name, `stage`, `tracks[]` (planning tracks with their `stageChanges[] {toStage, changedAt}`, containers only) |
| `risks[]` | open risks with ≥1 link on this board: `id, title, daysAtRisk, itemIds[], addressedTo[] {id,name}` |
| `employees[]` | org-wide: `id, name, expertise[], committedDailyMinutes, active` |
| `calendar[]` | `date, isWorkingDay, expectedMinutes, holidayName` from (earliest ledger anchor or first date − 31 days) to (last date + 400 days); a missing day is treated as an ordinary weekday |
| `expertise[]` | all skill names |

`doneAt` for a terminal item = latest recorded transition into its current closed state, else the end of the last
sprint it was in (primary or own pin), else its scheduled end, else null ("older than any window") *(from code)*.

**Actuals payload** (`GET /gantt/utilization`): `logged[] {employeeId, date, workItemId, minutes}` (this project's
items only), `loggedTotal[] {employeeId, date, minutes}` (everything that person logged that day, all projects —
the denominator side), `attendance[] {employeeId, date, minutes}` = office + home − break per day, floored at 0
(leave/holiday rows ignored). People covered: the project's assignees plus anyone who logged against its items; a
non-admin caller collapses to themselves *(from code)*.

#### 1.3 Toolbar — Filters group ("which work")

| Control | Kind | Writes | Behaviour & rules |
|---|---|---|---|
| **Projects** (`Projects: <label>`) | popover of checkboxes, sectioned by project tag (a project under two tags appears twice), untagged under "Other projects" (header only when both kinds exist); each tag header is a tri-state "all of this tag" box; archived projects marked "archived" | `projectIds` | Label: one project → its name; the selection equals exactly one tag's set → the tag name; else "N projects". **The last ticked project cannot be unticked** ("The chart needs at least one project"); a tag box that would empty the chart is disabled the same way. Removing a project resets the session (search, selection, toggles, person focus, pinned sprint); adding one keeps it. Stored ids are pruned against the live catalogue; nothing valid → first active project |
| **Team** avatar stack (`Team · N people`) | button → team panel | `assigneeIds` | Only with exactly one project selected (several projects → one stack per project group header instead). See §1.15 |
| **Search** | magnifier that expands to a 210px field on focus (width animates; same input) | `search` (session only) | Placeholder "Title, id, person…". Matches against id, number, title, kind, state, assignee name, skills; a leading `#` is dropped; a bare `#` is no search. Shows a match-count pill (red at 0) and a clear ×. Escape clears, a second Escape blurs. A number search reaches past a sprint scope. Opens the ancestors of every hit |
| **Priority** ("All priorities") | multi-select of P1…P10 + "none" | `priorities` | A restriction; picking one **fits the zoom to the matched rows** (span −1 day … +2 days) and scrolls to them, once, on the click |
| **Tags** ("Any tag") | multi-select of tags (ids, so renames keep the filter) | `tagIds` | A row passes if it carries ANY picked tag; matches' ancestors open |
| **Assignees** | searchable multi-select of active board employees with initials ("Search people…", empty "Nobody by that name.") | `assigneeIds` | Restriction; ids not on the loaded boards are pruned on read |
| **Starred only** ☆ | toggle (filled, primary colour when on) | `rowsFilter` = `all` / `starred` | Shows the viewer's stars with their ancestor chain; reopens those ancestors; empty state if none. Persisted (it is a way of reading the chart) |
| **Only their work** | toggle, only while a person is focused | `hideUntouchedRows` | Hides rows the focused person logged nothing under |
| **Utilization window** | date-range picker, only while a person is focused, bounded to the loaded axis | `utilRangeFrom/To` | Narrows the window the focused person's column and markers are measured over; cleared automatically when focus clears |
| **Dates** | date-range picker (two-month calendar) | `rangeFrom/To` | **Marks** a range (two markers on the full axis; the axis is not clipped), restricts rows to bars overlapping it, and **flies the camera** to frame it. Half a range marks nothing |
| **Sprints** ("Mark a range of sprints") | select: Previous sprint / Current sprint / Next sprint, each with its date span | `rangeFrom/To` | Only at depth 1–2. "Current" = sprint covering today else next upcoming (a finished sprint is never "current"); across several projects one sprint per project and the range is their hull |
| **Sprint scope** | select (replaces Sprints at depth 3–4): "Auto (<sprint name>)" + every sprint **holding work** with its range | `completeView`, `scopeSprintId` | Disabled across several projects ("one project at a time", forced to Everything) |
| **Clear filters** × | icon, only when a date range or assignees are set | clears `rangeFrom/To` + `assigneeIds` | Search, priority, tags and the star have their own off switches |

#### 1.4 Toolbar — View group ("how it is drawn")

| Control | Kind | Values | Rule |
|---|---|---|---|
| **Level** (depth) | segmented 1·2·3·4 | default 2 | How deep the tree opens. **Crossing 2↔3 changes scope**: depth 1–2 ⇒ whole project (`completeView` on, pinned sprint dropped); depth 3–4 ⇒ sprint slice (Auto or a previous pin). A depth change drops every hand-*closed* override (keeps hand-opened rows) |
| **End marks** | segmented Children · All below | default Children | Which end dates a container's triangles mark: its immediate children, or the whole subtree |
| **Planning** | segmented Delivery · + Planning · Planning | default Delivery | Delivery = work bars only; + Planning = planning-track rows under each container; Planning = planning only (dependency lines hidden) |
| **Zoom** | stepper `−  NNN%  +` (±10), value is a "zoom to fit" button | 5%–200% | Value greys when not the fitted zoom. A manual zoom cancels a camera flight |
| **Back to today** | icon | — | Scrolls today mid-pane; disabled with reason "outside the loaded range" when today is off the axis |
| **Frame the range** | icon, only with a full marked range | — | Flies back to the marked range (zoom buttons deliberately never re-anchor) |
| **Resources view** | segmented Person · Skill · Progress, only while the strip is open | default Person | §1.14 |
| **Chart settings** ⚙ | popover | — | §1.5 |
| **Legend** ⓘ | popover | — | Lists: the focused person's contribution colour; every state tone; every deliverable-health tone ("Blocked, or holding blocked work" etc.) |

#### 1.5 Chart settings menu (gear) *(from code)*

| Row | Control | Values / default | Notes |
|---|---|---|---|
| Top level | select | Epic (default) · Feature · Story | Which kind roots the tree. If the project has none of that kind, the chart starts at the highest kind it has and shows a note: "<Project> has no epics, so this starts at Feature." (suppressed across several projects) |
| Bar colour | segmented | State (default) · Project | Project = one of five chart hues per project, chosen by hashing the id |
| Columns | "Select all" tri-state + checkboxes, "N of 7" | Assignee, Start, End, State, Times blocked, Times extended, Sprint; default Assignee + State + Sprint | Column order is fixed; State is offered once to profiles that stored columns before it existed |
| Dependency lines | switch | off | Finish-to-start arrows |
| Hide non-working days | switch | off; disabled when the window has no non-working days | Compresses closed days out of the axis |
| Resources panel | switch | off | Opens the strip under the chart |
| Done work | select | All · Last month · Last 2 months (default) · Last 3 months · Last 6 months (30/60/90/180 days) | Hides terminal rows that finished before the window; disabled "A sprint is shown whole" while a sprint slice is drawn |
| Sprint report | menu row (closes the menu, opens the dialog) | — | §2 |

#### 1.6 View state — persisted vs session *(from code)*

Preferences persist per user (one app-wide view-prefs store namespaced by user id, migrated from an older key);
session fields never persist. Every write goes through one writer that enforces the cross-field rules for every
caller (toolbar and AI assistant alike) and broadcasts to every mounted chart.

| Field | Persisted | Default | Normalisation |
|---|---|---|---|
| zoomPct | ✓ | zoom showing 14 days | clamp 5–200; `zoomSeeded` is always false on load, so the chart lands on the derived zoom each visit |
| level | ✓ | epic | one of epic/feature/story |
| expansion | ✓ | 2 | clamp 1–4, rounded |
| completeView / scopeSprintId | ✓ | true / null | reconciled with depth on load (depth ≤ 2 forces whole project) |
| colorMode, endMarks, planningView, rowsFilter, utilizationMode | ✓ | state, children, delivery, all, user | unknown → default |
| showUtilization, compressHolidays, showDependencies, hideUntouchedRows | ✓ | false | non-boolean → default |
| columns | ✓ | assignee, state, sprint | unknown ids dropped |
| timelineStart/End | ✓ | null (fit to work) | inverted or unparseable → default |
| focusEmployeeId, utilRangeFrom/To | ✓ | null | range cleared whenever focus clears |
| priorities, assigneeIds, tagIds, projectIds | ✓ | [] | strings, de-duplicated |
| rangeFrom/To | ✓ | null | empty string → null |
| prioritySort | ✓ | none | none / urgentFirst / urgentLast |
| doneWindowDays | ✓ | 60 | null = all; else one of 30/60/90/180 |
| search, selectedId, toggled (row id → open) | ✗ session | '', null, {} | — |

#### 1.7 The tree (label strip)

- **Columns:** ID (item number, `#412` format) · star · chevron · kind icon + title (kind tint behind the title,
  rail weight by kind) · optional columns · **Pri** (always last, a priority badge; header cycles sort: none →
  "most urgent first" → "least urgent first" → none). Times blocked / Times extended cells open history tips.
- **Row badges beside the title:** an octagon "Blocked: <reason>" icon; a triangle "N open risks" icon (risk card);
  tag dots in the tag's colour; on containers, an "+ <child kind>" pill (Epic → Feature → Story → Task).
- **Roots:** only items of the top level's kind; an orphaned leaf never becomes a root beside Epics — except while
  searching or in the starred view, where a kept row whose parent is not kept roots its own walk.
- **Open/closed:** a row at depth *d* opens automatically when `d < expansion − 1`; a hand toggle always wins; search,
  priority, tag, assignee and starred filters force-open the ancestors of their matches (union).
- **Sibling order:** schedule order (by start, undated last) unless the Pri sort is on. Sort rank of a row = its own
  priority, **else the most urgent priority anywhere beneath it** (so an un-prioritised Epic holding a P1 sorts
  first); a stored priority always wins. Sorting never changes parents or depth.
- **Collapse all** sits at the head of the chevron column, only while some row is open; it writes an explicit
  "closed" for every open row so they stay shut when a filter clears.
- **Several projects:** one synthetic project header row per project (name, team avatar stack, collapsible), each
  with its own effective level.
- **Newly revealed rows** animate in a short stagger (capped at 12 steps).
- **Focus column** (only while a person is focused): hours that person logged under each row including its subtree,
  over the loaded window or the picked utilization range; a sticky footer reads "<Name> · planned NN% · logged NN% of
  capacity" (logged part omitted when they logged nothing; loading / error / "Nothing planned or logged … in this
  window" states).

#### 1.8 Bars & marks on the timeline

| Mark | Drawn for | Meaning / rule |
|---|---|---|
| **Leaf bar** | Task, Bug with both dates | Tone by state (§B.1.3); **progress fill edge** = "complete through" instant (§B.1.4); red ring when past its end and not closed |
| **Container pill** | Epic, Feature, Story | Slim pill; window = its own stored dates, else min start / max end of its descendants (deepest first); tone = delivery health (State mode) or project hue |
| **Sprint segments** | an item attached to ≥2 sprints | One row, one bar cut at sprint boundaries; each segment carries that sprint's planned estimate and logged minutes; segments are provisional until the slices load |
| **End marks** | container rows | Triangles at children's ends (or all descendants'); leaves below the band, Stories solid above, Features hollow above; same-day same-shape ends merge into one mark with a count |
| **Milestones** | containers with planning tracks | One tick per stage entered (Discovery, Spec gathering, Finalization, Ready), grouped when closer than 24px |
| **Planning bar** | track rows (+ Planning / Planning views) | Target window as an outline; stage segments filled from the stage history; an overrun segment past target, with "N days late" |
| **Dependency arrows** | when "Dependency lines" is on (not in Planning view) | Finish-to-start: predecessor end → successor start |
| **Today line** | always | "TODAY" pill on the header *(observed)* |
| **Sprint markers** | sprint boundaries | A line at each sprint start labelled with the name; an "ends" line only when no sprint starts the next day |
| **Marked range** | Dates / Sprints filter | Two labelled markers + a wash between |
| **Utilization range** | focused person's window | A second, quieter band |
| **Contribution slices** | every bar while a person is focused | The days that person logged against the row's subtree, shaded by the share of their whole day; adjacent days merge when cells would be under 3px; other rows dim, bars turn monochrome |
| **Selection lighting** | after a row/bar click | The row and its whole subtree stay lit, everything else dims; click again to back out |

Header tiers: month labels (dropped where under 84px apart), day numbers when a day is ≥14px wide, hour ticks at
≥260px per day; weekend/holiday columns shaded *(from code; observed)*.

#### 1.9 Hover cards (one shared tooltip layer, keyboard reachable, Escape dismisses, hoverable) *(from code)*

| Card | Content |
|---|---|
| **Leaf** | Kind icon, title, state badge · window (start → end, office time) · "N days past its end date" (red) · "Dates changed N×" · assignee or "Unassigned" · blocked reason (red) · estimate line ("Xh estimated · Yh remaining (NN%)", "· Zh over", "No estimate", "nothing logged against it") · Skills · per-sprint breakdown when in ≥2 sprints ("In N sprints", "<sprint> (home) · Xh planned, Yh logged", "Zh logged outside every attached sprint", "Per-sprint estimates exceed the item's total") · "Waits on: <titles> · N outside this board" · "Blocks: <titles>" (first 3 then "+N more") |
| **Container** | Heading · window with "rolled up from the work below" when it equals the descendants' span · "Planning: <stage>" and per-track stage + "Nd late" · own blocked reason · up to 5 blocked descendants (assignee, reason) then a count · "N sub-items below, none of them a task yet" / "Nothing underneath this yet" · "Dates changed N×" |
| **Planning** | "<Track> planning", item title + number, 4-step stage strip, Stage / Owner / Target / Status ("N days over target", "Done on time", "On track", "Scheduled"), milestone dates |
| **Risk** | "N open risks"; each title, "Nd at risk" or "—" when unsized, addressees ("Addressed to …"); footer "up to N days if all land" — an upper bound, never a forecast |
| **Milestones / end group / history** | stage + date list; the items ending on that day; blocked/extended history entries |

#### 1.10 Focus model

- **Row/bar focus:** click selects and lights the subtree; same click again clears; clicking empty canvas clears.
- **Person focus:** clicking a name in the Resources strip (Person mode) sets `focusEmployeeId` and clears row focus;
  a banner explains "Showing <Name>'s contribution — each bar is sliced by the days they logged, shaded by how much
  of the day" (or loading / error / "No time logged by <Name> against this project in this window"), with a clear
  action. While focused: contribution slices, the focus column, "Only their work", and the utilization window appear.
- **Camera:** priority picks and date ranges ease zoom and scroll together over 420ms (ease-out cubic); any new move,
  manual zoom or unmount cancels a flight; the store is written once at the end.

#### 1.11 Row restrictions (how filters combine) *(from code)*

`restrictTo` = **intersection** of every active restriction: search keep-set · priority matches · tag matches ·
date-range overlap · assignee matches · starred chain · Done window · "Only their work". A search inside one
person's work never widens back out. Each "keep" set = matches + all ancestors (search also keeps everything under a
hit, without forcing it open). Exceptions: the **Done window** is skipped while searching, in the starred view and
while a sprint slice is drawn (a sprint is shown whole). The match-count pill and highlight ring count only hits that
survive the other restrictions. Restrictions remove rows only — container windows, the axis and progress still
count hidden work.

#### 1.12 Drag to reschedule *(from code)*

- **What can be dragged:** leaves (Task, Bug) that already have both dates. Containers never drag (their windows are
  rolled up). Grab within 8px of an edge resizes that edge; elsewhere moves the bar. Pointer capture; the delta goes
  through the axis inverse (correct across compressed days) and **snaps to whole hours**.
- **Click vs drag:** pointer travel ≤ 4px ⇒ a click (opens the editor); a sub-hour shove snaps to zero but still
  counts as a drag and never opens the dialog.
- **Commit:** primary bar/segment ⇒ `PATCH /work-items/:id {startsOn, endsOn}` as full ISO instants (a bare date
  would be re-anchored to midnight and lose the hour). A non-primary sprint segment ⇒ that sprint's slice moves:
  the whole `extraSprints` set is sent, untouched slices with their **stored** plan (derived slices as nulls, Parallel
  ones as Parallel), and the dragged slice becomes Custom. A drag before the slices have loaded does nothing.
  Planning bars ⇒ `PATCH /planning-tracks/:id` with bare dates.
- **Refusals:** the API refuses an end before start, and a window outside an ancestor's window (400 `OutsideParent`,
  which the editor elsewhere lets a person override); on the chart the error is a toast ("Could not move that item"
  or the server's sentence) and the bar returns on refetch — no override prompt here.
- **Side effects:** every human move writes a date-change row (no reason, `justified` null), feeding "Dates changed
  N×", "Times extended" and delay notifications (Module 07).
- **Who may drag — discrepancy:** the page and chart comments say drag is ADMIN-only, but the chart is mounted with
  edit rights for every signed-in user, and the PATCH checks neither role nor ownership. So in the shipped code any
  user can drag *(from code)*. Opening the editor and the "+ child" pill are open to everyone by design.
- **No delete** from the chart (deletion stays on Work Items behind its confirm).

#### 1.13 Resources strip *(from code)*

Drawn under the chart on the same pixel axis, scroll-synced; only when "Resources panel" is on. Heading changes by
mode and data state.

| Mode | Rows | Per-day / per-span drawing | Heading |
|---|---|---|---|
| **Person** (default) | everyone with planned work or logged time in the window, sorted by planned load desc | one column per day: height = planned ÷ capacity (clamped to full, red over 100%); logged time as a 2px rule across the column (none when nothing logged — never a 0% rule); expander shows the person's task bands lane-packed | "Planned load, with logged time as the rule across each day" / "…your logged time…" (non-admin) / "Planned load — no time logged in this window" / "— checking logged time…" / "— couldn't load logged time" |
| **Skill** | one row per skill with demand | sweep of concurrent tasks needing that skill vs active people holding it; red when required > available or nobody holds it | "Concurrent tasks vs people holding each skill" (deliberately not called utilization) |
| **Progress** | people | the same rows, with animated progress fills on in-flight leaves | "Delivery progress per person" |

- **Name cell tip:** "Planned NN% of capacity — Xh of Yh" (or "against no working time in this window"), "Logged NN% —
  Xh, of which Yh on this board", "Booked past capacity on at least one day.", "Click to show only their work" / "Click
  to show everyone again".
- **Day tip:** date + name; "Planned Xh of Yh (<capacity source>) NN%"; up to 4 contributing tasks with hours, "+N
  more"; "Logged Xh — Yh on this board, Zh elsewhere" / "— none of it on this board"; "Present Xh · Yh not logged";
  one diagnosis line: "Nothing recorded — absent, or never entered." / "Present, but nothing logged." / "All of it
  logged against other work." For non-admins on others' rows: "Logged time isn't shown — you only see your own."
- **Skill span tip:** skill, span (office time), "N concurrent tasks · M people hold it" / "nobody holds this skill",
  "Short by K." / "Nobody can pick this up.", and the caveat "Concurrent tasks against headcount — not hours against
  capacity."
- **Empty states:** "Nothing scheduled in this window yet — run the scheduler to see how the work lands on people."
  (stale wording: the scheduler has no button); "This work carries no expertise tags…"; "None of the scheduled work is
  assigned to anyone yet."

#### 1.14 Project team panel *(from code)*

Avatar stack (max 4) → popover "<Project> team · N people · M open". Rows: avatar, name ("· left" for inactive,
not clickable), a bar proportional to that person's open items on this project, the count, a check when filtered.
Sorted active first, then most open, then name. Clicking a row toggles that person in the **assignee filter** (same
list as the toolbar picker); footer "Showing N of M" with a clear. The heavier roster editor (add/remove members) is
on Projects (Module 06).

#### 1.15 Editor & create from the chart

- Click a bar (or a row title) → Module 07's editor dialog **by id**, keyed per id; it shows its own loading state and
  "could not be loaded" with Close; later clicks land on the scrim. Save toasts "Work item updated", invalidates every
  selected board, closes. No Delete button here.
- "+ Feature / + Story / + Task" on a container → the same dialog in create mode, preset with kind, parent, project
  and the parent's sprint; toast "Work item created"; staged attachments upload against the returned id before it
  closes.

#### 1.16 States *(from code; observed: populated)*

| Condition | What shows |
|---|---|
| Projects or board loading | Content loading skeleton |
| Catalogue failed | "Couldn't load projects" · "Refresh to try again." |
| No projects | "No projects yet" · "Create a project before scheduling work against it." |
| A board failed | "Couldn't load the board" / "Couldn't load one of the boards" · "Refresh, or change the selection." |
| Sprint slice empty | "Nothing in <sprint>" · "Switch the scope to Everything to see the project's full tree." |
| No items | "No work items" · "This project has nothing to schedule yet." / "None of the selected projects has anything to schedule yet." |
| Search matches nothing | "Nothing matches "<query>"" · "Try a title, an id, a person, or a skill." |
| Starred view empty | "No starred items here" · "Star a row with the star beside its chevron, or press the star on the toolbar again…" |
| Only parentless leaves | "Nothing to draw a tree from" · "<Project> has work, but none of it is an Epic, Feature or Story…" |
| Level fallback | inline note above the chart (§1.5) |
| Actuals failed | plan still drawn; strip and focus footer say the logged side couldn't be loaded |

---

### 2. Sprint report dialog → PowerPoint deck

#### 2.1 Dialog *(from code)*

Title "Sprint report" · "Generate a PowerPoint for a sprint's delivery meeting." Opens on the chart's current
project and scoped sprint; every open starts fresh.

| Field | Control | Rules |
|---|---|---|
| Project | select of all projects ("Choose a project") | changing it clears sprint and release date |
| Sprint | select, newest first, "<name> · <start – end>"; disabled with no sprints ("This project has no sprints yet.") | default: the sprint running today, else the newest |
| Release date | date picker; hint "Defaults to the sprint end" | sent as `releaseDate`, default the sprint's end |
| (hint) | — | When no expertise named like "developer(s)" exists: "Add a DEVELOPER expertise under Admin → Expertise to generate the Dev deck." |

Buttons: **Cancel** · **Generate** (V1) · **Generate v2.0** (V2) · **Generate Dev** (V2 + the developer expertise lens;
disabled without it). Each shows "Generating…" while its request runs; all are held while one runs. Success
downloads the file and closes; failure shows the server's message(s) inline, else "Could not generate the report."

#### 2.2 Endpoint

`POST /sprint-reports` → `200` PPTX stream, `Content-Disposition: attachment; filename="<PROJECTCODE>-<sprint>-report[-v2].pptx"`
(non-alphanumerics → `-`).

| Body field | Type / validation | Meaning |
|---|---|---|
| `sprintId` | string, required | 404 "Sprint not found" |
| `version` | `V1` \| `V2`, optional (V1) | V1 = capped 12-ish slides; V2 = sprint-end reading, nothing left out, lists paginate |
| `releaseDate` | `YYYY-MM-DD`, optional | Title slide pill |
| `highlights` | string ≤ 4000, optional | One bullet per line → highlights slide(s) |
| `burndownBasis` | `HOURS` \| `ITEMS`, optional (HOURS) | What the burndown counts |
| `omit` | unique array of `burndown, progress, stories, flight, delays, team, risks, spillover` | Sections to leave out (title and glance always drawn) |
| `expertiseIds` | unique array ≤ 6 of expertise ids | Repeat the burndown slides per skill, over work assigned to its holders; 400 "Unknown expertise id" |

**Access:** ADMIN, or an employee who is a **member of the sprint's project** (403 "You are not on this project.").
A member sees only **their own** logged hours in the deck; the team slide notes "Logged hours are shown only for you;
an admin's copy shows everyone's." *(from code)*

#### 2.3 Slides (in order) *(from code)*

| # | Slide (title) | V1 | V2 | Content |
|---|---|---|---|---|
| 1 | Title ("SPRINT REVIEW") | ✓ | ✓ | Project, sprint name, date range, "Release · <date>" pill, generated-on |
| 2 | Sprint highlights | if given (≤8 bullets) | paginated | The typed bullets |
| 3 | Sprint at a glance | ✓ | ✓ | V1 tiles: Ready for release % (n of N stories), In QA, Delayed (past planned end). V2 tiles: Total, Completed (% of stories), Incomplete. Status-mix donut (one slice per state), "Stories by priority" chart, Effort card (initial vs modified estimate, logged, completion %) |
| 4 | Sprint burndown | ✓ | ✓ | Remaining vs ideal line per working day (Hours or Stories), scope line, caveats (unestimated tasks, items with no history) |
| 5 | Scope by day (bars) | ✓ | ✓ | Hours/stories in the sprint per day with "What changed the scope" panel (added, extended, reduced, removed, net change) |
| 6 | Scope, day by day | — | paginated (11 days/slide) | Ledger: opening, moves by cause, done, closing, "Why" |
| 7 | Every scope change | — | paginated (14/slide) | Each step: item, story, assignee, from → to, end-date moves |
| 8 | Progress by feature | ✓ (≤8 features, epic table, late groups) | — | Stories per feature by status; epics with features, stories, done, delayed |
| 8′ | Project at a Glance (Gantt) | — | Feature slides then Epic slides, paginated by height | Each container's planned window and fill edge over a one-column-per-day sprint axis, late-story end marks, overall Epics/Features/Stories done |
| 9 | User stories | ✓ | ✓ (paginated, 17 lines/slide) | Grouped Epic › Feature; id, title, status, owner, feature, planned end |
| 10 | Work in flight | ≤15, furthest along first | paginated, soonest planned end first | Open stories by stage: Ready to merge, QA in progress, Ready for QA, Blocked, Under development |
| 11 | Delays & why | ≤10, worst first | paginated, after risks | Stories delayed now or finished late, with the recorded reason; counts delayed now / finished late / returned from QA |
| 12 | Team & effort | ≤10 people | paginated | Owned, done, estimate hours vs logged hours chart |
| 13 | Risks & blockers (+ spillover in V1) | one closing slide: ≤3 blocked, ≤3 risks, spillover fills the rest | blocked then risks, paginated | Blocked items with reasons; open risks with "N days at risk", addressees |
| 14 | Spillover | (inside 13) | own slide(s) | Open stories that carry into the next sprint ("Unfinished work moves to <next>" / "Open work carries into <next> unless closed by the sprint end") |

Expertise lenses (and the Dev deck) repeat slides 4–7 per requested skill after the sprint's own, titled with the
skill and the number of holders (never names); a skill with no assigned work says so.

---

## Business rules & computations

### B.1 Chart computations *(from code)*

**B.1.1 Axis & zoom.**
- Window: a hand-set timeline range if stored; else **fitted to the work**: earliest start − 2 days … latest end + 4
  days; nothing dated ⇒ today ± 365 days. If **every** selected project carries a tag (a department view), the
  default is instead today − 1 calendar month (day clamped) … today + 14 days.
- Visible span at zoom *z*%: `30 days ÷ (z/100)²` across the pane (quadratic magnification).
  `zoomForVisibleDays(d) = clamp(round(100·√(30/d)))`. Default and legibility floor = 14 days visible.
- Effective zoom = stored zoom if touched this session, else `max(zoomToFit, floor)`;
  `zoomToFit = clamp(floor(100·√(viewport ÷ contentWidthAt100%)))`.
- Frame a range: zoom so the range fills 82% of the pane, centred.
- Compressed axis: closed days get zero width; pixel↔time conversion is piecewise, so drags and markers stay
  correct.

**B.1.2 Scope.** `resolveScope`: Everything if `completeView`; else a pinned sprint if it still **holds work**; else
**Auto** = the sprint covering today (soonest-ending if several), else the next to start, else the most recently
finished — candidates limited to sprints holding work (primary or pinned membership); none ⇒ unscoped. A sprint
slice keeps its members plus every ancestor; containers are then rolled up over what survived.

**B.1.3 Bar tone.** Project mode: hashed project hue for every bar. State mode:

| State | Tone |
|---|---|
| NEW | muted grey, faded, 22% fill |
| ACTIVE | info blue |
| BLOCKED | error red |
| READY_FOR_QA, READY_TO_MERGE, READY_FOR_RELEASE | attention amber ("finished, waiting on somebody") |
| QA_IN_PROGRESS | violet |
| REOPENED | chart hue, pulsing |
| DONE | success green + check texture |
| RELEASED | own "released" token + check ("Released / Closed") |
| PAUSED | disabled grey, faded |
| REMOVED | grey outline, no fill |

Containers (State mode) take **delivery health**, decided in this order:
1. own state PAUSED ⇒ *Paused*; own state BLOCKED ⇒ *Blocked*;
2. any blocked descendant (container or leaf) ⇒ *Contains blocked work* (red);
3. own state complete (DONE / READY_FOR_RELEASE / RELEASED) ⇒ *Done* (green + check);
4. ledger verdict, if ≥1 day recorded: net lost days < 3 ⇒ *On track or ahead* (green); 3–4.99 ⇒ *Slight delay*
   (blue); ≥ 5 ⇒ *Significant delay* (orange);
5. no recorded day: no leaves ⇒ *No children* (grey); else *No progress recorded* (grey, faded — never green).

**B.1.4 Progress fill edge ("complete through" instant).**
- Complete states ⇒ full.
- Epic/Feature/Story (ledger kinds): no recorded day ⇒ empty; else `today shifted back by netLostDays working days`,
  clamped to the bar. `netLostDays = Σ(1 − days recorded per entry) + working days from the item's ledger anchor to
  today with no entry` (Module 07's day ledger; computed server-side, shared with the deck).
- Task/Bug: ratio `(estimate − remaining) ÷ estimate` clamped 0–1 (no estimate or nothing logged ⇒ empty); the edge
  is start + ratio × the bar's **working minutes** (not pixels). Remaining < 0 ⇒ full fill + "over estimate".
- **Late ring:** `daysPastDue = max(0, floor(today/day) − floor(end/day))` for open items with an end date.

**B.1.5 Subtree summary (container card).** One iterative, cycle-guarded walk: leaves (REMOVED excluded) bucketed
done / blocked / not started / paused / in flight (ACTIVE, READY_FOR_QA, QA_IN_PROGRESS, READY_TO_MERGE, REOPENED) —
buckets sum to the leaf count; blocked list includes containers; overdue = leaves ended before today and not
complete; unscheduled = leaves missing a date; people, unassigned; Σ estimate over estimated leaves; Σ positive
remaining; overruns counted separately.

**B.1.6 Risk roll-up.** Each open risk climbs from every linked item to every ancestor (counted once per risk);
exposure = list, `boundDays = Σ daysAtRisk` (an upper bound, labelled as such), unquantified count.

**B.1.7 Utilization (Person mode).**
- Demand: leaves with both dates, not REMOVED (Skill mode also drops complete work).
- Capacity per person-day: day not in the loaded calendar ⇒ *unknown* (0, not an overload); closed day ⇒ 0;
  else the employee's committed daily minutes if set, else the calendar's expected minutes (480 if unset ⇒
  "assumed 8h day").
- Planned minutes per day = Σ over tasks of the **working minutes** of the task inside that day (overlaps **sum**,
  so double-booking reads above 100%).
- `plannedRatio = planned ÷ capacity`, `actualRatio = loggedTotal ÷ capacity`; null when capacity is 0; never
  clamped in data (clamped only for drawing). Roll-up = Σplanned ÷ Σcapacity over the window. Overload = any day
  planned > capacity. On-board minutes are always clamped to ≤ the day total.
- Skill mode: sweep line over task edges; required = live tasks needing the skill in each span; available = active
  holders; overload if required > available or available = 0; adjacent identical spans merge.
- Person bands: greedy first-fit lane packing by start; more than one lane = booked against themselves.

**B.1.8 Done window.** Keep non-terminal rows; keep terminal rows whose `doneAt ≥ today − N days`; unknown `doneAt`
from an older API is kept; ancestors of kept rows stay as context.

### B.2 Working calendar (shared by scheduler, chart and deck) *(from code)*

- One fixed office offset from UTC (0 in the reference). A working day of *m* expected minutes is split: morning
  09:00 → min(13:00, 09:00 + m); afternoon from 14:00 for the remaining minutes. 480 ⇒ 09:00–13:00 + 14:00–18:00;
  450 ⇒ afternoon ends 17:30; 240 ⇒ morning only. Non-working days have no windows; a day with null minutes uses 480.
- `nextWorkingInstant(t)`: first instant ≥ t inside a window, or −1 when the loaded calendar runs out.
- `addWorkingMinutes(t, m)`: walk windows consuming m minutes; −1 if the calendar runs out.
- `workingMinutesBetween(a, b)`: overlap of [a, b) with windows.
- Walks start no earlier than the calendar's first loaded day (bounded work for absurd dates).

### B.3 Auto-scheduler — `POST /scheduling/run` *(from code)*

**Status:** endpoint, service and planner work and are tested; **no UI calls it** (the toolbar's Run / Reset
Schedule buttons were removed "while the display is settled"). The strip's empty-state text still tells users to
"run the scheduler".

**Request (ADMIN only, 403 otherwise):** `{ projectId: string (required), anchor: ISO-8601 instant (required),
sprintId?: string }`. Returns `{ scheduled: number, warnings: { workItemId, code, message }[] }`.

**Inputs loaded:**
1. Work items of the project (and sprint, if given), not deleted: id, kind, priority, state, estimate, parent,
   assignee.
2. Calendar days from the anchor's office day to anchor + 400 days.
3. Active employees with committed daily minutes; every employee's skills (org-wide pool).
4. Dependencies and skills of the loaded items.
5. **Commitments outside the run:** per assignee, the latest `scheduledEnd > anchor` of their other open items ⇒
   that person's initial "next free" instant (busy elsewhere until then, still eligible after).
6. **External predecessors** (deps outside the loaded set): their stored ends, used as start floors.

**Algorithm (`planSchedule`):**
1. Keep only **schedulable** tasks: kind Task/Bug and state not closed (DONE, READY_FOR_RELEASE, RELEASED, REMOVED).
   Containers are not placed (they roll up on read); finished work keeps its dates; REMOVED never takes capacity.
2. Classify every dependency edge: in scope ⇒ real edge (indegree); out of scope with a stored end ⇒ start floor only;
   unknown ⇒ warning `missing-predecessor` ("…edge ignored").
3. **Scarcity index:** for each skill, `Σ demanded minutes (estimate or 480 default) ÷ max(1, people holding it)`;
   a task's scarcity = the max over its skills.
4. **Ready queue:** a binary min-heap of tasks with indegree 0, ordered by: priority (P1 first, unset last) → higher
   scarcity first → id. (Replaces an O(n² log n) re-sort.)
5. Pop a task; estimate = its estimate or **480 minutes**.
   - If any predecessor was skipped ⇒ skip, warning `no-eligible-employee` ("Predecessor X was not scheduled.").
   - Earliest start = anchor, raised to `nextWorkingInstant(end)` of every placed in-scope predecessor and of the
     latest external floor; if any gate is beyond the calendar ⇒ skip, `calendar-exhausted`.
   - Preferred person = the current assignee; if unassigned, the assignee of the latest-ending predecessor (chain
     continuity).
   - **`pickEmployee`:** eligible = people holding **every** required skill (case-insensitive; no skills ⇒
     everyone). For each: start = `nextWorkingInstant(max(theirNextFree or anchor, earliestStart))`, end =
     `addWorkingMinutes(start, estimate)`; drop if either is −1. If the preferred person is a candidate, take them.
     Otherwise sort by earliest end → fewest surplus skills (`max(0, held − required)`) → fewest skills → id.
   - No candidate: if someone has the skills ⇒ `calendar-exhausted` ("No working time remains…"); else
     `no-eligible-employee` ("No employee holds every required skill (…)" / "No employee available…").
   - Placed ⇒ record start/end/assignee, set that person's next-free = end; if the assignee changed ⇒ warning
     `assignee-reassigned`.
6. Decrement successors' indegree; push those reaching 0.
7. Anything never popped is in a cycle ⇒ warning `cycle` ("Part of a dependency cycle — not scheduled.").

**Writes:** one transaction updating each placed item's `scheduledStart`, `scheduledEnd`, `assigneeId` (always
written explicitly) and `updatedById` = the operator; then **one** `ScheduleRun` row (project, sprint, anchor, items
moved, run by, run at) — never one date-change row per item. Not applied: per-person daily capacity
(`committedDailyMinutes` loaded but unused), container date write-back, QA/merge stages, partial days already worked.

### B.4 Sprint-report computations *(from code)*

**Scope.** Members = items in the sprint by primary sprint or pin (Module 06/07 multi-sprint rules), live, of this
project; plus every ancestor (for module names) and every live descendant (for roll-ups), up to 8 levels.

**Per row (stories and other report rows):**

| Field | Rule |
|---|---|
| planned end | own scheduled end, else the latest descendant end, else the sprint's end |
| delayed / delayedDays | not closed and planned end < today; days = today − planned end |
| completedOn / lateByDays | day of the transition that completed it; late = completedOn − planned end if positive |
| carriedFrom | stated pin to this sprint **and** primary sprint started earlier ⇒ that sprint's name (grouped under "Carry-over from earlier sprints") |
| addedMidSprint | not carried and (created, or pinned) after the sprint's **midpoint day** |
| failedQa | transitions inside the sprint from READY_FOR_QA/QA_IN_PROGRESS back to ACTIVE/REOPENED/NEW, over the row and its descendants |
| delayReason | when delayed, late or blocked: latest human end-date push with a reason (+ " (justified)"), else the block reason, else "No reason recorded" |
| notes | "Carried over from …", "Added mid-sprint", "Blocked — …", "Delayed N days", "Finished N days late", "Did not pass QA (×N)", "Ready for release", "Released / Closed", "Will not be released", "k/n tasks done" |
| status group | Under development (NEW, ACTIVE, REOPENED, PAUSED) · Blocked · Ready for QA · QA in progress · Ready to merge · Done · Ready for release · Released / Closed · Removed |
| bucket | Not started (NEW) · Under development (ACTIVE, REOPENED, BLOCKED, PAUSED) · Development completed (READY_FOR_QA, QA_IN_PROGRESS) · Testing completed (rest) · Removed |

**Headline (stories):** committed; completed = DONE/READY_FOR_RELEASE/RELEASED; incomplete; ready = READY_FOR_RELEASE
only (%); released; remaining = committed not yet ready/released (Done included); in QA; delayed; estimate vs
initial estimate (first recorded estimate value); logged; completion % = logged ÷ estimate. KPIs also count
dev-complete, in development, not started, blocked, removed, carry-over, added mid-sprint, outstanding blockers.

**Burndown:**
- Units = the sprint's stories' tasks (Hours) or stories (Items). A unit counts from when it joined; joining by the
  **planning cut-off (the sprint's midpoint day)** counts as Start (planned), later is scope change.
- Remaining at each working day's end = open units' weight; burned once it reaches a complete state having been open
  after joining (arriving complete is neither). A story set to REMOVED takes its tasks out; moving to another sprint
  takes a unit out.
- Hours weight at an instant = estimate as of that instant (reconstructed from estimate revisions) minus estimates
  of slices carried to other sprints by then (primary sprint only); a non-owning sprint uses its slice share.
  With logged time available, Hours burns by time logged (capped at what the sprint holds).
- Ideal line from Committed to 0 across working days; `vsIdeal = ideal − remaining` at the latest point (positive =
  ahead). States: future (not begun, nothing drawn), active, ended.
- Scope change by cause: added, extended (later end / bigger estimate), reduced (smaller estimate / slice carried),
  removed; net = added + extended − reduced − removed.

**Team:** per person owned, done, estimate, logged (null — hidden — unless the viewer is ADMIN or that person).

**Spillover:** every report row not closed; next sprint name; whether the sprint has ended.

### B.5 Cross-cutting rules

1. **One ordering source:** priority P1 is most urgent; unset sorts after every value; every reader uses the shared
   rank, never a raw comparison.
2. **Complete vs closed:** complete = DONE, READY_FOR_RELEASE, RELEASED (counts as delivered); closed = complete +
   REMOVED (out of play). Cancelled is never delivered.
3. **Schedules are instants** (office 09:00/18:00 convention), sprint bounds are dates converted to 09:00/18:00
   instants for comparison.
4. **Privacy:** planned load is public; logged time and attendance are the owner's or an admin's.
5. **Container dates are derived on read**, never written by the scheduler; a human-set container window is kept.
6. **Absence of measurement is never health:** no ledger day ⇒ grey, empty fill; no logged time ⇒ no rule, not 0%.

---

## Data touched

| Entity | Read | Write | Where |
|---|---|---|---|
| WorkItem | ✓ (board, run, deck) | dates (drag, scheduler), assignee (scheduler), any field (editor) | chart, scheduler, editor |
| WorkItemDependency | ✓ | — | arrows, cards, scheduler |
| WorkItemSprint (pins / slices) | ✓ | slice windows (segment drag) | segments, scope, deck |
| WorkItemExpertise, EmployeeExpertise, Expertise | ✓ | — | skills, scheduler eligibility, deck lenses |
| WorkItemTag, Tag | ✓ | — | tag filter, dots |
| WorkItemDateChange | ✓ (counts, extensions, delay reasons) | HUMAN row per drag | chart columns, deck |
| WorkItemStateChange | ✓ (blocked count, finish dates, QA returns, burndown history) | — | chart, deck |
| WorkItemFieldChange | ✓ (estimate revisions, sprint moves) | via editor | deck |
| WorkItemDayEntry (day ledger) | ✓ | — | fill edge, health |
| PlanningTrack, WorkItemStageChange | ✓ | track target (drag) | planning bars, milestones |
| DeliveryRisk, DeliveryRiskItem, DeliveryRiskAddressee | ✓ | — | risk icons, deck |
| Sprint, Project, ProjectMember | ✓ | — | scope, picker, team panel, deck access |
| Employee | ✓ | — | pool, names, capacity |
| CalendarDay | ✓ | — | axis, capacity, scheduler, burndown |
| TimeEntry, AttendanceRecord | ✓ (scoped) | — | strip, focus, deck team |
| WorkItemStar | ✓ | toggle | starred view |
| ScheduleRun | — | one row per run | scheduler |
| View preferences (per user, browser) | ✓ | ✓ | toolbar |

---

## Pain points in the reference app

1. **The scheduler is invisible.** A complete, tested planner has no button; the strip's empty state still says
   "run the scheduler". Its output is also unsafe to run often: it rewrites assignees across a project with a
   one-line audit and no preview or undo.
2. **Drag rights contradict themselves.** Comments say ADMIN-only; the code lets everyone drag; the API checks
   nothing. A drag records a date change with **no reason**, while the editor asks for one on later ends (Module 07).
3. **Outside-parent refusals are dead ends on the chart** — a toast, the bar snaps back, no "save anyway" path the
   editor offers.
4. **Too many controls with hidden coupling.** Depth silently changes scope (2↔3), the sprint control swaps between
   two different widgets by depth, the Done window is disabled by scope, a level preference falls back per project.
   Each rule is documented in code, but a user meets them as surprises.
5. **Ten-point priority scale** with inverted intuition (P1 = most urgent) needs explanatory tooltips everywhere.
6. **Utilization is two different measures** (hours vs capacity in Person mode, concurrency vs headcount in Skill
   mode) in one strip; Progress mode is a thin variant. Capacity can come from four sources the user must decode.
7. **Two series that disagree** (on-board logged vs day total) forced clamps and special sentences.
8. **Performance fragility:** a thousand-row chart needed a single shared tooltip layer and memoised roll-ups to stay
   responsive; container windows and health are recomputed client-side on every board.
9. **Office offset hard-coded to UTC** in several places; any non-UTC office shifts every denominator by a day.
10. **Sprint deck is a fixed PowerPoint** with three near-identical buttons (Generate, v2.0, Dev); the Dev deck
    depends on an expertise literally named "developer"; V1 caps lists silently relative to V2.
11. **Burndown planning cut-off is the sprint midpoint** — work added in the first half is "planned", which hides
    early scope creep.
12. **Tags drive a hidden default window** (all-tagged selection → −1 month … +14 days) with no visible cue.

---

## TIDEMARK

### What changes

- **Design:** the calm pro workspace — off-white canvas, white cards, ink text, **one indigo accent** (selection,
  focus, today line, the active toggle), hairline borders. The Gantt lives under the sidebar group **Plan**
  ("Roadmap"); the sprint deck is reached from **Insights → Sprint review** as well as from the chart. Colour on
  the chart is reserved for meaning, not decoration.
- **Lifecycle:** TIDEMARK's explicit work-item lifecycle NEW → ACTIVE → READY_FOR_QA → QA_IN_PROGRESS →
  READY_TO_MERGE → DONE → READY_FOR_RELEASE → RELEASED, with BLOCKED / PAUSED / REOPENED / REMOVED off-path.
  Bar tones collapse to five families so the chart stays calm: *not started* (NEW — outline), *in progress*
  (ACTIVE, REOPENED — indigo), *waiting* (READY_FOR_QA, QA_IN_PROGRESS, READY_TO_MERGE, READY_FOR_RELEASE — slate
  with a dotted fill), *delivered* (DONE, RELEASED — solid ink with a check), *stopped* (BLOCKED — red; PAUSED,
  REMOVED — faded). Delivery-health on containers keeps the reference's order of tests (§B.1.3) and its
  never-green-without-evidence rule, with three hues (on track, behind, blocked) plus grey.
- **Scope made explicit:** one **Scope** control (Whole project · Sprint ▸ picker) independent of depth; depth only
  opens rows. The Done window becomes a visible chip ("Hiding done work older than 2 months ×").
- **Drag is role-gated:** ADMIN and the project's lead may drag; everyone else opens the editor. A drag that moves an
  end later asks for a one-line reason inline (popover on drop), matching Module 07; an outside-parent refusal shows
  "Save outside <parent>" / "Cancel" in the same popover.
- **Scheduler surfaced as "Plan for me" (ADMIN):** a dialog with anchor date and scope (project / sprint), a **dry
  run** listing proposed moves and warnings (cycles, missing skills, reassignments) before anything is written, and
  an "Undo last plan" built on the run record. Respect per-person daily capacity (Module 09's committed minutes).
- **Resources strip** keeps Person (hours vs capacity) as the default and moves Skill concurrency into a separate tab
  labelled "Skill coverage"; Progress mode is dropped (fills already show progress).
- **Priority:** keep P1–P10 in data but show bands (Critical / High / Medium / Low) in filters and the Pri column.
- **Sprint review:** one "Generate review" action with options (detail: summary / full; burndown: hours / stories;
  lens: any skill(s), not one named "developer"; sections to omit), plus an in-app **Sprint review page** that shows the
  same model (tiles, burndown, lists) before exporting. Planning cut-off is configurable (default: first two working
  days).

### Screens → kit

| Screen / part | Kit element or block | Gaps (elements.md) |
|---|---|---|
| Page frame | `pageHeader` ("Roadmap", project picker as aside), layout `wide` | B9 console sidebar |
| Toolbar filters | `filters` with active chips (projects, priority bands, tags, assignees, starred, dates) | **B8** filters with chips + saved per user (**D16**) |
| Project picker grouped by tag | `combobox` multiple, grouped with tri-state group rows | **B5** grouped pickers |
| Search | compact inline search with match count | **B10** |
| Depth / end marks / planning view / resources mode | `tabs` (segmented variant) | — |
| Zoom, Today, Frame | buttons + `gantt` camera API | part of **C3** |
| Settings menu | `menu` / popover with `toggle` rows | **C21** |
| Legend | `hoverCard` | **C21** |
| Tree + timeline | **`gantt`** (tree with kind icons, weighted rails, columns, roll-up pills, progress fill, state/priority colour, dependency arrows, today line, sprint range bands, milestones, planning-track bars, contribution slices, focus/dim, search ring, drag move/resize with snap and role gate, refusal snap-back with reason, keyboard nudge) | **C3** (P0 · XL); tree rules **D4**; computed roll-ups **D1** |
| Hover cards | `hoverCard` driven by the gantt's single tooltip layer | **C21** |
| Blocker chain on a late item | `dependencyChain` in the leaf card's "Why late?" link | **C23** |
| Resources strip | `gantt.utilizationStrip` (per-day columns, logged rule, red > 100%) | part of **C3**; data via **D1** views |
| Skill coverage tab | `heatmap` (skill × day, ramp 0–100%, "over") | **C4** |
| Team panel | `avatars` + `menu` list with `meter` per person | **B2** meter, **C21** |
| Editor / create child | Module 07's record dialog | **B11** stacked dialog |
| Sprint review page | `kpi` / `stats` tiles, `chart` (burndown: multi-series with dashed ideal; stacked scope bars; donut), `dataTable` (stories, in flight, delays, team, risks, spillover) | **B1** chart variants, **C17** kpiCard, **B4** grouped table |
| Generate review (PPTX) | `dialog` + form → export | **D12** exports |
| Plan for me (scheduler) | `dialog` + preview `dataTable` of moves and warnings + confirm | needs a server procedure with loops (**D1**/runtime), **D17** not needed (on demand) |

### Generator fallback (what the manifest can do today)

- **Roadmap:** a `dataTable` of work items grouped by parent (kind column, indented title), with start/end/state/
  assignee/sprint columns, filters via typed `query` params, plus a `calendar` range per sprint — the **C3**
  fallback from elements.md. Bars, arrows and drag are not available; dates are edited in the record dialog.
- **Container dates and health:** stored `startsOn`/`endsOn` on containers maintained by `aggregate` hooks from
  children (min/max) until **D1** views exist; health shown as a `status` derived from the counts of blocked / done
  children; the ledger-based delay verdict waits for D1.
- **Lifecycle:** the explicit 12-state `workItem` workflow (data-model.md) gives bar tone and the "waiting" family;
  free state jumps from the reference are not reproduced (**D3**).
- **Resources:** a `meter` per person (planned hours ÷ capacity for the chosen window) on a "Load" tab, computed by
  `aggregate` fields; no per-day columns or logged rule.
- **Scheduler:** not generated. Fallback is manual dates; the "Plan for me" dialog is listed as a follow-up needing a
  server-side algorithm capability.
- **Sprint review:** an in-app page of `kpi`, `chart` (single-series burndown from stored daily snapshots written by
  a sprint timer step) and `table` blocks; PPTX export waits for **D12**.
- **Preferences:** URL query only (**D16**); the view does not persist per user.
- **Live updates:** polling (`each.live`) instead of SSE (**D9**).
- **Schedule precision:** TIDEMARK's WorkItem stores `startsOn`/`endsOn` as dates (data-model.md); the hour precision
  the reference keeps for scheduler output is dropped unless the model gains instants.

### Open questions

1. Who may drag bars in TIDEMARK — ADMIN only (the reference's stated intent), or also project members (the
   reference's actual behaviour)?
2. Should "Plan for me" ship in v1, and may it reassign work, or only move dates of already-assigned items?
3. Does TIDEMARK keep hour-precision schedule instants (needed for the scheduler's half-day placement and the
   per-day load maths), or day precision only?
4. Keep the sprint deck as PPTX, or replace it with the in-app review page plus PDF export?
5. Is the department default window (tagged selection → −1 month … +14 days) wanted, and if so as a visible preset
   rather than a hidden rule?
6. Burndown planning cut-off: sprint midpoint (reference) or a configurable number of working days?
