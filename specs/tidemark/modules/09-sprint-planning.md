# Module 09 — Sprint planning

> Part of the TIDEMARK spec. Written from the reference app's code (web `components/sprint-planning/**`,
> `lib/sprint-planning/**`, API `modules/sprint-planning/**`, the capacity inputs it borrows from attendance, A2 and
> Resource Utilization), its three design notes for this page (first build, the one-list redesign, the capacity
> lanes) and a look-only walk of `/sprint-planning`.
>
> Evidence markers: *observed* = seen in the walk or a screenshot; *(from code)* = read from source; *(inferred)* =
> deduced and not exercised. The walk saw only the empty state ("Pick a project"). No project was picked and nothing
> was planned, so everything past the plan bar is *(from code)*. No real names, projects, sprints or items appear
> here. Formats are generic, for example a sprint called `Sprint 12` or an item `#412`.

Related modules:
- **Module 06 — Projects & sprints**: sprints, project membership, the tentative tag and sprint-delete cleanup.
- **Module 07 — Work items**: the editor dialog, membership with a primary sprint plus pins, the split rule (I6),
  ancestor date bounds, priority propagation.
- **Module 08 — Board & pipeline**: the pipeline's **Planned** drop, which sets the tentative tag this page reads.
- **Module 10 — Gantt & scheduling**: the working-hours calendar, contract hours, and the sprint report that reads
  pin `createdAt`.

---

## 1. Purpose & users

**What it is.** The step after backlog maturation. For **one project and one target sprint T**, the page answers
two questions:
1. What should go into T? This covers what the previous sprint left unfinished (*carry-over*) and what was tagged
   for T in the pipeline (*ready*).
2. Who has room to take it?

A lead sizes each candidate (effort, optional dates, priority, owner) and adds it. Adding makes the item a real
member of T. The capacity section compares each person's committed hours for T with everything assigned to them
across **all** projects in T's dates.

**Who uses it.** **Admins only**.
- Web: the nav entry has `roles: ['ADMIN']`, and the page sits behind a role gate, which is chrome only.
- API: `@Roles('ADMIN')` on the whole controller is the real gate *(from code)*.

The stated reason is that a plan moves other people's work, and the panel shows everyone's leave and committed
hours. The Resource Utilization endpoints it reuses are admin-only for the same reason.

*Observed:* the entry sits in the managers' module menu between "Backlog Maturation" and "Daily Progress".

**Lifecycle position.** The pipeline's Planned drop sets a *tentative tag*, which is not membership. On this page
the lead adds the item, and it becomes a member: a primary sprint, or a pin beside an existing primary. After
that, the board, Gantt, time log and sprint report see it.

---

## 2. Screen inventory

| Screen / part | How it opens | Kind |
|---|---|---|
| Sprint Planning page (header, plan bar, states) | Sidebar "Sprint Planning" → `/sprint-planning` | Page |
| Capacity section (team totals, three lanes, person cards) | Always on the page under the plan bar; folds | Section |
| Person card tooltip | Hover or focus a card (about 400 ms) | Hover card |
| Person sheet | Click a person card | Right side sheet (≤ 440 px) |
| Work list: **To plan** / **In sprint** tabs | Below capacity | List with tabs |
| Filters popover | "Filters" pill | Popover |
| Active-filter chips | Shown whenever a filter is on | Chip row |
| Selection bar | Tick one or more To plan rows | Inline bar |
| "Add to {sprint} as…" picker | Row "＋ Add" / "Carry over", or the selection bar's button | Popover |
| Row chip editors (priority, estimate, owner, dates) | Click a chip | Popovers |
| Row ⋯ menu (Change dates…, Open item) | Row ⋯ | Menu |
| Row alert (outside parent, stale, error, issue) | After a refused or invalid write | Inline banner under the row |
| Work-item dialog | Title click, "Open item", or a task in the person sheet | Dialog (Module 07) |

---

## 3. Screens

### 3.1 Page frame — `/sprint-planning`

- **Role:** ADMIN. A non-admin never sees the nav entry. Opening the URL directly shows the role gate's refusal,
  and the API would answer 403 *(from code)*.
- **Layout** *(observed + from code)*:
  - a full-height column;
  - a page header with H1 "Sprint Planning", and at the right a muted state line for the chosen sprint;
  - a bordered **plan bar** with two pills;
  - below it, one scrolling body padded 24 px, holding the capacity section and then the work list.
  - The list's tab bar sticks to the top while it scrolls.
- **State line** (header action):
  - format `MM/DD – MM/DD · starts Mon 2 Nov` before T starts, or `MM/DD – MM/DD · day N of M` once it runs;
  - the year is added when either end is not in the current year *(from code: `sprintStateLine`, `isoRangeShort`)*.
- **Plan bar** (nothing else lives here):

| Control | Kind | Options | Behaviour |
|---|---|---|---|
| Project | Select, 208 px, placeholder "Pick a project" | All projects the admin can list | Stored in the per-user view prefs. A stored project that no longer exists is cleared once prefs are ready. |
| Sprint | Searchable combobox, 240 px; search "Search sprints…"; empty "No sprint by that name." | **Auto · {default sprint name}**, group **Current** (started, not ended), group **Upcoming** (not started). Each shows its name and its short range. Ended sprints are never offered. | "Auto" follows the calendar (rule R1). Picking a sprint pins it until that sprint ends. A pin from another project is ignored. With no sprint, the trigger reads "No sprint" *(observed)*. |

- **States** (in this order of precedence):

| Condition | Shown |
|---|---|
| Prefs not hydrated, or project loading | Skeleton (4 cards, no stats) |
| No project | Empty state "Pick a project" / "Pick a project to plan its next sprint." *(observed)* |
| Project has no current or upcoming sprint | "No sprint to plan" / "This project has no current or upcoming sprint. Add one on the project page." |
| Plan read failed | "Couldn't load the plan" / "Something went wrong reading this sprint. Try again in a moment." + **Try again** (refetch) |
| Loaded | Capacity section + work list. Keyed by sprint id, so drafts, selection and a running bulk add are dropped when the sprint changes. |

