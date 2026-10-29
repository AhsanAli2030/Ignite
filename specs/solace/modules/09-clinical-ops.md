# Clinical operations: specimens, order notes, official letters, work notes, RPM, inbound fax, escalations, worklists

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Sources: route table, the compiled bundle (*from code*), and guarded look-only browser sessions for the four roles
> (*observed*). SA = Super Admin, RC = Receptionist, MA = Medical Assistant (nurse), HP = Healthcare Provider.
> Nothing was saved, created, signed, sent or uploaded. Patient data is described by format only.

## Overview

This group holds the **back-office clinical work queues** that sit around the visit itself:

| Module | What it is for | Main users | Connects to |
|---|---|---|---|
| **Specimens** | Clinic-wide queue of physical lab samples: who collected what, into which tube/type, received or not, rejected and recollected | MA, HP (SA via super-admin bypass) | Lab orders inside visit notes / order notes; the lab **result form** (orderable value); patient chart "Specimens" list |
| **Order notes** | "Order-only" visit notes: a provider orders labs/imaging/procedures without a full consult | HP (SA) | Visit-note editor (`/dashboard/visit-note`), lab orders → specimens → results ("Orders" sub-page) |
| **Orders / readings sub-page** (`AdhocReadingComponent`) | Per order note or per appointment: list its lab/imaging/procedure/vaccination orders, link each to a catalog test ("ready"), open the result form | HP, MA, RC (anyone with appointments/services for the appointment variant) | Catalog of orderables, result form, order-note-from-result flow |
| **Official letters + Work note composer** | Patient letters (work/school excuse, FMLA, clearance…) composed in 3 steps: AI transcription → form → PDF, then sign and e-mail | RC, HP (SA) | Doctors list, PDF report service, e-mail queue |
| **RPM AI dashboard** | Remote-patient-monitoring command centre: AI triage score + EWS per patient, escalation levels L1–L4, assignment to AI agent/nurse/provider, escalation workflow and groups, history/trends | Users holding the strict `RPM_AI_VIEW_DASHBOARD` permission (none of the four test roles) | Device vitals, patient PHR, live-refresh socket events |
| **Inbound fax** | Inbox of incoming faxes/documents with AI page classification, patient matching and result extraction; review → assign to patient → archive | RC, MA (SA) | Patient chart documents, lab results (result form in "fax mode") |
| **Top-bar inboxes** | Icon buttons in the navbar (fax, science, photo_camera, folder, notifications) opening slide-in inboxes | role-dependent | see § Top-bar inboxes |
| **Worklist shell** | Shared page chrome ("hero" title, clinic · date, toolbar, filter chips, card) used by Specimens, Order notes and Official letters | – | – |

All lists are **clinic-scoped**: they reload when the global clinic selector changes (`selectedClinicId$`).

## Screen inventory

Access *observed* with the saved sessions (✓ opens, ✗ silently redirected to the role's landing page — RC → Encounters,
MA/HP → Services; RPM is the only route that shows a toast). Menu: top bar **More → Clinical** lists Specimens
(science), Order note (edit_note), Official letter (mail), Merge patients, CPT pricing, RPM (monitor_heart, strict).

| Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Specimens worklist | `/dashboard/specimens` · More → Clinical → Specimens | ✓ | ✗ | ✓ | ✓ | page |
| Collect / Rearrange specimens | Recollect / Rearrange on the list; "Collect specimen" in result drawer; Order notes row "Collect specimens"; visit/service flows | ✓ | – | ✓ | ✓ | dialog (xl) |
| Which specimen type? / Which specimen? | inside Collect when a choice exists | ✓ | – | ✓ | ✓ | sub-dialog |
| Specimen — Edit / Reject | row Edit / Reject; result drawer "Edit specimen" | ✓ | – | ✓ | ✓ | dialog |
| Discard / Reset grouping / Save-changes confirms | inside the specimen dialogs | ✓ | – | ✓ | ✓ | confirm |
| Result drawer (orderable value) + AI extraction progress | specimen "Linked orders" link; Orders page row menu; Labs inbox card | ✓ | ✓* | ✓ | ✓ | side drawer |
| Order notes worklist | `/dashboard/order-notes` · More → Clinical → Order note | ✓ | ✗ | ✗ | ✓ | page |
| Start Order Note (pick provider) | "Start order note" when the user is not a doctor | ✓ | – | – | (doctor: skipped) | dialog |
| Result link picker | "+ Create Order Note" from a result with several report results; edit links in a note | ✓ | – | – | ✓ | dialog |
| Orders sub-page (ad-hoc readings) | `/dashboard/order-notes/:soapNoteId/orders` (row "Orders"); `/dashboard/schedule/orders/:appointmentId` (appointments / services) | ✓ | ✓** | ✓** | ✓ | page |
| Link orders to system tests ("Lab Orders" confirmation) | "READY ALL LAB TESTS", row "Link / Change System Lab Test" | ✓ | ✓** | ✓** | ✓ | dialog (xl) |
| Official letters worklist | `/dashboard/official-letters` · More → Clinical → Official letter | ✓ | ✓ | ✗ | ✓ | page |
| Start Official Letter (pick provider) | "Start official letter" | ✓ | ✓ | – | ✓ | dialog |
| Official letter composer — Step 1 Transcriber / Step 2 Form / Step 3 PDF | `/dashboard/work-note?section=STEP1_TRANSCRIBER\|STEP2_FORM\|STEP3_COMPLETE` from the letters row menu or appointment flows | ✓ | ✓ | ✗ | ✓ | page (3-step) |
| Sign / Send e-mail / PDF-not-generated confirms | composer header (Step 3) | ✓ | ✓ | – | ✓ | confirm |
| RPM AI dashboard (+ Vitals / PHR workspace tabs) | `/dashboard/rpm-ai` · More → Clinical → RPM (strict) | ✗ | ✗ | ✗ | ✗ | page |
| RPM dialogs: Update Escalation Level, Change Assignment, Escalation (create/update/view), Close Escalation Group, History (7 types), Merge history, Snapshot history, Patient Events, Trend Graphs, score progress | RPM row context menu | ✗ | ✗ | ✗ | ✗ | dialogs (*from code*) |
| Create RPM / CCM | "Register RPM" in chart header / visit note | chart users (*from code*) | | | | dialog |
| Inbound fax queue (Under review / Filed / Archived) | `/dashboard/inbound-fax` · fax icon in top bar | ✓ | ✓ | ✓ | ✗ | page |
| Fax review "Confirm fax details" | Action button / row menu "Review AI", "View filed fax" | ✓ | ✓ | ✓ | – | page mode |
| Archive fax / Original document / "Reading fax..." progress | row menu | ✓ | ✓ | ✓ | – | dialog |
| Labs / Imaging / Medical Records inbox panels | science / photo_camera / folder icons in top bar | ✓ | – | – | ✓ | anchored panel |
| Worklist shell + search | shared layout (Specimens, Inbound fax, ~14 other pages) | | | | | layout |

\* reachable from screens the role can open. \*\* appointment variant only (`VIEW_APPOINTMENTS`/`VIEW_SERVICES`).

## Specimens worklist
- **Route / entry:** `/dashboard/specimens` (`SpecimensPageComponent` → `app-specimens-page`), guard permission
  `SPECIMEN_READ`. Reached from the "More" menu (see Screen inventory) and by URL. The same list component
  (`app-phr-specimens-list`) is also embedded per patient in the chart (patient mode, no Patient column, no paging).
- **Roles:** SA sees it (super-admin bypass of `hasPermission`, full actions). RC denied (no `SPECIMEN_READ`).
  MA and HP see it with all actions (`SPECIMEN_MANAGE`). Actions column, row checkboxes and "Rearrange" are hidden
  when the user lacks `SPECIMEN_MANAGE` or the tenant is in read-only audit mode (`AUDIT_READ_ONLY_ACCESS`).
- **Purpose:** one clinic-wide queue of every physical sample: confirm it was received, reject bad samples, recollect,
  fix type/body site/times, and jump to the linked order's result form.
- **Layout (worklist shell):** hero header (h1 **"Specimens"**, subtitle **"Clinic-scoped specimens across patients."**,
  right-aligned meta "‹clinic name› · ‹Wed, Oct 28›") → card: chip filter row (status pills, gap, "Rearrange" ghost
  button on the right) → table → paginator. Clicking an order name opens the **result drawer** on top of the page.
- **Data shown (columns, *from code*):**

| Column | Content / format | Notes |
|---|---|---|
| Patient | full name | only in clinic mode (180 px) |
| Specimen # | `#` + accession number zero-padded to 5 digits (e.g. `#00012`); "-" when none | 100 px |
| Type | specimen type display (SNOMED term, e.g. "Venous blood specimen") or its code | 140 px |
| Status | coloured badge (below) + comma list of condition labels under it | 150 px |
| Collected | collected date-time; second line "Received ‹date-time›" or **"Not received"** | 170 px |
| Linked orders | bullet list of the specimen's orders: name as a link-button (tooltip "Open this order's result form") + live order status label ("Awaiting", "Sample collected"…) or **"Now on #00015"** when the specimen is inactive and the test moved to another specimen; orange **"Rejected"** chip when the test needs recollection | 220 px |
| Actions | `app-specimen-actions-cell` (below) | 170 px, hidden without manage right |

  - Filter chips (single-select, `role=group` "Filter specimens by status"): **All**, **Available**, **Unavailable**,
    **Rejected (Unsatisfactory)**, **Entered in error** → `status=` query param; resets to page 1.
  - Paging (clinic mode only): page size 25 default, options 10 / 25 / 50 / 100; server paging (`meta.total`).
  - No search box, no column filter, no sort, no serial column, no row context menu; row click does nothing.
  - Row selection checkboxes (manage right only); only rows with an *active* status (Available / Unavailable) are selectable.
  - Empty: **"No specimens yet."** Loading: spinner + **"Loading specimens..."**. Load error → generic HTTP error dialog, empty table.
- **Observed (MA, HP, SA; Central Clinic):** 19 specimens — chips give Available 11, Unavailable 0 (empty state with a
  search_off icon + "No specimens yet."), Rejected (Unsatisfactory) 3 (status cell "Unsatisfactory" + condition
  "Autolyzed"), Entered in error 5. Footer "Showing 1–19 of 19 specimen" (singular — label glitch), "Per page" 10/25/50/100.
  Linked-order states seen: "Sample collected", "Report uploaded", "Result received", "Now on #000NN". Most active rows
  show Mark received + Reject + Edit; specimens whose tests already have results show **Reject disabled** with the
  server reason "‹test› has a result. Correct the result before rejecting its specimen." No "Recollect" row existed.
  Rearrange with one ticked specimen opened the dialog: left "Tests 0 of 21 selected" grouped by "ENCOUNTER MM/DD/YYYY"
  and "ORDER NOTE MM/DD/YYYY" with type tags (Plasma, Serum, Blood, Stool, Throat swab, "Any type"); right card
  "Specimen #000NN · 1 test" with Collected date/time, Type toggle "Plasma specimen | Serum specimen", a locked test
  (padlock, Move disabled) and "Body site (optional)"; footer "No changes yet" [Cancel] [Save changes] (disabled).
  (The guard swallows clicks on "Reject", so the reject dialog is described from code.)
