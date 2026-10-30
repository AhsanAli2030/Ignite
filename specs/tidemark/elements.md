# TIDEMARK — UI elements: what the kit has, what it lacks

This file inventories every UI pattern in the reference app (a work-management + attendance product), from its front-end
code and from the look-only exploration, and maps each to the CodeCraft kit (34 elements, ELEMENTS.md, and the kit
blocks in FORMAT.md §4.4).

| Section | What it lists |
|---|---|
| **A** | Reused as they are |
| **B** | Variants of existing elements |
| **C** | New elements |
| **D** | Compiler / runtime gaps |

**Evidence.** *(from code)* names the reference component that is the best model to build from. Paths are relative to
the reference app's `apps/web/src/components/`. **↔ SOLACE / ↔ MERIDIAN** marks a proposal already made in
`specs/solace/elements.md` or `specs/meridian/elements.md`: build it once, and this app adds requirements to it.

Every element follows [[reusable-elements-professional]]:
- a simple tier (1–3 lines of JSON) and a professional tier;
- every state;
- the WAI-ARIA pattern and keyboard map;
- `t()` keys;
- tokens only.

## Summary

**P0** is needed by a core flow (work items, time, attendance). **S/M/L/XL** is the size.

| # | Element | Kind | Priority · size | TIDEMARK uses it on | Fallback in the manifest today |
|---|---|---|---|---|---|
| C1 | `kanban` | proposed ↔ SOLACE | P0 · L | Board (states), Pipeline (stages), Sprint planning | Columns of `each` filtered by state, with transition buttons on each card |
| C2 | `treeView` | proposed ↔ SOLACE | P0 · L | Work items tree, backlog, daily progress, drawers | Indented `dataTable` sorted by parent, with a kind column |
| C3 | `gantt` | **brand new** | P0 · XL | Gantt / roadmap, Ask panels | Dated `dataTable` + `calendar` range |
| C4 | `heatmap` (matrix) | **brand new** | P0 · M | Presence matrix, pressure by person × priority, coverage | Markup grid of `each` rows with tinted cells |
| C5 | `capacityLanes` | **brand new** | P1 · M | Sprint planning, workload | A `meter` per person |
| C6 | `ledgerGrid` | **brand new** | P0 · L | Daily progress (per-day editable cells with a required reason) | One form per item and day (`recordDay` procedure) |
| C7 | `richTextEditor` | **brand new** | P0 · L | Work-item description, comments | Plain `field` text area (markdown typed by hand) |
| C8 | `notificationCenter` | proposed ↔ SOLACE | P0 · M | Bell panel: categories, day groups, detail pane, digests | Kit `notifications` block on an inbox page |
| C9 | `fileUpload` | proposed ↔ SOLACE | P1 · M | Attachments (staged drafts), employee photo | URL fields |
| C10 | `assistantThread` + `answerPane` | **brand new** | P1 · XL | Ask: streaming chat, tool-call lines, composed panels | `thread` over a Conversation's messages; no model (D10) |
| C11 | `importWizard` | proposed ↔ SOLACE | P1 · L | Work-item xlsx import: dry run, review, commit, revert | — (a manual-entry CRUD page) |
| C12 | `periodPicker` | proposed ↔ SOLACE | P0 · M | Month stepper / range on every attendance page | Typed `query` dates + links |
| C13 | `bulkBar` | proposed ↔ SOLACE | P1 · S | Sprint planning, work items | Per-row buttons |
| C14 | `editableList` / `repeater` | proposed ↔ SOLACE / MERIDIAN | P1 · M | Checklist, time-entry composer, risks | `crud` dialogs |
| C15 | `timeline` | proposed ↔ SOLACE / MERIDIAN | P1 · M | Activity feed, sprint history, month rail | Kit `timeline` block (workflow history only) |
| C16 | `resourceScheduler` | proposed ↔ SOLACE | P2 · L | Sprint timeline / month views on Projects | `dataTable` of sprints |
| C17 | `kpiCard` / `statGrid` | proposed ↔ SOLACE / MERIDIAN | P1 · M | Every dashboard tile (sparkline, coverage line, count-up) | Kit `kpi` block |
| C18 | `barList` (+ `signed`) | proposed ↔ SOLACE (+ new variant) | P1 · S | Ranked people, surplus vs deficit | `meter` rows |
| C19 | `splitPane` | proposed ↔ SOLACE | P2 · M | Ask layout, item editor divider, home rail | CSS grid |
| C20 | `commandPalette` + `hotkeys` | proposed ↔ SOLACE (+ new binding) | P1 · M | `C` = create item, ⌘K = jump | — |
| C21 | `rowActionMenu` / `menu` / `hoverCard` / `toast` | proposed ↔ SOLACE | P1 · S each | Row actions, card context menu, person hover, results | Buttons, kit toasts |
| C22 | `transferList` | **brand new** | P2 · M | Project team picker (roster ⇄ team, save at the end) | `crud` on ProjectMember |
| C23 | `dependencyChain` | **brand new** | P2 · M | "Why is X late": the chain of blockers | `related` list of dependencies |
| C24 | `secretReveal` | **brand new** | P2 · S | API tokens and device tokens shown once, with copy | — (D14) |
| C25 | `lockScreen` | **brand new** | P2 · S | Attendance lock: full-page notice with the missing days | `emptyState` banner |
| C26 | `prose` | proposed ↔ MERIDIAN | P1 · M | Read-only markdown (descriptions, comments) | `whitespace-pre-line` text |
| C27 | `breadcrumbs` | proposed ↔ MERIDIAN | P2 · S | Item page parents path | `pageHeader.back` |
| C28 | `spreadsheetGrid` | proposed ↔ SOLACE | P2 · L | Bulk attendance entry | `crud` |
| C29 | `threadList` | proposed ↔ SOLACE | P2 · S | Ask history rail | `dataTable` |
| B1–B12 | variants (below) | variant | — | — | — |

