# Module 06 — Projects & sprints

> Part of the TIDEMARK spec. Written from the reference app's code (web `app/(dashboard)/projects`, `sprint-log`,
> `components/projects/**`, `components/sprint-log/**`, `lib/projects/**`; API `modules/projects/**`, the sprint parts of
> `modules/work-items/**`; schema `p1.schema.prisma`; design docs on open sprint editing, sprint removal, multi-sprint
> items, the sprint attachment log and operations tags) and from a look-only walk of `/projects` and `/sprint-log`.
> Markers: *observed* = seen in the running app; *(from code)* = read from source; *(inferred)* = reasoned, not run.
> No create, edit or delete was executed. Every name, number and date below is a format, not data.

Sibling modules: **Module 07 — Work items** (the editor's Sprint / "Also in" fields, the state guards, the bin),
**Module 08 — Board & pipeline** (the Planned column that writes the tentative sprint tag), **Module 09 — Sprint
planning** (capacity overrides per sprint, adding work to a sprint), **Module 10 — Gantt & scheduling** (sprint bands,
drag-to-reschedule a sprint, the project team panel, tag groups in the project picker, the sprint report).

---

## 1. Purpose & users

**What it is.** The planning grid everything else hangs off.
- A **project** is the container of a work-item tree, its sprints and its team.
- A **sprint** is a dated window (`startsOn`–`endsOn`, whole days) inside one project.
- Projects carry **tags**: free labels such as an operations group. Projects that share a tag read as one unit in
  the Gantt's project picker.
- A project's **team** (`ProjectMember`) says who is on it. It does not limit assignment. It does gate a few
  "project-wide" writes: risks, shared checklist steps and the sprint report.
- A work item has **one primary sprint and zero or more pinned ("Also in") sprints**. It can also carry one
  **tentative planned-sprint tag**, which is a hint and not membership.

**Users.**

| Who | What they do here |
|---|---|
| Admin | Creates, edits and deletes projects (name, tags, active). Everything an employee can do. Reads the Sprint Log. |
| Any signed-in user | Creates, renames, reschedules and removes **any** sprint. Edits **any** project's team. *(from code: these endpoints have no role gate, by design)* |
| Employee (UI) | Cannot open `/projects` or `/sprint-log`: the page is wrapped in an admin-only `RoleGate` and is missing from the employee nav. The API under it stays open, so sprint and team edits also happen from other screens (the Gantt team panel, the import screen's "new sprint"). |

**Where it sits.** "Software Managers" module → **Projects** (admin only). `/sprint-log` has a page but **no nav
entry** in the current nav config, so it is reached by URL only *(from code)*. Its design doc placed it in Admin.

---

## 2. Screen inventory

| Screen | Route / opener | Role (UI) | Kind |
|---|---|---|---|
| Projects (schedule) | `/projects` | Admin | page |
| Timeline view (year) | tab "Timeline" | Admin | view |
| Month view | tab "Month" | Admin | view |
| New / Edit project | header "New project"; card pencil | Admin | dialog |
| Delete project | Edit project → Delete | Admin | confirm |
| New sprint | card "Sprint" (calendar-plus) | anyone who reaches the page | dialog |
| Edit sprint (+ History) | click a sprint pill or band | any signed-in user | dialog |
| Remove sprint (move-to preview) | Edit sprint → Delete | any signed-in user | dialog |
| Team | card avatar stack, or the people icon | any signed-in user | large dialog |
| Sprint Log | `/sprint-log` | Admin | page |

---

## 3. Screens

### 3.1 `/projects` — Projects

- **Role.** `RoleGate roles=[ADMIN]`; a non-admin sees the gate's empty state. The projects API is open to every
  role, because pickers across the app read it *(from code)*.
- **Layout** *(observed)*.
  - Page header: title "Projects"; the primary button **New project** on the right (admin only).
  - Toolbar row:
    - left: tabs **Timeline** (list-start icon) and **Month** (calendar icon);
    - right: a period stepper.
  - Body: one **project card** per project, stacked, sorted by name ascending (server order). The cards sit inside
    one horizontal scroller so every project lines up on the same dates.
- **Period stepper.**

  | View | Controls | Label |
  |---|---|---|
  | Timeline | ‹ previous year · year · next year › · "This year" | year as `YYYY` |
  | Month | ‹ previous month · month · next month › · "Today" | month as `YYYY/MM` |

- **View preference.** The view (timeline / month) is saved per signed-in user (view-prefs store). A stored legacy
  value `gantt` is read as `timeline`. **Year and month are not saved**: the page always opens on today *(from code)*.
- **Auto-scroll.** On load, when the timeline shows the current year, the scroller moves so that today is one third
  of the way across. Any other year or view starts at the left edge.

#### Project card *(observed + from code)*
- **Accent.** A 4 px colour strip on the left. Its colour comes from the project's position in the list, cycling
  through 5 chart tokens. This is decoration only, not data.
- **Sticky header row.** It stays pinned to the scroller's left edge while the track scrolls. It holds:
  - the project name (h2) and an **Inactive** badge when `active=false`;
  - a muted line: "· N sprint(s) · Created by {name}" (creator shown only when known);
  - on the right:
    1. the **team avatar stack**: up to 4 faces and a "+N" count; hidden while the team is empty. Its accessible
       name is "Team · N people", and its tooltip lists the names. Clicking it opens Team.
    2. a **people icon** (Manage team): always shown, open to all.
    3. a ghost button **Sprint** (calendar-plus) that opens New sprint, open to all.
    4. a **pencil** (Edit project), admin only.
- **Body.**
  - While loading: a skeleton.
  - With no sprints: "No sprints yet — add the first one."
  - Otherwise the active view below.
- Each card fetches its own detail (`GET /projects/:id`) and its members (`GET /projects/:id/members`). That is
  2 requests per project on load *(observed in the API capture: one pair per project id)*.

#### Timeline view (whole year) *(from code)*

| Aspect | Rule |
|---|---|
| Scale | Fixed 8 px per day from 1 Jan to 31 Dec, so 365 or 366 days and about 2,920 px. The scroller reserves that width up front. |
| Axis | A 20 px month row with three-letter uppercase labels (JAN…DEC). Months alternate a faint muted tint, and a gridline marks each month start. |
| Sprints | Each sprint that meets the year is **clipped** to it. A clipped edge loses its rounding and border. |
| Lanes | Greedy packing: sprints are sorted by start, and each goes into the first lane whose last sprint ended *strictly before* it starts. Otherwise a new lane opens. Lanes are 28 px high with an 8 px gap. |
| Pill size | Width = days × 8 px − 2, with a minimum of 28 px. Below 28 px the pill is only a colour chip. The name shows at ≥ 48 px wide, and a 2-face facepile at ≥ 150 px. |
| Tint | The fill and border use the project accent mixed at 30 % / 52 %. The **current** sprint (today inside its window) is stronger: 42 % / 70 %. |
| Progress | An inner bar from the left at `pct` width (see R9). It is drawn only when the sprint has items. |
| Tooltip | "{name} · {start}–{end} · {P}% of {N} items · Created by {name}" |
| Today | A vertical 1 px line with a dot on top, only when today falls in the shown year. |
| Click | Opens **Edit sprint**. Allowed for any signed-in viewer (`canEditSprint` = signed in). |

#### Month view *(observed + from code)*
- One month as **40 px day columns**. The header shows a two-letter weekday over the day number.
- Saturday and Sunday are shaded. Today's column has a faint tint and a centred 1 px marker.
- Sprints are clipped to the month and lane-packed (34 px lanes). Each band shows the sprint name.
- A footer line appears when some sprints fall outside the month: "N more sprint(s) outside YYYY/MM."
- The month view shows **no progress fill and no faces**: that data is only in the timeline.
- Click opens Edit sprint.

#### States
- **Loading:** 3 skeleton cards.
- **Error:** empty state "Couldn't load projects", saying the API may be down.
- **Empty:** empty state "No projects yet". An admin also reads "Create the first project — sprints and work items
  hang off it."; others read "No projects to show."
- **Per card:** loading skeleton, or the no-sprints line.
- **Toasts:** "Project created/updated/deleted", "Sprint created/updated/removed", and the error message on failure.

#### Data loaded
- `GET /projects` returns the list.
- `GET /projects/:id` returns the detail with its sprints.
- `GET /projects/:id/members` returns the team.
- `GET /work-items` (flat, every project, admin scope) is loaded **once for the whole page**, only to compute the
  progress fill and faces on the timeline pills *(from code)*.

### 3.2 New / Edit project dialog
- **Opened by.** "New project" (header) or the card pencil. Admin only.
- **Title.** "New project", with the subtitle "A project holds its sprints and the work-item hierarchy." For edit:
  "Edit project", with "Update the project details."

| Field | Control | Rules |
|---|---|---|
| Name | text input | Required. The form shows "Name is required" when empty; the API requires a non-empty name. No uniqueness check. |
| Tags | chip input (free entry + suggestions) | See R4. Helper text: projects sharing a tag read as one group on the Gantt, one click selects them all, and a selection of only tagged projects opens on the last month plus two weeks ahead. |
| Active | switch in a bordered row | Default on. Helper text: inactive projects stay for history but drop out of pickers. |
| *(Deadline)* | **not in the form** | The API accepts `deadline` (`YYYY-MM-DD` or null), but no screen edits it. See R3. |

- **Tag chip input.**
  - Enter, a comma or leaving the field commits the draft.
  - The draft is trimmed. A case-insensitive duplicate is dropped silently.
  - Backspace in an empty draft removes the last chip. Each chip has a ✕ button named "Remove tag {t}".
  - Suggestions come from a native datalist: every tag on every project, deduplicated case-insensitively (first
    spelling wins), sorted.
- **Footer.** **Delete** (ghost, red) on the left, edit only. On the right: **Cancel** and **Create project** /
  **Save changes**, which reads "Saving…" while pending.
- **Edit round-trip.** The form sends exactly name, active and tags.
  - Tags that were *unknown* (missing on the response) are left out of the request, so the API leaves them alone.
  - Sending `[]` clears every tag.
- **Endpoints.** `POST /projects` and `PATCH /projects/:id` (admin).

### 3.3 Delete project (confirm)
- **Opened by.** Edit project → Delete, which closes the form and opens a confirm.
- **Copy.** "Delete this project?" says the project is permanently deleted, and that projects with sprints or work
  items can't be deleted (remove those first). Button: **Delete**.
- **API.** `DELETE /projects/:id` (admin, 204).
  - It returns **409** while any sprint or any *live* work item exists.
  - Otherwise it runs the sweep in R5.
  - The error message shows as a toast.

### 3.4 New / Edit sprint dialog
- **Opened by.**
  - New: the card's **Sprint** button.
  - Edit: a click on a pill or band.
  - The work-item import screen (Module 07) reuses the same dialog, with the name pre-filled from the sheet.

| Field | Control | Default (new) | Validation |
|---|---|---|---|
| Name | text, e.g. `Sprint 15` | empty, or the import's name | Required. |
| Starts | date picker | day after the latest `endsOn` among the project's sprints, else today | Required. |
| Ends | date picker | Starts + 14 days | Required, and must be on or after Starts. The message shows on Ends. |

- **New-sprint defaults.** The defaults are recomputed when the project's sprint list arrives, **unless** the user
  has already touched a date. Subtitle: defaults to the day after the last sprint ends (or today), 14 days long,
  adjust if needed.
- **Edit.**
  - Subtitle: anyone on the team can edit or remove a sprint, and every change is listed below. The wording is
    inaccurate: anyone *signed in* can, member or not.
  - The **History** section sits below the dates. See 3.4.1.
- **Footer.** **Delete** (edit only) · Cancel · **Create sprint** / **Save changes**.
- **Endpoints.** `POST /projects/:id/sprints` (create), `PATCH /sprints/:id` (edit). Both are open to any signed-in
  user.

#### 3.4.1 Sprint history list (inside Edit sprint)
- **Header.** An uppercase "HISTORY" label, with "N change(s)" on the right.
- **List.** Newest first: the API sends oldest first and the list reverses it. It is capped at 180 px and scrolls.
- **Each entry** is a dot-and-rail item. It shows one or two lines, then an avatar, a name and a relative time
  ("5 min ago"; the full timestamp is in the tooltip).
- **Line wording.**

  | Entry | Line(s) |
  |---|---|
  | `CREATED` (or no `from`) | "Created as {name} · {start}–{end}" |
  | A change of name | "Renamed {old} → {new}" |
  | A change of either date | "Rescheduled {old window} → {new window}" |
  | Name and dates both changed | both lines |
  | Nothing visible changed | "Edited" |

- **Synthesised creation.** A sprint older than the history table gets an undated **synthesised** creation entry.
  It shows "date not recorded", with a tooltip explaining that the sprint predates history tracking.
- **States.** Loading lines; the error message in red; "No history recorded."
- **Endpoint.** `GET /sprints/:id/history`.

### 3.5 Remove sprint dialog (move-to preview)
- **Opened by.** Edit sprint → Delete.
- **Title.** "Remove {sprint name}?"
- **Description**, which changes with the preview:
  - while loading: "Checking what this sprint holds…";
  - on error: the error message;
  - zero items: "No work items are in this sprint.";
  - otherwise: "N work item(s) is/are in this sprint", plus ", K of them carried over from another." when pinned-only
    members exist.
- **Body**, shown only when N > 0:
  - **Move them to**: a select. **Backlog** (default) first, then the project's *other* sprints sorted by start,
    each as "{name} · {start}–{end}".
  - A warning in the attention colour when time is attached: "{h:mm} logged during this sprint will no longer count
    toward any sprint."
- **Confirm button** (destructive): "Remove sprint and move N item(s)", or "Remove sprint" when empty.
  - It stays **disabled until both the preview and the sibling list have loaded**. Without that, confirming early
    would silently mean the backlog.
- **On error.** The dialog stays open so the person can pick again (for example when the target sprint was deleted
  in the meantime).
- **Endpoints.** `GET /sprints/:id/delete-preview` returns `{ primaryCount, pinnedCount, loggedMinutes }`.
  `DELETE /sprints/:id?moveTo=<sprintId>` (204). The parameter goes in the query string because a DELETE body is
  dropped by too many clients and proxies. Omitting `moveTo` means the backlog.
- **After success.** The client refreshes the projects, project detail, work items, the Gantt board for the project
  and the per-sprint slices.

### 3.6 Team dialog
- **Size and title.** Large: about 1,120 × 86 vh. Title "Team · {project}". Subtitle: click anyone to add or remove
  them; nothing is saved until Save.
- **Header counter.** A big number with the caption "ASSIGNED", showing the size of the draft selection.
- **Roster pane (left).**
  - **Search** over name, email or skill, as a substring match.
  - **Filter segments:** Everyone · On project · Not on project.
  - An **Inactive** toggle shows or hides inactive people. An inactive person *already on the team* always stays
    visible.
  - **Grid of person cards** (two columns on wide screens). Each card is a checkbox button and shows:
    - a large avatar (muted when inactive), the name, and Admin / Inactive badges;
    - the email;
    - up to 3 skill chips and "+N";
    - a meta line: project count ("N projects"), open items org-wide ("N open", plus "· M here" when M > 0), and
      the city part of the person's time zone.
  - Selected cards get an accent border and tint, and a filled check circle.
- **Team pane (right, 320 px, muted).**
  - Header: "On this project · N", with **Clear** to drop all.
  - One row per member: avatar, name, then "{open} open · {items} items here", or "New to this project" for an
    unsaved addition. A ✕ removes them.
  - Under each row, **admins** get an inline expertise multi-picker that edits the *person's* skills. Others see
    read-only skill chips.
- **Footer.**
  - A summary: "N to add · M to remove · K skill change(s)", or "No changes yet."
  - **Cancel**, and **Save team**, which is disabled while nothing has changed.
- **Save sequence.**
  1. `PUT /projects/:id/members` with the full set; the server works out the difference. On failure: an error toast,
     and the dialog stays open.
  2. One `PATCH /attendance/employees/:id {expertiseIds}` per person whose skills changed (admin endpoint), all run
     in parallel. Any failure produces "Team saved, but skills could not be updated for …".
  3. On success: "N people on this project" (or "Skills updated for N people"), and the dialog closes.
- **Draft seeding.** The draft is seeded **once per open** from the members list, so a later refetch cannot overwrite
  an edit in progress.
- **States.**
  - Skeleton cards while loading.
  - "Couldn't load the roster…" on error.
  - "Nobody matches "{q}"." or "Nobody to show with these filters."
  - An empty team reads "Nobody assigned yet — pick people from the roster."
- **Endpoints.** `GET /projects/roster` (everyone, inactive included; cached 5 min), `GET /projects/:id/members`,
  `GET /expertise` (the skill vocabulary).

### 3.7 `/sprint-log` — Sprint Log
- **Role.** Admin. The page has a `RoleGate`, and the API is `@Roles('ADMIN')`, so an employee gets 403.
- **Purpose.** Who attached or detached which sprint on which work item, and when. This covers both the primary
  sprint and the "Also in" pins.
- **Layout** *(observed)*: the page header "Sprint Log" sits above a data table with a filter bar.
- **Filters.**
  - **Project**: a combobox, "All projects" by default. Sent to the API.
  - **Sprint**: "Any sprint". Filtered in the browser; the options are the sprints that appear in the loaded rows.
  - **Person**: "Everyone". Filtered in the browser; the options are the actors in the loaded rows.
  - **Date range**: a two-month calendar with "Clear range". The default is today − 29 days → today. Sent to the API.
  - A free-text **search** over the rows: "Search the log…".
- **Table controls** *(observed)*: a **Columns** menu (At, By, Change, Item, Project); sortable headers; a page-size
  picker (10/20/30/40/50). Pagination appears only above 50 rows *(from code)*.

| Column | Content |
|---|---|
| When | Local date and time, `YYYY/MM/DD h:mm AM/PM`. |
| Who | The actor's display name. |
| Change | "Moved {old} → {new}" for a primary move (one detached, one attached), else "Attached A, B" · "Detached C". A muted **Also in** badge marks pin changes. |
| Work item | A kind badge, then the number (format `#412`), then the title. The title links to the item. A deleted item shows the title struck through, a **Deleted** badge, and no link. |
| Project | The project name. |

- **Cap.** The client asks for `take=500`. When exactly 500 rows come back, a note reads "Showing the latest 500
  changes — narrow the dates to see further back."
- **Endpoint.** `GET /work-items/sprint-log?project&sprint&by&from&to&take` (admin). Each parameter is optional;
  `take` is 1–500, default 200.

---

## 4. Business rules & computations

**R1 — Project identity.**
- `id` is a cuid.
- `code` is internal: derived from the name, unique, never shown or edited. The derivation:
  1. Uppercase the name.
  2. Turn every run of non-alphanumerics into `-` and trim the dashes.
  3. Keep the first 10 characters; use `PRJ` if nothing is left.
  4. On a collision, append `-2`, `-3`, … until the code is free.
- `createdById` is the creator's User id. "Created by" resolves it through that user's Employee row.

**R2 — Active.**
- A boolean, `true` by default. It does not cascade: sprints, items and members stay as they are.
- The rule "drops out of pickers" is applied **unevenly**:
  - the import screen hides inactive projects (unless one is already selected);
  - the Gantt picker lists them, marked "archived";
  - the Projects page shows an Inactive badge;
  - other pickers do not filter them *(from code)*.

**R3 — Deadline baseline** *(API only)*.
- `deadline` is the current commitment (a date, or null).
- `originalDeadline` is **pinned once**: set on create when a deadline is given, or on the first edit that sets one
  while it is still null. It is never accepted from a client and never rewritten.
- Slip = `deadline ≠ originalDeadline`. In a PATCH:
  - leaving `deadline` out keeps it;
  - `null` clears it (the baseline stays).
- Consumers: the attention service lists active projects whose deadline has passed and which hold overdue items.
  The deadline also appears in the assistant and MCP context.

**R4 — Project tags.**
- PATCH and POST semantics: leaving `tags` out keeps the links; present replaces them with exactly the list; `[]`
  clears.
- **Validation:**
  - an array of at most 10 strings;
  - each must contain non-whitespace and be at most 50 characters;
  - names are trimmed;
  - a **case-insensitive duplicate inside one request is refused** (400, naming the tag). This runs *before* any
    write, so a bad list never half-creates a project.
- **Storage.**
  - `ProjectTag` rows are global and created on write. A name match is case-insensitive, and the stored spelling
    wins.
  - Rows are **never deleted**, even when no project uses them. `ProjectTagLink` holds the many-to-many link.
- **Ordering.** Tag names are sorted per project.
- **Use (Module 10).**
  - The Gantt project picker groups projects by tag, one section per tag, plus "Other projects". A project with two
    tags shows in both.
  - The picker label shows the **tag name** when the selection equals exactly one tag's set of more than one
    project.
  - The "operational window" applies when **every** selected project has at least one tag and no range was set by
    hand. Then the timeline defaults to today − 1 calendar month (day clamped) → today + 14 days.
- **Not the same thing:** these are **not** work-item tags. Those are a separate, coloured vocabulary (Module 07).

**R5 — Project delete.**
- 404 when the project is missing.
- **409** while `sprintCount > 0` or `liveWorkItemCount > 0`. Live means `deletedAt = null`.
- Otherwise, in order:
  1. Purge every **binned** work item of the project through the work-item purge, which hand-cascades about a dozen
     tables without foreign keys.
  2. Delete the `ProjectMember` rows.
  3. Delete the `ProjectTagLink` rows (the tags themselves stay).
  4. Delete any stray `WorkItemDefaultParent` rows.
  5. Delete the project.

**R6 — Sprint default windows.**
- `SPRINT_LENGTH_DAYS = 14`. Server rules on create:

  | Input | Result |
  |---|---|
  | `startsOn` and `endsOn` | Taken as given. Rejected when `endsOn < startsOn`. |
  | `startsOn` only | `endsOn = startsOn + 14`. |
  | Neither | `startsOn` = the day after the latest `endsOn` among the project's sprints, else today (UTC). `endsOn = startsOn + 14`. |

- **Note.** `endsOn = startsOn + 14` gives an inclusive **15-day** window: two weeks *plus* the next sprint's first
  weekday. The client pre-fills the same values. Sprints are `@db.Date` (whole days).
- **Not enforced:** sprints in one project are not checked for overlap, gaps or unique names. The views handle
  overlap through lane packing.

**R7 — Sprint edits and history.**
- **Permissions.** Create, rename, reschedule and delete are open to **any signed-in user**. The decision record:
  "open the gate, keep the record". Admins have no sprint-specific privilege.
- **Edit validation.** Missing → 404. The date check runs on the **merged** pair (stored values overridden by the
  sent ones), so moving only the start past the stored end is refused.
- **No-op save.** If name, start and end are unchanged, nothing is written: no update and no history row.
- **Every real action writes one `SprintChange` row** in the same transaction:

  | Action | Columns written |
  |---|---|
  | `CREATED` | `to*` |
  | `UPDATED` | `from*` + `to*` |
  | `DELETED` | `from*` + `movedItemCount`, `movedToSprintId`, `movedItemIds` |

- **Row lifetime.** Rows are append-only and outlive the sprint.
- **History endpoint.**
  - Excludes `DELETED` rows and returns 404 once the sprint is gone.
  - Orders oldest first.
  - When there is no `CREATED` row, it **synthesises** one: undated, actor = `createdById`, values = the `from` of
    the oldest edit, else the sprint as it stands now.
- **Races.** Losing a race with a concurrent delete gives 404, not 500.
- **Gantt.** It can reschedule a sprint by drag, through the same `PATCH /sprints/:id` with dates (Module 10).

**R8 — Sprint membership of a work item** (current rule; the earlier "inheritance" and "cascade" designs are
superseded).
- **Rule.** An item is in sprint S when `WorkItem.sprintId = S` (its **primary**) or a `WorkItemSprint(item, S)` row
  exists (a **pin**, shown as "Also in"). **Nothing is inherited**: a Story in S does not bring its Tasks, and a
  Task does not bring its Story.
- **I1 — omit / replace / clear.** In `extraSprints` on POST and PATCH: leaving it out keeps the pins; present
  replaces the whole set; `[]` clears. This rule is load-bearing, because a Gantt drag or an inline edit never sends
  pins.
- **I2.** The primary is never also a pin. A pin equal to the primary is dropped silently. A sprint id that appears
  twice keeps the last entry.
- **I3 — promotion is one-way.** Making a pinned sprint the primary deletes that pin. The demoted primary is **not**
  re-pinned.
- **I4.** Changing the item's project clears its pins.
- **I5.** Every sprint, primary or pin, must exist and belong to the item's project. Otherwise 409 ("Sprint not
  found" / "Sprint belongs to a different project").
- **I8.** The backlog filter (`sprint=none`) means "no **primary**" and ignores pins.
- **I9.** A multi-sprint item is **one** row and one Gantt bar, cut into per-sprint segments.
- **A pin's own plan.**
  - An optional window (`scheduledStart`/`End`). Null means: derive it by clipping the item's schedule to the
    sprint.
  - An optional share of the estimate (`estimateMinutes`).
  - A `parallel` flag: when set, the window is the whole sprint, 09:00 on the first day to 18:00 on the last.
  - A pin's window is bounded by its ancestors' windows **in the same sprint**. Details are in Module 07.
- **Dangling ids.** Since there are no foreign keys, a pin naming a deleted sprint is ignored on read.
- **`viaItemId`** marks a pin cascaded from an ancestor by the superseded cascade design. It is carried forward on
  rewrite, never accepted from a client, and never created any more.
- **Change log.** Every membership change through POST, PATCH or import writes `WorkItemFieldChange` rows:
  - `field='sprint'`, from/to `{id,name}|null`;
  - `field='extraSprints'`, from/to `{id,name}[]`.

**R9 — Per-sprint estimate share and sprint progress** (the timeline pill).
- **Share of an item i in sprint s:**
  - if s is i's primary and i has no pins: `share = estimate`;
  - else if i has a pin for s: `share = pin.estimateMinutes ?? 0`;
  - else if s is the primary: `share = max(0, estimate − Σ pin.estimateMinutes)`;
  - else: `share = 0`.

  The split never adds to the total. When the pins exceed the total, the primary's share is 0, and the slices
  endpoint flags `estimateOverAllocated` as a warning, not a refusal (Module 07).
- **Sprint progress.** Over the sprint's members (primary, or `sprintIds`, or pins), with REMOVED items excluded:
  ```
  est = Σ share_i
  rem = Σ remaining_i × (estimate_i > 0 ? share_i / estimate_i : 1)
  pct = est > 0 ? (est − rem) / est
               : (count > 0 && every item ∈ {DONE, READY_FOR_RELEASE, RELEASED} ? 1 : 0)
  pct = clamp(pct, 0, 1);  people = distinct assignees;  count = members
  ```
  `remaining` follows the state rules in Module 07; a complete state forces it to 0.

**R10 — Exception stamp.**
- `WorkItem.sprintAssignedAt` is set on every real move to a non-null primary sprint.
- An item is an **exception** (added to a sprint already under way) when `sprintAssignedAt > sprint.startsOn`. For a
  pin, the test uses `WorkItemSprint.createdAt`.
- Clearing the sprint keeps the old stamp.
- A primary-sprint change also resets `boardRank` to null, because another sprint is another board (Module 08).

**R11 — Tentative planned-sprint tag.**
- `WorkItem.plannedSprintId`, with `plannedSprintAt` and `plannedSprintById`.
- **Set from** the pipeline's **Planned** column (Module 08). It is **never membership**: no sprint-scoped reader
  looks at it (sprint filters, board, Gantt, time log, sprint report). It feeds Sprint Planning's "to plan" list
  (Module 09).
- **Validation, only when the tag changes:**
  - the sprint must be in the item's project (409 otherwise);
  - the sprint must **not have ended**: `endsOn ≥ today`. Otherwise 400 ("That sprint has ended — pick a current or
    upcoming one").
  - Re-sending the stored tag is not re-checked.
- **Auto-clear.** Any save that leaves the item a **member** of the tagged sprint clears the tag (primary = tag, or a
  pin for it). The stamps follow: set = now + actor; cleared = null.
- **No history.** No field-change row is written for the tag.

**R12 — Sprint delete cascade** (one transaction; every read inside it).
1. Load the sprint (404 when missing).
2. Resolve `moveTo`. It must exist, differ from this sprint and be in the same project; otherwise **409**.
3. `primaries` = items whose `sprintId` is this sprint. `pinnedOnly` = items pinned here that are not primaries.
4. **Re-pin set** (only with a destination): pinned-only items that are neither pinned in nor primary of the
   destination. They get a fresh pin there with **no plan** and keep their `viaItemId`.
5. Every primary gets `sprintId := destination | null`, `boardRank := null` and `updatedById := actor`.
   **This includes DONE and RELEASED items** (there is no exclusion).
6. When the destination is the backlog, the primaries' planning tracks get `pipelineRank := null`, so they land
   unranked in their stage column.
7. With a destination: delete any pin the moved primaries had there (I2), then insert the re-pins, skipping
   duplicates.
8. Delete every pin on this sprint.
9. **Retire planning:**
   - delete `SprintCapacity` rows for this sprint (overrides never travel);
   - the tentative tags `plannedSprintId = this`:
     - no destination: cleared;
     - with a destination: cleared on items already members of it, otherwise **re-pointed** to it.
10. Delete the sprint.
11. Write `SprintChange(DELETED)`:
    - `movedItemCount = |primaries| + |repin|`;
    - `movedToSprintId`;
    - `movedItemIds = primaries ∪ pinnedOnly`, kept so a mistaken delete can be undone by hand.

Scheduled dates are **not** touched; re-planning is a separate, visible act.

**R13 — Time attribution by date.**
- A time entry counts toward sprint S when its item is a member of S and its `date` falls in `[S.startsOn,
  S.endsOn]`.
- The delete preview's `loggedMinutes` = Σ minutes of members' entries inside the window. After the delete, those
  entries survive but count toward no sprint, hence the warning.
- For multi-sprint items, minutes on days inside no member sprint's window are reported as **unattributed** (I7).

**R14 — Project membership as permission** (`assertMayWriteProject`).
- **Rule.**
  - ADMIN passes, without reading an Employee row; an admin account may not have one.
  - Anyone else needs an Employee row (403 "Not permitted") **and** a `ProjectMember(project, employee)` row (403
    "You are not on this project.").
- **Applies to:** create, update and delete of **risks**; create, update, delete and reorder of **shared**
  checklist rows; **generating the sprint report deck** (Module 10).
- **Does not apply to:**
  - personal checklist rows (private notes);
  - work-item create and edit, day entries and time logging (open to all);
  - assignment: anyone can be assigned, member or not;
  - sprint CRUD and team editing (open to all).
- **Team editing.** `PUT /projects/:id/members` is open to all. The body is the full set, de-duplicated; every id
  must be an existing employee (400 otherwise); the server diffs it into deletes and inserts.
- **Membership also feeds:**
  - Sprint Planning's capacity panel: active members ∪ assignees of the sprint's work ∪ people with a capacity
    override (Module 09);
  - the person's Time Log project timeline: membership ∪ projects holding work assigned to them;
  - Resource Utilization team size;
  - the employee detail project list;
  - the import's option "add assignees as members", which creates `ProjectMember` rows for non-member assignees
    (Module 07).
- **Roster and member figures.**

  | Figure | Definition |
  |---|---|
  | `projectCount` | Number of `ProjectMember` rows for the person. |
  | `openItems` | Live items assigned to the person, org-wide, not in DONE / READY_FOR_RELEASE / RELEASED / REMOVED. |
  | `itemsInProject` | Live items assigned to the person in this project. |
  | `openInProject` | The open subset of `itemsInProject`. |

**R15 — Sprint Log derivation** (no table of its own).
- **Source.** A read model over `WorkItemFieldChange` where `field ∈ {sprint, extraSprints}`.
- **Filters.**
  - `project` scopes to the project's item ids, deleted items included.
  - `by` = User id.
  - `from` / `to` are inclusive UTC days: `changedAt ≥ from 00:00` and `< to + 1 day`.
- **Per row.** `attached = to − from` and `detached = from − to`, compared by id. A row with an empty difference is
  skipped. `sprint` matches when the id is in either list.
- **Kind.** `PRIMARY` for the `sprint` field, `ALSO_IN` for `extraSprints`.
- **Item state.** An item purged for good is dropped *before* the cap. A soft-deleted item is kept, with
  `deleted: true`.
- **Order and cap.** `changedAt desc, id desc`. Cut to `take`.
- **Not logged here:** whole-sprint moves (delete with move-to) live in `SprintChange` and do not appear in the log.

**R16 — Permission matrix.**

| Action | Admin | Employee | Gate |
|---|---|---|---|
| View the Projects and Sprint Log pages | ✓ | — | client `RoleGate` (Sprint Log: API too) |
| List or read projects, sprints, members, roster | ✓ | ✓ | signed in |
| Create, edit or delete a project | ✓ | — | `@Roles('ADMIN')` |
| Create, edit or delete a sprint | ✓ | ✓ | signed in |
| Set a project's team | ✓ | ✓ | signed in |
| Edit a person's expertise from Team | ✓ | — | employee PATCH is admin-only |
| Risks, shared checklist, sprint report | ✓ | members only | R14 |

---

## 5. Endpoints

All paths sit under `/apis/v1`. "signed in" means `JwtAuthGuard` only.

| Method | Path | Role | Body / query | Returns |
|---|---|---|---|---|
| GET | `/projects` | signed in | — | `[{id,name,code,active,deadline,originalDeadline,tags[]}]` by name |
| GET | `/projects/roster` | signed in | — | `ProjectPerson[]`: everyone, inactive included |
| GET | `/projects/:id` | signed in | — | project + `createdByName` + `sprints[{id,projectId,name,startsOn,endsOn,createdById,createdByName}]` by start |
| GET | `/projects/:id/members` | signed in | — | `ProjectMember[]` (person + `itemsInProject`, `openInProject`) |
| PUT | `/projects/:id/members` | signed in | `{employeeIds[]}` | the new member list |
| POST | `/projects` | ADMIN | `{name, active, deadline?, tags?}` | project row + tags |
| PATCH | `/projects/:id` | ADMIN | same | project row + tags |
| DELETE | `/projects/:id` | ADMIN | — | 204 · 409 when not empty |
| POST | `/projects/:id/sprints` | signed in | `{name, startsOn?, endsOn?}` | sprint + `createdByName` |
| PATCH | `/sprints/:id` | signed in | `{name, startsOn?, endsOn?}` | sprint (no-op when unchanged) |
| GET | `/sprints/:id/history` | signed in | — | `{entries[{id,action,from,to,at,by{id,name},synthesised}]}` |
| GET | `/sprints/:id/delete-preview` | signed in | — | `{primaryCount,pinnedCount,loggedMinutes}` |
| DELETE | `/sprints/:id` | signed in | `?moveTo=` | 204 · 409 on a bad target |
| GET | `/work-items/sprint-log` | ADMIN | `project,sprint,by,from,to,take` | `SprintLogEntry[]` |
| PATCH | `/attendance/employees/:id` | ADMIN | `{expertiseIds}` | employee (Team dialog skills) |
| GET | `/expertise` | signed in | — | skill vocabulary |

Common refusals: dates not in `YYYY-MM-DD` (400); end before start (400); a blank tag or duplicate tag (400); an
unknown employee in the team set (400). Work-item side (Module 07): a sprint from another project or unknown (409);
an ended sprint as the tentative tag (400).

---

## 6. Data touched

| Entity | Fields | Notes |
|---|---|---|
| `Project` | id, name, code (unique), active, createdById, deadline (date?), originalDeadline (date?) | No foreign keys anywhere in the schema (house rule); cascades are written by hand. |
| `ProjectTag` | id, name (unique) | Global, created on write, never deleted. |
| `ProjectTagLink` | id, tagId, projectId (unique pair) | |
| `ProjectMember` | id, projectId, employeeId (unique pair) | The team. Originally seeded from legacy memberships ∪ assignment pairs. |
| `Sprint` | id, projectId, name, startsOn (date), endsOn (date), createdById | Index `(projectId, startsOn)`. No createdAt and no status. |
| `SprintChange` | id, projectId, sprintId, action (CREATED/UPDATED/DELETED), from/to name and dates, movedItemCount, movedToSprintId, movedItemIds (json), changedById, changedAt | Append-only. |
| `SprintCapacity` | sprintId, employeeId, committedMinutes, updatedById, timestamps | Module 09; deleted with the sprint. |
| `WorkItem` (sprint fields) | sprintId, sprintAssignedAt, plannedSprintId, plannedSprintAt, plannedSprintById, boardRank | |
| `WorkItemSprint` | workItemId + sprintId (PK), scheduledStart?, scheduledEnd?, estimateMinutes?, parallel, viaItemId?, createdAt | Pins. |
| `PlanningTrack.pipelineRank` | reset when a sprint's items go to the backlog | Module 08. |
| `WorkItemFieldChange` | rows with `field` = `sprint` / `extraSprints` | The Sprint Log's source. |
| `TimeEntry` | date, minutes, workItemId | Read for the delete preview. |
| `Employee` / `EmployeeExpertise` | name, photo, timezone, active, joinedOn; skills | Roster cards; skill edits. |

---

## 7. Pain points in the reference app

1. **Two permission stories that contradict each other.**
   - The page is admin-only, yet sprint CRUD and team editing are open to everyone through the API and other screens.
   - The sprint dialog says "anyone on the team", but the rule is anyone signed in.
   - Membership gates risks but not the sprint itself.
2. **The deadline cannot be edited.** The baseline/slip model is well designed but has no field in the project form.
3. **"Inactive drops out of pickers" is not true** for most pickers (R2).
4. **The default window is 15 days, not 14** (R6). Overlapping or duplicate-named sprints are allowed without
   warning.
5. **Deleting a sprint moves *delivered* work too** (R12, step 5). The record of which sprint shipped an item is
   rewritten; only the JSON id list in `SprintChange` keeps it. There is no undo and no UI for the log.
6. **N+1 loading.**
   - Each project card fetches its detail and its members.
   - The page also loads every work item of every project just to tint the progress fills.
   - The month view computes no progress at all.
7. **The year timeline is hard to read.**
   - At 8 px a day, sprint names truncate to chips.
   - Colour is decoration: 5 hues by position, so the same project changes colour when the list changes.
   - Current, past and future sprints differ only by tint strength.
8. **Sprint Log gaps.**
   - It has no nav entry.
   - Its person and sprint filters only see the loaded rows (500 max).
   - Whole-sprint moves are missing from it.
   - Times are in browser-local time, while the filters use UTC days.
9. **The Team dialog mixes two concerns.** Project membership and *personal* skills are saved in one Save. A partial
   failure leaves the team saved but the skills not. The roster endpoint exposes every employee's email to any
   signed-in user.
10. **No sprint status.** "Current" is computed only for the tint. There is no notion of an active, closed or
    upcoming sprint, and no goal or capacity summary on the sprint itself.

---

## 8. TIDEMARK

### 8.1 What changes

- **Navigation.** In the slim dark sidebar:
  - **Plan → Projects & sprints** (`/projects`), visible to everyone, with edits gated as below;
  - **Admin → Sprint log** (`/sprint-log`), a real menu entry.
  - A project's sprint log is also a tab on the project drawer.
- **Permissions.** One rule set, the same in the UI and the API:
  - project create, edit, archive and delete: **ADMIN**;
  - sprint create, edit and delete, and team edits: **ADMIN or a project member**. The history keeps the record.
  - risks, shared checklist and sprint report: members, unchanged (R14);
  - editing personal skills is **removed from the Team dialog**. It moves to People → Expertise.
- **The deadline becomes a field** in the project form ("Committed by", a date). Its facts show "Committed {d} ·
  originally {d₀}" with a slip badge (+N days) when the two differ.
- **Sprint status is derived, not stored.** It comes from today and the window:
  - **Upcoming:** `startsOn > today`;
  - **Current:** today is inside the window;
  - **Ended:** `endsOn < today`.

  It is shown with the kit `status` element. It drives the colour (one accent rule):
  - Current: indigo fill;
  - Upcoming: white with an indigo outline;
  - Ended: grey.
- **Projects get stable identity.** No per-position hue; the project name is the identity. Tags show as neutral
  chips in the card header.
- **The default window is exactly 14 days:** `endsOn = startsOn + 13`. The sprint form warns, without blocking,
  when the window overlaps another sprint of the project or reuses its name.
- **Removing a sprint keeps delivered history.**
  - Items in a **complete** lifecycle state (DONE, READY_FOR_RELEASE, RELEASED) and REMOVED items are **not**
    moved: they keep a stored `deliveredInSprint` snapshot (id and name) and their primary is cleared.
  - Only **open** items (NEW, ACTIVE, BLOCKED, PAUSED, REOPENED, READY_FOR_QA, QA_IN_PROGRESS, READY_TO_MERGE) move.
  - The preview counts open and complete items separately: "12 open items will move to {destination}; 5 completed
    items stay recorded as delivered in {sprint}."
  - The `DELETED` change row remains. A per-project **Sprint history** list shows it.
- **Inactive projects** are excluded from every project picker by one shared source rule, except where already
  selected.
- **Sprint Log.**
  - It gains a **Kind** filter (Primary / Also in) and adds whole-sprint moves as rows ("Sprint removed — N items →
    {dest}").
  - Every filter goes to the server.
  - Times show in the workspace time zone, matching the filter days.
- **Loading.** One `projects/overview` read returns projects with their sprints, member avatars and per-sprint
  progress (`pct`, `count`, `people`) computed on the server (R9). There are no per-card requests.

### 8.2 Screens and the kit

| Screen / part | Kit element(s) | elements.md gap | Generator fallback today |
|---|---|---|---|
| Page shell | `siteHeader` (console sidebar, grouped menus) · `pageHeader` (title, "New project" for admins) · `tabs` (Timeline · Month · List) | B9 | Kit console layout + `menus` |
| Period stepper | `periodPicker` (year / month modes, "Today") | C12 | Typed `query` dates + links |
| Project card | `card` · `status` (Active/Archived) · tag chips · `facts` (deadline, slip, sprint count) · `avatars` (team, "+N") · `rowActionMenu` (Manage team · New sprint · Edit project · Sprint history) | C21 | `card` + buttons |
| Year / month sprint track | **`resourceScheduler`**: one resource row per project; bars = sprints; lane packing; today line; weekend shading in month mode; progress fill; a 2-face pile; clipped edges; bar click opens the sprint | **C16** (P2 · L) | A `dataTable` of sprints per project: name, window, `status`, items, `meter` progress, people |
| List view (new; a11y and phones) | `dataTable` grouped by project (foldable groups, counts) | B4 grouped | Plain `dataTable` with a project column |
| Project form | `dialog` + kit form · `combobox` **tags with create-on-type** · `toggle` Active · `calendar` field "Committed by" | B5 | `multiple` select over `ProjectTag` + a separate tag `crud` |
| Delete project | `dialog` confirm; the 409 reason shown inline | — | Kit confirm + error toast |
| Sprint form | `dialog` · `field`s · `calendar` range with the 14-day default · overlap and duplicate warnings | — | Kit form; defaults by a procedure |
| Sprint history | `timeline` (created / renamed / rescheduled, actor avatar, relative time, "date not recorded") | C15 · D7 | Kit `timeline` block over `SprintChange` rows (written by the procedures, so no audit capability is needed) |
| Remove sprint | `dialog` + preview `facts` (open, complete, carried, logged h:mm) + `combobox` destination (Backlog first, then sprints by start with `status`) · destructive confirm disabled until loaded | D1 | Counts by `stat`-style sums on a view; the procedure takes `moveTo` |
| Team | **`transferList`**: the roster (cards with skills, project count, open work, time-zone city; search; Everyone / On project / Not on project; Inactive toggle) ⇄ the team; Save at the end; "N to add · M to remove" | **C22** (P2 · M) | `crud` on `ProjectMember` (add / remove rows one at a time) |
| Sprint Log | `dataTable` (sticky header, column picker, sortable) · `filters` with active chips (project, sprint, person, kind, range) · `periodPicker` range · kind badge · links to the item | B4 · B8 · C12 | `dataTable` + kit `filters` dialog over a `SprintAttachment` audit entity |
| Toasts / confirms | `toast` | C21 | Kit toasts |

### 8.3 Manifest shape (the "what"; the compiler does the "how")

- **Entities.**
  - `Project`: name, active, deadline, originalDeadline (system-written), createdBy.
  - `ProjectTag` and a `ProjectTagLink` join.
  - `ProjectMember` (project, employee), unique.
  - `Sprint` (project, name, startsOn, endsOn, createdBy), with a computed `status`.
  - `SprintChange`: append-only, written by the procedures.
  - `SprintAttachment`: the log row (item, kind PRIMARY / ALSO_IN, attached[], detached[], by, at), written by the
    work-item procedures in Module 07 because D7 is missing.
  - `WorkItemSprint`: the pin, carrying its plan.
- **Procedures** (workflow files):
  - `upsertProject`: trim and dedupe tags case-insensitively; refuse more than 10 or longer than 50 characters;
    create missing tags; pin `originalDeadline` once.
  - `deleteProject`: refuse while sprints or live items exist; then sweep the bin, members and tag links.
  - `createSprint`: the defaults in R6 (TIDEMARK: +13 days); write `SprintChange(CREATED)`.
  - `updateSprint`: refuse end < start on the merged pair; a no-op writes nothing; else `SprintChange(UPDATED)`.
  - `removeSprint(moveTo?)`: the R12 steps with the TIDEMARK split of complete and open items; clear capacity rows;
    re-point or clear tentative tags.
  - `setProjectMembers(employeeIds[])`: diff the set.
- **Guards.** `pre`: admin or member, through an `exists ProjectMember` check, on sprint and team procedures and
  (unchanged) on risks, shared checklist and the report.
- **Seed (formats only).**
  - 4–6 projects with neutral names, 2 of them sharing an "Operations"-style tag and 1 inactive.
  - Sprints `Sprint 1…N` in 14-day steps around today.
  - Teams of 3–8.
  - Some items with pins and one with a tentative tag.

### 8.4 Compiler / runtime gaps that bite here

| Gap | Effect | Interim |
|---|---|---|
| **D1** computed-on-read | Sprint progress (R9), delete-preview counts, roster figures (`openItems`, `projectCount`), and the "day after the last sprint" default all need aggregates over other rows | Progress kept by `aggregate` steps on item writes; the default start computed inside `createSprint` with a `find` of the latest sprint |
| **D7** field audit | The Sprint Log has no generic source | The explicit `SprintAttachment` entity, written by the item procedures |
| **D16** saved view prefs | The Timeline/Month choice is per user | URL query only |
| **D18** optional scope owners | Membership-based write rules | A `pre` assert per procedure |
| Cross-row rules | Overlapping sprints (warning only), tag uniqueness (case-insensitive) | Procedure `find` + soft warning step |

### 8.5 Open questions
1. Should sprint CRUD really narrow from "anyone signed in" to "admin or member"? This reverses an explicit reference
   decision ("open the gate, keep the record").
2. Is "complete items stay, open items move" the right sprint-removal rule? The alternative is to forbid removing a
   sprint that has delivered work, and offer **Close** instead.
3. Should sprints get an explicit stored **Closed** flag (with the carry-over of open work done by Sprint Planning),
   or stay purely date-derived?
4. Should project tags merge with work-item tags into one vocabulary? The reference keeps them apart on purpose.