- **Endpoints used** (all admin):
  - `GET /projects`, `GET /projects/:id` (its sprints);
  - `GET /sprint-planning/:sprintId?kinds=…`;
  - `GET /workload/assignments?from&to` (everyone's totals);
  - `GET /workload/assignments/:employeeId?from&to` (the person sheet);
  - the assignee list for pickers (`useAssignees`).

### 3.2 Capacity section ("Team capacity")

A bordered white section, 6 px radius, labelled region "Capacity". It sets `aria-busy` while the cross-project
totals load *(from code: `CapacityLanes`)*.

**Header line (30 px).**
- "Team capacity · {sprint name} · N people".
- When folded, a **folded summary** of up to three neutral pills, each with a status dot. A pill whose count is 0
  is left out:
  - "N over";
  - "N nearly full";
  - "N has/have room · Xh free" (X is the Has-room lane total, so the number does not change when the section
    opens).
- When open, at the right:
  - the **scope switch** (segmented radiogroup "Show hours for": *All projects* / *This project*), stored in the
    browser, default All;
  - a compact **team search** ("Search team", placeholder "Name"), stored in the per-user prefs as `peopleSearch`.
- A fold chevron ("Hide people" / "Show people"):
  - the state is stored in the browser;
  - with nothing stored, the section starts folded when the window is shorter than 700 px.

**Team totals (three tiles).**

| Tile | Value | Detail |
|---|---|---|
| committed | Σ committed over the panel's people (whole hours, thousands separator) | "by N people" |
| planned in {sprint} | Σ `loadMinutes` over people + `unassigned.loadMinutes` (one decimal) | "P% of committed" |
| free to assign | Σ per-person free (over-assigned people add 0) | "F% of committed" |

**Team bar.**
- An 8 px bar of committed hours: the part *in use* (committed − free) is split by each project's share of assigned
  hours, and the rest is grey free.
- An **ⓘ "How the hours add up"** tooltip (300 px) gives:
  - "{in use} in use + {free} free = {committed} committed";
  - "Free is Xh with people who have room and Yh with people nearly full.";
  - "Zh of work is past people's hours." in the attention tone, when anyone is over;
  - "Assigned in these dates, by project": a dot, the name and the hours for each.
- No colour legend is drawn on the page itself.

**Three lanes.**
- Columns `1fr 1fr 1.25fr`, equal height, one shared quiet surface. They stack on narrow screens.
- Each lane has a status dot, its name, a count pill (`m/n` while the team search narrows it) and its total at the
  right. Each lane is a labelled group: "Over capacity, 5 people".

| Lane | Rule (rule R18) | Dot | Total | Empty line |
|---|---|---|---|---|
| Over capacity | assigned > committed | attention | "Xh over" (attention text) | "Nobody is over their hours." |
| Nearly full (ⓘ "Less than 8h free (one working day)") | 0 ≤ free < 480 min | faint | "Xh free" | "Nobody is nearly full." |
| Has room | free ≥ 480 min | success | "Xh free" | "Nobody has a free day." |

- Each lane shows **3 cards**, then a ghost pill "+N more ⌄" that opens the rest in place ("Show fewer"). This
  open state is not stored.
- While searching, every match shows and the empty line reads "No match."
- The lane list scrolls past about 5 cards (316 px).
- With nobody on the panel, the section reads "Nobody is on this project yet."

**Person card** (a button, 56 px tall) *(from code: `LanePerson`)*:
- **Avatar** (28 px), muted when the employee is inactive.
- **Name**, truncated.
- **Sub-line:**
  - All projects: "{assigned} of {committed}";
  - This project: "{assigned} in all · of {committed}".
- **Big figure** at the right:

  | Scope | Figure | Caption |
  |---|---|---|
  | All projects, not over | free hours | "free" |
  | All projects, over | "+Xh", attention tone | "over" |
  | This project | that person's hours on this project | "this project" |

- **Bar.** A 3 px bar along the bottom, scaled to `max(committed, assigned)`:
  - under All projects, one segment per project in that project's colour, with this project first;
  - under This project, this project's share in its colour and the rest of their work muted;
  - in both scopes, the part over committed in diagonal attention stripes.
- **Accessible name:** "{name}, {Xh over | Xh free}[, Yh on this project]".
- **Tooltip** (260 px):
  - the full name;
  - "{assigned} assigned of {committed} committed · {free} free | {over} over";
  - a row per project (dot, name, hours), or "Nothing assigned in these dates";
  - "Click to open {first name}'s sheet".
- **Reveal pulse.** After a successful add:
  - the lanes scroll to the first person who got work, opening "+N more" or the folded section for a moment if
    needed;
  - the cards of everyone who got work pulse, with a "+Xh" chip showing what was added;
  - the pulse is skipped for anyone not visible (not on the panel, or filtered out by the team search);
  - it respects reduced motion.

**Project colours.** A muted page-local palette of 7 hues.
- The planned project always gets hue 1.
- Other projects with hours for **this team** get hues 2–7 in id order, so a project keeps its colour across
  people.
- The hues repeat past seven projects.

### 3.3 Work list

**Tab bar (sticky).**
- A segmented tablist "Sprint planning lists": **To plan [n]** and **In sprint [n]**. The counts are after search
  and filters, and the open tab is stored (`planTab`).
- At the right:
  - an inline search "Search work", placeholder "Title or #number". It matches the title (case-insensitive),
    `#412`, or `412`. It is stored as `search`.
  - a **Filters** pill with a dark count of active axes.
- Under the tab bar:
  - the **selection bar** (To plan only, when rows are ticked);
  - the **active-filter chips**.

**Filters popover** (340 px). Header "Filters" + **Reset** (disabled when nothing is on). Four collapsible sections,
each opening by default when it is narrowing the list:

| Axis | Options | Rule |
|---|---|---|
| Kind | Epic, Feature, Story, Task, Bug | Never empty: the last ticked value cannot be unticked. Default Epic, Feature, Story. Sent to the API as `?kinds=`. |
| State | All work-item states | Client-side; "any of". |
| Priority | P1 … P10, plus "No priority" (`none`) | Client-side. |
| Assignee | "Unassigned" (`none`) + every assignee; searchable | Client-side. |

- **Count rule:** Kind counts only when it differs from the default set.
- **Chip text:** "{Axis}: v1, v2 +N".
- **Chip ✕:**
  - on Kind, it restores the default;
  - on the others, it empties that axis.
- **Reset** clears all four axes, which brings Kind back to its default.
- Search and filters narrow **only the lists**. Load and capacity figures never narrow.

**To plan tab.** Two collapsible groups. Each has:
- a select-all checkbox (indeterminate when part of the group is ticked);
- a title;
- a count pill;
- "· Xh", the hours the group would add with drafts applied.

A group is **closed until opened**, and its open or closed choice is stored in the browser per group. It is forced
open while a search or filter is on, so a match is never hidden.

| Group | Title | Rows | Shown when |
|---|---|---|---|
| Carry-over | "Carried over from {previous sprint}" (or "Carried over") | `view.carryOver` | It has rows after filtering |
| Ready | "New tasks planned for {sprint}" | `view.ready` (tagged in the pipeline) | Always. With no rows at all it shows "Nothing left to plan"; when filtered to nothing, "Nothing matches". |

**In sprint tab.** One flat list of `view.inSprint`. Empty states:
- with no rows at all: "Nothing in {sprint} yet" / "Add work from the To plan tab." + **Go to To plan**;
- when filtered to nothing: "Nothing matches" / "Nothing here matches the search and filters."

**Row** (two lines, `WorkRow`):
- **Line 1:**
  - a select checkbox (To plan only; shown on hover, and stays once anything is ticked);
  - the kind icon;
  - the **title**, up to two lines, as a link-button that opens the item dialog. Its tooltip adds: "in {parent
    title} · {state} · Tagged by {name} | 6h worked of 16h in {previous}".
