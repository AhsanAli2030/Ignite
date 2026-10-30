# Module 11 — Time Log & Daily Progress

> Part of the TIDEMARK spec. Written from a look-only reading of the reference app's source (web + API + Prisma
> schema + design notes) and the look-only exploration (headings, buttons, inputs, table headers, screenshots).
> Evidence: *observed* = seen in the exploration output; *(from code)* = read in the source; *(inferred)* = a
> deduction, not exercised. No record was created, changed or deleted. No real names, projects or figures appear
> here; formats are described instead.

## Purpose & users

Two daily surfaces that answer two different questions, and must never be confused:

| Surface | Question | Unit | Who writes | Stored as |
|---|---|---|---|---|
| **Time Log** `/time-log` | "Where did my attended hours go today?" | minutes (h:mm), per person, per item, per day | the person (self only); an admin for anyone | `TimeEntry` rows (many per person/item/day) |
| **Daily Progress** `/progress` | "Did this Epic / Feature / Story move a full day today?" | days of work (0, ½, 1, up to 8) per item per day | the item's assignee or an admin *(design)*; any signed-in user *(current code — see pain points)* | `WorkItemDayEntry` (one per item/day) |

- **Employees** open the Time Log every day: record attendance segments (office / home) on the left, spread
  those attended minutes over their assigned work on the right, optionally record the day's progress on the
  Stories / Features / Epics they own.
- **Admins** use the same Time Log for anyone (an employee picker in the top bar) and are never blocked by the
  attendance write-lock.
- **Leads / PMs** use Daily Progress each morning: one row per Epic → Feature → Story in flight, one cell per
  working day, "Confirm" the rest of the day as normal, and write a reason under any day below 1.
- Both surfaces sit in the planning module of the reference app's sidebar (it is not admin-only) *(from code,
  docs/navigation-modules.md)*.

The two are deliberately independent *(from code, comments in `day-entries.service.ts` and
`day-log-activity.ts`)*: logged minutes are hours a **person** spent; a progress day is a **claim about the item**.
Logged time is shown on Daily Progress only as read-only *evidence* beside the cell.

---

## Screens

### 1. Time Log — `/time-log`

- **Role:** every signed-in user with an employee record. Admin sees an extra subject picker. A non-admin with no
  employee record gets 403 from every endpoint *(from code `resolveEmployee`)*.
- **Wrapper:** the page is wrapped in the **write-lock gate** (§1.8).
- **Layout** *(observed + from code)*:
  1. Top bar (app shell): for admins only, an **employee picker** pill on the right ("whose day is shown").
  2. **Day strip** across the full width (one row, under a visually hidden `<h1>` "Time Log").
  3. *(Sprint band — component exists, currently commented out of the page; endpoint still live.)*
  4. Body split **1 : 2** (≥ xl breakpoint; stacked below): left **Day rail** (attendance + coverage), right
     **Task log panel** (assigned work + hour cells + progress cells). The body owns the only scroll.
  5. Overlays: **History sheet** (right side sheet), **Note / entries dialog**, **Work-item dialog**
     (edit or create, shared with Module "Work items").

#### 1.1 Employee picker (admin only)

| Element | Behaviour |
|---|---|
| Trigger | Rounded pill: avatar + name + chevrons; placeholder "Select an employee"; skeleton while options load |
| Popover | Searchable command list ("Search employees…", "No employee found."); each row = avatar, name, sub-line "Admin/Employee · time zone", check on the current one |
| Default subject | The admin's own employee record if present in the options, else the first option *(from code `subjectEmployeeId`)* |
| Source | `GET /attendance/employees/options` (cached 5 min) |
| Effect | Re-scopes every query on the page (`employeeId` param) and favourites (an admin starring while viewing someone edits *that person's* favourites) |

Non-admins have no picker: their log is always their own.

#### 1.2 Day strip *(observed: 14 day cards, month caption, ‹ › arrows, "Today")*

| Part | Rule |
|---|---|
| Window | 14 consecutive days ending at an **anchor** (default today). ‹ moves the anchor back 7 days; › forward 7 days, never past today (disabled at today) |
| Caption | Month of the window, "YYYY/MM" or "YYYY/MM – YYYY/MM" when it spans two months |
| Card | Weekday (or "Today"), day number, a one-word footer: logged hours rounded to the nearest half hour ("3.5h"), or "Holiday", or "—" |
| Card tone *(from code `dayCardState`)* | none: attended = 0 and logged = 0 → neutral; logged ≥ attended (attended > 0) → **logged** (green wash); 0 < logged < attended → **partial** (amber); attended > 0, logged = 0 → **miss** (red); logged > 0 with no attendance (legacy) → logged |
| Off days | Non-working day (calendar, falling back to Sat/Sun) with nothing recorded → faded; a named holiday with nothing recorded → info (blue) wash and the word "Holiday" |
| Selected | Filled with the accent; today (when not selected) gets an inset ink ring |
| Tooltip / a11y | "YYYY/MM/DD[ — holiday] — attended Xh Ym · logged Xh Ym"; `aria-pressed` on the selected card |
| "Today" button | Resets both the selected date and the anchor to today; disabled when already there |
| Data | `GET /time-log/coverage?employeeId&from&to` (14 rows); placeholder zero cards while loading |

#### 1.3 Sprint band *(from code; not rendered at the moment)*

Lanes under the strip, one per **project the person is on** (team membership ∪ projects holding work assigned to
them), each with its sprints drawn as bars on the same 14-column grid. Lane dot is filled for a team member,
outlined for "not on the team — you hold work here". Bar tooltip: project · sprint, start → end (N days), "N open
items assigned to you", "X logged in view". Clicking a sprint focuses the strip on it (anchor = sprint end or today;
selected date = today if inside the sprint, else its end). Up to a fixed number of lanes, then "Show N more
projects". Source `GET /time-log/timeline`.

