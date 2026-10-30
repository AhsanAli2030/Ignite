# Module 07 — Work items

> Part of the TIDEMARK spec. Written from the reference app's code (web `components/work-items/**`,
> `components/work-item-import/**`, `lib/work-items/**`, routes `/work-items`, `/work-items/[id]`, `/backlog`,
> `/my-items`, `/deleted-items`, `/work-item-import`; API `modules/work-items` incl. `work-items.rules.ts`,
> `work-items.service.ts`, checklist / risks / saved-reasons / default-parents / stars / day-entries services,
> `modules/{planning-tracks,tags,expertise,work-item-attachments,work-item-import,backlog,notifications}`,
> `common/work-item-rank.ts`; schema `p1`, `p4`, `delivery` prisma files), its design docs (work-item view, dialog
> sections, rail consistency, checklist/risks/pickers, tags, planning tracks, change history, links, create hotkey,
> deadline justification, multi-sprint spec) and the look-only walk (`/work-items`, `/backlog`, `/my-items`,
> `/deleted-items`, `/work-item-import`; the editor itself was not opened by the walk). Markers: *observed* (seen in
> the walk), *(from code)*, *(inferred)*. No real data appears here: `#412`, `Sprint 12`, "Checkout" are format
> examples only.

Sibling modules: **Module 06 — Projects & sprints** (sprint windows, the primary-sprint + pins membership model, the
tentative planned-sprint tag, project membership as a permission), **Module 08 — Board & pipeline** (the two kanban
boards that move state and stage; they use the guards and the stage derivation defined here), **Module 09 — Sprint
planning** (where items join sprints), **Module 10 — Gantt & scheduling** (bars, dependencies, stars, the
scheduler that writes dates without the editor's rules), **Module 13 — Notifications & alerts** (the bell rows the
rules below emit).

---

## 1. Purpose & users

A work item is the unit of delivery: an Epic, Feature, Story, Task or Bug in one project, placed in a five-level
tree, carrying an execution **state**, a planning **stage**, a priority, a risk level, an assignee, an estimate,
dates, sprint membership, tags, a checklist, risks, comments, attachments and a full audit trail. This module owns:

- the **one list component in three modes**: `/work-items` (everything), `/backlog` (no home sprint yet),
  `/my-items` (assigned to me) — tree and table views, filters, column picker, drag re-parent / reorder;
- the **editor**: one view rendered as a full-screen dialog (in-context opens) or as the page `/work-items/[id]`
  (what a copied link opens);
- **deletion** (soft, ITEM or SUBTREE), the admin **bin** `/deleted-items` (restore, purge);
- the admin **sheet import** `/work-item-import` (dry run → review → commit → revert);
- every **work-item rule**: hierarchy ladder, state guards, priority propagation, stage derivation, date
  containment, audit tables, notifications.

| Role (reference) | What they can do here |
|---|---|
| `EMPLOYEE` | Read everything; create, edit, re-parent, reorder, delete (soft) any item; comment; record progress; upload attachments. Shared checklist rows and risks need **project membership**. *(from code: "accountability is the trail, not a gate")* |
| `ADMIN` | All of the above with no membership check; the bin (list, restore, purge); the sheet import; edit or delete anyone's comment. |

The reference has only these two roles (Module 01). Sidebar placement *observed*: Work Items under the planning
module ("Software Managers"/"Progress Pulse" switcher), Backlog beside it, My Items under "My work", Import Work
Items and Deleted Items under "Admin".

---

## 2. Screen inventory

| Screen | Route / how to open | Role | Kind |
|---|---|---|---|
| Work items list | `/work-items` (also `?preset=…`; legacy `?item=<id>` redirects to the item page) | any | page |
| Backlog | `/backlog` | any | page (same component, mode `backlog`) |
| My items | `/my-items` (`?preset=attention\|progress\|overdue\|blocked` from Home cards) | any | page (mode `mine`) |
| Work-item editor (dialog) | row / card / bar click anywhere (list, board, Gantt, time log, projects, hotkey) | any | full-viewport dialog with a navigation stack |
| Work-item page | `/work-items/[id]`; "Open full page" in the dialog; copied links | any | page, breadcrumb "Work items / ‹title›" |
| Create item | "New item" button, `C` hotkey anywhere, "+ Task / + Story / + Feature" pills, sub-item add | any | the editor in create mode |
| Discard-changes confirm | closing a dirty dialog | any | alert dialog |
| Outside-parent confirm | saving dates outside an ancestor's window | any | alert dialog |
| Delete item | row trash icon, editor ⋯ → Delete | any | dialog (ITEM / SUBTREE) |
| Deleted items (bin) | `/deleted-items` | admin | page; restore confirm; purge dialog |
| Import work items | `/work-item-import` | admin | 4-step page; confirm dialog; revert confirm |
| Column picker | "Columns" button on the list | any | popover |

---

## 3. Screens

### 3.1 The list — `/work-items`, `/backlog`, `/my-items` (`WorkItemsContent`, one component)

**Layout** *observed + (from code)*: page header (title "Work Items" / "Backlog" / "My Items"; right: primary
**New item** button with a `C` key chip). Below it one pinned toolbar row that wraps: view tabs **Tree | Table**, a
divider, then the narrowing group (search, filters, Clear), and the **Columns** button at the far right. The body
under the toolbar is the only scrolling region (both axes), so the header row and the frozen Title column stick.

**Modes** *(from code)*:

| Mode | Page pin (in memory, never sent) | Defaults | Filter it drops | Empty state |
|---|---|---|---|---|
| `work-items` | none | nothing picked ("All kinds", "All states") | — | "No work items yet" · "Create the first item to build out the hierarchy." · New item |
| `backlog` | `sprintId = null` (primary only; pins ignored) | Kind = Story, Task, Bug (label "Story, Task, Bug"); State = every non-closed state (label "All open") | Sprint | "No backlog items" · "Nothing is waiting — every item belongs to a sprint." |
| `mine` | `assignee = me` (my Employee id; an admin without an Employee row sees the empty state and fetches nothing) | as work-items | Assignee | "Nothing assigned to you" · "Nothing is assigned to you." |

All three fetch the **same** query (`GET /work-items?view=tree` or the flat list, no filter params) and narrow in
memory, so switching filters or pages costs no request *(from code)*. In the Backlog tree, Epics/Features and
sprinted Stories above a backlog item still draw, dimmed, as context rows.

**Toolbar controls** *(observed: buttons and placeholders; from code: behaviour)*:

| Control | Type | Options / behaviour |
|---|---|---|
| Search | text, placeholder "Search work items…", clear × | Matches title, `#number`, state label, assignee name. Session-only (not saved). Deferred, not debounced. A search hit keeps its whole subtree; ancestors open. |
| Project | multi-select, "All projects", searchable | Active projects. Pruned of ids that no longer exist. |
| Sprint | multi-select, "All sprints" | Disabled until a project is picked ("Pick a project first"). Union of the selected projects' sprints, labelled "‹project› — ‹sprint›" when >1 project. Membership = primary **or** pin. Hidden on Backlog. |
| Kind | multi-select | Epic, Feature, Story, Task, Bug |
| State | multi-select, grouped | 12 states (see §4.2) |
| Attention | multi-select "Any attention" | Overdue · Blocked · Due soon (§4.19) |
| Priority | multi-select "All priorities" | P1…P10 shown as "P4 · Urgent · Urgency-led", plus "No priority" |
| Risk | multi-select "All risk levels" | High, Medium, Low, "No risk level" |
| Assignee | multi-select "Anyone", searchable, initials avatars | "Nobody by that name." empty text. Hidden on My items. |
| Tags | multi-select "Any tag" with colour dots | ANY of the chosen tags |
| Clear | ghost button | shown when any stored filter is set; clears the stored ones (the page pin stays) |
| Columns | popover "Columns · N hidden" | checkbox per column ("Show columns"), "Reset columns"; Title cannot be hidden |

Filters, view, column widths (tree and table separately) and hidden columns persist **per browser** in
`localStorage` (three slices: work-items, backlog, my-items). Stored values pointing at deleted projects, sprints,
people, tags or unknown enum names are pruned on load so a restored filter never empties the list silently.

**Columns** (one registry for both views, in this order) *(from code; default set observed)*:

| Id | Label | Default | Cell | Sort |
|---|---|---|---|---|
| number | ID | shown | `#412`, muted | number |
| title | Title | shown, pinned, cannot hide (tree min 220 px) | Tree: twisty + kind icon + title, blocked ⚠ icon with the reason as tooltip, "+ Task"-style pill on hover. Table: kind chip + title link. A **sprint-share chip** ("2/3 sprints") when a sprint filter narrows a multi-sprint row; tooltip lists each sprint's planned share and logged time, item total, minutes logged outside every sprint, and "Per-sprint estimates exceed the item total" (red) | title |
| parent | Parent | table only | kind chip + `#num title` link, or — | — |
| dependsOn | Depends On | hidden | `#n, #m` | count |
| priority | Priority | shown | `P5` + tier badge ("High") | P1 first |
| risk | Risk level | hidden | High / Medium / Low badge | High first |
| state | State | shown | state pill with dot | lifecycle order |
| assignee | Assigned To | shown | avatar + name, or "Unassigned" | name |
| tags | Tags | shown | coloured chips | first tag name |
| expertise | Expertise | hidden | comma list | first |
| startsOn | Target Start | shown | day `YYYY/MM/DD`; a blue dot when a sprint filter swapped in that sprint's slice (tooltip: the item's own date) | ISO |
| endsOn | Target End | shown | same | ISO |
| required | Effort | shown | `7h 30m` | minutes |
| done | Done | shown | logged minutes | minutes |
| remaining | Remaining | hidden | minutes | minutes |
| percent | % Complete | shown | `min(100, round(logged / estimate × 100))`; — when no estimate | value |