- **Status badge colours (`app-specimen-status-cell`):** Available = green (#dcfae6 / #067647), Unavailable = yellow
  (#fef7c3 / #854a0e), Unsatisfactory = orange (#ffead5 / #c4320a), Entered in error = same orange, other = grey.
  Labels: Available, Unavailable, Unsatisfactory, Entered in error. No icon.
- **Actions (`app-specimen-actions-cell`, small outline buttons, each stops row click):**

| Button | Shown when | Does | Result |
|---|---|---|---|
| **Mark received** (icon move_to_inbox, tooltip "Stamp the received time now") | status active and no received time | `PATCH /specimens/:id {receivedDateTime: now}` immediately, no confirm; button debounced per row | list reloads; Collected cell shows "Received …" |
| **Reject** (icon block, tooltip = server `rejectBlockedReason` or "Reject this specimen") | status active; disabled when the server sends a block reason | opens Specimen dialog in *reject* mode | status → Unsatisfactory / Entered in error |
| **Recollect** (primary, icon replay, tooltip "Collect a new specimen for the affected tests") | status not active and ≥1 linked order `needsRecollection` | opens Collect-specimens dialog in recollect mode with those orders pre-ticked | new specimen |
| **Edit** (icon edit, tooltip "Edit specimen") | always | opens Specimen dialog in *edit* mode | patch |
| **Rearrange (n)** (toolbar, icon swap_horiz) | manage right | disabled with tooltip **"Tick the specimens to rearrange."** (none ticked) or **"Pick specimens of one patient."** (mixed patients); opens Collect dialog in *rearrange* mode for the ticked specimens | tests moved between tubes |

- **API:** `GET /specimens?page&per_page[&status]` → `{records:[specimen], meta.total}`; per patient
  `GET /specimens/patient/:patientId[?status]`; `GET /specimens/:id`; `PATCH /specimens/:id` (diff payload).
- **Rules:** active statuses = AVAILABLE, UNAVAILABLE; Unsatisfactory and Entered in error are **final** (no edits).
  Accession numbers are assigned by the system. "Received" is a timestamp, not a status.
- **UX notes:** no search by patient/accession, no date filter and no sort on a list that grows forever; actions are
  text buttons crammed in a 170 px column; Reject is a dangerous action styled like Edit; Mark received has no undo.
  Order names wrap into long lists. The page has no KPI row ("awaiting collection", "not received > 24 h").
- **Kit mapping:** worklist header → `pageHeader`; chips → `filters` (chip variant); table → `dataTable` (selection,
  paging); status → `status`; actions → `dataTable` row actions; times cell → **NEW: stackedMetaCell** (primary value +
  muted second line); orders cell → **NEW: linkedItemsCell** (list of linked entities with per-item status and link).

### Collect specimens dialog (`app-collect-specimens-dialog`)
- **Entry:** Specimens list "Recollect" / "Rearrange"; result drawer "Collect specimen" (one order pre-ticked); Order
  notes row action **"Collect specimens"** (all orders of the note); also visit/service flows (by `serviceInstanceId`).
  Requires `SPECIMEN_MANAGE`. Width 1280 px (96 vw), Escape and the close icon go through the discard guard.
- **Modes / title:** collect → **"Collect specimens"** (icon science); rearrange → **"Rearrange specimens"** (swap_horiz).
- **States:** loading "Loading orders awaiting collection..." (rearrange: "Loading specimens..."); load error
  **"Could not load the orders. Close and try again."**; empty **"No lab orders are awaiting collection"** (inbox icon);
  saved → green confirmation **"Specimen collected" / "Specimens collected" / "Specimens rearranged"** listing each
  specimen: `Specimen #00012`, type, chip "Added to existing specimen" or "Marked Entered in error", test names; footer
  becomes a single **Close**.
- **Layout:**
  1. *Collection details* (collect mode): **Collected** date + time picker (two fields "Collected (Date)" MM/DD/YYYY and
     "Collected (Time)" HH:MM AM/PM), required, default now; error **"Collected time cannot be in the future."**
  2. Two-panel grid. **Left "Tests"** ("x of y selected"): orders grouped by visit — "Encounter MM/DD/YYYY",
     "Order note MM/DD/YYYY" or "No encounter". Each order row: checkbox + test name; allowed specimen-type tags (the
     tag in use is highlighted; a dashed **"Any type"** tag with tooltip "No specimen type is set for this test: it can
     go in any specimen"); orange **"Rejected"** chip (last sample rejected); disabled reason line (block icon) e.g.
     "Same lab test as ‹test› (Specimen A), already in a specimen"; destination pill (coloured dot + "Specimen A").
     Rearrange with nothing extra: "No other tests are awaiting collection."
  3. **Right "Specimens · N"** (drag-and-drop board, `cdkDropListGroup`): optional link **"Reset grouping"**
     (auto_fix_high, only after manual moves); "picked" bar **"2 tests ticked · drag one of them, or [Move 2 tests]
     [Clear]"**; hint "Tick tests in one specimen, or in specimens of the same type, to move them together."; empty
     state **"Tick the tests you collected"** / "Each test goes into a specimen of a type it allows. You are asked only
     when there is a choice."; tube cards in two balanced columns; drop zone **"Drag a test here to start a new
     specimen"** (dashed).
  - **Tube card:** tone dot (8 cycling tones: blue, violet, green, amber, pink, teal, red, indigo; grey for add-ons),
    label **"Specimen A"…"Specimen Z"** for new tubes or `Specimen #00012` for existing ones, "N tests". Warnings:
    "Will be marked Entered in error" (existing tube emptied), per-tube Collected picker (rearrange), "‹test› is on
    this specimen twice: move one to another specimen.", **"These tests can't share a specimen. Drag one out, or use
    Move."** (conflict border). **Type** row: fixed pill (one allowed type), toggle (≤2 types), select "Choose a type"
    (>2), or free catalog search "Search specimen types" (`/clinical-terminology/specimen-types`) when unconstrained;
    amber "Choose a type" until set. **Body site** search "Body site (optional)" (`/clinical-terminology/specimen-body-sites`
    filtered by type) shown only when the type has body sites. Add-on card (existing collected specimen):
    "Add to Specimen #00012 · ‹type› · ‹time›", subtitle "Existing specimen · keeps its collected time", dashed border.
  - **Test row in a tube:** lock icon (tooltip "Has a result or uploaded report, can't move") *or* pick checkbox
    (tooltip "Tick tests in one specimen, or in specimens of the same type" when not allowed), drag handle (tooltip
    "Drag to another specimen" / "Drag to move the ticked tests together"; multi-drag shows a stacked preview with
    "N tests"), test name, visit label, type tags, "Rejected" chip, **Move** menu button, remove ✕ ("Remove from this
    collection", not in rearrange).
  - **Move menu:** "Move to Specimen B · ‹type›", "Move to a new specimen…", "Add to an existing specimen…" (rearrange:
    "Move to an existing specimen…"); refused targets listed under heading **"Can't move to"** with a red reason:
    "‹test› has a result or uploaded report, so it stays on its specimen", "‹test› is ticked twice: a specimen holds a
    test once", "They already have a specimen of their own", "These tests share no specimen type", "This specimen is
    gone", "Already on this specimen", "‹test› is already on this specimen", "‹types› not allowed", "No collected
    specimen can take it".
  - **Footer:** left = first blocker (amber, info icon) or summary ("2 specimens · 5 tests"; rearrange: "Moves 2 tests ·
    Adds 1 test · 1 new specimen · Edits #00012 · retires #00013" or "No changes yet"); **Cancel**; primary
    **"Collect specimen" / "Collect N specimens" / "Save changes"** (hourglass while saving).
- **Blockers (disable the primary button):** "Collect at most 100 orders at once.", "Use at most 20 specimens in one
  collection.", "Split the specimens whose tests share no specimen type.", "Choose a type for each specimen.",
  "Enter the collected time.", "Collected time cannot be in the future." (+ the "twice" message in rearrange).
- **Confirmations:** close with work → **"Discard your changes?"** "Nothing is saved: no specimen is collected."
  (rearrange: "Nothing is saved: the specimens stay as they were.") [Discard] [Keep editing]. Reset grouping →
  **"Reset grouping?"** "Your moves, the types you picked and the body sites are undone, and the tests are grouped
  again automatically." [Reset] [Keep my grouping].
- **Sub-dialog `app-place-test-dialog` (560 px):** asked only when there is a real choice. Title **"Which specimen
  type?"** (buttons per allowed type) → **"Which specimen?"** (list: "New specimen" with add icon, existing tubes /
  collected specimens with science icon, disabled ones with " · reason"); hint in recollect "The last sample was
  rejected. A new specimen is usually right."; [Cancel].
- **Rules (*from code*):** automatic grouping — tests with type constraints share a tube only when their allowed-type
  sets intersect; unconstrained tests join any tube that does not already hold the same orderable; a tube holds a
  given lab test once; the type auto-sets when only one type fits; tests with a result/uploaded report are locked
  (`movementLocked`). Payload `POST /specimens/collect {patientId, collectedAt, tubes:[{specimen:{typeCode,
  typeSystem(SNOMED), typeDisplay, collectionBodySiteCode/System/Display}, orderableValueIds} | {specimenId,
  orderableValueIds}]}` → `{specimens:[{accessionIdentifierValue, typeCode, typeDisplay, isNew, retired,
  orderableValueIds}]}`. Rearrange: `GET /specimens/rearrange?patientId&specimenIds=a,b` → `{orders, specimens,
  availableSpecimens}`; `POST /specimens/rearrange {patientId, specimens:[{specimenId?, type…, collectionBodySiteCode
  ("" clears), collectedAt (only if changed), orderableValueIds}]}`; emptied existing specimens are retired (Entered in
  error). Load: `GET /specimens/awaiting-collection?patientId[&serviceInstanceId|&soapNoteId]` → `{orders,
  availableSpecimens}`.
- **UX notes:** extremely capable but heavy: a 1280-px modal with drag-and-drop, menus and nested dialogs for what is
  usually "tick tests → print labels". No label printing / barcode step, no collector field, no specimen volume or
  container. Keyboard path exists via Move menu (good); drag is mouse-only.
- **Kit mapping:** `dialog` (xl), `field` (date-time), checkbox list grouped → `multiple` (checkbox list); tube board → **NEW:
  bucketBoard** (drag items between typed buckets with constraint checking, move menu fallback, reasons for refused
  targets); tags → `status` (pill); confirm → `dialog` (confirm).

### Specimen dialog — edit / reject (`app-specimen-dialog`)
- **Entry:** Specimens list Edit / Reject; result drawer "Edit specimen". 840 px. Title **"Edit specimen #00012"**
  (icon edit) or **"Reject specimen #00012"** (icon block). Loading "Loading specimen..."; error "Could not load the
  specimen. Close and try again."
- **Fields:**

| Label | Control | Req. | Validation / message | Options | Shown when |
|---|---|---|---|---|---|
| Collected (Date / Time) | date + time picker | yes | "Collected time cannot be in the future." / "Enter the collected time." | – | edit; disabled when final |
| Received (Date / Time) | date + time picker | no | – | – | edit; disabled when final |
| Type | fixed pill / toggle (≤2) / select (>2) of the specimen's `allowedTypes`, else catalog search "Search specimen types" | yes | "Choose a specimen type." | server list | edit |
| Body site | catalog search "Search body sites" filtered by type | no | – | server list | edit, when type has sites or a value exists |
| Status (edit) / Reason (reject) | button-toggle group, coloured by status | yes | blocked option disabled with server reason; final → "Unsatisfactory and Entered in error are final." | edit: Available, Unavailable, Unsatisfactory, Entered in error; reject: Unsatisfactory, Entered in error | always |
| Conditions | multi-select chips (aria-pressed) | yes for Unsatisfactory | "pick at least one" (reject) / "pick at least one for Unsatisfactory"; blocker "Pick at least one condition for Unsatisfactory." | Autolyzed (AUT), Clotted (CLOT), Contaminated (CON), Cool (COOL), Frozen (FROZ), Hemolyzed (HEM), Live (LIVE), Room temperature (ROOM), Sample not received (SNR), Centrifuged (CFU) | always |

- **Info shown:** card header dot + "Specimen #00012" + "Number assigned by the system" (edit) / type (reject) + live
  status badge; notes "Changing the collected time updates every test on this specimen." or lock note "Unsatisfactory
  and Entered in error are final: this specimen can't be edited."; list "Tests on this specimen" / "Tests it held"
  (biotech icons); reject warning (amber) "This affects every test on this specimen: ‹tests›. They go back to awaiting
  collection." plus red block reason if the server forbids rejection.
- **Footer:** blocker (info) or change summary **"Changes type, body site and collected time"** / "No changes yet";
  Cancel (Close when final); primary **"Save changes"** (check) or **"Reject specimen"** (warn colour, block icon).
- **Confirm (edit, when tests exist):** **"Save changes to Specimen #00012?"** "‹summary›. This applies to every test on
  this specimen: ‹tests›." [Save changes] [Go back]. Toasts "Specimen updated" / "Specimen rejected".
- **API:** `GET /specimens/:id` (→ `status, typeCode, typeDisplay, collectionBodySite*, collectedAt, receivedDateTime,
  conditionCodes, allowedTypes, rejectBlockedReason, orderNames, accessionIdentifierValue`); `PATCH /specimens/:id`
  with only changed keys; reject `{status, conditionCodes}`.
- **Observed (edit):** title "Edit specimen #000NN"; fields Collected (Date/Time), Received (Date/Time); note "Changing
  the collected time updates every test on this specimen."; card "Specimen #000NN · Number assigned by the system ·
  Available"; Type toggle (two allowed types), Body site select; "Tests on this specimen" list; Status toggle (4 options)
  with the red line "‹test› has a result. Correct the result before rejecting its specimen." (non-active targets
  disabled); 10 condition chips; footer "No changes yet" [Cancel] [✓ Save changes].
- **Kit mapping:** `dialog`, `field` (date-time), `choice` (segmented) (status toggle), **NEW: chipMultiSelect** (toggle chips
  with required-min rule), `dialog` (confirm), **NEW: toast**.

### Lab-order status badge (`app-lab-order-status`) and order (orderable-value) status
- Pill 140 px wide, 32 px high. Values (*from code*): **Awaiting** (AWAITING_COLLECTION_OR_RESULT, amber #fef3c7 /
  #92400e), **Sample collected** (SAMPLE_COLLECTED, cyan #cffafe / #0e7490), **Report uploaded** (REPORT_UPLOADED,
  violet #ddd6fe / #5b21b6), **Result received** (RESULT_RECEIVED, solid green #039855 / white), **Not Ready Yet**
  (no status = order not linked to a catalog test, solid red #dc2626 / white). Extra orange pill **"Pending
  approval"** when a patient-uploaded report waits for staff approval (`hasPendingReportLink`). A second helper maps
  the same states to icons: schedule, science, upload_file, check_circle; "Not Ready Yet" = do_not_disturb_on;
  "Pending approval" = hourglass_top.
- Order types (`orderableType`): LAB, IMAGING, PROCEDURE, VACCINATION, VITAL.

### Result drawer (`app-orderable-value-form`) — as opened from this group
Shared component (the chart/visit agents own it in depth); listed here because Specimens, Order-note orders and
Inbound fax open it.
- **Entry:** Specimens "Linked orders" name; Orders sub-page "View/Edit result details"; inbound fax (fax mode).
  Right-side overlay drawer (moved into the CDK overlay container), backdrop click closes.
- **Header:** **"View Test Details"** (edit), **"Add Test Details"** (new), **"Review patient report"** (pending
  approval) + lines "Test: ‹name›", "Order: ‹linked order›" ("‹imaging type›: ‹body part›" for imaging); button
  **"+ Create Order Note"** (LAB/IMAGING/PROCEDURE results that are not awaiting, user has `EDIT_ORDER_ONLY_NOTE`); ✕.
- **Body:** resizable two-column split (20–80 %): left **Source Document** viewer with upload + **"Run AI Fill"**
  (auto_awesome; disabled without a document) or "No source document · Entered manually" ("Status: No file — manual
  entry"); right form: **Dates** — "Collection date & time" (read-only "Set by the specimen" when a specimen exists) and
  "Report date & time"; **Specimen** box (lab only): type or "No specimen collected", buttons **Edit specimen** /
  **Collect specimen** (only when awaiting), facts Specimen #, Status, Collected, Received, Body site, Conditions,
  "Shared with N other results.", "Earlier specimens" history; **Comments** textarea ("Add a note for whoever reviews
  this next..."); hint "AI will automatically extract results when you upload a report file."; **Results grid**
  ANALYTE | RESULT | REFERENCE RANGE | FLAG (| AI): analyte name (abbr), "Details" toggle; value input (number for
  quantities, text "Text result", or coded select "Select result" / "No options configured"); range "low – high unit"
  or text or "N/A"; flag override select (Normal, Warning low/high, Critical low/high, Abnormal) or computed flag pill
  (normal green, warning amber, critical red, unknown grey); AI badge "Matched"/"Missing"; details row "Observation
  status" (Valid: Preliminary, Final, Amended, Corrected, Unknown; Invalid: Registered, Cancelled, Entered in error) and
  "Data absent reason" (Not performed, Asked declined, Asked unknown, Temp unknown, Not asked, Unknown).
  Section **"Order notes from this report"** (Date, Provider, Linked, Orders, e-mail chip "Emailed to patient" /
  "Email sending" / "Email failed", [Edit note] [View note]).
- **Footer:** [Cancel] [Create | Update | Create Reading]; read-only → [Close]; pending approval → [Reject] [✓ Approved].
- **Validation messages:** "Please fill all required fields.", "Add a report file, report date/time, or at least one
  result value before saving.", "‹analyte› is final but has no value: enter a value or a data-absent reason.",
  "Collection time is required for a final laboratory result. If its specimen was rejected, collect a new one first."
  Toasts "Reading created successfully" / "Reading updated successfully".
- **AI fill:** progress dialog "Extracting Lab Results..." (≈40 s fake progress, steps "Reading report document...",
  "Detecting lab result fields...", "Extracting result values...", "Matching resultables...", "Validating extracted
  data...", "Applying results to the form...", "Finalizing extraction...", then "Completed successfully").
- **Flag rule (*from code*):** numeric value vs normalLow/normalHigh → Normal; above normalHigh → Warning high, above
  warnHigh → Critical high; below normalLow → Warning low, below warnLow → Critical low; no ranges → Unknown; manual
  override wins.
- **API:** `GET /orderable-value/:id`, `GET /orderable-value/{lab|imaging|procedure|vaccination}-order/:orderId`,
  `POST /orderable-value`, `PATCH /orderable-value/:id`, **`DELETE /orderable-value/:id` when a draft reading created
  by "Create Reading" is closed unsaved**, `GET /orderable-value/:id/extract-report/:documentId` (AI),
  `GET /orderable-value/:id/report-orderables`, `GET /orderable-value/:id/responding-order-notes`.

## Order notes worklist
- **Route / entry:** `/dashboard/order-notes` (`OrderNoteTableComponent`, selector `order-note-table`), guard
  "any of" `EDIT_ORDER_ONLY_NOTE`, `VIEW_ORDER_NOTE`. In the "Visit notes" top-menu (SA, HP).
- **Roles:** SA (bypass) and HP (`EDIT_ORDER_ONLY_NOTE`) see it, editable. RC and MA denied (neither permission). A
  user with only `VIEW_ORDER_NOTE` (or read-only audit mode) gets **read-only mode**: "+ New patient" and "Start order
  note" disabled; row menu only "View Details" for completed notes.
- **Purpose:** find a patient, start an *order-only* note (labs/imaging/procedures without a consult), or reopen one.
- **Layout:** worklist hero **"Order Notes"** / **"Find a patient, then start or resume an order-only note."** / "‹clinic› ·
  ‹date›" → toolbar: patient search box, **"+ New patient"** (ghost, tooltip "Add New Patient"), **"Start order note"**
  (primary, play_arrow; spinner while starting) → selected-patient card (`app-patient-card`: demographics, insurance
  status, intake-form link) → card with filter row (date-range picker, gap, inline search "Filter order notes" with ✕)
  → table.
- **Fields (toolbar):**

| Label | Control | Notes |
|---|---|---|
| Patient search | autocomplete (`/patients`, label = full name, secondary = phone) placeholder "Search patient by name, MR #, or phone" | selecting a patient filters the table to that patient, clears search and sets dates to "All" |
| Date filter | date-range picker with single-day and range, "All" preset; default **today** | becomes `filters.createdAt=[start,end]` in clinic time zone |
| Filter order notes | text, 300 ms debounce | → `searchString` |

- **Observed (HP, SA):** date control = buttons **Today** · **Custom range** · **All** (aria "Show all dates") + period
  navigator "‹ Oct 29, 2026 ›"; the clinic is in UTC+14, so "Today" showed Oct 29 while the hero meta said "Wed, Oct 28"
  (browser date). Central Clinic had **0 order-only notes** for both Today and All → empty state (search_off icon)
  **"No order notes found"**, footer "Showing 0 of 0 order notes · Per page 10/25/50/100". "Start order note" disabled
  with tooltip "Please select a patient first".
- **Start order note tooltip states:** "Please select a patient first", "Validating patient information...", "Please
  ensure patient information is complete before starting order note" (also an error toast), "Order note has already
  been started", "Start a new order note for this patient", "Starting order note...".
- **Data shown (table, page size 10; 10/25/50/100; server paging):**

| Column | Format | Sort | Filter |
|---|---|---|---|
| No. | note number | yes | – |
| Patient Name | full name | yes | – |
| MR No | MRN (format `AAA-0000000`-like) | yes | – |
| Phone No | US phone format | no | – |
| Provider | doctor full name | yes | – |
| Clinic | clinic name | yes | – |
| Order Date | `noteDateInt` → MM/DD/YYYY | yes (default desc) | – |
| Status | **In Progress** (any non-terminal state) / **Complete** (consult complete or closed) / **Cancelled** / "N/A" | yes | select In Progress / Complete (mapped to state lists) |

  Empty: **"No order notes found"**. Row click: no action (emits only).
- **Row context menu (*from code*):**

| Item | Shown when | Does |
|---|---|---|
| Edit Order Note (edit) | editable mode | opens `/dashboard/visit-note?section=‹current state›` |
| View Details (visibility) | editable mode always; read-only mode only for Complete/Closed notes | opens visit-note at `SOAPNOTE_CONSULT_COMPLETE` (preview) |
| Orders (receipt_long) | note Complete/Closed and `SERVICEINSTANCE_ACTION_UPDATE_LAB_READING` | `/dashboard/order-notes/:soapNoteId/orders` |
| Collect specimens (science) | `SPECIMEN_MANAGE`, not read-only, note Complete/Closed and it has lab orders | Collect specimens dialog for the note |

- **Start flow:** resolve the current user's doctor (`GET /doctors?filters={"user.userId":…}&per_page=1`); if the user is
  not a doctor → **Start Order Note** dialog to pick a provider; then `POST /soap-note {patientId, doctorId}` → toast
  "Order Note created for ‹patient›" → navigate to the visit-note editor at `SOAPNOTE_CONSULT_EDIT_SOAP`. Error toast
  "Error creating order note".
- **API:** `GET /soap-note?page&per_page&soapNoteType=ORDER_ONLY[&searchString][&sort&order][&filters={createdAt,
  soapNoteState[], patientId}]`; patient `GET /patients/:id` + insurance status.
- **States:** visit-note states (shared enum): Start, Pre-Consult (Interview/Editable/Complete), Visit Note (Interview /
  Multi-LLM Assessment / Editable / Generation / Plan Finalized), Completed, Closed, Cancelled; terminal = Completed,
  Closed. The list collapses them into In Progress / Complete / Cancelled.
- **UX notes:** the date filter defaults to *today*, so the list often looks empty; patient selection silently switches
  it to "All". Menu items appear/disappear by state with no explanation. Status filter offers only two of three values.
- **Kit mapping:** `pageHeader`, `combobox` (patient search), button, **NEW: patientContextCard** (shared with
  official letters), `calendar` (range + presets), `searchBar` (simple), `dataTable` + row **NEW: contextMenu**.

### Start Order Note dialog (`app-start-order-note-dialog`)
600 px, not closable by backdrop. Title **"Start Order Note"**, line "Patient: ‹name›". Field **"Select Provider \*"**
(autocomplete `/doctors`, label user full name, placeholder "Select a provider", required). Buttons [Cancel]
[**Start Order Note**] (disabled until valid; spinner). Returns `{providerId}`.

### Result link picker dialog (`app-result-link-picker-dialog`)
- **Entry:** "+ Create Order Note" from a result whose report covers several results (create mode), and "edit linked
  results" inside an order note (edit mode). 600 px, not closable by backdrop.
- **Content:** title **"What is this order note responding to?"**; checklist of results: test name, flag chip
  **CRITICAL** (red) / **WARNING** (amber), "Collected ‹date›" or "Collected date not recorded". Pre-ticked: the
  caller's ids, else every CRITICAL result. Buttons **"Skip, don't link"** (create mode only → links nothing),
  **"Continue"** (→ ticked ids). Close ✕ = cancel.
- **Rules:** 0 candidate results → toast "This report has no results to choose"; 1 → linked automatically; load error
  → "Could not load results for this report". Order note creation `POST /soap-note {patientId, doctorId,
  orderableValueIds?}` (or `{reissueOrders}` for re-issue); link edit `PATCH /soap-note/:id/result-links
  {orderableValueIds}` (error toast "Failed to update linked results"). E-mail status of notes: `GET
  /reports/order-note-email-status?soapNoteIds=…`; note PDF `GET /reports/get-pwc-soap-report/:id` → "Unable to
  generate Order Note PDF".
- **Kit mapping:** `dialog` + `multiple` (checkbox list) with **NEW: flagChip** (critical/warning severity chip).

## Orders sub-page (ad-hoc readings) — `AdhocReadingComponent` (`adhoc-reading`)
- **Route / entry:** `/dashboard/order-notes/:soapNoteId/orders` (guard `EDIT_ORDER_ONLY_NOTE` | `VIEW_ORDER_NOTE`;
  from Order notes row menu "Orders") and `/dashboard/schedule/orders/:id` (`:id` = appointment; guard
  `VIEW_APPOINTMENTS` | `VIEW_SERVICES`; from appointment/service screens). No page title of its own.
- **Roles:** order-note variant SA, HP; appointment variant all four roles. The "+ Create Order Note" button in the
  drawer needs `EDIT_ORDER_ONLY_NOTE`; specimen buttons need `SPECIMEN_MANAGE`.
- **Layout:** top row: **Order Type** select (outline, 250 px) — Lab Orders / Imaging Orders / Procedure Orders /
  Vaccination Orders — and a big pulsing gradient button **"Ready All Lab Tests"** (link icon; label follows type:
  "Ready All Imagings", "Ready All Procedures", "Ready All Vaccinations"; disabled when every order is already linked) →
  table titled "Lab Orders" / "Imaging Orders" / "Procedure Orders" / "Vaccination Orders".
- **Observed (HP, via a real visit-note id):** table title "Lab Orders" + search icon + "5 records"; rows with order
  name, a free-text clinical reason in Details, "MM/DD/YYYY, h:mm AM", system test, status pills **Result Received**
  (solid green) / **Awaiting** (amber); footer "Showing 1–5 of 5 records · Per page 5"; READY ALL LAB TESTS disabled
  (all linked). Row click opens the context menu (View result details / Edit result details / Change System Lab
  Test). "View result details" opened the drawer "View Test Details · Test: ‹name›" with **+ Create Order Note**,
  sections DATES / RESULTS, footer [Close]. "Change System Lab Test" opened the Lab Orders dialog with the row chip
  **Reading Added** and the lock note.
- **Data shown:** Order Name (name, or imaging type / vaccination type; sortable), Details (order reason text or "N/A"), Order Date
  (created, sortable), System Order (linked catalog test name or "-"; sortable), Status (`app-lab-order-status`).
  Selection checkboxes, search box, column filter, pagination (10 per page), default sort `orderNo asc`.
- **Row context menu:** linked orders → "View result details" (visibility; drawer read-only), "Edit result details"
  (edit; drawer editable), "Change System Lab Test" (link; confirmation dialog in edit mode); unlinked → "Link System
  Lab Test" (check_circle). Labels follow type ("Imaging", "Procedure", "Vaccination").
- **API:** `GET /order/appointment/:appointmentId/:orderType?page&per_page&searchString[&sort&order][&filters]`,
  `GET /order/soap-note/:soapNoteId/:orderType?…` → `{records:[order], meta.total}` (order: `labOrderId|imagingOrderId|
  procedureOrderId|vaccinationId, name, details, createdAt, orderable, orderableValue{status, hasPendingReportLink,
  orderableValueId, patientId}, serviceInstance`).
- **UX notes:** the screen has no header, breadcrumbs or patient banner — the user cannot tell whose orders these are.
  The pulsing "READY ALL" button is the loudest thing on the page although it is a rare bulk action.
- **Kit mapping:** `field` (select), button (primary), `dataTable` + row **NEW: contextMenu**, `status`, drawer → `dialog` (side sheet).

### Orders confirmation dialog — "link to system test" (`app-orders-confirmation-dialog`)
- **Entry:** "Ready All …" or row "Link/Change System … Test". 1200 px (90 vw), not closable by backdrop.
- **Content:** title icon (biotech / medical_services / healing / vaccines) + "Lab Orders"; blue info box "Mark lab orders
  as ready by linking them to a system lab test. Create a new system lab test with the + button if needed."; table
  **Orders to Process | Available Test**: numbered circle (coloured by AI suggestion confidence HIGH/MEDIUM/LOW), order
  name + state chip (**Service Linked** orange, **Reading Added** purple, **Ready** blue, **Not Ready** grey), details;
  catalog autocomplete (placeholder "Choose a lab test..." / "Choose an imaging test..." / "Choose a procedure..." /
  "Choose a vaccination...") + green "+" (tooltip "Create a new lab test" → orderable form drawer, pre-filled from the
  order and the global lab catalog); lock notes "Test selection locked - order is already linked to a service instance"
  / "Test selection locked - please reset readings in order to change selected system test". Footer [Cancel]
  [**Confirm & Proceed**] (disabled until every editable row has a test).
- **Rules:** on open (link mode) the app asks the server for AI suggestions `POST /order/suggest-orderables/ {orders,
  orderType}`; if nothing needs linking → success "Orders finalized successfully" and closes. Change mode confirms
  **"Are you sure you want to confirm these lab orders? This action is irreversible and will reset any readings and
  uploads associated with these orders."** [Confirm] [Cancel]. Save `POST /order/confirm-orderables {orders,
  orderType}` → "Lab Orders finalized successfully" / "Failed to finalize lab orders. Please try again or contact
  support if the problem persists."
- **Kit mapping:** `dialog` (xl), **NEW: mappingTable** (left = source item with state chip, right = catalog
  combobox + create-new; confidence indicator), `dialog` (confirm).

## Official letters worklist
- **Route / entry:** `/dashboard/official-letters` (`OfficialLetterTableComponent`, `official-letter-table`), guard
  `VIEW_OFFICIAL_LETTER`. In the "More" menu.
- **Roles:** SA (bypass), RC and HP (all `OFFICIALLETTER_*` rights) see and edit; MA denied (no
  `VIEW_OFFICIAL_LETTER`). Without `OFFICIALLETTER_UPDATE_RECORD` (or in read-only mode) rows offer only "View
  Details", and only for signed letters.
- **Layout:** hero **"Official Letters"** / **"Find a patient, then start or open an official letter."** / clinic · date →
  toolbar (patient search "Search patient by name, MR #, or phone", "+ New patient", **"Start official letter"**) →
  patient card → card with date-range filter (default today), search "Filter letters" → table.
- **Data shown (page size 10; 10/25/50/100):** Official Letter # (formatted number), Patient Name (sort), MR No (sort),
  Phone No, Provider (sort), Clinic, Title (sort), Visit Date (MM/DD/YYYY, sort), Created (date, sort), **Signed By
  User** (name or "N/A"; filterable select with "N/A" + every doctor, loaded from `GET
  /doctors?includeInactive=true&page=1&per_page=500`). Empty **"No official letters found"**.
- **Observed (RC):** Today → 0 rows; **All → "Showing 1–10 of 158 letters"**; Signed By User mixes names and "N/A"
  (unsigned); every row menu offers only "Edit Official Letter" for RC (has `OFFICIALLETTER_UPDATE_RECORD`).
- **Row menu:** "Edit Official Letter" (edit rights) → composer at Step 1; "View Details" (view-only users, signed
  letters) → composer at Step 3.
- **Start flow:** always opens **Start Official Letter** dialog (provider pick, even for doctors) → `POST /work-note
  {patientId, doctorId}` → toast "Official Letter created for ‹patient›" → `/dashboard/work-note?section=STEP1_TRANSCRIBER`
  (letter id passed through an in-memory navigation service, not the URL). Error toast "Error creating official letter".
  Tooltips mirror order notes ("Please select a patient first", "Start a new official letter for this patient", …).
- **API:** `GET /work-note?page&per_page[&searchString][&sort&order][&filters={createdAt, patientId, signedByUserId}]`;
  per signer `GET user` to resolve names.
- **UX notes:** the letter's *type* is not shown; there is no status column (draft / signed / e-mailed) although those
  states exist; deep links impossible (id not in URL); the backend entity is "work note" while the UI says "official letter".
- **Kit mapping:** same as Order notes (`pageHeader`, `combobox`, **patientContextCard**, `calendar` (range + presets), `dataTable`).

### Start Official Letter dialog (`app-start-official-letter-dialog`)
600 px, no backdrop close. **"Start Official Letter"**, "Patient: ‹name›", **"Select Provider \*"** (autocomplete
`/doctors`, "Select a provider", required). [Cancel] [**Start Official Letter**] (disabled until valid).

## Official letter composer (work note) — `/dashboard/work-note`
- **Route / entry:** `/dashboard/work-note?section=STEP1_TRANSCRIBER|STEP2_FORM|STEP3_COMPLETE` (`WorkNoteModule` →
  `app-work-note`), guard `VIEW_OFFICIAL_LETTER`. Opened from the Official letters list (id via navigation service), or
  with `?patientId=…[&appointmentId=…]` from appointment screens — which **finds the appointment's letter
  (`GET /work-note/by-appointment?appointmentId`) or creates one on open** (`POST /work-note {patientId, doctorId (current
  employee), appointmentId, PatientOfficialLetterType:null, visitDateInt: today}`).
- **Without id/patient (*from code*):** info box "To get started, please select a patient from the menu." + spinner
  "Redirecting to the menu..." → after 2 s navigates to `/dashboard/tables`, a route that no longer exists (dead link).
  A browser refresh on the composer loses the letter id (it lives only in an in-memory service).
- **Roles:** SA, RC, HP. Read-only audit mode disables every input and action.
- **Layout:** **header bar** — patient block (name; MRN; "Age: N yrs"; "Gender: M/F"; "Languages:" codes with tooltip
  names; second row DOB, Race, Ethnicity) · centre step badge **"Official Letter Step 1"** + **"Step 1 / 3"** · right
  actions: LLM model select (Step 1 only; Fast, Basic, Intermediate 1, **Intermediate 2** (default), Intermediate 3,
  Advanced, Advanced 2, Advanced 3), **Back** (disabled on Step 1), Step 3: **Send Email** (green, only when a PDF exists),
  **Sign Official Letter** (red), close ✕ (back to last page or the list); Steps 1–2: **Next** (disabled with tooltip
  "LLM call for official letter is in progress" while the AI call runs). Body below fills `calc(100vh − 12rem)`.
  Loading: "Loading official letter...".
- **Observed header (RC, signed letter):** "‹name› · MRN: MRS-000NNNN · Age: NN yrs · Gender: F · DOB · Race · Ethnicity",
  badge "Official Letter Step 1 | Step 1 / 3", model select showing "Intermediate 2", [← Back] (disabled) [Next →]. Step 3
  of a signed letter showed [✉ Send Email] [Sign Official Letter] [✕] in the header and [↻ Regenerate] [⬇ Download] on the
  PDF card — i.e. **Sign stays offered on an already-signed letter**. Letter API fields seen: officialLetterNumber,
  PatientOfficialLetterType (null on this record → preview title "DOCTOR'S NOTE"), visitDateInt, noteDateTime, pdfUrl,
  title, subject, description, officialDialog, providerName/Email, signedByUserId, signDateTime, providerSignsAddedBy.
- **Step 1 — Transcriber (`app-work-note-step1`):** resizable split (default 70/30). Left: "Transcriber v2.0" panel with
  switch button "Switch to v1.0" / "Switch to v2.0" (disabled with tooltip "Cannot switch transcriber while AWS is
  connected or teleconsult session is active"); the shared live transcriber (recording / dictation component, owned by
  the visit-note agent) with a built-in sample conversation for testing. *Observed* panel: "Original" toggle, Language
  select (English, Spanish, Arabic, French, Urdu), session code chip, status dots "Backend" / "AWS", reconnect icon,
  transcript area, chat-style input "Type your message and press Enter to send..." and a round mic button. Right: AI status dot (titles "Idle",
  "Processing LLM call for official letter...", "LLM call completed successfully", "LLM call failed") over a live
  **letter preview**. Every transcript update → `PATCH /work-note/:id/official-dialog-ai {dialog, llmModel}`; the
  server's AI fills type/title/description; calls are queued (one in flight, last pending kept).
- **Step 2 — Form (`app-work-note-step2` / `app-work-note-form`):** two cards side by side: **"Official Letter Form"**
  (edit_document) and **"Official Letter Preview"** (description).

| Section | Label | Control | Req. | Behaviour |
|---|---|---|---|---|
| Note Information | Title/Subject \* | text, placeholder "e.g., Doctor's Note for Work" | yes (marked) | autosave 3 s after typing and on blur (`PATCH /work-note/:id {title}`); default from type |
| Note Information | Description | textarea 3 rows, "Describe the purpose of this letter's..." | no | same autosave |
| Note Information | Visit Date \* | date picker MM/DD/YYYY | yes (marked) | saves `visitDateInt` immediately |
| Provider's Information | Provider's Name \* | autocomplete `/doctors` "Select Provider" | yes | **always disabled** (fixed at creation) |
| Provider's Information | Email Address | e-mail, "<test account>" | no | read-only, from provider |
| Provider's Information | Phone Number | tel, "(123) 456-7890" | no | read-only, from provider |

  Any change clears the stored PDF (`POST /work-note/:id/clear-pdf-url`). Letter **type** is chosen by the AI in Step 1
  (no type control in the form). No visible validation messages; required markers only.
- **Letter types (`PatientOfficialLetterType`) → default title / document heading:** WORK_SCHOOL "Doctor's Note for
  Work" / DOCTOR NOTE FOR WORK/SCHOOL; SERVICE_ANIMAL Service Animal Documentation; DISABILITY_FMLA Disability/FMLA
  Documentation; RETURN_TO_WORK Return to Work Clearance; SCHOOL_EXCUSE School Absence Excuse; MEDICAL_CLEARANCE Medical
  Clearance; FITNESS_FOR_DUTY Fitness for Duty Evaluation; ACCOMMODATION_REQUEST Accommodation Request; TRAVEL_CLEARANCE
  Travel Clearance; VACCINATION_EXEMPTION Vaccination Exemption (Letter); PRESCRIPTION_VERIFICATION Prescription
  Verification (Letter); MEDICAL_NECESSITY Medical Necessity Letter; RESTRICTION_LETTER Work/School Restriction Letter;
  RELEASE_TO_ACTIVITY Release to Activity/Sports; MEDICAL_EXCUSE Medical Excuse; EMOTIONAL_SUPPORT_ANIMAL Emotional
  Support Animal Documentation; MEDICAL_LEAVE Medical Leave of Absence; WORK_RESTRICTIONS Work Restrictions
  Documentation; DRIVING_CLEARANCE Driving Clearance; SURGICAL_CLEARANCE Pre-Surgical Clearance; OTHER "Other Official
  Note" / OFFICIAL MEDICAL NOTE.
- **Letter preview (`app-work-note-preview`):** "Date: MM/DD/YYYY" → title in CAPITALS → clinic name, street, "City,
  ST", ZIP → "Patient Name: … Gender: … Age: N Years" → **"TO WHOM IT MAY CONCERN"** → description (line breaks kept;
  "No description provided.") → "Yours sincerely," → provider name with suffix from staff type (MD, DO, NP, PA), e-mail,
  phone (no country code). Placeholders "[Patient Name]", "[Provider Name]" when data is missing.
- **Step 3 — PDF (`app-work-note-step3`):** left card "Official Letter Preview"; right card **"Official Letter PDF"**
  with **Generate PDF** (add) / **Regenerate** (refresh, spinning "Regenerating...") + **Download** (file
  `work-note.pdf`); embedded PDF iframe or empty state **"No Official Letter PDF Available"** / "Generate an Official
  Letter PDF to view the official letter document.". **Entering Step 3 auto-generates a PDF when none exists** (`PATCH
  /work-note/:id {type, visitDateInt, title, subject, description, providerName, providerEmail}` → `GET
  /reports/get-work-note-pdf-with-soap-header/:id` → `PATCH {pdfUrl}`); failure → browser `alert("Failed to generate
  PDF. Please try again.")`.
- **Sign:** confirm **"Sign Official Letter"** "Are you sure you want to sign this official letter by ‹provider› at
  ‹date time›?" [Yes] [Cancel] → `POST /work-note/:id/sign` → success dialog "Official Letter Signed" / "Official letter
  signed successfully"; PDF regenerated with signature. Sign is offered even when already signed (no status gate in UI).
- **Send Email:** no PDF → confirm "PDF Not Generated" / "The PDF has not been generated yet. Would you like to generate
  it first?" [Generate PDF] → jumps to Step 3 + info toast "Please generate the PDF first, then try sending the email
  again."; with PDF → confirm **"Send Official Letter via Email"** "Send official letter PDF to ‹patient e-mail›?" (or
  "Send official letter PDF? Please note: Patient email not found. You may need to provide a recipient email.") [Send]
  → `POST /work-note/:id/send-email {recipientEmail}` → "Email Queued" / "Official letter PDF has been queued for
  delivery to ‹address›"; error "Error Sending Email". There is no field to type another recipient.
- **Navigation guard:** Back/Next ask the transcription guard first (prevents leaving while recording) and wait for the
  running AI call.
- **UX notes:** inline-styled buttons, alerts, three different confirm styles; the type is invisible and not editable;
  provider cannot be changed after creation; signing does not lock editing; PDF regenerates silently on view.
- **Kit mapping:** **NEW: documentComposer** (stepper header + live preview + generated PDF pane), `steps`,
  `field`, `calendar` (date), `combobox`, **NEW: documentPreview** (letterhead template), **NEW: pdfViewer**,
  `dialog` (confirm), `field` (select) (AI model).

## RPM AI dashboard — `/dashboard/rpm-ai`
- **Route / entry:** `/dashboard/rpm-ai` (`RpmAiDashboardComponent`, `app-rpm-ai-dashboard`). Menu: More → Clinical →
  **"RPM"** (monitor_heart), marked `strict` so it is hidden unless the user *literally* holds the permission.
- **Guards (*from code*):** (1) `RPM_AI_VIEW_DASHBOARD` checked against the raw permission list — **super-admin does not
  bypass it**; failure → error toast **"You do not have permission to access the RPM module."** and redirect to
  `/dashboard/patient`; (2) loads `GET /rpm-dashboard/ui-config` first; failure → toast **"Could not load RPM
  configuration."** + same redirect.
- **Roles:** none of SA / RC / MA / HP holds `RPM_AI_VIEW_DASHBOARD` → all four are redirected (*observed* for all four,
  see. Everything below is *from code*.
- **View modes (by the user's employee staff type, resolved via `GET /employee/me`, cached in localStorage
  `rpm_employee_id` / `rpm_employee_staff_type`):** provider staff types → title "Provider Dashboard (‹name›)"; nurse
  staff types → "Nurse Dashboard (‹name›)"; others → "RPM AI Dashboard". Staff-type lists come from ui-config
  (`staffActorMapping.nurseStaffTypes / providerStaffTypes`).
- **Layout:** a closable **tab strip** (`cc-tab-layout`): first tab "RPM AI Dashboard" (not closable) + per-patient tabs
  "Vitals - ‹patient›" and "PHR - ‹patient›" (closable ×; reopening activates the existing tab). Dashboard tab: **status
  filter tabs with counts** (from `meta.statusCounts`) → general table (search, refresh, column filter, paging).
- **Status filter tabs** (provider/generic order; nurse order moves "Assigned to me" before the provider tabs):

| Tab | Server filter |
|---|---|
| All | none |
| Stable | assigned to SYSTEM (no active escalation) |
| AI Agent | `toActorType=AI_AGENT` |
| Nurse (Unassigned) | `toActorType=NURSE`, `toEmployeeIdIsNull=true` |
| Nurse (Assigned) | `toActorType=NURSE`, `toEmployeeIdIsNull=false` |
| Provider (Unassigned) / Provider (Assigned) | same for PROVIDER |
| Assigned to me | `toEmployeeId=‹my employee id›` |
| Emergency | `toActorType=EMERGENCY` |

- **Table columns (page size 20; 10/20/50/100; default sort Triage Score desc, sorted client-side for score/EWS/level/name):**

| Column | Cell | Details |
|---|---|---|
| MR# | text | sortable |
| Patient Name | name + "(age)" in years/months | sticky, sortable |
| Triage Score | `app-triage-score-cell`: coloured score badge (0–100 scale from ui-config `scoreScale`, bands `scoreBands[].maxInclusive → badgeClass + colours`; "—" when none), relative time ("5 min ago", refreshed every 15 s; tooltip "Last updated: ‹time›"), "i" icon with tooltip "Vitals ‹label: value…› / Reasoning ‹AI text›", trigger chip (who triggered: System / AI Agent / Nurse / Provider / Emergency) | sortable |
| Triage Trend | **`app-rpm-dot-timeline`** (below) — last 24 h (ui-config `triageHistoryWindowHours`) | – |
| EWS | `app-ews-cell`: early-warning score badge, "i" tooltip, relative time | sortable |
| Escalation Level | `app-condition-cell`: **tier pill** (No escalation icon / L1 / L2 / L3 / L4) + trend arrow ↑ (escalated vs group peak) / ↓ (de-escalated) + "i" reason tooltip; line 2 "‹assigned by name or type›" + relative time; line 3 "expires in HH hours MM minutes" while a manual override is active (countdown, 15 s tick) | sortable, filterable (No escalation, L1–L4) |
| Peak escalation | tier pill of the open escalation group's peak | centred |
| Started at | group start "Oct 28, 2026, 3:15 PM" | – |
| Assignment | `app-transfer-cell`: "From → To" badges (actor type + employee name), trend arrow (↑ towards Emergency), "Assigned by ‹name›", relative time; single badge when unchanged system assignment | – |
| Latest Escalation | **`app-latest-escalation-cell`**: escalation status badge (Backlog, Approved, Acceptance In Progress, Execution In Progress, Closed), "by ‹name/actor›" badge, chips "Approver: ‹name›" / "Executor: ‹name›", relative time; "—" when none | – |

  Empty: **"No patients found matching the current filters."** Cells **blink** (2.5 s colour pulse) when a live update
  changes them.
- **Escalation tier pill (`app-rpm-condition-tier`) colours:** No escalation = pale green circle with an icon image;
  L1 = pale amber (#fef3c7, dark text); L2 = amber (#f59e0b); L3 = crimson (#e11d48, white); L4 = near-black
  (#1a0707, pink text). Display mode = 36 px circle; select mode = row of 58 px circular buttons with a ring on the
  selected one (`role=group` "Clinical escalation level").
- **Dot timeline (`app-rpm-dot-timeline`):** horizontal track for the last N hours (default 24) with hour ticks
  (taller every 6 h), a "Now" line at the right, labels "24h ago" … "Now"; each triage score is a coloured dot (band
  colour) positioned by time with tooltip "Score: 62 | 10/28/2026 03:15 PM"; the newest dot blinks on update; empty
  "No readings (last 24h)"; `aria-label` "Triage trend for last 24 hours".
- **Row context menu (right-click or row click; keyboard shortcuts P and V):**

| Item | Shown | Opens |
|---|---|---|
| View PHR (person, key P) | `PHR_ACCESS` | new tab "PHR - ‹patient›" (`app-rpm-phr`) |
| View Vitals (monitor_heart, key V) | always | new tab "Vitals - ‹patient›" (`phr-vitals` with escalation filters) |
| View Trends (trending_up) | always | Trend graph dialog |
| Patient Events (timeline) | always | Patient events dialog |
| Triage Scores History / EWS Scores History / Patient Escalation Level History / Assignment History (history) | always | History dialog of that type |
| Escalation Groups (view_timeline) | always | History dialog "Escalation Groups" |
| Change Escalation (edit) | always | Change escalation level dialog |
| Change Assignment (swap_horiz) | always | Change assignment dialog |
| Assign to me (person) | always | Change assignment dialog pre-filled with the current user |
| Close Group (check_circle) | patient has an open escalation group | Close escalation group dialog |

  (Code also contains "create escalation" and "update escalation status" handlers that open the Escalation dialog, but
  no menu item reaches them in this build.)
- **Score generation (code path `triggerScoreGeneration`):** progress dialog "Calculating EWS / Triage Score for
  ‹patient›…" (duration from ui-config `scoreCalcProgressMs`, default 15 s EWS / 30 s triage) → `POST
  /rpm-dashboard/:patientId/score {scoreType}` → toast "Triage Score: 62/100 — L2 • Escalation level → L2".
- **Live refresh:** socket events `RPM_SCORE` (patch the row in place, re-sort, toast "EWS and Triage Score Updated
  for ‹patient›"), `RPM_MANUAL` (reload), `RPM_VITALS` (PHR tab), reconnect → reload.
- **API:** `GET /rpm-dashboard?page&per_page[&searchString][&sort&order]&filters={viewMode, currentEmployeeId,
  toActorType, toEmployeeId, toEmployeeIdIsNull, condition…}` → records + `meta.statusCounts`; `GET
  /rpm-dashboard/ui-config`; `GET /employee/me`.
- **UX notes:** 10 dense columns with three different badge systems; most actions hidden in a context menu with no
  visible affordance; history lives in five separate modal tables; colour-only tiers (L1/L2 differ only by shade).
- **Kit mapping:** **NEW: monitoringBoard** (tabs-with-counts + dense patient table + live blink), **NEW:
  tierPill/tierSelector**, **NEW: scoreBadge** (banded numeric score with relative time + info tooltip), **NEW:
  dotTimeline**, **NEW: assignmentCell** (from → to with trend arrow), `tabs` (closable workspace tabs → **NEW:
  workspaceTabs**), `dataTable`, **NEW: contextMenu**.

### Change escalation level dialog (`app-change-condition-dialog`)
600 px. Header shield icon, **"Update Escalation Level"**, "Select escalation level, duration, and notes to continue.";
patient name + MR#.

| Field | Control | Req. | Validation | Options / default |
|---|---|---|---|---|
| Escalation level | tier selector (5 circular pills) | yes | – | No escalation, L1, L2, L3, L4; pre-selected current level |
| Duration of adjustment | preset chips **15m, 30m, 45m, 1h, 2h, 4h, 8h, 24h** + "⋯" custom → Hours (0–60) and Minutes (0/15/30/45) selects, hint "Manual duration uses 15-minute steps." | yes | **"Duration cannot be 0"**; total preview "Total 02 hours 30 minutes" | 0 h 0 m |
| Clinical notes | textarea "Reason for change, observations, or clinical insight…" | yes | **"Comments are required"** | – |

Buttons [Cancel] [**Update Escalation Level**] (disabled while invalid). Then a confirm: if the patient is currently
assigned to System → **"Confirm Escalation Level Change"** "Changing escalation level to "L3" will auto-assign this
patient to "Nurse". Are you sure you want to proceed?" [Yes, Change]; if the same level is chosen → **"Confirm
Escalation Level Update"** "The patient is already at this escalation level. Do you want to proceed with this
escalation level update and record a new entry in the history?" [Confirm]. Auto-assignment map: No escalation → System,
L1 → AI, L2 → AI, L3 → Nurse, L4 → Emergency. Save `PATCH /rpm-dashboard/:id/condition {condition, reason,
manualDurationHours, manualDurationMinutes}` → "Escalation level updated". The manual level **expires** after the
duration and the automatic (AI) level takes over again.

### Change assignment dialog (`app-change-assignment-dialog`)
480 px. **"Change Assignment"**, patient name + MR#; **"Status Dashboard"** mini-grid (Triage cell, EWS cell, Escalation
Level cell, no times); **"Assign To"** with optional **"To me"** shortcut (only when the user is a nurse/provider staff
type); segmented buttons **System / AI Agent / Nurse / Provider / Emergency**; for Nurse/Provider an employee
autocomplete (`/employee` filtered by staff types); **"Comments (optional)"** (max 2000). [Cancel] [Save]. Same recipient
again → confirm **"Confirm Assignment Update"** "This patient is already assigned to the selected recipient. Do you want
to proceed with this assignment update? (This will record a new entry in the history, allowing you to update
comments.)". Save `POST /rpm-dashboard/:id/transfer {toActorType, toEmployeeId?, reason?}` → "Assignment updated".

### Escalation dialog (`app-escalation-dialog`) — create / update status / view
520–560 px. Title **"Create Escalation"**, **"Update Escalation Status"** or **"View Escalation Status"**; patient name + MR#.
- Update mode: "Status" line `current badge → [Select new status...]` (allowed targets from ui-config
  `escalationStatusTransitions[current]`); **Status Reason** select appears when the transition has reasons; **Merge
  Into Escalation** select (other non-terminal escalations "‹status› • ‹date›") when reason is Closed Merged, or hint
  "No other escalation is available to merge into for this patient.".
- Approver and Executor columns: **Actor** select (System, AI Agent, Nurse, Provider, Emergency; defaults Provider /
  Nurse), "To me" button, employee autocomplete "Employee (optional)" for Nurse/Provider (read-only name in view mode).
- **Action** select Call / Text (required; shown in create mode, and in update mode only for Execution In Progress or
  Closed-Resolved). **Comments (optional)** (max 2000).
- [Cancel/Close] [Create | Update]. Create `POST /rpm-dashboard/:id/escalations {approverActorType, approverEmployeeId?,
  executorActorType, executorEmployeeId?, action, comments?}`; update `PATCH /rpm-dashboard/:id/escalations/:escId/state
  {escalationStatus, statusReason?, approver…, executor…, action?, mergeParentEscalationId?, comments?}`. Toasts
  "Escalation created" / "Escalation status updated"; "No escalation found for this patient".
- **Status-reason matrix (*from code*):**

| From \\ To | Backlog | Execution In Progress | Closed |
|---|---|---|---|
| Execution In Progress | Execution Transferred | – | Closed Resolved, Closed Merged |
| Approved | Acceptance Rejected, Acceptance Timeout | Accepted | Closed Merged |
| Acceptance In Progress | Acceptance In Progress Rejected, Acceptance In Progress Cancelled | – | Closed Merged |
| Backlog | – | – | Closed Approval Rejected, Closed Merged |

### Close escalation group dialog (`app-close-escalation-group-dialog`)
640 px. **"Close Escalation Group"**, patient + MR#, "Status Dashboard" (Triage, EWS cells), **"Comments (required)"**
textarea (max 2000, placeholder "Add closure reason/comments", error "Comments are required"). [Cancel] [**Close Group**]
(disabled until valid). `PATCH /rpm-dashboard/:id/history-escalation-groups/:groupId/close {comments}` → "Escalation
group closed" (row's group columns cleared). No group → toast "No active escalation group found for this patient".

### RPM history dialog (`app-rpm-history-dialog`) and its children
95 vw modal with title, patient line (name, age, "MR#: …") and a paged table (5/10/20).

| Type (title) | Columns | API |
|---|---|---|
| Triage Scores History | Date, Vitals (summary), Score, Triggered by, Reasoning | `GET /rpm-dashboard/:id/history-scores?filters={scoreType:TRIAGE_SCORE,last24h:true}` |
| EWS Scores History | same | `…/history-scores?filters={scoreType:EWS}` |
| Patient Escalation Level History | Date, Type (MANUAL / AUTO…), Escalation Level, Assigned by, Reasoning, Expires in (manual only) — superseded rows greyed | `…/history-condition` |
| RPM Assignment History | Date, Assigned by, Assignment (transfer cell), Comments | `…/history-transfer` |
| Escalation History | Escalation No (#n), Approver, Executor, Action, State ("Closed Merged -> #12"), No. of Escalation Merged, Status Updated By, Status Updated At; row menu **View merge history**, **View snapshot history** | `…/history-escalation` |
| Escalation Groups | Group # (001), Created At, Closed At, Closed By, Reason, Status ACTIVE/CLOSED, Escalations, Transfers; row menu **View group activity**, **Close group** (active only) | `…/history-escalation-groups` |
| Escalation Group Activity (#001) | Date, Activity Type (Escalation / Transfer), Summary ("L3" / "Assigned to Nurse (‹name›)"), Details ("Escalation type… Assigned By… Reason…") | `…/history-escalation-groups/:gid/activity` |

- **Merge history (`app-escalation-merge-history-dialog`, 920 px):** "View Merge History for #12": Direction (Merged
  Into / Merged From), Source Escalation, Target Escalation, Updated By, Updated At, Comments
  (`…/history-escalation/:escId/merge-history`).
- **Snapshot history (`app-escalation-snapshot-history-dialog`, 920 px):** "Snapshot History for #12": same columns as
  Escalation History, one row per saved state (`…/history-escalation/:escId/snapshots`).
- Live refresh reloads condition/transfer/escalation types on `RPM_MANUAL`.

### Patient events dialog (`app-patient-events-dialog`)
860 px. **"Patient Events - ‹patient›"**, toggle **Grouped / Ungrouped**, vertical timeline: category chip
("Escalation Change" / "Patient Transferred"), time, title, state transition `L1 → L3` (state colours: default /
low / medium / high), "Escalation level remained L3 from ‹t1› to ‹t2|Present›" (or "Assignment remained Nurse …"),
body, and "See grouped history (n)" / "Hide grouped history (n)" expanders. Loading "Loading event timeline...";
empty "No events found for this patient." `GET /rpm-events/events-by-id/:patientId[?escalationGroupId]`.

### Trend graphs dialog (`app-trend-graph-dialog`)
95 vw. **"‹patient› - Trend Graphs"**, tabs **Vitals** (Metric select: Blood Pressure mmHg, Heart Rate bpm, Respiratory
Rate rpm, Body Temperature °F, Weight lbs, BMI kg/m²; vital trend chart with ranges 24h/48h/7d/30d/90d), **EWS
Scores** and **Triage Score** ("EWS SCORE MONITOR" / "TRIAGE SCORE MONITOR" card with "HISTORICAL" badge, Current /
Previous values, range pills 24h · 48h · 7D · 30D (auto-picked from data age), smooth line chart, "Loading trend...",
"Failed to load EWS history.", "No EWS scores recorded in the selected period.").

### RPM PHR tab (`app-rpm-phr`)
Header "RPM PHR" · name • MR#. Three panels: **Patient Profile** (Age, Conditions (top 4 problems), Living
(occupation/SDOH), History "Monitored since ‹date›", Status "Active escalation group open" / "No active escalation
group", **Latest Vitals** cards (dot, label, value, "Updated: …") with "View Graph"); **Escalation Groups** list
(#001, ACTIVE/CLOSED, "n Escalations", "n Transfers", "Created ‹date› • ‹time›", "Closed …", "Closed by ‹name|System›");
**Timeline of Events** for the selected group with Grouped/Ungrouped toggle. Empty texts: "No vitals found for this
patient.", "No escalation groups found for this patient.", "Select an escalation group to view timeline events.".

### Create RPM / CCM dialog (`app-create-rpm-dialog`) — registration entry point
- **Entry:** "Register RPM" button in the patient chart header and "Register RPM" / "Recommended for RPM" in the visit
  note (owned by chart/visit agents; listed here because it feeds RPM). 560 px.
- **Content:** **"Create RPM / CCM"**; section **"Program selection"**: checkboxes **RPM**, **CCM**, and **Local RPM**
  (only for users with `RPM_AI_VIEW_DASHBOARD`); section **"ICD-10 codes (from latest visit note)"** hint "Select at least
  one ICD-10 code from differential diagnoses, problem list, or Z-codes." with grouped checkboxes **Differential
  Diagnoses**, **Problem List**, **Z-Codes** (name + "(ICD-10)"). States "Loading diagnoses...", "No visit notes found for
  this patient.", "No diagnoses found on the latest visit note assessment.", "Failed to load diagnosis options."
  Validation banner "Please select at least one program (RPM or CCM)." / "Please select at least one ICD-10 code to
  proceed.". Buttons [Cancel] [**Create** / Create RPM / Create CCM / Create RPM & CCM].
- **Then:** Local RPM change → `PATCH patient {localRpm}` ("Local RPM enabled/disabled"); RPM programs →
  `GET /rpm/register-patient/validate?patientId`; confirm **"Create RPM + CCM for Patient?"** "This will register the
  patient with the RPM + CCM program(s) and may share their information externally. Do you want to proceed?" → `POST
  /rpm/register-patient {patientId, program: RPM|CCM|RPM_CCM, icd10Codenames[]}` → "RPM + CCM created successfully".
  Options come from `GET /rpm/register-patient/diagnosis-options?patientId`.

### Kit mapping — RPM dialogs
Update Escalation Level → `dialog` + **tierSelector** + `choice` (duration preset chips) + `field` (selects, textarea);
Change Assignment → `dialog` + `facts`/score cells + `choice` (segmented actor) + `combobox` (employee); Escalation →
`dialog` + `field` (selects) + `combobox`; Close group → `dialog` + `field` (textarea, required); History / merge /
snapshot → `dialog` (full width) + `dataTable` + **contextMenu**; Patient events / RPM PHR timeline → **NEW:
eventTimeline** (category chip, from → to states, active-range text, grouped "see similar" expander, grouped/ungrouped
toggle); Trend graphs → `tabs` + `chart` (line) + range pills (`choice`); Create RPM/CCM → `dialog` + `multiple`
(grouped ICD-10 checkboxes) + **NEW: alertBanner** for validation.

## Inbound fax (incoming documents) — `/dashboard/inbound-fax`
- **Route / entry:** `/dashboard/inbound-fax` (`InboundFaxComponent`, `app-inbound-fax`), guard `INCOMINGFAX_READ_RECORD`.
  Entry: the **fax icon in the top bar** (`app-inbound-fax-trigger`, tooltip/aria "Incoming faxes", red badge = number
  under review; *observed* "18" for RC and MA) — shown only with `INCOMINGFAX_READ_RECORD`.
- **Roles:** SA (bypass), RC and MA (read + update + write rights) see it; HP has no fax right → no icon, route denied.
  Write rights (`INCOMINGFAX_UPDATE_RECORD` / `_WRITE_RECORD`) are not checked separately in the UI.
- **Purpose:** an AI-first intake queue: every received fax is read by AI (patient, ordering provider, document type,
  result values), staff confirm or correct the match, then file it to the chart (non-medical) or continue to result
  entry (lab / imaging / procedure); junk and duplicates are archived.
- **Layout (*observed*, worklist shell):** hero **"Incoming Fax"**, subtitle **"18 faxes pending verification"**, clinic ·
  date; toolbar: search **"Search by patient, sender or document name"** + **Refresh** (ghost); filter chips **"Under
  review"**, **"Filed"**, **"Archived (2)"** (archived count in the label); KPI row of three cards **"Total incoming
  today"**, **"Total pending verification"**, **"Total verified & filed"** (*observed* 0 / 18 / 3); table "Incoming
  faxes" (no paging — first 50 rows of the tab; row click opens the context menu; rows tinted for filed / processing /
  error / duplicate).
- **Data shown — Under review & Filed tabs:**

| Column | Content (*observed* + code) |
|---|---|
| Sender | sending organisation or "Unknown Sender"; subtitle fax number; while processing "Extraction in progress" / "AI is reading this fax"; on error the extraction error; **"Duplicate"** badge (tooltip "Duplicate of ‹org› (‹patient›)") opening an "Original document" info dialog |
| Received | "Today, 3:15 PM" / "Yesterday, …" / "Oct 24, …" + "1 page" / "2 pages" |
| Patient | matched patient, else AI-extracted name, "Unidentified" (muted) or "Waiting for AI"; **confidence %** (Under review only) |
| Provider | same for the ordering provider |
| Doc Type | **Lab / Imaging / Procedure / Non-medical**, "Needs review" (error without type), "Processing"; + type confidence % (shown only when ≥ 70) |
| Overall | 72-px meter + % + status pill: **AI Analyzed** (≥70, auto_awesome), **Low Confidence** (40–69, warning), **Unable to Match** (<40, warning), **Extraction in progress** (hourglass), **Extraction error** (error), **Filed** (check); without % : "Filed to chart" / "Reading fax" / "Needs manual review" |
| Action | teal button **"Review AI"** (≥40), orange outline **"Manual"** (<40), **"Open review"** (error), disabled **"Processing"**, **"View filed"** (filed) — all with arrow_forward |

  *Observed* under-review values: overall 33–100 %, 2 extraction errors, doc types Lab, Imaging, Non-medical, "Needs review".
- **Archived tab columns:** Sender, Received, Patient, **Duplicate of** (original document + "View original"), **Archive
  log** ("Archived by: ‹user›", "Archived at: MM/DD/YYYY, h:mm AM", "Reason: …"), Action **Restore** (outline).
- **Confidence colours (`app-fax-confidence-cell` / `app-fax-overall-cell`):** ≥85 green (#2f855a), ≥70 amber (#d97706),
  ≥45 orange (#ea580c), else red (#dc2626); meter fills matching. Formula (*from code*): patient/provider % = server
  score, else matchingScore × llmConfidence, else extractedConfidence, else bucket (high 92, medium 72, low 45, none 18);
  overall = mean(patient, provider, doc-type) — 0 while processing or on error.
- **Row context menu (*observed*):** normal → **Review AI** / **View filed fax** (fact_check), **Open PDF**, **Archive**,
  divider, **Reprocess with AI** (disabled when filed); processing → "Extraction in progress" (disabled), Archive;
  archived → **View original** (disabled without original), **Open PDF**, divider, **Restore**. Menu items fire on
  mouse-down.
- **Actions:**

| Action | Does (*from code*) | Messages |
|---|---|---|
| Refresh | reload tab + counts | "Failed to load faxes" |
| Review AI / Manual / Open review | opens the review screen (no request) | "Fax extraction is still in progress" (warning) |
| Open PDF | opens the fax PDF in a new tab (authenticated blob) | – |
| Archive | dialog **"Archive fax"** "Are you sure you want to archive this fax?", **"Archive reason \*"** ("Enter reason for archiving...", required: "Archive reason is required.", pre-filled "Duplicate document" for duplicates) [Close] [Archive fax] → `POST /inbound-documents/:id/archive {archiveReason}` | "Fax archived" / "Failed to archive fax" |
| Restore | `POST /inbound-documents/:id/restore` (no confirm) | "Fax restored to Under review" |
| Reprocess with AI / Re-run AI | AI progress dialog "Reading fax..." (~22 s, cancellable) → `POST /inbound-documents/:id/process` (server-sent events) | "Fax extraction re-run", "Fax extraction failed", "Failed to re-run extraction", "Fax extraction cancelled" |
| View original | confirm-style dialog **"Original document"** "Original document: ‹name›. Received: ‹time›. Sender: ‹number›" [Open PDF] [Close] | "No matching original document was found." |

- **States:** loading "Loading faxes..."; empty **"No faxes found"** / "Incoming faxes will appear here after AI intake
  runs." (mark_email_read icon). Live: socket event "inbound fax count changed" for the current clinic → counts and
  list refresh; the top-bar badge recomputes on clinic change (three count queries).
- **API:** `GET /inbound-documents?page=1&per_page=50&sort=receivedAt&order=desc[&searchString]&filters={status:
  UNDER_REVIEW|REVIEWED|ARCHIVED}` (+ a 1000-row call for the "today" KPI, + per-status `per_page=1` calls for counts);
  `GET /inbound-documents/:id`; writes listed above plus `PATCH /inbound-documents/:id/assignment` and `POST
  /inbound-documents/:id/order-suggestions`.
- **UX notes:** strong concept (AI triage with explainable match reasons) but: no paging (50-row cap), "today" KPI
  computed client-side from 1000 rows, the confidence % and the pill duplicate each other, archive is the only way to
  dismiss junk and needs a typed reason, menu items act on mouse-down (easy mis-click), and the same component flips
  between a list and a full-page review without a URL change (no deep link, back button leaves the page).
- **Kit mapping:** `pageHeader`, `filters` (chips), **NEW: kpiTiles** (3 count tiles), `dataTable`, **NEW:
  confidenceCell**, **NEW: scoreMeter** (bar + % + status pill), row **NEW: contextMenu**, `dialog` (reason), **NEW: aiProgressDialog**
  (cancellable timed progress for long AI jobs), **NEW: triageInbox** (see Reusable elements).

### Fax review screen — "Confirm fax details" (review mode of `app-inbound-fax`)
- **Entry:** Action button or "Review AI" / "View filed fax" menu item. Replaces the list in place.
- **Layout (*observed*):** header [← back] **"Confirm fax details"** / "Review what AI found, choose the correct ‹EHR›
  records, then continue to results." + **Re-run AI** (auto_awesome; disabled for filed or processing). Body split:
  left = PDF viewer (with download); right = confirmation panel:
  1. Red banner **"AI extraction failed"** + server message or "The fax could not be analyzed automatically. You can
     still review and assign it manually." (errors only).
  2. **Patient assignment** card (person icon, chip "AI read fax" coloured by confidence): box **"AI FOUND IN FAX"**
     (extracted name, "DOB MM/DD/YYYY" or "DOB not found"); box **"YOU ARE ASSIGNING THIS FAX TO"** (selected name or "No
     patient selected"; helper "‹EHR› patient record selected" / "Use search below or click a suggested match to change
     this selection" / filed: "This fax has already been filed and is read-only." and title "FILED TO PATIENT");
     **"CHANGE PATIENT SELECTION"** autocomplete "Search patient by name, DOB, or phone..." (active patients only);
     **"Suggested matches"** radio cards: name, DOB, reasons (up to three of "‹field› matched / partially matched /
     mismatch / not clear", e.g. "Name matched · DOB mismatch"), chip **Strong match** (≥80) / **Partial match** (≥55) /
     **Needs review**.
  3. **Provider assignment** card (stethoscope): checkbox **"Add as External Provider"** (clears the provider); "AI
     FOUND IN FAX" (name, "NPI …" / "NPI not found"); "YOU ARE ASSIGNING THIS FAX TO" / "FILED WITH PROVIDER" ("External
     provider: ‹name›" when external); **"CHANGE PROVIDER SELECTION"** "Search provider by name or NPI..."; suggested
     matches with reasons ("First name matched · Last name mismatch · NPI not clear").
  4. **Document type** card: **"Confirmed type"** select Lab / Imaging / Procedure / Non-medical (disabled when filed).
  5. Footer: [Cancel] (filed: [Close]) and primary **"Confirm & continue to results"** (disabled until a patient is chosen
     and a provider is chosen or marked external).
- **Confirm flow (*from code*, never executed):** `PATCH /inbound-documents/:id/assignment {patientId, orderingDoctorId,
  documentType, externalProvider}` → Non-medical: toast "Fax document filed to patient chart", back to queue →
  otherwise AI progress "Matching fax results to patient orders..." (~16 s; external: "Preparing external results
  upload..." ~4 s) → `POST /inbound-documents/:id/order-suggestions {documentType, externalProvider, orderingDoctorId}`
  → hand-off (sessionStorage) to the **patient chart Orders tab** (`/dashboard/new-phr/:patientId?tab=Orders&faxUpload=:id`)
  where the result form opens in *fax mode*: left fax PDF + "Collection / Report / Specimen" facts + **"Read from fax"**
  values; right **"Match Mode"** with checkbox **"Add as External Result"** → "Test Name" (catalog search) or "Existing
  Patient Order" (patient's open orders), Dates, Comments, Results grid with **AI** column "Matched"/"Missing"; empty
  "Select a test or existing patient order to link results.". Warnings: "Please confirm a patient before continuing",
  "Select a provider or mark the provider as external before continuing", "Order matching cancelled", "Failed to
  suggest patient orders", "This fax type does not use the order results upload flow.", "Fax must have a confirmed
  patient and source document before continuing.", "Failed to save assignment".
- **Kit mapping:** **NEW: documentReviewWorkspace** (document viewer + side decision panel), **NEW: matchCandidateList**
  (radio cards with match strength and reasons), `combobox`, `toggle`/`multiple`, `field` (select), **NEW: alertBanner**.

## Top-bar inboxes (navbar icons)
| Icon | Component | Shown for | Opens | Badge |
|---|---|---|---|---|
| fax | `app-inbound-fax-trigger` | `INCOMINGFAX_READ_RECORD` (SA, RC, MA) | navigates to `/dashboard/inbound-fax` | faxes under review |
| science | `app-severity-inbox` channel **Labs** (`LAB_REPORT`) | `SOAPNOTE_EDIT_PROVIDER_FIELDS` or `SOAPNOTE_ACTION_APPROVE_OWN` (SA, HP) | anchored 320-px panel **"Lab Reports N"** | active lab-report notifications (*observed* 108) |
| photo_camera | same, channel **Imaging** (`IMAGING_REPORT`) | same | panel **"Imaging Reports"** | *observed* 12 |
| folder | same, channel **Medical Records** (`GENERAL`) | same | panel **"Medical Records"** | *observed* 7 |
| notifications | `app-inbox-trigger` | everyone | full notifications inbox (all types: Addendums, Lab/Imaging/Procedure/Vaccination Reports, Medical Records, Claim Alerts, Appointments, Patient Reports, Catalog Additions, Plan Finalized) — owned by the notifications agent | unread total |

- **Severity colouring:** each science/photo/folder trigger gets a tier class — **critical** (any notification flagged
  critical; badge pulses), **warning**, **new**, **muted** (none).
- **Panel (*observed* for Labs):** header bell + "Lab Reports" + count chip + ✕; category row "108 Lab Reports" with
  **Clear** link and collapse caret; cards sorted critical → warning → newest: red chip **"Critical"** (or amber
  "Warning"), green **"Reviewed"** button (removes the notification), patient name + "(MRN)", test name as a link
  (opens the result drawer with "+ Create Order Note"), report date-time, red line **"Immediate review is required."**
  (warning: "Review when convenient."). Errors "Couldn't load notifications." + Retry; empty "No notifications".
- **API:** `GET /notification-v2/inbox?per_page=500`, `GET /notification-v2/inbox/count`; writes `PATCH
  /notification-v2/deliveries/:id/read`, `PATCH …/:id/delete` (Reviewed), `POST /notification-v2/inbox/delete-selected`
  (Clear), `DELETE /notification-v2/inbox/delete-many`. Live via socket.
- **Kit mapping:** **NEW: severityInboxTrigger** (icon + count badge + severity tier), **NEW: anchoredInboxPanel**.

## Worklist shell and worklist search (`app-worklist-shell`, `app-worklist-search`)
- **Where mounted:** the shell is used by Specimens, Inbound fax and ~14 other lazy chunks (admin/billing worklists owned
  by other agents); Order notes and Official letters copy its markup (`.worklist-hero`, `.worklist-toolbar`,
  `.worklist-card`, `.worklist-filters`) without the component. `app-worklist-search` is used in ~16 chunks.
- **Shell API:** inputs `title`, `subtitle`, `showFilters`; content slots `[worklistToolbar]`, default body,
  `[worklistAside]`, `[worklistFilters]`; renders dark hero header (h1 title, subtitle, right meta "‹clinic› · ‹Wed, Oct 28›"
  using the *browser* date — the date pickers below use the clinic time zone, so on the test tenant the hero said
  "Wed, Oct 28" while the filter said "Oct 29, 2026").
- **Search API:** inputs `value`, `placeholder` (default "Search…"), `debounceMs` (300); outputs `valueChange`
  (immediate), `searchChange` (debounced); search icon, `type=search`, clear ✕ (aria "Clear search"), Escape clears.
- **Kit mapping:** `pageHeader` + `searchBar` (simple); propose **NEW: worklistLayout** (header with context meta + toolbar
  slot + filter row + card body) as the standard list page template.

## Care directives
`CARE_DIRECTIVE_READ` / `CARE_DIRECTIVE_MANAGE` gate the `phr-care-directives` tab, which is mounted **only inside the
patient chart** (PHR module); there is no stand-alone route or menu entry. MA has read, HP read + manage, RC none, SA
bypass. Documented by the chart agent.

## Flows

### F1 — Specimen lifecycle (status field `specimen.status` + `receivedDateTime`)
The reference app has **no "sent" or "resulted" specimen states**: a specimen is a physical sample with four statuses;
receipt is a timestamp; results live on the order (F2).

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE : Collect specimens (MA/HP, SPECIMEN_MANAGE)<br/>POST /specimens/collect — accession no.  assigned
    AVAILABLE --> AVAILABLE : Mark received (stamps receivedDateTime)<br/>Edit type / body site / times
    AVAILABLE --> UNAVAILABLE : Edit → Status
    UNAVAILABLE --> AVAILABLE : Edit → Status
    AVAILABLE --> UNSATISFACTORY : Reject (≥1 condition required)<br/>guard∶ no test on it has a result
    UNAVAILABLE --> UNSATISFACTORY : Reject
    AVAILABLE --> ENTERED_IN_ERROR : Reject as "Entered in error"<br/>or Rearrange empties it (retired)
    UNAVAILABLE --> ENTERED_IN_ERROR : Reject / Rearrange
    UNSATISFACTORY --> [*] : final — tests return to awaiting,<br/>flagged "Rejected" (needsRecollection) → Recollect = new specimen
    ENTERED_IN_ERROR --> [*] : final
```

Rules: active = AVAILABLE | UNAVAILABLE (selectable, editable, receivable); final states lock the dialog; a test moved to
another specimen shows "Now on #NNNNN" on the old one; tests with a result or uploaded report cannot move
(`movementLocked`).

### F2 — Lab order / result status (orderable value `status`)

```mermaid
stateDiagram-v2
    [*] --> NOT_READY: order written in a visit / order note<br/>(no catalog test linked) — "Not Ready Yet"
    NOT_READY --> AWAITING_COLLECTION_OR_RESULT: Link System Test / READY ALL<br/>(POST /order/confirm-orderables, AI suggestions)
    AWAITING_COLLECTION_OR_RESULT --> SAMPLE_COLLECTED: specimen collected
    AWAITING_COLLECTION_OR_RESULT --> REPORT_UPLOADED: report file uploaded (no values yet)
    SAMPLE_COLLECTED --> REPORT_UPLOADED: report uploaded
    SAMPLE_COLLECTED --> RESULT_RECEIVED: values entered / AI-extracted / fax matched
    REPORT_UPLOADED --> RESULT_RECEIVED: values entered
    SAMPLE_COLLECTED --> AWAITING_COLLECTION_OR_RESULT: specimen rejected (needs recollection)
    RESULT_RECEIVED --> AWAITING_COLLECTION_OR_RESULT: Change System Test (resets readings — confirm)
    note right of RESULT_RECEIVED: overlay flag "Pending approval" when a<br/>patient-uploaded report awaits staff approval
```
(*Transitions inferred from labels, code paths and observed data; the server owns them.*) Per-analyte observation
status: Preliminary, Final, Amended, Corrected, Unknown (valid) / Registered, Cancelled, Entered in error (invalid);
interpretation flag Normal / Warning low-high / Critical low-high / Abnormal / Unknown.

### F3 — Collect specimens (MA/HP)

```mermaid
flowchart LR
    A[Entry: order note row · result drawer · Recollect · visit] --> B[GET awaiting-collection]
    B -->|none| E[Empty: No lab orders are awaiting collection]
    B --> C[Tick tests → auto-grouped into Specimen A, B…]
    C --> D{Type ambiguous?}
    D -->|yes| P[Which specimen type? / Which specimen?]
    D -->|no| F[Set Collected time, optional body site, move tests between tubes]
    P --> F
    F --> G{Blockers?<br/>≤100 orders, ≤20 specimens,<br/>types compatible, time not future}
    G -->|no| H[Collect N specimens → POST /specimens/collect]
    H --> I[Confirmation list: Specimen #, type, tests]
    G -->|yes| F
```

### F4 — Order-only note → orders → results → responding note (HP)

```mermaid
flowchart TD
    S["Order notes: search patient"] --> V{"Patient info complete?"}
    V -->|"no"| X["Toast: ensure patient information is complete"]
    V -->|"yes"| P{"Current user is a doctor?"}
    P -->|"no"| D["Start Order Note dialog: pick provider"]
    P -->|"yes"| N
    D --> N["POST /soap-note → visit-note editor, section EDIT_SOAP"]
    N --> C["Note completed / closed"]
    C --> O["Row menu 'Orders' → Orders sub-page"]
    C --> K["Row menu 'Collect specimens' → F3"]
    O --> L["Link System Test (AI suggestions) → status Awaiting"]
    L --> R["Result drawer: upload report / AI fill / enter values"]
    R --> Q["+ Create Order Note → Result link picker → new note responding to results"]
```

### F5 — Official letter (work note) lifecycle — no explicit status field; derived from `pdfUrl`, `signedByUserId`

```mermaid
stateDiagram-v2
    [*] --> Draft: Start official letter (pick provider) or open from appointment<br/>POST /work-note
    Draft --> AiDrafted: Step 1 transcript → PATCH official-dialog-ai (AI fills title/description/type)
    AiDrafted --> Edited: Step 2 autosave (3 s / blur)
    Draft --> Edited: Step 2 edits
    Edited --> PdfReady: Step 3 auto-generate / Regenerate PDF
    AiDrafted --> PdfReady: Step 3
    PdfReady --> Edited: any field change clears the PDF
    PdfReady --> Signed: Sign Official Letter (confirm) → POST /sign, PDF regenerated
    Signed --> Signed: Sign again (not prevented) / edits still allowed
    PdfReady --> EmailQueued: Send Email (confirm) → POST /send-email
    Signed --> EmailQueued: Send Email
    EmailQueued --> [*]
```

### F6 — RPM escalation level (per patient; `condition`, manual override with expiry)

```mermaid
stateDiagram-v2
    [*] --> NO_ESCALATION
    NO_ESCALATION --> L1 : AI triage score / manual
    L1 --> L2 : score rises / manual
    L2 --> L3 : score rises / manual
    L3 --> L4 : score rises / manual
    L4 --> L3 : de-escalate
    L3 --> L2
    L2 --> L1
    L1 --> NO_ESCALATION
    note right of L4: Manual change (Update Escalation Level) needs<br/>duration (15 min steps, max 60 h 45 m) + notes,<br/>when it expires the automatic level resumes.<br/>Auto-assignment when owner is System∶<br/>None→System, L1/L2→AI agent, L3→Nurse, L4→Emergency
```
Assignment (`latestTransfer.toActorType`): SYSTEM → AI_AGENT → NURSE → PROVIDER → EMERGENCY (↑/↓ arrows by this order);
Nurse/Provider may carry a specific employee; "Assign to me" uses the user's staff type.

### F7 — Escalation status (`escalationStatus`; allowed targets come from ui-config `escalationStatusTransitions`)

```mermaid
stateDiagram-v2
    [*] --> BACKLOG: Create Escalation (approver, executor, action Call/Text)
    BACKLOG --> APPROVED: approver approves (inferred)
    APPROVED --> ACCEPTANCE_IN_PROGRESS: offered to executor (inferred)
    APPROVED --> EXECUTION_IN_PROGRESS: Accepted
    ACCEPTANCE_IN_PROGRESS --> EXECUTION_IN_PROGRESS: accepted (inferred)
    APPROVED --> BACKLOG: Acceptance Rejected / Acceptance Timeout
    ACCEPTANCE_IN_PROGRESS --> BACKLOG: Acceptance In Progress Rejected / Cancelled
    EXECUTION_IN_PROGRESS --> BACKLOG: Execution Transferred
    EXECUTION_IN_PROGRESS --> CLOSED: Closed Resolved / Closed Merged
    APPROVED --> CLOSED: Closed Merged
    ACCEPTANCE_IN_PROGRESS --> CLOSED: Closed Merged
    BACKLOG --> CLOSED: Closed Approval Rejected / Closed Merged
    CLOSED --> [*]: terminal (ui-config terminalEscalationStatuses) — view only
```
Merging closes the source with "Closed Merged" and points it at a parent escalation ("→ #12"); every state change is
kept as a snapshot. **Escalation group:** ACTIVE (opened when a patient escalates; holds escalations + transfers,
tracks current and peak level) → CLOSED via "Close Group" with required comments (closed by user or "System").

### F8 — Inbound document (fax) states

```mermaid
stateDiagram-v2
    state "Extraction" as X {
        [*] --> RECEIVED
        RECEIVED --> EXTRACTION_IN_PROGRESS : AI intake
        EXTRACTION_IN_PROGRESS --> READY
        EXTRACTION_IN_PROGRESS --> ERROR
        ERROR --> EXTRACTION_IN_PROGRESS : Reprocess with AI / Re-run AI
        READY --> EXTRACTION_IN_PROGRESS : Reprocess (not when filed)
    }
    [*] --> UNDER_REVIEW
    UNDER_REVIEW --> REVIEWED : Confirm & continue (patient + provider/external + type)<br/>Non-medical → filed to chart, Lab/Imaging/Procedure → results matching in chart
    UNDER_REVIEW --> ARCHIVED : Archive (reason required, "Duplicate document" pre-filled)
    REVIEWED --> ARCHIVED : Archive
    ARCHIVED --> UNDER_REVIEW : Restore
```
Record fields: `queueStatus` NORMAL | ARCHIVED (observed), list filter UNDER_REVIEW | REVIEWED ("Filed") | ARCHIVED;
"filed" ⇔ `document.patientId` set.

### F9 — Fax review (RC/MA)

```mermaid
flowchart LR
    Q[Queue: Under review] --> R[Review AI / Manual / Open review]
    R --> P[Patient: accept suggestion or search]
    P --> V[Provider: suggestion, search or 'Add as External Provider']
    V --> T[Confirm document type]
    T --> C{Confirm & continue}
    C -->|Non-medical| F[Filed to patient chart → back to queue]
    C -->|Lab / Imaging / Procedure| M[AI: Matching fax results to patient orders...]
    M --> O[Chart → Orders tab: result form in fax mode — match each test to an order or add as external result]
    Q --> A[Archive with reason] --> Z[Archived tab → Restore]
```

## Entities

| Entity | Field | Type | Req. | Enum values / format | Relation |
|---|---|---|---|---|---|
| **Specimen** | specimenId | uuid | yes | | |
| | accessionIdentifierValue | int | yes (system) | shown `#00012` | |
| | status | enum | yes | AVAILABLE, UNAVAILABLE, UNSATISFACTORY, ENTERED_IN_ERROR | |
| | typeCode / typeSystem / typeDisplay | string | yes | SNOMED CT specimen type | terminology |
| | collectionBodySiteCode / System / Display | string | no | SNOMED body site | terminology |
| | collectedAt | datetime | yes | not in future | |
| | receivedDateTime | datetime | no | | |
| | conditionCodes | enum[] | ≥1 if UNSATISFACTORY | AUT, CLOT, CON, COOL, FROZ, HEM, LIVE, ROOM, SNR, CFU | |
| | patientId / patientName | ref | yes | | Patient |
| | orders[] | list | | orderableValueId, orderableName, status, needsRecollection, activeSpecimenAccession | OrderableValue |
| | allowedTypes[] / rejectBlockedReason / sharedResultCount / orderNames | derived | | | |
| **OrderableValue (result / reading)** | orderableValueId, orderableId, patientId | uuid | yes | | Orderable (catalog test), Patient |
| | status | enum | | AWAITING_COLLECTION_OR_RESULT, SAMPLE_COLLECTED, REPORT_UPLOADED, RESULT_RECEIVED | |
| | collectionTime / readingTime | datetime | final lab results need collection | | |
| | comments, documentPdfUrl / documentId | text / file | no | | Document |
| | specimen, specimenHistory[] | ref | no | | Specimen |
| | resultableValues[] | list | | resultableId, numericValue, stringValue, valueCode, observationStatus, statusOverride, dataAbsentReason | Resultable (analyte with ranges normalLow/High, warnLow/High, unit, resultValueType QUANTITY / STRING / CODEABLE_CONCEPT, option set) |
| | hasPendingReportLink | bool | | | |
| **Order** (lab / imaging / procedure / vaccination) | labOrderId \| imagingOrderId \| procedureOrderId \| vaccinationId | uuid | | | SoapNote / Appointment |
| | name, details, createdAt, orderNo | | | | |
| | orderable / orderableId | ref | to be "ready" | orderableType LAB, IMAGING, PROCEDURE, VACCINATION, VITAL | Orderable |
| | serviceInstance | ref | | locks re-linking | ServiceInstance |
| **Order note** (soap note, `soapNoteType=ORDER_ONLY`) | soapNoteId, soapNoteNumber, noteDateInt | | | types STANDARD, ORDER_ONLY, CLINICAL | Patient, Doctor, Clinic |
| | soapNoteState | enum | | START … CONSULT_COMPLETE, CLOSED, CANCELLED (12 states) | |
| | resultLinks / orderableValueIds | ids | no | results the note responds to | OrderableValue |
| | email status | enum | | SENT, PENDING, FAILED | |
| **Official letter** (`/work-note`) | PatientOfficialLetterId, officialLetterNumber | | yes | | Patient, Doctor, Clinic, Appointment |
| | PatientOfficialLetterType | enum | no | 21 types (WORK_SCHOOL … OTHER) | |
| | title (req.), subject, description, visitDateInt (req.), noteDateTime | | | | |
| | providerName / providerEmail / providerPhone | text | | snapshot of doctor | |
| | officialDialog | text | | transcript | |
| | pdfUrl, signedByUserId, signDateTime, providerSignsAddedBy | | | | User |
| **RPM patient row** | patientId, mrNumber, patientName, dateOfBirthInt | | | | Patient |
| | latestTriageScore (+CreatedAt, TriggeredByType, Reasoning, Vitals[]) | int 0–100 | | triggered by SYSTEM, AI_AGENT, NURSE, PROVIDER, EMERGENCY | |
| | latestEws (+CreatedAt, Reasoning, Vitals[], VitalsSummary) | number | | | |
| | triageScoresLast24Hours[] | {score, createdAt} | | | |
| | condition (+ reason, assignedByType/Name, conditionUpdatedAt) | enum | | NO_ESCALATION, L1, L2, L3, L4 | |
| | manualActive, manualCondition, manualReasoning, manualExpiresAt, manualExpiresInMinutes; autoCondition, autoReasoning | | | | |
| | escalationGroupId, escalationGroupCurrentLevel, escalationGroupPeakLevel, escalationGroupStartedAt | | | | EscalationGroup |
| | latestTransfer {fromActorType, toActorType, from/toEmployeeName, transferMethod, reason, assignedByActor/Name, createdAt} | | | actor types above | Employee |
| | latestEscalation {escalationStatus, statusUpdatedBy*, approverName, executorName, createdAt} | | | | Escalation |
| **Escalation** | patientEscalationId, escalationNo | | | | |
| | escalationStatus | enum | | BACKLOG, APPROVED, ACCEPTANCE_IN_PROGRESS, EXECUTION_IN_PROGRESS, CLOSED | |
| | statusReason | enum | per transition | EXECUTION_TRANSFERRED, ACCEPTANCE_REJECTED, ACCEPTANCE_TIMEOUT, ACCEPTED, ACCEPTANCE_IN_PROGRESS_REJECTED, ACCEPTANCE_IN_PROGRESS_CANCELLED, CLOSED_APPROVAL_REJECTED, CLOSED_RESOLVED, CLOSED_MERGED | |
| | approver / executor {actorType, employeeId, name} | | actor type req. | | Employee |
| | action | enum | yes | CALL, TEXT | |
| | mergedIntoEscalationNo, mergedEscalationCount, comments | | | | Escalation |
| **Escalation group** | escalationGroupId, escalationGroupNo, isActive, createdAt, closeTimeStamp, closedByDisplay, comments, conditionCount, transferCount | | | activity types CONDITION, TRANSFER | Patient |
| **RPM score** | patientScore, scoreType, triggeredByType, reasoning, vitalsSummary, createdAt | | | TRIAGE_SCORE, EWS | |
| **RPM event** | eventId, category, from, to, title, body, timestamp, similarEvents[] | | | CONDITION_CHANGE, PATIENT_TRANSFERRED | |
| **RPM registration** | program, localRpm, icd10Codenames[] | | program + ≥1 code | RPM, CCM, RPM_CCM | Patient |
| **Inbound document (fax)** | inboundDocumentId, faxNumber, receivedAt, receivedFromOrg, receivedFromFaxNumber / Number, pageCount | | | | Clinic |
| | extractionStatus | enum | | RECEIVED, EXTRACTION_IN_PROGRESS, READY, ERROR | |
| | queueStatus / list status | enum | | NORMAL, ARCHIVED / UNDER_REVIEW, REVIEWED, ARCHIVED | |
| | documentType | enum | | LAB, IMAGING, PROCEDURE, NON_MEDICAL | |
| | extractedPatientJson {firstName, lastName, dob, dobInt, confidence} / extractedProviderJson {…, npi, phone} | json | | confidence high, medium, low, none | |
| | patientMatchJson / providerMatchJson {suggestedId, score, matchingScore, llmConfidence, extractedConfidence, documentTypeConfidence, senderConfidence, candidates[{id, label, score, criteria[{key, label, status MATCH/PARTIAL/MISMATCH/UNKNOWN, matched}]}]} | json | | | Patient / Doctor |
| | patientId, orderingDoctorId, externalProvider | ref | to confirm | | Patient, Doctor |
| | document {documentId, pdfUrl, patientId, isDuplicateDocument}, originalDocument | ref | | | Document |
| | archiveReason (req. to archive), archivedAt, archivedByUser, extractionError | | | | User |
| **Inbox notification** | notificationId, referenceType, data {patientName, mrn, isCritical, isWarning, criticalMessage, warningMessage, reportDateTime}, read, createdAt | | | LAB_REPORT, IMAGING_REPORT, GENERAL, … | |

## Reusable elements

| Element | Purpose | Key props | Variants | States | A11y | Reused by |
|---|---|---|---|---|---|---|
| **NEW: triageInbox** | Queue → detail → decide/assign, for anything that arrives and must be routed (faxes, lab inbox, referrals, portal uploads) | `source`, `tabs` (with counts), `kpis`, `columns`, `rowActions`, `detail` (document + decision panel), `assignTargets` (patient, provider, type), `archiveReason` | list-only, split (list + detail side by side), full-page review | loading, empty ("Nothing to review"), processing rows, error rows, read-only (filed), duplicate | keyboard row navigation, `aria-live` count updates, focus moves into detail and back | Inbound fax, Labs/Imaging/Records inbox, patient report review, referral intake |
| **NEW: confidenceCell / scoreMeter** | Show an AI or computed score with tone bands, optional bar, label pill and explanation | `value 0–100`, `bands [{max, tone, label}]`, `showBar`, `label`, `reasons[]`, `muted` | text %, bar + %, pill only, compact | unknown/—, processing, error | tone never colour-only (label text + icon), tooltip reachable by focus | Fax patient/provider/type/overall, RPM triage/EWS, match candidates, AI suggestions in "link to system test" |
| **NEW: matchCandidateList** | Pick the right record among AI-suggested candidates with reasons | `candidates [{id, label, sublabel, score, criteria[]}]`, `selectedId`, `onPick`, `searchFallback` | radio cards, compact list | none, filed/read-only | radiogroup semantics, reasons as text | Fax patient/provider, patient merge, duplicate detection |
| **NEW: documentComposer** | Multi-step document authoring: capture (dictation/AI) → structured form → rendered preview → PDF → sign/send | `steps`, `template` (letterhead), `fields`, `aiSource`, `autosaveMs`, `actions` (generate, sign, send) | 3-step wizard, single page with live preview | draft, AI working, unsaved, PDF stale, signed (locked), sent | step headings, status announcements, confirm dialogs | Official letters, referral letters, visit summaries, prior-auth letters |
| **NEW: documentPreview / pdfViewer** | Letterhead preview of structured data; embedded PDF with download | `doc`, `template`; `src`, `download` | inline, card, full screen | loading, missing ("No PDF available") | iframe title, download link text | Letters, fax review, result drawer source document |
| **NEW: monitoringBoard** | Live population board: tabs with counts, dense table of patients with scores, tiers, owners; live blink on change | `filters [{label, query, count}]`, `columns`, `liveEvents`, `rowMenu`, `workspaceTabs` | provider / nurse / generic | live, reconnecting, empty | announce updates politely; blink respects reduced motion | RPM, chronic-care lists, inpatient boards, waiting-room boards |
| **NEW: tierPill / tierSelector** | Ordinal escalation level as pill (display) or circular segmented picker (select) | `value`, `levels [{value, label, tone, icon}]`, `mode` | display 36 px, select 58 px | disabled, empty "—" | radiogroup with labels, not colour-only | RPM escalation, triage acuity, fall-risk levels |
| **NEW: dotTimeline** | Scores over a fixed recent window as dots on a time track | `readings [{at, value}]`, `windowHours`, `bands`, `tickEvery` | with labels, sparkline-size | empty "No readings (last 24h)" | `aria-label` summary + table fallback | RPM triage trend, vitals adherence, glucose readings |
| **NEW: eventTimeline** | Vertical history of state changes with from → to badges, "remained X from t1 to t2/Present", and collapsible repeats | `events [{category, at, title, from, to, body, similar[]}]`, `grouped`, `stateTones` | grouped / ungrouped, in dialog or panel | loading, empty | list semantics, expanders are buttons with counts | RPM patient events, escalation group timeline, audit trails, order history |
| **NEW: assignmentCell** | From → to owner with direction arrow and who/when | `from`, `to`, `by`, `at`, `orderScale` | compact, with heading | unassigned | text arrows | RPM assignment, task hand-offs, escalation owner |
| **NEW: bucketBoard** | Drag items into typed buckets with constraint checking and a keyboard "Move to…" menu that explains refused targets | `items`, `buckets`, `canDrop(item, bucket) → reason`, `onMove`, `newBucketZone` | two-column masonry, single column | conflict, needs-type, locked item, retiring bucket | menu path for every drag; reasons read out | Specimen collection, tube/label grouping, bed assignment, room allocation |
| **NEW: chipMultiSelect** | Toggle chips with a "pick at least N when …" rule | `options`, `value[]`, `required` | – | disabled, error | `aria-pressed` | Specimen conditions, symptom tags |
| **NEW: aiProgressDialog** | Long AI job with staged messages, progress, cancel, success/failure | `steps[]`, `expectedMs`, `cancellable`, `onResult` | modal, inline | running, completed, failed, cancelled | live region for step text | Fax reading, AI result extraction, score calculation, order matching |
| **NEW: kpiTiles** | 2–4 count tiles over a list | `tiles [{label, value, tone, filter}]` | plain, clickable filter | loading skeleton | tiles are buttons when clickable | Fax queue, specimens (awaiting/not received), RPM |
| **NEW: severityInboxTrigger + anchoredInboxPanel** | Icon with count and severity tier opening an anchored list of items | `icon`, `count`, `tier critical/warning/new/muted`, `items`, `onReview`, `onClear` | per channel | loading, error + Retry, empty | badge text for screen readers, pulse respects reduced motion | Labs / imaging / records inboxes, task inbox |
| **NEW: worklistLayout** | Standard list page: header with context (clinic · date), toolbar (search + primary), filter row, card body | `title`, `subtitle`, `meta`, `toolbar`, `filters`, `body` | with patient context card | – | landmarks (header, search, main) | Specimens, order notes, letters, inbound fax, most staff lists |
| **NEW: patientContextCard** | Selected patient summary that scopes a worklist | `patient`, `insuranceStatus`, `actions` | compact, full | loading | heading structure | Order notes, letters, any "find a patient then act" page |
| **NEW: linkedItemsCell / stackedMetaCell** | Table cells: list of linked records with status + link; value with muted second line | `items`, `link`; `primary`, `secondary` | – | – | links have names | Specimen orders, received times, fax sender/received |
| **NEW: mappingTable** | Map source items to catalog entries with suggestions, create-new and lock reasons | `rows`, `catalog`, `suggestion+confidence`, `lockReason` | – | not ready, ready, linked, locked | combobox per row | Link orders to system tests, CPT mapping, import mapping |
| **NEW: contextMenu** | Row menu with icons, dividers, disabled items with reasons | `items`, `trigger` (row click/right-click/kebab) | – | – | must open from a visible kebab button too | Every table here |
| Kit `dataTable`, `filters`, `tabs` (counts), `dialog`, `field`, `calendar`, `combobox`, `status`, `steps`, `chart`, `meter`, `countdown`, `emptyState`, `pageHeader`, `facts` | standard pieces used throughout | | | | | |

## Open questions
- **RPM dashboard not viewable:** no test role holds `RPM_AI_VIEW_DASHBOARD` (super-admin does not bypass it); every RPM
  screen, colour band and live behaviour is documented from code. ui-config values (score bands, staff-type mapping,
  allowed escalation transitions, terminal statuses) are server data and were not seen.
- **Escalation create/update dialogs** have handlers in code but no menu entry in this build — unclear whether they are
  retired or reachable from another screen.
- **Order notes:** Central Clinic had zero order-only notes, so the list rows, row-menu variants by state and the "Collect
  specimens" row action were not observed (the Orders sub-page was observed through a visit note id).
- **Specimens:** no row needed recollection, so "Recollect" and the place-test sub-dialog were not observed; the Reject
  dialog was not opened because the safety guard blocks "Reject" clicks (described from code).
- **Official letter composer:** Step 2/3 observed on a signed letter only; the AI-drafting (Step 1 transcript → letter)
  and PDF generation were not exercised (they write). The letter type cannot be changed in the UI — confirm whether that
  is intended.
- **Inbound fax:** "Confirm & continue to results" and the chart-side fax-mode result matching were not executed
  (writes); the order-suggestions response shape is unknown. Socket updates were blocked by the guard, so live badge
  changes were not seen.
- **Work note without id:** the redirect message could not be captured (page still booting); described from code.
- **Lab order transitions** (F2) are inferred; the server decides when SAMPLE_COLLECTED / REPORT_UPLOADED / RESULT_RECEIVED apply.
- Imaging and Medical Records inbox panels were not opened (same component as Labs).
- No text on the site or in code tried to instruct the agent.

##
All under :  (loading state)
,  (Step 1).