---

## A. Reused as they are

| Element / block | Where |
|---|---|
| `siteHeader`, `pageHeader`, `emptyState`, `status`, `card`, `facts`, `avatar` / `avatars` | Shell, every page, people, items |
| `dataTable`, `pagination`, `filters`, `tabs`, `dialog`, `field`, `combobox`, `toggle` (star / favourite) | Every list |
| `meter` | Progress, coverage, capacity |
| `countdown` | Days left in a sprint, overdue |
| `chart` | Worked hours by day, logged by month |
| `steps` | Item lifecycle path |
| `calendar` | Pick a date, sprint range |
| `thread` | Comments (fallback for C7) and Ask |
| Blocks: `crud`, `table`, `queue`, `record`, `related`, `workflowActions`, `timeline`, `progress`, `kpi`, `chart`, `stats`, `notifications`, `diagram`, `staffUsers` | Console pages |

---

## B. Variants of existing elements

| # | Element | Variant | Reference *(from code)* | Fallback |
|---|---|---|---|---|
| B1 | `chart` | multi-series and legend; **stacked** columns (office vs home); **compare** series dashed (worked vs required); **scatter** (estimate accuracy); **diverging** flow (arrivals above zero, departures below); highlighted peak | `charts/*`, `ask/charts/*` | One series per chart |
| B2 | `meter` | **semicircle** gauge, **ticked** gauge, **splits** (a 100% bar by part, e.g. office / home / break) | `charts/Gauge`, `RadialGauge`, `SplitBar`, `claude-code/AttributionMeter` | Bar meter |
| B3 | `calendar` | **day strip** (14 tinted day cards by coverage, with paging); host-mode **markers** (working / holiday / expected hours per day, edited in place); look-back **presets** ending today | `time-log/DayStrip`, `attendance/CalendarContent`, `claude-code/RangePicker` | Month grid + facts |
| B4 | `dataTable` | **sticky** header + first column; **totals** row; **grouped & foldable** groups with select-all and counts; **inline chip editors** per cell (estimate, owner, priority, dates); **sunk rows** below a divider; resizable columns + a **column picker** | `workload/WorkloadGrid`, `sprint-planning/WorkList`, `RowChips`, `work-items/columns.tsx` | Plain table |
| B5 | `combobox` / `multiple` | **tags with create-on-type**; **grouped pickers** with pinned rows ("Assign to me", current sprint marked, past folded); faceted multi-select with a summary trigger | `form/TagsField`, `form/RailPickers`, `ui/multi-select` | `select` fields |
| B6 | `thread` | **comments**: replies one level deep, edit / delete / restore (tombstones), **@mentions** at the caret, ⌘↵ to send, **live** updates (SSE), field-change events interleaved | `form/ActivitySection`, `activity/*` | `thread` with posts only |
| B7 | `accordion` | **summary in the header** when closed ("4 of 7 done", "1 open · up to 3d") | `form/Section` | Plain accordion |
| B8 | `filters` | **active chips** with remove; relation kinds (projects, sprints, people); saved per user | `sprint-planning/FilterChips`, `lib/view-prefs` | `filters` dialog |
| B9 | `siteHeader` | **console sidebar** with module switching and grouped sections, collapsing to an icon rail, with count badges | `app-sidebar.tsx` | Kit console layout + `menus` |
| B10 | `searchBar` | **compact inline** search that expands on focus | `common/InlineSearch` | `input` |
| B11 | `dialog` | **stacked record dialog**: moving to a parent or child replaces the content, with back; an unsaved-changes guard | `WorkItemFormDialog` | One dialog per record |
| B12 | `field` | **auto-grow** long text with an Expand control; **hours:minutes** duration input that commits on blur | `form/LongTextInput`, `time-log/TaskLogPanel` | Text area; int minutes |

