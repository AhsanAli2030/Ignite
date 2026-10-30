# Module 08 — Board & pipeline

> Part of the TIDEMARK spec. Written from the reference app's code (web `components/board/**`,
> `components/pipeline/**`, `lib/work-items/{board-order,pipeline,tracks,block-reason,view-prefs}.ts`; API
> `modules/work-items`, `modules/planning-tracks`, `common/sort-order.ts`; schema `p1.schema.prisma`), its design
> docs (sprint board, board manual order, board levels, pre-sprint pipeline, planning timeline, planning tracks) and
> the look-only walk (`/board`, `/pipeline`, both observed only in their "Pick a project" state: the walk did not
> pick a project). Markers: *observed* (seen in the walk), *(from code)*, *(inferred)*. No real data appears here:
> numbers like `#412` and names like `Sprint 12` are format examples.

Sibling modules: **Module 06 — Projects & sprints** (sprints, windows, membership, pins, the tentative tag),
**Module 07 — Work items** (the editor dialog, every state guard, stage derivation, priority propagation, audit
tables), **Module 09 — Sprint planning** (where a tagged item really joins a sprint), **Module 10 — Gantt &
scheduling** (planning lanes and milestones drawn from the same stage history).

---

## 1. Purpose & users

Two kanban boards over the same work-item tree. They share one card shell, one drag engine, one manual-order
mechanism and one display menu, but they are keyed on different axes:

| Board | Route | Columns are | Question it answers | Who |
|---|---|---|---|---|
| **Board** (sprint board) | `/board` | the execution **state** (`WorkItem.state`) | "Where is the work in this sprint?" | everyone: nav roles `ADMIN`, `EMPLOYEE` *(from code)* |
| **Backlog Maturation** (pipeline) | `/pipeline` | the planning **stage** of each planning track, plus a derived **Planned** column | "Where is each request in shaping, who is shaping, what got forced into a running sprint?" | admins only: nav role `ADMIN` and a page-level role gate *(from code)* |

The pipeline exists because the reference app's states only begin once work is in a sprint; before that, every
request was one bucket. The business names four phases: initiation (a request arrives), maturation (work out what
it needs, get approvals, set priority), sprint planning (matured items go into a sprint by priority and capacity),
and exceptions (items added mid-sprint) *(from the pipeline design doc)*. The pipeline shows the first two and
flags the fourth; Module 09 is the third.

Both pages sit in the reference app's "Software Managers" sidebar module (label "Board" and "Backlog Maturation")
*observed*.

---

## 2. Screens

### 2.1 `/board` — the sprint board

**Role.** Any signed-in user. Reading and writing work items is open to every signed-in user in the API (the
accountability is the audit trail, not a gate) *(from code)*.

**Layout** *observed + (from code)*:
1. Page header: title **Board**; right: primary button **New ‹level kind›** with a `C` key hint ("New task" on the
   leaf level, "New epic" on the Epics level).
2. Toolbar (one wrapping row, hairline below): level picker → project → sprint → assignee → priority → tags →
   (right) search → display options (icon button).
3. Body: horizontally scrolling row of fixed-width columns (272 px), one per visible state, each with its own
   vertical scroll. Card ghost layer on top while dragging.

**Toolbar controls** *(from code)*:

| Control | Kind | Values / default | Behaviour |
|---|---|---|---|
| Board level | outlined pill → radio menu | **Epics**, **Features**, **Stories**, **Tasks & bugs** (default) | Each option shows the kind icon and a count of cards that level would draw under the current scope and filters (counts only once a project is loaded). Not reset by "Reset to defaults". |
| Project | single select, placeholder "Pick a project" | none | Required. Clearing it also clears the sprint. A stored project that no longer exists is dropped silently. |
| Sprint | single select | **Current — ‹sprint name›** (Auto, default), **All sprints**, then every sprint as "‹name› · ‹date range›" | Disabled until a project is picked; disabled and forced to All sprints when the project has no sprints. Auto = the sprint whose window covers today (if several overlap, the one ending soonest), else the next to start, else the most recently ended; it rolls over by itself. |
| Assignee | multi-select, placeholder "Anyone" | none | Options = every employee (`GET /attendance/employees/options`). |
| Priority | multi-select, "All priorities" | none | P1…P10 plus "No priority"; group shortcuts "All P1–P5", "All P6–P10". Each row shows the priority meaning ("P4 · Urgent · Urgency-led"). |
| Tags | multi-select, "Any tag" | none | Any-of match. Stale tag ids dropped on load. |
| Search | text, placeholder "Title or #number" | empty | Case-insensitive title contains, or `#n` / `n` number contains. Not persisted. |
| Display options | popover (sliders icon) | — | See below. A small dot on the icon marks a customised display (a hidden column, a hidden card field, or priority order). |

**Display options popover** *(from code)*:

| Section | Controls |
|---|---|
| Order | segmented **Manual** (default) / **Priority**. Helper line: Manual = "Drag cards to order them. Everyone sees the same order."; Priority = "P1 first. Dragging only changes the column." |
| Columns | one toggle chip per state (dot + label); an empty state shows a faint `0` so a missing column explains itself |
| Board options | switch **Hide empty columns** (default off) |
| Card properties | toggle chips **Type**, **Priority**, **Assignee**, **Blocked on**, **Parent**, **Children**; note "The id and title always show." |
| — | **Reset to defaults** (all columns and fields on, hide-empty off, manual order; the level is kept) |

Hiding a column never hides work: the card's move menu always lists every state *(from code)*.

**Columns** — every state except REMOVED, in workflow order *(from code)*:

| # | Column | Dot tone | Note |
|---|---|---|---|
| 1 | New | muted grey | |
| 2 | Active | info | |
| 3 | Blocked | error | entering asks for a reason |
| 4 | Paused | faint grey | parked, not cancelled |
| 5 | Ready for QA | attention | queue state |
| 6 | QA in progress | info | |
| 7 | Ready to merge | attention | queue state |
| 8 | Reopened | attention | |
| 9 | Done | success | complete |
| 10 | Ready for release | attention | complete, waiting on release |
| 11 | Released / Closed | own "released" hue | complete; stored value `RELEASED` |

Header: dot, label, card count. A column draws its first **100** cards, then a "Show N more" pill (per column, per
visit). Leaving a column empty leaves a quiet lane that still tints as a drop target.

**Which cards** *(from code, rules in §3.1)*: the chosen level's kinds, live (not REMOVED, not deleted), in the
sprint scope, passing the filters, sorted by the order mode.

**Card anatomy (leaf: Task / Bug)** *(from code)*:
- Header row: `#number` (faint, tabular) left; assignee avatar right (if *Assignee* is on).
- Title, two lines max.
- Parent line `↳ #n title` (if *Parent* is on and the parent is loaded); tooltip "‹Kind› #n ‹title›".
- "waiting on #a, #b" in error ink, when *Blocked on* is on, the card is Blocked and it has dependencies.
- Chip row: kind chip (outlined pill with a kind-coloured dot, if *Type* on) and priority label (if *Priority* on and
  set). The row is omitted when both are off.

**Card anatomy (container: Epic / Feature / Story)**: the kind icon leads the `#number` instead of a kind chip; the
card ends in a **children footer** (if *Children* on): `‹Features|Stories|Tasks & bugs› ▸ ███░ done/total`.
- Click the footer → unfold the direct live children in place (first 8, then "Show N more" / "Show fewer"); each
  row: kind icon, `#n`, title, state dot (tooltip = state), assignee avatar; click opens that child in the editor.
- A **+** button beside the footer ("Add story", "Add task" …) opens the create dialog preset to the next kind down,
  under this card, in its project and (if it has one) its sprint. Always visible (touch has no hover).
- No children: "No ‹stories› yet" + the **+**. Unfolded state lasts for the visit only.
- Done count uses complete states (Done, Ready for release, Released).

**Card interactions** *(from code)*:

| Gesture | Result |
|---|---|
| Click / Enter / Space on a card | opens the work-item editor dialog in place (Module 07). A legacy `?item=` link redirects to the item's own page. |
| Right-click, or Shift+F10 / Menu key on a focused card | context menu: **Open**; "Move to" + every other state (dot + label) |
| Press and drag (mouse/pen immediately past a 4 px threshold; touch after a 250 ms hold) | moves the card; see drag rules below |
| Escape during a drag | cancels; the ghost flies home |

**Drag rules** *(from code)*:
- Drop on another column → state change. In manual order the drop also has a position: a 2 px accent line shows
  the slot; in priority order the card goes where its priority sorts it.
- Drop in its own column → only a reorder (manual order only); letting go in its own gap is a no-op.
- Drop outside every column → cancel.
- Near the board's left/right edge (48 px) the board auto-scrolls, ramped up to 14 px per frame.
- The source card stays in place at 35 % opacity; the ghost is tilted 1.5° and scaled 1.03 with a floating shadow;
  the target column's whole surface tints; accepted drops fly the ghost into its slot and other cards slide (FLIP);
  reduced motion keeps the follow and drops the tilt, settle and FLIP.
- The move is **optimistic**: the card lands at once (remaining effort shown as 0 if the target is complete; the
  manual rank cleared, so it sits at the bottom unless the drop carried a position). A refusal restores both the
  column and the order and toasts "Couldn't move #n — put back. ‹server message›".

**Blocked-reason dialog** — opened when a card (any kind) moves *into* Blocked from another state, by drag or by
menu. The card does not move until answered *(from code)*:

| Element | Detail |
|---|---|
| Title | "Why is #n blocked?" |
| Description | "The board records why, so anyone looking at this card later can see what's holding it up." |
| Reason | textarea, 3 rows, max 1000 chars, autofocus, placeholder like "e.g. waiting on the vendor API key" |
| Saved reason chips | the user's private list for kind `BLOCKED` (seeded with three generic defaults on first use; up to 20; add / delete); a chip fills the textarea, still editable |
| Buttons | **Cancel** (abandons the move); **Block** (disabled while the trimmed reason is empty) |