**Tree view** *(from code)*: windowed rows (37 px, virtualised against the page scroller), collapsible, resizable
column widths (header separators "Resize ‹label› column"). Hover reveals row actions: **Add child** (when the kind
has a child kind and the item is not REMOVED), **Edit**, **Copy link and title** (✓ for 1.5 s), **Delete**. Native
drag and drop, one gesture with two outcomes chosen by the pointer band inside the target row:
- **middle band → re-parent** under a valid parent (kind ladder, same project, not REMOVED, not inside the dragged
  item's own subtree), sent as `PATCH /work-items/:id {parentId}`, toast "Item moved";
- **top / bottom 30 % → reorder** before / after a **sibling** (same parent and project), sent as
  `PATCH /work-items/:id/position {targetId, edge}`.
A row offers only the bands its relationship allows; the middle band is carved out only when a row is both a
sibling and a valid parent. When filters narrow the tree, non-matching ancestors stay as dimmed context rows and are
expanded; a filter match does **not** keep its subtree (a DONE child under a NEW epic stays hidden under
`state=NEW`).

**Table view** *(from code; observed)*: sticky header, columns up to and including Title frozen, sortable headers,
resizable columns, a row-actions column (same four actions), pagination from the shared data table.

**Create from the list**: New item opens the editor in create mode; with exactly one sprint in the filter it is
preset to that sprint and its project; with exactly one project filtered it defaults the project. After a create the
list refetches and **reveals** the new row (opens its parents and scrolls the tree, or turns the table's page); if
filters or the page scope hide it, an 8 s toast says "The new item isn't part of this list" or "…is hidden by the
current filters / search / filters and search" with an **Open** action.

**Presets** (`?preset=`, applied once then removed from the URL) *(from code)*: `attention` → Attention = overdue,
blocked, due soon; Table; sort Target End ascending · `progress` → State = Active, Blocked · `overdue` / `blocked` →
that one attention value; Table; Target End ascending.

**States**: tree skeleton / table loading rows · "Couldn't load work items" + Retry (only when nothing is on
screen) · a floating "Updating…" pill during a background refetch, rows dimmed to 60 % while filters settle ·
"Couldn't refresh — showing the last loaded list" on a failed refetch with rows · per-mode empty state.

**Endpoints**: `GET /work-items?view=tree` / `GET /work-items` (flat), `GET /work-items/sprint-slices?workItemIds=`
(only with one sprint filtered, for multi-sprint rows, ≤500 ids per call), `GET /work-items/default-parents`
(warmed for the form; scoped `?project=` when exactly one project is filtered), `GET /projects/:id` per selected
project (sprint options), `GET /tags`, assignee list, `PATCH /work-items/:id`, `PATCH /work-items/:id/position`,
`POST /work-items`, `GET /work-items/:id/delete-preview`, `POST /work-items/:id/delete`.

### 3.2 The editor — dialog and `/work-items/[id]` (`WorkItemForm`, one view)

**Frames** *(from code)*:
- **Dialog**: full viewport; does not close on an outside click; a **navigation stack** — opening a parent (header
  path) or a child (sub-items) replaces the content, with Back; "Open full page" icon (⤢, cmd-click opens a tab).
  Closing a dirty form (✕, Escape, Cancel) asks **"Discard unsaved changes?"** · "The fields you changed have not
  been saved." · **Keep editing** / **Discard**. The editor always fetches the full row by id (lists ship no
  description, so seeding from a list row would blank the description on save).
- **Page** `/work-items/[id]`: the same view with the shell around it; hopping to parent/child changes the URL
  (browser Back is the way back); a `beforeunload` guard while dirty; "Not found" when the id does not resolve;
  "Loading work item…" / "That work item could not be loaded." states.

**Layout** (wide, two columns; one column below 1000 px, rail stacked after the body on narrow screens):

```
┌ header: Back · kind chip · project · Epic › Feature › Story links ·········· Copy link ☆ ⋯ ⤢ ┬ rail 320px ┐
│ Title (24/600, "Untitled work item")                                                          │ Status     │
│ ┌ Description (markdown, ≥380 px box) ┐                                                        │ Why blocked│
│ └──────────────────────────────────────┘                                                       │ Assignee   │
│ [Activity] [Checklist 3/5 ①] [Attachments 2]   ← tabbed lower panel, tab toolbar on the right  │ Priority   │
│ feed / checklist / files …                                                                     │ Tags       │
│ composer (Activity tab)                                                                        │ PLANNING   │
│                                                                                                │ Sprint…    │
├────────────────────────────────────────────────────────────────────────────────────────────────┴────────────┤
│ Delete (far left, when started) ········ Unsaved changes · Discard · [Save changes ⌘↵]  (only when dirty)  │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Header** *(from code)*: Back (when stack depth > 0), kind chip, project, ancestor path as links ("Parents"
nav; tooltip = full path), Copy link (hyperlink + title to the clipboard, toast "Link copied" or "The browser
blocked clipboard access"), **Star** ("Star for my Gantt view" / "Remove from my starred Gantt view"), **⋯ menu**
(Copy link · Copy ID `#412` · separator · Delete — only when the viewer may delete), Open full page (dialog only).
A deleted item opens **read-only** under a red strip: "This item was deleted by ‹name›. An admin can restore it
from Admin → Deleted Items."

**Main area** *(from code)*:
- **Title** input (required: "Title is required"; Enter does not submit while composing).
- **Description**: WYSIWYG markdown editor (TipTap; markdown shortcuts, bubble menu, links, pasted/dropped images
  that upload at once — to a **draft** in create mode — resizable/alignable). Placeholder "Add a description —
  what, why, and how you'll know it's done…". Save is refused while an image is uploading or failed ("An image is
  still uploading or failed to upload — wait for it, retry it, or remove it.").
- **Lower panel tabs** (ARIA tablist, arrow keys / Home / End): **Activity** (edit only) · **Checklist** (edit
  only; count pill `done/total`, a red pill with the number of unticked required rows) · **Attachments** (count).
  Create mode shows only Attachments ("Uploads once the item is created.").

**Activity tab** *(from code)*: one oldest-first feed of comments and history (Comments / History filter), the
composer pinned under it. Comment composer: markdown, "Leave a comment…", **@mention** picker at the caret
(inserts `@[Name](employee:<id>)`), image attach, **⌘↵ to send**. A comment shows author ("you", "(admin)"), time,
"· edited"; menu: Reply (one level; a reply to a reply joins the root), Edit, Delete (soft; a deleted root with
live replies stays as a "Comment deleted" tombstone; restorable). History rows read as sentences: "renamed the
item", "changed priority from P5 to P2", "reassigned from A to B", "moved under ‹parent›", "moved to Sprint 12",
"switched to Parallel", "added the ‹tag›", "set the estimate to 8h", "changed the risk level…", state and stage
moves (with the planning track's name), date moves (with reason). Empty: "No comments yet — questions, decisions and
hand-offs go here." Live: the open item subscribes to `GET /work-items/:id/stream` (SSE) and refetches on
`history` / `comments` frames from other people.

**Checklist tab** *(from code)*: scope switch **Shared | Personal** ("Yours to track. Personal items never block
the work item."), Hide done / Show done, "Filter items…", the list (tick, inline edit, drag or ↑/↓ to reorder,
**Required / Optional** toggle with the hint "Must be ticked before this item can move to Done", delete), and a
pinned "Add an item…" row. Empty: "No items yet. Add the exit criteria that make Done mean something." /
"No personal items — only you can see these."

**Attachments tab**: drop zone "Drop files here, or" + chooser; file chips with download and delete; its own error
line. Create mode stages files and uploads them after the create.

**Rail** (320 px, label column 96 px, ghost value buttons) — fields in order *(from code)*:

| Field | Mode | Control | Rules / validation |
|---|---|---|---|
| Project | create only | select "Select project" | required ("Project is required"); changing it clears sprint, parent, pins |
| Kind | create only | select with hints: Epic "An outcome over sprints", Feature "A deliverable in an epic", Story "A slice a user can see", Task "A day or two of work", Bug "Something broken to fix" | — |
| Status | edit only | grouped select: Not started (New) · In progress (Active, Blocked, Paused, Reopened) · Review (Ready for QA, QA in progress, Ready to merge) · Finished (Done, Ready for release, Released / Closed) · Removed; Blocked row hints "asks why"; complete rows hint "N required open" when the checklist would refuse | checklist gate (§4.10): "Tick the mandatory checklist items first" (or "Still reading what has to be ticked first — try again in a moment" while unknown); a 🔒 line "N required items before Done" scrolls to the checklist |
| Why is this blocked? | when Status = Blocked | auto-grow text (≤1000), placeholder like "Waiting on the vendor API key", **saved-reason chips** (BLOCKED list) | required on the transition into Blocked: "Say why this is blocked"; helper "Kept with the block, on this item's timeline." / "Editing this replaces the stored reason." |
| Assignee | both | picker: "Assign to me" pinned, "In this project" group first, "Everyone else", "Unassigned"; name with employee code split off | — |
| Priority | both | P1…P10 with tier and axis, "No priority" | raising it propagates up (§4.3) |
| Tags | both | chips + dashed **Add tag**; one box finds and creates ("Create tag ‹name›" row only when nothing matches case-insensitively; Enter picks the first match otherwise) | create errors: "Could not create the tag. Try again." |
| PLANNING (section label) | | | |
| Sprint | both | grouped: Current (dotted) · Upcoming · Past (newest first, folded after 3) · "No sprint" | must belong to the project |
| Also in | both | extra sprints as tiles: each **Custom** ("Pick dates inside this sprint": Starts, Target, Effort "share") or **Parallel** ("Runs for this whole sprint"); tiles inherited from an ancestor show "inherited"; "No other sprints in this project." | §4.7 (primary never also a pin; shares split the estimate) |
| Epic / Feature ladder + Parent | when the kind has a parent | one picker per level above, then Parent: groups **Your default** / Open (number desc) / Done (folded "Show N done"); rows "title · #num · state · sprint" | ladder rules §4.1; eligible = kind one level up, same project, not REMOVED, not in own subtree; with a sprint chosen, parents in that sprint or in none (the current one is always kept) |
| Schedule | both | **Custom \| Parallel** ("Pick your own dates" / "Runs for the whole sprint"; Parallel needs a sprint: "Select a sprint first", then "Spans the selected sprint."), **Effort** (hours) with an **effort chip** ("↑ 713h" amber when children's estimates exceed it or none is set, "↓ 5h" blue when it exceeds them; hover lists tasks, removed ones apart; click fills the field), **Starts**, **Ends** | end ≥ start ("End date must be on or after the start date"); outside-parent → confirm (below) |
| Why is this date moving? | edit, when a committed end date changes (moved, cleared, or Parallel changes the sprint end) | text, placeholder "Client pushed UAT by a week", saved-reason chips (DATE_CHANGE) | required: "Say why this date is moving" · helper "Kept with the date change, on this item's timeline." |
| Is this delay justified? | edit, when the end moves **later** | Justified / Not justified | required: "Pick one" |
| Planning tracks | edit, Epic/Feature/Story only | list "Tracks": name, owner ("No owner"), stage, planning window; "＋ Add track" with suggestions (Business, Compliance, Security…); saves live | "Set both planning dates, or neither"; "Planning must end on or after it starts"; unique name per item; at least one track |
| Risks section | both (staged in create) | closed by default; header "N open · up to Xd" (or "None open"), plus the item's **Risk level** select (High/Medium/Low) | §4.11 |
| Sub-items section | edit, kinds with a child kind | closed by default; header "N of M done" + bar; rows kind icon · title · state · assignee, overrun marker when a child ends after the parent's (own or rolled) end; click walks into the child; **Add** opens a smaller create dialog stacked on top, preset to this parent | — |
| Progress section | edit | the day ledger and date-change history (`GET /work-items/:id/timeline`): "Record a day" (Epic/Feature/Story), days 0–8 with a reason below 1 ("Why? (required below a full day)"), justified/unjustified marks on date changes; empty: "Nothing recorded yet — until the first entry, every working day counts in full." | owned by the daily-progress feature (ledger rules there) |

**Save bar** (h≈44, bottom): edit — only while a field is dirty and the item is not deleted: "Unsaved changes" ·
**Discard** (resets to the loaded baseline) · **Save changes** (⌘/Ctrl+Enter). Create — always: Cancel · **Create
item**. Checklist, risks, progress, planning tracks, attachments (edit), comments and sub-item creates save
instantly and are not covered by the bar. After a save the page stays (toast "Work item updated"); dialog callers
close it. After a create: staged risks are posted, draft images are **claimed** for the new item, staged files
upload, then the dialog closes (toast "Work item created").

**Outside-parent confirm** *(from code)*: before saving Custom dates, the form computes the ancestor chain's bounds
(§4.6, using the stored window as "previous" unless re-parenting). If an edge would leave it, an alert dialog draws
the parent's window beside the item's with the offending edges marked: title **"Save outside the parent's dates?"**
(create: "Create outside the parent's dates?"), actions **Go back** / **Save anyway** ("Create anyway"). The
parent's dates are never touched. "Save anyway" resends with `allowOutsideParent: true`.

**Create mode** *(from code)*: same layout; header shows the kind chip; rail starts with Project and Kind; no
Status (born NEW), no Activity/Checklist/Sub-items/Progress/tracks; description images and attachments go to a
draft (`d<random>`), claimed after the create. Defaults: the person's **default parents** for the project (§4.14)
pre-fill the ladder; a preset (kind/project/parent/sprint) wins.

**Form validation summary** (client mirrors the server so a refusal lands on a field, not a toast):

| Rule | Message |
|---|---|
| title empty | Title is required |
| project empty (create) | Project is required |
| end before start (Custom) | End date must be on or after the start date |
| committed end moved without reason | Say why this date is moving |
| end moved later, justified unanswered | Pick one |
| into Blocked without reason | Say why this is blocked |
| into a complete state with required shared checklist rows open | Tick the mandatory checklist items first |
| image still uploading | toast (see above) |

**Endpoints used by the editor**: `GET /work-items/:id`, `GET /work-items/options?project=` (picker catalogue: every
live item of the project with hierarchy, dates and pin windows), `GET /work-items/:id/related`,
`GET /work-items/:id/history`, `GET /work-items/:id/comments`, `GET /work-items/:id/checklist`,
`GET /work-items/:id/risks`, `GET /work-items/:id/timeline`, `GET /work-item-attachments?workItemId=`,
`GET /work-items/:id/stream`, `GET /saved-reasons?kind=`, `GET /tags`, `GET /work-items/default-parents?project=`,
`GET /work-items/stars`, plus every write in §3.7.

### 3.3 Delete dialog (`DeleteWorkItemDialog`)

Opens with `GET /work-items/:id/delete-preview` ("Checking what this would take…"). Title "Delete ‹title›?";
description "Deleted items keep their full history and can be restored by an admin." When the item has children a
radio group offers *(from code)*:
- **Delete this item only** — "Its N children move up to ‹grandparent›" (or "the top level");
- **Delete this and everything under it** — "N items below it (2 features, 5 stories…) go too", then
  "Type “‹title›” to confirm" (exact, trimmed).
A footnote states what survives: "N logged time entries are kept, and M dependencies too." Buttons: Cancel ·
**Delete item** / **Delete N items** (disabled until the preview loaded and, for SUBTREE, the title matches).
Toasts: "Work item deleted" / "N work items deleted".

### 3.4 Deleted items — `/deleted-items` (admin)

*Observed*: page header "Deleted Items"; one card "Deleted work items" — "Deleting keeps the item and its history.
Restore puts it back where it was; deleting permanently does not." Rows = **deletion roots**, newest first: kind
chip · `#number title` · "‹project› · deleted ‹relative time› by ‹name›" · **Restore** · **Delete permanently**
(red); a "with N items under it" expander lazily lists the members (`GET /work-items/deleted/:id/items`: kind,
`#`, title, state, assignee, tree order). Empty: "Nothing deleted" · "Deleted work items show up here."
- **Restore** confirm: "Restore “‹title›”?" · "It comes back where it was, with its history intact." or "It comes
  back with the N items that were deleted with it, in the same place." Toasts: "Work item restored", "N work items
  restored", or "“‹title›” is back, at the top level — its parent is still deleted."
- **Delete permanently** dialog: "Permanently delete ‹title›?" · "This removes the item, its history, comments,
  checklist and attachment files for good. There is no restore after this." · "Type “‹title›” to confirm" ·
  Cancel / **Delete permanently**. Toast "Work item permanently deleted".
No project filter on the page, although the API accepts `?project=` *(from code)*.

### 3.5 Import work items — `/work-item-import` (admin)

*Observed*: header "Import Work Items"; a step strip **1 Target · 2 File · 3 Review · 4 Done**.
- **Step 1 "Where the rows go"**: Project select ("Choose a project") + **New project** (opens the project form of
  Module 06). If the project has no sprints: "No sprints yet. Rows that name a sprint will be refused until it
  exists; rows with none go to the backlog."
- **Step 2 "The sheet"**: drop zone "Drop the sheet here, or click to choose" · ".xlsx or .csv, up to 5.0 MB"
  (client errors "Upload an .xlsx or .csv file.", "That file is X; the limit is 5.0 MB."), "Remove file"; an
  **Expected columns** disclosure listing the column contract (§4.16); a switch **Add assignees as project members**
  (default on); **Validate & preview** (later "Validate again").
- **Step 3 Review** (`ImportReview`): summary tiles **Rows · Will create · Warnings · Errors**; the **Creation
  order** strip ("Epics 1 → Features 3 → Stories 9 → Tasks 20"); issue groups "Fix these in the sheet" (errors),
  "Worth knowing" (warnings), "For information"; headline "The sheet cannot be imported" / "Nothing blocks the
  import"; row table with status and kind pills (All / Errors / Warnings / OKs; per kind) and columns **Row ·
  Status · Title · Sprint · Assignee · State · Dates** (assignee "Unassigned (‹raw›)" when unmatched, sprint
  "Backlog"); a missing sprint offers an inline **Create sprint “‹name›”** fix (then validate again). Import button
  → confirm "Import N work items into ‹project›?" · "Creates N work items in ‹project› in one transaction — all of
  them, or none."
- **Step 4 Done**: "Imported N work items into ‹project›" + **Open Work Items**.
- **Recent imports** table for the project: When · File · Rows · Created · Status ("Imported" / "Reverted ‹time›
  by ‹name›") · **Revert** → confirm "Revert “‹file›”?"; toast "Reverted N items — find them in Deleted Items".
  Empty: "Nothing has been imported into this project yet."

### 3.6 Global affordances

- **`C` hotkey** *(from code)*: opens the create dialog from any page; ignored while typing, with a modifier, during
  IME composition, or over an open dialog/menu/select. Presets by page: on `/pipeline` a Story with no sprint; on a
  sprint-filtered list that sprint.
- **Copy link** puts a rich hyperlink (title → `/work-items/<id>`) plus plain text on the clipboard.
- Legacy `?item=<id>` links on `/work-items` and `/board` redirect to `/work-items/<id>`.

### 3.7 Endpoint catalogue (this module)

All routes sit behind the JWT guard; "any" = every signed-in user *(from code)*.

| Method + path | Role | Purpose / notes |
|---|---|---|
| `GET /work-items` | any | list; query `project/projects, sprint/sprints (sprint=none → no primary), kind, state/states, stages, priority/priorities (+none), risks (+none), assignee/assignees, tags, view=flat\|tree`; excludes deleted; no description |
| `GET /work-items/mine` | any | my assigned, non-REMOVED items (`state`, `sprint` filters) — used by Home |
| `GET /work-items/options?project=` | any | bare picker catalogue for one project |
| `GET /work-items/sprint-slices?workItemIds=` | any | per (item × sprint) plan and actuals + totals; ≤500 ids |
| `GET /work-items/stage-activity?projects=&since=` | any | who moved stages since (default 7 days) — Module 08 |
| `GET /work-items/:id` | any | full row incl. description, decorated; a deleted row is returned flagged |
| `GET /work-items/:id/related` | any | parent + children (id, number, kind, title, state, assignee, endsOn, rolledEndsOn) |
| `GET /work-items/:id/history` | any | `{currentState, currentStage, entries[STATE\|STAGE], changes[field\|dates]}` |
| `GET /work-items/:id/timeline` | any | progress ledger + date changes |
| `GET /work-items/:id/stream` | any | SSE, frames `history` / `comments` |
| `POST /work-items` | any | create (`CreateWorkItemDto`) |
| `PATCH /work-items/:id` | any | edit (`UpdateWorkItemDto`) |
| `PATCH /work-items/:id/position` | any | reorder among siblings `{targetId, edge: before\|after}` |
| `PATCH /work-items/board-order` | any | a board column's full order (Module 08) |
| `GET /work-items/:id/delete-preview` | any | counts for the delete dialog |
| `POST /work-items/:id/delete` | any | `{mode: ITEM\|SUBTREE, confirmTitle?}` soft delete |
| `GET /work-items/deleted?project=` | ADMIN | the bin (roots) |
| `GET /work-items/deleted/:id/items` | ADMIN | members of one deletion |
| `POST /work-items/:id/restore` | ADMIN | restore a deletion root |
| `POST /work-items/:id/purge` | ADMIN | hard delete (must be soft-deleted first) |
| `GET /work-items/sprint-log` | ADMIN | sprint attach/detach log (Module 06) |
| `GET/POST /work-items/:id/comments`, `PATCH/DELETE /work-items/comments/:cid`, `POST …/comments/:cid/restore` | any (edit/delete/restore: author or ADMIN) | comments |
| `GET/POST /work-items/:id/checklist`, `PATCH/DELETE …/checklist/:itemId`, `PATCH …/checklist/:itemId/position` | read any; SHARED write = project member or ADMIN; PERSONAL = owner | checklist |
| `GET/POST /work-items/:id/risks`, `PATCH/DELETE /risks/:id` | read any; write = project member or ADMIN | delivery risks |
| `POST /work-items/:id/tracks`, `PATCH /planning-tracks/:id`, `DELETE /planning-tracks/:id`, `PATCH /planning-tracks/order` | any | planning tracks |
| `PUT/DELETE /work-items/:id/days/:date` | any | progress ledger day |
| `GET /work-items/stars`, `PUT/DELETE /work-items/:id/star` | any (own) | Gantt stars |
| `PUT/DELETE /work-items/:id/favorite?employeeId=` | any (self; ADMIN may name anyone) | Time Log pins |
| `GET /work-items/default-parents[?project=]`, `PUT/DELETE /work-items/default-parents/:kind?project=` | any (own) | default parents |
| `GET /saved-reasons?kind=`, `POST /saved-reasons`, `DELETE /saved-reasons/:id` | any (own) | reason chips |
| `GET /tags`, `POST /tags` | any | tag vocabulary (with usage counts) |
| `GET /expertise` | any | read; writes are ADMIN (Module 05) |
| `GET /work-item-attachments?workItemId=&scope=`, `GET …/:id/download` | any | list / download (`nosniff`, original filename) |
| `POST /work-item-attachments/:workItemId?scope=`, `POST …/draft/:draftId`, `POST …/draft/:draftId/claim` | any | upload (multipart `files`, ≤10 per request) |
| `DELETE /work-item-attachments/:id` | uploader, the item's assignee, or ADMIN | delete file + row |
| `GET /work-item-imports?projectId=`, `POST /work-item-imports/dry-run`, `POST …/execute`, `POST …/:id/revert` | ADMIN | sheet import |

Errors: 400 for malformed or self-contradictory bodies (order rule, block reason, outside-parent as
`error: "OutsideParent"`), 409 for state-of-the-world refusals (bad parent, deleted item, checklist gate, stale
write `error: "StaleWrite"`), 404 unknown ids, 403 membership/ownership.

---

## 4. Business rules & computations

### 4.1 Kinds and the hierarchy ladder *(from code: `work-items.rules.ts`)*

| Kind | Parent kind | Child kind ("+ pill") | Notes |
|---|---|---|---|
| EPIC | none — always a root ("An Epic is a root item and cannot have a parent.") | FEATURE | |
| FEATURE | EPIC (optional) | STORY | |
| STORY | FEATURE (optional) | TASK (the pill; BUG is also allowed) | |
| TASK | STORY (optional) | — | schedulable leaf |
| BUG | STORY (optional) | — | schedulable leaf |

- A parent is **optional** for every non-Epic kind (a parentless item is a root). When given, it must be the kind
  one level up, **in the same project**, live (not soft-deleted) and not REMOVED: "A ‹KIND› can only be parented to
  a ‹PARENT› in the same project." / "…can only move under a ‹PARENT› in the same project."
- Re-parent: not to itself ("An item cannot be its own parent."), not under its own descendant ("Cannot move an
  item under one of its own descendants."); moving to the root is always allowed; the item joins the **end** of its
  new sibling group. Project and kind never change after creation (not in the update DTO).
- Every `parentId` walk is capped at depth 8 (no FKs, cycles are not prevented by the schema).
- Sprint given on create must belong to the project ("Sprint belongs to a different project.", 409).

### 4.2 States, lifecycle sets and guards *(from code: `work-item-rank.ts`, rules, service)*

Twelve states. Meaning order: `NEW → ACTIVE → READY_FOR_QA → QA_IN_PROGRESS → READY_TO_MERGE → DONE →
READY_FOR_RELEASE → RELEASED`, off-path `BLOCKED`, `PAUSED`, `REOPENED`, `REMOVED`. Labels: New, Active, Blocked,
Paused, Ready for QA, QA in progress, Ready to merge, Reopened, Done, Ready for release, Released / Closed, Removed.

| Set | Members | Used for |
|---|---|---|
| COMPLETE | DONE, READY_FOR_RELEASE, RELEASED | "delivered": completion %, burndown, checklist gate, remaining = 0 |
| CLOSED | COMPLETE + REMOVED | "out of play": not planned, chased, alerted, scheduled; Backlog default excludes |
| PAUSED | — | open work nobody carries now: in neither set (stays schedulable, keeps alerts); grey bar on the Gantt |

**No transition table**: any state → any state is a legal PATCH. Guards are on transitions, not resting states:
1. **Block reason** — moving *into* BLOCKED (from any other state, every kind) needs a non-blank `blockedReason`
   (≤1000): "A ‹KIND› needs a reason before it can be blocked." (400). Re-sending BLOCKED to a blocked item needs
   none. `blockedReason` is stored only while BLOCKED and **cleared on leaving**; sent alone it corrects the
   standing reason. The reason is also written on the state-change row (kept forever).
2. **Checklist gate** — moving from a non-complete state into **any** complete state is refused while a **SHARED,
   mandatory, unticked** checklist row exists: "Tick the mandatory checklist items first: “A”, “B”." (409). Moves
   between complete states and into REMOVED are not gated; personal rows never gate.
3. A soft-deleted item cannot be edited: "This work item has been deleted. Restore it before editing." (409).
4. Optional optimistic lock (server-side callers only, e.g. Sprint Planning): 409 `StaleWrite` "This item changed
   since you loaded it. Reload it and try again."

Side effects of a state change: a `WorkItemStateChange` row (`from, to, reason, by, at`); `boardRank` cleared (the
card goes to the bottom of its new board column); `remainingMinutes` forced to 0 in a complete state; notifications
(§4.18).

### 4.3 Priority scale and propagation *(from code)*

- Ten levels `P1` (most important) … `P10`, nullable. Ordering is defined once (`priorityRank`: index in the list;
  unset sorts after every value). Display: five tiers of two — P1–2 **Critical**, P3–4 **Urgent**, P5–6 **High**,
  P7–8 **Standard**, P9–10 **Low**; within a tier the odd number is **Impact-led**, the even **Urgency-led**
  ("P4 · Urgent · Urgency-led"). A four-band view for dashboards: P1–2 critical, P3–4 high, P5–6 medium, P7–10 low,
  unset read as P5.
- **Propagation up, never down**: when an item's priority is set on create, **raised** on patch
  (`rank(new) < rank(old)`), or the item is **re-parented** with a priority, every ancestor (nearest-first chain to
  depth 8) whose rank is worse than the new value — including unset — is set to the new value; each raised ancestor
  gets a `priority` field-change row under the same actor. Each link is judged against the change, not against the
  link below (a disagreeing chain is fully fixed). Lowering a child never lowers a parent; the chain left by a
  re-parent keeps what it had.

### 4.4 Risk level *(from code)*

`risk` ∈ HIGH / MEDIUM / LOW / null: a manual rating of uncertainty (Azure-style), never inherited, never derived
from delivery risks. Filter value `none` = unrated. Shown in the Risks section header.

### 4.5 Stage and planning tracks *(from code: planning-tracks)*

- Stages (the planning ladder, independent of state): `ARCHIVE < REQUESTED < DISCOVERY < SPEC_GATHERING <
  FINALIZATION < READY`. There is no stored PLANNED; "Planned" is derived from sprint membership / the tentative tag
  (Module 08).
- Every item has ≥1 **planning track** (born with one named "Planning" at the item's birth stage, with a "created
  at" stage-change row). Tracks: name (1–60 visible chars, unique per item: "A track with that name already
  exists"), owner (employee), stage, `stageChangedAt`, planning window (both or neither; containers only — "Only an
  Epic, Feature or Story has a planning window"; end ≥ start; never bounded by the parent), `pipelineRank`,
  `sortOrder`. Deleting the last track: "An item keeps at least one planning track" (409).
- **Derived stage** `WorkItem.stage = slowest track` = the track stage with the lowest ladder index (so one
  ARCHIVE track archives the item). Recomputed under a row lock on every track create / stage move / delete;
  `stageChangedAt` moves only when the derived value changes. The editor never writes `stage` directly.
- Birth stage: TASK and BUG inherit the parent's stage at creation (no later cascade); EPIC/FEATURE/STORY are
  always born REQUESTED. A track stage move writes a `WorkItemStageChange` (`trackId`, from, to, by) and clears the
  track's `pipelineRank`.

### 4.6 Schedule: instants, modes, order and containment *(from code)*

- Dates are **instants** in "office time" (UTC offset 0). A bare `YYYY-MM-DD` is anchored to **09:00** (start) or
  **18:00** (end); a full ISO instant (offset mandatory) passes through. Pickers are day-granular; an untouched day
  resends the stored instant (so scheduler times survive a rename).
- **Modes**: CUSTOM (stated dates) or PARALLEL (the primary sprint's window, `09:00 first day → 18:00 last day`;
  "A parallel schedule needs a sprint."). `scheduleParallel` stores the choice (null on old rows: inferred from the
  window). Sending any date makes it Custom.
- **Order rule**: `day(end) ≥ day(start)`: "End date must be on or after the start date" (400), checked wherever
  dates are set (item and pin windows).
- **Containment rule** (`validateScheduleWithinAncestors`): over the ancestor chain take the **latest start** S and
  the **earliest end** E among ancestors that have dates (undated ancestors contribute nothing — their bars are
  rolled up from children). For a window (s, e) compute, per edge, the days past the bound: start before S, start
  after E, end after E, end before S (messages "Start date cannot be before “‹ancestor›” starts (YYYY-MM-DD).", "…
  after “‹ancestor›” ends…", "End date cannot be after…", "End date cannot be before…" — the binding ancestor is
  named). **No-worse**: with a previous window, an edge is refused only if it is further out than it already was;
  create and re-parent get no previous window (full rule). Applied only when the save touches a date or re-parents.
  For an item in a sprint, an ancestor that holds a pin in that sprint is bounded by its **slice window there**.
  The refusal is 400 `error: "OutsideParent"`; a person may override with `allowOutsideParent: true` (the confirm
  dialog); unattended clients (Gantt drag, scheduler, MCP) never send it. The scheduler writes dates directly and is
  not bound (Module 10).
- **Rolled window**: an item without its own start or end gets `rolledStartsOn/EndsOn` = min start / max end of its
  live descendants (breadth-first, 4 levels), returned separately and never saved as its own.
- **Date-change audit**: when start or end actually changes, a `WorkItemDateChange` row (previous/new start/end,
  source HUMAN, `reason` ≤1000 trimmed or null, `justified` true/false/null, by, at; `acknowledged*` for
  follow-up). The editor requires a reason when a committed end date moves (later, earlier or cleared) and a
  justified answer when it moves later; a first-ever end date is not a move.

### 4.7 Sprint membership (summary; full rules in Module 06) *(from code + multi-sprint spec)*

- An item has one **primary** sprint (`sprintId`) and zero or more **pins** (`WorkItemSprint`), each with an
  optional own window, an optional **share** of the estimate and a Custom/Parallel flag. Membership = primary ∪
  pins; nothing walks the tree (a Story in a sprint does not bring its tasks). `sprint=none` (Backlog) = no primary,
  pins ignored.
- Invariants: **I1** omitted `extraSprints` preserves, present replaces, `[]` clears (likewise `tagIds`) · **I2**
  the primary is never also a pin (dropped silently) · **I3** promoting a pin to primary removes the pin; the old
  primary is not pinned in its place · **I5** a sprint from another project is refused · **I6** pin shares split
  the estimate: primary share = `max(0, estimate − Σ pin shares)`; over-allocation only warns · **I7** every logged
  minute lands in exactly one slice (the first member sprint, in start-date order, whose window contains the day)
  or in "unattributed" · pins written by an ancestor cascade carry `viaItemId` and are reconciled by the server,
  never by clients.
- **Slice window** per sprint (first match wins): the pin's stored dates (verbatim, never clipped; one end mirrors
  the other) → the item's schedule **clipped** to the sprint window when the item is in ≥2 sprints → the raw
  schedule when it is in one; null when there is no schedule or it misses the sprint.
- Attaching to a new primary stamps `sprintAssignedAt` (an **exception** when later than the sprint start — Module
  08/09) and clears `boardRank`.
- The **tentative tag** `plannedSprintId` (set on the pipeline, Module 08): must be a sprint of the project that has
  not ended ("That sprint has ended. Pick a current or upcoming one."), checked only when it changes; cleared
  automatically by any save that makes the item a member of that sprint; stamped with `plannedSprintAt/ById`.

### 4.8 Effort and progress figures *(from code)*

- `estimateMinutes` (≥0, entered in hours in the editor: `round(hours × 60)`), `remainingMinutes` (= estimate on
  create; 0 whenever the state is complete; otherwise only changes when sent explicitly), `loggedMinutes` = Σ time
  entries on the item.
- `% Complete = min(100, round(logged / estimate × 100))`, blank without an estimate.
- Effort chip in the editor: Σ estimates of non-REMOVED child tasks vs this item's effort; amber "↑ Δ" when the
  children exceed it (or it is unset), blue "↓ Δ" when it exceeds them.

### 4.9 Ordering *(from code)*

- Sibling order: `sortOrder ASC, createdAt ASC` (null sortOrder = never dragged). New and re-parented items get
  `max + 1` in their group. Reorder rewrites the whole sibling group densely 1..n in one statement; refused unless
  target and item are siblings ("An item can only be reordered among its own siblings.", "Target is no longer a
  sibling of this item.", "…relative to itself"). Children ride along.
- `boardRank` (Module 08) is cleared on a state or primary-sprint change.

### 4.10 Checklist *(from code)*

- Row: `scope` SHARED | PERSONAL, `text` (trimmed, 1–500), `mandatory`, dense `sortOrder` per group (shared rows
  of the item; each person's personal rows), `doneAt/doneById` (the tick; untick clears both), `createdById`.
- Read: shared rows + **my** personal rows only — filtered in the query; no admin exception. Write SHARED: project
  member or admin ("You are not on this project.", 403). PERSONAL: only its creator (others get 404). Scope cannot
  change after creation. Reorder before/after within its own group only.
- Gate: §4.2 (shared + mandatory + unticked).

### 4.11 Delivery risks *(from code)*

- A risk is **project-scoped** (`DeliveryRisk`: title ≤255, note, `daysAtRisk` 0–120 or null = unsized,
  `resolvedAt/ById`, `outcome` AVOIDED | LANDED) and linked to items (`DeliveryRiskItem`, many-to-many; the editor
  creates exactly one link) and to addressees (`DeliveryRiskAddressee`, ≤10 active employees: "A risk can only be
  addressed to an active employee.").
- Writes need project membership (or admin). Resolving requires an outcome ("Say whether it was avoided or whether
  it landed."); reopening clears resolution and outcome. Deleting removes links and its notifications.
- Header bound: "N open · up to Xd" where X = Σ sized open risks' days, framed as an upper bound; unsized risks are
  counted but never summed as 0 ("Unsized"). Resolved risks fold under the open ones.
- Newly added addressees (set difference) get a RISK_ADDRESSED notification; removals ring nobody.

### 4.12 Comments and mentions *(from code)*

- Markdown body, 1–20,000 chars; one reply level (a reply to a reply attaches to its root; replying under a deleted
  comment/thread: "That comment was deleted." / "That thread was deleted."). Edit sets `editedAt`. Edit, delete,
  restore: author or admin ("You can only change your own comments.").
- Delete is soft and idempotent; the read omits deleted replies and keeps a deleted root as a tombstone (empty body)
  only while it has a live reply.
- Mentions: tokens `@[Display Name](employee:<id>)`; distinct in first-seen order. On create/edit, only mentions
  **new** to this body notify (active employees, never the actor), with a one-line excerpt (tokens → `@Name`,
  whitespace collapsed, ≤200 chars).
- Description and comment writes are refused when they add an image whose source exists only on the author's
  machine (`blob:`, `file:`, `attachment:`, `cid:` …): "This text holds an image that exists only on the computer
  that pasted it (…), so nobody else could see it. Paste or attach the image itself so it is uploaded." (400).

### 4.13 Attachments *(from code)*

- Bytes on disk under a generated `uuid + safe extension` key; the row keeps original filename, MIME, size,
  uploader, scope (WORK_ITEM | TIME_ENTRY — the editor lists only WORK_ITEM).
- Allowed: `.pdf .png .jpg .jpeg .gif .webp .svg .doc .docx .xls .xlsx .ppt .pptx .txt .csv .md .json .log .zip`,
  or MIME image/*, PDF, Office, zip, text/* ("This file type is not allowed: ‹name›"); ≤25 MB each ("‹name› is
  larger than 25 MB."); ≤10 files per request ("No files were uploaded." when none).
- **Drafts**: uploads before the item exists go to `draft:<id>` and are claimed by the new item; unclaimed drafts
  are swept after 24 h.
- Delete: the uploader, the item's assignee, or an admin ("You can only delete attachments you uploaded, or on items
  assigned to you."). Download sets `X-Content-Type-Options: nosniff` and the original name.

### 4.14 Personal and shared vocabularies *(from code)*

- **Tags** (global, not per project): name 1–60 trimmed, unique case-insensitively ("Tag already exists: ‹name›",
  409), `color` = theme token `chart-1…chart-5` round-robin by creation count; anyone may create; no rename or
  delete in the app. List returns usage counts. An item's tags are replaced wholesale by `tagIds` (unknown id: 400
  "Unknown tag: …"); a `tags` field-change row records before/after names.
- **Expertise** on items (`WorkItemExpertise`): shown in a hidden column; required by the scheduler (AND match,
  Module 10); **no editor control or API writes it** — only legacy data.
- **Stars** (per user, for the Gantt's "Starred only"): starring also stars every ancestor; unstarring also
  unstars every descendant; idempotent; binned items are pruned from the read and come back on restore.
- **Favourites** (Time Log pins, per employee): idempotent set/unset; an admin may edit another person's.
- **Default parents** (per user × project × level EPIC/FEATURE/STORY = the parent a new Feature/Story/Task lands
  under): a project-scoped read **auto-picks and persists** the first open (not closed) item of that kind in tree
  order, filling the three slots as **one chain** (a held Story derives its Feature and Epic; a held Epic narrows the
  pick below it); a stored row is stale and re-picked when its item is gone, moved project/kind, REMOVED, or — for
  an auto-pick only — complete (unless it is the derived ancestor of a held slot). PUT pins an explicit choice
  (re-deriving the levels above, clearing levels below that no longer sit under it); DELETE resets to auto.
- **Saved reasons** (per user, per kind DATE_CHANGE | BLOCKED | SHORT_DAY): seeded once per kind with three
  defaults (date: "Blocked by a dependency", "Waiting on client feedback", "Underestimated the effort"; block:
  "Waiting on a dependency", "Waiting on client input", "Environment or access issue"; short day: "On leave",
  "Pulled into support work", "Worked on another project"); deleting all is a valid state (never re-seeded);
  text ≤200, unique per user+kind case-insensitively ("You already have that saved reason."), max 20 per kind
  ("You can save at most 20 reasons. Delete one to make room."). A chip fills the field; it never submits.

### 4.15 Deletion, restore and purge *(from code)*

- **Soft delete** for everyone (`POST …/delete`). Stamps `deletedAt`, `deletedById`, `deletedRootId` (= the id the
  person deleted). Already deleted: 409 "This work item has already been deleted."
  - **ITEM**: direct live children are lifted to the item's parent (or the root); `deletedChildIds = {ids, from}`
    records exactly who moved.
  - **SUBTREE**: requires `confirmTitle` equal to the title (trimmed): "Type the item's title exactly to delete it
    with everything under it." (400); stamps the item and every live descendant with the same root; descendants
    deleted earlier keep their own root.
- Every list, tree, count, option and membership read excludes `deletedAt` rows; reads by id still resolve (history,
  time-entry titles); the item page opens read-only. Time entries, dependencies, stars and favourites survive.
- **Restore** (admin, roots only — "This item was deleted as part of another item. Restore that one instead."):
  clears the stamps on every row with that root; if the root's parent is itself deleted it comes back as a root
  (`reparentedToRoot`); ITEM mode re-adopts only the lifted children still sitting where they were left.
- **Purge** (admin, only after soft delete: "Delete this work item first — only a deleted item can be permanently
  removed."): cuts children loose (`parentId = null`), deletes dependencies (both directions), expertise, tags, date
  changes, pins (own and those it cascaded via `viaItemId`), attachments (rows, then files), state/field/stage
  changes, planning tracks, comments, checklist (both scopes), favourites, default parents, stars, notifications,
  then the row. It acts on **one row**.

### 4.16 Sheet import *(from code: parse + rules + service)*

**File**: `.xlsx` (the sheet named "Work Items", else the first) or `.csv`; ≤5 MB; the first non-empty row is the
header; headers match case-, space-, `_`- and `-`-insensitively; rich text/formulas/hyperlinks fold to text; a
Date cell stays a date.

**Column contract**:

| Column | Role | Meaning |
|---|---|---|
| `id` | required | sheet-local positive integer; only to resolve `parentId` |
| `workItemType` | required | EPIC, FEATURE, STORY, TASK, BUG (case-insensitive) |
| `title` | required | ≤255 chars |
| `pipeline`, `tags` | ignored | reported as "Ignored columns: … — they have no field in the app." (info) |
| `sprint` | optional | a sprint name in the chosen project; blank = backlog; matched exactly, then case/whitespace-folded (warning) |
| `priority` | optional | P1…P10 |
| `risk` | optional | High/Medium/Low, or "1 - High", "2 - Medium", "3 - Low", "1"/"2"/"3" (number and word must agree) |
| `state` | optional | any of the 12 states; default NEW |
| `blockedReason` | optional | read only when state is BLOCKED |
| `parentId` | optional | the `id` of another row in the sheet (existing items cannot be targeted) |
| `parentTitle` | optional | checked against the parent row; the row wins |
| `assignedTo` | optional | an employee name as the app shows it; matched exactly, then folded and without a trailing `-NNNN` code |
| `effort` | optional | estimate in whole minutes ≥0 |
| `startDate`, `endDate` | optional | `YYYY-MM-DD` (anchored 09:00/18:00), `YYYY-MM-DD HH:MM[:SS[.mmm]]` (verbatim office time), ISO with offset, Excel serial or date cell |

**Issues** (severity · code · fallback):

| Severity | Codes |
|---|---|
| error (blocks the whole import) | MISSING_COLUMN, EMPTY_SHEET, INVALID_ID, DUPLICATE_ID (the first row keeps it), INVALID_KIND, EMPTY_TITLE, TITLE_TOO_LONG, PARENT_NOT_FOUND, EPIC_HAS_PARENT, PARENT_KIND_MISMATCH (with a hint naming the fix, e.g. "Add a STORY row under …"), PARENT_CYCLE, INVALID_STATE, INVALID_PRIORITY, INVALID_RISK, INVALID_EFFORT, INVALID_DATE, DATE_ORDER, SPRINT_NOT_FOUND (hint "Create sprint “…” in this project, then validate again.") |
| warning (imports with a stated fallback) | SPRINT_LOOSE_MATCH, ASSIGNEE_LOOSE_MATCH, ASSIGNEE_NOT_MEMBER ("they will be added" / "assigned anyway"), ASSIGNEE_INACTIVE and ASSIGNEE_NOT_FOUND (imported unassigned), BLOCKED_NO_REASON (placeholder "Imported as blocked — no reason in file"), STATE_REMOVED, PARENT_TITLE_MISMATCH, OUTSIDE_PARENT_WINDOW (sheet-local chain, full rule), DUPLICATE_TITLE_IN_PROJECT (same kind + folded title exists, `#n`), DUPLICATE_TITLE_IN_FILE |
| info | IGNORED_COLUMNS |

Row status = worst severity. `canExecute = errors = 0 and rows > 0`; `willCreate` = all rows or none.
**Dry run** returns the plan and writes nothing. **Execute** re-plans the same file and, if errors remain, answers
409 "The sheet still has errors to fix — nothing was imported." with the report; otherwise one interactive
transaction (timeout 120 s) creates rows **stage by stage** (Epics → Features → Stories → Tasks → Bugs, sheet order
within a stage), each appended to its sibling group, with a "created as" state row (block reason included), a
`sprint` field-change row when a sprint is set, and the default planning track; adds missing assignees as project
members when the option is on; writes a `WorkItemImport` batch (file, row count, created count, created ids in
order, warning count, by). Remaining = estimate, or 0 in a complete state.
**Revert** (once: "This import has already been reverted."): refuses while live items not from the import sit under
imported ones ("Items added since sit under imported ones — move them first: “…”" — up to 5 titles); otherwise
soft-deletes the still-live imported rows grouped under their top-most imported ancestor as deletion roots (so the
bin shows one row per imported root), skips rows already deleted by hand, stamps `revertedAt/ById`.

### 4.17 Audit tables and the history feed *(from code)*

| Table | Written when | Content |
|---|---|---|
| `WorkItemStateChange` | create ("created as", `from = null`), every state change, import | from, to, reason (block only), by, at |
| `WorkItemStageChange` | track create, track stage move, item create | track, from, to, by, at |
| `WorkItemFieldChange` | create (sprint, extraSprints only), patch per changed field, priority raise on each ancestor | field ∈ title, description (no text copy), assignee, priority, risk, sprint, extraSprints (stated pins only), parent, estimate, tags, scheduleMode; from/to as display snapshots (`{id,name}`, `{id,title,kind}`) |
| `WorkItemDateChange` | a date actually moved (HUMAN); scheduler runs are one `ScheduleRun` row instead | previous/new start/end, reason, justified, ack |
| `SprintChange`, `ScheduleRun` | Modules 06 / 10 | — |

`GET …/history` merges state and stage rows into `entries` (synthesising a "created" entry for each ladder when an
item predates the tables, flagged `synthesised`) and field + HUMAN date rows into `changes`, all oldest first. The
admin **Sprint log** (Module 06) is a read model over `sprint`/`extraSprints` field-change rows (attach/detach set
differences).

### 4.18 Notifications emitted *(from code; delivery in Module 13)*

Written after the change lands and never failing the write:

| Kind | Trigger | Recipient |
|---|---|---|
| EPIC_BLOCKED | an Epic moves into BLOCKED | the escalation address (an active user configured by `EPIC_BLOCK_NOTIFY_EMAIL`) |
| CHILD_BLOCKED | a non-Epic moves into BLOCKED | the **direct parent's assignee** (none if no parent or unassigned); carries the block reason |
| CHILD_DATE_PUSHED | the end moved later (both old and new non-null) and not a block | the direct parent's assignee; carries reason, previous and new end |
| RISK_ADDRESSED | addressees added to a risk | each new addressee; reason = risk title |
| COMMENT_MENTION | new mentions in a comment | each active mentioned employee except the actor; excerpt |

One patch yields at most one child notification (block wins). Self-notification is not suppressed.

### 4.19 List filtering semantics *(from code)*

- AND across axes, OR within an axis (server `where()` and client `filterMatches` agree).
- Attention: **blocked** = state BLOCKED; **overdue** = open (not closed) and `day(endsOn) < today`; **due soon**
  = open and `today ≤ day(endsOn) < today + 4 days`. Items with no end never match overdue/due soon.
- Priority and risk carry a `none` value for null. Sprint membership = primary or pin; Backlog = no primary.
- Sprint-narrowed rows (exactly one sprint filtered) show that sprint's slice window, share and logged time.

### 4.20 Permission matrix (reference)

| Action | EMPLOYEE | ADMIN |
|---|---|---|
| Read any item, list, history, comments, checklist (shared), risks | ✓ | ✓ |
| Create / edit / re-parent / reorder / soft-delete any item | ✓ | ✓ |
| Shared checklist write, risk write | project member | ✓ |
| Edit/delete/restore a comment | own | any |
| Delete an attachment | own upload or assigned item | any |
| Bin, restore, purge, import, sprint log | — | ✓ |

---

## 5. Data touched

| Model | Fields read/written here |
|---|---|
| `WorkItem` | id, number (auto-increment, quoted as `#412`), projectId, sprintId, parentId, kind, title (≤255), description (markdown, medium text), state, blockedReason, priority, risk, stage, stageChangedAt, sprintAssignedAt, plannedSprintId/At/ById, assigneeId, estimateMinutes, remainingMinutes, scheduledStart/End, scheduleParallel, ledgerFrom, sortOrder, boardRank, createdById, updatedById, createdAt, updatedAt, deletedAt, deletedById, deletedRootId, deletedChildIds |
| `WorkItemSprint` | pins: workItemId, sprintId, scheduledStart/End, estimateMinutes, parallel, viaItemId, createdAt |
| `WorkItemDependency` | workItemId, dependsOnId (read-only here; shown as "Depends On") |
| `PlanningTrack` | name, ownerId, stage, stageChangedAt, planningStart/End, pipelineRank, sortOrder |
| `WorkItemStateChange`, `WorkItemStageChange`, `WorkItemFieldChange`, `WorkItemDateChange` | audit (§4.17) |
| `WorkItemComment` | body, parentId, editedAt, deletedAt/ById, authorId |
| `WorkItemChecklistItem` | scope, text, mandatory, sortOrder, createdById, doneById, doneAt |
| `DeliveryRisk`, `DeliveryRiskItem`, `DeliveryRiskAddressee` | §4.11 |
| `WorkItemAttachment` | scope, originalFilename, storageKey, mimeType, fileSizeBytes, uploadedById |
| `Tag`, `WorkItemTag` | name, color; links |
| `Expertise`, `WorkItemExpertise` | read |
| `WorkItemStar`, `WorkItemFavorite`, `WorkItemDefaultParent`, `DateChangeReasonPreset`, `DateChangeReasonPresetSeed` | personal state |
| `WorkItemDayEntry` | progress ledger (daily-progress feature) |
| `WorkItemImport` | import batches |
| `Notification` | §4.18 |
| Read from other modules | `Project`, `ProjectMember` (membership checks, import adds members), `Sprint`, `Employee`, `User`, `TimeEntry` (logged minutes, slices) |

---

## 6. Pain points in the reference app

1. **No lifecycle**: any state → any state (e.g. NEW → RELEASED in one PATCH). Only two transition guards exist;
   QA and release steps can be skipped silently *(from code)*.
2. **Removed vs deleted** are two different "gone" concepts (REMOVED state vs soft delete) with no explanation in
   the UI; REMOVED items stay in trees and some counts *(from code)*.
3. **No bulk actions** in either list view: changing the sprint, state or assignee of twenty rows is twenty dialogs
   *(from code)*.
4. **Purge acts on one row**: purging a subtree root leaves its deleted members with a root id that no longer
   exists — they disappear from the bin and can never be restored *(inferred from code)*.
5. **The bin is admin-only** and there is no undo after a delete, although anyone may delete anything — a
   mis-delete needs an admin *(from code)*.
6. **Remaining effort** is set from the estimate at creation and then never follows the estimate; it only changes
   when sent explicitly or zeroed by a complete state *(from code)*.
7. **Dependencies and item expertise have no writer**: the Depends On column and the scheduler's skill match read
   data that only the legacy migration produced *(from code)*.
8. **Tags cannot be renamed, merged or deleted**; colours repeat after five *(from code)*.
9. **Import gaps**: parents must be in the same sheet (cannot target existing items); the `tags` column is ignored
   though tags exist; Task/Bug rows do not inherit the parent's stage, `sprintAssignedAt` is not stamped, and
   priorities do not propagate as they do on create *(from code)*.
10. **Preferences live in the browser** (`localStorage`): a new machine loses every saved filter and column set
    *(from code)*.
11. **Every list loads the whole dataset** and filters in memory (fast after load, heavy first paint on large
    tenants; hundreds of legacy parentless roots make the collapsed tree long) *(from code comments)*.
12. **Editor density**: the rail holds ~14 fields plus three collapsible sections, the save model is mixed (fields
    need Save; checklist, risks, progress, tracks, attachments, comments save at once) *(from design docs)*.
13. **Containment no-worse rule** lets hundreds of migrated children keep sitting outside their parents, and the
    scheduler can create new violations; nothing surfaces them as a list *(from code comments)*.
14. Sort order of never-dragged siblings depends on the database's null ordering (comments disagree on first vs
    last) *(from code)*.
15. Risks are project-scoped in the model but can only be created from one item; no register screen *(from code)*.

---

## 7. TIDEMARK

### 7.1 What changes

- **Look**: the calm pro workspace — off-white canvas, white cards and table surfaces with hairlines, ink text, one
  indigo accent (primary buttons, focus ring, selected filter chips, drop indicator, the active tab underline).
  State colour only as a 6 px dot + label pill; kind colour only on the kind icon; priority as `P4` with a quiet
  tier word.
- **Navigation** (slim dark sidebar): *My work* → **My items**; *Plan* → **Work items**, **Backlog**; *Admin* →
  **Import work items** (under Imports), **Deleted items**. The editor is reachable from everywhere.
- **Explicit lifecycle** (§7.2) enforced on the server; the Status picker lists only allowed targets.
- **Removed is "Cancelled"**: REMOVED stays the stored state but is shown as **Cancelled**, set from the editor's ⋯
  menu ("Cancel item…", reason required) — never a board column — and is distinct from **Delete** (soft delete to
  the bin). Cancelled items hide from lists by default (a "Show cancelled" toggle).
- **Bulk edit** in both views: row checkboxes (shift-range), a selection bar: State (allowed targets only), Assignee,
  Priority, Sprint (primary), Add/remove tags, Delete. Each item is still validated individually; the bar reports
  "18 updated · 2 refused" with reasons.
- **Undo delete**: a 10 s "Undo" toast for the deleter (restores the root). The bin stays admin-only for older
  deletions; **purge removes the whole deletion set** (root and members), fixing pain point 4. Bin gets a project
  filter and search.
- **Remaining follows the estimate** while untouched by hand (`remaining = estimate − logged`, floored at 0, until
  someone sets it explicitly; 0 in complete states).
- **Dependencies editable** in the editor (Planning section: "Blocked by" / "Blocks", same project, no cycles,
  finish-to-start), feeding the Gantt arrows and the "why is X late" chain (Module 10). **Expertise editable** on
  Tasks/Bugs (multi-select of active expertise), feeding the scheduler.
- **Tags admin**: rename, merge, delete (with usage counts); colour picked from the token palette.
- **Saved views per user on the server** (filters, view, columns, widths, sort), plus named views ("My open bugs"),
  shareable by link.
- **Server-side paging/search for the table view** on large tenants; the tree keeps loading per project scope
  (project filter required above a size threshold).
- **Editor**: keep one view for dialog and page, explicit Save for fields (owner decision in the reference) but one
  clear rule printed in the save bar ("Checklist, comments and files save as you go"). Rail grouped into
  **Properties** (Status, Assignee, Priority, Risk level, Tags) and **Planning** (Sprint, Also in, Parent ladder,
  Schedule, Dependencies, Expertise, Tracks), sections below as collapsible cards with summaries in their headers.
  Breadcrumb path in the header; ⌘K palette can open any item by `#number`.
- **Containment report**: a "Outside parent window" attention filter value lists items violating §4.6 so leads can
  fix them; the confirm dialog stays.
- **Import**: downloadable template (xlsx with the contract and lists), the `tags` column is honoured (unknown tags
  created on commit, listed as info), `parentId` may also be `#number` of an existing item in the project, Task/Bug
  rows inherit the parent's stage, imported sprint rows stamp `sprintAssignedAt`, priorities propagate after the
  commit.

### 7.2 Lifecycle (shared with Module 08)

Main path `NEW → ACTIVE → READY_FOR_QA → QA_IN_PROGRESS → READY_TO_MERGE → DONE → READY_FOR_RELEASE → RELEASED`;
off-path `BLOCKED`, `PAUSED`, `REOPENED`, `REMOVED` (Cancelled).

| From | Allowed targets | Guard (`pre`) |
|---|---|---|
| NEW | ACTIVE, BLOCKED, PAUSED, REMOVED | BLOCKED: reason; REMOVED: reason |
| ACTIVE | READY_FOR_QA, BLOCKED, PAUSED, REMOVED | as above |
| READY_FOR_QA | QA_IN_PROGRESS, ACTIVE (sent back), BLOCKED | — |
| QA_IN_PROGRESS | READY_TO_MERGE, REOPENED, BLOCKED | — |
| READY_TO_MERGE | DONE, REOPENED | DONE: no open shared mandatory checklist rows |
| DONE | READY_FOR_RELEASE, REOPENED | — |
| READY_FOR_RELEASE | RELEASED, REOPENED | — |
| REOPENED | ACTIVE | — |
| BLOCKED / PAUSED | the stored `resumeState`, or ACTIVE | leaving BLOCKED clears `blockedReason` |
| REMOVED (Cancelled) | NEW ("Reinstate", admin/lead) | — |

Containers (Epic/Feature/Story) may also be closed with **DONE directly from ACTIVE** when every child is complete or
cancelled (the QA steps belong to leaves). Every transition writes the state-change row; side effects (§4.2) are
unchanged.

### 7.3 Kit elements per screen

| Screen part | Element / block | Gap ids (elements.md) |
|---|---|---|
| List shell | `pageHeader` (New item + `C` chip), `tabs` (Tree / Table), layout `wide` | — |
| Toolbar | `searchBar` compact + `filters` with active chips (project, sprint, kind, state, attention, priority, risk, assignee, tags), saved views menu | **B10**, **B8**, D16 |
| Tree view | **`treeView`**: virtualised rows, drag **re-parent** (middle band) and **reorder** (edge bands) with kind rules and a cycle check, resizable saved column widths, column chooser, "+ Task / + Story" pills, dimmed context rows | **C2** (P0, L) |
| Table view | `dataTable` with sticky header + frozen first columns, resizable columns, column picker, row selection | **B4** |
| Bulk selection | `bulkBar` | **C13** |
| Row actions | `rowActionMenu`, `toast` (reveal / hidden-by-filter with Open) | **C21** |
| Sprint-share chip, priority tier, state pill | `status` | — |
| Editor frame | stacked record `dialog` (replace content on parent/child hop, Back, dirty guard) and the page with `breadcrumbs` | **B11**, **C27** |
| Editor two-column body | `splitPane` (document | rail) | **C19** |
| Description | `richTextEditor` (markdown, images as staged uploads, @mentions) + `prose` for read-only | **C7**, **C26**, D6 |
| Rail pickers | `combobox` grouped (Assign to me pinned, sprints Current/Upcoming/Past folded, parent Your default/Open/Done), tags with create-on-type | **B5** |
| Reason fields | `field` auto-grow + reason chips (`combobox` tags variant) | **B12**, B5 |
| Effort input | `field` hours:minutes duration | **B12** |
| Also in (pins) | `editableList` of sprint tiles | **C14** |
| Checklist | `editableList` (scope switch, required toggle, reorder) | **C14** |
| Risks, Sub-items, Progress sections | `accordion` with summary in the header ("1 open · up to 3d", "4 of 7 done") + `meter` | **B7** |
| Progress ledger | `ledgerGrid` (single-item mode) | **C6** |
| Activity | `thread` comments variant (replies, edit/delete/restore tombstones, @mentions, ⌘↵, live) + `timeline` of field events | **B6**, **C15**, D7, D9 |
| Attachments | `fileUpload` staged drafts | **C9**, D11 |
| Outside-parent / discard / delete / purge confirms | `dialog` (typed-title confirm variant) | B11 |
| Create hotkey, ⌘K open by number | `commandPalette` + `hotkeys` | **C20** |
| Bin | `dataTable` grouped & foldable rows (root → members), `emptyState` | **B4**, D5 |
| Import | `importWizard` (target → file → dry run review with creation-order strip and error rows → commit → revert) + `dataTable` of recent imports | **C11**, D12 |

**Compiler / runtime gaps that apply**: **D3** (explicit lifecycle with `pre` guards; the checklist guard needs an
aggregate `notExists` over child rows), **D4** (tree capability: kind ladder, cycle-safe re-parent, reorder within
siblings, containment, priority propagation, rolled windows, subtree delete), **D5** (soft delete with ITEM /
SUBTREE modes, bin, restore, purge), **D6** (markdown field), **D7** (field-level audit feed), **D9** (live item
updates), **D11** (uploads), **D12** (xlsx import with dry run and revert), **D16** (per-user saved views), **D1**
(computed figures: logged minutes, % complete, sprint slices, rolled windows, effort chip, risk bound).

### 7.4 Generator fallback (what the manifest can express today)

- **Lists**: three views over `WorkItem` (`/work-items`, `/backlog` with `sprint = null` and kind ∈ Story/Task/Bug,
  `/my-items` with `assignee = $me`), each a `dataTable` with `filters` from URL `query` (project, sprint, kind,
  state, priority, assignee) and a kind column; the tree is an indented `dataTable` sorted by parent (C2 fallback),
  no drag. "Move under…" and "Move up/down" are row actions calling procedures `reparentItem` (a `find` of the new
  parent + `assert` of the kind ladder and same project; no cycle check — admin-only until D4) and `swapOrder`.
- **Editor**: a record page per item: `facts` rail + `workflowActions` for the lifecycle transitions (BLOCKED and
  REMOVED transitions carry a dialog form for the reason; DONE's `pre` asserts no open shared mandatory checklist
  row); edit form with plain fields (description as text shown `whitespace-pre-line`); `related` blocks for
  sub-items, checklist (crud on `ChecklistItem`), risks (crud on `Risk`), comments (`thread`, posts only), pins
  (crud on `WorkItemSprint`); attachments as URL fields; history = the workflow `timeline` (state changes only).
  Date-change reason/justified as fields required by the `updateDates` procedure when the end changes.
- **Delete**: a `deleteItem` procedure stamping `deletedAt/deletedById/deletedRootId` and lifting children to the
  grandparent (ITEM mode only); every source filters `deletedAt = null`; the bin is a table filtered
  `deletedAt != null` with a `restoreItem` procedure (clears the stamps on rows with that root) and an admin-only
  hard delete.
- **Priority propagation / containment / stage derivation**: not expressible without D4/D1; documented as manual
  rules (the stage is edited on the track, and the item's stage is recomputed by a `syncStage` procedure called
  after each track move).
- **Import**: none until C11/D12; seed scenarios create the demo tree.

### 7.5 Open questions

1. Should editing stay open to every signed-in user (reference rule), or be limited to project members + admins,
   with non-members read-only? (Module 06 membership already gates checklist and risks.)
2. Keep explicit Save in the editor, or move the rail to per-field autosave (Linear-style) and keep Save only for
   title/description?
3. Should Cancelled (REMOVED) items count in velocity/burndown as "removed scope" (Module 10's report) or disappear?
4. May containers skip the QA states (ACTIVE → DONE) as proposed, or must every kind walk the full path?
5. Should the bin be visible to the person who deleted an item (their own deletions) and to project leads, not only
   admins?
6. Is the no-worse containment rule still wanted once a cleanup report exists, or should TIDEMARK enforce the full
   rule on every date save?
7. Should risks get their own register screen (project-level), given the model is already project-scoped?