- **Line 2 (chips are the editors).** A set value reads as quiet text, a missing value is a dashed chip, and a value
  changed but not yet sent has an "Ash" fill.

| Chip | Shows | Editor | Notes |
|---|---|---|---|
| State + number | state dot + `#412` | — | sr-only state label |
| Priority | P-badge, or dashed "Priority" | Command list P1…P10 + none | |
| Estimate (effort in T) | "8h", or dashed "Add estimate" | Popover: presets **1 2 4 8 16 24h** + an hours input (step 0.5, ≥ 0) + **Set** (disabled until > 0); Enter commits | Effort means this sprint's share, not the item total |
| Owner | avatar + first name (full on hover), or dashed "Assign" | Person list (rule R19); To plan shows "→ after" with this row's effort | |
| Dates | "MM/DD–MM/DD", or dashed "Set dates" | Two-month range calendar, limited to T's window, starting on T's start | Committed on close if complete, or if empty and clearable. Escape discards; a half-picked range is dropped. The primary's own dates (`PRIMARY_EDIT`) cannot be cleared. |
| Tagged by | "Tagged by" + the tagger's avatar | — | Ready rows only |
| Context | "6h worked of 16h in {P}" (carry-over with work logged) / "Xh worked" (in sprint, when > 0) | — | |

- **Right side:**
  - **To plan:** an outline button **＋ Add** (ready) or **＋ Carry over** (carry-over), which opens the picker
    (§3.4). It shows a spinner while saving and "✓ Added" after a bulk add, until the refetch moves the row.
  - **In sprint:** a spinner while saving, or a ⚠ "Not saved" icon.
  - On every row, a ⋯ menu: **Change dates…** (opens the dates popover) and **Open item**.
- **Row alert** (under the row):