#### 1.4 Day rail (left third) — attendance for the selected day

| Section | Content |
|---|---|
| Holiday line | When the calendar names the day a holiday: a generic "Holiday" label + the name |
| Attended headline | Big figure "Xh Ym attended", the day's span "· 9:00 AM – 6:15 PM" style, and two chips **Office Xm** / **Home Xm** (tinted when > 0) |
| Day bar | A horizontal bar of the work segments placed proportionally between first check-in and last check-out (office = info colour, home = chart colour); min block width 1.5 % |
| **Segments** (h2) + **Add** | Grid ledger: Type pill · Start · – · End · duration · delete. Empty day → an illustration only (*observed*) |
| **Work logged** (h2) | Logged total, a coverage bar (logged ÷ attended, full when over) and one sentence (below) |

Segment rows *(from code `SegmentRow`, `NewSegmentRow`)*:

| Field | Input | Validation / behaviour |
|---|---|---|
| Type | Pill button toggling **Office ⇄ Home** | Saves immediately (PATCH `type`) |
| Start, End | `time` inputs (24 h `HH:MM`), dashed underline | Commit on blur; End must be after Start ("Check-out must be after check-in.") → reverts; server also refuses overlaps ("Overlaps the 9:00 AM–1:00 PM segment.") |
| Duration | Read-only, from the record | — |
| Delete | Icon revealed on hover; confirm "Delete this segment?" — "The day's attended total shrinks accordingly. Time already logged on tasks may block this." | Server refuses when the shrink would leave logged > attended ("This would leave more time logged than attended — reduce logged time first.") |
| Add | Appends an **unsaved draft row** (start = last segment's check-out, or 09:00; type Office). Several drafts may be open | A draft saves itself once both times are valid; drafts persist per (employee, day) in local view prefs, at most 10 days kept (oldest evicted) |
| Non-work types | Break / holiday / leave records show as a read-only badge + time range + link "Manage in Attendance" | Edited only in the Attendance module |

Coverage sentence *(from code `coverageOf`)*:

| State | Condition | Copy (paraphrased) | Tone |
|---|---|---|---|
| none | attended = 0 and logged = 0 | Nothing recorded yet | muted |
| legacy | attended = 0, logged > 0 | Logged with no attendance recorded | red |
| over | logged > attended | "X more logged than attended" | red |
| full | logged = attended | "All X logged" | green |
| partial | otherwise | "X still to log" | amber |

Endpoints: `GET /attendance/records?employeeId&from=to=date` (limit 100), `POST /attendance/records`,
`PATCH /attendance/records/:id`, `DELETE /attendance/records/:id` (owned by the Attendance module; scoped to self for
employees).

#### 1.5 Task log panel (right two thirds)

**Toolbar** *(observed: search icon, "All projects", "All states", "Worked today", filter picker, "New task")*

| Control | Values | Notes |
|---|---|---|
| Search | Collapsible icon → field "Search tasks…" | Debounced 300 ms; matches the item title **or its Story's** title; not persisted |
| Projects | Multi-select, "All projects" | Persisted; ids of deleted projects are dropped |
| Sprints | Multi-select of the chosen projects' sprints ("Project — Sprint" when > 1 project) | Persisted; membership = primary **or** attached sprint |
| Kind | Task, Bug, Story, Feature, Epic, "All kinds" | Single |
| State | Multi-select of every state except Removed, "All states" | Removed is never in this universe |
| Priority | Multi-select incl. "none" (untriaged) | Shared priority filter widget |
| Tags | Multi-select; an item with **any** chosen tag passes | |
| **Worked today** | Toggle | Item "touches the day": logged > 0 that day, **or** created that day (UTC), **or** its planned window covers the day (a half-set window = that single day) |
| **Favorites** | Toggle | Only starred items |
| Clear | Ghost button, only when a stored filter is set | Leaves the search phrase alone |
| **Confirm ‹Weekday YYYY/MM/DD› (N)** | Outline button, only when a ledger row (Story/Feature/Epic) is on screen | Writes a full day on each on-screen ledger row that is offered and has no entry; disabled with tooltip when none; toast "N days confirmed." |
| Filter picker | Menu "Show filters" with a checkbox per control + "Show all" | Which controls get permanent space; default **Projects, State, Worked today**; a dot on the trigger when some are hidden; an active filter always shows its control |
| **New task** | Primary | Opens the work-item create dialog preset: kind Task, assignee = subject, project/sprint pre-filled when the day's rows share exactly one |

Filters (except search) and the visible-control set persist per user (view prefs) *(from code `view-prefs.ts`)*.

**Column header** (shared grid): Task · State · (history) · (note) · **Today** · **Progress**.

**Groups** (server-paginated by group, 20 per page; "Load more · showing N of M groups"):

| Group kind | Header title | Rows inside |
|---|---|---|
| Story | the Story's title; eyebrow "Project · sprint names" | the person's Tasks / Bugs under it. If the Story itself is assigned to them, the header is itself a loggable row (hours, note, history, progress, favourite) |
| "No story" (per project) | "No story" | Tasks / Bugs with no Story parent |
| "Epics & Features" (per project) | "Epics & Features" | Containers assigned to them |

Group header controls: collapse chevron (none when empty), "+ child" pill (Story → Task), total "Xh Ym today",
edit pencil, favourite star.

**Group order** *(from code)*: has a favourite ↓, has time today ↓, most recent day the person logged on any of its
rows ↓, title (bucket title prefixed by project) ↑, unique key ↑. **Rows within a group:** favourites first, then
minutes today ↓, then creation order.

**Task row** *(from code `TaskRow`)*:

| Cell | Behaviour |
|---|---|
| ☆ Favourite | Toggle (`PUT/DELETE /work-items/:id/favorite?employeeId`); orders the log |
| Kind icon + title | Opens the work-item dialog; done states dimmed. Under it: estimate chip and a **date line** — planned window "13 Jul – 26 Jul" style, else "created 13 Jul"; tooltip "Created … · Planned …" |
| Sprint chip | When the item is in > 1 sprint: the sprint covering the day, + "carried" when that is not its home sprint (tooltip explains) |
| "+ child" pill | Adds the default child kind (Story → Task; Task/Bug → none) |
| State select | All states. Choosing **Blocked** opens an inline reason box under the row: "Why is "‹title›" blocked?", saved reason chips (kind BLOCKED), Enter saves (Shift+Enter newline), Esc cancels; the state is not changed until a reason is given |
| History | Opens the history sheet (§1.7) |
| Note | Disabled until time is logged ("Log time first"); stays visible when an entry has a note |
| **Today (hours)** | See below |
| **Progress** | Day cell for ledger kinds (Story/Feature/Epic); tooltip when outside the item's planned dates: a day recorded here still counts |

**Hours cell** (B12 h:mm input) *(from code `HoursCell`)*:

- Two 2-digit fields `[h] h [mm] m` inside one pill; commit on blur of the pair or Enter.
- Unparseable input → reverts to the stored value. `0` → deletes the single entry. Otherwise update the single
  entry, or create one (`POST /time-entries`).
- When the item already has **≥ 2 entries** that day, the cell becomes a read-only total button "Manage entries" →
  opens the entries dialog.
- **Fill** (revealed on hover): adds the day's remaining unaccounted minutes to this row. Disabled reasons:
  locked day; no attendance ("Record attendance first — task time can't exceed attended time."); fully accounted;
  already over.
- Disabled entirely when attended = 0 or the day is write-locked.
- Server errors (e.g. the cap) show as a toast and revert.

**Empty / loading** *(observed)*: "No matching tasks — No work items assigned to you match these filters." with an
illustration; "Loading…" while fetching.

#### 1.6 Note / entries dialog *(from code `TaskNoteDialog`, `EntryComposer`)*

| Part | Content |
|---|---|
| Header | "Project · sprint", kind icon + title |
| Who | Initials avatar of the assignee ("You" if none), "Xh Ym logged · N entries" |
| "Your note" | The entry list: each entry row shows duration + rendered note; click to edit |
| Entry composer | `[h] h [mm] m` + markdown note editor ("What this time went to. Paste a screenshot to attach it."), **Delete** (existing only, no confirm), **Cancel**, **Save** |
| Add entry | Outline "+ Add entry" → empty composer |
| Footer hint | Saved to the task's history; images stay with the entry. **Close** |

Composer validation: whole numbers only ("Enter whole numbers — hours in one field, minutes in the other."); total ≥ 1
minute ("Enter the time spent — at least one minute."); server message shown inline otherwise. A day holding one
entry opens straight into its editor. Pasted / dropped images upload as work-item attachments of kind `TIME_ENTRY`
and are referenced from the note's markdown. Every row saves itself; there is no dialog-level save.

#### 1.7 History sheet *(from code `TaskHistorySheet`)*

Right-side sheet for one task, scoped to the subject employee:

| Block | Content |
|---|---|
| Header | Task title, its Story, state |
| Stats | **Logged** (amber when over estimate), **Estimate**, **Remaining** or **Over**; radial gauge of logged ÷ estimate with "%" |
| Per-sprint split | Only when the task is in > 1 sprint: one row per sprint (home sprint marked, the one covering the selected day marked "now"), bar of worked vs sprint estimate, "This sprint: …", "N sprints · X in total"; warning when per-sprint estimates add up to more than the task's own |
| 14-day column chart | Minutes per day, window ending at the later of today and the newest entry; tooltip "Weekday YYYY/MM/DD · Xh Ym / nothing logged" |
| Day groups | Newest first, labelled "Today" / "Yesterday" / date; total per day; each day expands into the same entry list editor ("Edit this day") |
| Empty | "Nothing logged yet — Hours recorded against this task show up here, newest first." |

Source: `GET /time-log/tasks/:id/history?employeeId` → `{ task, entries[], sprints[], sprintTotals }`.

#### 1.8 Write-lock behaviour *(from code `WriteLockGate`, `AttendanceWriteGate`)*

- The session carries a lock state `{ locked, streak, missingDays[], lockedSince, message, thresholdDays }`
  (computed by the attendance-lock module; the sweep and its notices are in Module 13).
- **Locked** = lock enabled and the person's most recent run of *working* days (before today, after joining and any
  amnesty date) with **no logged time** has length ≥ threshold (default 3). Only logged time clears a day.