Re-picking Blocked on an already-blocked card does not ask again.

**Create** — "New ‹kind›" and the `C` hotkey open the same create dialog preset to: the board level's first kind
(Task on the leaf level; the dialog can switch it to Bug), the board's project, and the pinned sprint if one is
pinned (Auto / All sprints say nothing, and the form fills the running sprint as everywhere). After a create under a
card, that card unfolds so the new row shows *(from code)*. `C` is ignored while typing, with a modifier, during IME
composition or over an open dialog/menu.

**States** *(observed + from code)*:

| State | What shows |
|---|---|
| Prefs not yet restored, or project/sprints loading | skeleton (4 cards, no stats) |
| No project | empty state "Pick a project" / "Pick a project to see its board." *observed* |
| Filters set, nothing matches | "No ‹noun› match these filters" / "Clear a filter to see more." + **Show all sprints** if scoped |
| Scoped to a sprint, nothing there | "No ‹noun› in this sprint" / "‹Noun› show here when they (or work under them) are in the sprint." + **Show all sprints** |
| All sprints, nothing | "No ‹noun› in this project" / "Pick another level or project." |
| Loaded | columns |

**Endpoints** *(from code)*:

| Method + path | Role | Used for |
|---|---|---|
| `GET /projects` | any | project picker |
| `GET /projects/:id` | any | the project's sprints (scope picker, Auto) |
| `GET /work-items?projects=:id&view=flat` | any | the **whole project**, unfiltered; level, scope and filters are applied client-side so optimistic patches hit the same cache |
| `GET /attendance/employees/options` | any | assignee options |
| `GET /tags` | any | tag options |
| `PATCH /work-items/:id` `{ state, blockedReason? }` | any signed-in | a move (blockedReason only when entering Blocked) |
| `PATCH /work-items/board-order` `{ board: "sprint", projectId, ids[] }` → 204 | any signed-in | a column's whole manual order, sent **after** the move in the same client mutation (the move clears the rank) |
| `GET/POST /saved-reasons?kind=BLOCKED`, `DELETE /saved-reasons/:id` | own rows only (others' rows answer 404) | reason chips |
| `POST /work-items`, `PATCH /work-items/:id` | any | create / edit from the dialog (Module 07) |

---

### 2.2 `/pipeline` — Backlog Maturation

**Role.** `ADMIN` (nav entry and page `RoleGate`). The API behind it (`PATCH /planning-tracks/:id`,
`PATCH /work-items/:id`) is open to every signed-in user; the gate is UI-only *(from code)*.

**Layout** *observed + (from code)*:
1. Page header: title **Backlog Maturation**; right side: the **planning activity strip**, then **New item** (`C`).
2. Toolbar: project select → hairline divider → kind multi-select → assignee → priority → tags → (right) search
   ("Title or #number") → display options. **No sprint picker**: the pipeline is what happens before a sprint.
3. Body: seven columns, flexible width (min 232 px, max 360 px), resting on a "lane" surface; the board scrolls
   sideways rather than squeeze titles.

**Toolbar controls** *(from code)*:

| Control | Default | Notes |
|---|---|---|
| Project | none | required; "Pick a project" |
| Kind | **Epic, Feature, Story** (trigger shows the names; "N kinds" over three) | Tasks and bugs are off by default: they inherit their parent's stage at birth and would flood Planned. Display default only. |
| Assignee | Anyone | matches the **card's person**: the track owner, else the item's assignee |
| Priority, Tags, Search | as on `/board` | item-level |
| Display options | — | **Order** (Manual / Priority) and **Card properties** (Type, Priority, Assignee, Blocked on) only; deliberately **no column hiding**, because Planned is reachable only by dragging onto it. Reset = all fields on + manual. |

**Columns** — the stage ladder plus one derived column *(from code)*:

| # | Column (id) | Label | Hover hint (paraphrased) | Header detail |
|---|---|---|---|---|
| 1 | `ARCHIVE` | Archive | Parked; created with no sprint and not put forward | "oldest Nd" |
| 2 | `REQUESTED` | New Request | Asked for; nobody has started shaping it | "oldest Nd" |
| 3 | `DISCOVERY` | Discovery and Triage | Finding out what is really needed, in and out of scope | "oldest Nd" |
| 4 | `SPEC_GATHERING` | Spec gathering | Scope agreed; writing the detail | "oldest Nd" |
| 5 | `FINALIZATION` | Spec Finalization | Spec written; final review, sizing, sign-off | "oldest Nd" |
| 6 | `READY` | Ready | Shaped and approved; can go into a sprint | "oldest Nd" |
| 7 | `PLANNED` (derived, never stored) | Planned | In a sprint that has not ended, or tagged for one until a lead adds it on Sprint Planning | the one sprint name, or "N sprints"; plus the **Planned sprint picker** |

Dots are an ink ramp darkening up the ladder (not status colours; a stage claims nothing about health). "oldest Nd"
= the longest whole-day wait in that column, from `stageChangedAt` (unstamped cards skipped). An empty column shows
a dashed slot "Nothing here".

**A card is one planning track of one item** (an item planned by, say, design and engineering in parallel is two
cards, each moved on its own). In Planned an item is **one merged card**, standing in with its least-advanced
track *(from code)*.

**Pipeline card anatomy** *(from code)*:
- Fact row: kind icon (if *Type*), `#number`, priority (if *Priority*), estimate (e.g. `6h 30m`), then right-aligned
  "Nd" days in stage (tooltip "N days in this stage") and the person's avatar (if *Assignee*).
- Title (two lines, medium weight); "in ‹parent title›" line when it has a parent.
- Chip row: a dark **track tag** (track name; hidden when the item has one track still called "Planning"); "k of n"
  when the item has several tracks (not on the merged card); the **sprint chip** (outlined, the item's primary
  sprint name) when the item is in a sprint and the card is not in Planned; the **tentative chip** (dashed outline,
  "Tentative · ‹sprint›", tooltip "Tagged on drop. It joins this sprint when a lead adds it on Sprint Planning.").
- "waiting on #a, #b" when Blocked with dependencies (if *Blocked on*).
- **"Added day N"** attention pill: the item joined its (confirmed) sprint N calendar days after the sprint started
  (the mid-sprint exception flag; §3.4).

**Card interactions**: click/Enter opens the **item** (not the track) in the editor dialog. Context menu: **Open**;
"Move to" lists the six stages (never Planned: a menu entry could not say which sprint). On the merged Planned card
the menu instead lists **Re-plan ‹track name›** per track, which sends that track back to Discovery.

**Drop rules** — computed before any request (§3.3); a refusal shows an info toast and the ghost flies home:

| Card | Target | Result |
|---|---|---|
| track card | any earlier column | that track's stage moves back (rework allowed) |
| track card | the next column | that track's stage moves forward |
| track card | two or more columns ahead (not Planned) | refused: "Move it to ‹next column› first — cards go one column at a time." |
| track card | Planned, card not in Ready | refused: "Only a card in Ready can be planned — move it through Ready first." |
| track card | Planned, another track of the item not Ready | refused: "Every track of this item must be Ready before it can be planned." |
| track card in Ready, all tracks Ready | Planned | opens the **Plan sprint dialog**; nothing moves until a sprint is picked |
| merged Planned card | Requested … Ready, Archive | **un-plans** the item: clears the primary sprint if the plan is confirmed, and clears the tentative tag if there is one; track stages unchanged |
| merged Planned card | Discovery / Spec gathering / Finalization | refused: "This card stands for several tracks — use its menu to re-plan one." |
| any card | its own column | reorder only (manual order) |

**Plan sprint dialog** *(from code)*:

| Element | Detail |
|---|---|
| Title | "Plan #n for a sprint" |
| Description | "Tags it for the sprint you pick. It joins that sprint when a lead adds it on Sprint Planning." |
| List | searchable command list ("Search sprints…"), only sprints that have **not ended**: group **Current** (started), then **Upcoming** by start date. Row: name, a "Tagged" pill on the sprint already tagged, the date range "d Mon – d Mon". |
| Empty | "This project has no sprints yet." / "No current or upcoming sprint to plan into." / search miss "No sprint by that name." |
| Pick | sets the item's tentative tag (`plannedSprintId`); the card lands in Planned with its tentative chip |
| Dismiss | abandons the move |

**Planned sprint picker** (in the Planned header, only once Planned holds a sprint or one is picked) *(from code)*:
searchable multi-select, placeholder "All sprints", summary = the one name or "N sprints"; options are the sprints
a Planned card belongs to (primary, "also in" pins, or tentative tag), latest start first, each with its card count
under the other filters and "k tentative". Any-of; narrows **only** the Planned column. Persisted with the page's
filters (stored in the `sprint` slot); stale ids pruned.

**Planning activity strip** (header) *(from code)*: label "Planning · last 7 days", then up to three chips
(avatar, name, "m moves · i items"), then "+N" with a tooltip listing the rest. States: "Loading…", "Couldn't load
planning activity", and — a finding, not hidden — "No planning activity in this window". Hidden with no project.
Window start = UTC midnight 7 days ago (rounded so the cache key is stable).

**Create** — "New item" / `C` opens the create dialog preset to a **Story with no sprint** (explicitly "none", so
the form does not pre-fill the running sprint) *(from code)*.

**States**: prefs loading or project loading → skeleton; no project → "Pick a project" / "Pick a project to see
its pipeline." *observed*; loaded → columns (no whole-board empty state; each column says "Nothing here").

**Endpoints** *(from code)*:

| Method + path | Role | Used for |
|---|---|---|
| `GET /projects`, `GET /projects/:id` | any | picker; sprint windows (bucketing, exception flag, dialog, header picker) |
| `GET /work-items?projects=:id&view=flat` | any | whole project incl. each item's `tracks[]`, `plannedSprintId/plannedSprint`, `sprintAssignedAt`, `stageChangedAt` |
| `GET /work-items/stage-activity?projects=:id&since=ISO` | any | activity strip → `[{ userId, name, moves, items }]` sorted by moves desc, then name |
| `PATCH /planning-tracks/:id` `{ stage }` | any signed-in | a track card's stage move |
| `PATCH /work-items/:id` `{ plannedSprintId }` / `{ sprintId: null, plannedSprintId: null }` | any signed-in | plan (tag) / un-plan |
| `PATCH /planning-tracks/order` `{ projectId, ids[] }` → 204 | any signed-in | a column's manual order (track ids, max 5000, unique), after the move |
| `POST /work-items`, `PATCH /work-items/:id` | any | dialog |

After any pipeline drop the client refreshes work items, the open item, stage activity, the Gantt board and
**Sprint Planning** (a tag is what fills its Ready list) *(from code)*.

---

## 3. Business rules & computations

### 3.1 Board scope and filtering *(from code)*
- **Level → kinds**: Epics = EPIC; Features = FEATURE; Stories = STORY; Tasks & bugs = TASK + BUG. Child noun:
  Features / Stories / Tasks & bugs / none.
- **Live** = state ≠ REMOVED (deleted rows are not returned at all).
- **Reach(item)** = the item's own sprint set plus everyone assigned, unioned recursively over live children
  (memoised; a parent cycle in bad data stops at the first revisit).
- **Sprint membership of an item** = its primary sprint ∪ its "also in" pins; if neither, the API's `sprintIds`
  (the item's own, never inherited). The tentative tag never counts.
- **In scope** (scope = sprint S): S ∈ sprints(reach(item)) — a leaf by its own sprints, a container if it *or any
  descendant* is in S. Scope "All sprints" (or a project with no sprints) = everything.
- **Assignee filter**: a leaf matches on its own assignee; a container on anyone in reach (the "Epics I have work in"
  question).
- **Priority**: an unset priority matches only the "No priority" option. **Tags**: any-of. **Search**: title
  contains, or the number contains the needle (with or without `#`).
- **Level counts** in the picker count every live, in-scope, filter-passing row by its level.
- **Children** on a container card ignore the filters (the filters pick the parents; the card tells the truth
  about what is under it); ordered by workflow state, then tree order.

### 3.2 Card order *(from code)*
- Two independent shared ranks: `WorkItem.boardRank` (`/board`) and `PlanningTrack.pipelineRank` (`/pipeline`).
  Null = unranked.
- **Comparator** (manual mode): both ranked and different → rank ascending; ranked before unranked; otherwise by
  priority rank (P1 first, unset last), then number ascending. **Priority mode** ignores ranks.
- **Drop position** — `placeInColumn(fullIds, moved, beforeId, lastVisibleId)`: take the target column's ids
  **without the viewer's person filters** (so hidden cards keep their place), remove the moved id, insert before
  `beforeId`; at the end of what was visible, insert right after the last visible card; with nothing visible,
  insert first. The whole column order is sent.
- **Server write**: one `UPDATE … SET rank = CASE id WHEN … THEN 1..n END WHERE id IN (…)` (dense renumber).
  Validation: every id must be a live item (or a track of a live item) of the given project, else 400 "Every id must
  be a live work item of this project." / "… planning track of a live work item …". 1–5000 unique ids.
- **Rank reset**: a state change or a primary-sprint change sets `boardRank = null`; a track stage change sets
  `pipelineRank = null`. That is why the client sends the order *after* the move.
- `isOrderChange(from, to, reorder, beforeId, ownNextId)`: another column always is a drop; the same column is one
  only in manual mode and only if `beforeId` differs from the card's current next sibling.

### 3.3 State moves on the board (summary; full guards in Module 07) *(from code)*
- **No transition table** in the reference: any state → any state is a legal PATCH.
- **Block reason**: entering BLOCKED from another state requires a non-blank `blockedReason` (every kind) → 400
  "A ‹KIND› needs a reason before it can be blocked." Re-sending BLOCKED to a blocked item is not a transition.
  `blockedReason` holds the *current* block only: leaving BLOCKED clears it; the trail is
  `WorkItemStateChange.reason`.
- **Checklist gate**: entering any complete state (Done, Ready for release, Released) from a non-complete one with
  unticked mandatory shared checklist items → 409 "Tick the mandatory checklist items first: "‹title›", …". Moving
  between complete states is not re-gated; REMOVED is never gated. The board does not pre-check this: the card
  snaps back with the message in the toast.
- **Remaining effort**: a complete state forces `remainingMinutes = 0`.
- Every real state change writes a `WorkItemStateChange` row (from, to, reason for a block, actor, time) and emits
  a live "history" event to open item views.
- **Notification**: a child entering BLOCKED notifies its parent's assignee (for a blocked Epic, a configured
  escalation person) with the reason quoted; never fails the move.

### 3.4 Pipeline: stages, tracks, Planned *(from code)*
- **Stage ladder** (stored): ARCHIVE → REQUESTED → DISCOVERY → SPEC_GATHERING → FINALIZATION → READY. *Planning
  stages* = DISCOVERY, SPEC_GATHERING, FINALIZATION. **PLANNED is a column id, never stored.**
- **Tracks**: every item is born with one track named "Planning" at the item's birth stage, with a first
  `WorkItemStageChange` (from null). More tracks: `POST /work-items/:id/tracks` (name 1–60 visible chars, unique per
  item → 409 "A track with that name already exists"; optional owner; optional planning window, both ends or
  neither, containers only, end ≥ start). An item keeps at least one track (409). Managed in the editor (Module 07).
- **Item stage = slowest track** (least advanced), recomputed under a row lock on the item whenever a track moves;
  `WorkItem.stageChangedAt` restamped only if it changes.
- **Birth stage**: Epic/Feature/Story are always born REQUESTED (never ARCHIVE, even under a matured parent);
  Task/Bug inherit the parent's stage at birth (else REQUESTED). No cascade afterwards.
- **Track move** (`PATCH /planning-tracks/:id {stage}`): when the stage really changes → stage, `stageChangedAt =
  now`, `pipelineRank = null`, a `WorkItemStageChange {trackId, from, to, actor}`, then the item-stage sync.
- **Stage does not gate execution**: an item in REQUESTED may still go ACTIVE (deliberate).
- **plannedVia(item)**:
  - `confirmed` if the item has a primary sprint of this project **and** some sprint it belongs to (primary or
    pin) has not ended (end date ≥ today, local calendar day);
  - else `tentative` if its tag is *live*: tagged, item not closed (complete or REMOVED), tagged sprint not ended;
  - else none.
- **tentativeSprintId** = the live tag, if the item is not already a member of that sprint.
- **trackColumn(track, item)**, first match wins:
  1. item deleted or closed → no card;
  2. item has a live tentative tag → **Planned**;
  3. track in a planning stage → that stage (planning wins over a confirmed sprint);
  4. item planned (confirmed) → **Planned**;
  5. item has no sprint of this project → the track's stage;
  6. every sprint of the item has ended → the track's stage if the track's planning window ends today or later,
     else no card (history).
- **Merged Planned card**: all of an item's Planned tracks collapse into one card using the slowest of them.
- **Tagging rules** (server): a new tag must be a sprint of the item's project that has not ended → 400 "That sprint
  has ended. Pick a current or upcoming one."; re-sending the stored tag is not re-checked. Any write that makes the
  item a member of the tagged sprint (primary or pin) clears the tag. Setting/clearing stamps
  `plannedSprintAt` and `plannedSprintById`. No field-change audit row for the tag.
- **Exception flag ("Added day N")**: `sprintAssignedAt` is stamped whenever the primary sprint changes to a real
  sprint (and on create with a sprint). Exception ⇔ the local calendar day of `sprintAssignedAt` > the sprint's
  start date; N = whole calendar days between them. Null stamp = not an exception. Not shown for tentative plans.
- **Days in stage** = ⌊(now − stageChangedAt) / 1 day⌋; header "oldest Nd" = max over the column.
- **Stage activity**: all `WorkItemStageChange` rows since `since` (default now − 7 days), restricted to live items
  of the given projects, grouped by actor → moves = row count, items = distinct items.

### 3.5 Shared mechanics *(from code)*
- **View preferences** persist per page in one browser `localStorage` entry (board slice, pipeline slice): filters,
  hidden columns, hide-empty, hidden card props, order mode, board level. Restored ids whose targets vanished are
  pruned.
- **Optimistic writes** patch every cached flat list, snapshot first, restore both column and order on error, and
  re-fetch on settle.
- **Drag engine**: hand-rolled pointer capture (no library), 4 px threshold, 250 ms touch hold (cards are
  `touch-action: pan-y` so columns scroll by touch), extra pointers ignored, cached column rects refreshed on any
  scroll, Escape cancels.

---

## 4. Data touched

| Entity | Fields | R/W |
|---|---|---|
| `WorkItem` | `state`, `blockedReason`, `boardRank`, `remainingMinutes`, `stage`, `stageChangedAt`, `sprintId`, `sprintAssignedAt`, `plannedSprintId`, `plannedSprintAt`, `plannedSprintById`, `priority`, `assigneeId`, `parentId`, `kind`, `number`, `title`, `estimateMinutes`, `deletedAt` | R/W |
| `WorkItemSprint` (pins, "also in") | `workItemId`, `sprintId` | R |
| `PlanningTrack` | `name`, `ownerId`, `stage`, `stageChangedAt`, `planningStart`, `planningEnd`, `pipelineRank`, `sortOrder` | R/W |
| `WorkItemStateChange` | from, to, reason, actor, time | W |
| `WorkItemStageChange` | item, track, from, to, actor, time | W (moves) / R (activity) |
| `WorkItemDependency` | `dependsOnNumbers` for "waiting on" | R |
| `Project`, `Sprint` | name, `startsOn`, `endsOn` | R |
| `Tag` / item tags, `Employee` | options, avatars | R |
| `DateChangeReasonPreset` (kind `BLOCKED`) | per-user saved reasons | R/W |
| `Notification` | `CHILD_BLOCKED`-type row for the parent's owner | W |

---

## 5. Pain points in the reference app

1. **Eleven state columns.** All of them draw by default (hide-empty is off), so a laptop shows four columns and
   scrolls for the rest; the queue states (Ready for QA, Ready to merge, Ready for release) look like three
   different finish lines.
2. **No lifecycle.** Any state to any state is legal; the board offers every state in every card's menu. The only
   guards (block reason, checklist) surface as a dialog or as a rolled-back card with a toast.
3. **Planned isn't planned.** The pipeline's Planned column mixes confirmed membership with a tentative tag; the
   card's dashed chip is the only hint, and the real step happens on another page (Module 09).
4. **Design drift.** The pipeline design doc says moves are free-form in both directions; the code enforces one
   column forward at a time. The doc's four-stage ladder became six stored stages. Labels are inconsistent ("New
   Request", "Discovery and Triage", "Spec Finalization" vs "Spec gathering") and the page title ("Backlog
   Maturation") differs from its route.
5. **Hidden affordances.** The move menu and the merged card's "Re-plan" exist only as a right-click / Shift+F10
   context menu; there is no visible kebab.
6. **UI-only gate.** The pipeline is admin-only in the UI, but any signed-in user may move a track or set a tag
   through the API.
7. **Whole-project loads.** Both boards fetch every item of the project and filter in the browser; big projects
   pay for it on every visit (hence the 100-card column cap).
8. **One rank for all sprints** *(inferred)*: `boardRank` is a single column per item; ordering inside one sprint's
   column renumbers only those ids, so under "All sprints" ranks from different sprints interleave arbitrarily.
9. **Per-browser preferences.** Filters and display options live in `localStorage`; another device starts fresh.
10. **"Added day N" counts calendar days**, not working days, and the strip's 7-day window starts at UTC midnight.
11. **Project-bound.** No cross-project board; "Pick a project" is the landing state for everyone *observed*.

---

## 6. TIDEMARK

### 6.1 What changes

- **Look.** The "calm pro workspace": off-white canvas, white column lanes and cards with hairline borders, ink
  text, one indigo accent (used for the drop line, focus ring, primary button, selected filter chips). State
  colour appears only as a 6 px dot and, on the board, in the column header; kind colour only on the kind icon.
- **Navigation.** Slim dark sidebar: **Board** under *My work* (everyone; it is where members move their own work)
  and **Pipeline** under *Plan* (leads/admins), next to Backlog, Sprint planning, Gantt and Projects. The page is
  named **Pipeline** everywhere (title, nav, route).
- **Explicit lifecycle** (replaces "any → any"). Main path:
  `NEW → ACTIVE → READY_FOR_QA → QA_IN_PROGRESS → READY_TO_MERGE → DONE → READY_FOR_RELEASE → RELEASED`;
  off-path: `BLOCKED`, `PAUSED`, `REOPENED`, `REMOVED`. Board transitions (one transition each; guards as `pre`):

  | From | Allowed targets | Guard |
  |---|---|---|
  | NEW | ACTIVE, BLOCKED, PAUSED | BLOCKED needs a reason |
  | ACTIVE | READY_FOR_QA, BLOCKED, PAUSED | — |
  | READY_FOR_QA | QA_IN_PROGRESS, ACTIVE (sent back), BLOCKED | — |
  | QA_IN_PROGRESS | READY_TO_MERGE, REOPENED, BLOCKED | — |
  | READY_TO_MERGE | DONE, REOPENED | DONE: mandatory checklist ticked |
  | DONE | READY_FOR_RELEASE, REOPENED | — |
  | READY_FOR_RELEASE | RELEASED, REOPENED | — |
  | REOPENED | ACTIVE | — |
  | BLOCKED / PAUSED | back to the state it left (stored as `resumeState`), or ACTIVE | leaving BLOCKED clears the reason |
  | any non-complete | REMOVED | from the editor's delete flow (Module 07), not a board column |

  The board **greys out** columns a dragged card may not enter (and the menu lists only allowed targets), so a
  refused drop is rare; a server refusal still snaps back with the reason in a toast.
- **Columns**: eight main-path columns plus a slim **Off-path** strip above the board (Blocked · Paused · Reopened
  as compact horizontal lanes, each card showing its reason). "Hide empty columns" defaults **on**; the queue
  states get a subtle "waiting" header style so the finish line (Done) reads at a glance. Complete states keep
  their columns but collapse to a count by default ("Ready for release · 14 ▸").
- **Board scope**: project optional — "All my projects" for members (cards carry a project chip); the sprint
  picker keeps Auto / All sprints / pinned, with Auto labelled "Current sprint (auto)".
- **Ranks per scope**: TIDEMARK stores the manual order per (board, project, sprint) in a `BoardRank` row
  (`itemId`, `scopeKey`, `rank`) rather than one column per item, fixing pain point 8.
- **Pipeline**: same six stored stages with clearer labels — Archive · Requested · Discovery · Spec · Final review
  · Ready — plus the derived **Planned** column split visually into "Confirmed" and "Tentative" sub-groups. The
  one-column-forward rule and the Ready-only-into-Planned rule stay (now documented). The merged card and every
  card get a visible **⋯** menu (Open, Move to…, Re-plan track…, Un-plan). Tentative plans link straight to Module
  09 ("Add on Sprint planning →").
- **Server-side role gate** for track moves and tags (lead/admin), matching the UI.
- **Preferences** saved per user on the server (filters, display, level, order mode).
- **Exception flag** counts **working days** from the project calendar ("Added on working day 4").

### 6.2 Kit elements per screen

| Screen part | Element / block | Gap ids (elements.md) |
|---|---|---|
| Both boards | **`kanban`** with: hierarchy **levels**, **manual order** into gaps, **drops that ask for input** (Blocked → reason dialog, Planned → sprint picker), container cards with child rows and a "+ child" pill, display menu (columns, card fields, order mode), FLIP motion, touch long-press, keyboard move menu | **C1** (P0, L) |
| Board scope bar | `filters` with active chips (project, sprint, assignee, priority, tags) + `searchBar` compact | **B8**, **B10** |
| Level picker, sprint picker, planned-sprint picker | `combobox` grouped picker (current sprint marked, past folded, counts per option) | **B5** |
| Card move menu / ⋯ menu, refusal toasts | `rowActionMenu` / `menu` / `toast` | **C21** |
| Blocked-reason dialog | `dialog` + `field` (textarea) + saved-reason chips (`combobox` tags variant) | B5, B11 |
| Plan sprint dialog | `dialog` + searchable `combobox` list grouped Current / Upcoming | B5 |
| Editor opened from a card | stacked record `dialog` (Module 07) | **B11** |
| Children footer on container cards | `meter` (done/total) + `accordion` with summary in the header | **B7** |
| Planning activity strip | `avatars` + `status` chips ("m moves · i items"), `hoverCard` for "+N" | C21 |
| Columns' "oldest Nd", "Added day N", days in stage | `status` badges; values from a computed view | **D1** |
| Create button + `C` hotkey | `commandPalette` + `hotkeys` | **C20** |
| Empty states | `emptyState` (with "Show all sprints" action) | — |

Runtime / compiler gaps that apply:
- **D3** — free state graphs with conditional guards: TIDEMARK chooses the explicit lifecycle above (14
  transitions with `pre` guards: reason required for BLOCKED, checklist for DONE), which the workflow format already
  supports; the kanban reads the allowed targets from the workflow to grey out columns.
- **D4** — tree rules: container scope ("in sprint if any descendant is"), assignee reach, and child counts need a
  `tree` capability; until then the board's container levels use a computed view.
- **D1** — computed-on-read: the derived Planned column (`plannedVia`, `trackColumn`), stage ages, the exception
  flag, stage-activity tallies, level counts.
- **D7** — field-level audit: state and stage change rows (`WorkItemStateChange`, `WorkItemStageChange`) feed the
  activity strip and the item's history.
- **D9** — live updates: other people's moves should slide cards in; today polling.
- **D16** — per-user saved view preferences (filters, display, level, order).

### 6.3 Generator fallback (what the manifest can express today)

- **Board**: a view with one column per lifecycle state, each an `each` over `WorkItem` filtered by `state` (and by
  the URL `query` for project/sprint/assignee), rendering a `card` with `#number`, title, `avatar`, priority
  `status`; each card has `workflowActions` buttons for its allowed transitions (the BLOCKED transition's `pre`
  asks for `blockedReason` in a dialog form). Order = priority then number (no manual order). Levels as a `tabs`
  switch filtering on `kind`. Container child progress via a `stat` count of children by complete state.
- **Pipeline**: a view per stage column of `PlanningTrack` (filtered by `stage`), each card with "Move to next
  stage" / "Send back" actions (a procedure `moveTrackStage` that asserts one step forward, writes a
  `WorkItemStageChange` row and recomputes the item's stage as the slowest track with a `find` + `assert`); the
  Planned column is an `each` over items with `plannedSprintId` set or a live primary sprint (approximation: no
  "sprint ended" test without D1). "Plan" is a dialog form setting `plannedSprintId` from a sprint `select`
  filtered to `endsOn >= today`.
- **Activity strip**: a `kpi` block of `WorkItemStageChange` counts grouped by actor for the last 7 days.

### 6.4 Open questions
1. Should members (non-leads) be able to move cards they are not assigned to? The reference allows anyone; TIDEMARK
   could limit moves to the assignee, the project team (Module 06 membership) and leads.
2. Does REOPENED need its own column, or is it an off-path flag that sends the card back to ACTIVE?
3. Is the one-column-forward pipeline rule wanted by the business, or should leads be able to fast-track
   (e.g. Requested → Ready) with a reason?
4. Should the tentative tag survive the tagged sprint's end (carry over to the next sprint) instead of expiring?
5. Should Archive accept drops from Ready (shelving approved work) without a reason?