| Kind | Tone | Text | Actions |
|---|---|---|---|
| `outside` (API 400 `OutsideParent`) | attention | server message (dates fall outside the parent's) | **Save anyway** (resends with `allowOutsideParent: true`), ✕ |
| `stale` (API 409 `StaleWrite`) | error | "This item changed since you loaded it. Reload it and try again." | **Reload** (refetch), ✕ |
| `error` | error | server message, or "Couldn't save the plan." | ✕ |
| `issue` (client validation) | muted text | "Enter the effort in hours." / "Set both dates, or neither." / "End date must be on or after the start date." | — |

**Selection bar.**
- Reads "N selected · Xh" (the summed draft efforts), then **Clear** and the page's one filled button **Add N to
  {sprint} ▾**.
- The button opens the picker with **Keep each item's owner** on top. While a run is going, it reads "Adding d/t…"
  and both buttons are disabled.

### 3.4 "Add to {sprint} as…" picker (`AddToSprintPicker` + `PersonList`)

- **Title:** "Add to {sprint} as…".
- **Estimate step.** When the item has no effort, the picker first shows "This one has no estimate yet. How long
  will it take?":
  - an hours input (auto-focused) and presets 1·2·4·8·16·24h;
  - the person list is dimmed and inert until a positive value is typed.
- **Bulk extra row:** "Keep each item's owner".
- **Person list** (a command list with "Search people"; empty "Nobody matches."):
  1. **Keep {current owner}** (when assigned);
  2. **On this project**: members, most free first, then by name;
  3. **Everyone else**: non-members with figures, then people with no figures, alphabetical;
  4. a separator, then **Unassigned**.
- **Per-row figures:**
  - "Xh free";
  - once there is an effort: "→ Yh" (left after), or "over by Zh" in the attention tone.
- **One click adds.**
  - The choice (owner, and the typed estimate) is also written onto the row's draft, so a refused add keeps showing
    it and a retry or "Save anyway" resends the same thing.
- **Success toast:** "Added #412 to Sprint 12 · {name} · 4h free left", or "Carried over …", or "… · over by 2h".

### 3.5 Person sheet (`PersonSheet`)

A right sheet, at most 440 px wide. Nothing is focused when it opens.

| Part | Content |
|---|---|
| Header | Avatar (muted if inactive), name, then "10 working days (2 assumed) · 8h leave", with "· not on this project" for a non-member |
| Headline | Free hours (28 px) + "free", or "over Xh" in the attention tone; then "{assigned} assigned of {committed} committed, across all projects in this sprint's dates" |
| **Committed hours** | Hours input (step 0.5). **Enter or blur saves; Escape reverts.** The help line reads "Set by you." or "Defaults to their available hours.", plus "Type fewer to plan them against less." On an override, **↺ Reset to {available}h** appears. A bad value gives "Enter hours, 0 or more." |
| Where their time goes | A 10 px project bar scaled to `max(committed, assigned)`, then one row per project: this sprint's project first (marked "· this sprint", always listed even when empty), the others heaviest first. Each row shows a colour dot, the name, "N tasks" and the hours, and opens into a **work tree** (epic → … → task). A parent's hours are the sum below it, and parents start closed. The row opens the item; the chevron only folds. Loading shows a skeleton; on error, "Couldn't load {name}'s assignments." |
| Footer | **Show only {first name}'s work**: sets the Assignee filter to that person, switches to *In sprint* and closes the sheet |

For the planned project, the sheet merges this sprint's plan into the person's Resource Utilization items. Rows with
`loadMinutes > 0` that the totals don't hold (non-leaf Epics, Features and Stories) are added, and the project's
hours and count are replaced with the plan's own figures *(from code: `projectLoads`, `plannedItems`)*.

### 3.6 Endpoints

| Method + path | Role | Body / query | Returns | Errors |
|---|---|---|---|---|
| `GET /sprint-planning/:sprintId` | ADMIN | `?kinds=EPIC,FEATURE,STORY` (CSV; absent, empty or all-unknown → default) | `SprintPlanningView` | 404 sprint |
| `PUT /sprint-planning/:sprintId/items/:workItemId` | ADMIN | `PlanItemDto` | the `PlanningRow` as it now stands, or null | see R10 |
| `PUT /sprint-planning/:sprintId/capacity/:employeeId` | ADMIN | `{ committedMinutes: int ≥ 0 \| null }`; the key is required, and `null` resets | the `PlanningPerson`, or null | 404 sprint/employee; 400 over the window's hours |
| `GET /workload/assignments?from&to` | ADMIN | the sprint's dates, no filters | per person: `assignedMinutes`, `itemCount`, `byProject[]`; a project list | Module: Resource Utilization |
| `GET /workload/assignments/:employeeId?from&to` | ADMIN | the same | that person's items (with ancestors and project) and projects | |

**Payload shapes** *(from code)*:
- **`PlanItemDto`:**
  - `effortMinutes`: integer, 0…527 040 (a year of minutes, to keep a typo out of totals);
  - `startsOn?` / `endsOn?`: a schedule instant or a bare date, which is anchored to 09:00 / 18:00 office time;
  - `priority?`: P1…P10 or null;
  - `assigneeId?`: id or null;
  - `allowOutsideParent?`: boolean;
  - `expectedUpdatedAt?`: ISO.
- **`SprintPlanningView`:**
  - `sprint` {id, name, startsOn, endsOn, projectId};
  - `previous` {id, name, startsOn, endsOn} or null;
  - `kinds`;
  - `carryOver[]`, `ready[]`, `inSprint[]` (each sorted by priority rank, then number);
  - `people[]`;
  - `unassigned` {loadMinutes, itemCount, unestimatedCount}.
- **`PlanningRow`:**
  - `id`, `number`, `kind`, `title`, `state`, `priority`;
  - `parent` {id, number, kind, title} or null;
  - `assignee` {id, name, avatarUrl} or null;
  - `estimateMinutes`, `remainingMinutes`, `loggedMinutes`;
  - `primarySprint` {id, name} or null;
  - `plannedSprint` {id, name, at, byName} or null;
  - `slice`: {sprintId, isPrimary, startsOn, endsOn, effortMinutes, workedMinutes} or null. For carry-over it is
    P's slice, for in sprint T's slice, and for ready it is null.
  - `loadMinutes`: in sprint only, after the remainder rule;
  - `writePath`;
  - `updatedAt`.
- **`PlanningPerson`:**
  - `employeeId`, `name`, `avatarUrl`;
  - `expertise[]`;
  - `member`, `active`;
  - `workingDays`, `assumedDays`, `leaveMinutes`, `availableMinutes`;
  - `committedMinutes`, `committedIsOverride`;
  - `focus`;
  - `loadMinutes`, `itemCount`, `unestimatedCount`.

---

## 4. Business rules & computations

All rules are *(from code)* unless marked otherwise. Minutes are integers. "Day" means a `YYYY-MM-DD` key.

**R1 — Default sprint.**
- `live` is the project's sprints with `endsOn ≥ today`, sorted by start date and then name. `current` is the live
  sprints with `startsOn ≤ today`; `upcoming` is the rest.
- The default is:
  1. the first upcoming sprint, if it starts within **14 days** of today;
  2. otherwise the **last-started** current sprint (so a long catch-all sprint does not win);
  3. otherwise the first upcoming sprint;
  4. otherwise none.
- A stored pick is used only while it is still one of `current ∪ upcoming` of **this** project. Otherwise the page
  falls back to Auto.

**R2 — Previous sprint P.** P is the sprint in the same project that sorts immediately before T by
(`startsOn`, `name`). There is none when T is first.

**R3 — Sections.**
- The page reads every live (not deleted) item of T's project that is:
  - a member of T or P, whether through `sprintId` or a pin row; or
  - tagged with `plannedSprintId = T`.
- Membership is only an item's own primary plus its own pins. Nothing is inherited from a parent.
- Precedence:

| Order | Section | Rule |
|---|---|---|
| 1 | In sprint | member of T and state ≠ REMOVED |
| 2 | Carry-over | not a member of T; member of P; state ∉ {DONE, READY_FOR_RELEASE, RELEASED, READY_TO_MERGE, REMOVED} |
| 3 | Ready | tagged for T; state ∉ {DONE, READY_FOR_RELEASE, RELEASED, REMOVED} |

- An item lands in at most one section.
- The **kinds** filter (default Epic, Feature, Story, the same as backlog maturation) narrows all three sections
  but **never** narrows load or people.
- Children of a carried item are not carried (attach applies to that item only).

**R4 — Ordering.** Every list sorts by priority rank (P1 first, untriaged last), then by number ascending.

**R5 — Draft prefill.**
- **In sprint:** effort, from and to come from T's slice.
- **Carry-over:** effort is `remainingMinutes || max(0, estimate − logged)`. A remaining of 0 is treated as stale,
  so `||` is used rather than `??`.
- **Ready:** effort is `estimate ?? remaining`.
- New plans start with **no dates**. A Feature's or Epic's own dates fence every child, and an old window is not
  this sprint's.
- The 22 Oct design note said Story/Task/Bug should prefill T's window. The code no longer does, and the code wins.

**R6 — Draft validation (client).**
- The effort must parse to a value > 0 minutes. The input is hours, rounded `n × 60`.
- The dates must be both or neither.
- `to ≥ from`.

**R7 — Payload diffing.**
- The payload always sends `effortMinutes`, the dates if both are set, and `expectedUpdatedAt = row.updatedAt`.
- `priority` and `assigneeId` are sent **only when they differ** from the row. A changed priority raises ancestors
  and writes history, so nothing goes by accident.
- For an in-sprint edit that does not touch dates, the stored slice instants are re-sent unchanged. A bare day
  would be re-anchored to 09:00 / 18:00.
- Picking the value a field already has sends nothing (no-op).

**R8 — Write path (server `writePathFor`) and effort placement.**

| Item state vs T | Path | Write |
|---|---|---|
| primary = T | `PRIMARY_EDIT` | Item: `estimateMinutes = effort + Σ other live pins' estimates`; dates → item schedule |
| has a pin on T | `PIN_EDIT` | Upsert that one pin: `scheduleMode CUSTOM`, its own dates (or null), `estimateMinutes = effort`; item total untouched |
| no primary | `PRIMARY_ATTACH` | Item: `sprintId = T` (stamps the sprint-assigned time), estimate as for PRIMARY_EDIT, and `remainingMinutes = effort` **only if it was null** |
| primary elsewhere | `PIN_ATTACH` | New pin on T, as for PIN_EDIT. **The existing primary is never overwritten**, so where the work was first planned stays on record. |

- **Split rule (I6, Module 07):** the primary's share is `estimate − Σ pins`. So
  `estimate = typed effort + Σ other pins (live sprints only)`, which makes T's share exactly what was typed.
- Every path calls the editor's own `WorkItemsService.patch`, so these behave as they do in the editor:
  - ancestor date bounds;
  - audit rows (sprint, extra sprints, dates);
  - priority propagation up the chain;
  - notifications.
- A pin write touches exactly one pin row. The other pins keep their `createdAt`, which the sprint report reads for
  "added mid-sprint" and the burndown.

**R9 — Tag auto-clear (in `patch`).** If an item's tag names a sprint it is joining, or is already in (as primary,
by a pin, or by the one slice being written), the tag is set to null along with `plannedSprintAt` and
`plannedSprintById`. So an added item leaves the Ready list and the pipeline's tentative chip.