---

## C. New elements: detail for the brand-new ones

### C3 `gantt` · P0 · XL · brand new
Work-item tree on the left, timeline on the right, in one scroll body.
- **Simple:**
  ```json
  {"el":"gantt","source":{"entity":"WorkItem"},"parent":"parent","start":"startsOn","end":"endsOn","label":"{$i.title}"}
  ```
- **Pro:**
  - **Bars and rows:**
    - kinds with icons and weighted rails;
    - collapsed and expanded levels (`depth`);
    - container bars rolled up from their children;
    - progress fill;
    - state colour or priority colour (`barColor`).
  - **Dependency arrows**, finish-to-start, with reverse links on hover.
  - **Markers:**
    - a **today** line and range bands (sprints);
    - **milestones** per stage;
    - **planning-track** bars with target window and lateness;
    - **contribution slices**, the days a focused person logged.
  - **Editing:** drag to move or resize (role-gated, writes start and end through a procedure); a refusal snaps back with its reason.
  - **Focus:** click a person, row or bar to light that subtree and dim the rest.
  - **Axis:** zoom presets, camera easing, compress non-working days.
  - **Columns** beside the tree (assignee, dates, state, times blocked, times extended).
  - **Search** with a match count.
  - The **resources strip** (`utilizationStrip`) on the same axis: per-day planned load columns with a logged-time rule and red over 100%.
- **A11y:**
  - the tree is a `treegrid`, and the bars are buttons named "title, start – end";
  - arrow keys move between rows;
  - Enter opens; Alt+←/→ nudges a day when editable.
- **Reference:** `gantt/GanttChart.tsx` (3.6k lines, no library), `UtilizationStrip.tsx`, `use-camera.ts`.
- **Fits:** ATLAS trips, FOUNDRY projects, any roadmap.

### C4 `heatmap` (matrix) · P0 · M · brand new
Rows × columns of tinted cells with three distinct states: no data, zero, and a value.
- **Simple:** `{"el":"heatmap","rows":"$people","cols":"$days","value":"…"}`
- **Pro:**
  - **categorical** tones (present, leave, half leave, absent, off, holiday) or a **ramp** (0–100%, "over");
  - sticky row and column headers;
  - a window stepper;
  - inline search;
  - a legend popover;
  - a cell click opens a detail dialog;
  - cross-tab mode (any two fields, counts);
  - "show all".
- **A11y:** a `grid`; each cell's name is "person, day: state, hours".
- **Reference:** `pulse/PresenceMatrix.tsx`, `pulse-cards.tsx` (PressureHeatmapCard), `ask/charts/Heatmap.tsx`, `backlog/backlog-views.tsx` (CompareView).
- **Fits:** VOLT attendance, any people × time grid.

### C5 `capacityLanes` · P1 · M · brand new
One lane per person: committed hours as the track, filled by project segments (a colour per project), with **over-capacity stripes**.
- **Extras:**
  - team totals ("committed, free to assign");
  - a scope switch (this project / all);
  - a folded summary;
  - committed hours edited in place (Enter saves, Escape reverts), with "reset to available".
- **Reference:** `sprint-planning/CapacityLanes.tsx`, `ProjectBar.tsx`, `LanePerson.tsx`, `PersonSheet.tsx`.

### C6 `ledgerGrid` · P0 · L · brand new
A tree of items × day columns. Each day cell has one-click values (0, ½, 1, +), a ghost state for an unrecorded day, and a **required reason** below a threshold, saved only once given.
- **Reason input:** its own column for a one-day view, or a popover for a range.
- **Evidence:** what was logged that day, beside the cell.
- **Bulk:** "Confirm today (N)" writes the suggested values.
- **Reference:** `progress/DailyProgressContent.tsx`, `DayCell.tsx`, `ReasonCell.tsx`.

### C7 `richTextEditor` · P0 · L · brand new
WYSIWYG with no toolbar: markdown shortcuts as you type, a bubble menu on selection, and links.
- **Images:** pasted or dropped images become pending attachments, then uploaded (works with `fileUpload` staged mode); they can be resized and aligned.
- **@mentions** from a source.
- **Stored as markdown.** Paired with `prose` (C26) for display.
- **Reference:** `work-items/form/MarkdownEditor.tsx` (TipTap 3, turndown), `ResizableImage.tsx`.
- **Needs** a markdown field type (D6).