- First visit while locked → a **full-page locked screen** (illustration, "Locked since …", a headline from the
  admin-configured message with `{days}` substituted, the missing days, an acknowledge action). Acknowledgement is
  kept for the browser session per lock start.
- After acknowledging → a **sticky banner** "Locked — N working days with no attendance or time logged", the first
  sentence of the message, "Last day for an admin to fill: …", and "Why am I locked?" (re-opens the screen).
- Only **writes on the missing days** are disabled: segment add/edit/delete, hour cells, Fill, entry composer,
  Add entry. Other days and all reading/navigation stay live. Tooltips explain (shared locked hint).
- Server: every time-entry and attendance write calls the gate; a write touching a missing day returns **HTTP 423**
  `{ error: "AttendanceLocked", message, lock{…} }`. Admins and users without an employee record bypass. The MCP
  tool path goes through the same service, so it is gated too.

#### 1.9 Time Log endpoints

| Method | Path | Role | Query / body | Returns / rules |
|---|---|---|---|---|
| GET | `/time-log/coverage` | any; employee → self | `employeeId?` (admin), `from`, `to` (YYYY-MM-DD, span 1–92 days) | `[{ date, attendedMinutes, loggedMinutes, isWorkingDay, holidayLabel }]` one per day |
| GET | `/time-log/timeline` | same | same window | `{ employeeId, projects[{ id, name, active, isMember, openItems, loggedMinutes, sprints[{ id, name, startsOn, endsOn, openItems, loggedMinutes }] }] }` |
| GET | `/time-log/tasks` | same | `date`, `q`, `state`/`states`, `priority`/`priorities` (incl. `none`), `tags`, `kind`, `projectId`/`projects`, `sprintId`/`sprints`, `favoritesOnly`, `workedOnly`, `page`, `pageSize` (≤ 50, default 20) | `{ employeeId, page, pageSize, totalGroups, groups[{ story{ id?, title, projectId, projectName, sprintName, kind: STORY/CONTAINERS/null, row? }, tasks[DayTaskRow] }] }` |
| GET | `/time-log/tasks/:id/history` | same | `employeeId?` | `{ task{ id, title, state, storyTitle, estimateMinutes }, entries[{ id, date, minutes, note }], sprints[slice], sprintTotals }` |
| GET | `/time-entries` | any; employee → self | `employeeId?`, `from?`, `to?` | `[TimeEntryRow]` newest first |
| POST | `/time-entries` | any (self); admin for anyone | `{ workItemId, date, minutes ≥ 1 (int), note?, employeeId? }` | 201; 403 "You can only log your own time."; 400 "Unknown task." (missing, deleted or Removed); 409 cap; 423 lock |
| PATCH | `/time-entries/:id` | owner or admin | `{ minutes? ≥ 1, note? (null clears) }` — item, date, person immutable | 200; 409 cap (delta-aware); 423 lock |
| DELETE | `/time-entries/:id` | owner or admin | — | 204; 423 lock |
| PUT / DELETE | `/work-items/:id/favorite` | any; `employeeId` honoured for admin | — | 204 |
| PATCH | `/work-items/:id` | per Work-items module | `{ state, blockedReason? }` | state change from the row |
| GET / POST / DELETE | `/saved-reasons?kind=` / `/saved-reasons` / `/saved-reasons/:presetId` | self | kind `DATE_CHANGE`/`BLOCKED`/`SHORT_DAY`; text trimmed, 1–200 chars | first read seeds 3 defaults per kind; ≤ 20 per kind |