**R10 — Plan write refusals** (in order):

| Check | Answer |
|---|---|
| Sprint unknown | 404 "Sprint not found" |
| Item unknown | 404 "Work item not found" |
| Item soft-deleted | 409 "This work item has been deleted. Restore it before planning it." |
| Item in another project | 409 "This work item belongs to a different project." |
| Item REMOVED | 409 "A removed item cannot be planned into a sprint." |
| Exactly one date given | 400 "Set both dates, or neither." |
| Assignee id unknown | 400 "Assignee not found." (`patch` would otherwise store any id and drop the work off every bar) |
| Stale `expectedUpdatedAt` | 409 `error: StaleWrite`, writes nothing |
| Dates outside a containing ancestor | 400 `error: OutsideParent`, unless `allowOutsideParent` |
| DTO shape | 400 (effort not an integer, out of range, bad instant) |

Re-sending a plan the item already has changes nothing and records nothing (idempotent).

**R11 — In-sprint saves.**
- Each chip change saves at once.
- A second change made while the first is in flight is **queued**, merged with any other queued change, and sent
  after the first succeeds, against the row the first save returned (newer than the view). Sent together, the two
  would refuse each other as stale.
- On a refusal, the queue is dropped:
  - an `outside` refusal keeps the pending values on screen for "Save anyway";
  - any other refusal puts the cell back.

**R12 — Bulk add.**
- The bulk run covers ticked rows that are **visible** and still live, skipping rows already saving or added.
- Each row's draft is merged with the picker's override, which applies to the ticked rows only.
- Rows whose draft fails R6 are **blocked** and get an `issue` alert.
- The jobs are sorted by kind ladder, **parents first**. Raising a child's priority bumps its ancestors'
  `updatedAt`, so a parent planned after its child would be refused as stale.
- The jobs run **one at a time** and carry on past failures. Leaving the sprint or the page aborts before the next
  job.
- The page refetches **once at the end**.
- Toast:
  - "Added N items to {sprint}" (success);
  - "Added N items to {sprint} · M need attention" (warning);
  - "Couldn't add M items to {sprint}" (error, when none succeeded);
  - "Stopped after N of T" (aborted).