### C10 `assistantThread` + `answerPane` · P1 · XL · brand new
- **Thread:**
  - landing composer with starter questions;
  - streaming markdown replies;
  - **tool-call lines** that fill in field by field;
  - Stop;
  - scroll-to-bottom;
  - history synced to the URL.
- **Answer pane:** a composed layout the model plans (placeholders first), then fills slot by slot, from a registry of panels (tables, tiles, Gantt, heatmap, dependency chain, …). Step dots page between panes.
- **Reference:** `assistant/*` (assistant-ui), `ask/PaneRenderer.tsx`, `ask/registry.ts`, 20 panels in `ask/panels/`.
- **Needs** an AI provider capability (D10).

### C22 `transferList` · P2 · M · brand new
Two panes: the roster (cards with skills, project count and open work, plus search) and the team being built. Nothing is saved until Save. Keyboard: Space toggles, ⇄ moves. Reference: `projects/ProjectTeamDialog.tsx`.

### C23 `dependencyChain` · P2 · M · brand new
The chain of causes behind a late item: predecessors drawn left to right, each with its slip, with the one to act on emphasised. Reference: `ask/panels/DependencyChainPanel`.

### C24 `secretReveal` · P2 · S · brand new
A one-time secret shown once in a config block (`claude mcp add …`, a Cursor JSON snippet), with Copy and "I've saved it". Reference: `settings/ApiTokensCard.tsx`, `claude-code/TokenCallout`.

### C25 `lockScreen` · P2 · S · brand new
A full-page blocking notice with a message template (`{days}`), the missing days listed, and links to fix them. It appears when the API answers 423, and writes are disabled per day. Reference: `lock/LockedScreen`, `WriteLockGate`.

### C20 `commandPalette` + `hotkeys` · P1 · M · ↔ SOLACE `commandPalette` (+ new `hotkeys`)
- **Hotkeys:** an app-wide map of single-key shortcuts (`C` = create item; `G then B` = board). They are ignored while typing, with a modifier key, during IME composition, or over a dialog or menu. A "?" sheet lists them.
- **Reference:** `work-items/CreateItemHotkey.tsx`. The reference app has **no ⌘K palette**; TIDEMARK proposes one.

**The other proposed elements** (C1, C2, C8, C9, C11–C21, C26–C29) follow their SOLACE / MERIDIAN entries. This app adds:

| Element | What this app adds |
|---|---|
| `kanban` | hierarchy **levels** (Epics / Features / Stories / Tasks); **manual order** into gaps; **drops that ask for input** (Blocked → reason, Planned → sprint); container cards with child rows; display menu (columns, card fields, order mode); FLIP animation; touch long-press |
| `treeView` | drag **re-parent** (middle band) and **reorder** (top/bottom bands) with kind rules and a cycle check; virtualised rows; resizable, saved column widths; a column chooser; "+ Task / + Story" pills |
| `notificationCenter` | Unread/All switch, category pills, day groups, a **detail pane**, digests listing their members, a single SSE stream feeding the bell and the home card |
| `fileUpload` | **staged drafts** (upload before the record exists, then claim) |
| `importWizard` | **dry run → review (creation order strip, error rows) → commit → revert** (items to the bin) |

---

## D. Compiler / runtime gaps (not changed; listed for a decision)

