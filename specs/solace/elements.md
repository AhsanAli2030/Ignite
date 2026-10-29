# SOLACE Clinic — UI elements

**What this is:** the deduplicated plan for every piece of UI SOLACE needs. It says which of the kit's 34 elements
([ELEMENTS]) SOLACE uses as they are, which need new variants or props, which new elements to build, and which page
patterns are only compositions. New elements are generic, so any app in this repo can use them. The twelve module files
proposed 287 element names between them, many of them the same thing under another name; [§F](#f-name-index) maps every
one to where it went.

**How to read it:** JSON follows the kit's bindings ([FORMAT] §4.9: `$path` values, `source`, form inputs, `run`
actions such as `{ "transition": "noteFlow.sign", "record": "$page.note" }`). Rows in templates are `$p` unless `as`
names them. Entity, field, workflow and procedure names are placeholders. When the manifest is written, use the names
in [data-model.md](data-model.md) and the transition tables in [SPEC.md §7](SPEC.md#7-workflows-and-state-machines).
Modules: [01] auth and shell · [02] dashboards and reports · [03] scheduling · [04] patients · [05] patient record ·
[06] encounters and billing · [07] note editor · [08] note workflow · [09] clinical operations · [10] organisation ·
[11] settings and access · [12] inventory.

---

## Summary

| Part | Count | Notes |
|---|---|---|
| A. Kit elements reused as they are | 13 | plus 5 that SOLACE doesn't need |
| B. Kit elements extended | 16 | every change is an optional prop or a new variant; today's uses don't change |
| C. New generic elements | 60 | 28 P0 · 26 P1 · 6 P2 — 12 S · 32 M · 16 L |
| D. Composite patterns | 9 | pages built from elements; nothing new to draw |
| Names the modules proposed | 287 | all mapped in §F, with 16 more rows for the modules' shorthand for kit pieces |

- **Priority.** P0 is the core day: sign in, Today, schedule and book, register and check in, the chart, the note,
  orders, sign and approve. P1 is the rest of parity: inbox triage, billing depth, messaging, AI and voice, insights,
  settings and access. P2 is admin and analytics depth.
- **Size** of the element's `el-*.tsx` (for scale, `el-calendar.tsx` is 661 lines): S ≤ 300 lines and one APG pattern;
  M 300–700 lines with several parts and server data; L 700+ lines, a grid or drag engine, or several modes.
- **Most reusable across this repo** (another app hand-builds each of these today): `resourceScheduler`, `slotPicker`,
  `kanban`, `approvalInbox`, `rowActionMenu`, `kpiCard`, `periodPicker`, `notificationCenter`, `timeline`,
  `signatureStep` (waivers and terms), `addressBlock` (checkout), `sectionedDocumentEditor` (listing and menu
  editors) and `transitionTableEditor` (read-only, on every "How it works" page).

### Rules every element follows

1. **Generic.** Named and propped for any business: `recordBanner`, not a patient banner; `alerts`, not allergies.
   Clinical words live in the app's labels, `frontend.text` and data. `insuranceCardEditor` keeps a domain name because
   the concept is insurance wherever it appears; nothing in it is clinical.
2. **Kit contract** (ELEMENTS, "Adding an element"). Each element has:
   - an entry in `WIDGETS` (`tools/modctl/src/app/views/widgets.ts`): summary, simple and professional JSON, props with
     kinds, parts, variants, ARIA, keyboard and fits;
   - `runtime/web/el-<module>.tsx`, with compile-time checks of every binding;
   - a failing fixture in `views-negative.ts`, a showcase in `specs/elements` and its keys in `elements.keyboard.ts`;
   - photos in every app's design (`elements.matrix.ts`).
3. **Two tiers.** The simple tier is one to three lines with good defaults and is complete, not a stub. The
   professional tier turns everything on.
4. **Restyling.** The element uses tokens only (no hex values, no app classes). Each use takes a `variant` preset, and
   `parts` and `class` style any `data-part`. Stateful parts carry `data-state`. An app sets its look once, in
   `design.elements.<el>`. Square designs square it off.
5. **Accessibility.** The element follows the WAI-ARIA APG pattern named in its entry and meets WCAG 2.2 AA
   ([redesign] §1). It has:
   - a full keyboard map, focus trap and return, and a visible focus ring;
   - live-region announcements and 44 px touch targets;
   - reduced motion, and colour never the only signal.
6. **Words.** Every string is a `t()` key `el.<module>.*`, overridable in `frontend.text`. Keys with `{n}` take plural
   forms. Dates, numbers and money follow the app's locale and currency. Times show in the clinic's time zone, with the
   zone shown when it differs from the viewer's. Logical properties keep RTL right.
7. **States.** Every element has these states, each exposed as `data-state`:
   - loading (skeletons, no layout shift), empty, and error (keeps the input, offers retry);
   - disabled, with the reason when a permission or a rule causes it;
   - read-only, and pending (optimistic).
8. **Actions and permissions come from the workflow.** Elements run procedures and transitions. Whether the viewer may
   run one, and which confirm or reason dialog it needs, come from the workflow and roles (`actions.tsx`). When hiding
   an action would confuse, it shows disabled with the server's reason ("Only the signing provider can approve this
   note", [redesign] §1).
9. **Specs hold the what.** A use says what to show and do; layout, keyboard and states are the kit's. A class string
   repeated on every use is a missing `design.elements` preset.
10. **Prove it twice.** Each new element ships with SOLACE and at least one other app (or the gallery) using it (§E).

### Already in the kit runtime

Several proposals already exist, at least partly, as content **blocks** ([FORMAT] §4.4) or runtime helpers. The new
elements reuse that server logic and turn it into view nodes with checked props. The blocks stay for content pages.

| Exists today | What it does | Becomes |
|---|---|---|
| `table` and `crud` blocks (`EntityTable`) | server paging, tabs, search, facets, row actions, create/edit/delete dialogs | `dataTable` server mode (B); `crudScreen` (D) |
| `workflowActions` block, `actions.tsx` | the transitions and procedures the viewer may run now; input, confirm and note dialogs; the server's reason | `rowActionMenu`; `dialog` presets (B) |
| `timeline` block | workflow history with notes and causes | `timeline` simple tier |
| `progress` block | a record's path through its workflow, when each step was reached, skipped steps | `steps` journey mode (B) |
| `diagram` block | live state-machine diagrams with roles, conditions and effects | `transitionTableEditor` read-only |
| `kpi` block | one number for a period, with its change | `kpiCard` simple tier |
| `chart` block | part-to-whole donut or bars by state | `chart` `donut` (B) |
| `stats` block | count per state | `filters` `states` section (B) |
| `queue` block | a work queue with inline actions | `approvalInbox` simple tier |
| `record` block header | title, subtitle, state, key facts | `recordBanner` simple tier |
| `notifications` block | the viewer's notifications | `notificationCenter` simple tier |
| `console` layout | side menu, bell, theme | `siteHeader` `sidebar` (B) |
| page `layout: "auth"` with `aside` | the sign-in frame | the sign-in pages (no new element) |
| `menu` view node | a hand-written dropdown or drawer | `menu` with `items` (C) |
| `wizard` view node | a form in steps | `wizardShell` (C) |
| `onDone.toast` | a message after an action | `toast` with undo (C) |

---

## A. Kit elements reused as they are

| Element | SOLACE screens | Notes |
|---|---|---|
| `pageHeader` | every page: lists, records, settings, boards ([01]–[12]) | `standard` and `split` only: no colour band behind titles ([redesign] §3.2). Context chips (clinic · date) and buttons that open sheets go in `children` |
| `card` | clinic picker [01]; booked-appointment pickers [03], [06]; payment report visits [04]; user distribution grid [12]; the cards inside `kanban` | `compact` and `horizontal`. A selectable card is a `choice` option, not a link card |
| `facts` | hover cards [03]; detail sheets [10], [12]; review dialogs [06], [11]; banner facts [05]; totals [02] | `tiles` for entity previews (a hub's admin, an insurer), `inline` for one-line summaries |
| `status` | every state pill: appointments, encounters, notes, orders, specimens, deliveries, claims ([01]–[12]) | one tone map for the product through `frontend.labels.states` ([redesign] §3.3); severity flags (critical, warning) are states too |
| `emptyState` | every list's empty slot ([01]–[12]) | first-run and filtered wording differ; a load error is a `notice`, never both |
| `avatar` / `avatars` | account menu and chat presence [01]; provider chips [03]; signer and approver [08]; user grid [12] | presence uses `badge`; provider colours come from `combobox` `colorBy` (B) |
| `pagination` | every server list ([01]–[12]) | numbered, with totals ("1–10 of 40") |
| `accordion` | review of systems panels and export sections [07]; addendum history [08]; matrix groups [11]; "View all" history [05] | counts go in the title |
| `counter` | quantities in stock transfers and items [12] | — |
| `toggle` | star a favourite [07]; star a conversation [01] | `star` variant: a link row per viewer |
| `rail` | the "to decide" chips [07]; chip filters that overflow | — |
| `searchBar` | simple search on list pages [02], [06], [08], [09], [11], [12] | simple tier (one field writing `?q=`); finding anything from anywhere is `commandPalette` |
| `siteFooter` | the public patient pages: appointment summary, registration link [03], [04] | `minimal` |

**Not needed by SOLACE:** `gallery`, `map`, `rating`, `reviewSummary`, `featureList` (the terms dialog [01] becomes
`signatureStep` `consent`).

---

## B. Kit elements that need new variants or props

Every change below is optional, so a use written today keeps working. "Phase" refers to §E.

### `dataTable` — staff lists at scale · phase 1

- **Needs:** server paging, sort and search with totals; column kinds; row actions; selection with bulk actions; saved
  views; a column chooser; density; a sticky header and first column; expandable rows; safe inline edits; keys (J/K
  move, X select, Enter open, P peek into the context drawer); live refresh that marks changed rows; export of the
  view; an `embedded` variant for dialogs; different first-run and filtered-empty states; error with retry; no access.
- **Used by:** every list: patients [04], encounters and services [06], note lists [08], specimens, order notes, faxes
  and remote monitoring [09], master data [10], settings tables [11], inventory [12], reports and audit [02],
  deliveries [01]; [redesign] §4 "Lists".
- **API:**
```json
{ "el": "dataTable", "source": { "entity": "Encounter", "server": true, "sort": "startsAt:desc" }, "as": "e",
  "columns": [
    { "label": "Patient", "kind": "person", "value": "{$e.patientName}", "sub": "{$e.mrn} · {date:$e.dob}", "sort": "patientName" },
    { "label": "Status", "status": "$e.state", "sub": "{$e.stage}" },
    { "label": "Waiting", "kind": "countdown", "since": "$e.stateEnteredAt", "hide": "sm" },
    { "label": "Due", "value": "{money:$e.dueCents}", "align": "end", "sort": "dueCents" } ],
  "search": { "fields": ["patientName", "mrn", "phone"], "placeholder": "Name, MRN or phone" },
  "filters": [ { "kind": "states", "param": "state", "of": "Encounter.state" }, { "kind": "period", "param": "day" } ],
  "views": true, "chooser": true, "density": "user", "select": "multiple",
  "bulk": [ { "transition": "encounterFlow.checkOut" }, { "export": "csv" } ],
  "rowActions": { "transitions": true, "procedures": ["sendIntakeLink"] },
  "keys": true, "peek": { "view": "patientPeek", "with": { "id": "$e.patientId" } }, "live": 15, "export": true,
  "to": { "page": "encounter", "params": { "id": "$e.id" } } }
```
- **Column kinds:**
  - people and links: `person` (name, second line, status), `phone`, `email`, `relation` (a link to the record),
    `assignment` (from → to, by whom);
  - values: `money`, `datetime` (clinic zone), `code` (mono, with copy), `meter` (share bars, scores), `countdown`
    (time since);
  - states and lists: `status` with `sub` (a state and its sub-stage), `journey` (the record's `steps` as dots),
    `badges` (chips with "+N"), `stack` (a value and a muted second line), `linked` (linked records, each with its
    status).
- **Builds on:** `EntityTable` from the `table` and `crud` blocks, `actions.tsx`. `rowActions` draws `rowActionMenu`,
  `bulk` draws `bulkBar` (phase 4) and `filters` draws `filters`.
- **Merges:** workQueueTable, exportButton, exportMenu, expandableRow, personCell, badgeGroup, stackedMetaCell,
  linkedItemsCell, assignmentCell, stagedStatus, stateTimelineTable, jobQueueTable, list search (recordSearch,
  searchInput), saved views.

### `filters` — work-list filters · phase 1

- **Needs:** a search box, a period, state chips with live counts (also drawn as a legend), relation pickers, active
  filters as removable chips with Clear all.
- **Used by:** the schedule's provider, service and status legend [03]; encounters and services [06]; note lists
  [08]; worklists [09]; audit queries [02], [11]; admin lists [10]; inventory [12].
- **API:**
```json
{ "el": "filters", "page": "encounters", "variant": "inline", "sections": [
  { "kind": "search", "title": "Search", "param": "q", "hint": "Name, MRN or phone" },
  { "kind": "period", "title": "Date", "param": "period", "presets": ["today", "7d", "30d"] },
  { "kind": "states", "title": "Status", "param": "state", "of": "Encounter.state", "count": { "entity": "Encounter" }, "look": "legend" },
  { "kind": "relation", "title": "Provider", "param": "provider", "entity": "Provider", "multiple": true } ] }
```
- **New:** the kinds `search`, `period` (draws `periodPicker`), `states` and `relation` (draws `combobox` record mode).
  `look: "legend"` draws tone dots with counts and a breakdown on focus. In `inline`, active filters show as chips.
- **Merges:** statusLegend, the "+ Status" and "+ Claim status" chip menus, list search boxes.

### `combobox` — record pickers · phase 1

- **Needs:** pick records (the id is stored) from large server lists, with:
  - two-line options with an avatar, highlighted matches, and "+ New patient" that creates and selects;
  - excluded rows, and options disabled with a reason;
  - several picks as chips with "+N", min and max, select all, and groups;
  - a stable colour per record, and a remembered selection;
  - the picks shown as a strip of chips (linked records).
- **Used by:** patient, provider and service pickers [03]; guardian and merge pickers [04]; encounter patient search
  [06]; staff, clinics and admins [10]; roles shown in the matrix [11]; users, locations and items [12]; "responding
  to" results [08].
- **API:**
```json
[
  { "el": "combobox", "name": "patientId", "source": { "entity": "Patient", "search": ["fullName", "mrn", "phone", "dob"] },
    "label": "{$p.fullName}", "secondary": "{$p.mrn} · {date:$p.dob} · {$p.phone}", "avatar": "{$p.fullName}",
    "create": { "label": "New patient", "to": "patient-new" }, "recent": true, "exclude": "$form.dependentIds" },
  { "el": "combobox", "name": "providerIds", "multiple": true, "min": 1, "selectAll": true, "source": { "entity": "Provider" },
    "label": "{$p.name}", "groupBy": "specialty", "colorBy": "id", "remember": "schedule" }
]
```
- **New:** `name` may be a relation input (or a list of them with `multiple`). New props: `source.search` (server
  search, debounced and paged), `label`, `secondary`, `avatar`, `create`, `exclude`, `disabledWhen` with `reason`,
  `multiple`, `min`, `max`, `selectAll`, `groupBy`, `colorBy`, `remember`, and `variant: "chips"`. The distinct-value
  mode (`field`) is unchanged.
- **Merges:** recordPicker, entityMultiPicker, linkedRecordsBar, relation pickers with disabled reasons.

### `field` — new input kinds · phase 1

- **Needs:**
  - phone with a country and a mask (stored as E.164, uniqueness check);
  - typed, segmented dates with min, max and precision (year, month, day, approximate); time and date-time in the
    clinic zone; a time-zone picker;
  - password with rules and strength; a one-time code;
  - masks with consistent messages (ZIP, ZIP+4, NPI, DEA);
  - money with a ceiling and computed values; numbers with a unit and a normal-range tone;
  - a colour with presets, contrast-safe; JSON;
  - long text that grows, takes dictation and shows spelling marks; select options with hints;
  - form sections.
- **Used by:** sign-in, reset and preference defaults [01]; registration and existing-patient search [04]; vitals
  [07]; payments [06]; staff and clinics [10]; external providers, results and AI models [11].
- **API:**
```json
[
  { "el": "field", "name": "phone", "type": "phone", "countries": ["US", "CA", "MX"], "unique": "patientPhone" },
  { "el": "field", "name": "dob", "type": "date", "segments": true, "max": "today" },
  { "el": "field", "name": "onsetOn", "type": "date", "precision": "approximate" },
  { "el": "field", "name": "timezone", "type": "timezone" },
  { "el": "field", "name": "password", "type": "password", "rules": "default", "confirm": "passwordAgain" },
  { "el": "field", "name": "code", "type": "otp", "length": 6 },
  { "el": "field", "name": "npi", "mask": "npi" },
  { "el": "field", "name": "amountCents", "max": "$page.encounter.balanceCents", "computed": "$page.encounter.copayCents" },
  { "el": "field", "name": "systolic", "unit": "mmHg", "ranges": "$page.ranges.systolic" },
  { "el": "field", "name": "headerColor", "type": "color", "presets": "brand", "derive": "contrast" },
  { "el": "field", "name": "hpi", "rows": 4, "autoGrow": true, "dictate": true, "spellcheck": true }
]
```
- **New:**
  - `type` gains `phone`, `date`, `time`, `datetime`, `timezone`, `password`, `otp` (draws `otpInput`), `color` and
    `json`;
  - new props: `countries`, `unique`, `segments`, `precision`, `min` and `max` values, `rules`, `confirm`, `mask`,
    `computed` (an "auto" badge and a recompute, never a blocking confirm), `unit`, `ranges` (tone and "Normal
    90–120"), `derived`, `presets`, `derive`, `autoGrow`, `dictate` (draws `voiceCapture`), `spellcheck` and
    `optionHints`;
  - a form with no children takes `sections: [{ "title", "fields" }]`.
- **Merges:** phoneInput, dateInput, precisionDateInput, passwordField, moneyInput, percentField, vitalTile and
  vitalsPanel (as inputs), swatchPicker, llmPicker, spellCheckPopover, inlineSpellcheck, formSection, the NPI/DEA/ZIP
  masks, the JSON editor, the expandable text input.

### `choice` + `multiple` — richer options · phase 1

- **Needs:**
  - an "Other → specify" option; exclusive options ("Declined" clears the rest); an inherit option ("Default
    (Comfortable)");
  - min and max picks; ordered picks with ranks; a tone per option;
  - picks from a source's rows, with search, groups, tags, disabled-with-reason and select all;
  - a compact yes/no/unknown; a list layout.
- **Used by:** demographics [04]; preferences [01]; diagnosis links (up to four, ordered) [07]; result links and import
  pickers [07], [08]; specimen conditions [09]; escalation tiers [05], [09]; order types [06]; review of systems [07].
- **API:**
```json
[
  { "el": "choice", "name": "genderIdentity", "other": { "name": "genderIdentityOther", "label": "Specify" } },
  { "el": "choice", "name": "race", "multiple": true, "exclusive": ["ASKED_UNKNOWN", "DECLINED"] },
  { "el": "choice", "name": "density", "inherit": { "label": "Clinic default", "value": "$page.defaults.density" } },
  { "el": "choice", "name": "diagnosisIds", "multiple": true, "ordered": true, "max": 4,
    "source": { "entity": "Diagnosis", "filter": { "where": { "note": "$page.note.id" } } } },
  { "el": "choice", "name": "resultIds", "multiple": true, "source": { "entity": "Result" }, "search": true, "groupBy": "orderDate",
    "disabledWhen": "$p.linked", "reason": "Already linked", "selectAll": true, "layout": "list" },
  { "el": "choice", "name": "conditions", "multiple": true, "min": 1, "layout": "chips" }
]
```
- **New:** `other`, `exclusive`, `inherit`, `min`, `max`, `ordered` (rank labels and keyboard reorder), `tones`,
  `search`, `groupBy`, `disabledWhen` with `reason`, `selectAll` (tri-state, "3 of 12 selected"), `tags`, `create` (add
  an option inline, e.g. a new group), and `layout: "list" | "chips" | "tristate"`.
- **Merges:** choiceWithOther, exclusiveOption, the inherit option, chipMultiSelect, orderedChecklist,
  groupSegmentedControl, tierSelector, importPicker, pickListDialog, groupedPickList, quickPickChecklist,
  selectableCodeCard, triStateCheck.

### `dialog` — presets and guards · phase 1

- **Needs:**
  - `confirm`: the consequence in one sentence, key facts, typed confirmation, focus on the safe action;
  - `reason`: a required reason with a counter, a "From → To" summary and warnings;
  - `choice`: two or three explained actions;
  - `error`: a human message, collapsible details and a support reference;
  - an `impact` section on confirm: what will be removed, reverted or changed, and who is told;
  - a guard for unsaved changes; no dismissing; nested sheets with a trail; a resizable sheet.
- **Used by:** sign, approve, close and addendum [08]; cancel and reschedule [03]; deletes with consequences [06];
  destructive bulk [10]; overwrite or regenerate [07]; save errors [08]; every side-sheet form [10], [11], [12].
- **API:**
```json
[
  { "el": "dialog", "kind": "confirm", "title": "Sign this note?", "consequence": "Signing locks the note; later changes need an addendum.",
    "facts": [ { "label": "Patient", "value": "{$page.note.patientName}" }, { "label": "Visit", "value": "{date:$page.note.visitDate}" } ],
    "confirm": { "label": "Sign note", "run": { "transition": "noteFlow.sign", "record": "$page.note" } }, "trigger": ["Sign"] },
  { "el": "dialog", "kind": "reason", "title": "Cancel appointment", "summary": "{datetime:$a.startsAt} with {$a.providerName}",
    "reason": { "name": "note", "max": 1000 }, "confirm": { "label": "Cancel appointment", "run": { "transition": "appointmentFlow.cancel", "record": "$a" } },
    "cancel": "Keep appointment", "tone": "danger", "trigger": ["Cancel"] },
  { "el": "dialog", "variant": "sheet", "title": "Edit clinic", "guard": true, "dismissible": false, "trigger": ["Edit"], "children": [] }
]
```
- **Rule:** a preset is usually reached through an action. A transition whose workflow declares a confirm, a required
  note or `danger` opens the matching preset; the runner in `actions.tsx` already opens a plain dialog for these. A
  view writes `kind` only for a stand-alone confirm, and a preset needs no `children`. The two buttons never read alike
  ("Keep appointment" and "Cancel appointment").
- **Merges:** confirmDialog, reasonDialog, choiceDialog, errorDetailsDialog, impactPreviewDialog, the result dialogs,
  detailSheet, sideSheetForm.

### `tabs` — long records · phase 1

- **Needs:** overflow into "More"; vertical orientation; groups; remember the last tab per user; a guard for unsaved
  changes; aliases for old tab ids; a tone on counts (critical); closable tabs for open records (P2).
- **Used by:** the Patient workspace sections [05]; the note tabs [07]; the settings fallback [11]; remote-monitoring
  workspace tabs [09].
- **API:**
```json
{ "el": "tabs", "variant": "pills", "param": "tab", "overflow": "more", "remember": "patientTab", "guard": true,
  "tabs": [ { "id": "summary", "label": "Summary", "children": [] },
            { "id": "problems", "label": "Problems", "count": { "entity": "Problem", "filter": { "state": ["ACTIVE"] } }, "children": [] },
            { "id": "results", "label": "Results", "count": { "entity": "Result", "filter": { "state": ["UNREVIEWED"] } }, "tone": "danger", "children": [] } ] }
```
- **New:** `overflow`, `orientation: "vertical"`, `groups`, `remember`, `guard`, `aliases`, `tabs[].tone`, `closable`.
- **Merges:** sectionNavigator, workspaceTabs, the segmented-control shorthand.

### `steps` — a record's journey · phase 1

- **Needs:** a record's path through its workflow, each step with:
  - when it was reached and by whom;
  - the time since the previous step, against an expected duration;
  - skipped and blocked steps with their reasons.

  As dots, it fits table cells and cards.
- **Used by:** the visit journey in the header (Booked → Arrived → Roomed → With provider → Checkout → Closed) [06],
  [07], [08]; the claim lifecycle [06]; note states [11]; timing tables [02].
- **API:**
```json
{ "el": "steps", "record": "$page.encounter", "workflow": "encounterFlow",
  "path": ["BOOKED", "ARRIVED", "ROOMED", "WITH_PROVIDER", "CHECKOUT", "CLOSED"],
  "durations": true, "expect": { "ARRIVED": 15, "ROOMED": 20, "WITH_PROVIDER": 30 }, "variant": "dots" }
```
- **Builds on:** the `progress` block. **Merges:** journeyTracker, stageTimeline, stateTimeline, the claim path of
  claimTimeline.

### `countdown` — time since · phase 1

- **Needs:** count up from a moment (waiting, time in a room, a visit's length, an approval's age), with tones after
  thresholds.
- **Used by:** journey cards and the rooming queue (Today); approval age [08]; the interview timer [07]. The session
  warning ring [01] uses today's `to`.
- **API:** `{ "el": "countdown", "since": "$e.arrivedAt", "prefix": "Waiting", "warnAfter": 15, "dangerAfter": 30,
  "variant": "pill" }` (`to` stays required unless `since` is given).
- **Merges:** elapsedTimer, the waiting-time chip.

### `meter` — splits, bands, marks, actions · phase 1

- **Needs:**
  - several segments (in range and out of range; on hand, in transit and out);
  - value bands (a score's tone and word);
  - extra marks (par, reorder, the expected pace);
  - a pill form (a score badge);
  - a meter that can be clicked (drill down, run now).
- **Used by:** KPI splits and collection rate [02]; the verification ring and consensus [07]; risk, triage and
  confidence scores [05], [09]; stock levels [12]; mic level [11].
- **API:**
```json
[
  { "el": "meter", "segments": [ { "value": "$k.inRange", "label": "In range", "tone": "success" }, { "value": "$k.outOfRange", "label": "Out of range", "tone": "warning" } ] },
  { "el": "meter", "variant": "pill", "value": "$r.riskScore", "max": 100, "hint": "{$r.riskReasons}",
    "bands": [ { "max": 39, "label": "Low", "tone": "success" }, { "max": 69, "label": "Moderate", "tone": "warning" }, { "max": 100, "label": "High", "tone": "danger" } ] },
  { "el": "meter", "value": "$i.onHand", "max": "$i.maxStock", "marks": [ { "at": "$i.reorderAt", "label": "Reorder" }, { "at": "$i.parLevel", "label": "Par" } ] },
  { "el": "meter", "variant": "ring", "size": "sm", "value": "$n.verifiedCodes", "max": "$n.codeCount", "run": { "procedure": "verifyCodes", "record": "$n" } }
]
```
- **New:** `segments` (then `value` is optional), `bands`, `marks`, the `pill` variant, `run` and `to`.
- **Merges:** riskScoreBadge, scoreBadge, confidenceCell, scoreMeter, tierPill, progressRingButton, stockLevel (its
  bar).

### `calendar` — markers and looking back · phase 1

- **Needs:** days marked from any source (holidays, closures) with a label and tone; a latest date; named presets that
  look back (yesterday, last 7 days, this month); the week start by locale.
- **Used by:** the clinic holiday month preview [03], [10]; date ranges in reports, worklists, audit and inventory
  [02], [06], [09], [12]; the date-of-birth popover (through `field`) [04].
- **API:**
```json
{ "el": "calendar", "mode": "range", "from": "from", "to": "to", "min": "2023-01-01", "max": "today",
  "presets": ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth"],
  "markers": { "source": { "entity": "ClinicHoliday" }, "date": "date", "label": "{$p.name}", "tone": "warning" } }
```
- **New:** `markers`, `max`, `presets` as a list (`true` keeps today's stay presets), `weekStart`. `resourceScheduler`
  shares the date maths; host mode stays for stays.

### `siteHeader` — the console sidebar · phase 2

- **Needs:**
  - a left sidebar that collapses to an icon rail (remembered per user), with groups shown by role and live badges;
  - on tablets a drawer, on phones a bottom tab bar;
  - in the bar: the clinic switcher, global search (⌘K), "+ New", the bell, and an account menu with theme, density
    and shortcuts;
  - a warning before the session ends; "a new version is available"; a thin progress bar while a page loads.
- **Used by:** the shell and per-role navigation [01]; every staff page; [redesign] §2.1.
- **API:** `variant: "sidebar"` draws `nav`, a `frontend.menus` key (the way `tabs` takes one today), as grouped side
  navigation.
```json
{ "el": "siteHeader", "variant": "sidebar", "nav": "console", "collapsible": true, "bottomTabs": "phone",
  "switcher": { "entity": "Clinic", "label": "{$p.name}", "hint": "{$p.timezone}" },
  "search": "palette", "create": "new", "bell": true, "account": "name", "theme": "menu", "density": "menu",
  "session": { "warnAt": 120, "criticalAt": 20 }, "version": true, "progress": true }
```
- **New parts:** `sidebar`, `group`, `groupLabel`, `collapse`, `pin`, `bottomTabs`, `switcher`, `create`, `session`,
  `version`, `progress`.
- **Builds on:** the `console` layout's side menu and bell (`layouts.tsx`) and the `menus` badges.
  - `switcher` draws `contextSwitcher`, `search` draws `commandPalette`, `bell` draws `notificationCenter` and
    `create` draws `menu`.
  - `session` uses `countdown` and `dialog`.
  - `collapsible: "hidden"` is the focus mode: the bar is hidden and peeks out on hover or focus.
- **Merges:** navRail, megaMenu (grouped side navigation replaces the mega-menu, [redesign] "Not carried over"),
  sessionTimeout, appVersionInfo, routeProgress, the immersive navigation.

### `priceSummary` — any itemised total · phase 2

- **Needs:** lines from a list (label, amount, kind); buckets of what is due, paid and left per payer (self pay, copay,
  deductible, insurance); amounts pending online; no tie to a stay.
- **Used by:** encounter totals, pending payments and the service price breakdown [06]; patient billing [04].
- **API:**
```json
{ "el": "priceSummary", "record": "$page.encounter", "variant": "receipt",
  "lines": { "source": { "entity": "Charge", "filter": { "where": { "encounter": "$page.encounter.id" } } }, "label": "{$p.description}", "amount": "amountCents", "kind": "kind" },
  "buckets": [ { "label": "Self pay", "due": "selfPayDueCents", "paid": "selfPayPaidCents" }, { "label": "Copay", "due": "copayDueCents", "paid": "copayPaidCents" } ],
  "pending": "$page.encounter.pendingOnlineCents" }
```
- **Merges:** ledgerSummary, the total lines and receipt breakdowns.

### `thread` — team chat, attachments, dictation · phase 4

- **Needs:** "mine" decided by the sender being the viewer (staff chat), not only by role; attachments with limits and
  progress; dictation in the composer; a reconnecting state.
- **Used by:** the messaging dock and messages page [01]; appointment notes [03].
- **API:** `{ "el": "thread", "conversation": "$page.chat", "entity": "ChatMessage", "field": "chat", "mine": { "user":
  "senderId" }, "send": { "procedure": "sendChatMessage", "record": "$page.chat" }, "attachments": { "max": 5, "maxMb":
  50, "accept": ["image/*", "application/pdf"] }, "dictate": true }`
- **Merges:** attachmentTray (draws `fileUpload` `chips`), dictationButton (draws `voiceCapture` `button`).

### `range` — one value, or low–high inputs · phase 4

- **Needs:** one handle with named stops (a layout ratio); typed low–high pairs with a unit and an order check, one
  inside another (normal inside warning), with no slider.
- **Used by:** preferences [01]; result reference ranges and vitals thresholds [11].
- **API:**
```json
[
  { "el": "range", "single": "splitRatio", "stops": [35, 50, 65], "format": "percent" },
  { "el": "range", "variant": "inputs", "min": "normalLow", "max": "normalHigh", "unit": "mg/dL",
    "outer": { "min": "warningLow", "max": "warningHigh", "label": "Warning" } }
]
```
- **New:** `single` with `stops`, `unit`, `outer`, and the `percent` format. `bounds` becomes optional for `inputs`.
  **Merges:** rangeField, the ratio stops.

### `chart` — several series, categories, donut · phase 5

- **Needs:**
  - series; stacked and 100 %; horizontal; cumulative;
  - categories (grouped by a field) instead of time; a donut with its total in the centre;
  - threshold markers and lines; legend toggles;
  - horizontal scroll and virtualisation past 80 bars; a hover-card template; drill-down to the rows; a hatched
    partial period;
  - duration and percent formats; a y-axis title; single-point and empty messages.

  Treemap and icicle come later (P2).
- **Used by:** goal trends, no-shows, cumulative new patients, time per visit (stacked), payer mix [02]; AI usage and
  model analysis [02], [11]; the payment report [04].
- **API:**
```json
[
  { "el": "chart", "source": { "entity": "Appointment" }, "date": "startsAt", "by": "week", "variant": "line", "legend": "toggle", "partial": "last",
    "series": [ { "field": "count", "label": "Booked" }, { "field": "count", "filter": { "state": ["NO_SHOW"] }, "label": "No-shows", "tone": "danger" } ],
    "markers": { "above": 3, "tone": "danger" } },
  { "el": "chart", "source": { "entity": "Payment" }, "field": "amountCents", "group": "method", "variant": "donut", "format": "money" },
  { "el": "chart", "source": { "entity": "VisitTiming" }, "group": "providerName", "stacked": true, "orientation": "horizontal", "scroll": "x", "format": "duration",
    "series": [ { "field": "waitMinutes", "label": "Waiting" }, { "field": "maMinutes", "label": "With MA" }, { "field": "providerMinutes", "label": "With provider" } ] }
]
```
- **New:** `series` (then `field` is optional), `stacked`, `orientation`, `cumulative`, `group` (then `date` is
  optional), the `donut` variant
  (later `treemap` and `icicle`), `markers`, `threshold`, `legend`, `scroll`, `hover`, `drill`, `partial`, the
  `duration` and `percent` formats, `yTitle`.
- **Builds on:** the `chart` block's donut and bars. **Merges:** donutChart, treemapChart, icicle, stackedTimeline,
  legendToggle, the chart hover card.

---

## C. New generic elements

Each entry gives the purpose, what it merges, both tiers, props (with kinds: lit, text, value, input, source, to, run,
slot, row templates, items), parts, variants (the first is the default), states, keyboard and ARIA, words, where SOLACE
uses it and which other apps in this repo can.

### Navigation and shell

#### `commandPalette` · P1 · M
⌘K: jump to any page, run an action or find a record (patients by name, date of birth, MRN or phone; appointments;
notes). It also shows recent items and the shortcut sheet.
- **Merged from:** the ⌘K palette and global search ([redesign] §2.1); recordSearch and searchInput used globally
  [04], [08]; the shortcut sheet (`?`). The reference app had no global shortcuts [01].
- **Simple:** `{ "el": "commandPalette" }` — the pages in `frontend.menus` the viewer may open, and recent pages.
- **Professional:**
```json
{ "el": "commandPalette", "shortcuts": true,
  "search": [ { "entity": "Patient", "fields": ["fullName", "mrn", "phone", "dob"], "label": "{$p.fullName}", "hint": "{$p.mrn} · {date:$p.dob}", "to": { "page": "patient", "params": { "id": "$p.id" } } },
              { "entity": "Appointment", "fields": ["patientName"], "label": "{time:$p.startsAt} {$p.patientName}", "to": { "page": "appointment", "params": { "id": "$p.id" } } } ],
  "actions": [ { "label": "Check in next arrival", "run": { "procedure": "checkInNext" } }, { "label": "New appointment", "to": "book" } ] }
```
- **Props:** `search` items (entity lit, fields lit strings, label and hint row text, to row link) · `actions` items
  (label text, `to` or `run`) · `pages` lit (a menus key) · `shortcuts` lit · `hotkey` lit.
- **Parts / variants:** `trigger`, `dialog`, `input`, `group`, `item`, `hint`, `shortcut`, `empty`, `footer` · `dialog`,
  `inline` (the top-bar field that opens it).
- **States:** recent items while idle; per-group skeletons while searching; no results (with "Search all patients"); an
  error in one group while the others still show; offline.
- **Keyboard and ARIA:** APG combobox inside a modal dialog. ↑↓ move, Enter opens, ⌘/Ctrl+Enter opens in a new tab, Esc
  closes and returns focus. `mod+K` opens it from anywhere, `?` opens the shortcut sheet, and G then a letter goes to a
  section. The result count is announced.
- **Words** (`el.palette.*`): `placeholder` "Search or jump to…" · `recent` "Recent" · `actions` "Actions" · `none` "No
  matches for “{q}”" · `shortcuts` "Keyboard shortcuts".
- **SOLACE:** the shell [01] and the front desk's patient search [04]; actions from Today ([redesign] §2.3).
- **Other apps:** HAVEN ops (find a reservation or a guest), ShopCart and NORDE admin (an order number, a customer),
  VOLT `/desk` (a member), FOUNDRY `/reception` (a member, a booking), AFTERGLOW `/crew/orders`, ATLAS `/ops/bookings`.

#### `contextSwitcher` · P0 · S
Switch the scope the app works in (here, the clinic), showing its time zone. An "All clinics" scope appears only on the
pages that support it.
- **Merged from:** contextSwitcher [01]; the clinic selection page after sign-in [01]; "Clinic ▾ Downtown · CT"
  ([redesign] §2.1).
- **Simple:** `{ "el": "contextSwitcher", "entity": "Clinic", "label": "{$p.name}" }`
- **Professional:** `{ "el": "contextSwitcher", "entity": "Clinic", "label": "{$p.name}", "hint": "{$p.city} ·
  {$p.timezone}", "all": { "label": "All clinics", "roles": "@MULTI_CLINIC", "pages": ["insights", "admin"] },
  "search": 8, "variant": "page" }`
- **Props:** `entity` lit (the rows the viewer may use) · `label` and `hint` row text · `all` object (label text, roles,
  pages lit strings) · `search` lit (show a search box past N options) · `remember` lit.
- **Parts / variants:** `trigger`, `mark`, `label`, `hint`, `list`, `option`, `search`, `all` · `menu` (the bar),
  `page` (the full-page picker after sign-in), `row` (the phone drawer).
- **States:**
  - loading;
  - one option (its name is shown with no menu);
  - none ("You have no clinics: ask an admin");
  - a removed scope (it falls back, with a notice);
  - switching (pending, while page data refetches).
- **Keyboard and ARIA:** APG menu button, or a combobox when it can search. ↑↓, Enter, type-ahead and Esc work. The
  change is announced ("Now working in Downtown, Central time").
- **Words** (`el.switcher.*`): `label` "Clinic" · `all` "All clinics" · `none` "You have no clinics yet" · `changed`
  "Now working in {name}".
- **SOLACE:** the clinic switcher and selection [01]; every clinic-scoped page and its time zone hints [03].
- **Other apps:** any multi-location business: a second FOUNDRY site, an EMBER group of restaurants, VOLT studios,
  ShopCart warehouses. All of them are single-site today.

#### `notificationCenter` · P0 · M
The bell and its panel: notifications grouped, counted and ranked by severity, with per-item and bulk actions, kept
live.
- **Merged from:** notificationCenter, iconBadgeButton and channelTrigger [01]; severityInboxTrigger and
  anchoredInboxPanel (the labs, imaging, records and fax inboxes) [09]; the `notifications` block.
- **Simple:** `{ "el": "notificationCenter" }` — the viewer's notifications, an unread count and mark as read.
- **Professional:**
```json
{ "el": "notificationCenter", "variant": "sheet", "page": "inbox", "live": true, "severity": "severity",
  "categories": [ { "key": "results", "label": "Results", "icon": "FlaskConical", "types": ["LAB_RESULT", "IMAGING_REPORT"] },
                  { "key": "approvals", "label": "Approvals", "icon": "BadgeCheck", "types": ["NOTE_APPROVAL", "ADDENDUM_REQUEST"] } ],
  "actions": [ { "label": "Review", "to": { "page": "inbox-item", "params": { "id": "$p.id" } } }, { "label": "Clear", "run": { "procedure": "clearNotification", "record": "$p" } } ] }
```
- **Props:** `categories` items (key, label text, icon, types lit strings, tone) · `severity` lit field · `templates`
  record (a row template per type) · `actions` items · `bulk` lit (clear a category, with a confirm) · `channel` lit (one
  category with its own trigger) · `page` to · `live` lit.
- **Parts / variants:** `trigger`, `count`, `panel`, `tabs`, `category`, `item`, `severity`, `time`, `actions`,
  `empty`, `footer` · `popover`, `sheet`, `page`, `channel`.
- **States:**
  - loading; empty per category ("You're all caught up"); error with retry;
  - clearing (pending); unread and read;
  - critical (it pulses once, with no pulse under reduced motion);
  - offline (the count is marked stale).
- **Keyboard and ARIA:**
  - The trigger's name carries the count and severity ("Results, 3 new, 1 critical").
  - The panel is a non-modal dialog with a heading and a list: ↑↓ between items, Enter opens, Delete clears (with an
    undo toast).
  - Changes are announced politely; critical ones are announced assertively, once.
- **Words** (`el.notify.*`): `title` "Notifications" · `new` "{n} new" · `critical` "{n} critical" · `clear` "Clear
  {category}" · `empty` "You're all caught up".
- **SOLACE:** the bell and deliveries [01]; the top-bar inboxes [09]; approval and addendum notices [08]; escalations
  [05]; the P0 Inbox page (`page` variant) until `triageInbox` lands.
- **Other apps:** every app's bell and `/inbox` page: VOLT `/desk/inbox`, FOUNDRY `/reception/inbox`, EMBER
  `/host/inbox`, Fluff `/salon/inbox`, ATLAS `/ops/inbox`, AFTERGLOW `/crew/inbox`, HAVEN `/trips/notifications`,
  ShopCart `/account/notifications`.

#### `menu` · P0 · S
A menu of items: a dropdown from a button, a split button, or a context menu on right-click or long-press. It upgrades
the `menu` view node: `trigger` with a hand-written `panel` keeps working, and `items` makes the kit draw it.
- **Merged from:** menu [01]; contextMenu [03], [09]; actionMenu (menus with sections and loading states) [08];
  hoverMenuButton and splitButtonMenu [07]; megaMenu [01] (SOLACE uses grouped side navigation instead); the "+ New",
  Documents, Labs and record menus [07], [08].
- **Simple:** `{ "el": "menu", "label": "New", "items": [ { "label": "Appointment", "to": "book", "icon": "CalendarPlus"
  }, { "label": "Patient", "to": "patient-new", "icon": "UserPlus" } ] }`
- **Professional:**
```json
{ "el": "menu", "kind": "split", "label": "Print summary", "run": { "procedure": "printSummary", "record": "$page.note" },
  "items": [ { "heading": "Documents" },
             { "label": "Visit summary", "to": { "page": "note-pdf", "params": { "id": "$page.note.id" } }, "shortcut": "mod+p" },
             { "label": "Order PDFs", "items": [ { "label": "Labs", "to": "order-pdfs" } ] },
             { "label": "Send to patient", "run": { "procedure": "sendSummary", "record": "$page.note" }, "disabledWhen": "$page.note.noEmail", "reason": "No e-mail on file" } ] }
```
- **Props:** `items` items (label text, `to` or `run`, icon, shortcut lit, heading text, divider lit, `items` for a
  submenu, roles, `when`, `disabledWhen` with `reason`, tone) · `kind` lit (`dropdown`, `split`, `context`, `hover`) ·
  `label` and `icon` · `source` with row templates (items loaded on open) · `align` lit.
- **Parts / variants:** `trigger`, `split`, `panel`, `item`, `icon`, `shortcut`, `heading`, `divider`, `submenu`,
  `reason`, `empty`, `loading` · `dropdown`, `split`, `context`, `sheet` (a bottom sheet on phones).
- **States:** closed and open; loading items; empty ("Nothing here yet"); an error with retry inside the panel; a
  disabled item with its reason (still focusable and read out); a busy item.
- **Keyboard and ARIA:** APG menu button and menu.
  - ↑↓ Home End move, → opens a submenu and ← closes it, and type-ahead finds an item.
  - Enter or Space runs an item, on click or Enter only, never on pointer-down.
  - Esc closes and returns focus. Shift+F10 or the context-menu key opens a context menu.
  - Shortcuts are shown and bound.
- **Words** (`el.menu.*`): `more` "More actions" · `loading` "Loading…" · `empty` "Nothing here yet" · `unavailable`
  "Unavailable: {reason}".
- **SOLACE:** the account and create menus [01]; the scheduler's context menu [03]; the record, documents and labs
  menus [07]; ⋮ more actions [08].
- **Other apps:** every toolbar: HAVEN listing ⋯, ShopCart admin product and order actions, VOLT `/desk` "Add ▾", EMBER
  `/host` "New ▾".

#### `splitPane` · P0 · M
Panes the user resizes, by pointer or keyboard, and collapses or docks, with the ratio remembered per user.
- **Merged from:** splitPane [08]; resizableSplit and resizableSplitPane [07]; splitLayoutPicker (the same element
  drawn small as a preference) [01]; the context drawer ([redesign] §2.1).
- **Simple:** `{ "el": "splitPane", "panes": [ { "children": [] }, { "children": [] } ] }`
- **Professional:** `{ "el": "splitPane", "panes": [ { "id": "note", "min": 35, "children": [] }, { "id": "copilot",
  "label": "Co-pilot", "min": 20, "collapsible": true, "children": [] } ], "ratio": 65, "remember": "visit", "dock": {
  "pane": "copilot", "below": "lg" } }`
- **Props:** `panes` items (id, label text, `min` and `max` lit %, `collapsible` lit, children slot; two to four) ·
  `orientation` lit · `ratio` lit · `remember` lit (a key) · `dock` object (the pane, and `below`: the width at which
  it becomes a sheet) · `grid` lit (2×2).
- **Parts / variants:** `root`, `pane`, `separator`, `handle`, `collapse`, `dock`, `sheet` · `split`, `dock` (the
  pinnable right drawer that floats over lists and docks beside workspaces), `grid`, `preview` (a small model for
  preferences).
- **States:** dragging; collapsed; docked or floating; restored from the preference; narrow (stacked, or a sheet).
- **Keyboard and ARIA:** APG window splitter: `role=separator` with `aria-valuenow`, `aria-valuemin` and
  `aria-valuemax`. ←/→ (↑/↓ when vertical) move it by 5 %, Home/End go to the limits, and Enter collapses or restores.
  A collapsed pane keeps a labelled button.
- **Words** (`el.split.*`): `resize` "Resize {pane}" · `collapse` "Hide {pane}" · `expand` "Show {pane}" · `pin` "Pin".
- **SOLACE:** the visit workspace (note and co-pilot) [07], [08]; the context drawer (patient quick view, co-pilot,
  chat); approval and triage previews [08], [09]; the layout preference [01].
- **Other apps:** HAVEN inbox (list, thread, reservation), ShopCart order detail with a customer panel, any editor with
  a live preview (EMBER `/host/menu`, the HAVEN listing editor).

#### `dock` · P1 · M
A window that stays on screen across pages: a minimised bar, a window or a full screen on phones. It can be dragged and
shows an unread count and the connection state. As a bottom bar, it holds tools.
- **Merged from:** chatDock [01]; dockBar (recorder, timer, gauge) [07]; telehealthWindow (join, expanded,
  picture-in-picture, pill) [07].
- **Simple:** `{ "el": "dock", "title": "Team chat", "children": [] }`
- **Professional:** `{ "el": "dock", "variant": "window", "title": "Team chat", "badge": { "source": "unread" },
  "connection": "$chat.status", "position": "remember", "start": "minimised", "children": [] }`
- **Props:** `title` text · `badge` (a count source or value) · `connection` value (online, reconnecting, offline,
  degraded) · `position` lit · `start` lit · `closeConfirm` text (calls) · `children` slot.
- **Parts / variants:** `root`, `bar`, `window`, `header`, `title`, `badge`, `connection`, `body`, `minimise`, `expand`,
  `close`, `handle` · `window`, `bar` (a bottom dock with slots), `pip` (a small floating video).
- **States:** minimised; open; full screen; dragging; offline or reconnecting (a notice inside, actions disabled);
  hidden when printing.
- **Keyboard and ARIA:** a labelled region, or a non-modal dialog when open. Esc minimises it (it never ends a call)
  and focus returns to the bar. Alt+arrows move it as well as dragging. Connection changes are announced.
- **Words** (`el.dock.*`): `minimise` "Minimise" · `expand` "Expand" · `reconnecting` "Reconnecting…" · `offline`
  "Offline: messages send when you're back".
- **SOLACE:** the messaging dock [01]; the telehealth window and the recorder dock [07].
- **Other apps:** HAVEN guest and host chat, ShopCart customer support, any app with live chat or video calls.

#### `notice` · P0 · S
An inline callout or a page-level banner (info, success, warning, danger). Variants show a record's state, or an
editing mode in progress.
- **Merged from:** banner [01], [12]; notice [10]; alertBanner [09]; connectionBanner [07]; documentStateBanner (→
  `state`) and sandboxModeBar (→ `mode`) [08]; the `banner` block.
- **Simple:** `{ "el": "notice", "tone": "info", "text": "An invitation e-mail is sent when you save." }`
- **Professional:**
```json
[
  { "el": "notice", "variant": "state", "record": "$page.note", "text": "Signed by {$page.note.signedByName} on {datetime:$page.note.signedAt}",
    "actions": [ { "label": "Start addendum", "run": { "transition": "noteFlow.startAddendum", "record": "$page.note" } }, { "label": "History", "to": "note-history" } ] },
  { "el": "notice", "variant": "mode", "title": "Addendum mode", "changes": "$page.draft.changeCount", "saved": "$page.draft.savedAt",
    "actions": [ { "label": "Save addendum", "run": { "procedure": "saveAddendum", "record": "$page.note" } }, { "label": "Discard", "run": { "procedure": "discardAddendum", "record": "$page.note" } } ] }
]
```
- **Props:** `tone` lit · `title` and `text` · `icon` · `actions` items · `dismissible` lit (a remembered key) · `live`
  lit (polite or assertive) · `record` value (state: the tone comes from the state) · `changes` and `saved` values
  (mode).
- **Parts / variants:** `root`, `icon`, `title`, `text`, `meta`, `actions`, `action`, `dismiss` · `inline`, `page`
  (sticky at the top of the page), `state`, `mode` (a sticky bar during an isolated edit).
- **States:** shown; dismissed (remembered); an action running; hidden when there is nothing to say.
- **Keyboard and ARIA:** `role=status` for info, success and state; `role=alert` for danger, on first appearance only.
  An icon and words always go with the colour. Actions are in the tab order.
- **Words** (`el.notice.*`): `dismiss` "Dismiss" · `changes` "{n} changes" · `saved` "Draft saved {time}".
- **SOLACE:** access and load errors [12]; integration side effects [10]; signed, closed and addendum banners [08];
  read-only, locked and connection states [07].
- **Other apps:** ShopCart announcements (it replaces the `banner` block), HAVEN "listing under review", FOUNDRY
  "membership paused", every form with a side effect.

#### `toast` · P0 · S
Brief feedback after an action, with Undo or a link, stacked. It upgrades the runtime's `onDone.toast`, which today is
a string.
- **Merged from:** toast [01], [09]; undoToast and undoToastStack [07]; the plain success dialogs [01]; "undo for 10 s
  instead of a confirm" ([redesign] §4).
- **Simple:** `"onDone": { "toast": "Appointment booked" }` (unchanged)
- **Professional:** `"onDone": { "toast": { "text": "Diagnosis removed", "undo": "defer", "within": 10 } }`. The action
  waits until the toast closes, and is flushed on leaving the page. Alternatives are `"undo": { "run": { "procedure":
  "restoreDiagnosis", "record": "$result" } }` and `"link": { "label": "Download", "to": "$result.url" }`.
- **Props:** `text` · `tone` lit · `undo` (`defer` or a `run`) · `within` lit (seconds, default 10) · `link` object ·
  `retry` (re-run on error).
- **Parts / variants:** `region`, `toast`, `icon`, `text`, `action`, `close`, `timer` · `stack` (up to 4), `single`.
- **States:** entering; paused (on hover or focus); committing (a deferred undo); undone; an error with retry.
- **Keyboard and ARIA:** a polite live region (assertive for errors). F8 moves focus to the newest toast. Timers pause
  while it is focused; under reduced motion it only fades.
- **Words** (`el.toast.*`): `undo` "Undo" · `undone` "Undone" · `retry` "Retry" · `dismiss` "Dismiss".
- **SOLACE:** every reversible action ([redesign] §4): removing a list item or moving a diagnosis [07], archiving a
  record [10], background exports [02].
- **Other apps:** all of them: HAVEN wishlists (the `toggle` undo shares it), the ShopCart cart, VOLT booking cancels.

### Data display

#### `recordBanner` · P0 · M
The identity header of the record you are working on, kept in view. It shows who or what it is, alerts, key facts,
latest values and the next actions.
- **Merged from:** patientBanner [04], [06], [07]; recordBanner [05]; recordHeader [08]; patientContextCard [09];
  chartSummaryCard and vitalChipStrip [07]; the `record` block header.
- **Simple:** `{ "el": "recordBanner", "record": "$page.patient", "title": "{$page.patient.fullName}", "subtitle":
  "{age:$page.patient.dob} · {$page.patient.sex}" }`
- **Professional:**
```json
{ "el": "recordBanner", "record": "$page.patient", "avatar": "{$page.patient.fullName}", "title": "{$page.patient.fullName}",
  "subtitle": "{age:$page.patient.dob} · {$page.patient.sex} · MRN {$page.patient.mrn}", "collapse": "scroll",
  "alerts": [ { "label": "Allergies", "items": "$page.patient.allergies", "item": "{$p.name}", "empty": "No known allergies", "tone": "danger", "max": 3 } ],
  "facts": [ { "label": "DOB", "value": "{date:$page.patient.dob}", "copy": true }, { "label": "PCP", "value": "{$page.patient.pcpName}" } ],
  "badges": [ { "status": "$page.patient.coverageState" } ],
  "metrics": { "items": "$page.patient.latestVitals", "label": "{$p.abbr}", "value": "{$p.value} {$p.unit}", "tone": "$p.tone" },
  "actions": { "transitions": true, "procedures": ["sendIntakeLink"] } }
```
- **Props:** `record` value · `title` and `subtitle` · `avatar` · `alerts` items (label, items value, item row text,
  empty text, tone, max) · `facts` items (label, value, icon, copy) · `badges` items · `metrics` object (items or source,
  label, value, tone, trend, to) · `actions` (the `rowActionMenu` `bar` shape) · `collapse` lit · `children` slot.
- **Parts / variants:** `root`, `avatar`, `title`, `subtitle`, `alerts`, `alert`, `more`, `facts`, `fact`, `copy`,
  `badges`, `metrics`, `metric`, `actions` · `full` (the top of a workspace), `compact` (one line, in the visit header
  and toolbars), `card` (a worklist's selected record), `hover` (inside `hoverCard`).
- **States:**
  - loading (a skeleton of the same height); read-only (actions hidden, with a reason chip);
  - alert overflow ("+N", with the full list on hover or focus); an inactive or deceased tone;
  - stale metrics, marked.
- **Keyboard and ARIA:** a labelled region ("Patient"). Alert chips are buttons that open the full list
  (`aria-describedby`). Copy announces "Copied". Collapsing keeps the heading level.
- **Words** (`el.banner.*`): `more` "+{n} more" · `copy` "Copy {label}" · `copied` "Copied" · `none` "None recorded".
- **SOLACE:** the Patient workspace [05]; the visit header [07], [08]; the encounter dialog [06]; the patient card
  [04]; worklist context cards [09]; row previews.
- **Other apps:**
  - EMBER guests (allergies, visits, notes) on `/host/guests` and a reservation;
  - Fluff pets (temperament, size, stamps) on `/salon/appointments/[id]`;
  - VOLT members on `/desk/members/[id]`; ATLAS travellers on `/ops/departures/[id]`; HAVEN guests and hosts in ops;
    ShopCart `/admin/customers/[id]`.

#### `hoverCard` · P0 · S
A preview of a record, anchored to what you point at, focus or tap. It pins on click and holds facts and a few
actions.
- **Merged from:** hoverCard (chart points [02]; the appointment popover and the "+N" lists [03]); richTooltip and the
  diagnosis and verification hover cards [07].
- **Simple:** `{ "el": "hoverCard", "record": "$a", "title": "{$a.patientName}", "children": [] }`
- **Professional:** `{ "el": "hoverCard", "record": "$a", "title": "{$a.patientName}", "status": "$a.state", "facts": [
  { "label": "Time", "value": "{time:$a.startsAt}–{time:$a.endsAt}" }, { "label": "Service", "value": "{$a.serviceName}" } ],
  "actions": { "transitions": ["checkIn", "cancel"] }, "placement": "auto", "open": "hover" }`
- **Props:** `record` value · `title` · `status` value · `facts` items · `actions` (the `rowActionMenu` shape) ·
  `placement` lit · `open` lit (`hover`, `click`) · `list` (the "+N" items) · `width` lit · `children` slot.
- **Parts / variants:** `trigger`, `card`, `header`, `title`, `status`, `body`, `actions`, `pin`, `arrow` · `card`,
  `list` (overlaps and a day's "+N more"), `point` (a chart point).
- **States:** an opening delay (200 ms; 350 ms to switch, 275 ms to close); pinned; the body loading; disabled actions
  with their reason.
- **Keyboard and ARIA:** it opens on focus too, as a non-modal dialog. Enter or ↓ moves inside, and Esc closes and
  returns focus. On touch, one tap opens it and a second tap follows the link. It is never the only way to an action.
- **Words** (`el.hovercard.*`): `pin` "Keep open" · `close` "Close" · `more` "+{n} more".
- **SOLACE:** scheduler events and "+N" [03]; appointment rows [03]; chart points [02]; patient chips; diagnosis and
  code checks [07].
- **Other apps:** VOLT `/desk/schedule` (a class roster), HAVEN calendar host mode (a reservation bar), ShopCart
  `/admin/orders` rows, FOUNDRY `/reception/bookings`.

#### `timeline` · P1 · M
What happened to a record, in order: who, when, from → to, and why. Entries group by day or kind, repeats fold, and
entries carry actions.
- **Merged from:** timeline (delivery attempts [01], patient events [04]); activityTimeline [03], [05];
  eventTimeline [05], [09]; attemptTimeline [11]; claimTimeline's payer responses [06]; decisionLog (entries you can
  revert) [07]; per-record transition logs [03], [11]; the `timeline` block.
- **Simple:** `{ "el": "timeline", "record": "$page.appointment", "workflow": "appointmentFlow" }` (the workflow
  history, as the block draws it)
- **Professional:**
```json
{ "el": "timeline", "source": { "entity": "PatientEvent", "filter": { "where": { "patient": "$page.patient.id" } } }, "as": "e",
  "at": "occurredAt", "title": "{$e.title}", "actor": "{$e.actorName}", "from": "$e.fromState", "to": "$e.toState", "kind": "$e.category",
  "body": "{$e.note}", "groupBy": "day", "fold": "similar", "live": 30,
  "children": { "items": "$e.attempts", "title": "{$p.channel}: {$p.outcome}" },
  "actions": [ { "label": "Retry", "run": { "procedure": "retryDelivery", "record": "$e" }, "when": "$e.failed" } ] }
```
- **Props:** `record` with `workflow` (history mode), or `source` with `as` · `at` lit · `title`, `body` and `actor`
  row text · `from`, `to` and `kind` row values (states drawn as `status`) · `groupBy` lit (`day`, `kind`, `none`) ·
  `fold` lit · `children` object · `actions` items · `filters` lit · `live` lit.
- **Parts / variants:** `root`, `group`, `entry`, `marker`, `time`, `actor`, `title`, `transition`, `body`,
  `children`, `fold`, `actions`, `more` · `list`, `compact` (panels and popovers), `table`.
- **States:**
  - loading; empty ("No history yet"); error with retry;
  - live (new entries appear without animation, announced politely);
  - folded and unfolded groups; an entry's action running.
- **Keyboard and ARIA:** APG feed of articles with `time` elements. Page Up/Down move between entries. Fold toggles
  are buttons with counts.
- **Words** (`el.timeline.*`): `empty` "No history yet" · `similar` "Show {n} similar events" · `remained` "Remained
  {state} from {from} to {to}" · `present` "Present" · `system` "System" · `ai` "AI".
- **SOLACE:** the patient Timeline tab [05]; appointment history [03]; monitoring events [05], [09]; delivery attempts
  [01], [11]; audit and transitions [02], [11]; claims [06].
- **Other apps:** ShopCart order and return history, HAVEN reservation and claim history, ATLAS booking history, Fluff
  pet visits, any app's notification attempts.

#### `threadList` · P1 · M
A list of conversations with search, filters and unread, starred and draft markers, beside the open `thread`.
- **Merged from:** threadList (the dock and the messages page) [01].
- **Simple:** `{ "el": "threadList", "source": { "entity": "Conversation" }, "title": "{$p.title}", "to": { "page":
  "messages", "params": { "id": "$p.id" } } }`
- **Professional:** `{ "el": "threadList", "source": { "entity": "Conversation" }, "as": "c", "title": "{$c.title}",
  "preview": "{$c.lastMessage}", "time": "lastMessageAt", "unread": "$c.unreadCount", "draft": "$c.hasDraft", "star": {
  "entity": "StarredConversation", "field": "conversation" }, "filters": ["all", "unread", "starred"], "sections":
  "topic", "compose": { "to": "new-message" }, "live": 10 }`
- **Props:** `source`, `as` · `title` and `preview` row text · `time` lit · `avatar` row text · `unread` and `draft` row
  values · `star` (a `toggle` link) · `filters` lit strings · `sections` lit · `to` row link · `compose` object · `live`
  lit.
- **Parts / variants:** `root`, `search`, `filters`, `section`, `item`, `avatar`, `title`, `preview`, `time`, `unread`,
  `star`, `draft`, `attachment`, `empty`, `compose` · `comfortable`, `compact`.
- **States:** loading; empty per filter ("No unread conversations"); error; selected (`aria-current`); live; offline.
- **Keyboard and ARIA:** APG listbox, with the unread count in each name. ↑↓ move, Enter opens. The filters are a
  radiogroup of chips.
- **Words** (`el.threads.*`): `search` "Search conversations" · `unread` "{n} unread" · `draft` "Draft" · `empty` "No
  conversations".
- **SOLACE:** the messaging dock and page [01]; the patient Messages tab ([redesign] §5.2).
- **Other apps:** HAVEN `/hosting/inbox` and `/trips/messages`, ShopCart order chats.

#### `treeView` · P2 · M
A parent → children hierarchy. Each node is a small card or a row, can expand and carries its own actions. A table form
adds numeric columns.
- **Merged from:** treeView and custodyTree [12]; treeTable (cost breakdowns) [02]; the organisation tree (hub →
  clinic → department) [10].
- **Simple:** `{ "el": "treeView", "items": "$page.tree", "title": "{$p.name}" }`
- **Professional:** `{ "el": "treeView", "source": { "entity": "Transfer", "filter": { "where": { "item": "$page.item.id"
  } } }, "parent": "parentId", "as": "n", "title": "{$n.holderName}", "status": "$n.state", "meta": "{date:$n.at}",
  "figures": [ { "label": "Passed on", "value": "{$n.outQty}" }, { "label": "Remaining", "value": "{$n.remainingQty}" }
  ], "expanded": 2, "highlight": "$query.node" }`
- **Props:** `items` or `source` with `parent` lit and `as` · `title` and `meta` row text · `status` row value ·
  `figures` items · `columns` items (table) · `expanded` lit (depth) · `lazy` lit · `actions` items · `highlight` value
  · `to` row link.
- **Parts / variants:** `root`, `node`, `toggle`, `card`, `title`, `meta`, `figures`, `actions`, `children`,
  `connector`, `more`, `breadcrumb` · `cards`, `rows`, `table` (expandable rows with share bars), `flow` (hand-overs
  left to right).
- **States:** loading (three skeleton nodes); empty ("No transfers yet", with the next step); error with retry; lazy
  children ("Load 5 more"); a deep path collapsed past level 3 behind a breadcrumb.
- **Keyboard and ARIA:** APG tree (`aria-level`, `aria-expanded`); the table variant is an APG treegrid.
  - ↑↓ move; → expands or goes to the first child; ← collapses or goes to the parent.
  - Home/End and type-ahead work.
- **Words** (`el.tree.*`): `expand` "Expand" · `collapse` "Collapse" · `loadMore` "Load {n} more" · `empty` "Nothing
  here yet".
- **SOLACE:** the custody chain [12]; the organisation tree [10]; the AI cost breakdown [02].
- **Other apps:** ShopCart `/admin/categories`, the EMBER menu (sections → dishes), ATLAS destinations → trips →
  departures, HAVEN `/ops/categories`.

### Data entry

#### `otpInput` · P0 · S
Type or paste a one-time code, in one box or a box per digit. It submits when complete and offers a resend after a
cooldown. `field` `type: "otp"` draws it in a form.
- **Merged from:** otpInput (the second factor and verification) [01]; the verification code boxes [01]; the
  re-authentication before signing [08].
- **Simple:** `{ "el": "otpInput", "name": "code" }` (6 digits, one field)
- **Professional:** `{ "el": "otpInput", "name": "code", "length": 6, "variant": "segmented", "submit": true, "resend":
  { "run": { "procedure": "resendCode" }, "after": 60 }, "channel": "{$page.challenge.maskedPhone}" }`
- **Props:** `name` input · `length` lit · `submit` lit (on complete) · `resend` object (run, `after` seconds) ·
  `channel` text · `kind` lit (`numeric`, `alphanumeric`).
- **Parts / variants:** `root`, `label`, `box`, `input`, `hint`, `resend`, `timer`, `error` · `single`, `segmented`.
- **States:**
  - empty; typing; verifying;
  - invalid, with a message per server code (expired, wrong, too many tries);
  - cooldown (a countdown); locked; disabled.
- **Keyboard and ARIA:** one labelled group, `autocomplete="one-time-code"` and `inputmode=numeric`.
  - In segments, typing moves on, Backspace moves back, ←/→ move, and a paste fills every box.
  - Errors are linked and announced; the cooldown is not announced every second.
- **Words** (`el.otp.*`): `label` "Verification code" · `sentTo` "Sent to {channel}" · `resend` "Resend code" ·
  `resendIn` "Resend in {time}" · `expired` "This code has expired" · `wrong` "That code isn't right".
- **SOLACE:** sign-in and password reset [01]; the PIN or code before signing [08].
- **Other apps:** two-factor sign-in anywhere (HAVEN, ShopCart); phone checks at ATLAS `/join`; a ticket or check-in
  code typed at the AFTERGLOW door or FOUNDRY `/reception`.

#### `addressBlock` · P0 · M
An address as one group: lines, a region → city cascade and a postal code, with an optional lookup and a one-line
read-only form.
- **Merged from:** addressBlock [04]; the clinic, hub, staff and pharmacy addresses [10]; the dependent state → city
  pickers [11]; address validation [07].
- **Simple:** `{ "el": "addressBlock", "inputs": { "line1": "line1", "city": "city", "postal": "zip" } }`
- **Professional:** `{ "el": "addressBlock", "inputs": { "line1": "addressLine1", "line2": "addressLine2", "region":
  "stateId", "city": "cityId", "postal": "zipCode" }, "country": "US", "regions": { "entity": "State" }, "cities": {
  "entity": "City", "by": "state" }, "postal": "zip5", "lookup": "postalFirst", "verify": { "procedure": "verifyAddress"
  } }`
- **Props:** `inputs` object (`line1`, `line2`, `region`, `city`, `postal`, `country`: form inputs) · `country` lit ·
  `regions` and `cities` sources (dependent) · `postal` lit (`zip5`, `zip9`, `free`) · `lookup` lit · `verify` run ·
  `readOnly` value · `legend` text.
- **Parts / variants:** `root`, `legend`, `line`, `region`, `city`, `postal`, `country`, `verify`, `oneLine` ·
  `stacked`, `inline` (two columns), `oneLine` (read-only).
- **States:**
  - empty; partly filled; the city disabled until a region is chosen (with a hint);
  - invalid, with consistent messages ("Enter a 5-digit ZIP code");
  - verifying; verified or a suggested correction; read-only.
- **Keyboard and ARIA:** a fieldset with a legend and `autocomplete` tokens (address-line1, address-level1,
  address-level2, postal-code). The dependent list announces "City list updated".
- **Words** (`el.address.*`): `line1` "Street address" · `line2` "Apartment, suite (optional)" · `region` "State" ·
  `city` "City" · `postal` "ZIP code" · `pickRegion` "Choose a state first" · `postalInvalid` "Enter a 5-digit ZIP
  code".
- **SOLACE:** registration, pharmacy and subscriber [04]; clinics, hubs and staff [10]; external providers [11].
- **Other apps:** ShopCart and NORDE checkout and `/account/addresses`, ATLAS travellers, Fluff owners (pickup),
  FOUNDRY billing addresses.

#### `insuranceCardEditor` · P0 · L
One policy a person holds with an outside payer: who pays and in which order, what it covers, and a live check of
whether it is active.
- **Merged from:** coverageCard [04], [06]; eligibilityBanner and eligibilityReport [04]; the insurance history and
  snapshot dialogs [04], [06]; "insurance to verify" on Today ([redesign] §2.3).
- **Simple:** `{ "el": "insuranceCardEditor", "record": "$p", "variant": "readOnly" }`
- **Professional:**
```json
{ "el": "insuranceCardEditor", "priority": "priority",
  "inputs": { "payer": "payerId", "member": "memberId", "group": "groupNumber", "plan": "planName", "relationship": "subscriberRelationship", "starts": "startsOn", "ends": "endsOn" },
  "payers": { "entity": "Payer", "hint": "{$p.payerCode}" }, "subscriber": { "fields": ["subscriberName", "subscriberDob", "subscriberAddress"] },
  "costShare": ["copayCents", "coinsurancePct", "deductibleCents"], "images": { "front": "cardFrontId", "back": "cardBackId" },
  "verify": { "procedure": "checkEligibility", "record": "$page.coverage" }, "lastCheck": "$page.coverage.lastCheck", "autoFill": true }
```
- **Props:** `inputs` object · `priority` input · `payers` source (with a hint) · `subscriber` object (shown when the
  relationship isn't self) · `costShare` lit strings (deductible met and left are computed) · `images` object (a
  `fileUpload` pair) · `verify` run · `lastCheck` value · `autoFill` lit (lock the fields the payer fills) · `history`
  to · `status` value.
- **Parts / variants:** `root`, `priority`, `payer`, `ids`, `subscriber`, `costShare`, `images`, `check`, `report`,
  `locks`, `history`, `chip` · `edit`, `readOnly`, `chip` ("Primary ✓ Active").
- **States:**
  - the policy: draft, active, cancelled, entered in error (moved to history after a confirm);
  - the check: idle, needs info (it names the missing field), checking, active with the plan, inactive, error;
  - last checked (relative and absolute time); locked auto-filled fields; read-only.
- **Keyboard and ARIA:** a fieldset per part. The check is a status region, announced on change. Lock badges explain
  themselves in text.
- **Words** (`el.coverage.*`): `primary` "Primary" · `secondary` "Secondary" · `tertiary` "Tertiary" · `check` "Check
  eligibility" · `needs` "Add {field} to check eligibility" · `active` "Active" · `inactive` "Inactive" · `checked`
  "Checked {time}".
- **SOLACE:** the registration insurance step [04]; the encounter insurance snapshot [06]; check-in on Today; claims
  [06].
- **Other apps:** none uses an outside policy today. It would fit a pet-insurance field in Fluff or travel insurance per
  traveller in ATLAS.

#### `codedTermPicker` · P0 · L
Find and pick terms from a coded vocabulary (code and name), one or many, shown as chips with their status: billable,
retired or verified.
- **Merged from:** codedTermPicker [05], [07]; codePicker [11]; lookupDialog [10]; catalogLookupDialog,
  searchPickerDialog, codeLinkDialog and codedTermList [07]; codeChips [06]; drugPicker (→ `steps`) [07]; the diagnosis
  and allergy autocompletes [07].
- **Simple:** `{ "el": "codedTermPicker", "name": "diagnosisCodes", "vocabulary": "icd10" }`
- **Professional:**
```json
{ "el": "codedTermPicker", "name": "diagnosisCodes", "vocabulary": "icd10", "multiple": true, "ordered": true, "max": 12, "variant": "dialog",
  "columns": [ { "label": "Code", "value": "{$p.code}" }, { "label": "Name", "value": "{$p.display}" }, { "label": "Billable", "status": "$p.billable" } ],
  "kinds": ["DIFFERENTIAL", "PROBLEM", "Z_CODE"], "favorites": { "entity": "FavoriteCode" }, "recent": true, "freeText": true,
  "exists": "$page.note.codes" }
```
- **Props:**
  - what to search: `name` input (one or a list) · `vocabulary` lit (a registered search: icd10, cpt, loinc, rxnorm,
    cvx, ucum, snomed, odh) · `source` (an entity catalogue instead);
  - how many: `multiple`, `max`, `ordered`;
  - results: `columns` items · `status` row value · `minChars` lit (2) · `favorites` and `recent`;
  - steps: `kinds` lit (a first "type" step) · `steps` lit (a cascade such as drug → form → strength);
  - extras: `freeText` lit · `exists` value (already on the list) · `replace` value · `emptyAction` object.
- **Parts / variants:** `root`, `input`, `kinds`, `results`, `row`, `code`, `name`, `status`, `match` (the synonym
  note), `best`, `chips`, `chip`, `remove`, `favorites`, `recent`, `empty`, `footer` · `inline` (a combobox), `dialog`
  (a results table with the current item), `chips` (read-only or editable).
- **States:**
  - below the minimum ("Type at least 2 characters"); loading;
  - ranked results: exact code, code prefix, name prefix, then synonyms, with a note ("matched ‘high blood pressure’");
  - no results (free text, or "Add custom …"); error ("Search is unavailable right now", with retry);
  - already on the list (disabled, with the reason); a retired code (warning); the maximum reached; read-only.
- **Keyboard and ARIA:** APG combobox with a listbox or grid popup. ↑↓ Enter Esc work, and the result count is
  announced. Chips are buttons ("Remove E11.9 Type 2 diabetes…"). "Billable" is a word, not a colour. Alt+↑/↓ reorder
  chips.
- **Words** (`el.codes.*`): `minChars` "Type at least {n} characters" · `results` "{n} results" · `none` "No matches" ·
  `billable` "Billable" · `notBillable` "Not billable" · `retired` "Retired code" · `onList` "Already on the list" ·
  `freeText` "Use “{q}” without a code".
- **SOLACE:**
  - diagnoses and the problem list [05], [07]; allergies, medications (as a cascade) and vaccines [07];
  - goals, results and units [05]; CPT on services [06]; order catalogues [07];
  - code sets [11]; occupations and industries [10].
- **Other apps:** ATLAS gateway airport codes, the EMBER allergen list on dishes and guests, ShopCart SKU or tariff
  lookups, the Fluff breed list.

#### `editableList` · P0 · L
A record's child list edited in place, row by row: you add, edit, reorder, inactivate or remove (with undo), and see
each row's history. Each row saves as soon as it is complete.
- **Merged from:**
  - recordGrid, recordCardList, rowPin, dragDeleteZone and dragToDeleteZone (→ delete with undo) [07];
  - recordList and listWithInlineHistory [05]; editableGrid [10];
  - inlineGridEditor, orderedOptionListEditor, groupedListEditor (→ `groupBy`) and requisitionCanvas (→ the P2 print
    layout) [11].
- **Simple:** `{ "el": "editableList", "source": { "entity": "Allergy", "filter": { "where": { "patient":
  "$page.patient.id" } } }, "columns": ["substance", "reaction", "severity"] }`
- **Professional:**
```json
{ "el": "editableList", "source": { "entity": "Allergy", "filter": { "where": { "patient": "$page.patient.id" } } }, "as": "a", "layout": "cards",
  "columns": [ { "field": "substance", "kind": "code", "vocabulary": "allergens", "required": true }, { "field": "reaction" },
               { "field": "severity", "kind": "pills" }, { "field": "onsetOn", "kind": "date", "hide": "sm" } ],
  "create": { "procedure": "addAllergy", "record": "$page.patient" },
  "none": { "field": "noKnownAllergies", "record": "$page.patient", "label": "No known allergies" },
  "inactive": "INACTIVE", "history": { "entity": "AllergyRevision" }, "filters": ["source", "state"], "undo": true }
```
- **Props:**
  - data: `source` and `as` · `columns` items (field lit, label; kind: text, number, select, pills, code, date, unit,
    check, longText, status; `required`, `when`, `disabled` and `hide`);
  - writes: `create` run (with a draft row) · `update` and `remove` runs (the entity's API by default);
  - list rules: `none` object (a "none known" flag, with a confirm) · `inactive` lit · `order` lit · `history` source
    (per row);
  - view: `filters` lit · `groupBy` lit (with group actions) · `layout` lit (`cards`, `table`, `list`) · `undo` lit ·
    `lock` value (read-only, with a reason) · `bulk` lit.
- **Parts / variants:** `root`, `header`, `none`, `filters`, `row`, `draft`, `cell`, `status`, `audit`, `actions`,
  `handle`, `history`, `group`, `add`, `empty` · `cards` (title, code chip, facts), `table`, `list`.
- **States:**
  - loading; empty ("No allergies recorded", with Add); "none known" set;
  - a draft row, not saved until its required fields are filled (leaving it asks);
  - a row saving, saved (a tick), or failed (reverted, with a message); a conflict (changed by someone else);
  - blocked (the flag is on); inactive rows greyed and last; filtered-empty with Clear filter; read-only.
- **Keyboard and ARIA:** each row is a labelled group. In `table`, an APG grid: arrows move between cells, Enter edits,
  Esc cancels. Alt+↑/↓ reorder (drag is never the only way). Row saves are announced.
- **Words** (`el.list.*`): `add` "Add {item}" · `saving` "Saving…" · `saved` "Saved" · `failed` "Couldn't save — retry"
  · `none` "No known {items}" · `inactive` "Inactive" · `history` "History" · `removed` "Removed {item}".
- **SOLACE:**
  - the chart lists in the Patient workspace [05] and in the note's Subjective, Objective and Plan [07], including
    repeated blood pressure readings [07];
  - an orderable's results, option sets and diagnosis keyword groups [11];
  - clinic hours and licences in detail views [10].
- **Other apps:** HAVEN sleeping arrangements and house rules on a listing, EMBER dishes per menu section on
  `/host/menu`, ShopCart product variants (SKU, price, stock), VOLT class types.

#### `fileUpload` · P0 · M
Add files by dropping or browsing, with limits, progress and previews, and duplicates handled. It comes as a field, a
pair of named slots, or chips in a composer.
- **Merged from:** documentUpload [04]; fileDrop [05]; attachmentTray [01]; the file fields [10], [11]; insurance card
  front and back [04]; medication, result and directive uploads [05], [06].
- **Simple:** `{ "el": "fileUpload", "name": "documentId" }`
- **Professional:** `{ "el": "fileUpload", "name": "cardImages", "accept": ["image/*", "application/pdf"], "maxMb": 50,
  "slots": [ { "name": "frontId", "label": "Front of card" }, { "name": "backId", "label": "Back of card" } ],
  "duplicates": "ask", "preview": true }`
- **Props:** `name` input (a file id or a list) · `multiple`, `max`, `maxMb` and `accept` lit · `slots` items (name
  input, label, accept) · `category` input · `duplicates` lit (`ask`, `replace`, `keep`) · `preview` lit.
- **Parts / variants:** `root`, `zone`, `browse`, `file`, `thumb`, `name`, `size`, `progress`, `retry`, `remove`,
  `replace`, `slot`, `error`, `duplicate` · `zone`, `slots`, `chips` (a composer tray), `button`.
- **States:**
  - empty; dragging over; uploading (progress per file);
  - uploaded, with a preview (an image, the first page of a PDF, or an icon);
  - an error per cause (type, size, server); a duplicate prompt (keep both, replace or skip, for all);
  - replacing (cancel keeps the old file); disabled; read-only (view and download).
- **Keyboard and ARIA:** the zone is a button (Enter or Space browses). Each file has a labelled progressbar. Errors and
  completions are announced, file names and sizes read out, and remove buttons say which file.
- **Words** (`el.upload.*`): `drop` "Drop files here or browse" · `limits` "Up to {n} files, {mb} MB each" · `tooBig`
  "{name} is larger than {mb} MB" · `wrongType` "{name} isn't a file type you can add here" · `duplicate` "{name} is
  already here" · `keepBoth` "Keep both" · `replace` "Replace" · `skip` "Skip".
- **SOLACE:** insurance card images and consent forms [04]; the documents tab and uploads [05]; external results [04],
  [06]; chat attachments [01]; fax testing [11].
- **Other apps:** HAVEN listing photos (`/hosting/listings/new`) and claim evidence (`/hosting/reservations/[id]/claim`),
  ShopCart `/admin/products/[id]` images, an ATLAS passport scan, a FOUNDRY application portfolio.

#### `repeater` · P1 · M
None to many sub-forms inside a form (contacts, licences, pharmacies). They are added, removed and ordered with the
parent, and saved with it.
- **Merged from:** repeater and repeaterField [10]; repeatableCardList (insurance priorities, pharmacies, emergency
  contacts, guarantors, care team) [04].
- **Simple:** `{ "el": "repeater", "name": "emergencyContacts", "fields": ["name", "relationship", "phone"] }`
- **Professional:** `{ "el": "repeater", "name": "licenses", "fields": ["type", "state", "number", "expiresOn"], "max":
  10, "add": "Add licence", "summary": "{$p.type} · {$p.state} · exp {date:$p.expiresOn}", "ordered": "priority",
  "requiredWhen": "$form.isClinical", "removeConfirm": true }`
- **Props:** `name` input (a list of objects) · `fields` lit strings or items · `min` and `max` lit · `add` text ·
  `summary` row text (the collapsed line) · `ordered` lit (a priority renumbered on move or remove) · `requiredWhen`
  value · `removeConfirm` lit.
- **Parts / variants:** `root`, `item`, `summary`, `fields`, `move`, `remove`, `add`, `empty`, `error` · `cards`,
  `rows`, `accordion`.
- **States:** empty (a placeholder card, "Add a pharmacy"); the maximum reached; an invalid item (the form's summary
  links into it); removing (confirm); read-only.
- **Keyboard and ARIA:** each item is a fieldset with a numbered legend ("Contact 2 of 3"). Move up and down are
  buttons. Focus goes to a new item's first field, and removal is announced.
- **Words** (`el.repeater.*`): `add` "Add {item}" · `remove` "Remove {item}" · `item` "{item} {i} of {n}" · `max` "Up
  to {n}".
- **SOLACE:** pharmacies, emergency contacts and guarantors at registration [04]; staff licences [10]; the care team
  [05].
- **Other apps:** ATLAS travellers on a booking (one to four: names, dates of birth, passports), FOUNDRY application
  team members, dietary notes for an EMBER large party.

#### `frequencyInput` · P1 · M
How often something happens: a preset, "as needed", once, or a custom rate. It takes a duration and shows the totals
it implies.
- **Merged from:** dosageFrequencyInput and dosingSchedule (the derived dispense quantity and supply days) [07]; task
  and reminder recurrence [05].
- **Simple:** `{ "el": "frequencyInput", "name": "frequency" }`
- **Professional:** `{ "el": "frequencyInput", "inputs": { "preset": "frequency", "times": "timesPerPeriod", "period":
  "periodUnit", "duration": "durationDays", "asNeeded": "prn" }, "presets": "dosing", "derive": { "quantity":
  "dispenseQty", "per": "$form.dosePerTake" } }`
- **Props:** `inputs` object · `presets` lit (a named list: dosing, reminders, bookings) · `derive` object · `allow`
  lit (once, asNeeded, custom) · `max` lit.
- **Parts / variants:** `root`, `presets`, `custom`, `times`, `period`, `duration`, `derived`, `error` · `full`,
  `compact`.
- **States:** a preset; custom ("Enter how many times per day"); as needed; once; derived totals, read-only, showing how
  they were computed; invalid; read-only.
- **Keyboard and ARIA:** a fieldset with a legend. Presets are a radiogroup, and numbers are spinbuttons with units.
  Derived totals are live text.
- **Words** (`el.frequency.*`): `asNeeded` "As needed" · `once` "Once" · `every` "Every {n} {unit}" · `times` "{n} times
  per {unit}" · `for` "for {n} days" · `total` "Total: {qty}".
- **SOLACE:** medications (history and prescribing) and vaccination schedules [07]; care tasks [05].
- **Other apps:** recurring FOUNDRY room bookings, a VOLT class series, weekly EMBER seatings, Fluff "groom every 6
  weeks" reminders, HAVEN scheduled messages.

#### `questionnaireForm` · P1 · L
Fill in or read a scored questionnaire, drawn from its definition. Questions come as a matrix or one by one, with a
live total, its band and progress.
- **Merged from:** questionnaireForm (screenings) [05], [07]; triStateCheck (→ a yes/no/unknown matrix) and the review
  of systems grid [07]; intake forms [04].
- **Simple:** `{ "el": "questionnaireForm", "definition": "$page.instrument", "name": "answers" }`
- **Professional:** `{ "el": "questionnaireForm", "definition": "$page.instrument", "name": "answers", "score": true,
  "bands": "$page.instrument.bands", "progress": true, "variant": "card" }`
- **Definition:** items with an id, text and kind (single, multi, number, text, matrix, tristate); options with a value,
  label and score; rows for a matrix; `showWhen`; thresholds by sex; bands with max, label and tone.
- **Props:** `definition` value · `name` input · `score` lit · `bands` value · `progress` lit · `readOnly` value.
- **Parts / variants:** `root`, `header`, `progress`, `item`, `question`, `options`, `option`, `matrix`, `row`,
  `total`, `band`, `note` · `form`, `card` (a collapsible summary with the answers), `viewer` (read-only).
- **States:** unanswered; partial ("6 of 9 answered"); complete, with a total and band; invalid (required unanswered on
  submit); read-only; definition missing.
- **Keyboard and ARIA:** each question is an APG radiogroup (or a set of checkboxes) whose legend is the question. A
  matrix is a table of radiogroups with each question as its row header. A tri-state cycles with Space and says its
  state. The total is announced politely.
- **Words** (`el.questionnaire.*`): `progress` "{answered} of {total} answered" · `total` "Total {score}" · `reported`
  "Reported" · `denied` "Denied" · `notAsked` "Not asked".
- **SOLACE:** screenings for depression, anxiety, alcohol, social needs and daily living [05], [07]; the review of
  systems [07]; intake [04].
- **Other apps:** a VOLT health questionnaire at `/join`, a Fluff pet behaviour intake, FOUNDRY application questions,
  an AFTERGLOW post-show survey, EMBER feedback after a visit.

#### `matchPicker` · P1 · M
Resolve items to the right record or code. Each item gets ranked candidates with their evidence. Pick one, keep the
original, create new, or search everything.
- **Merged from:** codeMatchPicker, codeReconciliationDialog, candidateReviewDialog, consensusResultPicker and the
  mapping step of orderBasketReview [07]; matchCandidateList and mappingTable [09]; the column-mapping step of
  `importWizard` [10].
- **Simple:** `{ "el": "matchPicker", "name": "patientId", "candidates": "$page.fax.patientCandidates", "label":
  "{$p.name}", "score": "$p.score" }`
- **Professional:** `{ "el": "matchPicker", "variant": "rows", "items": "$page.allergies", "item": "{$p.text}", "name":
  "codes", "candidates": "$p.candidates", "label": "{$p.code} {$p.display}", "score": "$p.score", "evidence":
  "$p.reasons", "keep": "Keep as typed", "create": { "label": "New catalogue item", "run": { "procedure":
  "createCatalogItem" } }, "search": { "vocabulary": "allergens" }, "autoPick": 0.98 }`
- **Props:** `items` value (row mode) · `item` row text · `name` input · `candidates` value · `label` row text · `score`
  row value (drawn as a `meter` pill) · `evidence` row value (exact code, name or type; model votes) · `keep` text ·
  `create` object · `search` (a `codedTermPicker` fallback) · `autoPick` lit · `lock` row value with a reason.
- **Parts / variants:** `root`, `item`, `source`, `candidates`, `candidate`, `score`, `evidence`, `keep`, `create`,
  `search`, `summary` · `single` (radio cards), `rows` (a mapping table), `accordion` (one term at a time).
- **States:** loading candidates; none found (search or create); auto-picked (marked, and changeable); locked with a
  reason; ready and not-ready counts; confirming replacements.
- **Keyboard and ARIA:** an APG radiogroup per item, whose legend is the source text. Evidence is text, and ↑↓ move
  between candidates. It reads "current X, suggested Y".
- **Words** (`el.match.*`): `keep` "Keep “{text}”" · `searchAll` "Search all" · `create` "Create new" · `auto` "Picked
  automatically" · `score` "{pct}% match" · `ready` "{n} of {total} ready".
- **SOLACE:** allergy, medication and diagnosis code checks [07]; fax patient, provider and type matching [09];
  linking orders to system tests [09]; order confirmation [07]; import mapping [10].
- **Other apps:** a ShopCart supplier feed mapped to products and categories, the mapping step of every
  `importWizard`, HAVEN listings imported from another channel.

#### `reconcileList` · P1 · M
Bring items from one list into another. Each item is new, an update (old → new per field), a reactivation, or already
there. You choose, then apply.
- **Merged from:** reconcileList [04]; exportReview and diffRow, aiExclusionsBanner, importExportDialog and the master
  list import and export dialogs [07]; medication reconciliation.
- **Simple:** `{ "el": "reconcileList", "items": "$page.proposed", "title": "{$p.label}", "apply": { "procedure":
  "applyToMasterList", "record": "$page.patient" } }`
- **Professional:** `{ "el": "reconcileList", "items": "$page.proposed", "title": "{$p.label}", "kind": "$p.kind",
  "diff": "$p.changes", "source": "{$p.sourceLabel}", "groupBy": "section", "excluded": { "items": "$page.aiExcluded",
  "reason": "{$p.reason}" }, "target": { "entity": "Medication", "filter": { "where": { "patient": "$page.patient.id" } }
  }, "apply": { "procedure": "applyToMasterList", "record": "$page.patient" } }`
- **Props:** `items` value · `title` row text · `kind` row value (new, update, reactivate, exists) · `diff` row value
  (field, before, after) · `source` row text · `excluded` object · `target` source (shown in a tab) · `apply` run ·
  `groupBy` lit.
- **Parts / variants:** `root`, `group`, `item`, `kind`, `diff`, `before`, `after`, `source`, `excluded`, `include`,
  `target`, `footer`, `count` · `list`, `grouped`.
- **States:** loading; nothing to bring over; all or some selected; existing rows disabled with a reason; applying;
  partial failure per item; applied.
- **Keyboard and ARIA:** a checkbox list with group headings and a tri-state select-all. Changes read "Dose: 10 mg, now
  20 mg", and counts are live.
- **Words** (`el.reconcile.*`): `new` "New" · `update` "Update" · `reactivate` "Reactivate" · `exists` "Already on the
  list" · `apply` "Apply {n}" · `excluded` "{n} left out by AI".
- **SOLACE:** importing from and exporting to master lists in the note [07] and the record [04], [05]; medication
  reconciliation; importing external results [06].
- **Other apps:** ShopCart supplier price and stock updates, HAVEN listing sync from another channel, contact imports in
  any app.

#### `paymentMethodPicker` · P1 · M
Choose how money is collected: in person (cash, cheque), a payment link (e-mail or SMS), or a card reader. Each option
shows whether it is available.
- **Merged from:** paymentMethodPicker (add payment, online payment, terminals) [06].
- **Simple:** `{ "el": "paymentMethodPicker", "name": "methodId" }`
- **Professional:** `{ "el": "paymentMethodPicker", "name": "methodId", "methods": { "entity": "PaymentMethod" },
  "devices": { "entity": "PaymentDevice", "status": "$p.status" }, "device": "deviceId", "reference":
  "referenceNumber", "contacts": "$page.patient" }`
- **Props:** `name` input · `methods` source (kind: manual, link, terminal; whether a reference is needed) · `devices`
  source with a status · `device` and `reference` inputs · `contacts` value (e-mail, phone, SMS consent).
- **Parts / variants:** `root`, `group`, `method`, `device`, `status`, `reference`, `consent`, `empty` · `cards`
  (grouped by kind), `select`.
- **States:**
  - none configured (an admin hint); SMS not allowed (e-mail offered inline);
  - a device offline or busy (a `checkStatus`); a reference shown only when it is needed; disabled.
- **Keyboard and ARIA:** an APG radiogroup with a legend per kind. Warnings are tied to their options
  (`aria-describedby`).
- **Words** (`el.payment.*`): `manual` "In person" · `link` "Send a payment link" · `terminal` "Card reader" · `offline`
  "Offline" · `noSms` "No SMS consent: send by e-mail instead".
- **SOLACE:** payments, online payments, deposits and refunds [06]; checkout on Today.
- **Other apps:** ShopCart admin cash-on-delivery collection (`/admin/payments`), EMBER deposits for large parties,
  FOUNDRY day passes, VOLT desk sales.

#### `quickPickOverlay` · P1 · M
Add a saved favourite, or a set of them, in one step. The list is searchable and filters by owner, and the current
item can be saved as a favourite.
- **Merged from:** quickPickOverlay (the favourites overlay), smart phrases and note templates [07]; the kit
  `thread`'s quick-replies tray, made general.
- **Simple:** `{ "el": "quickPickOverlay", "source": { "entity": "FavoriteOrder" }, "label": "{$p.name}", "add": {
  "procedure": "addFavoriteToNote", "record": "$page.note" } }`
- **Professional:** `{ "el": "quickPickOverlay", "source": { "entity": "FavoriteOrder", "filter": { "where": { "kind":
  "LAB" } } }, "label": "{$p.name}", "details": "{$p.instructions}", "owner": "ownerName", "sets": { "entity":
  "FavoriteSet" }, "add": { "procedure": "addFavoriteToNote", "record": "$page.note" }, "save": { "label": "Add current
  item to favourites", "run": { "procedure": "saveFavorite" } }, "exists": "$page.note.orderCodes" }`
- **Props:** `source` and `as` · `label` and `details` row text · `owner` lit (filter by owner, "5 of 8 providers") ·
  `sets` source · `add` run · `save` object · `exists` value · `star` (a `toggle`).
- **Parts / variants:** `trigger`, `panel`, `search`, `owners`, `tabs`, `item`, `details`, `owner`, `added`, `set`,
  `save`, `empty` · `popover` (beside a section header), `sheet`, `step` (a type chooser first).
- **States:** loading; empty ("No favourites yet", with how to add some); filtered-empty; already added (a check mark);
  adding; error.
- **Keyboard and ARIA:** a non-modal dialog with a multi-select APG listbox. ↑↓ move and Enter adds; Esc closes and
  returns focus. The owner is text, and the star is a toggle (`aria-pressed`).
- **Words** (`el.quickpick.*`): `title` "Favourites" · `owners` "{n} of {total} people" · `save` "Save as favourite" ·
  `added` "Added" · `empty` "No favourites yet".
- **SOLACE:** favourite diagnoses, labs, imaging, procedures, referrals, medications and vaccines in the note [07]; note
  templates.
- **Other apps:** HAVEN `/hosting/quick-replies`, Fluff service bundles ("full groom and nails"), EMBER set menus,
  ShopCart bundles.

#### `duplicateGuard` · P1 · S
While a record is being created, show likely duplicates. The user can open one, link to it, or continue with a reason.
- **Merged from:** duplicateCheck and "credentials already registered" [04]; duplicateGuardBanner [11].
- **Simple:** `{ "el": "duplicateGuard", "entity": "Patient", "match": [["fullName", "dob"]] }`
- **Professional:** `{ "el": "duplicateGuard", "entity": "Patient", "match": [["fullName", "dob"], ["phone"],
  ["email"]], "label": "{$p.fullName}", "hint": "{date:$p.dob} · {$p.phone}", "actions": [ { "label": "Open", "to": {
  "page": "patient", "params": { "id": "$p.id" } } }, { "label": "Link as dependant", "run": { "procedure":
  "linkDependant", "record": "$p" } } ], "continue": { "reason": true } }`
- **Props:** `entity` lit · `match` lit (sets of fields, any of them) · `label` and `hint` row text · `actions` items ·
  `continue` object (a reason, audited).
- **Parts / variants:** `root`, `title`, `match`, `candidate`, `why`, `actions`, `continue` · `inline` (under the
  fields), `dialog` (on submit).
- **States:** checking (debounced as fields fill); none (hidden); matches; continued with a reason; error (a notice
  that the check was skipped).
- **Keyboard and ARIA:** a status region, announced when matches appear. Each candidate is a group with its reason
  ("same name and date of birth").
- **Words** (`el.duplicate.*`): `title` "This may already exist" · `why` "Same {fields}" · `continue` "Continue anyway"
  · `reason` "Why is this a different {item}?".
- **SOLACE:** patient registration [04]; staff and providers [10]; custom lab tests [11].
- **Other apps:** Fluff owners and pets (no two pets with one name), FOUNDRY applications (one open at a time), VOLT
  members created at the desk, ATLAS travellers, ShopCart customers.

### Scheduling and time

#### `resourceScheduler` · P0 · L
Events on resources over time: day, week, month, resource columns or a timeline. You click free time, drag to create,
move or resize, and edit an availability layer. It shares date maths, ranges and time-zone handling with `calendar`;
`calendar` stays the date picker and the stay calendar.
- **Merged from:** resourceScheduler (appointments, availability, the "month × hours" reschedule grid) and the weekly
  availability blocks [03]; "schedule by provider" on Today ([redesign] §5.1); dragging from the waitlist ([redesign]
  §5.5).
- **Simple:** `{ "el": "resourceScheduler", "source": { "entity": "Appointment" }, "start": "startsAt", "end":
  "endsAt", "title": "{$p.patientName}" }` (the viewer's week)
- **Professional:**
```json
{ "el": "resourceScheduler", "view": "resourceDay", "views": ["resourceDay", "week", "month", "agenda"],
  "resources": { "entity": "Provider", "label": "{$p.name}", "colorBy": "id" }, "resource": "providerId",
  "source": { "entity": "Appointment" }, "as": "a", "start": "startsAt", "end": "endsAt",
  "title": "{$a.patientInitials} · {$a.serviceName}", "status": "$a.state", "to": { "page": "appointment", "params": { "id": "$a.id" } },
  "availability": { "entity": "Availability", "rules": "weekly" }, "blackouts": { "entity": "ClinicHoliday" },
  "slot": 15, "snap": 5, "hours": "auto", "zone": "$page.clinic.timezone", "now": true,
  "create": { "to": "book" }, "move": { "procedure": "reschedule", "reason": true }, "resize": { "procedure": "changeLength" },
  "drop": { "source": { "entity": "WaitlistEntry" }, "procedure": "bookFromWaitlist" },
  "menu": { "transitions": true }, "edit": "availability" }
```
- **Props:**
  - resources: `resources` object (entity or source, label row text, avatar, colorBy) · `resource` lit;
  - events: `source` and `as` · `start` and `end` lit · `title` and `subtitle` row text · `status` and `flags` row
    values · `to` row link;
  - time: `availability` (source and rules: weekly or instances) · `blackouts` source (full or part day, label, tone) ·
    `view` and `views` lit (`day`, `week`, `workWeek`, `month`, `resourceDay`, `timeline`, `agenda`) · `slot` and
    `snap` lit (minutes) · `hours` lit (`auto` or a range) · `zone` value · `now` lit · `maxStack` lit (2);
  - actions: `create` (a page or a run on a free slot) · `move` and `resize` runs (with a reason) · `edit` lit
    (`availability`: drag blocks) · `drop` object (items from outside) · `hover` slot (a `hoverCard`) · `menu` (the
    `rowActionMenu` shape) · `readOnly` value.
- **Parts / variants:** `root`, `toolbar`, `header`, `resource`, `allDay`, `grid`, `time`, `slot`, `free`, `event`,
  `ghost`, `stack`, `more`, `availability`, `blackout`, `now`, `selection`, `legend`, `agenda`, `empty` · `grid`,
  `timeline` (rows of resources or days, columns of hours: the reschedule layout), `agenda` (a list by day, on phones).
- **States:**
  - loading per range (a skeleton, keeping the previous range); no resource chosen (guidance);
  - no availability, saying why (no service duration, no rules, a holiday);
  - past (dimmed, read-only); a conflict while dragging (highlighted, with the reason); read-only;
  - many resources (virtualised and grouped columns); offline.
- **Kept from the reference app:**
  - overlapping events stack up to `maxStack`, then "+N";
  - cancelled events and "moved from here" ghosts sit behind active ones;
  - free time is drawn only when a duration is known; blackouts remove free time but never events;
  - drag-create snaps to 5 minutes, can't start inside a block and stops at the next one; today takes input from now
    on.
- **Keyboard and ARIA:** APG grid (rows are times, cells are slots).
  - Arrows move by slot or day, and Shift+arrows extend a selection.
  - Enter opens or creates, Delete on an availability block asks to remove it, and Esc closes popovers.
  - Each event is named ("JD, 9:00–9:30, Booked, In person").
  - Cancelled, ghost and no-show events carry icons or patterns, not only colour.
  - On touch, a tap opens the hover card and a long press the menu.
- **Words** (`el.scheduler.*`): `today` "Today" · `now` "Now" · `more` "+{n} more" · `free` "Free {start}–{end}" ·
  `noAvailability` "No availability: {reason}" · `conflict` "Overlaps {title}" · `event` "{title}, {start}–{end},
  {status}".
- **SOLACE:** the appointments and availability pages and rescheduling [03]; schedule by provider on the front-desk
  Today; telehealth sessions; booking rooms and equipment.
- **Other apps:**
  - Fluff `/salon/appointments` (groomers as columns, Blocks as unavailable time);
  - VOLT `/desk/schedule` (rooms or coaches across the week); FOUNDRY `/reception/bookings` (rooms);
  - EMBER `/host/seatings` (seatings on a timeline); ATLAS `/ops/schedule` (departures by guide, as multi-day bars);
  - HAVEN `/hosting/calendar` for several listings (a timeline of listings by night).

#### `slotPicker` · P0 · M
Pick one open time from computed availability: a strip of days, the day's slots, holidays and a "next free" hint. It
reads a server slots query, a scheduling capability like HAVEN's stay capability.
- **Merged from:** slotPicker [03], [06]; the slot selector, public reschedule and appointment summary pages [03].
- **Simple:** `{ "el": "slotPicker", "name": "startsAt", "slots": { "resource": "$form.providerId", "service":
  "$form.serviceId" } }`
- **Professional:** `{ "el": "slotPicker", "name": "startsAt", "slots": { "resource": "$form.providerId", "service":
  "$form.serviceId" }, "days": 7, "min": "today", "zone": "$page.clinic.timezone", "density": true, "doubleBook":
  "$page.viewer.canDoubleBook", "next": true }`
- **Props:** `name` input (date-time) · `slots` object (resource, service, duration values) · `days` lit · `min` and
  `max` values · `zone` value · `density` lit · `doubleBook` value · `next` lit · `prompt` text.
- **Parts / variants:** `root`, `days`, `day`, `prev`, `next`, `slots`, `slot`, `density`, `holiday`, `zone`, `empty`,
  `selected` · `grid`, `list` (phones), `month` (the month's days with free counts).
- **States:**
  - waiting for inputs ("Choose a service to see times"); loading;
  - no slots that day ("Next free: Thu 30 Oct"); holiday rows (a warning);
  - taken slots, shown with their density when double booking is allowed; selected; disabled (view mode).
- **Keyboard and ARIA:** the days are a toolbar of buttons with full dates (←/→ between days). The slots are an APG
  radiogroup (arrows move, Space picks). Density is said in words ("2 of 3 booked").
- **Words** (`el.slots.*`): `pickService` "Choose a service to see times" · `none` "No times on {date}" · `next` "Next
  free: {date}" · `holiday` "{name}: closed" · `taken` "{n} booked" · `zone` "Times in {zone}".
- **SOLACE:** the booking drawer, rescheduling and the public appointment page [03]; the time slot of a service [06];
  walk-ins.
- **Other apps:** VOLT `/schedule`, FOUNDRY `/member/book`, Fluff `/book`, EMBER `/reserve` (a seating), the minimal
  `booking` app.

#### `periodPicker` · P0 · M
One control for "which period": a granularity, ‹ › steps, Today, presets and a custom range, kept in the URL.
- **Merged from:** periodPicker (dashboards, reports, the month stepper) [02]; periodNavigator [03], [05];
  datePeriodPicker [06]; rangeChips (→ `chips`) [02].
- **Simple:** `{ "el": "periodPicker", "param": "period" }` (day, week or month, with ‹ › and Today)
- **Professional:** `{ "el": "periodPicker", "param": "period", "units": ["day", "week", "month", "year", "custom"],
  "presets": ["today", "7d", "30d", "90d", "ytd", "all"], "compare": ["previous", "lastYear"], "min": "2023-01-01",
  "max": "today", "zone": "$page.clinic.timezone" }`
- **Props:** `param` lit (or `from` and `to` inputs in a form) · `units` lit · `presets` lit · `compare` lit (and
  `compareParam`) · `min` and `max` values · `zone` value · `weekStart` lit.
- **Parts / variants:** `root`, `units`, `unit`, `prev`, `next`, `label`, `today`, `presets`, `preset`, `custom`,
  `calendar`, `compare`, `zone`, `apply` · `segmented` (units, ‹ label ›, Today), `compact` (one button and a popover),
  `stepper` (one unit), `chips` (presets only).
- **States:** a custom range drafted, then applied (Apply or Cancel); at a limit (the arrow disabled, with the reason);
  the page loading (it keeps working and cancels the old request); an invalid range. Today keeps the granularity.
- **Keyboard and ARIA:**
  - a group named "Period"; the arrows are named "Previous week" and "Next week";
  - the label is a button ("Choose dates, currently 26 Oct – 1 Nov"); ←/→ step while it has focus;
  - the new range is announced; the calendar follows the APG date picker.
- **Words** (`el.period.*`): `today` "Today" · `prev` "Previous {unit}" · `next` "Next {unit}" · `custom` "Custom
  range" · `compare` "Compare with {what}" · `all` "All time" · `zone` "Times in {zone}".
- **SOLACE:** schedule and availability headers [03]; dashboards, reports and AI analytics [02]; encounter and service
  work lists [06]; remote-monitoring vitals [05]; audit [02], [11].
- **Other apps:** VOLT `/desk/schedule`, FOUNDRY `/reception/bookings`, EMBER `/host` (pick a night), HAVEN
  `/hosting/earnings` and `/hosting/insights`, the ShopCart `/admin` dashboard, ATLAS `/ops/schedule`.

#### `weeklyHours` · P1 · M
A weekly template of hours: each weekday gets one or more ranges, which can be copied to other days. It has an
effective date range and exceptions.
- **Merged from:** the weekly template ("today a weekly template is 5–7 separate rows") and the availability drawer
  [03]; clinic hours [10].
- **Simple:** `{ "el": "weeklyHours", "name": "hours" }`
- **Professional:** `{ "el": "weeklyHours", "name": "hours", "ranges": 3, "kinds": ["available", "unavailable"],
  "effective": { "from": "startsOn", "to": "endsOn" }, "exceptions": "exceptions", "zone": "$page.clinic.timezone",
  "step": 15 }`
- **Props:** `name` input (a structured week) · `ranges` lit (most per day) · `kinds` lit · `effective` object ·
  `exceptions` input · `zone` value · `step` lit.
- **Parts / variants:** `root`, `day`, `toggle`, `range`, `from`, `to`, `add`, `copy`, `effective`, `exceptions`,
  `summary`, `error` · `grid`, `summary` (one line per day, read-only).
- **States:** a closed day; overlapping ranges (error); an overnight range (marked); unsaved; read-only; "Changes apply
  from Mon 3 Nov".
- **Keyboard and ARIA:** a table with the days as row headers and time fields. Copy buttons say what they do ("Copy
  Monday to all weekdays"), and errors are linked per row.
- **Words** (`el.hours.*`): `closed` "Closed" · `add` "Add hours" · `copy` "Copy to…" · `overlap` "These hours overlap"
  · `overnight` "Ends next day".
- **SOLACE:** provider availability templates [03]; clinic opening hours [10].
- **Other apps:** Fluff groomer hours (with Blocks as exceptions), VOLT studio hours, FOUNDRY reception and room hours,
  EMBER opening nights.

### Documents and media

#### `documentViewer` · P0 · M
Look at a PDF or an image without leaving the work. You page through, zoom, download, print, go full screen,
regenerate or send. A set of documents gets tabs or "1 of n".
- **Merged from:** documentViewer [01], [05], [06]; pdfViewer and pdfViewerDialog [07], [09]; documentViewerCard [08];
  documentChip (→ `chip`) [05]; diagramViewer (→ diagram content, P2) [07].
- **Simple:** `{ "el": "documentViewer", "src": "$page.document.fileUrl", "title": "{$page.document.name}" }`
- **Professional:** `{ "el": "documentViewer", "variant": "pane", "documents": { "source": { "entity": "Document",
  "filter": { "where": { "note": "$page.note.id" } } }, "label": "{$p.name}", "src": "fileUrl", "group": "category" },
  "generate": { "procedure": "generateVisitSummary", "record": "$page.note" }, "stale": "$page.note.pdfOutOfDate",
  "actions": ["download", "print", "fullscreen", "newTab", "send"] }`
- **Props:** `src` value (fetched with the session) or `documents` object · `title` · `meta` items · `generate` run ·
  `stale` value · `actions` lit (`send` opens `sendDialog`) · `page` lit.
- **Parts / variants:** `root`, `toolbar`, `title`, `meta`, `tabs`, `nav`, `page`, `canvas`, `zoom`, `download`,
  `print`, `fullscreen`, `generate`, `stale`, `empty`, `error`, `chip` · `dialog`, `pane` (beside a review, or a side
  panel), `card` (inline with its toolbar), `page`, `chip` (an attachment that opens the dialog).
- **States:**
  - loading; not generated (Generate); generating (real progress, through `jobProgress`);
  - out of date ("The note changed after this PDF", with Regenerate);
  - error ("Couldn't load — Regenerate", with guidance for the viewer's role);
  - no content ("No lab orders for this note"); no preview (download instead); read-only.
- **Keyboard and ARIA:** APG dialog. The frame or image has a title or alt text. ←/→ or Page Up/Down turn pages, +/−
  zoom, and Esc closes and returns focus. Toolbar buttons are named.
- **Words** (`el.viewer.*`): `page` "Page {i} of {n}" · `generate` "Generate" · `regenerate` "Regenerate" · `stale` "Out
  of date" · `unavailable` "Preview not available" · `download` "Download" · `print` "Print".
- **SOLACE:**
  - the documents tab and result reports [05]; order PDFs, invoices, receipts and the visit summary [06];
  - completed note PDFs [07], [08]; fax review [09]; notification attachments [01].
- **Other apps:** ShopCart invoices and shipping labels, HAVEN claim evidence and receipts, ATLAS itineraries,
  AFTERGLOW tickets, a FOUNDRY membership agreement.

#### `sectionedDocumentEditor` · P0 · L
Edit one long structured record as sections: navigation with progress dots, cards of fields and lists, autosave, and a
live preview beside it.
- **Merged from:**
  - sectionedDocumentEditor, sectionNav, sectionNavPills, examSystemList (→ a `findings` section) and stepHost
    (partly) [07];
  - documentPreview (click a field to edit it; narration mode) [07], [09]; documentComposer (→ `steps`) [09];
  - autosaveIndicator [06]; the care plan and letter editors.
- **Simple:** `{ "el": "sectionedDocumentEditor", "record": "$page.note", "sections": [ { "id": "hpi", "label": "History
  of present illness", "fields": ["hpi"] }, { "id": "plan", "label": "Plan", "fields": ["planText"] } ] }`
- **Professional:**
```json
{ "el": "sectionedDocumentEditor", "record": "$page.note", "mode": "$page.note.editMode",
  "groups": [ { "id": "subjective", "label": "Subjective", "sections": [
      { "id": "cc", "label": "Chief complaint", "fields": ["chiefComplaint"], "required": true },
      { "id": "allergies", "label": "Allergies", "children": [] },
      { "id": "exam", "label": "Exam", "kind": "findings", "items": "$page.examSystems", "normal": "{$p.normalText}" } ] } ],
  "autosave": { "every": 3, "blur": true }, "preview": { "template": "visitNote", "sync": "focus" },
  "split": { "ratio": 60, "remember": "note" }, "draft": [], "toolbar": [] }
```
- **Props:** `record` value · `groups` items (id, label, sections) or `sections` items (id, label, icon, `fields`,
  `children` slot, `kind` lit: fields, findings or list; `required`, `when` and `readOnly` values) · `autosave` object
  · `preview` object · `split` (a `splitPane`) · `mode` value (edit, review, readOnly) · `draft` slot (an
  `aiSuggestionReview` `draft`) · `toolbar` slot · `steps` lit (the composer: capture → form → preview → sign and send).
- **Parts / variants:** `root`, `tabs`, `nav`, `navItem`, `dot`, `section`, `sectionHeader`, `body`, `findings`,
  `preview`, `save`, `lock`, `toolbar` · `tabs` (major parts as tabs with section chips), `scroll` ("View all": one long
  page with a scroll-spy rail), `compact` (on phones the nav is a select and the preview a sheet).
- **States:**
  - loading (a skeleton); saving, saved ("Saved · 10:42") or an error with retry, per field and overall;
  - offline (changes queued); a conflict (another user edited: compare and keep); locked by another user (read-only,
    saying who);
  - read-only (a summary rendering); an empty section ("No allergies added"); required parts missing (a dot and a
    count);
  - an AI draft waiting (the review bar).
- **Keyboard and ARIA:** APG tabs for the parts, and a labelled `nav` landmark with `aria-current` for the sections.
  The preview is labelled as a preview, not a second form. The save status is a polite live region. Alt+↑/↓ jump
  between sections, and the splitter follows the APG window splitter.
- **Words** (`el.editor.*`): `saving` "Saving…" · `saved` "Saved · {time}" · `offline` "Offline — changes save when
  you're back" · `conflict` "{name} changed this" · `locked` "Being edited by {name}" · `empty` "Nothing recorded" ·
  `normal` "Normal" · `fillNormal` "Fill empty with normal".
- **SOLACE:** the visit note (Subjective, Objective, Assessment, Plan, Info and preview) [07]; addendum edits [08]; care
  plans [05]; official letters and work notes [09].
- **Other apps:**
  - the HAVEN listing editor (`/hosting/listings/[id]`: photos, description, amenities, rules and prices, with a live
    preview);
  - EMBER `/host/menu` (sections → dishes, with the printed menu as preview);
  - a Fluff report card (coat, nails, ears, behaviour, with "all good" fill and the owner's preview);
  - an ATLAS itinerary (one section per day).

#### `embeddedFrame` · P1 · S
Show a partner's page inside the app with a short-lived token, a title and loading and error states. Local data
refreshes when it closes.
- **Merged from:** embeddedPartnerFrame (e-prescribing) and the content of the telehealth window [07]; payer portals
  [07].
- **Simple:** `{ "el": "embeddedFrame", "src": "$page.session.url", "title": "Video visit" }`
- **Professional:** `{ "el": "embeddedFrame", "token": { "procedure": "partnerSession", "record": "$page.note" },
  "title": "Prescribing", "variant": "fullscreen", "aside": [], "onClose": { "refresh": ["Medication"] },
  "closeConfirm": "Leave the prescribing session?" }`
- **Props:** `src` value · `token` run (its answer holds the address) · `title` · `aside` slot (local context, such as
  a compact `recordBanner`) · `onClose` object · `closeConfirm` text · `allow` lit (camera, microphone).
- **Parts / variants:** `root`, `header`, `title`, `frame`, `aside`, `loading`, `error`, `close` · `fullscreen`,
  `inline`, `pip` (inside `dock`).
- **States:** getting a token; loading; ready; error (the token or the partner fails: retry, and what to do); closed (a
  refresh).
- **Keyboard and ARIA:** the iframe has a title. Focus moves into it on open and back on close. A visible Close button
  is always there, since the frame may keep Esc.
- **Words** (`el.frame.*`): `loading` "Connecting to {name}…" · `error` "{name} is not responding" · `close` "Close".
- **SOLACE:** e-prescribing and video visits [07]; payer and eligibility portals.
- **Other apps:** a ShopCart hosted payment or carrier page, a HAVEN identity check, any embedded partner page.

#### `sendDialog` · P1 · M
Send a document or a link to a person: the recipient, a channel (with its availability and consent), a message
template, attachments, a preview, and afterwards the delivery status.
- **Merged from:** sendDocumentDialog [08]; channelPicker, messagePreview and the "SMS notification blocked" alert
  [04]; sending intake, registration, payment and telehealth links [04], [06].
- **Simple:** `{ "el": "sendDialog", "record": "$page.note", "run": { "procedure": "sendSummary", "record": "$page.note"
  }, "trigger": ["Send to patient"] }`
- **Professional:** `{ "el": "sendDialog", "record": "$page.note", "to": "$page.patient", "channels": ["email", "sms"],
  "preferred": "$page.patient.preferredChannel", "consent": { "sms": "$page.patient.smsConsent" }, "templates": {
  "entity": "MessageTemplate", "filter": { "where": { "kind": "VISIT_SUMMARY" } } }, "attachments":
  "$page.note.documents", "preview": true, "run": { "procedure": "sendSummary", "record": "$page.note" }, "status":
  "$page.note.lastDelivery", "trigger": ["Send"] }`
- **Props:** `record` · `to` value (the contacts) · `channels` lit · `preferred` value · `consent` object · `templates`
  source · `attachments` value · `preview` lit · `run` run · `status` value · `history` source · `trigger` slot.
- **Parts / variants:** `trigger`, `dialog`, `recipient`, `channels`, `channel`, `consent`, `template`, `message`,
  `attachments`, `preview`, `status`, `history`, `footer` · `dialog`, `sheet`, `inline`.
- **States:**
  - a channel with no contact (disabled, with the reason and "Add e-mail");
  - SMS not allowed (unsubscribed: it says how to opt back in, and offers e-mail);
  - sending; sent, delivered or failed (retry); the preview loading; read-only history.
- **Keyboard and ARIA:** APG dialog. The channels are a radiogroup with their reasons attached. The preview sits in a
  sandboxed, titled frame, and status changes are announced.
- **Words** (`el.send.*`): `to` "To" · `channel` "Send by" · `email` "E-mail" · `sms` "SMS" · `noContact` "No {channel}
  on file" · `optedOut` "Unsubscribed from SMS: they can reply START to opt in" · `preview` "Preview" · `sent` "Sent
  {time}" · `failed` "Not delivered".
- **SOLACE:** the after-visit summary and order note e-mail [08]; registration, activation, intake, payment and
  telehealth links [04], [06]; letters [09]; communication details [04].
- **Other apps:** a ShopCart invoice or receipt resend, HAVEN receipts and scheduled messages, an AFTERGLOW ticket
  resend, FOUNDRY member invitations, ATLAS itineraries.

### Workflow and approvals

#### `approvalInbox` · P0 · L
A queue where an approver works through items others produced. Each one is read without leaving the queue, then
approved, or returned with a reason, one by one or in bulk, against an age target.
- **Merged from:** approvalInbox [08]; the patient report review list and approval panel [06]; custom catalogue
  additions review [11]; letter sign-off [09]; the approvals screen ([redesign] §5.4); the `queue` block.
- **Simple:** `{ "el": "approvalInbox", "source": { "entity": "VisitNote", "filter": { "state": ["AWAITING_APPROVAL"] }
  }, "title": "{$p.patientName}", "approve": { "transition": "noteFlow.approve" }, "reject": { "transition":
  "noteFlow.reject" } }`
- **Professional:**
```json
{ "el": "approvalInbox", "source": { "entity": "VisitNote" }, "as": "n", "focus": true, "keys": true,
  "tabs": [ { "label": "Awaiting me", "filter": { "state": ["AWAITING_APPROVAL"], "where": { "approver": "$page.viewer.id" } } },
            { "label": "Returned", "filter": { "state": ["RETURNED"] } } ],
  "columns": [ { "label": "Patient", "value": "{$n.patientName}" }, { "label": "Visit", "value": "{date:$n.visitDate}" }, { "label": "Provider", "value": "{$n.providerName}" } ],
  "age": { "since": "submittedAt", "warnAfter": 1440, "dangerAfter": 4320 }, "preview": [],
  "approve": { "transition": "noteFlow.approve" }, "reject": { "transition": "noteFlow.reject" }, "bulk": { "approve": 25 } }
```
- **Props:** `source` and `as` · `tabs` items · `columns` items · `filters` (`filters` sections) · `age` object (a
  `countdown` since, in minutes) · `preview` slot · `approve` and `reject` runs (the reason comes from the workflow) ·
  `actions` items · `canAct` value (per row) · `bulk` object (allowed actions and the largest batch) · `focus` lit
  (approve, then the next) · `keys` lit.
- **Parts / variants:** `root`, `tabs`, `filters`, `list`, `row`, `age`, `preview`, `decision`, `approve`, `reject`,
  `reason`, `bulk`, `result`, `empty` · `split` (list and preview), `stacked` (the preview in a sheet on tablets and
  phones), `table` (no preview, for admins), `focus` (one item at a time).
- **States:**
  - loading (skeleton rows and a preview placeholder); empty per tab ("Nothing waiting for approval"); no match; error
    with retry;
  - an item locked or being edited (actions disabled, saying who); changed since loaded (refresh prompt);
  - a bulk run that partly failed ("8 approved, 2 failed — retry"); read-only (an auditor).
- **Keyboard and ARIA:** the list is an APG grid or listbox with `aria-selected`, and the preview announces the item.
  - J/K move to the next or previous item, A approves, R returns with a reason, and O or Enter opens.
  - X selects; shortcuts are shown.
  - Dialogs return focus to the next item, and tab counts are announced.
- **Words** (`el.approval.*`): `approve` "Approve" · `reject` "Return with reason" · `waiting` "Waiting {time}" ·
  `empty` "Nothing waiting for approval" · `locked` "{name} is editing this" · `bulkResult` "{ok} approved, {failed}
  failed".
- **SOLACE:** note approval and addendum requests [08]; patient report review [06]; custom lab test review [11]; letter
  sign-off [09]; the supervisor's Today.
- **Other apps:** EMBER `/host/requests` (approve, or decline with a note), FOUNDRY `/reception/applications` (approve,
  or decline with a note), HAVEN `/ops/listings` (approve, or ask for changes), ShopCart `/admin/returns` "To decide"
  and `/admin/reviews`.

#### `triageInbox` · P1 · L
The work Inbox. Incoming items (results, faxes, documents, tasks, escalations, messages, notices) are listed with
counts and opened beside the list. Each is then filed: matched to a patient, assigned, decided, or archived with a
reason.
- **Merged from:** triageInbox and documentReviewWorkspace (fax review) [09]; the single Inbox ([redesign] §1.3); the
  labs, imaging and records panels as a page [09].
- **Simple:** `{ "el": "triageInbox", "source": { "entity": "InboxItem" }, "title": "{$p.title}" }`
- **Professional:** `{ "el": "triageInbox", "variant": "review", "source": { "entity": "InboxItem" }, "as": "i", "tabs":
  "kind", "title": "{$i.title}", "meta": "{$i.senderName} · {relative:$i.receivedAt}", "status": "$i.state", "detail":
  [], "assign": [ { "label": "Patient", "name": "patientId", "entity": "Patient" }, { "label": "Provider", "name":
  "providerId", "entity": "Provider" } ], "file": { "procedure": "fileInboxItem" }, "archive": { "transition":
  "inboxFlow.archive" }, "keys": true }`
- **Props:** `source` and `as` · `tabs` lit (a field, counted per value) or items · `kpis` items (`kpiCard` tiles) ·
  `title` and `meta` row text · `status` row value · `detail` slot (`documentViewer`, `matchPicker`) · `assign` items
  (`combobox` fields) · `file` run · `archive` run · `actions` items · `keys` lit.
- **Parts / variants:** `root`, `tabs`, `kpis`, `list`, `row`, `detail`, `assign`, `actions`, `empty` · `split`,
  `list`, `review` (the document left, the decision right, full page).
- **States:** loading; empty ("Nothing to review"); rows being read by AI (`jobProgress` inline); error rows (retry); a
  possible duplicate; filed (read-only); assigned to someone else.
- **Keyboard and ARIA:** as in `approvalInbox`: an APG grid or listbox, J/K and Enter. Focus moves into the detail and
  back, and counts are announced as they change.
- **Words** (`el.triage.*`): `empty` "Nothing to review" · `file` "File" · `assign` "Assign" · `archive` "Archive" ·
  `processing` "Reading…" · `duplicate` "Possible duplicate of {title}".
- **SOLACE:** the Inbox page ([redesign] §2.2); inbound fax and the labs, imaging and records inboxes [09]; incoming
  patient reports [06]; monitoring escalations [09].
- **Other apps:** HAVEN `/ops/reports` and `/ops/claims`, FOUNDRY `/reception/inbox`, AFTERGLOW `/crew/inbox`, any
  support queue.

#### `kanban` · P0 · L
Records as cards in columns, a kanban or journey board. Columns are workflow states (a journey) or buckets. Dragging a
card, or "Move to…", runs the allowed transition or move, and a refusal says why.
- **Merged from:** the journey board ([redesign] §2.3, §5.1); bucketBoard (specimen tubes) [09]; the Visits board.
- **Simple:** `{ "el": "kanban", "source": { "entity": "Encounter", "range": { "days": 1 } }, "workflow":
  "encounterFlow", "title": "{$p.patientName}" }`
- **Professional:**
```json
{ "el": "kanban", "variant": "journey", "source": { "entity": "Encounter", "range": { "days": 1 } }, "as": "e", "workflow": "encounterFlow",
  "columns": ["EXPECTED", "ARRIVED", "ROOMED", "WITH_PROVIDER", "CHECKOUT"], "lanes": "providerName", "limits": { "ROOMED": 6 }, "live": 15,
  "card": { "title": "{$e.patientName}", "subtitle": "{$e.visitType} · {$e.providerName}", "avatar": "{$e.patientName}", "wait": "$e.stateEnteredAt",
            "flags": [ { "when": "$e.insuranceToVerify", "label": "Verify insurance", "tone": "warning" }, { "when": "$e.balanceDue", "label": "Balance due", "tone": "warning" } ] },
  "menu": { "transitions": true }, "to": { "page": "encounter", "params": { "id": "$e.id" } } }
```
- **Props:** `source` and `as` · `workflow` lit · `columns` lit (states) or items (buckets) · `card` object (title,
  subtitle, avatar, `wait` as a countdown since, `flags` items, meta) · `lanes` lit · `limits` record · `canDrop` (from
  the workflow; for buckets, a rule with a reason) · `move` run (buckets) · `menu` (the `rowActionMenu` shape) · `live`
  lit · `to` row link · `create` (a new bucket).
- **Parts / variants:** `root`, `lane`, `column`, `columnHeader`, `count`, `limit`, `card`, `wait`, `flag`, `drop`,
  `refused`, `empty`, `newBucket` · `journey`, `buckets` (containers with rules and a new-bucket zone).
- **States:**
  - loading (skeleton columns); an empty column ("No one roomed");
  - dragging (valid targets lit, invalid ones with the reason); moving (optimistic);
  - refused (the card snaps back, with the reason in a toast); over the limit (warning);
  - a live update (the card moves, unanimated); read-only.
- **Keyboard and ARIA:** each column is a labelled APG listbox of cards.
  - Keyboard drag: Space lifts a card, ←/→ choose a column, Space drops and Esc cancels.
  - Every move is also in a "Move to…" menu.
  - Refusals are read out ("Can't move to Checkout: vitals missing"), and live changes are announced politely.
- **Words** (`el.kanban.*`): `moveTo` "Move to…" · `refused` "Can't move to {column}: {reason}" · `count` "{n} cards" ·
  `overLimit` "Over the limit of {n}" · `empty` "Nothing here".
- **SOLACE:** the front-desk journey board on Today; the Visits board; the rooming queue for medical assistants
  ([redesign] §2.3); grouping specimen tubes [09].
- **Other apps:** Fluff `/salon` "Today at the salon" (Booked → Checked in → In the spa → Ready for pickup), EMBER
  `/host` Tonight (confirmed → seated → done), ShopCart `/admin/fulfillment` (paid → processing → shipped), FOUNDRY
  applications (in review → decided), ATLAS bookings (deposit paid → paid in full).

#### `rowActionMenu` · P0 · M
A record's actions in one predictable place: the transitions and procedures the viewer may run now, plus links.
Unavailable actions show with the reason.
- **Merged from:**
  - rowActionMenu [06], [08]; rowActionsMenu [02]; rowActions [10]; rowMenu [11]; the row use of actionMenu [04] and
    of contextMenu [03], [09];
  - workflowActionBar (→ `bar`) [08]; the status pill with a caret ([redesign] §4 → `status`);
  - the `workflowActions` block and `table.rowActions` (`actions.tsx`).
- **Simple:** `{ "el": "rowActionMenu", "record": "$a", "transitions": true }`
- **Professional:** `{ "el": "rowActionMenu", "record": "$e", "variant": "kebab", "primary": "checkIn", "groups": [ {
  "label": "Open", "links": [ { "label": "Open chart", "to": { "page": "patient", "params": { "id": "$e.patientId" } },
  "newTab": true } ] }, { "label": "Workflow", "transitions": true }, { "label": "Billing", "procedures":
  ["convertToSelfPay"] } ], "exclude": ["delete"] }`
- **Props:** `record` value · `transitions` lit (`true` or names) · `procedures` lit · `links` items · `groups` items
  (label, transitions, procedures, links) · `primary` lit (one action as a button) · `exclude` lit · `showUnavailable`
  lit (default true: disabled, with the reason). Confirm and reason dialogs come from the workflow (B `dialog`), not
  the view.
- **Parts / variants:** `trigger`, `menu`, `group`, `item`, `reason`, `primary`, `bar`, `overflow`, `busy` · `kebab`
  (also right-click and Shift+F10 on the row), `bar` (a record header: one primary, secondary buttons and an overflow
  menu), `status` (the status pill with a caret, listing only the allowed next states), `inline` (at most two icon
  buttons; hover icons on rows).
- **States:** no actions (no trigger); an unavailable item (disabled, its reason in a tooltip and
  `aria-describedby`); running (busy, with double-submit locked); a success toast; an error toast with retry; stale
  (the state changed and the menu refreshes).
- **Keyboard and ARIA:** APG menu button, its trigger named "Actions for {row}". Actions fire on click or Enter only,
  and focus returns to the trigger. A plain row click never opens it.
- **Words** (`el.actions.*`): `menu` "Actions for {name}" · `unavailable` "Not available: {reason}" · `running`
  "Working…" · `changeStatus` "Change status".
- **SOLACE:**
  - every list: appointments, encounters, services, notes, orders, specimens, faxes, staff and roles ([02]–[12]);
  - record headers (Sign, Approve and close, Start addendum) [08]; status pills on boards and tables.
- **Other apps:** VOLT bookings (check in, cancel), EMBER reservations (seat, no-show), FOUNDRY bookings (check in),
  HAVEN reservations and claims, ShopCart orders and returns. It replaces the `workflowActions` block in every view
  app.

#### `bulkBar` · P1 · S
Actions on the selected rows, with a report on each item. `dataTable` draws it from `select` and `bulk`.
- **Merged from:** bulkBar and the bulk-delete report [10]; bulkSelectionBar [07]; bulk approval [08].
- **Simple:** `{ "el": "bulkBar", "selection": "$table.selected", "actions": [ { "transition": "noteFlow.approve" } ] }`
- **Professional:** `{ "el": "bulkBar", "actions": [ { "transition": "noteFlow.approve", "max": 25 }, { "procedure":
  "assignClinics", "min": 1 }, { "export": "csv" }, { "transition": "staffFlow.archive", "confirm": "type" } ],
  "allMatching": true }`
- **Props:** `selection` value · `actions` items (a transition, procedure or export; `min`, `max`, and `confirm`:
  plain or typed) · `allMatching` lit (select everything matching, on the server) · `clear` lit.
- **Parts / variants:** `root`, `count`, `actions`, `action`, `clear`, `all`, `progress`, `result` · `bar` (sticky by
  the table), `floating` (phones).
- **States:**
  - hidden at zero; n selected; all matching ("All 1,204 matching");
  - rows an action can't take, said before running ("3 can't be approved");
  - running, with progress; a result grouped by reason (done, failed, retry the failed ones); a typed confirmation
    for destructive actions.
- **Keyboard and ARIA:** an APG toolbar, announced on change ("12 selected"). Esc clears the selection. The result is a
  dialog with a list.
- **Words** (`el.bulk.*`): `selected` "{n} selected" · `allMatching` "Select all {n} matching" · `clear` "Clear
  selection" · `skipped` "{n} can't be {action}" · `result` "{ok} done, {failed} failed" · `typeToConfirm` "Type {word}
  to confirm".
- **SOLACE:** approvals [08]; staff and master data [10]; services [06]; notification deliveries [11]; note list
  imports and exports [07].
- **Other apps:** ShopCart orders, HAVEN `/ops/payouts`, AFTERGLOW `/crew/orders` (refunds), VOLT bookings, EMBER
  reservations.

#### `wizardShell` · P0 · M
A long record edited in steps. It has modes (create, edit, view), drafts, a link to each step, a guard on leaving, and
a summary of what is missing. It is the kit-drawn form of the `wizard` view node, whose steps (`id`, `title`, `run`,
`skip`) it keeps; a step may give `fields` instead of children.
- **Merged from:** wizardShell and validationSummary (registration) [04]; stepHost (the guided visit steps) [07];
  transferWizard (intent → item → quantity → from and to → reason → review) [12]; the steps of documentComposer [09].
- **Simple:** `{ "el": "wizardShell", "steps": [ { "id": "info", "title": "Patient information", "fields": ["firstName",
  "lastName", "dob"] }, { "id": "contact", "title": "Contact", "fields": ["phone", "email"], "run": { "procedure":
  "registerPatient" } } ] }`
- **Professional:** `{ "el": "wizardShell", "mode": "$page.mode", "record": "$page.patient", "param": "step", "draft": {
  "procedure": "savePatientDraft" }, "guard": true, "summary": "top", "actions": { "create": ["saveDraft", "sendLink",
  "submit"], "edit": ["save", "exit"], "view": ["edit"] }, "steps": [ { "id": "info", "title": "Patient information",
  "fields": ["firstName", "lastName", "dob"] }, { "id": "consent", "title": "Consent and signature", "children": [] } ]
  }`
- **Props:** `steps` items (id, title, `fields` or children, run, skip) · `mode` value · `record` value · `param` lit
  (deep link) · `draft` run · `autosave` lit · `actions` record (mode → actions) · `guard` lit · `summary` lit (`top` or
  `dialog`) · `header` slot · `onDone`.
- **Parts / variants:** `root`, `header`, `steps` (the kit `steps`), `step`, `body`, `summary`, `issue`, `footer`,
  `back`, `next`, `draft`, `saving` · `page` (a sticky header with the steps), `dialog` (full screen from a worklist),
  `compact` ("Step 2 of 5" on phones).
- **States:**
  - each step to do, current, done or invalid (in words, not a blur);
  - saving a draft ("Draft saved 10:42"); a failed submit, with a summary of missing or invalid fields grouped by step,
    each linking to its field;
  - view mode (read-only, with Edit); leaving with changes (confirm); loading.
- **Keyboard and ARIA:** the kit `steps` (`aria-current="step"`). Focus moves to each step's heading. On a failed
  submit, focus goes to the summary, a list of links.
- **Words** (`el.wizard.*`): `next` "Next" · `back` "Back" · `saveDraft` "Save draft" · `draftSaved` "Draft saved
  {time}" · `missing` "{n} things need attention" · `leave` "Leave without saving?".
- **SOLACE:** patient registration (create, edit, view) [04]; the guided visit steps [07]; stock transfers [12];
  letters [09]; clinic setup [10].
- **Other apps:** FOUNDRY `/apply` (3 steps), the VOLT and Fluff `/join` wizards, ATLAS `/departures/[id]/reserve`, HAVEN
  `/hosting/listings/new`.

#### `preflightChecklist` · P0 · M
Everything that must be true before a consequential action, checked at once. Each check shows its severity, where it
is and how to fix it. Where policy allows, the user can continue anyway, with a reason.
- **Merged from:**
  - preflightChecklist (the finalise gates) and the one-by-one confirm pop-ups ("No BP recorded") [08];
  - validationSummary [04]; validationSummaryDialog, the ICD-10 validation dialog, attestationReview and
    encounterReadinessGauge (→ `gauge`) [07];
  - the checklist part of reviewAndSubmit (claim generation) [06].
- **Simple:** `{ "el": "preflightChecklist", "checks": { "procedure": "noteReadiness", "record": "$page.note" } }`
- **Professional:** `{ "el": "preflightChecklist", "checks": { "procedure": "noteReadiness", "record": "$page.note" },
  "item": "{$p.message}", "severity": "$p.severity", "count": "$p.count", "where": "{$p.section}", "fix": { "page":
  "note", "params": { "id": "$page.note.id" }, "query": { "section": "$p.section" } }, "override": { "when":
  "$p.overridable", "reason": true }, "variant": "gauge", "then": [] }`
- **Props:** `checks` run (the server returns a list) or `items` value · `item` and `where` row text · `severity` and
  `count` row values · `fix` row link · `override` object · `then` slot (what follows when clear) · `recheck` lit.
- **Parts / variants:** `root`, `summary`, `meter`, `group`, `check`, `severity`, `where`, `fix`, `override`, `reason`,
  `recheck`, `clear` · `list`, `dialog`, `gauge` (a ring of passed checks and the gaps), `form` (the summary at the top
  of a form).
- **States:**
  - checking (each row pending); all clear (go on); blocked (the action disabled, with a count);
  - only warnings (go on after acknowledging); overridden with a reason (audited);
  - a check that failed to run (retry; it never passes silently); stale (re-check after a fix).
- **Keyboard and ARIA:** a list whose heading states the result ("2 things block signing"), and focus moves to it.
  Each Fix is a link that moves focus to the field. Severity is a word.
- **Words** (`el.preflight.*`): `checking` "Checking…" · `clear` "Ready to {action}" · `blocking` "{n} things block
  {action}" · `fix` "Fix" · `override` "Continue anyway" · `reason` "Why are you continuing?".
- **SOLACE:** finalising and signing the note [07], [08]; claim generation [06]; placing orders [07]; registration
  submit [04]; medication safety acknowledgements [07].
- **Other apps:** a HAVEN publish checklist (photos, description, price) before `/ops/listings`, the ShopCart checkout
  review (address, stock), an ATLAS reserve check (traveller details), putting an AFTERGLOW show on sale (tiers
  present), FOUNDRY application completeness.

#### `signatureStep` · P0 · M
Make signing a deliberate act that names its signer. It shows what is being signed, an attestation, a
re-authentication when required, and the signature block it leaves. As `consent`, it records accepted consents, each
with its text, version, who and when.
- **Merged from:** signatureStep [08]; consentBlock [04]; consentGate (versioned terms with an acceptance record)
  [01]; signing letters [09] and e-prescriptions [07].
- **Simple:** `{ "el": "signatureStep", "record": "$page.note", "sign": { "transition": "noteFlow.sign" } }`
- **Professional:**
```json
[
  { "el": "signatureStep", "record": "$page.note", "mode": "coSign", "reauth": "pin",
    "summary": [ { "label": "Patient", "value": "{$page.note.patientName}" }, { "label": "Codes", "value": "{$page.note.codeList}" } ],
    "attestation": "I attest that I personally performed the services described and that this note is accurate.",
    "preflight": { "procedure": "noteReadiness", "record": "$page.note" }, "sign": { "transition": "noteFlow.coSign" }, "block": "$page.note.signatures" },
  { "el": "signatureStep", "variant": "consent", "name": "consentIds", "accepted": "$page.patient.consents", "pad": true,
    "consents": { "source": { "entity": "ConsentText", "filter": { "where": { "context": "REGISTRATION" } } }, "text": "{$p.body}", "version": "version", "required": "$p.required" } }
]
```
- **Props:** `record` value · `mode` lit (`sign`, `reSign`, `signAndClose`, `coSign`) · `summary` items ·
  `attestation` text · `reauth` lit (`none`, `pin`, `password`, `otp`) · `preflight` run · `sign` run · `block` value
  · `changes` value (since the last signature). For consent: `consents` object, `name` input, `accepted` value, `pad`
  lit, `revoke` run.
- **Parts / variants:** `root`, `summary`, `attestation`, `check`, `reauth`, `sign`, `block`, `signer`, `date`,
  `invalid`, `consent`, `text`, `version`, `accepted`, `revoke`, `pad` · `step` (the end of a flow), `dialog`,
  `consent`, `block` (a read-only signature block for documents and PDFs).
- **States:**
  - signing: blocked (the failed checks listed); ready (sign is disabled until the attestation is ticked);
    re-authenticating (a wrong-PIN message, locked after several tries); signing; signed (a block with name,
    credentials and date); failed (retry); invalidated ("Changed after signing — re-sign required");
  - consent: pending; accepted (locked, with who, when and from where: staff, portal or guardian); revoked or opted out
    (with instructions); inherited from a guardian.
- **Keyboard and ARIA:** the attestation is a real checkbox, labelled with its full text. Focus moves to the
  re-authentication. The button names the act ("Sign visit note for {patient}"), and success is announced. Links in
  consent text say they open a new tab.
- **Words** (`el.sign.*`): `attest` "I agree" · `sign` "Sign {document}" · `signed` "Signed by {name} · {date}" ·
  `reauth` "Enter your PIN to sign" · `invalid` "Changed after signing: re-sign required" · `accepted` "Accepted {date}
  by {name}" · `revoke` "Withdraw consent".
- **SOLACE:** sign, re-sign, sign and close and co-sign for notes [08]; letters [09]; e-prescriptions [07]; care plans
  [05]; terms, SMS consent and treatment consent at registration [04]; the disclaimer at sign-in [01].
- **Other apps:** a VOLT liability waiver at `/join`, a FOUNDRY membership agreement, ATLAS booking terms and a medical
  declaration, Fluff grooming consent (handling, vaccinations), HAVEN house rules at booking, ShopCart terms at
  checkout.

#### `versionHistoryDiff` · P1 · M
Every version of a record (who, when, the outcome) and what changed, field by field, in plain labels. Any two versions
can be compared.
- **Merged from:** versionHistoryDiff (addendum history) and changeSetDialog (local changes) [08]; diffViewer (audit)
  [02]; diffList [07]; "who changed what" panels for demographics and settings [04], [11].
- **Simple:** `{ "el": "versionHistoryDiff", "changes": "$page.log.changes" }` (one list of changes, before → after)
- **Professional:** `{ "el": "versionHistoryDiff", "versions": { "source": { "entity": "NoteVersion", "filter": {
  "where": { "note": "$page.note.id" } } } }, "as": "v", "number": "{$v.number}", "author": "{$v.authorName}", "at":
  "endedAt", "outcome": "$v.outcome", "reason": "{$v.reason}", "changes": { "procedure": "versionDiff" }, "labels":
  "noteFields", "groupBy": "section", "compare": true }`
- **Props:** `changes` value (field, before, after, kind) or run (loaded lazily) · `versions` source with `as` and row
  templates · `labels` lit (maps internal paths to labels such as "Plan › Medications › Frequency") · `groupBy` lit ·
  `view` lit (`changes`, `sideBySide`, `inline`) · `compare` lit · `filter` lit · `restore` run.
- **Parts / variants:** `root`, `versions`, `version`, `author`, `outcome`, `changes`, `group`, `change`, `path`,
  `kind`, `before`, `after`, `words`, `restore`, `empty` · `dialog`, `sheet`, `page` (a History tab), `banner` ("3
  changes since the last signature", for reviewers).
- **States:** loading the list; loading one diff; no versions ("No history yet"); a version with no field changes; a
  diff error with retry; a version in progress (live, by another user).
- **Keyboard and ARIA:** APG disclosure: versions are buttons with `aria-expanded`. Kinds are words (Added, Removed,
  Changed), not colours. Side-by-side tables have Before and After headers. Long text marks words with `ins` and `del`.
- **Words** (`el.history.*`): `added` "Added" · `removed` "Removed" · `changed` "Changed" · `none` "No changes" ·
  `compare` "Compare" · `restore` "Restore this version" · `since` "{n} changes since {event}".
- **SOLACE:** addendum history and the changes summary [08]; audit log detail [02]; demographics, settings and
  permission history [04], [11].
- **Other apps:** HAVEN listing edits before review, ShopCart product and price changes, FOUNDRY plan changes, any "who
  changed what" panel.

#### `orderBasket` · P0 · L
Collect a plan's typed items (labs, imaging, procedures, referrals, medications, vaccines), grouped under what they
are for or left unlinked. It shows what is ready, and places them together after a review.
- **Merged from:** orderBasket, orderBasketReview and problemOrientedPlan (→ the grouped view) [07]; reviewAndSubmit
  [06]; the order confirmation dialogs [07], [09]; "Orders basket: 2 labs · 1 imaging · 1 Rx — Review and place"
  ([redesign] §5.3).
- **Simple:** `{ "el": "orderBasket", "source": { "entity": "Order", "filter": { "where": { "note": "$page.note.id" } }
  }, "title": "{$p.name}", "place": { "procedure": "placeOrders", "record": "$page.note" } }`
- **Professional:**
```json
{ "el": "orderBasket", "source": { "entity": "Order", "filter": { "where": { "note": "$page.note.id" } } }, "as": "o",
  "types": "type", "title": "{$o.name}", "code": "{$o.code}", "status": "$o.state",
  "groupBy": { "field": "diagnosisIds", "label": "{$p.code} {$p.display}", "unlinked": "Unlinked orders" },
  "link": { "name": "diagnosisIds", "max": 4 }, "add": [], "safety": [],
  "review": { "checks": { "procedure": "orderReadiness", "record": "$page.note" } },
  "place": { "procedure": "placeOrders", "record": "$page.note" }, "bulk": ["delete", "link"] }
```
- **Props:** `source` and `as` · `types` lit · `title` and `code` row text · `status` row value · `groupBy` object ·
  `link` object · `add` slot (`codedTermPicker`, `quickPickOverlay`) · `safety` slot (`checkStatus`) · `review` object
  (`preflightChecklist`, then `matchPicker` mapping in phase 4) · `place` run · `bulk` lit · `readOnly` value.
- **Parts / variants:** `root`, `summary` (counts by type), `group`, `groupHeader`, `item`, `type`, `status`, `links`,
  `actions`, `add`, `safety`, `review`, `place`, `empty` · `grouped` (by what they're for, plus unlinked), `flat` (by
  type), `summary` (read-only), `review` (the confirmation step).
- **States:**
  - empty per type; an unlinked warning; not ready or ready (saying what is missing);
  - syncing to an outside system (not synced, synced, error); safety (checking, safe, warnings);
  - placing; partly failed; placed (read-only).
- **Keyboard and ARIA:** grouped lists with headings and counts. Status is text. Dragging between groups also has a
  "Move to…" menu. Delete removes with undo, and the summary line is live.
- **Words** (`el.basket.*`): `summary` "{labs} labs · {imaging} imaging · {rx} Rx" · `unlinked` "Unlinked" · `ready`
  "Ready" · `notReady` "Needs {what}" · `review` "Review and place" · `placed` "Placed {time}".
- **SOLACE:** the Plan and the combined assessment and plan in the note [07]; linking orders to system tests [09];
  services from orders [06]; the hand-off to e-prescribing [07].
- **Other apps:** the ShopCart cart (lines checked before checkout; the `cart` block today), Fluff add-on services per
  pet in one booking, FOUNDRY booking extras (catering, screens), EMBER pre-orders for a large party.

#### `recordMerge` · P1 · M
Merge a duplicate record into the one that stays. The two are compared side by side, values are chosen, and you see
what moves; the confirm spells out the consequence.
- **Merged from:** recordMergeView (patient merge) [04]; the merge consequences of impactPreviewDialog [06].
- **Simple:** `{ "el": "recordMerge", "entity": "Patient", "merge": { "procedure": "mergePatients" } }`
- **Professional:** `{ "el": "recordMerge", "entity": "Patient", "pick": { "label": "{$p.fullName}", "secondary":
  "{$p.mrn} · {date:$p.dob}" }, "compare": ["fullName", "dob", "sex", "phone", "email", "address"], "choose": true,
  "linked": { "procedure": "mergeImpact" }, "rules": { "procedure": "canMerge" }, "confirm": "type", "merge": {
  "procedure": "mergePatients" }, "undo": 24 }`
- **Props:** `entity` lit · `pick` object (the `combobox` record templates) · `compare` lit · `choose` lit (per field) ·
  `linked` run (counts per type: visits, notes, payments) · `rules` run (guards with reasons) · `confirm` lit · `merge`
  run · `undo` lit (hours).
- **Parts / variants:** `root`, `pickers`, `duplicate`, `survivor`, `swap`, `compare`, `field`, `difference`, `choice`,
  `linked`, `rules`, `confirm`, `result` · `page`, `dialog`.
- **States:** choosing records; the same record twice (blocked); a guard failing ("both have an open visit today"); the
  preview ready; merging; merged (a summary, an audit link and the undo window); failed.
- **Keyboard and ARIA:** the two columns are a table with row headers, and differences are marked in words. Each row's
  choice is an APG radiogroup. The typed-confirmation field says what to type.
- **Words** (`el.merge.*`): `duplicate` "Duplicate" · `survivor` "Keep" · `swap` "Swap" · `moves` "{n} {type} will
  move" · `blocked` "Can't merge: {reason}" · `done` "Merged into {name}".
- **SOLACE:** patient merge [04]; providers and payers [10].
- **Other apps:** ShopCart duplicate customers, HAVEN `/ops/people`, VOLT members created twice, Fluff owners, ATLAS
  travellers.

#### `jobProgress` · P1 · M
Honest progress for a long job (AI drafting, a report, an import, an export). It shows the job's phases, real
progress or none, the time so far, cancel until the job commits, and the result.
- **Merged from:** progressOverlay and loadingOverlay [02]; aiProgressOverlay, aiJobProgress and aiActionButton [07];
  aiProgressDialog [09]; progressDialog [08]; aiAssistStrip [06].
- **Simple:** `{ "el": "jobProgress", "run": { "procedure": "generateReport" }, "label": "Generate report" }`
- **Professional:** `{ "el": "jobProgress", "run": { "procedure": "draftNote", "record": "$page.note" }, "label": "Draft
  with AI", "phases": ["Reading the transcript", "Drafting", "Checking codes", "Saving"], "estimate": 40, "cancel":
  "untilCommit", "variant": "inline", "cards": [], "onDone": { "toast": "Draft ready to review" } }`
- **Props:** `run` run (progress comes from the server when it reports any) · `label` · `phases` lit · `estimate` lit
  (seconds) · `cancel` lit (`never`, `untilCommit`) · `cards` slot (while you wait) · `onDone`.
- **Parts / variants:** `trigger`, `root`, `title`, `phase`, `bar`, `elapsed`, `estimate`, `cancel`, `cards`, `result`,
  `error` · `modal` (blocking), `inline` (a strip with run or re-run, the phase and result chips), `background` (a
  toast with a link when it ends).
- **States:** idle; queued; running (indeterminate unless the server reports progress; never a fake 90 %); saving
  (cancel disabled); done; failed (the message, and retry); cancelled.
- **Keyboard and ARIA:** an APG progressbar with real values, or none. In `modal`, focus is on Cancel. Phase changes and
  the end are announced politely. Esc cancels only when cancelling is allowed.
- **Words** (`el.job.*`): `running` "Working… {elapsed}" · `estimate` "Usually about {time}" · `cancel` "Cancel" ·
  `done` "Done" · `failed` "Didn't finish: {reason}" · `retry` "Try again".
- **SOLACE:** the AI steps in the note (drafting, verification, assessment, plan) [07]; report generation [02]; fax
  reading [09]; the health-record export [11]; imports [10].
- **Other apps:** ShopCart product imports and exports, HAVEN payout runs, every app's CSV export.

### AI and voice

#### `aiSuggestionReview` · P1 · L
AI proposals (diagnoses, codes, orders, medications, questions, drafted fields), each with its reasoning, confidence
and sources. The user keeps, edits, replaces or dismisses each, then applies them, with undo. Nothing lands silently.
- **Merged from:** aiSuggestionReview, aiSuggestionList, aiSuggestionPanel, suggestionChecklist, aiDraftReview,
  keepToggle, draftKeepToggle, triageChipBar (→ `gate`), decisionLog (→ `log`), aiRecommendationCard and the
  verification hover [07]; the suggestions of aiAssistStrip [06].
- **Simple:** `{ "el": "aiSuggestionReview", "items": "$page.suggestions", "title": "{$p.title}", "apply": {
  "procedure": "applySuggestions", "record": "$page.note" } }`
- **Professional:**
```json
{ "el": "aiSuggestionReview", "variant": "panel", "items": "$page.suggestions", "as": "s", "kind": "$s.kind",
  "title": "{$s.code} {$s.display}", "reason": "{$s.reasoning}", "confidence": "$s.confidence", "sources": "$s.citations",
  "actions": ["keep", "edit", "replace", "dismiss"], "replace": [], "blocking": "$s.mustDecide", "bulk": true, "undo": 10,
  "log": { "source": { "entity": "AiDecision", "filter": { "where": { "note": "$page.note.id" } } } },
  "apply": { "procedure": "applySuggestions", "record": "$page.note" } }
```
- **Props:** `items` value or `source` · `kind` row value · `title` and `reason` row text · `confidence` row value
  (`meter` bands) · `sources` row value (`citations`) · `actions` lit · `replace` slot (`matchPicker`) · `apply` run ·
  `undo` lit (seconds) · `blocking` row value (must be decided before finalising) · `attest` text (e.g. controlled
  substances) · `bulk` lit · `log` object (decisions, each revertible).
- **Parts / variants:**
  - parts: `root`, `header`, `label` ("AI-generated"), `item`, `title`, `reason`, `confidence`, `sources`, `decision`,
    `keep`, `dismiss`, `edit`, `replace`, `bulk`, `counter`, `apply`, `log`, `gate`;
  - variants: `panel` (the co-pilot list), `dialog` (review all), `inline` (a badge and popover on a field), `draft`
    (a sticky review bar, keep or clear per field and per group, tri-state), `checklist` (suggested questions or exam
    steps: done, dismiss, restore), `gate` (the "to decide" bar that blocks finalising).
- **States:** generating (streamed, with `jobProgress`); ready; partly decided ("3 of 7 decided"); applied; undone;
  failed (retry); stale (the source changed: run again); locked (someone else is reviewing); nothing suggested.
- **Keyboard and ARIA:**
  - Each item is a group whose decision is an APG radiogroup or toggle buttons.
  - The reasoning is reachable by keyboard, not only on hover. The undo toast can take focus.
  - "AI-generated" is said in words. On the focused item, K keeps, D dismisses and E edits.
- **Words** (`el.ai.*`): `label` "AI suggestion" · `keep` "Keep" · `dismiss` "Dismiss" · `edit` "Edit" · `replace`
  "Choose another" · `decided` "{n} of {total} decided" · `why` "Why this?" · `confidence` "{level} confidence" ·
  `stale` "This changed: run again" · `toDecide` "{n} items to decide".
- **SOLACE:** the co-pilot in the visit workspace (diagnoses, codes, orders, questions), AI draft review and the E/M
  coding recommendation [07]; report review suggestions [06]; fax extraction [09].
- **Other apps:** an AI listing description in HAVEN, AI categorisation of ShopCart products, any AI-assisted form or
  import mapping.

#### `voiceCapture` · P1 · L
Record speech and turn it into text. It comes as a mic button on a field, a recorder bar for a whole interview with
speakers, or an editable live transcript.
- **Merged from:** voiceCapture, voiceDictation, liveTranscript, elapsedTimer (the recorder's timer), the connection
  states and the audio level meter [07]; dictationButton (chat) [01].
- **Simple:** `{ "el": "voiceCapture", "target": "hpi" }` (a mic on the field)
- **Professional:** `{ "el": "voiceCapture", "variant": "dock", "mode": "interview", "language":
  "$page.viewer.language", "languages": ["en", "es"], "transcript": { "entity": "Utterance", "editable": true,
  "speakers": true }, "timer": "$page.note.interviewStartedAt", "onFinal": { "procedure": "appendTranscript", "record":
  "$page.note" } }`
- **Props:** `target` input (dictation into a field) · `mode` lit (`field`, `interview`) · `language` and `languages` ·
  `engine` lit (generic) · `transcript` object (source, editable, speakers, confidence) · `timer` value · `camera` lit ·
  `onFinal` run · `shortcut` lit.
- **Parts / variants:** `root`, `mic`, `level`, `state`, `timer`, `language`, `transcript`, `line`, `speaker`,
  `confidence`, `edit`, `stop`, `send`, `notice` · `button`, `dock` (the recorder bar), `transcript` (a panel).
- **States:**
  - idle; asking for the microphone; denied (how to allow it); in use elsewhere (another tab or session);
  - connecting; recording (with a level); paused; reconnecting (attempt n of m); processing;
  - offline (type instead); the quota reached; error.
- **Keyboard and ARIA:** the mic is a toggle button (`aria-pressed`) that says its state in words. A polite live region
  says "Recording started" and "stopped", and a shortcut starts and stops it. Transcript lines are editable text (an
  APG log), with Enter, Esc and undo per line.
- **Words** (`el.voice.*`): `start` "Start dictation" · `stop` "Stop" · `recording` "Recording {time}" · `denied`
  "Microphone blocked: allow it in your browser" · `reconnecting` "Reconnecting ({n} of {max})" · `processing`
  "Transcribing…" · `speaker` "Speaker {n}".
- **SOLACE:** the interview (pre-consult, consult) and dictation into fields (history, plan instructions) [07];
  letters [09]; chat [01].
- **Other apps:** a Fluff groomer dictating a report card, EMBER host notes during service, HAVEN host replies, voice
  search in any app.

#### `citations` · P1 · S
Numbered references in a text and the sources behind them, each one openable.
- **Merged from:** citationMarkers and sourcesList [07].
- **Simple:** `{ "el": "citations", "sources": "$page.answer.sources" }`
- **Professional:** `{ "el": "citations", "text": "$page.answer.text", "sources": "$page.answer.sources", "title":
  "{$p.title}", "url": "url", "preview": true, "export": "includeSources" }`
- **Props:** `text` value (with markers) · `sources` value · `title` row text · `url` lit · `preview` lit · `export`
  input.
- **Parts / variants:** `root`, `marker`, `list`, `source`, `title`, `link`, `preview` · `inline`, `list`.
- **States:** no sources; a preview loading; a source unavailable.
- **Keyboard and ARIA:** markers are links with names ("Source 2: {title}"), not bare numbers. The list is an ordered
  list, and previews are APG dialogs.
- **Words** (`el.citations.*`): `sources` "Sources" · `source` "Source {i}: {title}" · `none` "No sources".
- **SOLACE:** the evidence and citations behind the co-pilot's suggestions [07].
- **Other apps:** AI answers in any app, HAVEN help articles, reports with references.

### Monitoring and analytics

#### `kpiCard` · P0 · M
One number with its context: what it is, the period, the change, the target or range it should sit in, a small trend,
and a way to the rows behind it.
- **Merged from:**
  - kpiCard, statTile, deltaBadge (→ `delta`), goalTracker (→ `hero` with a target and pace) and drilldownDialog (→
    `drill`) [02];
  - statTile [04], [12]; kpiTiles [09]; metricTile and valueTile (→ `chip`) [05]; codeHeroHeader (→ `hero`) [07];
  - the `kpi` block.
- **Simple:** `{ "el": "kpiCard", "label": "Arrivals", "source": { "entity": "Appointment", "range": { "days": 1 },
  "filter": { "state": ["ARRIVED"] } } }`
- **Professional:**
```json
{ "el": "kpiCard", "label": "Average wait", "source": { "entity": "Encounter", "range": { "days": 1 } }, "metric": "avg.waitMinutes",
  "format": "duration", "compare": "previous", "goodWhen": "down", "target": { "max": 15 },
  "hint": "From arrival to rooming, for visits that were roomed.",
  "split": [ { "label": "Under 15 min", "filter": { "where": { "waitBand": "UNDER_15" } }, "tone": "success" }, { "label": "Over", "filter": { "where": { "waitBand": "OVER_15" } }, "tone": "warning" } ],
  "spark": { "by": "day" }, "drill": { "columns": [ { "label": "Patient", "value": "{$p.patientName}" }, { "label": "Wait", "value": "{$p.waitMinutes} min" } ] } }
```
- **Props:** `label` · `value` value, or `metric` lit (`total`, `sum.<f>`, `avg.<f>`, `by.state.<S>`) with `source` ·
  `format` lit (number, money, duration, percent, unit) · `unit` · `period` value · `compare` lit · `goodWhen` lit
  (`up`, `down`, `neutral`) · `target` or `range` object (min and max decide the status) · `hint` (the definition) ·
  `split` items · `spark` object (a `trendChart` `spark`) · `footer` items · `asOf` value · `drill` object (a dialog
  with a `dataTable`, or a page) · `filter` (as a filter on the page's list).
- **Parts / variants:** `root`, `label`, `hint`, `value`, `unit`, `delta`, `target`, `status`, `split`, `meter`,
  `spark`, `footer`, `asOf`, `drill` · `standard`, `tile` (compact), `hero` (a big number and its trend), `tinted`,
  `chip` (a reading: abbreviation, value, range, tone).
- **States:** loading (a skeleton); empty ("—", with the reason); stale (dimmed while refreshing; the old value stays);
  an error per card (the rest of the row still renders); selected (as a filter).
- **Keyboard and ARIA:** the label and value read as one phrase, with the definition as `aria-describedby`. The change
  is read in words ("down 12% versus last week, which is good"). A tile is a button only when it has one action.
- **Words** (`el.kpi.*`): `vs` "vs {period}" · `up` "Up {pct}" · `down` "Down {pct}" · `good` "good" · `bad` "bad" ·
  `target` "Target {value}" · `na` "Not available: {reason}" · `asOf` "As of {time}" · `details` "View details".
- **SOLACE:**
  - the Today tiles: arrivals, no-shows, average wait, balances due, to verify ([redesign] §5.1);
  - dashboards and goal trackers [02]; journey timing cards [02], [06]; payment summaries [04], [06];
  - the fax queue tiles [09]; the inventory overview [12]; the vitals strip [05]; AI usage [02], [11].
- **Other apps:** EMBER `/host` Tonight (covers booked, tables, at the table, requests), Fluff `/salon` (on the books,
  gone home), AFTERGLOW `/crew/shows/[id]` (through the door, sold, left), the ShopCart `/admin` dashboard (orders
  today, revenue), HAVEN `/hosting/insights`, FOUNDRY `/reception`.

#### `trendChart` · P1 · M
Readings over time against their normal and warning ranges. Points are coloured by status, with a summary, presets for
the window and the readings as a table. The kit `chart` sums rows per period; this element draws single readings, so
it is its own element, sharing the chart's axes, tooltip and table.
- **Merged from:** trendChart [05]; the vital trend card and dialog [07]; metric sparklines and lab result history
  [05]; dotTimeline (→ `strip`) [05], [09]; rangeChips and the trend dialog of remote monitoring [02].
- **Simple:** `{ "el": "trendChart", "source": { "entity": "Vital", "filter": { "where": { "patient":
  "$page.patient.id", "kind": "HEART_RATE" } } }, "value": "value", "at": "takenAt" }`
- **Professional:** `{ "el": "trendChart", "source": { "entity": "Vital", "filter": { "where": { "patient":
  "$page.patient.id", "kind": "BLOOD_PRESSURE" } } }, "series": [ { "value": "systolic", "label": "Systolic" }, {
  "value": "diastolic", "label": "Diastolic", "dashed": true } ], "at": "takenAt", "unit": "mmHg", "ranges": { "normal":
  [90, 120], "warning": [80, 140] }, "windows": ["24h", "7d", "30d", "90d", "1y"], "window": "auto", "average": 7,
  "summary": true, "sourceTag": "$p.source" }`
- **Props:** `source` · `value` lit or `series` items · `at` lit · `unit` · `ranges` object or value (normal and
  warning; by age and sex from the server) · `windows` lit · `window` lit (`auto`: the smallest with data) · `average`
  lit (rolling) · `summary` lit · `sourceTag` row value.
- **Parts / variants:** `root`, `header`, `windows`, `plot`, `band`, `line`, `point`, `average`, `now`, `tooltip`,
  `summary`, `table`, `empty` · `card`, `spark` (tiles and banners), `strip` (a 24-hour track of coloured dots), `detail`
  (a dialog with the table).
- **States:**
  - loading; empty for the window ("No readings in the last 7 days", offering the nearest window with data);
  - one reading (shown as a value, not a line); out-of-range points (a tone and an icon);
  - a new live point (no animation, announced); error.
- **Keyboard and ARIA:** a figure with a caption. Arrow keys move between points and read them ("128/82 mmHg, 26 Oct
  9:10, high, from a home device, 6 more than last time"). The table can be shown, and colour is never the only cue.
- **Words** (`el.trend.*`): `normal` "Normal {low}–{high}" · `high` "High" · `low` "Low" · `avg` "Average {value}" ·
  `minmax` "Min {min} · Max {max}" · `count` "{n} readings" · `none` "No readings in {window}".
- **SOLACE:** vitals trends in the Patient workspace and the note [05], [07]; remote-monitoring readings, triage and
  early-warning scores [05], [09]; lab result history and goal progress [05].
- **Other apps:** Fluff pet weight per visit (bands by size), a HAVEN rating against its top-host threshold
  (`/hosting/insights`), ShopCart stock against the reorder line, VOLT attendance per week against a goal.

#### `barList` · P2 · S
Labelled values with bars of matching length: ranked (a leaderboard) or in a given order (stage durations). A rule
sets the alert tone.
- **Merged from:** rankedList, stageDurationList, the share bars in AI tables and the signing bottleneck analysis
  [02].
- **Simple:** `{ "el": "barList", "items": "$page.providerTimes", "label": "{$p.name}", "value": "$p.minutes" }`
- **Professional:** `{ "el": "barList", "source": { "entity": "ProviderTiming" }, "label": "{$p.providerName}", "meta":
  "{$p.visits} visits", "value": "$p.avgMinutes", "format": "duration", "order": "value:desc", "alert": { "above":
  "2xMedian", "tone": "warning" }, "total": true, "limit": 8 }`
- **Props:** `items` or `source` · `label` and `meta` row text · `value` row value · `format` lit · `order` lit
  (`value:desc` or `given`) · `rank` lit · `alert` object · `total` lit · `limit` lit (with Show all) · `drill` row
  link.
- **Parts / variants:** `root`, `row`, `rank`, `label`, `meta`, `bar`, `value`, `total`, `more` · `ranked`, `stages`
  (from → to, with the sample size).
- **States:** loading; empty; a single row; alert rows (a tone, an icon and the rule in words).
- **Keyboard and ARIA:** a list (or a table) with the values in text; the bars are decorative. Rows that drill are
  links.
- **Words** (`el.bars.*`): `showAll` "Show all {n}" · `total` "Total" · `alert` "Over {rule}" · `sample` "n = {n}".
- **SOLACE:** visit and signing time by provider, and signing bottlenecks [02]; AI cost by model and operation [02],
  [11].
- **Other apps:** ShopCart top products, VOLT busiest classes, HAVEN top listings by earnings, EMBER most-ordered
  dishes.

#### `checkStatus` · P0 · M
The live state of a check, or of a link to an outside system: checking, OK, needs attention, failed or not linked. It
shows when it last ran, with re-run and details.
- **Merged from:**
  - syncStatus and syncStatusChip, and the partner record sync panel [10]; integrationStatus and eligibilityBanner (→
    `banner`, inside `insuranceCardEditor`) [04];
  - healthCheckGrid (→ a grid of `card`) [11];
  - aiCheckStatusBar and safetyIndicator (→ `bar` and row marks), verificationBadge (→ `chip` with a `hoverCard`) and
    progressRingButton (→ `ring`) [07].
- **Simple:** `{ "el": "checkStatus", "value": "$page.clinic.billingLinkState" }`
- **Professional:** `{ "el": "checkStatus", "variant": "chip", "system": "Billing", "value":
  "$page.clinic.billingLinkState", "at": "$page.clinic.billingCheckedAt", "message": "{$page.clinic.billingMessage}",
  "id": "{$page.clinic.billingExternalId}", "run": { "procedure": "syncClinicBilling", "record": "$page.clinic" },
  "details": [] }`
- **Props:** `value` value (a state: off, checking, ok, attention, failed, notLinked, mapped from the app's own states)
  · `system` text · `at` value · `message` and `id` text · `run` run (check again, or sync now) · `details` slot · `fix`
  to · `count` value (the ring's outstanding count).
- **Parts / variants:** `root`, `icon`, `label`, `time`, `message`, `id`, `run`, `details`, `ring`, `phase` · `chip`,
  `cell`, `banner` (a required link is missing), `card` (a health grid), `ring` (a count; click to run), `bar` (the
  phases: scheduled → checking → clear, findings or failed).
- **States:** off; checking (a spinner, announced politely when done); OK; attention (findings, with a count and a
  review); failed (the reason, and retry); not linked (a link action); stale (last run long ago); no permission to run
  (no button; the reason shown).
- **Keyboard and ARIA:** `role=status`. The state is a word with an icon. "Checked 5 min ago" shows the absolute time on
  hover or focus, and actions are buttons.
- **Words** (`el.check.*`): `checking` "Checking…" · `ok` "OK" · `attention` "{n} findings" · `failed` "Failed:
  {reason}" · `notLinked` "Not linked" · `checked` "Checked {time}" · `run` "Check now".
- **SOLACE:** eligibility at check-in [04], [06]; medication safety and code verification [07]; links to outside
  systems on clinics, staff, patients and payers [04], [10]; system health [11]; card readers [06].
- **Other apps:** ShopCart payment and shipping provider status, a HAVEN payout account check, every app's operations
  health page.

### Admin and configuration

#### `permissionMatrix` · P1 · L
Who may do what: permissions (rows, grouped by area) against roles or users (columns). It handles dependencies,
inherited grants, search, bulk toggles, comparison and saving only the changes. The same grid links rows to ranked
targets.
- **Merged from:** permissionMatrix, the role form's permission multi-select and the read-only permissions page [11];
  linkMatrix (order ↔ diagnosis with ranks → `links`) [07]; "compare roles" ([redesign] §5.6).
- **Simple:** `{ "el": "permissionMatrix", "subjects": { "entity": "Role" }, "catalog": "permissions" }` (read-only)
- **Professional:**
```json
[
  { "el": "permissionMatrix", "mode": "editRoles", "catalog": "permissions", "subjects": { "entity": "Role", "label": "{$p.name}", "hide": ["SUPER_ADMIN"] },
    "grants": "RoleGrant", "needs": true, "inherited": true, "search": true, "compare": true, "export": "csv", "save": { "procedure": "saveGrants" } },
  { "el": "permissionMatrix", "variant": "links", "rows": "$page.orders", "columns": "$page.diagnoses", "name": "links", "max": 4, "ranked": true }
]
```
- **Props:** `catalog` lit (areas → groups → permissions, each with a code, label, description, prerequisites (all of
  or any of) and a restrictive flag) · `subjects` object or source · `grants` lit (an entity) · `mode` lit (`view`,
  `editRoles`, `editUsers`) · `needs`, `inherited`, `search`, `compare` and `export` lit · `save` run. For links:
  `rows` and `columns` values, `name` input, `max` lit, `ranked` lit.
- **Parts / variants:** `root`, `areas`, `area`, `search`, `columns`, `column`, `group`, `row`, `cell`, `inherited`,
  `noEffect`, `changed`, `groupToggle`, `summary`, `dirty`, `save`, `compare` · `wide` (many subjects), `compact` (one
  subject as a checklist, in a role sheet), `links`.
- **States:**
  - loading; an error with retry; an empty search ("No permissions match …"); no subjects ("Pick roles to show");
  - cells: granted, not granted, inherited (locked, saying from which role), changed (unsaved), or no effect (a
    prerequisite is missing, and which);
  - restrictive permissions flagged; dirty (n changes: Discard or Save); saving; a partial save failure;
  - "applies at next sign-in"; read-only.
- **Keyboard and ARIA:** a real table with row and column headers. Each cell's checkbox is named "{permission} for
  {role}", and group boxes are tri-state (`aria-checked="mixed"`). Arrows move between cells, Space toggles and
  Shift+Space toggles a group. Tooltips can be reached by focus.
- **Words** (`el.matrix.*`): `search` "Search permissions" · `inherited` "From {role}" · `noEffect` "Needs {permission}"
  · `restrictive` "Takes access away" · `changes` "{n} changes" · `nextSignIn` "Applies at next sign-in" · `compare`
  "Compare".
- **SOLACE:** roles, the permission matrix and user permissions [11], [access]; order ↔ diagnosis links (`links`)
  [07].
- **Other apps:**
  - a read-only "who can do what" on each team page: VOLT `/desk/team`, FOUNDRY `/reception/team`, HAVEN `/ops/team`,
    ShopCart `/admin/staff` (their roles are code-defined);
  - `links` for staff ↔ rooms or coaches ↔ class types.

#### `transitionTableEditor` · P2 · L
The rules of a workflow: which state may go to which, who may move it, and what it needs. It shows them as a matrix, a
list or a diagram, with checks and a "see as role" preview.
- **Merged from:** transitionTableEditor [11]; the state transition settings and logs [03], [08], [11]; the `diagram`
  block (read-only).
- **Simple:** `{ "el": "transitionTableEditor", "workflow": "appointmentFlow" }` (read-only: a diagram and a list, like
  the block)
- **Professional:** `{ "el": "transitionTableEditor", "workflow": "appointmentFlow", "views": ["diagram", "matrix",
  "list"], "edit": { "procedure": "saveTransitionRules" }, "actors": { "entity": "Role" }, "testAs": true, "history": {
  "entity": "AppointmentTransition" } }`
- **Props:** `workflow` lit (the states and rules, from the workflow file or a table) · `views` lit · `edit` run (makes
  the rules editable) · `actors` source · `testAs` lit · `history` source (with an actor column) · `validate` lit.
- **Parts / variants:** `root`, `views`, `diagram`, `state`, `edge`, `matrix`, `cell`, `actor`, `rule`, `guard`,
  `system`, `issues`, `testAs`, `history` · `diagram` (the read-only default), `matrix`, `list`.
- **States:** read-only; editing (dirty); validation warnings (an unreachable state, a final state with exits, a state
  with no exit); system-only transitions (dashed, locked); saving; history loading.
- **Keyboard and ARIA:** the matrix is an APG grid ("from Booked to Checked in: Front desk, MA"), and its chips can be
  removed by keyboard. The list is the diagram's text alternative.
- **Words** (`el.transitions.*`): `from` "From" · `to` "To" · `system` "System only" · `reason` "Needs a reason" ·
  `unreachable` "{state} can't be reached" · `testAs` "See as {role}".
- **SOLACE:** the rules of appointments, services, notes, specimens, claims, orders and custom lab review [11]; the
  state transition logs [03], [08], [11].
- **Other apps:** read-only on every app's "How it works" page: FOUNDRY `/reception/flows`, VOLT `/desk/flows`, EMBER
  `/host/how-it-works`, Fluff `/salon/how-it-works`, ATLAS `/ops/how-it-works`, AFTERGLOW `/crew/how-it-works`, HAVEN
  `/ops/how-it-works`, ShopCart `/admin/workflows`.

#### `settingsShell` · P1 · M
One place for many settings: grouped navigation with search, each tool on its own URL, and items shown by permission,
with badges.
- **Merged from:** settingsShell [11]; the Admin areas ([redesign] §2.2, §5.6); the preferences sections [01].
- **Simple:** `{ "el": "settingsShell", "menu": "settings" }` (a `frontend.menus` key: groups and pages)
- **Professional:** `{ "el": "settingsShell", "menu": "settings", "search": true, "remember": true, "guard": true,
  "variant": "rail" }`
- **Props:** `menu` lit (sections → items with page, icon, description, roles and badge) · `search` lit · `remember`
  lit · `guard` lit.
- **Parts / variants:** `root`, `nav`, `search`, `group`, `item`, `icon`, `description`, `badge`, `panel`, `empty` ·
  `rail` (grouped navigation and a panel), `cards` (a landing page of grouped cards), `select` (phones).
- **States:** no permitted items (it says which permission is needed); the panel loading; a panel error; leaving with
  unsaved changes (confirm); search with no match.
- **Keyboard and ARIA:** a `nav` landmark labelled "Settings", with `aria-current` on the open item. ↑↓ move in the
  navigation, and focus moves to the panel's heading on change. Search filters, with a count.
- **Words** (`el.settings.*`): `search` "Search settings" · `none` "You don't have access to settings: ask an admin for
  {permission}" · `leave` "Leave without saving?".
- **SOLACE:** the Settings and Admin areas: access, code sets, billing, integrations, AI, compliance, clinic [10],
  [11]; preferences [01].
- **Other apps:** ShopCart and NORDE catalogue settings (`/admin/categories`, `/admin/brands`, `/admin/coupons`,
  `/admin/shipping-methods`), the VOLT desk set-up (classes, coaches, rooms, plans), the FOUNDRY reception set-up (rooms,
  plans).

#### `importWizard` · P2 · L
Bring rows in from a file safely. You upload it, match the columns, and preview row errors and duplicates. Then you
choose how to apply, confirm and read the result.
- **Merged from:** importWizard [10]. No admin screen in the reference app could import [10].
- **Simple:** `{ "el": "importWizard", "entity": "City" }` (columns from the entity's form; create only)
- **Professional:** `{ "el": "importWizard", "entity": "Payer", "columns": [ { "field": "name", "required": true }, {
  "field": "payerCode", "required": true }, { "field": "state" } ], "dedupeBy": ["payerCode"], "modes": ["create",
  "upsert"], "template": true, "dryRun": true }`
- **Props:** `entity` lit · `columns` items (field, label, required, parse) · `dedupeBy` lit · `modes` lit · `template`
  lit · `dryRun` lit · `maxRows` lit.
- **Parts / variants:** `root`, `steps`, `upload`, `map`, `preview`, `errors`, `options`, `confirm`, `result`,
  `errorFile` · `fullscreen` (a dialog), `page`.
- **States:** per step (the kit `steps`); a file too big or of the wrong type; a required column not mapped; a preview
  with row errors and duplicates; importing (`jobProgress`); the result (created, updated, skipped, failed, with an
  error file).
- **Keyboard and ARIA:** the kit `steps`. Mapping uses `matchPicker` rows. The preview is a table whose error cells say
  what is wrong in text.
- **Words** (`el.import.*`): `upload` "Upload a CSV or XLSX file" · `template` "Download a template" · `map` "Match
  your columns" · `errors` "{n} rows have problems" · `confirm` "Import {n} rows" · `result` "{created} created,
  {updated} updated, {failed} failed".
- **SOLACE:** master data (cities, states, departments, payers, staff) [10]; code sets [11].
- **Other apps:** ShopCart and NORDE products and stock, VOLT and FOUNDRY member lists when moving from another system,
  HAVEN listings, ATLAS departures.

#### `spreadsheetGrid` · P2 · L
A keyboard-first grid of editable values (rows × columns). Each cell saves on its own, with undo and a change log.
- **Merged from:** spreadsheetGrid (CPT × payer prices) [11]; fee schedules and stock counts.
- **Simple:** `{ "el": "spreadsheetGrid", "rows": { "entity": "CptCode" }, "columns": { "entity": "Payer" }, "cell": {
  "entity": "Price", "value": "amountCents" } }`
- **Professional:** `{ "el": "spreadsheetGrid", "rows": { "entity": "CptCode", "label": "{$p.code} {$p.name}" },
  "columns": { "entity": "Payer", "label": "{$p.name}" }, "cell": { "entity": "Price", "value": "amountCents" },
  "format": "money", "max": 1000000, "save": "cell", "undo": true, "log": true, "freeze": 1, "paste": true }`
- **Props:** `rows` and `columns` sources with label templates · `cell` object (entity, value, keys) · `format` lit ·
  `min` and `max` lit · `save` lit (`cell` or `explicit`) · `undo`, `log`, `freeze` and `paste` lit.
- **Parts / variants:** `root`, `head`, `rowHead`, `cell`, `editor`, `saving`, `error`, `log`, `undo`, `toolbar` ·
  `grid`.
- **States:** loading; empty; editing a cell; saving (a spinner per cell); saved; invalid (the message in the cell); a
  conflict; read-only.
- **Keyboard and ARIA:** an APG data grid. Arrows move, Enter edits, Tab and Shift+Tab move on, Esc cancels, Delete
  clears and Ctrl+Z undoes. Headers are row and column headers.
- **Words** (`el.sheet.*`): `saving` "Saving…" · `saved` "Saved" · `undo` "Undo {change}" · `log` "Changes" · `invalid`
  "Not a valid amount".
- **SOLACE:** CPT × insurance pricing and service prices [11].
- **Other apps:** FOUNDRY plan × room credits, VOLT plan × class type prices, HAVEN prices by listing and month,
  ShopCart bulk edits of variant price and stock.

#### `jsonViewer` · P2 · S
Read structured data (a payload, a configuration) as a collapsible, searchable tree with copy. Editing it with
validation is `field` `type: "json"`.
- **Merged from:** jsonViewer (audit logs) [02]; integration and notification payloads [01], [11]; the code block of
  fax testing [11].
- **Simple:** `{ "el": "jsonViewer", "value": "$page.log.payload" }`
- **Professional:** `{ "el": "jsonViewer", "value": "$page.log.payload", "expanded": 2, "search": true, "copy": true,
  "redact": ["$.patient.ssn", "$.card"] }`
- **Props:** `value` value · `expanded` lit · `search` lit · `copy` lit · `redact` lit (paths shown masked).
- **Parts / variants:** `root`, `node`, `key`, `value`, `toggle`, `copy`, `search` · `tree`, `raw`.
- **States:** empty; not valid JSON (shown as text, with a notice); large (nodes load lazily); copied.
- **Keyboard and ARIA:** an APG tree; copy is announced.
- **Words** (`el.json.*`): `copy` "Copy" · `copied` "Copied" · `invalid` "Not valid JSON: shown as text".
- **SOLACE:** audit log detail [02]; notification deliveries [01], [11]; AI model configuration [11].
- **Other apps:** ShopCart payment provider responses (`/admin/payments/[id]`), webhook logs in any app.

---

## D. Composite patterns

These are pages built from elements. Each is written once, as a fragment with params (layer C) or a kit block, and
draws nothing new.

| Composite | What it is | Built from | SOLACE | Other apps |
|---|---|---|---|---|
| `crudScreen` | A master-data page from one declaration per entity: header, search and filters, a server table, row actions, a bulk bar, a side-sheet form with sections and a guard, a detail sheet with related lists and history, import and export. Variants: `lookup` (one-field lists with an inline add row), `synced` (an outside source: Sync now, last synced, row sync status), `people` (avatars, roles and clinics as badges; invite, reset password, deactivate), `devices` (health and test connection) | `pageHeader`, `filters`+, `dataTable`+, `rowActionMenu`, `bulkBar`, `dialog`+ (sheet), `field`+ (sections), `facts`, `tabs`+, `timeline`, `versionHistoryDiff`, `importWizard`, `checkStatus`, `emptyState`, `toast` | hubs, clinics, staff, consultants, payers, departments, states, cities, devices [10]; code sets, services, CPT, AI models [11]; categories, definitions, items [12]; holidays [03] | VOLT `/desk/classes`, `/desk/rooms`, `/desk/plans`; FOUNDRY `/reception/rooms`, `/reception/plans`; ShopCart `/admin/brands`, `/admin/coupons`; HAVEN `/ops/categories` |
| `worklistLayout` | The standard staff list page: a context header (clinic · date), a toolbar (search, period, filters, views), a table with row actions and bulk; optionally a context card (find a patient, then act), a detail pane beside the list (master–detail; a sheet on phones), or live mode (a monitoring board) | `pageHeader`, `periodPicker`, `filters`+, `dataTable`+, `rowActionMenu`, `bulkBar`, `recordBanner` (`card`), `splitPane`, `dialog` (sheet), `kpiCard` (`tile`), `emptyState`, `pagination` | encounters and services [06]; notes to approve, completed notes, addendums [08]; specimens, order notes, letters, faxes, the monitoring board [09]; reports and audit [02]; notes and care plans [05]; deliveries [01]; export jobs [11] | VOLT `/desk/memberships`, FOUNDRY `/reception/bookings`, ShopCart `/admin/orders`, AFTERGLOW `/crew/orders`, HAVEN `/ops/reservations` |
| `splitReviewPane` | A document on one side and the decision on the other, with a sticky footer of live counts and the next action; J/K move to the next item | `splitPane`, `documentViewer` (`pane`), `matchPicker`, `choice`+, `field`+, `aiSuggestionReview`, `preflightChecklist`, `notice`, `toast` | the approval preview [08]; patient report review [06]; fax review [09]; medication upload [05]; result upload [06] | HAVEN `/ops/listings` (photos and the decision), ShopCart `/admin/returns/[id]`, FOUNDRY `/reception/applications/[id]` |
| `patientWorkspace` | One patient, one place ([redesign] §5.2): the banner, sections, a right rail of open tasks and recent activity, and a quick view in the context drawer | `recordBanner`, `tabs`+, `editableList`, `codedTermPicker`, `reconcileList`, `trendChart`, `timeline`, `dataTable`+, `documentViewer`, `fileUpload`, `insuranceCardEditor`, `priceSummary`+, `threadList`, `thread`, `kpiCard`, `splitPane` (`dock`), `rowActionMenu` | the patient record [05]; registration data [04]; billing and encounters [06] | the record page of an EMBER guest, a Fluff pet or a VOLT member (banner, tabs, lists) |
| `visitWorkspace` | The note ([redesign] §5.3): the journey and actions in the header, then sections, the note and the co-pilot side by side | `recordBanner` (`compact`), `steps`+ (journey), `rowActionMenu` (`bar`), `splitPane`, `sectionedDocumentEditor`, `editableList`, `codedTermPicker`, `orderBasket`, `aiSuggestionReview`, `voiceCapture`, `citations`, `preflightChecklist`, `signatureStep`, `notice` (`state`, `mode`), `versionHistoryDiff`, `documentViewer`, `sendDialog`, `dock`, `embeddedFrame`, `jobProgress` | the note editor [07]; the note workflow [08]; services from the visit [06] | a Fluff report card during a groom; the HAVEN listing editor (sections and preview, without AI) |
| `todayBoard` | Each role's landing page ([redesign] §2.3, §5.1): KPIs, then the day's work: the schedule and journey board for the front desk; the rooming queue for medical assistants; the agenda, notes to sign and results for providers; approvals for supervisors; health and failed deliveries for admins | `pageHeader`, `kpiCard`, `resourceScheduler` (`resourceDay`, `agenda`), `kanban`, `approvalInbox`, `triageInbox`, `notificationCenter` (`page`), `checkStatus`, `dataTable`+ (live), `countdown`+, `barList` | dashboards [02]; schedule [03]; encounters [06]; approvals [08]; worklists [09]; system health [11] | EMBER `/host` Tonight, Fluff `/salon`, FOUNDRY `/reception`, VOLT `/desk`, AFTERGLOW `/crew` |
| `documentComposer` | Letters and notes to send: capture → form → preview → sign → send | `wizardShell`, `voiceCapture`, `sectionedDocumentEditor` (preview template), `documentViewer`, `signatureStep`, `sendDialog`, `jobProgress` | official letters and work notes [09]; order notes [08] | a HAVEN house manual, FOUNDRY membership letters, ATLAS itinerary letters |
| `insightsDashboard` | A period, tabs, KPIs with drill-down, charts, ranked lists and report jobs | `pageHeader`, `periodPicker`, `tabs`+, `kpiCard`, `chart`+, `barList`, `trendChart`, `dataTable`+, `filters`+, `jobProgress` | dashboards, reports and AI usage [02]; AI model analysis [11] | the ShopCart `/admin` dashboard, HAVEN `/hosting/insights` and `/hosting/earnings` |
| `visitCheckout` | Settle a visit's money: what is owed by bucket, collecting it, the receipt | `priceSummary`+ (lines, buckets), `paymentMethodPicker`, `field`+ (money), `checkStatus` (the card reader), `sendDialog` (receipt), `documentViewer` (invoice), `rowActionMenu` | payments, online payments and pending payments [06], [04] | EMBER deposits, FOUNDRY day passes, ShopCart `/admin/payments` |

`crudScreen` upgrades the `crud` block, so a master-data page stays one declaration of the what, not the how:

```json
{ "el": "block", "block": { "type": "crud", "entity": "Clinic", "lead": "Practice locations, their hub, contact, billing and links.",
  "search": ["name", "city"], "filters": [ { "field": "hub" }, { "field": "state" } ],
  "columns": [ { "field": "name", "link": true }, { "field": "hub" }, { "field": "city" }, { "field": "timezone", "hide": "md" }, { "field": "status", "status": true } ],
  "rowActions": ["view", "edit", "archive"], "bulk": ["export", "archive"],
  "form": { "sections": [ { "title": "Profile", "fields": ["hub", "name", "timezone"] }, { "title": "Contact and address", "fields": ["phone", "email", "address"] } ] },
  "detail": { "related": ["employees", "paymentDevices", "holidays"], "history": true }, "import": true, "export": true } }
```

---

## E. Build order

Each phase ends with its elements in the gallery (`specs/elements`), their keyboard maps in `elements.keyboard.ts`
and their photos in every app's design (`elements.matrix.ts`). Each phase is then used by SOLACE and by the second
adopter named below.

| Phase | Kit extensions (B) | New elements (C) | Unblocks in SOLACE | Second adopter |
|---|---|---|---|---|
| 1 · Foundations (P0) | `dataTable`, `filters`, `combobox`, `field`, `choice`, `dialog`, `tabs`, `steps`, `countdown`, `meter`, `calendar` | `menu`, `toast`, `notice`, `hoverCard`, `splitPane`, `periodPicker`, `rowActionMenu` | every list and form; action menus and dialogs | the ShopCart and NORDE admin lists (server tables, row actions); `rowActionMenu` replaces the `workflowActions` block |
| 2 · Shell and front desk (P0) | `siteHeader`, `priceSummary` | `contextSwitcher`, `notificationCenter`, `otpInput`, `recordBanner`, `kpiCard`, `checkStatus`, `slotPicker`, `resourceScheduler`, `kanban`, `wizardShell`, `preflightChecklist`, `addressBlock`, `fileUpload`, `insuranceCardEditor`, plus a server slots query (a scheduling capability) | sign-in, the shell, Today for the front desk and medical assistants, the schedule, booking, registration, check-in with eligibility | Fluff: `/salon/appointments` (`resourceScheduler`), `/salon` (`kanban`), `/book` (`slotPicker`); EMBER `/host` (`kpiCard`) |
| 3 · Visit and sign-off (P0) | — | `codedTermPicker`, `editableList`, `sectionedDocumentEditor`, `orderBasket`, `documentViewer`, `signatureStep`, `approvalInbox` | the chart lists, the note, orders, signing, approval | EMBER `/host/requests` and FOUNDRY `/reception/applications` (`approvalInbox`); the HAVEN listing editor (`sectionedDocumentEditor`); VOLT's waiver at `/join` (`signatureStep`) |
| 4 · Workflow depth (P1) | `thread`, `range` | `bulkBar`, `timeline`, `threadList`, `dock`, `commandPalette`, `weeklyHours`, `frequencyInput`, `repeater`, `questionnaireForm`, `sendDialog`, `paymentMethodPicker`, `duplicateGuard`, `recordMerge`, `versionHistoryDiff`, `jobProgress`, `matchPicker`, `reconcileList`, `quickPickOverlay`, `triageInbox`, `embeddedFrame` | the Inbox, checkout and payments, messaging, record hygiene, letters, prescribing | HAVEN `/hosting/inbox` (`threadList`), ShopCart order history (`timeline`), ATLAS travellers (`repeater`), HAVEN `/hosting/quick-replies` (`quickPickOverlay`) |
| 5 · AI, insights, settings (P1) | `chart` | `trendChart`, `aiSuggestionReview`, `voiceCapture`, `citations`, `settingsShell`, `permissionMatrix` | the co-pilot and dictation, vitals trends, dashboards, settings and access | HAVEN `/hosting/insights` (`chart`, `trendChart`); the team pages (`permissionMatrix`, read-only) |
| 6 · Admin depth (P2) | `chart` `treemap` and `icicle`; `tabs` `closable` | `treeView`, `barList`, `transitionTableEditor`, `importWizard`, `spreadsheetGrid`, `jsonViewer`; the `editableList` print layout | workflow rules, imports, price grids, the custody tree | every "How it works" page (`transitionTableEditor`); ShopCart product import (`importWizard`) |

**Dependencies** (an arrow means "is used by"; dotted means it arrives in a later phase). Elements that build on no
other new element are left out.

```mermaid
flowchart LR
  subgraph have["In the kit today"]
    blkTable["table and crud blocks"]
    blkActions["workflowActions block and actions.tsx"]
    blkProgress["progress block"]
    blkKpi["kpi block"]
    blkTimeline["timeline block"]
    blkDiagram["diagram block"]
  end
  subgraph ph1["1 · Foundations"]
    kTable["dataTable +"]
    kFilters["filters +"]
    kCombo["combobox +"]
    kField["field +"]
    kChoice["choice +"]
    kDialog["dialog +"]
    kTabs["tabs +"]
    kSteps["steps +"]
    kCount["countdown +"]
    kMeter["meter +"]
    kCal["calendar +"]
    menu
    toast
    notice
    hoverCard
    splitPane
    periodPicker
    rowActionMenu
  end
  subgraph ph2["2 · Shell and front desk"]
    kHeader["siteHeader + sidebar"]
    contextSwitcher
    notificationCenter
    otpInput
    recordBanner
    kpiCard
    checkStatus
    slots["slots query, a new server capability"]
    slotPicker
    resourceScheduler
    kanban
    wizardShell
    preflightChecklist
    addressBlock
    fileUpload
    insuranceCardEditor
  end
  subgraph ph3["3 · Visit and sign-off"]
    codedTermPicker
    editableList
    sectionedDocumentEditor
    orderBasket
    documentViewer
    signatureStep
    approvalInbox
  end
  subgraph ph4["4 · Workflow depth"]
    bulkBar
    timeline
    dock
    commandPalette
    weeklyHours
    frequencyInput
    questionnaireForm
    sendDialog
    paymentMethodPicker
    recordMerge
    versionHistoryDiff
    jobProgress
    matchPicker
    reconcileList
    triageInbox
    embeddedFrame
  end
  subgraph ph5["5 · AI, insights and settings"]
    kChart["chart +"]
    trendChart
    aiSuggestionReview
    voiceCapture
    citations
    settingsShell
    permissionMatrix
  end
  subgraph ph6["6 · Admin depth"]
    transitionTableEditor
    importWizard
    spreadsheetGrid
  end
  blkTable --> kTable
  blkActions --> rowActionMenu
  blkProgress --> kSteps
  blkKpi --> kpiCard
  blkTimeline --> timeline
  blkDiagram --> transitionTableEditor
  menu --> rowActionMenu
  kDialog --> rowActionMenu
  toast --> rowActionMenu
  rowActionMenu --> kTable
  kFilters --> kTable
  periodPicker --> kFilters
  kCal --> periodPicker
  kCombo --> contextSwitcher
  contextSwitcher --> kHeader
  notificationCenter --> kHeader
  commandPalette -.-> kHeader
  hoverCard --> recordBanner
  rowActionMenu --> recordBanner
  kMeter --> kpiCard
  kMeter --> checkStatus
  slots --> slotPicker
  slots --> resourceScheduler
  kCal --> resourceScheduler
  periodPicker --> resourceScheduler
  hoverCard --> resourceScheduler
  menu --> resourceScheduler
  kCount --> kanban
  rowActionMenu --> kanban
  kSteps --> wizardShell
  preflightChecklist --> wizardShell
  kCombo --> addressBlock
  checkStatus --> insuranceCardEditor
  addressBlock --> insuranceCardEditor
  fileUpload --> insuranceCardEditor
  kCombo --> codedTermPicker
  codedTermPicker --> editableList
  toast --> editableList
  kTabs --> sectionedDocumentEditor
  splitPane --> sectionedDocumentEditor
  editableList --> sectionedDocumentEditor
  codedTermPicker --> orderBasket
  preflightChecklist --> orderBasket
  checkStatus --> orderBasket
  matchPicker -.-> orderBasket
  preflightChecklist --> signatureStep
  otpInput --> signatureStep
  kDialog --> signatureStep
  documentViewer --> approvalInbox
  splitPane --> approvalInbox
  kCount --> approvalInbox
  kTable --> approvalInbox
  bulkBar -.-> kTable
  kChoice --> questionnaireForm
  kChoice --> sendDialog
  kChoice --> paymentMethodPicker
  checkStatus --> paymentMethodPicker
  kField --> weeklyHours
  kField --> frequencyInput
  kCombo --> recordMerge
  kDialog --> recordMerge
  versionHistoryDiff --> reconcileList
  codedTermPicker --> matchPicker
  kMeter --> matchPicker
  matchPicker --> triageInbox
  documentViewer --> triageInbox
  jobProgress --> triageInbox
  splitPane --> triageInbox
  dock --> embeddedFrame
  dock --> voiceCapture
  kChart --> trendChart
  trendChart -.-> kpiCard
  jobProgress --> aiSuggestionReview
  matchPicker --> aiSuggestionReview
  citations --> aiSuggestionReview
  toast --> aiSuggestionReview
  kHeader --> settingsShell
  kTabs --> settingsShell
  fileUpload --> importWizard
  matchPicker --> importWizard
  jobProgress --> importWizard
  kSteps --> importWizard
  editableList --> spreadsheetGrid
```

---

## F. Name index

Every name a module proposed, alphabetically, and what it became. "B" means a kit extension (§B), "D" a composite
(§D). Rows marked *shorthand* are the modules' informal words for kit pieces.

| Proposed name | Modules | Became |
|---|---|---|
| actionMenu | [04], [08] | `rowActionMenu` (row menus); `menu` (panels with sections) |
| activityTimeline | [03], [05] | `timeline` |
| addressBlock | [04] | `addressBlock` |
| aiActionButton | [07] | `jobProgress` (`inline` trigger) |
| aiAssistStrip | [06] | `jobProgress` (`inline`) and `aiSuggestionReview` |
| aiCheckStatusBar | [07] | `checkStatus` (`bar`) |
| aiDraftReview | [07] | `aiSuggestionReview` (`draft`) |
| aiExclusionsBanner | [07] | `reconcileList` (`excluded`) |
| aiJobProgress | [07] | `jobProgress` |
| aiProgressDialog | [09] | `jobProgress` (`modal`) |
| aiProgressOverlay | [07] | `jobProgress` (`modal`) |
| aiRecommendationCard | [07] | `aiSuggestionReview` (`inline`) |
| aiSuggestionList | [07] | `aiSuggestionReview` (`checklist`) |
| aiSuggestionPanel | [07] | `aiSuggestionReview` (`panel`) |
| aiSuggestionReview | [07] | `aiSuggestionReview` |
| alertBanner | [09] | `notice` |
| anchoredInboxPanel | [09] | `notificationCenter` (`popover`) |
| appVersionInfo | [01] | `siteHeader` (B: `version`) |
| approvalInbox | [08] | `approvalInbox` |
| assignmentCell | [09] | `dataTable` (B: `assignment` column) |
| attachmentTray | [01] | `fileUpload` (`chips`) inside `thread` (B) |
| attemptTimeline | [11] | `timeline` (nested attempts) |
| attestationReview | [07] | `preflightChecklist` (override with a reason) |
| authLayout | [01] | page `layout: "auth"` with `aside` ([FORMAT] §4.3); no element |
| autosaveIndicator | [06] | the `form.autosave` binding and the save status of `sectionedDocumentEditor` |
| badge *(shorthand)* | [05], [10] | `status` |
| badgeGroup | [10] | `dataTable` (B: `badges` column) |
| banner | [01], [02], [05], [10], [12] | `notice`; a record's identity banner is `recordBanner`; a page's heading band is `pageHeader` |
| bucketBoard | [09] | `kanban` (`buckets`) |
| bulkBar | [10] | `bulkBar` |
| bulkSelectionBar | [07] | `bulkBar` |
| candidateReviewDialog | [07] | `matchPicker` (`accordion`, in a dialog) |
| catalogLookupDialog | [07] | `codedTermPicker` (`dialog`) |
| changeSetDialog | [08] | `versionHistoryDiff` (changes, in a dialog) |
| channelPicker | [04] | `sendDialog` (channels) |
| channelTrigger | [01] | `notificationCenter` (`channel`) |
| chartSummaryCard | [07] | `recordBanner` (`hover`) inside `hoverCard` |
| chatDock | [01] | `dock` (`window`) |
| checkbox *(shorthand)* | [05], [10] | `field` (switch) or `choice` `multiple` |
| chip *(shorthand)* | [05] | `status` |
| chipMultiSelect | [09] | `choice` (B: chips with `min`) |
| choiceDialog | [07] | `dialog` (B: `kind: "choice"`) |
| choiceWithOther | [04] | `choice` (B: `other`) |
| citationMarkers | [07] | `citations` |
| claimTimeline | [06] | `steps` (B: journey) and `timeline` (payer responses) |
| codeChips | [06] | `codedTermPicker` (`chips`) |
| codedTermList | [07] | `codedTermPicker` (`chips`) |
| codedTermPicker | [05], [07] | `codedTermPicker` |
| codeHeroHeader | [07] | `kpiCard` (`hero`) |
| codeLinkDialog | [07] | `codedTermPicker` (`dialog`, suggestions and "No code") |
| codeMatchPicker | [07] | `matchPicker` |
| codePicker | [11] | `codedTermPicker` |
| codeReconciliationDialog | [07] | `matchPicker` |
| codeSetTable | [11] | `crudScreen` (D: `lookup`) |
| confidenceCell | [09] | `meter` (B: `pill`, `bands`) in a `dataTable` column |
| confirmDialog | [01], [08] | `dialog` (B: `kind: "confirm"`) |
| connectionBanner | [07] | `notice` (live); the connection states of `voiceCapture` |
| consensusResultPicker | [07] | `matchPicker` (model votes as evidence) |
| consentBlock | [04] | `signatureStep` (`consent`) |
| consentGate | [01] | `signatureStep` (`consent`, versioned) |
| contextMenu | [03], [09] | `menu` (`context`); on rows, `rowActionMenu` |
| contextSwitcher | [01] | `contextSwitcher` |
| coverageCard | [04], [06] | `insuranceCardEditor` |
| crudScreen | [10] | `crudScreen` (D) |
| crudTriple | [12] | `crudScreen` (D) |
| custodyTree | [12] | `treeView` |
| dateInput | [04] | `field` (B: segmented `date`) |
| datePeriodPicker | [06] | `periodPicker` |
| datePicker *(shorthand)* | [10] | `field` (date) with `calendar` |
| dateRangePicker *(shorthand)* | [05] | `calendar` (`range`) or `periodPicker` |
| decisionLog | [07] | `aiSuggestionReview` (`log`), drawn as a `timeline` |
| deltaBadge | [02] | `kpiCard` (`delta`) |
| descriptionList *(shorthand)* | [05] | `facts` |
| detailSheet | [10] | `dialog` (sheet) with `facts` and `tabs` |
| diagnosisCard | [07] | `card` with `meter` (B) and `checkStatus` |
| diagramViewer | [07] | `documentViewer` (diagram content, P2) |
| dictationButton | [01] | `voiceCapture` (`button`) |
| diffList | [07] | `versionHistoryDiff` (changes) |
| diffRow | [07] | `reconcileList` (diff rows) |
| diffViewer | [02] | `versionHistoryDiff` (changes) |
| dockBar | [07] | `dock` (`bar`) |
| documentChip | [05] | `documentViewer` (`chip`) |
| documentComposer | [09] | `documentComposer` (D), on `sectionedDocumentEditor` `steps` |
| documentPreview | [07], [09] | `sectionedDocumentEditor` (preview pane) |
| documentReviewWorkspace | [09] | `triageInbox` (`review`); `splitReviewPane` (D) |
| documentStateBanner | [08] | `notice` (`state`) |
| documentUpload | [04] | `fileUpload` |
| documentViewer | [01], [05], [06] | `documentViewer` |
| documentViewerCard | [08] | `documentViewer` (`card`) |
| donutChart | [02] | `chart` (B: `donut`) |
| dosageFrequencyInput | [07] | `frequencyInput` |
| dosingSchedule | [07] | `frequencyInput` (derived totals) |
| dotTimeline | [05], [09] | `trendChart` (`strip`) |
| draftKeepToggle | [07] | `aiSuggestionReview` (`draft`) |
| dragDeleteZone | [07] | `editableList` (delete with undo; no drop zone) |
| dragToDeleteZone | [07] | `editableList` (delete with undo) |
| drawer *(shorthand)* | [05] | `dialog` (sheet) |
| drilldownDialog | [02] | `kpiCard` (`drill`) |
| drugPicker | [07] | `codedTermPicker` (`steps` cascade) |
| duplicateCheck | [04] | `duplicateGuard` |
| duplicateGuardBanner | [11] | `duplicateGuard` |
| editableGrid | [10] | `editableList` |
| elapsedTimer | [07] | `countdown` (B: `since`) |
| eligibilityBanner | [04] | `insuranceCardEditor` (its check, drawn with `checkStatus` `banner`) |
| eligibilityReport | [04] | `insuranceCardEditor` (report) |
| embeddedPartnerFrame | [07] | `embeddedFrame` |
| encounterReadinessGauge | [07] | `preflightChecklist` (`gauge`) |
| entityMultiPicker | [03] | `combobox` (B: `multiple`) |
| entityPreviewCard | [10] | `facts` (`tiles`) in a `card` |
| errorDetailsDialog | [08] | `dialog` (B: `kind: "error"`) |
| eventTimeline | [05], [09] | `timeline` |
| examSystemList | [07] | `sectionedDocumentEditor` (`findings` section) |
| exclusiveOption | [04] | `choice` (B: `exclusive`) |
| expandableRow | [02] | `dataTable` (B: expandable rows) |
| exportButton | [06] | `dataTable` (B: `export`) |
| exportMenu | [10] | `dataTable` (B: `export`) |
| exportReview | [07] | `reconcileList` |
| fileDrop | [05] | `fileUpload` |
| flagChip | [08], [09] | `status` (tone and icon) |
| formSection | [10] | `field` form `sections` (B) |
| goalTracker | [02] | `kpiCard` (`hero` with a target and pace) |
| groupedListEditor | [11] | `editableList` (`groupBy`) |
| groupedPickList | [06] | `choice` (B: rows from a source, groups, tags) |
| groupSegmentedControl | [07] | `choice` (B: `create`) |
| healthCheckGrid | [11] | `checkStatus` (`card` grid) |
| hoverCard | [02], [03] | `hoverCard` |
| hoverMenuButton | [07] | `menu` (`hover`) |
| icicle | [02] | `chart` (B: `icicle`, P2) |
| iconBadgeButton | [01] | `notificationCenter` (`channel` trigger) |
| impactPreviewDialog | [06] | `dialog` (B: `kind: "confirm"` with `impact`) |
| importExportDialog | [07] | `reconcileList` |
| importPicker | [07] | `choice` (B: rows from a source, duplicates disabled) |
| importWizard | [10] | `importWizard` |
| inlineGridEditor | [11] | `editableList` (`table`) |
| inlineSpellcheck | [07] | `field` (B: `spellcheck`) |
| integrationStatus | [04] | `checkStatus` |
| jobQueueTable | [11] | `dataTable` (B: `live`, `meter` column) with `rowActionMenu` |
| journeyTracker | [06] | `steps` (B: journey) |
| jsonViewer | [02] | `jsonViewer` |
| keepToggle | [07] | `aiSuggestionReview` (`draft`) |
| kpiCard | [02] | `kpiCard` |
| kpiTiles | [09] | `kpiCard` (`tile`, filters a list) |
| ledgerSummary | [06] | `priceSummary` (B: `buckets`) |
| linkedItemsCell | [09] | `dataTable` (B: `linked` column) |
| linkedRecordsBar | [08] | `combobox` (B: `chips`) |
| linkMatrix | [07] | `permissionMatrix` (`links`) |
| list *(shorthand)* | [05] | `each` with `card` |
| listWithInlineHistory | [05] | `editableList` (`history`) |
| liveTranscript | [07] | `voiceCapture` (`transcript`) |
| llmPicker | [07] | `field` (B: `optionHints`) |
| loadingOverlay | [02] | `jobProgress` (`modal`); dashboards use per-card skeletons |
| lookupDialog | [10] | `codedTermPicker` (`dialog`) |
| mappingTable | [09] | `matchPicker` (`rows`) |
| masterDetail | [02], [05] | `worklistLayout` (D: detail pane) |
| matchCandidateList | [09] | `matchPicker` (`single`) |
| megaMenu | [01] | dropped: `siteHeader` (B: `sidebar` groups) |
| menu | [01], [05], [10] | `menu`; row menus are `rowActionMenu` |
| messagePreview | [04] | `sendDialog` (preview) |
| metricTile | [05] | `kpiCard` (selectable, with `spark`) |
| modelComparisonGrid | [07] | a grid of `card` with `meter` and `tabs` (no element, P2) |
| moneyInput | [06] | `field` (B: money `max`, `computed`) |
| monitoringBoard | [09] | `worklistLayout` (D: live) with `dataTable` (B: `live`) |
| multiSelect *(shorthand)* | [05] | `combobox` (B: `multiple`) |
| navRail | [01] | `siteHeader` (B: `sidebar`) |
| notice | [10] | `notice` |
| notificationCenter | [01] | `notificationCenter` |
| orderBasket | [07] | `orderBasket` |
| orderBasketReview | [07] | `orderBasket` (`review`) with `matchPicker` |
| orderedChecklist | [07] | `choice` (B: `ordered`, `max`) |
| orderedOptionListEditor | [11] | `editableList` (ordered; saved rows locked) |
| otpInput | [01] | `otpInput` |
| passwordField | [01] | `field` (B: `password`) |
| patientBanner | [04], [06], [07] | `recordBanner` |
| patientContextCard | [09] | `recordBanner` (`card`) |
| paymentMethodPicker | [06] | `paymentMethodPicker` |
| pdfViewer | [07], [09] | `documentViewer` |
| pdfViewerDialog | [07] | `documentViewer` (`dialog`) |
| percentField | [07] | `field` (B: `unit: "%"`) |
| periodNavigator | [03], [05] | `periodPicker` |
| periodPicker | [02] | `periodPicker` |
| permissionMatrix | [11] | `permissionMatrix` |
| personCell | [04] | `dataTable` (B: `person` column) |
| phoneInput | [04] | `field` (B: `phone`) |
| pickListDialog | [10] | `choice` (B: rows from a source) in a `dialog` |
| precisionDateInput | [07] | `field` (B: `precision`) |
| preflightChecklist | [08] | `preflightChecklist` |
| problemOrientedPlan | [07] | `orderBasket` (`grouped`) |
| progress *(shorthand)* | [05] | `meter` |
| progressDialog | [08] | `jobProgress` (`modal`) |
| progressOverlay | [02] | `jobProgress` |
| progressRingButton | [07] | `meter` (B: `ring` with `run`); `checkStatus` (`ring`) |
| questionnaireForm | [05], [07] | `questionnaireForm` |
| quickPickChecklist | [07] | `choice` (B: grouped picks, saved as you tick) |
| quickPickOverlay | [07] | `quickPickOverlay` |
| rangeChips | [02] | `periodPicker` (`chips`); `trendChart` (`windows`) |
| rangeField | [11] | `range` (B: `inputs` with `unit`) |
| rankedList | [02] | `barList` |
| reasonDialog | [03], [04], [08] | `dialog` (B: `kind: "reason"`) |
| reconcileList | [04] | `reconcileList` |
| recordBanner | [05] | `recordBanner` |
| recordCardList | [07] | `editableList` (`cards`) |
| recordGrid | [07] | `editableList` |
| recordHeader | [08] | `recordBanner` with `rowActionMenu` (`bar`) |
| recordList | [05] | `editableList` |
| recordMergeView | [04] | `recordMerge` |
| recordPicker | [04] | `combobox` (B: record mode) |
| recordSearch | [04] | `dataTable` and `filters` (B: `search`); global: `commandPalette` |
| repeatableCardList | [04] | `repeater` (`cards`) |
| repeater | [10] | `repeater` |
| repeaterField | [10] | `repeater` |
| requisitionCanvas | [11] | `editableList` (grouped print layout, P2) |
| resizableSplit | [07] | `splitPane` |
| resizableSplitPane | [07] | `splitPane` |
| resourceScheduler | [03] | `resourceScheduler` |
| reviewAndSubmit | [06] | `preflightChecklist` with `facts` (claims); `orderBasket` (`review`) for orders |
| richTooltip | [07] | `hoverCard` |
| riskScoreBadge | [05] | `meter` (B: `pill`, `bands`) |
| routeProgress | [01] | `siteHeader` (B: `progress`) |
| rowActionMenu | [06], [08] | `rowActionMenu` |
| rowActions | [09], [10], [11] | `rowActionMenu` (through `dataTable` `rowActions`) |
| rowActionsMenu | [02] | `rowActionMenu` |
| rowMenu | [09], [11] | `rowActionMenu` |
| rowPin | [07] | `editableList` (pin a row) |
| safetyIndicator | [07] | `checkStatus` (row marks) with `status` |
| sandboxModeBar | [08] | `notice` (`mode`) |
| scoreBadge | [09] | `meter` (B: `pill`) |
| scoreMeter | [09] | `meter` (B: `bands`) |
| search *(shorthand)* | [05] | `field` or `searchBar`; on lists, `dataTable` `search` |
| searchInput | [08] | `dataTable` and `filters` (B: `search`) |
| searchPickerDialog | [07] | `codedTermPicker` (`dialog`) |
| sectionedDocumentEditor | [07] | `sectionedDocumentEditor` |
| sectionNav | [07] | `sectionedDocumentEditor` (nav) |
| sectionNavigator | [05] | `tabs` (B: overflow, groups, remember, guard) |
| sectionNavPills | [07] | `sectionedDocumentEditor` (nav) |
| segmentedControl *(shorthand)* | [05] | `tabs` (`segmented`) or `choice` |
| select *(shorthand)* | [05], [10] | `field` (`select`) or `combobox` |
| selectableCodeCard | [07] | `choice` (cards) |
| sendDocumentDialog | [08] | `sendDialog` |
| sessionTimeout | [01] | `siteHeader` (B: `session`), with `countdown` and `dialog` |
| settingsShell | [11] | `settingsShell` |
| severityInboxTrigger | [09] | `notificationCenter` (`channel`) |
| sideSheetForm | [10] | `dialog` (B: sheet with `guard`) and `field` form `sections` |
| signatureStep | [08] | `signatureStep` |
| slotPicker | [03], [06] | `slotPicker` |
| sourcesList | [07] | `citations` |
| spellCheckPopover | [07] | `field` (B: `spellcheck`) |
| splitButtonMenu | [07] | `menu` (`split`) |
| splitLayoutPicker | [01] | `splitPane` (`preview`) |
| splitPane | [08] | `splitPane` |
| splitReviewPane | [06] | `splitReviewPane` (D) |
| spreadsheetGrid | [11] | `spreadsheetGrid` |
| stackedMetaCell | [09] | `dataTable` (B: `stack` column) |
| stackedTimeline | [02] | `chart` (B: `stacked`, `scroll`) |
| stagedStatus | [06] | `dataTable` (B: `status` with `sub`) |
| stageDurationList | [02] | `barList` (`stages`) |
| stageTimeline | [11] | `steps` (B: journey) |
| stateTimeline | [02] | `steps` (B: journey) |
| stateTimelineTable | [08] | `dataTable` (B: `journey` column) |
| statTile | [02], [04], [12] | `kpiCard` (`tile`) |
| statusLegend | [03] | `filters` (B: `states` with `look: "legend"`) |
| stepHost | [07] | `wizardShell` |
| stepper *(shorthand)* | [05] | `steps` |
| stockLevel | [12] | `meter` (B: `segments`, `marks`) with `kpiCard` |
| suggestionChecklist | [07] | `aiSuggestionReview` (`checklist`) |
| swatchPicker | [01] | `field` (B: `color`) |
| syncStatus | [10] | `checkStatus` |
| syncStatusChip | [10] | `checkStatus` (`chip`) |
| telehealthWindow | [07] | `dock` (`pip`) with `embeddedFrame` |
| textArea, textField *(shorthand)* | [05] | `field` |
| threadList | [01] | `threadList` |
| tierPill | [09] | `status`; scores as `meter` (B: `pill`) |
| tierSelector | [05], [09] | `choice` (B: `tones`) |
| timeline | [01], [04] | `timeline` |
| timePicker *(shorthand)* | [10] | `field` (B: `time`) |
| toast | [01], [09] | `toast` |
| transferWizard | [12] | `wizardShell` |
| transitionTableEditor | [11] | `transitionTableEditor` |
| treemapChart | [02] | `chart` (B: `treemap`, P2) |
| treeTable | [02] | `treeView` (`table`) |
| treeView | [12] | `treeView` |
| trendChart | [05] | `trendChart` |
| triageChipBar | [07] | `aiSuggestionReview` (`gate`) |
| triageInbox | [09] | `triageInbox` |
| triStateCheck | [07] | `choice` (B: `tristate`); in grids, `questionnaireForm` (matrix) |
| undoToast | [07] | `toast` |
| undoToastStack | [07] | `toast` (`stack`) |
| validationSummary | [04] | `preflightChecklist` (`form`) |
| validationSummaryDialog | [07] | `preflightChecklist` (`dialog`) |
| valueTile | [05] | `kpiCard` (`chip`) |
| verificationBadge | [07] | `checkStatus` (`chip`) with `hoverCard` |
| versionHistoryDiff | [08] | `versionHistoryDiff` |
| vitalChipStrip | [07] | `recordBanner` (`metrics`) |
| vitalsPanel | [07] | `field` (B: `unit`, `ranges`) in a form |
| vitalTile | [07] | `field` (B: `unit`, `ranges`, `derived`); read-only, `kpiCard` (`chip`) |
| voiceCapture | [07] | `voiceCapture` |
| voiceDictation | [07] | `voiceCapture` |
| weekly template | [03] | `weeklyHours` |
| wizardShell | [04] | `wizardShell` |
| workflowActionBar | [08] | `rowActionMenu` (`bar`) |
| worklistLayout | [09] | `worklistLayout` (D) |
| worklistShell | [10] | `worklistLayout` and `crudScreen` (D) |
| workQueueTable | [06] | `dataTable` (B) inside `worklistLayout` (D) |
| workspaceTabs | [09] | `tabs` (B: `closable`, P2) |

[01]: modules/01-auth-shell.md
[02]: modules/02-dashboards-reports.md
[03]: modules/03-scheduling.md
[04]: modules/04-patients.md
[05]: modules/05-phr.md
[06]: modules/06-encounters-billing.md
[07]: modules/07-soap-editor.md
[08]: modules/08-visit-note-workflow.md
[09]: modules/09-clinical-ops.md
[10]: modules/10-admin-org.md
[11]: modules/11-settings-access.md
[12]: modules/12-inventory.md
[redesign]: redesign.md
[access]: access.md
[ELEMENTS]: ../../docs/app-spec/ELEMENTS.md
[FORMAT]: ../../docs/app-spec/FORMAT.md