`DayTaskRow` = id, title, kind, state, blockedReason, assignee{id,name}, estimateMinutes, projectId, sprintId,
sprintName, isPrimarySprint, sprintCount, myMinutesToday, favorite, createdAt, scheduledStart, scheduledEnd,
progress (`{ entry{days,text}|null, offered }` for ledger kinds, `null` for Task/Bug).

---

### 2. Daily Progress — `/progress`

- **Role:** every signed-in user (not admin-only). Write rule — see business rules.
- **Layout** *(observed)*: page header "Daily Progress"; a toolbar row; a full-height table with a sticky header
  and the first two columns frozen (tinted edge once scrolled sideways); page-size selector (10–50).

**Toolbar**

| Control | Behaviour |
|---|---|
| Date range picker | Two-month calendar, "Clear range" (→ back to today). Default **today → today**. Server allows ≤ 31 calendar days and returns one column per **working** day (calendar, else weekdays) |
| Project | "All projects" or one project; persisted per user |
| Search | "Search epics, features and stories…", clear ×; client-side over title, `#number` or number; a match keeps its ancestors and shows its whole subtree |
| **Confirm ‹Weekday YYYY/MM/DD› (N)** | Primary. For the **last** day in the range: every visible, editable row that is offered that day and has no entry gets a full day (1). Never overwrites. Toast "N days confirmed." Disabled when N = 0 |