| # | Gap | Effect on TIDEMARK today | Proposal |
|---|---|---|---|
| D1 | **Computed-on-read figures.** Ledger and balances, leave accrual (18 days a year, pro-rated from confirmation), required minutes from the calendar, capacity and focus, workload pro-rating, burndown from history, lock streaks. | Approximated: KPIs and `stat` sums over stored rows; the employee ledger is a `record` of stored totals kept by `aggregate` steps; accrual and streaks are not computed | **Views**: named, read-only computed collections declared in the spec (`views: { ledger: { from, groupBy, fields: { worked: sum(…) } } }`) usable as data sources |
| D2 | **Datetime difference.** No `minutes(a, b)` operator. | Attendance records take a `minutes` input beside check-in and check-out; an invariant keeps check-out after check-in | `{ "minutes": [a, b] }` (and `hours`) operators |
| D3 | **Free state graphs with conditional guards.** The reference allows any state → any state, with guards by target. | An explicit lifecycle (better UX) with 14 transitions; guards as `pre` | `transitions: "any"` with per-target `pre` |
| D4 | **Self-referential tree rules**: the kind ladder (Epic → Feature → Story → Task/Bug), no cycles, ancestor date containment, priority propagating up. | The kind ladder is checked with a `find` of the parent plus `assert` in the `createItem` procedure; there is no cycle check (re-parenting is admin-only CRUD) and no containment or propagation | A `tree` capability: parent field, kind ladder, cycle-safe moves, roll-ups |
| D5 | **Soft delete, restore and a bin** (ITEM / SUBTREE modes). | A `REMOVED` workflow state plus "restore" as a transition; no subtree mode | `softDelete: true` on an entity (deletedAt, bin page, restore, purge) |
| D6 | **Rich text field** (markdown). | `text` fields shown with `whitespace-pre-line` | `markdown` field type + C7 / C26 |
| D7 | **Field-level audit feed** (who changed which field, from → to). | Workflow history only (state changes) | `audit: "fields"` on an entity, shown by `timeline` |
| D8 | **Cross-row rules under locks**: no overlapping attendance segments; logged time per day ≤ attended. | A `notExists` overlap check in the `recordAttendance` procedure; logged ≤ attended is enforced against a per-day `DaySheet` total kept by `aggregate` | Fine as is, once D1 views exist |
| D9 | **Live updates (SSE)** for item pages and notifications. | `each.live` polling | A live channel per entity |
| D10 | **AI provider** (streamed answers with tools). | Ask stores questions in a thread; starter questions link to dashboards | An `ai` capability with tools mapped to procedures and read sources |
| D11 | **File uploads** (attachments, photos). | URL fields | An `upload` field type (↔ MERIDIAN D4) |
| D12 | **Exports and imports**: PPTX sprint deck, CSV/xlsx reports, xlsx import with dry run. | — | `export` blocks (csv/xlsx/pdf) and an `import` capability |
| D13 | **Telemetry ingest** (OTLP/JSON, idempotent, rollups rebuilt). | Seeded device and usage rows only | An `ingest` endpoint kind |
| D14 | **Token issuing** (personal access tokens, device keys, shown once, hashed) and **MCP**. | Token list only | A `token` capability + `secretReveal` |
| D15 | **Admin-created accounts.** Relations to `User` aren't seedable, and only registration creates a login. | Invite-only sign-up (`employeeSignup` checks an invite code), and the seed registers employees in scenarios | Admin "create login" step (`createUser` in procedures) |
| D16 | **Per-user saved view preferences** (filters, columns, widths). | URL query only | `prefs` scope on query params |
| D17 | **Background sweeps with rules over aggregates**: daily alerts (blocked 30 days, missing plan, 3 unlogged days), lock sweep. | Timers on single rows only (e.g. a sprint closes at its end date) | Scheduled procedures (`cron`) over a source |
| D18 | **Recurring MERIDIAN gaps**: data-driven icons (D9), href templates (D10), optional scope owners (D11), the one-to-one include bug (D12), data-driven accordion (D14). | As MERIDIAN | As MERIDIAN |
| D19 | **Field-level read permissions.** Access is per entity, so an employee who may list `Employee` (names, skills) can also read its running totals (balance, paid minutes) through the API. | No page shows them; pay rows (Payout, Adjustment) are admin-only entities; "Your standing" reads only the signed-in employee | `read` roles per field (`"paidMinutes": {"type": "int", "read": "ADMIN|$self"}`) |
| D20 | **Bug: `$settings` in a registration `after` step.** The generated registration service uses settings without importing them (`S` is undefined at runtime). | `employeeSignup` compares the invite code to a literal (`"tidemark-2026"`) instead of `$settings.inviteCode` | Import the settings module in the registration template |
| D21 | **Page `roles` are only enforced on public surfaces.** On the authenticated console a page's `roles` hide its menu entry, but the page still renders for any signed-in role. | `pages.py` copies the page's role onto every block and element, so an employee who types an admin URL sees an empty page; the API refuses the data anyway | Gate console pages by `roles` (redirect or a 403 state) |
| D22 | **Auto-scheduler**: plan dated work from estimates, dependencies, capacity and the calendar, with a preview and accept. | Dates are typed by hand; the timeline is read-only | A `schedule` capability over a tree source, drawn by C3 `gantt` |
| D23 | **Duration display.** Minutes are stored, but there is no `duration` format (minutes → `7h 30m`). | Columns show raw minutes under the field name (e.g. "Worked minutes") | `format: "duration"` in `app:fmt` value formats |
| D24 | **Scenario aliases are local to a scenario.** A row saved in one seed scenario can't be referenced from the next. | The work, attendance, risk and pay scenarios are merged into one (412 steps), and rows are re-captured with `update:Entity {}` + `save` | Aliases shared across scenarios in file order |