**R13 — Availability (per person, over T's days inclusive).**

```
for each day d in [T.startsOn, T.endsOn]:
  if joinedOn and d < joinedOn            → minutes 0, not working
  base = dayWeight(d):
         calendar row exists → isWorkingDay ? (expectedMinutes ?? 480) : 0
         no row              → Sat/Sun 0, else 480 and the day is counted as ASSUMED
  if base = 0                             → minutes 0, not working
  minutes = committedDailyMinutes ?? base   (a contract beats the calendar)
  leave(d) = min(minutes, Σ over leave records that day:
                 FULL (LEAVE_FULL, PROBATION_LEAVE_FULL)   → minutes
                 HALF (…_HALF)                              → round(minutes / 2)
                 SHORT (…_SHORT)                            → max(0, round((checkOut − checkIn)/60 000 ms)))
workingDays = count(working); assumedDays = count(assumed)
gross = Σ minutes;  leaveMinutes = Σ leave;  available = gross − leaveMinutes
```

- A closed day deducts no leave.
- `HOLIDAY` attendance is not leave, because the calendar closes the day.
- The leave pricing is shared with the A2 balances, so a half day costs the same on both screens.

**R14 — Committed, override, focus.**
- `committed = SprintCapacity.committedMinutes` if a row exists, else `available`.
- `focus = committed / available`. It is null when available is 0, and above 1 is allowed (overtime is a plan
  too).
- **Capacity write:**
  - `null` deletes the override row;
  - a value must be `≤ days(T) × 1440`, else 400 "A {n}-day sprint holds at most {n×24}h.";
  - the row is upserted with `updatedById`; a concurrent first insert falls back to an update.
- The client applies the change **optimistically**. On failure it puts the old value back and toasts "Couldn't save
  the hours — put back. {message}".
- **Parse rules for the typed value:**
  - blank → unchanged;
  - the value already there → unchanged;
  - typing the available hours over an override → **reset**. The number is the same, but only the default follows
    leave added later.
  - a negative or non-numeric value → "Enter hours, 0 or more."
- `focus`, `expertise` and `unestimatedCount` are computed and returned but **not shown** by the current UI.

**R15 — Load (the remainder rule) — this sprint's plan.**

```
members  = live, non-REMOVED members of T (EVERY kind; the kinds filter never applies)
share(m) = m's T-slice estimate (I6), or null when unestimated
for each m: walk up parentId (≤ 8 hops, cycle-safe) to the NEAREST ancestor that is also a member a;
            childShare[a] += share(m) ?? 0
contribution(m) = max(0, (share(m) ?? 0) − childShare[m])
person.loadMinutes += contribution(m); person.itemCount += 1
if share(m) is null and childShare[m] = 0 → person.unestimatedCount += 1
unassigned work is keyed under "null" → view.unassigned
```

- Example: a Feature at 40h contains a Story at 16h, which contains a Task at 4h, all in T. The contributions are
  24 + 12 + 4 = 40h, so nothing is counted twice.
- An unestimated child takes nothing from its parent.
- An ancestor outside T is passed through on the walk.

**R16 — Who appears on the panel.** The panel shows the union of:
- the **active** project members;
- anyone with load in T;
- anyone with an override in T;
- the person a capacity write just changed.

Members come first, then the list is sorted by name.

**R17 — "Assigned across projects" (the lanes' input).**
- This comes from Resource Utilization:
  - **leaf** items only (no live children);
  - state ≠ REMOVED;
  - assigned to the person;
  - placed by their own schedule when both ends are set, else by their sprint's dates;
  - the estimate **prorated by working time** over the part of the span inside T's window;
  - no estimate counts as 0.
- Because those totals miss non-leaf items planned with their own effort, the page builds each person's `byProject`
  this way:
  - **this project = the plan's `loadMinutes`** (and its `itemCount`);
  - **other projects = the RU totals**, excluding this project.
- So `assigned = loadMinutes + Σ other projects`.
- `projectMinutes` (This-project scope) is `loadMinutes`.
- Before the totals arrive, `assigned` is `loadMinutes` alone. People can change lane when the totals land, which
  was accepted for first load.

**R18 — Free, over, lanes, totals.**
- `free = max(0, committed − assigned)` and `over = max(0, assigned − committed)`.
- Free is measured against **committed**, not available, so an override counts.
- **Lane:**
  - `over > 0` → Over;
  - `free < 480` → Nearly full (this includes 0 committed with nothing assigned);
  - otherwise → Has room.
- **Order inside a lane** is largest figure first:
  - All projects: `|committed − assigned|`, then name;
  - This project: `projectMinutes`, then that figure, then name.
- **Lane totals:**
  - Over: Σ over;
  - the others: Σ free.
- Lane totals are always for the whole lane, whatever the team search.
- **Team:**
  - `committed = Σ committed`;
  - `free = Σ free` (= Nearly full + Has room totals);
  - `inUse = committed − free`;
  - `planned = Σ person.loadMinutes + unassigned.loadMinutes`;
  - `byProject`: summed per project, heaviest first.

**R19 — Picker ranking and "after".**
- For each person with figures: `free = max(0, committed − assigned)` and `after = committed − assigned − effort`.
- `over` means `after < 0`.
- Groups:
  1. **keep** (the current owner);
  2. **members**, by free descending, then name;
  3. **others**: non-members by free, then people with no figures (alphabetical);
  4. **Unassigned**.
- The figures use the bulk total effort in the selection picker. The owner chip in *In sprint* passes effort 0,
  so no "after" is shown there.

**R20 — Display formats.**
- `hoursShort(m)` is `round(m/6)/10 + "h"`, for example 7.5h.
- `hoursBig(m)` is whole hours with a thousands separator, for example 1,406h.
- `hoursLabel` gives up to 2 decimals.
- A date range in a chip reads `MM/DD–MM/DD`, with the full date in the tooltip.

**R21 — Caching.**
- The plan query key is `['sprint-planning', sprintId, sortedKinds]`.
- Rows stay on screen while a kinds change refetches, but never across sprints, so stale buttons can't plan into
  the wrong sprint.
- An item write is not optimistic: the server decides the list, slice and load. The row stays "saving" until the
  refetch moves it.
- After any plan write, the page invalidates:
  - all work-item caches (this plan included);
  - the item's history;
  - the sprint log;
  - the workload caches.

**R22 — Persistence.**
- **Per-user server view prefs** (slice `sprint-planning`):
  - `project`, `sprint`;
  - `kinds`, `state`, `assignee`, `priority`;
  - `search`, `planTab`, `peopleSearch`.
- **Browser only:**
  - the capacity fold;
  - the capacity scope;
  - each list group's open state.

---

## 5. Data touched

| Entity / field | Read | Written | Notes |
|---|---|---|---|
| `Sprint` (id, projectId, name, startsOn, endsOn) | ✓ | — | P and T, project sprint list |
| `WorkItem` (kind, state, priority, parentId, assigneeId, sprintId, estimate/remaining minutes, scheduledStart/End, number, title, updatedAt, deletedAt) | ✓ | ✓ through `patch` | priority, assignee, sprintId (attach), estimate, remaining (first attach), schedule |
| `WorkItem.plannedSprintId / At / ById` | ✓ | auto-cleared | Set in Module 08; the tagger is named via Employee.userId |
| `WorkItemSprint` (pin: scheduledStart/End, estimateMinutes, parallel, createdAt) | ✓ | ✓ one row upserted | `createdAt` of other pins preserved |
| `SprintCapacity` (sprintId, employeeId, committedMinutes, updatedById, timestamps) | ✓ | ✓ / deleted | PK (sprint, employee). Deleted with the sprint (Module 06) or the employee. |
| `TimeEntry` (minutes, date, workItemId) | ✓ | — | `loggedMinutes`; slice `workedMinutes` = entries dated inside that sprint's window |
| `ProjectMember` | ✓ | — | `member` flag, panel population |
| `Employee` (name, photoPath, joinedOn, committedDailyMinutes, active, userId) | ✓ | — | |
| `CalendarDay` (date, isWorkingDay, expectedMinutes) | ✓ | — | Missing rows = assumed 480-minute weekdays |
| `AttendanceRecord` (leave types only: type, checkIn, checkOut, date) | ✓ | — | Leave pricing |
| `EmployeeExpertise`, `Expertise` | ✓ | — | Returned, not displayed |
| Work-item audit / history, notifications | — | ✓ (via `patch`) | Same rows as the editor writes (Module 07) |

---

## 6. Pain points in the reference app

1. **Admin-only.** A project lead who is not an admin cannot plan their own team's sprint. Project membership,
   which already acts as a permission elsewhere (Module 06), is not used here.
2. **No way out of a sprint.** "Back to backlog" was cut, so an item added by mistake must be fixed in the editor.
   There is also no "remove from sprint", and no "untag" for a ready item.
3. **Two meanings of "assigned".**
   - The lanes mix the plan's remainder-rule load (this project) with Resource Utilization's leaf-only, prorated
     totals (other projects).
   - People can jump lanes when the totals load.
   - This project's load counts an item's whole share even when its dates spill past T.
4. **Unassigned work is invisible.**
   - Unassigned load is only folded into the "planned" tile.
   - The "N items have no owner" pill was removed because it counted every kind while the list defaults to
     Epic/Feature/Story.
   - Unowned Tasks are therefore hidden by default.
5. **Computed, never shown.** Focus %, expertise and unestimated counts are on every person and drive nothing. A
   person carrying unestimated work looks free.
6. **Carry-over looks back one sprint only.** Open work stranded two sprints ago never surfaces. Children of a
   carried Story are not carried, so a Story can move while its open Tasks stay behind.
7. **Calendar assumptions.** Days past the seeded calendar are "assumed" 8h weekdays. The UI only says "(N
   assumed)" in the sheet.
8. **Dates are blank by default.** A new plan carries no window, so the Gantt and scheduler see an unscheduled
   member. A bare date is silently anchored to 09:00 / 18:00.
9. **Bulk is slow and has no undo.** It runs one at a time, with no undo or batch rollback. The toast is the only
   record.
10. **Hidden state.**
    - Fold, scope and group open states live in browser storage, while filters live in server prefs.
    - The same admin sees different layouts on two machines.

---

## 7. TIDEMARK

### 7.1 What changes

- **Navigation and role.**
  - The page sits under **Plan → Sprint planning** in the slim dark sidebar, next to Board, Pipeline and Gantt.
  - Access: **ADMIN, plus the project's LEAD members** (project membership as permission, Module 06).
  - The API keeps the role and membership check authoritative. Everyone else gets 403 and no nav entry.
- **Design.**
  - Calm pro workspace: an off-white canvas, the capacity section and list as white cards, ink text, and the
    indigo accent kept for the single primary action ("Add N to Sprint 12") and the planned project's colour.
  - Status tones stay semantic: attention for over, success for room.
- **Lifecycle mapping.** TIDEMARK's explicit lifecycle is NEW → ACTIVE → READY_FOR_QA → QA_IN_PROGRESS →
  READY_TO_MERGE → DONE → READY_FOR_RELEASE → RELEASED, with BLOCKED / PAUSED / REOPENED / REMOVED off the path.

  | Rule | States |
  |---|---|
  | **Carry-over excluded** | READY_TO_MERGE and everything after it on the path (DONE, READY_FOR_RELEASE, RELEASED), plus REMOVED |
  | **Carry-over included** | NEW, ACTIVE, READY_FOR_QA, QA_IN_PROGRESS, BLOCKED, PAUSED, REOPENED |
  | **Ready excluded** | DONE, READY_FOR_RELEASE, RELEASED, REMOVED |
  | **Not plannable** | REMOVED (409) |

  - The *ready* list keeps READY_TO_MERGE because it is not closed.
  - Each state dot uses the lifecycle's token colour.
- **Fixes to the pain points.**
  - (a) A row ⋯ action **Remove from {sprint}**:
    - on a pin, it deletes the pin;
    - on a primary, it clears `sprintId` unless time is logged in T, which needs a confirm;
    - on a ready row, **Untag** clears the tag.
  - (b) An **Unassigned** pseudo-lane card that opens the In sprint tab filtered to unowned work **of every kind**,
    with a Kind chip that says so.
  - (c) The person card shows focus % when it differs from 100%, and a "N unestimated" warning chip. The picker
    shows expertise chips.
  - (d) Carry-over reads **every ended sprint before T** whose open members are not yet in T. It is grouped by
    source sprint, newest first, and P is open by default.
  - (e) An optional **"Carry open children too"** checkbox in the picker for containers. It carries open
    descendants with their remaining effort, parents first.
  - (f) One definition of assigned, computed server-side in the plan read model:
    - this project's members: the remainder rule, **clipped** to T's window by working-time proration;
    - other projects: Resource Utilization's leaf rule.
    - The lanes no longer jump on load.
  - (g) New plans for Story/Task/Bug default their dates to T's window (shown as a ghost chip, "Sprint window"),
    and containers stay blank.
  - (h) Fold, scope and group states join the server-side view prefs.

### 7.2 How it is drawn (kit elements and blocks)

| Region | Kit element / block | elements.md id | Notes |
|---|---|---|---|
| Page header + state line | `pageHeader` (aside text), `countdown` for "day N of M" | A | |
| Plan bar | `combobox` ×2 (project; sprint with **grouped** options Current / Upcoming and a pinned "Auto · name" row) | **B5** grouped pickers | Selections stored per user (**D16**) |
| Empty / error states | `emptyState` | A | Same texts as §3.1 |
| Team totals tiles | `kpiCard` / `statGrid` (3 tiles with detail line) | **C17** | |
| Team bar + "how the hours add up" | `meter` **splits** variant + `hoverCard` | **B2**, **C21** | |
| Three lanes + person cards + over stripes + scope switch + reveal pulse | **`capacityLanes`** | **C5** (new, P1 · M) | Lane rules, ordering and the 480-minute threshold are element props: `lanes: [{id, when, order, total}]`, `nearlyFullMinutes` |
| Folded summary pills | part of `capacityLanes` | C5 | |
| Tabs To plan / In sprint with counts | `tabs` (segmented variant) | A | |
| Search + Filters pill + chips | `searchBar` compact, `filters` with **active chips**, a floored axis (Kind ≥ 1) | **B10**, **B8** | |
| Grouped list with select-all, counts, hours | `dataTable` **grouped & foldable** groups | **B4** | |
| Row chips (priority, estimate presets, owner, dates) | `dataTable` **inline chip editors** + `combobox` person list with figures | **B4**, **B5** | Draft vs saved tone = a row "dirty" state |
| Selection bar + bulk progress | **`bulkBar`** | **C13** | Sequential runner with progress, abort, summary toast |
| Add-to-sprint picker (estimate step, keep each, ranked people with free → after) | `menu` / popover + `combobox` pro tier | **C21**, **B5** | Ranking (R19) comes from a server view |
| Row alerts (Save anyway / Reload / Dismiss) | inline `status` banner + `toast` | A, **C21** | `OutsideParent` / `StaleWrite` mapped to actions |
| Row ⋯ menu | `rowActionMenu` | **C21** | |
| Person sheet | `dialog` side-sheet variant, with `facts`, `field` (hours, commit on blur, Esc reverts) and `meter` splits | **B11**, **B12**, **B2** | Side-sheet placement: open question 3 |
| Person's work tree | **`treeView`** (read-only, roll-up sums, closed by default) | **C2** | |
| Item dialog | Module 07's stacked record dialog | **B11** | |

### 7.3 Compiler and runtime gaps that apply

| Gap | Effect here |
|---|---|
| **D1** computed-on-read views | Availability (R13), committed and focus (R14), load (R15), assigned and lanes (R17–R18) are all read-time computations over the calendar, attendance, pins and time entries. Proposed views: `sprintPlan(sprintId)` → sections + people; `personAssignments(from, to)`. |
| **D4** tree capability | The remainder rule walks parents, bulk sorts parents first, and the carry-children option walks descendants. |
| **D7** field audit | Plan writes must leave the same field-change rows as the editor. |
| **D16** per-user prefs | Project, sprint, filters, tab, team search and fold state. |
| **D3** free state graphs | Not needed: planning never changes state, it only reads it. |

### 7.4 Generator fallback (until C5, C13, B4 chips and D1 land)

- **Page.** A `layout: "wide"` view.
  - The plan bar is two `query` selects (project, sprint) with links.
  - The default sprint is computed by a seeded `currentSprint` field on Project, refreshed by a timer.
- **Capacity.** A `dataTable` of `SprintCapacity` joined to members, with these columns:
  - person;
  - available (stored, recomputed by an `aggregate` step when attendance or calendar rows change);
  - committed (inline editable);
  - load (a stored `aggregate` of the member items' T estimates, **without** the remainder rule: accepted
    overcount, flagged in the UI);
  - free;
  - a `meter` per row (the C5 fallback).
- **To plan / In sprint.**
  - `tabs` over two `dataTable`s: carry-over and ready as one table with a "source" column, and in sprint as
    another.
  - A row button **Add** calls a `planItem` procedure with a `dialog` form: effort, dates, priority, assignee.
    - The procedure branches on primary vs pin with `find` + `assert`.
    - It writes the estimate with the split arithmetic.
    - It clears the tag.
  - There is no bulk add (per-row buttons are the C13 fallback).
  - There is no queued in-sprint editing; edits go through the same dialog.
- **Person detail.** A `record` page per employee × sprint, with `related` lists of their items (flat, no tree).
- **Refusals.** `OutsideParent` becomes a procedure `pre` with a "save anyway" boolean field. Stale writes use an
  `updatedAt` equality `assert`.

---

## 8. Open questions

1. **Who may plan.** Is "admin, plus project LEAD members" right, or should planning stay admin-only as in the
   reference app? It decides whether leave and committed hours become visible to leads.
2. **Clipped load.** Should this project's load be clipped to T's window (fix 7.1 f)? It changes the "planned"
   figure the sprint report and the pipeline show today.
3. **Side sheet.** Does the kit need a side-sheet `dialog` placement for the person sheet? It is not listed in
   elements.md (B11 covers stacked dialogs only).
4. **Carry-over window.** Should carry-over look back through every ended sprint (fix 7.1 d), or only through the
   last N sprints?
5. **"Remove from sprint" on a primary with logged time in T.** Block it, or convert it to closing that slice (an
   explicit 0h pin)?