**Columns** *(observed headers: ID, TITLE, PRIORITY, STATE, ASSIGNED TO, TARGET START, TARGET END, ‹day›, REASON)*

| Column | One-day view | Range view | Content |
|---|---|---|---|
| ID | ✓ | ✓ | `#number` |
| Title | ✓ | ✓ | expander (Epic → its Features, Feature → its Stories; "Show/Hide features of …"), kind icon, title (opens the item dialog in place); indent by depth (0/1/2) |
| Priority | ✓ | — | P-level + band chip |
| State | ✓ | — / ✓ | state chip (range view keeps State) |
| Assigned to | ✓ | ✓ | avatar + name or "Unassigned" |
| Target start / end | ✓ | — | the item's window (own date, else rolled up from descendants), "—" for an unset side |
| ‹Weekday YYYY/MM/DD› ×N | 1 column | 1 per working day | **Day cell** + logged-work evidence (+ reason icon popover in range view) |
| Reason | ✓ | — (popover per cell) | inline reason editor |

**Day cell** (C6) *(from code `DayCell`)*:

| State | Rendering |
|---|---|
| Not offered (outside the item's window, or finished with an incomplete window) | "·", or the stored value, read-only |
| Not editable | stored value or "—" |
| Ghost (no entry) | presets **0 · ½ · 1 · +**, with **1** drawn dashed as the suggestion; nothing is written until a click |
| Recorded | the matching preset filled; values < 1 in the error tone; "+" filled when > 1 |

Clicks: same value again → **clear** (back to ghost; `DELETE`); 1 or more → saves at once; **below 1** with no
stored reason → the cell goes *provisional* (ring) and the Reason editor opens; the day is saved only when a reason
is given. "+" opens a number field (step 0.5, 0–8; "Days must be between 0 and 8."), Enter saves, Esc cancels.

**Reason** *(from code `ReasonCell`)*: inline text ("A sentence is enough" / "Why only ½?"), saved-reason chips of kind
SHORT_DAY, and — on a Feature — chips copying its Stories' short-day reasons for that date; "Save"/"Saving…";
Enter saves, Esc closes; an expanded textarea for a longer reason; empty below 1 → "A day below 1 needs a reason.".
Stored reasons show as text ("Add a note" when none).

**Logged-work evidence** *(from code `LoggedWorkIndicator`)*: when anyone logged time that day on the row or any
descendant in the same project, a chip "Xh Ym" opens a popover "Work logged on ‹day›" listing each contributing item
(#number, title) × person with minutes; clicking an item opens it. Columns holding evidence are drawn wider.

**Empty states:** "No epics or features in flight — Nothing is scheduled across these days, so there is no progress to
record."; with a search: "Nothing matches — No epic or feature on this page has that title or number."

**Endpoints**

| Method | Path | Role | Body / query | Rules |
|---|---|---|---|---|
| GET | `/work-items/day-log` | any | `from`, `to` (≤ 31 days, to ≥ from), `projectId?`, `q?` | rows `{ id, number, title, priority, state, kind, parentId, assignee, startsOn, endsOn, days[{ date, entry{days,text}|null, offered, loggedWork{ minutes, contributions[] } }], editable }` |
| POST | `/work-items/day-log/confirm` | any | `{ date, itemIds[1..500] }` | creates `days = 1` only where no entry exists; returns `{ written }` |
| PUT | `/work-items/:id/days/:date` | any *(code)* / assignee or admin *(design)* | `{ days: 0–8, ≤ 2 decimals, text? }` | upsert; below 1 needs text; stamps the ledger anchor; Epic cascades |
| DELETE | `/work-items/:id/days/:date` | same | — | 204, row removed (ghost again) |
| GET | `/work-items/:id/timeline` | any | — | item dialog's ledger timeline (entries, automatic runs, date changes) |

---

## Business rules & computations

### Time

1. **Attended minutes** of a day = Σ (check-out − check-in) over that person's segments of type **OFFICE or HOME**
   only. Break, holiday and every leave type never count *(from code `attendedMinutes`)*.
2. **Logged ≤ attended per day** *(from code)*: on create, `Σ other entries + new minutes ≤ attended` else 409
   "Only X of attended time is unaccounted for this day."; on update the row's own old minutes are excluded first
   (delta-aware). The reverse guard lives on attendance: shrinking or deleting a segment that would leave
   logged > attended is refused (409). Both run under a per-employee row lock (`SELECT … FOR UPDATE` on the
   employee, first statement in the transaction) so concurrent writes cannot race past the cap.
3. **No logging on removed items:** an item that is missing, soft-deleted or in state **Removed** refuses new
   entries ("Unknown task."). Existing entries survive a delete and stay on every total.
4. **Any kind carries time** (Task, Bug, Story, Feature, Epic) — the Time Log universe is everything assigned to the
   person except Removed.
5. **Several entries per (person, item, day)** are allowed; the hour cell edits the single entry, ≥ 2 entries go to
   the dialog.
6. `originTz` of an entry = the employee's time zone at write time; `date` is a calendar day (UTC midnight).
7. **Sprint attribution** *(from code `timeline`, `sprintSlices`)*: an item may be in several sprints (home sprint +
   attached carry-overs). A day's minutes belong to **exactly one** sprint: the first of the item's sprints (ordered
   by start, then name) whose window covers the entry's date; none covering → *unattributed*. Open-item counts are
   permissive (a carry-over counts as open in every sprint it is in). The row's sprint chip = the home sprint if it
   covers the day, else the first attached sprint that does.
8. **Coverage** state and day-card tone as tabled in §1.2 and §1.4; `pct = round(logged / attended × 100)`.
9. **Compact hours** on day cards = minutes rounded to the nearest 30, shown as "Nh" with one decimal.
10. **Worked today** filter = logged that day **or** created that day (UTC) **or** planned window covers the day.
11. **Coverage / timeline window:** 1–92 days, else 400.

### Progress ledger

12. **Ledger kinds:** Epic, Feature, Story. Tasks and Bugs have no ledger (their progress derives from estimate vs
    logged). The Time Log's progress cell is `null` for them.
13. **Value:** `days` ∈ [0, 8], ≤ 2 decimals; UI presets 0, ½, 1 and a custom value. **Below 1 requires a reason**
    (server 400 "A day below 1 needs a reason."). Saving a different number keeps the old one in `previousDays`.
14. **Ledger anchor** (`WorkItem.ledgerFrom`): stamped **once** with the date of the first write (upsert, confirm or
    cascade), never moved. Before the anchor (or when unset) an unrecorded working day counts as a **full day**
    (assumed); on/after it an unrecorded day counts as **zero**. The item dialog's timeline collapses consecutive
    unrecorded days into runs flagged `assumedFull` true/false.
15. **Offered on a day** (`showsOnDay`) given the item's window (own scheduled dates, each side falling back to the
    min start / max end of non-removed descendants, truncated to the day):
    - full window → offered only inside it, whatever the state;
    - finished state (closed states) with partial or no window → never offered;
    - no window → offered every day;
    - partial window → offered on the side it has, open on the other.
    A row is also offered on any day with logged-work evidence.
16. **Confirm** writes `days = 1` for listed ids that are ledger kinds and have no entry for that date — never an
    upsert, so a deviation recorded seconds earlier survives. Ids travel explicitly (what the user saw), ≤ 500.
17. **Epic cascade:** writing an Epic's day (upsert or confirm) copies the same value and reason onto each of its
    non-removed **Features offered that day that have no entry**; never overwrites; does not cascade to Stories.
18. **Story shortfall notice:** a Story day saved below 1 (where it was not already below 1) notifies the parent
    Feature's assignee (kind and routing in Module 13).
19. **Range:** ≤ 31 calendar days, to ≥ from; columns are working days only (calendar `isWorkingDay`, else Mon–Fri).
20. **Order:** depth-first by path of numbers (Epic → its Features → their Stories), parentless rows by own number.
21. **Who may write (design intent):** ADMIN or the item's assignee ("own items only"). The Time Log already applies
    it client-side (`progressEditable` = admin or viewing one's own log).
22. **Logged-work evidence** rolls each time entry up its ancestor chain while staying in the same project; minutes
    ≤ 0 ignored; contributions grouped by (item, person), sorted by item number then name.

---

## Data touched

| Model | Fields used | Notes |
|---|---|---|
| `TimeEntry` | id, workItemId, employeeId, date (day), minutes (int ≥ 1), note (markdown), originTz, createdById, updatedById, timestamps | indexes (workItemId), (employeeId, date) |
| `AttendanceRecord` | employeeId, date, checkIn, checkOut, type (OFFICE, HOME, BREAK, HOLIDAY, LEAVE_FULL/HALF/SHORT, PROBATION_LEAVE_FULL/HALF/SHORT), description, originTz | written from the rail; owned by Attendance |
| `CalendarDay` | date, isWorkingDay, expectedMinutes, holidayName | working days, holiday labels |
| `WorkItemFavorite` | employeeId, workItemId (unique pair) | Time Log ordering |
| `WorkItemDayEntry` | workItemId, date (unique pair), days Decimal(4,2), text, previousDays, authorId, updatedById | the ledger |
| `WorkItem` | kind, state, blockedReason, assigneeId, parentId, projectId, sprintId (+ attached sprints), estimateMinutes, scheduledStart/End, createdAt, deletedAt, number, priority, **ledgerFrom** | |
| `WorkItemDateChange` | read for the item timeline | Work-items module |
| `DateChangeReasonPreset` | userId, kind (DATE_CHANGE, BLOCKED, SHORT_DAY), text ≤ 200, sortOrder | per-user chips, 3 seeded defaults, ≤ 20 per kind |
| Work-item attachment (kind TIME_ENTRY) | images pasted into entry notes | |
| Lock state | streak, missingDays, lockedSince, message, thresholdDays | Attendance-lock module |
| Notification | Story shortfall | Module 13 |

---

## Pain points in the reference app

1. **Write rule drift on the ledger.** The design notes say "admin or the item's assignee"; the current API lets any
   signed-in user record (or confirm, or clear) any Epic/Feature/Story day, and every row returns `editable: true`.
   Combined with "Confirm (N)" over all projects (*observed* in the hundreds), one click can stamp write-once
   anchors on work the clicker does not own.
2. **Two progress vocabularies on one screen.** The Time Log mixes minutes and "days" cells in adjacent columns;
   the difference (person-hours vs item-claim) is only explained in code comments.
3. **Sprint band dead code.** The band and `/time-log/timeline` are live server-side but commented out of the
   page.
4. **Range errors look like emptiness.** A Daily Progress range over 31 days gets a 400 the page does not surface;
   the table falls back to "No epics or features in flight" *(inferred from code: no error branch)*.
5. **Hidden controls.** Fill, history and note buttons appear only on hover; the blocked-reason box appears only
   after choosing Blocked; filters can be hidden behind a picker with just a dot to say so.
6. **Deleting an entry has no confirmation**; deleting a segment can fail late with a 409 the user must decode.
7. **Day-unit cells offer "½" as the only fraction** while the API accepts any 0.01 step; the custom field uses 0.5
   steps — three different granularities.
8. **UTC-day conventions** (creation day, planned window) can put an item on the "wrong" local day for users far
   from UTC *(from code comments)*.
9. **Lock acknowledgement is per browser session**, so the full-page notice reappears in each new tab session.

---

## TIDEMARK

**Placement** (calm pro workspace: off-white canvas, white cards, ink text, one indigo accent, slim dark sidebar):

| Menu group | Item | Route |
|---|---|---|
| My work | **Time log** | `/time-log` |
| Plan | **Daily progress** | `/progress` |

**What changes**

- **One rule for who records progress:** the item's assignee or an admin, enforced in the procedure (not just
  `editable`). Confirm only touches rows the caller may write, and is scoped to the chosen project (no "all
  projects" confirm).
- **Words, not two units in one row:** the Time Log's ledger column is labelled "Day's progress" with a one-line
  legend ("hours = your time · days = how far the item moved"); progress cells only on Story/Feature/Epic rows.
- **Visible affordances:** Fill, history and note are always-present quiet icon buttons; Blocked opens a small
  dialog with saved-reason chips; the filter bar shows active chips (B8) instead of hidden controls.
- **Errors say what they are:** range > 31 days is prevented in the picker (max-span preset) and a server refusal
  shows as an inline error, not an empty table. Entry delete asks for confirmation; a segment delete that would
  break the cap is disabled up front with the reason.
- **Sprint band dropped** from v1 (the sprint chip + history split carry attribution); the timeline read stays
  available for Module "Insights".
- **Fractions:** presets 0, ¼, ½, ¾, 1 and "+" (custom, 0.25 steps, ≤ 8) — one granularity everywhere.

**Elements and blocks**

| Screen part | Kit element / block | elements.md |
|---|---|---|
| Employee picker (admin) | `combobox` with avatar rows, in `pageHeader` actions | A |
| Day strip | `calendar` **day-strip** variant: 14 tinted cards (logged / partial / miss / none / holiday), paging by 7, Today | **B3** |
| Day rail: attended headline + office/home chips | `facts` + `status` chips | A |
| Day bar | `meter` **splits** variant (office / home over the day span) | **B2** |
| Segments ledger | `editableList` (rows: type toggle, two time inputs, duration, delete; unsaved drafts) | **C14** |
| Coverage | `meter` + one-line `status` sentence | A |
| Task log | `dataTable` **grouped & foldable** (Story / No story / Epics & Features), sticky header, inline cells | **B4** |
| Hour cell | `field` **hours:minutes** duration input committing on blur | **B12** |
| Filters | `filters` with **active chips**, saved per user | **B8**, D16 |
| State + blocked reason | `combobox` + `dialog` with reason chips (`combobox` create-on-type) | B5 |
| Entries dialog | `dialog` + `editableList` of entries; note as `richTextEditor` (fallback text area), images via `fileUpload` (fallback none) | C14, **C7**, C9, D6, D11 |
| History sheet | `dialog` (side) with `kpi`, radial `meter`, `chart` (14-day columns), per-sprint `meter` rows | C17, B2 |
| Lock | `lockScreen` (full page + sticky banner, per-day disabled writes on 423) | **C25** |
| Daily progress table | `ledgerGrid`: tree of Epic → Feature → Story × working-day columns, presets, ghost cells, required reason below 1, evidence chip, "Confirm day (N)" | **C6**, C2 |
| Range + project | `periodPicker` (range, max 31 days) + `combobox` | **C12** |
| Item dialog | Work-items record dialog | B11 |

**Compiler / runtime gaps that apply**

| Gap | Effect here | Generator fallback today |
|---|---|---|
| **D1** computed views | attended minutes, coverage per day, logged ÷ attended, ledger anchor semantics, evidence roll-up | a `DaySheet` row per (employee, day) kept by `aggregate` steps (attended, logged); coverage tone computed from it |
| **D2** datetime difference | segment minutes | segments store `minutes` beside check-in/out; invariant check-out > check-in |
| **D8** cross-row rules | no overlapping segments; logged ≤ attended | `notExists` overlap check in `recordAttendance`; `logTime` procedure asserts `DaySheet.logged + minutes ≤ DaySheet.attended` |
| **D4** tree rules | Epic → Feature cascade, depth ordering | `recordDay` on an Epic loops its Features with a `find` + `notExists` guard |
| **D17** sweeps | the lock streak | lock computed on read is not possible; v1 uses a seeded/admin-set lock flag per employee (see Module 13) |
| **D16** prefs | stored filters, visible controls | URL query only |
| **D6 / D11** | markdown notes, pasted images | plain text note, no images |

**Generator fallback, concretely**

- Time log = a view with the day strip (`calendar` day-strip if B3 lands, else a 14-link row of dates), a left card
  (`facts` + segment `crud` via `recordAttendance`) and a right `dataTable` of the subject's assigned items for the
  date with an inline `logTime` form per row (h and m fields → minutes).
- Daily progress = until C6 exists, **one form per item and day** (`recordDay` procedure: item, date, days ∈
  {0, 0.25, 0.5, 0.75, 1, custom}, reason required when < 1, assignee-or-admin guard, stamps `ledgerFrom` when
  empty) reached from an indented `dataTable` (C2 fallback) filtered by date range ≤ 31 days; "Confirm day" as a
  `workflowActions` button calling `confirmDay(date, project)`.
- Lock = an `emptyState` banner when the employee's lock flag is set, plus a `pre` check in `logTime` /
  `recordAttendance` for the listed missing days.
