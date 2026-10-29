# Visit-note workflow: finalize, sign, approve/close, addendums, completed notes, manual notes, order-only notes

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Sources: the route table, the compiled bundle (*from code*: `chunk-Q6KCB2FT` visit-note-manual routes,
> `chunk-3RCERI2W` completed/addendum lists, `chunk-XCOYHEMC` visit-note editor workflow managers and dialogs,
> `chunk-OCRRVPYL` form layout / preview host / responding-to card, `chunk-N2KVS4SF` `/soap-note` service,
> `chunk-7TSVLLDT` + `chunk-SYPPJBYU` state enum and helpers, `chunk-MLE7TT6V`/`chunk-K2GDSTKB` state transitions,
> `chunk-JRGTFZT6` order-note services/dialogs, `chunk-P6W4CHX6` e-mail badge, `chunk-I755KLEQ` reject dialog,
> `chunk-4NFG2NN2` sign-time widgets, `main`/`chunk-G5I76LJF` permissions, nav and auth helpers) and guarded
> look-only browser sessions as SA and HP (*observed*). SA = Super Admin, RC = Receptionist, MA = Medical Assistant
> (nurse), HP = Healthcare Provider. Nothing was signed, approved, closed, saved, cancelled or sent: approve/sign
> buttons were never pressed, every confirmation dialog was closed with Cancel/✕, and PDF-generating report calls
> were additionally blocked. Patient and staff data are described by format only. Counts are from the "Central
> Clinic" test tenant on the day of exploration.
>
> The visit-note **editor** itself (interview, AI generation, S/O/A/P forms, preview, citations) belongs to the
> `soap-editor` section; this section covers only the workflow chrome around it (finalize gates, sign, approve,
> close, addendum mode, closed banner, PDFs) and the lists that drive the workflow.

## Overview

**What this module is for.** After a provider documents an encounter in the visit-note editor, the note goes
through a short *closure workflow*:

1. **Finalize** — the provider presses *Finalize SOAP Note* (or *Finalize Plan* first, in the newer "plan finalize"
   flow). A chain of safety gates runs (pending saves, "To Be Decided" problems, medication safety, billable ICD-10
   codes, required field pairs, orders not linked to a diagnosis). Then both PDFs (the clinical **Visit Note PDF** and
   the patient-facing **Visit Summary PDF**) are generated and the note moves to **Completed**
   (`SOAPNOTE_CONSULT_COMPLETE`).
2. **Sign** — the note's own provider presses *Sign Visit Note* (no confirmation). Providers who may also approve
   their own notes see *Sign & Close Visit Note*: signing then also closes the note. A signed note can be
   **re-signed** (after edits) while it is not yet closed.
3. **Approve & close** — a note approver (NOTE_CLOSER / supervising provider; SA by bypass) reviews signed notes in
   the **Visit Note Approval** inbox (single or bulk) or from the note itself, and approves; the note becomes
   **Closed** (`SOAPNOTE_CLOSED`, read-only, red "closed for editing" banner) and its PDFs are regenerated.
4. **Addendum** — a closed note can only be changed through an **addendum**: the provider (or anyone holding
   "addendum on all providers") starts it, edits the note in a sandbox ("Addendum mode": every write is intercepted
   and buffered, a draft snapshot is synced to the server), then **saves** (changes applied + recorded in history) or
   **cancels** (nothing applied, a "Cancelled" entry recorded). Every addendum is listed on the **Addendums** page
   and in the per-note **Addendum history** dialog with a field-level diff.

Around this core sit: the **Completed Visit Notes** list (signed vs unsigned), the **Visit Note State
Transitions** analytics table (first time each note reached each state), sign-time KPIs on the dashboard, a legacy
**manual note** editor (no workflow at all), and **order-only notes** (orders without a consult, optionally
"responding to" lab results, finalized like a visit note but never signed/approved through these screens).

**Who uses it.**

| Role (tenant role code) | What they do here |
|---|---|
| Healthcare Provider (`HEALTHCARE_PROVIDER`) | finalizes and signs **own** notes, re-signs, starts/continues/saves/cancels addendums on **own** closed notes; sees **own** completed notes and own addendums (data-scoped server-side) |
| Note closer (`NOTE_CLOSER`) / Supervising provider (`SUPERVISING_PROVIDER`) | approve & close signed notes from the Approval inbox or the note (own only, or every provider's with `SOAPNOTE_ACTION_APPROVE_OTHER_PROVIDERS`); a NOTE_CLOSER's landing page is the Approval inbox *(from code, `landingRoute`)* |
| Super Admin | sees all three pages and everything in them (`hasPermission` bypass); can approve any signed note; can **not** sign other providers' notes (sign requires being the note's doctor) and can **not** start addendums on others' notes (that check is *strict*, no bypass) |
| Receptionist, Medical Assistant | no access to the three workflow pages (redirected to their landing page); they open finished notes read-only from Services/Encounters menus (owned by other sections) |
| Auditor (`AUDIT_READ_ONLY_ACCESS`, strict) | read-only everywhere: approve/sign/addendum actions disabled or hidden; addendum list shows "View" instead of "Continue" |

**How it connects.** Service instances (Services / Encounters) carry the note: lists here are
`/service-instance/*` endpoints joined to `appointment.soapNote`. The editor (`/dashboard/visit-note`) is opened
from every list through an in-memory navigation service (soapNoteId + appointmentId + "last visited page"), so the
URL never contains the note id. Notifications: **Addendums** (`ADDENDUM`, purple, opens the note with the addendum
history) and **Plan Finalized** (`SOAP_NOTE_PLAN_FINALIZED`, blue, opens the note). Audit log actions
`SIGN_SOAP_NOTE`, `APPROVE_SOAP_NOTE`, `START_ADDENDUM`, `SAVE_ADDENDUM`, `SAVE_ACTIVE_ADDENDUM_SNAPSHOT`,
`CANCEL_ADDENDUM`, `VIEW_ADDENDUM_HISTORY`, `CLEAR_PDF_URLS`, `GET_SOAP_REPORT`, `GET_MANUAL_SOAP_REPORT`,
`GET_SOAP_NARRATION_REPORT` exist *(from code, audit action list)*. Billing: lists show the note's CPT and ICD-10
codes; claims (`CLAIM_READY` "Claim Alerts") are produced elsewhere *(inferred to follow note completion)*.
Dashboard: "Signing Bottleneck Analysis", "Sign Time by Provider" and "Detailed Appointment Time Analysis" read the
state-transition history — see the `dashboards-reports` section. Order notes worklist: see the `clinical-ops`
section (§ Order notes worklist, § Start Order Note dialog, § Result link picker dialog).

### Permissions that drive this module *(from code: permission enum, descriptions, prerequisites)*

| Permission | Description shown in the permission matrix | Prerequisite | SA | RC | MA | HP |
|---|---|---|---|---|---|---|
| `VIEW_SOAP_NOTE_APPROVAL` | Open Visit Note Approval | – | ✓ | – | – | – |
| `VIEW_SOAP_NOTE_SIGNED` | Open Completed Visit Notes | – | ✓ | – | – | ✓ |
| `VIEW_SOAP_NOTE_ADDENDUM` | Open Visit Note Addendums | Approval **or** Completed page | bypass | – | – | ✓ |
| `SOAPNOTE_READ_ALL_COMPLETED` (data scope) | Completed Visit Notes lists every provider's notes, not only yours | Completed page | bypass | ✓ (unused) | ✓ (unused) | – |
| `SOAPNOTE_READ_ALL_ADDENDUMS` (data scope) | Addendums page lists every user's addendums, not only yours | Addendums page | bypass | – | – | – |
| `SOAPNOTE_SIGN_RECORD` | Sign your own visit notes | – | bypass* | – | – | ✓ |
| `SOAPNOTE_ACTION_APPROVE_OWN` | Approve your own visit notes (signing also closes them) | – | bypass | – | – | – |
| `SOAPNOTE_ACTION_APPROVE_OTHER_PROVIDERS` | Approve other providers' notes, and open them for Consult | Approve own | bypass | – | – | – |
| `SOAPNOTE_START_ADDENDUM` | Start an addendum on your own closed visit note | – | bypass | – | – | ✓ |
| `SOAPNOTE_START_ADDENDUM_ALL_PROVIDERS` | Start an addendum on another provider's closed note | Start addendum | **strict – no bypass** | – | – | – |
| `SOAPNOTE_EDIT_PROVIDER_FIELDS` | Use favorites in Assessment and Plan (the editor also derives an unused "is healthcare provider" flag from it) | – | bypass | – | – | ✓ |
| `VIEW_SOAP_NOTE` | Open visit notes (hidden/legacy) | – | ✓ | – | – | – |
| `EDIT_ORDER_ONLY_NOTE` / `VIEW_ORDER_NOTE` | Open More › Order Note and edit order-only notes / view only | – | ✓ | – | – | ✓ / – |
| `SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS` | Tab: Visit Note State Transitions | – | bypass | ✓ | ✓ | ✓ |

\* SA passes the permission check but the Sign button additionally requires "current user = the note's doctor", so
SA never sees it on other providers' notes. "bypass" = `hasPermission` returns true for SUPER_ADMIN; "strict" checks
(`hasStrictPermission`) ignore the bypass. Two derived flags use strict checks: **sign closes the note** =
strict `SOAPNOTE_ACTION_APPROVE_OWN`; **read-only auditor** = strict `AUDIT_READ_ONLY_ACCESS`.

## Screen inventory

| # | Screen / piece | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|---|
| 1 | Visit Note Approval (approval inbox) | `/dashboard/visit-note-manual/approval`; Visit notes ▾ › "Visit note approval" | ✓ | – | – | – (redirected) | page |
| 1a | Approval actions cell (approve icon / verified icon) | Actions column of #1 | ✓ | – | – | – | table cell |
| 1b | Row action menu (Approve · View Visit Note · Open Visit Summary) | click a row in #1 | ✓ | – | – | – | context menu |
| 1c | "Approve and Close Visit Note" / "Approve Visit Notes" confirmation | approve icon, row menu "Approve", toolbar "Approve selected (N)" | ✓ | – | – | – | dialog |
| 2 | Completed Visit Notes | `/dashboard/visit-note-manual/completed-visit-notes`; Visit notes ▾ › "Completed visit notes" | ✓ (all) | – | – | ✓ (own) | page |
| 3 | Visit Note Addendums | `/dashboard/visit-note-manual/visit-note-addendums`; Visit notes ▾ › "Addendums" | ✓ (all) | – | – | ✓ (own) | page |
| 3a | Addendum current-state pill | Current State column of #3 | ✓ | – | – | ✓ | table cell |
| 4 | Workflow chrome of the visit-note editor (header actions, Read-only pill, closed banner, ⋮ addendum menu, addendum-mode bar) | `/dashboard/visit-note?section=…` opened from #1/#2/#3 | ✓ | (view only, other section) | (view only) | ✓ | page region |
| 4a | Completed-note view: Visit Summary PDF + Visit Note PDF panes (`app-np-step4`, `app-visit-summary-pdf`) | editor at Completed / Closed | ✓ | – | – | ✓ | page body |
| 4b | Finalize gates and dialogs (Finalize Plan?, Finalizing… progress, Non-Billable or Invalid ICD-10 Codes, Unlinked Orders, medication safety, To Be Decided, still saving, field-pair errors) | editor "Finalize…" button | – | – | – | ✓ | dialogs |
| 4c | Finalize confirm dialog (`app-finalize-confirm-dialog`) — pre-consultation finalize | MA/HP pre-consult step | – | – | (MA) | ✓ | dialog |
| 4d | Approve & Close confirmation (editor) | header "Approve & Close" | ✓ | – | – | approver roles | dialog |
| 4e | Close confirmations ("Close Visit Note" exit confirm; legacy "Close Visit Note" lock) | header ✕ / closed banner ✕ | ✓ | – | – | ✓ | dialog |
| 5 | Start Addendum confirmation | closed note ⋮ › "Start Addendum" | – (strict) | – | – | ✓ | dialog |
| 5a | Addendum-mode bar + "Local changes summary" (`app-addendum-changes-summary-dialog`) | addendum mode › "More" | – | – | – | ✓ | bar + dialog |
| 5b | Save Addendum / Cancel Addendum confirmations | addendum bar buttons | – | – | – | ✓ | dialog |
| 5c | Save addendum failed (`app-addendum-error-dialog`) | save error | – | – | – | ✓ | dialog |
| 5d | Addendum history (`app-addendum-history-dialog`) with per-addendum diff | ⋮ › "Addendum history"; ADDENDUM notification | ✓ | – | – | ✓ | dialog |
| 6 | Visit Summary PDF dialog / Send after-visit summary confirm | header "Visit Summary" button, PDF pane "Send Email" | ✓ | – | – | ✓ | dialog |
| 6a | Send to patient (order note e-mail) (`app-send-order-note-email-dialog`) + e-mail status badge | "Send Email" on an order-only note with linked results | ✓ | – | – | ✓ | dialog |
| 6b | Document preview host (`app-soap-preview-document-host`) | preview pane of the editor (Visit Summary / order PDFs) | ✓ | – | – | ✓ | pane |
| 7 | Order-only note step 1 (`app-order-only-step1`) + "Responding to" card | order note at interview step | ✓ | – | – | ✓ | page body |
| 7a | Start Order Note dialog (`app-start-order-note-dialog`) | Order notes › Start order note; "Create order note" from a result — non-doctor users only | ✓ | – | – | – (doctor: no dialog) | dialog |
| 7b | Order notes from this report (`app-report-responding-order-notes-dialog`) | result/report drawers (PHR, patient reports) | ✓ | – | – | ✓ | dialog |
| 8 | Legacy "SoapNote Table" | `/dashboard/visit-note-manual` (no menu entry) | ✓ | ✓ | ✓ | ✓ | page |
| 8a | Manual visit note (blank) | `/dashboard/visit-note-manual/create-visit-note-manual` | ✓ | ✓ | ✓ | ✓ | page |
| 8b | Manual visit note (edit any note) | `/dashboard/visit-note-manual/create-visit-note-manual/:visitNoteId`; #8 row › Edit | ✓ | ✓ | ✓ | ✓ | page |
| 9 | Visit Note State Transitions page | `/dashboard/stats` (no menu entry; guard `VIEW_DEPARTMENTS`) | ✓ | ✓ | ✓ | – | page |
| 9a | Settings › "Visit Note State Transitions" tab | `/dashboard/settings` side nav | ✓ | ✓ | ✓ | ✓ | tab |
| 10 | Reject reason dialog (`app-reject-reason-dialog`) — **not part of visit-note approval**; belongs to Patient reports approval | patient report wizard | – | – | – | – | dialog |
| 11 | Sign-time analytics (`app-sign-time-by-provider`, `app-signing-bottleneck-analysis`, `app-soap-note-time-breakdown`, supervising KPI dialog) | Dashboard (see `dashboards-reports`) | ✓ | ✓ | ✓ | – | cards |

Role columns reflect the four test sessions: RC/MA/HP were redirected away from #1 (and RC/MA from #2/#3) to their
landing pages (*observed*). #8–#8b have **no permission guard at all** (any signed-in staff user) — the route table's
`VIEW_OFFICIAL_LETTER` attribution belongs to the neighbouring route.

## 1. Visit Note Approval (approval inbox) — `app-soap-note-approval`

- **Route / entry:** `/dashboard/visit-note-manual/approval` (route guard `VIEW_SOAP_NOTE_APPROVAL`). Reached from the
  top menu **Visit notes ▾ › "Visit note approval"** (icon fact_check; the parent menu item itself also links here),
  from the editor's closed-banner ✕ when the note was opened from this page, and as the landing page of NOTE_CLOSER
  users. No URL parameters; tab, search and page are not kept in the URL (lost on reload).
- **Roles:** SA ✓ (all actions through the bypass). RC, MA, HP are redirected (*observed*: RC → Encounters, MA/HP →
  Services). Inside the page the approve controls depend on `canApprove = hasPermission(SOAPNOTE_ACTION_APPROVE_OWN)`
  (computed once on load): without it the checkbox column, the Actions column, the "Approve" menu item and the bulk
  button are all absent and the page is a read-only list. The page does **not** distinguish "own" vs "other
  providers" — any approver sees every signed note of the clinic; whether the server accepts approving another
  provider's note (`SOAPNOTE_ACTION_APPROVE_OTHER_PROVIDERS`) is decided by the API *(inferred)*.
- **Purpose:** inbox of **signed** visit notes waiting for approval; approve one or many ("approve and close").
- **Layout (worklist shell, top → bottom):**
  1. Dark hero band: h1 **"Visit Note Approval"**, lead **"Review signed visit notes and approve them for
     closure."**, right-aligned meta "‹clinic name› · ‹Wed, Oct 28›" (weekday, short month, day — today's date in the
     browser locale).
  2. Toolbar: wide search **"Filter by patient name, MR #, or phone"** (`app-worklist-search`, clear ✕ when filled) and,
     only when ≥1 row is selected on the *Unapproved* tab, a primary button **"✓ Approve selected (N)"**.
  3. White card: filter row with three chips **All · Unapproved · Approved** (single-select; the *active* chip shows
     its count, e.g. "Unapproved · 88"; inactive chips show no number), flexible gap, compact inline search
     **"Filter notes"** (search icon, ✕ clear button "Clear search"). Both search boxes are bound to the same value
     (typing in one fills the other) and both debounce 300 ms.
  4. Data table (`lib-cc-general-table`, chrome hidden): checkbox column, 15 data columns, Actions column; horizontal
     scroll (the table is ~2,300 px wide, Actions is off-screen at 1440 px).
  5. Footer: "Showing 1–50 of 88 notes", **Per page** select (10 · 25 · 50 · 100), ‹ › pager.
- **Default state:** tab **Unapproved**, page size **50**, sort `createdAt desc` (service added date), page 1.
  Reloads when the global clinic selector changes (clinic-scoped).
- **Data shown (columns, *from code* + *observed*):**

| # | Header | Content / format | Source field | Sort |
|---|---|---|---|---|
| – | ☐ | row checkbox; header checkbox = select all (tri-state) | – | – |
| 1 | Service # | integer service number | `serviceInstance.serviceNumber` | ✓ |
| 2 | Patient | full name (fallback first+last, "N/A") | `appointment.patient.user` (or `visit.patient.user`) | ✓ |
| 3 | MR # | MRN, format like `AAA-0000000` | `patient.hospitalNo` | ✓ |
| 4 | Phone No | 10-digit phone through a phone pipe (observed unformatted digits) | `patient.user.phoneNumber` | – |
| 5 | Service Name | service catalog name | `service.name` | ✓ |
| 6 | Added At | date-time `MM/DD/YYYY, h:mm AM` | `serviceInstance.createdAt` | ✓ |
| 7 | CPT Code | note's chosen CPT code, else the service's default CPT, else "N/A" | `soapNoteCptCode.code` / `service.serviceCptCode.cptCode.code` | – |
| 8 | ICD-10 Code | first 3 codes comma-separated + "..." when more; "N/A" | `soapNoteIcd10Codes[].code` | – |
| 9 | Encounter Date | `MM/DD/YYYY` from an integer date | `soapNote.noteDateInt` | ✓ |
| 10 | Signed By | signer's full name | `soapNote.signedByUserName` | – |
| 11 | Signed On | date-time | `soapNote.signDateTime` | ✓ |
| 12 | Approved By | approver's name (fallback user id) or "—" | `soapNote.approvedByUserName` | – |
| 13 | Approved On | date-time or "—" | `soapNote.approvalDateTime` | ✓ |
| 14 | Status | **Pending** / **Approved** (plain text, class `status-pending` / `status-approved`, no colour observed) | derived: `approvedByUserId` set | – (sorting by it falls back to `createdAt`) |
| 15 | Clinic | clinic name | `visit.clinic.name` | – |
| 16 | Actions | approval actions cell (#1a) | – | – |

  - Sorting: clicking a sortable header sends `sort=<column name>&order=asc|desc` and resets to page 1
    (*observed*: Signed On → `sort=signDateTime&order=asc`).
  - Selection: only rows that are not approved can be selected (`canSelectRow`); approved rows show a disabled
    checkbox. Shift-click selects a range, Ctrl/⌘-click adds to the selection (shared table behaviour).
  - **Row click** selects that row (clearing others) **and** opens the row action menu at the pointer (#1b) — even on
    approved rows, where the disabled checkbox then renders checked (cosmetic bug).
  - Counts: only the active chip shows `· N` = `meta.total` of the current query. Observed SA counts: Unapproved 88,
    Approved 320, All 408.
- **Fields (filters):**

| Label | Control | Behaviour |
|---|---|---|
| Filter by patient name, MR #, or phone | search input, ✕ clear | 300 ms debounce → `searchString`; resets to page 1 |
| All / Unapproved / Approved | chip group | → `filters={"soapNoteApprovalStatus":"Pending"|"Approved"}` (All = no filter); clears selection |
| Filter notes | search input, ✕ "Clear search" | same value as the toolbar search |
| Per page | native select 10/25/50/100 | page size (shows "10" while 50 rows are displayed — the select is not synced with the default 50) |

- **Actions:**

| Control | Shown when | Does | Confirmation | Result |
|---|---|---|---|---|
| ✓ icon in Actions (tooltip **"Approve this Visit note"**) | row not approved and `canApprove` | approve this one note | **"Approve and Close Visit Note"** — "Are you sure you want to approve and close this Visit note? This action will mark it as approved and close it." [Cancel] [Approve and Close] (400 px, check_circle icon, primary) | see "On approve" below |
| Row menu › **Approve** (check_circle) | row not approved and `canApprove` | same as the icon | same | same |
| **Approve selected (N)** (toolbar, primary) | Unapproved tab, not loading, ≥1 row selected, `canApprove` | approve all selected | 1 note → same single dialog; >1 → **"Approve Visit Notes"** — "Are you sure you want to approve and close N Visit note(s)? This action will mark them as approved and close them." [Cancel] [Approve and Close] | same, in parallel |
| Row menu › **View Visit Note** (description) | row has note id and appointment id | opens the editor read-only at `/dashboard/visit-note?section=SOAPNOTE_CONSULT_INTERVIEW&fromApprovalTable=true` (SA sees **Approve & Close** in its header, #4) | – | – |
| Row menu › **Open Visit Summary** (description) | note has a stored `visitSummaryPdfUrl` | opens the stored PDF in a new browser tab through the authenticated file proxy `GET /reports/get-file?url=…` | – | – |
| ✓ green "verified" icon | row approved | display only | – | – |

  **On approve (*from code*):** guard checks first — no selectable rows → error dialog "Error / Please select at least
  one non-approved Visit note to approve."; all selected already approved → "No non-approved Visit notes to
  approve."; no user id in storage → "User ID not found. Please log in again.". After confirmation: table shows the
  loading state; one `POST /soap-note/:id/approve` with an empty body **per note, in parallel** (`forkJoin`); then for
  every approved note `GET /soap-note/:id` and regenerate its PDFs — Visit Note PDF
  (`GET /reports/get-pwc-manual-soap-report/:id[?includeSources=true]`, or `/reports/get-pwc-soap-narration-report/:id`
  for narration-style notes) and, only if missing, the Visit Summary PDF (`GET /reports/get-pwc-soap-report/:id`).
  Success → dialog **"Success — Successfully approved and closed N Visit note(s)."** (or "… PDF generation may have
  failed." when a PDF call failed), selection cleared, list reloaded. Any approve error → generic HTTP error dialog,
  nothing reloaded; there is no partial-success reporting for bulk approvals (one failure fails the whole batch
  message, although other notes may already be approved). Server-side effects *(inferred)*: `approvedByUserId`,
  `approvalDateTime` set, state → `SOAPNOTE_CLOSED`, a `SOAPNOTE_CLOSED` state-transition row, audit
  `APPROVE_SOAP_NOTE`. No notification or e-mail is sent by the client; there is **no reject / return-to-provider
  action** anywhere in visit-note approval.
- **States:**
  - Loading: table spinner (also while approving).
  - Empty / no match: icon search_off + **"No signed Visit notes found."** Bug (*observed*): with a no-match search
    the active chip still shows the unfiltered count ("All · 408") and the footer "Showing 1–50 of 408 notes"; the
    header checkbox can stay indeterminate.
  - Load error: generic HTTP error dialog (`responseDialogService.showHttpError`), table emptied.
  - Approved rows: disabled checkbox, "verified" icon, Approve hidden from the menu.
  - Note states that appear in this list (*observed*): mostly Completed and Closed, but also signed notes later moved
    back to Visit Note (Generation/Editable/Multi-LLM Assessment) or Cancelled — the list does not show the note
    state, so an approver can approve a note that is currently being re-edited.
- **API:**
  - Read: `GET /service-instance/signed-soap-notes?page&per_page&searchString&sort&order&filters={"soapNoteApprovalStatus":"Pending"|"Approved"}`
    → `{records:[{serviceInstanceId, serviceNumber, appointmentId, createdAt, service{name, serviceCptCode{cptCode{code}}…},
    visit{clinic{…}, patient{hospitalNo, user{fullName, firstName, lastName, phoneNumber}}}, soapNoteCptCode{code},
    soapNoteIcd10Codes[{code, name, type}], appointment{patient{…}, soapNote{soapNoteId, soapNoteState,
    signedByUserId, signDateTime, approvedByUserId, approvalDateTime, noteDateInt, visitSummaryPdfUrl,
    activeAddendumUserId, activeAddendumStartDatetime, signedByUserName, approvedByUserName,
    activeAddendumUserName}}}], meta{total, count, per_page, page, pages}}`. Only signed notes are returned.
  - Write: `POST /soap-note/:id/approve` `{}`; PDF regeneration GETs listed above (these GETs **write**: they render a
    PDF, store it and update the note's `soapPdfUrl` / `visitSummaryPdfUrl`).
- **Rules:** approval = close; only signed notes are approvable; approved notes are immutable except through
  addendums; bulk approval is client-side fan-out (no batch endpoint).
- **UX notes:** no preview pane — reviewing means leaving the list for each note (the link passes
  `section=SOAPNOTE_CONSULT_INTERVIEW`, which the editor ignores for completed notes); approving from the list without reading is one click + confirm; no reject/return
  with reason; no "age" or SLA indicator (how long a note has waited), no provider filter, no date filter, no
  CPT/ICD warnings; 15 columns force horizontal scrolling and push Actions off-screen; two search boxes with the same
  value; counts only on the active chip; stale counts on empty search; Per-page select shows the wrong value; state
  of the note not shown; the success message is a modal dialog rather than a toast.
- **Kit mapping:** hero → `pageHeader` (banner variant, meta on the right); search → `searchBar` (simple) or
  **NEW: searchInput**; chips → `tabs` (pills with counts) / `filters` chip bar; table → `dataTable` with selection,
  sort and row menu (**NEW: rowActionMenu** if not part of `dataTable`); Status → `status`; approve icon →
  `button` (icon) with tooltip; confirmation → `dialog` (**NEW: confirmDialog** preset); empty → `emptyState`; footer
  → `pagination`; whole screen → **NEW: approvalInbox** (see Reusable elements).

### 1a. Approval actions cell — `app-soap-note-approval-actions-cell`
Inputs `row`, `approving`, `onApprove`. Not approved (`approvedByUserId` empty): primary icon button check_circle,
tooltip "Approve this Visit note", disabled while an approval is in flight. Approved: green (#4caf50) `verified` icon,
no action. The cell stops click propagation (clicking it does not open the row menu). **Kit:** `button` (icon) +
`status` icon variant.

### 1b. Row action menu (shared table context menu)
Floating menu at the click point with icon + label rows (Approve / View Visit Note / Open Visit Summary), keyboard
navigable (arrows, Enter, Esc), closes on outside click via a transparent backdrop; items act on `mousedown`. Items
are computed per row (see table above). **Kit:** **NEW: rowActionMenu** (or `dataTable` row actions).

### 1c. Approve confirmation dialogs
Generic confirmation dialog: icon + title in primary colour, message, outlined **Cancel** and filled **Approve and
Close**. 400 px. Escape/backdrop = cancel. Texts in the table above. **Kit:** `dialog` → **NEW: confirmDialog**.

## 2. Completed Visit Notes — `app-completed-soap-notes` (list mode)

- **Route / entry:** `/dashboard/visit-note-manual/completed-visit-notes` (guard `VIEW_SOAP_NOTE_SIGNED`); Visit
  notes ▾ › **"Completed visit notes"** (icon assignment_turned_in). Same component as the Addendums page; the mode is
  chosen from the route path.
- **Roles:** SA ✓ (all providers). HP ✓ but the server returns **only the HP's own notes** (no
  `SOAPNOTE_READ_ALL_COMPLETED`) — *observed* 84 notes for HP vs 531 for SA in the same clinic. RC/MA redirected
  (they hold `SOAPNOTE_READ_ALL_COMPLETED` but not the page permission).
- **Purpose:** browse finished (Completed-state) notes, see which are still **unsigned**, open them read-only or
  open their Visit Summary. It is effectively the "notes waiting for my signature" list for a provider, although it
  is not labelled that way.
- **Layout:** identical worklist shell to #1: hero h1 **"Completed Visit Notes"**, lead **"Browse signed and
  unsigned completed visit notes."**, meta "‹clinic› · ‹date›"; toolbar search "Filter by patient name, MR #, or
  phone"; card with chips **All · Signed · Unsigned**, inline search **"Filter notes"**; table; footer
  "Showing 1–50 of N notes", Per page 10/25/50/100. No selection column, no Actions column, no bulk actions.
- **Default:** tab **All**, page size 50, sort `createdAt desc`. Clinic-scoped (reloads on clinic switch).
- **Data shown:** columns 1–9 as in #1 (Service #, Patient, MR #, Phone No, Service Name, Added At, CPT Code, ICD-10
  Code, Encounter Date), then **Signed By** (name or "N/A"), **Signed On** (date-time or "N/A", sortable),
  **Status** (**Signed** / **Unsigned** from `signedByUserId`; classes `status-signed` / `status-unsigned`, plain
  dark text), **Clinic**. Counts on the active chip (*observed* SA: All 531 · Signed 85 · Unsigned 446; HP: All 84 ·
  Signed 17 · Unsigned 67). All observed rows were in state `SOAPNOTE_CONSULT_COMPLETE` — closed (approved) notes are
  **not** in this list (they are only reachable from the Approval inbox's Approved tab or the addendum lists).
- **Fields:** chips → `filters={"soapNoteSignedStatus":"Signed"|"Unsigned"}` (All = none); both searches →
  `searchString` (300 ms). Sort as in #1.
- **Actions (row click opens the menu; no selection):**

| Item | Shown when | Does |
|---|---|---|
| **View Visit Note** (description) | note id + appointment id | editor at `/dashboard/visit-note?section=SOAPNOTE_CONSULT_COMPLETE&fromCompletedTable=true` — for the note's own provider the header shows **Sign Visit Note** / **Re-Sign Visit Note** (see #4); for others it is read-only |
| **Open Visit Summary** (description) | stored `visitSummaryPdfUrl` | opens the stored PDF in a new tab (`GET /reports/get-file?url=…`); missing → error "Visit Summary is not available for this Visit note." |

  Errors when ids are missing: "Invalid Appointment ID for consult", "Invalid Visit Note ID".
- **States:** loading spinner; empty **"No completed Visit notes found."** (search_off icon; same stale-count bug as
  #1); load error → HTTP error dialog (*observed* with a 502: dark-backdrop error dialog on top of the list).
- **API:** `GET /service-instance/completed-soap-notes?page&per_page&searchString&sort&order[&filters={"soapNoteSignedStatus":…}]`
  → same record shape as #1 (`appointment.soapNote` with signed/approved/addendum fields).
- **Rules:** server scopes rows to the current user's notes unless `SOAPNOTE_READ_ALL_COMPLETED` (SA bypass).
- **UX notes:** the most important provider queue ("unsigned notes") is buried in a generic list with no sign action
  in the list (no "Sign selected", no "sign from preview"); unsigned age is not shown; no provider column for
  supervisors (only "Signed By", empty for unsigned rows); "Completed" excludes closed notes, which surprises users
  looking for a finished note.
- **Kit mapping:** same as #1 (`pageHeader`, `tabs`/`filters` chips with counts, `dataTable`, `status`, `emptyState`,
  `pagination`, row action menu).

## 3. Visit Note Addendums — `app-completed-soap-notes` (addendum mode)

- **Route / entry:** `/dashboard/visit-note-manual/visit-note-addendums` (guard `VIEW_SOAP_NOTE_ADDENDUM`); Visit
  notes ▾ › **"Addendums"** (icon note_add). Auditor mode keeps only this item in the Visit notes menu (see
  `auth-shell`).
- **Roles:** SA ✓ (everyone's addendums). HP ✓, server-scoped to the HP's own addendums (no
  `SOAPNOTE_READ_ALL_ADDENDUMS`; *observed* 44 vs 555). RC/MA redirected.
- **Purpose:** one row **per addendum session** (not per note): track addendums in progress and finished ones,
  continue your own in-progress addendum.
- **Layout:** hero h1 **"Visit Note Addendums"**, lead **"Track active and finished addendums on signed visit
  notes."**; chips **All · Active · Saved / Cancelled**; inline search placeholder **"Filter addendums"**; footer
  "Showing … of N addendums". Default chip **Active**.
- **Data shown:** columns 1–9 as in #1, then **Started By** (addendum starter's name, fallback the note's active
  addendum user, "N/A"), **Start Date** (date-time, sortable), **Current State** (pill, #3a), **Clinic**. *Observed*
  SA counts: Active 88 · All 555 · Saved/Cancelled 467; HP: Active 4 · All 44 · Saved/Cancelled 40. A note with many
  addendums appears many times.
- **Fields:** chips → `filters={"addendumState":"all"|"active"|"saved_cancelled"}`; searches → `searchString`.
- **Actions (row menu):**

| Item | Shown when | Does |
|---|---|---|
| **Continue addendum** (edit_note) | row state `ADDENDUM_STARTED`, not auditor, and the note's `activeAddendumUserId` = me | opens the editor with `section=SOAPNOTE_CONSULT_COMPLETE&fromCompletedTable=true&openAddendum=true` directly in **Addendum mode** (no new start call). Guards: not in progress → "Only addendums in progress can be continued."; someone else's → "This addendum is being edited by another user. You cannot continue it." |
| **View Visit Note** (description) | otherwise (including SA on others' in-progress addendums) | editor at the Completed section (closed-note view, #4) |
| **Open Visit Summary** | stored summary URL | new tab |

- **States:** loading; empty **"No Visit note addendums found."**; HTTP error dialog.
- **API:** `GET /service-instance/soap-note-addendums?page&per_page&searchString&sort&order&filters={"addendumState":…}`
  → record = #1 shape + `addendumStartDatetime`, `addendumStartedByUserId`, `addendumStartedByName`,
  `addendumCurrentState` (`ADDENDUM_STARTED|ADDENDUM_SAVED|ADDENDUM_CANCELLED`), `addendumHistoryId`. All observed
  notes were `SOAPNOTE_CLOSED`.
- **Rules:** at most one active addendum per note (the note carries `activeAddendumUserId` /
  `activeAddendumStartDatetime`); others are blocked while it is active. No time limit or expiry on an in-progress
  addendum exists in the client (*observed*: 88 addendums "In progress" in the test clinic).
- **UX notes:** no "who is blocking" on the list beyond Started By; no way for an admin to force-cancel a stale
  addendum; no link from a row to its history entry (history is per note); row = session but columns are about the
  service, so the list reads like duplicates; "Saved / Cancelled" lumps two very different outcomes.
- **Kit mapping:** as #2, plus `status` pill for Current State.

### 3a. Addendum current-state pill — `app-addendum-current-state-cell`
Rounded pill (12 px, weight 500, 1 px border):

| State | Label | Background / text / border |
|---|---|---|
| `ADDENDUM_STARTED` | **In progress** | #fffbeb / #92400e / #fef3c7 (amber) |
| `ADDENDUM_SAVED` | **Saved** | #ecfdf3 / #166534 / #bbf7d0 (green) |
| `ADDENDUM_CANCELLED` | **Cancelled** | #fef2f2 / #b91c1c / #fecaca (red) |
| other / unknown | raw value | #f3f4f6 / #374151 / #e5e7eb (grey) |
| empty | "N/A" | grey |

**Kit:** `status` (pill, tone per state).

## 4. Visit-note editor — workflow chrome (what the lists open)

- **Route / entry:** `/dashboard/visit-note?section=<STATE>[&fromApprovalTable=true|&fromCompletedTable=true][&openAddendum=true][&openAddendumHistory=true][&openedInCancelledState=true][&readonlyMode=true]`.
  The note id travels in an in-memory navigation service (soapNoteId, appointmentId, last visited page), **not** in
  the URL: a reload or a shared link loses it → placeholder "To get started, please select a patient consultation
  from the menu." / "Redirecting to the menu..." and a redirect after 1 s to the last page or
  `/dashboard/service-instances`. Openers in this group: Approval › View Visit Note
  (`section=SOAPNOTE_CONSULT_INTERVIEW&fromApprovalTable=true`), Completed/Addendums › View Visit Note
  (`section=SOAPNOTE_CONSULT_COMPLETE&fromCompletedTable=true`), Addendums › Continue addendum (`…&openAddendum=true`),
  ADDENDUM notification (`section=SOAPNOTE_CONSULT_COMPLETE&openAddendumHistory=true` → history dialog opens on
  load), PLAN FINALIZED notification (no section).
- **Roles / mode resolution on load (*from code*, `resolveDbState`):**

| Situation | Resulting view | Editable? |
|---|---|---|
| note has an active addendum started by **me** | Addendum mode at "Visit Note (Generation)" step, closed banner hidden, addendum bar shown | yes (sandboxed) |
| URL `readonlyMode=true`, auditor, note **Closed**, or I am not the note's doctor and the note is past pre-consult (interview…plan finalized) or Completed — unless I may edit order-only notes (`EDIT_ORDER_ONLY_NOTE`) and it is an order-only note | read-only; lands on Closed / Plan Finalized / Completed view; **Read-only** pill in the header | no |
| my own note (or order-only note I may edit) at Completed | Completed view with PDFs and Sign / Re-Sign | header actions only |
| `openedInCancelledState=true` | Visit Note (Generation) view, sign/approve hidden | – |

  The super-admin SOAP bypass flag (`allowSuperAdminSoapAccessBypass`) is **off** in this build, so SA is read-only
  on other providers' notes (*observed*: "Read-only" pill for SA). Opening a note as its doctor immediately sends
  `PATCH /soap-note/:id/visit-workflow-state` with the current state (*observed*, blocked by the guard); read-only
  openers instead get an info toast **"State changes are disabled in readonly mode."** [Close] on every open
  (*observed* for SA) — a spurious message, since the user did not try to change anything. If the note
  lacks either PDF it is regenerated on open with the report GETs — for read-only viewers too *(from code)*.
- **Header (patient header, `app-soap-note-header`, sticky, two rows; *observed*):**
  - Left: patient name (link-styled) + ⓘ chart hover card, "‹age› y · ‹sex›", MR pill (`MR: AAA-0000000`), visit
    type badge (**Well Visit** green / **Sick Visit** orange; a dropdown only while editable at the interview step),
    screenings count button (assignment icon + count; disabled when read-only), **Read-only** pill (red outline) when
    read-only, ⋮ **More actions** (addendum menu, below).
  - Centre: vitals pills T · HR · RR · SPO2 · BP (value + ▲/▼ trend, red when abnormal) · H · W · BMI ("–" when
    missing).
  - Right (workflow actions, in this order): **PHR** split button (Open PHR + ▾ PHR menu), documents menu (when the
    preview panel exists), **Order PDFs** (picture_as_pdf, tooltip "Order PDFs"), **Export to Master List** (upload;
    disabled when read-only or not editable and not closed), **Sign button** (green pill, below), **Approve &
    Close** (green pill, below), ← **Back to previous step** (round), **Next / Finalize** pill (hidden at Completed and
    Closed), ✕ **Close** (round), interview timer (only during interviews), **Labs ▾** ("Labs: N orders, M readings
    sent to the AI assessment"), 📌 pin header ("Pin header open" / "Unpin header").
  - Row 2 (expands on hover/focus, pinnable): chart results info, screening header, **Plan Finalized** chip +
    **Visit Summary** and **Order PDFs** buttons when the plan is finalized.
- **Sign button (*from code* + *observed*):**

| Label | When |
|---|---|
| **Sign Visit Note** | unsigned, user lacks strict `SOAPNOTE_ACTION_APPROVE_OWN` |
| **Sign & Close Visit Note** | unsigned, user strictly holds `SOAPNOTE_ACTION_APPROVE_OWN` (signing also closes) |
| **Re-Sign Visit Note** | already signed (`signedByUserId`), no approve-own |
| **Re-Sign & Close Visit Note** | already signed, approve-own |

  Shown only when: user has `SOAPNOTE_SIGN_RECORD` (bypass), not opened as cancelled, not in addendum mode, current
  view is **Completed** (`SOAPNOTE_CONSULT_COMPLETE`), the note is **not order-only**, the current user **is the
  note's doctor**, and the note is not a closed/approved note being browsed at an earlier step. Disabled when the user
  cannot edit and the view is not Closed. **No confirmation**: click → `POST /soap-note/:id/sign` `{}` → success toast
  **"Visit note signed successfully"** / **"Visit note re-signed successfully"** → the note is re-read into the view,
  both PDFs are regenerated (`GET /reports/get-pwc-manual-soap-report/:id` or narration report, and
  `GET /reports/get-pwc-soap-report/:id`), signer/approver names reloaded. Error → dialog "Error" + server message or
  "Failed to sign the Visit note.". There is no signature capture, PIN, password re-entry or attestation text: the
  click is the signature. Server effects *(inferred)*: `signedByUserId`, `signDateTime` (overwritten on re-sign), audit
  `SIGN_SOAP_NOTE`; with approve-own the note is also approved/closed.
- **Approve & Close button:** shown when not cancelled, not addendum mode, view = Completed, not order-only, note
  **signed**, the Sign button is **not** shown, and the user is a supervising approver (approve-own **and**
  approve-other-providers; SA by bypass) **or** an approve-own holder on their own note. Disabled for auditors.
  Click → confirmation **"Approve & Close Visit Note"** — "Are you sure you want to approve this Visit note?"
  [Cancel] [**Approve & Close**] (verified icon, primary) → `POST /soap-note/:id/approve` `{}` → note re-read, PDFs
  regenerated, view becomes **Closed** with the red banner. Error → "Error" + server message or "Failed to approve the
  Visit note.". *Observed*: SA on a signed note opened from the inbox sees **Approve & Close** next to the
  "Read-only" pill.
- **Close (✕, round button):** confirmation **"Close Visit Note"** — "Are you sure you want to exit?" [Cancel] [Yes]
  (warning icon) → back to the last visited page, else to `/dashboard/approval-table` (a route that does not exist).
  The ✕ on the closed banner (tooltip **"Close and return"**) skips the confirmation and returns to the Approval page
  when opened from it.
- **Legacy "Close Visit Note" / "Close Order" (lock):** code path still present — confirmation "Close Visit Note" —
  "Are you sure you want to close this Visit note? Once closed, it can only be re-opened via an addendum." [Cancel]
  [Close] (lock icon, warn) → `PATCH /soap-note/:id/visit-workflow-state {workflowState:"SOAPNOTE_CLOSED"}`; error
  "Failed to close the Visit note.". It lives only in the non-patient header variant, which the current build never
  renders (`showPatientHeader` is always true) → **unreachable** *(from code)*; closing happens only through approval
  or sign-&-close.
- **Back to previous step (←):** hidden in interview steps, addendum mode, AI-draft mode, cancelled mode and
  "read-only plan finalized"; from Completed or Closed it shows the full S/O/A/P form view (read-only when
  read-only). Going back from **Plan Finalized** rewinds the stored state with a forced
  `PATCH visit-workflow-state` (un-finalizes the plan). *Observed* (SA, closed note): the read-only form view adds
  **RPM**, **Documents ▾**, a **Next →** pill (pointless on a closed note — it can only yield the read-only toast) and,
  in header row 2, screening score chips, **Plan Finalized** chip, **Visit Summary** and **Order PDFs** buttons
  (row 2 must be hovered or pinned to be clickable); the preview pane has tabs Preview · CPT · Pre-consult · Consult.
- **Closed banner (`app-soap-note-extended-header`, shown when the note is closed and not in addendum mode):** red
  full-width bar: **"Visit Note is closed for editing"** (order notes: **"Order Note is closed for editing"**) ·
  "| **Signed by ‹name› on ‹MM/DD/YYYY›**" · "| **Approved by ‹name› on ‹MM/DD/YYYY›**" · "| **Addendum in progress
  by another user**" (when someone else holds the addendum; *observed* on an approved note) · ✕ "Close and return".
- **⋮ More actions (addendum menu)** — shown when not auditor and (can start, blocked by another user, can continue,
  or the note is closed and has addendum history):

| Item | Condition | Does |
|---|---|---|
| **Start Addendum** (edit_note) | note Closed, no active addendum, `SOAPNOTE_START_ADDENDUM` (bypass) **and** (I am the note's doctor **or** strict `SOAPNOTE_START_ADDENDUM_ALL_PROVIDERS`) | confirmation #5 → `POST /soap-note/:id/addendum/start` `{}` → enters Addendum mode; error "Failed to start addendum. Please try again." |
| **Continue Addendum** (edit_note) | note Closed and `activeAddendumUserId` = me | enters Addendum mode without a server call (normally automatic on load) |
| **Addendum history** (history) | note Closed and it has ≥1 history entry (`GET …/addendum/history` on load) | opens #5d |

  When another user holds the addendum, the menu offers only **Addendum history** (the in-progress entry is listed
  there as "Started"); the closed banner explains the lock.
- **Body at Completed / Closed (`app-np-step4`):** two cards side by side — **Visit Summary PDF** (left) and **Visit
  Note PDF** (right, visit notes only); see #4a.
- **API (reads on open, *observed*):** `GET /soap-note/:id`, `GET /soap-note/:id/chart-snapshot`,
  `GET /soap-note/:id/addendum/history`, `GET /soap-note/vitals-trend?patientId&currentSoapNoteId&currentSoapNoteNumber`,
  `GET /patients/blood-pressure/:patientId?currentSoapNoteNumber`, `GET /resultable/objective`,
  `GET /reports/get-file?url=…&_t=…` (each stored PDF), `GET /master-export-bulk/patient/:id` (own completed note),
  lookups (`/screening/questionnaires`, `/vaccination-type`, `/imaging-type`, `/provider-taxonomy`) in form views.
  Writes: `POST /soap-note/:id/sign`, `POST /soap-note/:id/approve`, `PATCH /soap-note/:id/visit-workflow-state
  {workflowState, allowDraftCancelRewind?}`, addendum endpoints (#5).
- **UX notes:** every read-only open pops "State changes are disabled in readonly mode."; signing is a one-click,
  unconfirmed, unattested action that sits next to navigation buttons; Sign
  and Approve live in the far-right of a crowded header (≈15 controls); the closed banner is alarm-red for a normal,
  good state; ✕ has two different behaviours (confirm vs no confirm); the note id is not in the URL (no deep links,
  reload breaks); the "Read-only" pill does not say *why*; no visible audit trail of sign/approve beyond the banner.
- **Kit mapping:** header → **NEW: recordHeader** (identity + facts + vitals chips + action cluster); vitals →
  `status`/chips; actions → `button`s + **NEW: workflowActionBar**; Read-only pill → `status`; closed banner →
  **NEW: documentStateBanner**; ⋮ → menu (**NEW: actionMenu**); confirmations → `dialog`/**confirmDialog**.
   (Read-only + Approve & Close),  (closed banner),
   (⋮ menu).

### 4a. Visit Summary PDF and Visit Note PDF panes — `app-visit-summary-pdf`, `app-np-step4`
- **Visit Summary PDF card** (patient-facing summary): header icon + **"Visit Summary PDF"**; buttons **Generate
  PDF** (no PDF yet) / **Regenerate** / **Generating...** (spinning sync icon; disabled while loading or read-only),
  **Full Mode** (opens a full-screen PDF viewer) and **Download** (only when loaded), **Send Email** / **Sending...**
  (disabled while sending/loading, read-only, or no stored PDF), ✕ (dialog mode only). Body: embedded PDF (browser
  viewer with page thumbnails) or a status panel — spinner **"Generating Visit Summary…"**; error **"Unable to Load
  Visit Summary"** + "Ask the provider who owns this note to regenerate it." (read-only) / "Use Regenerate to create
  it again."; empty **"No Visit Summary Available"** + "Generate a visit summary PDF to preview the consultation.".
  Generation = `GET /reports/get-pwc-soap-report/:id` → `{pdfUrl}`; display = `GET /reports/get-file?url&_t` (blob).
- **Visit Note PDF card** (clinical note; hidden for order-only notes): **"Visit Note PDF"**, **Regenerate** /
  **Regenerating...**, **Full Mode**, **Download**; when no stored PDF: **Generate PDF** / **Generating...** (and, when
  read-only, "No Visit Note PDF available."), the body then shows the live HTML preview of the note; load error
  **"Unable to Load Visit Note"** — "The stored PDF could not be retrieved. Ask the provider who owns this note to
  regenerate it." / "… Use Regenerate to create it again.". Generation =
  `GET /reports/get-pwc-manual-soap-report/:id[?includeSources=true]` or `GET /reports/get-pwc-soap-narration-report/:id`.
- **Dialog mode** (header "Visit Summary" button after plan finalize): 90 vw × 90 vh, regenerates on open unless
  read-only, ✕ to close.
- *Observed:* on a closed note, Regenerate and Send Email are disabled on the summary card and Regenerate on the
  note card; on an own completed note all are enabled.
- **Kit mapping:** **NEW: documentViewerCard** (title, status-aware toolbar, embedded PDF, generating / error / empty
  states, full-screen and download).

### 4b. Finalize gates and dialogs (Next → "Finalize …")
- **Entry:** the header's Next pill on the last editing step. Its label (*from code*): **"Finalize"** (pre-consult
  edit step), **"Finalize SOAP Note"** (visit note at Visit Note (Generation)), **"Finalize Order Note"** (order-only
  note), **"Finalize Plan"** (flow version V3, plan not yet finalized; task_alt icon, distinct style), else
  **"Next"**. Disabled (spinner) while a step call runs, with tooltips **"Preconsult LLM call in progress"**, **"Plan
  generation in progress"**, **"Assessment call in progress"**, **"Checking ICD-10 codes..."**, **"Saving your
  changes — this will be available in a moment"** (pending writes), **"Verifying diagnoses against the ICD-10
  catalog…"**.
- **Roles:** the note's provider (HP); MA for the pre-consultation finalize; read-only users get the info toast
  "State changes are disabled in readonly mode." and nothing happens.
- **Gate chain for "Finalize SOAP Note" / "Finalize Order Note" (*from code*, in order; the first failing gate stops
  the flow):**

| # | Gate | Fails when | What the user sees |
|---|---|---|---|
| 0 | Field pairs (every Next press after the interview steps) | same checks as gate 5 | error titled **"Cannot proceed to next step"** with the same lines as gate 5 |
| 1 | Pending saves | queued deletes/writes do not settle | error **"Changes are still saving"** — "Cannot finalize this visit note yet — some changes are still being saved. Please wait a moment and try again." |
| 2 | To Be Decided | Assessment problem list has items of type "To Be Decided" | error **"To Be Decided Items Not Resolved"** — "Cannot finalize this visit note. N problem(s) are still marked To Be Decided. ‹names› In the To Be Decided section, use Move To on each one to file it on the Problem List or the Differential, or delete it." |
| 3 | Medication safety *(skipped if the plan was finalized moments ago and the orders/diagnoses fingerprint is unchanged)* | a kept plan medication has safety status ERROR / medications were edited after the last safety check / a WARNING remains | dialog (medication icon, warn): **"Unsafe Medications Detected"** — "Cannot finalize Visit note. Please review and address unsafe medications first." [Close] [**Review Medications**]; **"Medication safety check pending"** — "Cannot finalize Visit note. Please Check Medications Safety first" [Close] [**Check Medications Safety**]; **"Warning Medications Detected"** — "… Please review and address warning medications first" [Close] [Review Medications]. The action button jumps to the Plan › Medications section. |
| 4 | Billable diagnoses *(same skip rule)* | any Assessment diagnosis code is not billable or not found | **"Non-Billable or Invalid ICD-10 Codes"** dialog (`app-icd10-validation-dialog`, red error icon): "One or more diagnosis codes in the Assessment are not billable or invalid. Please select a valid billable ICD-10 code before finalising." Sections **"Is Not Billable"** (red block icon) and **"Invalid ICD-10 Code (result not found)"** (orange warning icon); each row: diagnosis name, code chip (monospace), section label. [Close]. |
| 5 | Required field pairs | a social history row lacks details/type, a family history row lacks relation/details, an imaging order lacks body part/type, a screening lacks its type or (performed) its administered date, a medication row is incomplete | error **"Cannot finalize Visit note"** with one line per problem, e.g. "Social history #2: both details and type must be filled.", "Family history #1: both relation and details must be filled.", "Imaging order #1: both body part and imaging type must be filled.", "‹Screening›: type must be filled.", "‹Screening›: administered date must be filled when performed.", "Plan medication "‹name›": ‹problem›"; extra button **"Go to Screening Section"** when a performed screening lacks its date |
| 6 | Unlinked orders *(visit notes only; same skip rule)* | a lab/imaging/procedure/referral order, medication or vaccination is linked to no diagnosis (and has no external diagnosis) | **"Unlinked Orders"** dialog (640 px, no backdrop close, warning icon): "There are orders that are not linked to diagnosis." + grouped list ("Labs:", "- ‹name›"…) + "Are you sure you want to Finalize?" [Cancel] [**Link unlinked orders**] [**Confirm**]. "Link unlinked orders" stops and focuses the Plan. |
| 7 | Finalize | – | progress dialog (520 px, not closable by backdrop) **"Finalizing Visit Note..."** / **"Finalizing Order Only Note..."** with a ~2.4 s animation; generates the Visit Summary PDF then the Visit Note PDF; closing it early → warning toast **"Finalization was interrupted before it finished, so the note was not finalized. Please finalize it again."** |

  On success: state → **Completed** (`PATCH /soap-note/:id/visit-workflow-state {workflowState:"SOAPNOTE_CONSULT_COMPLETE"}`,
  forward-only rule below), the note's appointment/service status is updated by the same call *(inferred from the
  method name `updateAppointmentStatusAndSoapNoteState`)*, and for visit notes (not order-only, not read-only) the
  **Export to Master List** flow opens (copy findings to the patient's master lists — `soap-editor`/`phr` sections).
  The view switches to the Completed layout (#4a) with the Sign button.
- **Gate chain for "Finalize Plan" (V3 flow):** read-only toast → gate 1 ("Cannot finalize the plan yet …") → gate 2
  ("Cannot finalize the plan …") → gate 3 → gate 4 → gate 6 (visit notes; "Are you sure you want to Finalize Plan?")
  → confirmation **"Finalize Plan?"** (480 px, task_alt): content items "⚠ N unchecked AI suggestion(s) will be
  permanently removed." (when the provider's own AI plan draft has unticked items) or "All AI suggestions will be
  saved.", and "Your MA and patient will be able to see the plan."; footer note "You can still edit the plan, but
  you'll need to tell them about any changes. The rest of your note stays open and is finalized separately."
  [Cancel / Keep reviewing] [**Finalize Plan**]. Then the AI draft is applied (error "Could not save the AI draft — The
  plan was not finalized. Please try again.") and the state becomes **Visit Note (Plan Finalized)** (forced PATCH). A
  **"Plan Finalized"** notification (`SOAP_NOTE_PLAN_FINALIZED`) is then delivered *(inferred from the notification
  type)*. A fingerprint of diagnoses + orders is remembered so the later "Finalize SOAP Note" can skip gates 3, 4 and
  6 if nothing changed.
- **Pre-consultation finalize (MA, "Finalize" at Pre-Consult (Editable)):** gate 5 ("Cannot finalize
  pre-consultation") → `app-finalize-confirm-dialog` (#4c) titled **"Finalize Pre-Consultation"** — "Are you sure you
  want to finalize the pre-consultation?" [No] [Yes] → pre-consult AI generations run → state **Pre-Consult
  (Complete)** → back to the previous page.
- **Rules:** the stored workflow state only moves **forward** (target index ≥ current index in the ordered state
  list) unless a call is forced (plan un-finalize on Back, AI-draft discard rewind with `allowDraftCancelRewind`).
- **UX notes:** gates surface one at a time (fix → retry → next gate) instead of a single pre-flight checklist; the
  billing (ICD-10) gate blocks clinical finalization; error dialogs are long text blobs; the "Finalizing…" animation
  is a fixed timer, not real progress.
- **Kit mapping:** **NEW: preflightChecklist** (aggregated gate results with "fix" links), `dialog` variants,
  **NEW: progressDialog**.

### 4c. Finalize confirm dialog — `app-finalize-confirm-dialog`
Small card dialog: blue info icon in a circle, title (default **"Finalize Visit Note"**), question (default **"Are
you sure you want to finalize the Visit note?"**), optional radio group **"Select Mode:"** — **Default Mode** /
**Narration Mode** (shown only when the caller passes `showRadio`; returns `narrationMode`), buttons **No** (grey) and
**Yes** (blue). Returns `{confirmed, narrationMode}`. In this build it is only used for the pre-consultation
finalize, without the radio. **Kit:** `dialog` → **confirmDialog** with an optional `choice` field.

### 4d. Approve & Close confirmation (editor) and 4e. Close confirmations
See #4: "Approve & Close Visit Note" / "Are you sure you want to approve this Visit note?"; "Close Visit Note" / "Are
you sure you want to exit?"; legacy "Close Visit Note" / "… Once closed, it can only be re-opened via an addendum."
(lock, warn). All are the shared confirmation dialog (icon, title, message, Cancel + primary/warn confirm).

### 4f. Documents menu and Order PDFs (header, completed/closed notes)
- **Documents ▾** (`app-soap-note-documents-menu`, hover menu, aria-label "Documents: previous visit notes and order
  notes"): 320 px panel loaded on first open — `GET /soap-note?page=1&per_page=25&sort=createdAt&order=desc&filters=
  {"patientId":…,"patientVisibleOnly":true}` — with sections **PREVIOUS VISIT NOTES** (each: date + "Visit note", opens
  its Visit Note PDF) and **ORDER NOTES** (date + "Order note", opens its summary PDF), excluding the current note,
  newest first. States: "Loading documents…", "Could not load documents. Hover again to retry.", "No documents yet".
  A row without a stored PDF opens the patient's PHR at "Visit & Order Notes" instead. PDFs open in the document
  preview host (#6b).
- **Order PDFs** (picture_as_pdf): if a combined or per-type order PDF is stored, it opens in the preview host
  ("Order PDFs" / "Lab Orders PDF" / "Imaging Orders PDF" / "Referral Orders PDF"); otherwise the **Order PDFs**
  dialog (`app-order-pdfs-dialog`, 95 vw × 85 vh, max 1,200 px) with tabs All · Lab Orders PDF · Imaging Orders PDF ·
  Referral Orders PDF (generation and sending belong to the `soap-editor` section).
- **Kit:** **NEW: actionMenu** (hover/click panel with sections), **documentViewerCard**.

## 5. Addendums on closed notes (editor)

### 5. Start Addendum confirmation
- **Entry:** closed note › ⋮ More actions › **Start Addendum** (conditions in #4). Not available to SA on others'
  notes (strict all-providers permission) nor to auditors ("startAddendum aborted: user is auditor").
- **Dialog (*observed*):** header with edit_note icon chip, title **"Start Addendum"**, ✕; body "Starting an addendum
  will allow you to make changes to this closed Visit note. Continue?"; footer [Cancel] [**Start Addendum**]
  (520 px, primary).
- **On confirm (*from code*):** `POST /soap-note/:id/addendum/start` `{}` → the updated note (now with
  `activeAddendumUserId` = me, `activeAddendumStartedAt`) → Addendum mode: a deep copy of the note is kept as the
  **baseline snapshot**, any server-side draft (`activeAddendumSoapnote`) is merged over the note, the view switches
  to the Visit Note (Generation) form (closed banner hidden, addendum bar shown). Error → "Error — Failed to start
  addendum. Please try again." (or server message). Server effects *(inferred)*: an addendum history row
  `ADDENDUM_STARTED` with a start snapshot, numbered (#685, #686 … — numbers are global), audit `START_ADDENDUM`, an
  **Addendums** notification.
- **Kit:** `dialog` → **confirmDialog**.

### 5a. Addendum mode bar and "Local changes summary" — `app-addendum-changes-summary-dialog`
- **Bar (*observed*):** full-width blue band replacing the patient header: edit_note icon + **"Addendum mode"**;
  a box **"Local changes preview:"** with up to 4 summary lines (ellipsis "…" after 4; hover = full summary; "No
  changes" when identical to the baseline) and a small **More** button (tooltip "View full changes summary");
  right side: settings ⚙ (AI settings, when applicable), **Save addendum** (save icon; "Saving…" with a spinner) and
  **Cancel addendum** (close icon; "Cancelling…"), both disabled while either runs.
- **How editing works (*from code*):** while in Addendum mode an HTTP interceptor catches every POST/PATCH/DELETE to
  the note's sub-entities (subjective, objective, assessment, plan, diagnoses, medications, lab/imaging/procedure/
  referral/vaccination orders, histories, screenings, findings…) and **answers it locally with a fake success**
  (POST bodies get a temporary id `addendum-temp-…`), so nothing is written to the real note. Exceptions that still
  reach the server: CPT code generation, complexity generation, medication safety check, medication regeneration,
  clinical/medication searches, custom catalog additions, investigative flowchart, billable check, diagnoses→orders
  preview. Each intercepted write triggers a debounced (500 ms) **draft sync** `POST /soap-note/:id/addendum/active-snapshot
  {soapNoteData: ‹whole note›}` so the in-progress addendum survives a reload or another device (*observed*: the editor
  issued this call right after entering addendum mode).
- **Local changes summary dialog:** header gradient, edit_note + **"Local changes summary"**, ✕; body either **"No
  changes"** or a list of change groups (one row per changed area, e.g. "‹section›: reordered" or "‹parent› » added /
  removed / updated" with a **Preview** button when the group has details) → details view with ← **Back**, the group
  title and a pre-formatted list of field changes; footer [Close] (560 px). *Observed*: "No changes".
- **Kit:** **NEW: sandboxModeBar** (mode label, live change summary, primary/secondary commit actions);
  **NEW: changeSetDialog** (grouped diff with drill-down).

### 5b. Save Addendum / Cancel Addendum confirmations
- **Save addendum (*from code*):** pre-checks — medication safety (same dialogs as gate 3 with "Cannot save this
  addendum…"), required field pairs ("Save addendum"), unlinked orders for visit notes ("Unlinked Orders … Are you
  sure you want to Save addendum?"). Then confirmation **"Save Addendum"** (520 px, save icon): "Apply your local
  changes to the Visit note? This will update the note and record the addendum in history.\n\nLocal updates
  summary:\n‹summary lines›" [Cancel] [**Save**] → `POST /soap-note/:id/addendum/save {soapNoteData: ‹diff payload
  between baseline and current›}` → success dialog **"Addendum saved — Your changes have been applied to the Visit
  note."** → addendum mode exits, the note's stored PDF URLs are cleared and both PDFs regenerated, signer/approver
  names reloaded, history flag set. Error → **Save addendum failed** dialog (#5c). The note stays **Closed**; it is
  **not** re-signed or re-approved by the addendum *(from code: no sign/approve call)*.
- **Cancel addendum:** confirmation **"Cancel Addendum"** (520 px, warning, warn colour): "Discard local changes?
  Only an addendum-cancelled entry will be saved to history; the Visit note will not be modified.\n\nLocal updates
  summary:\n‹summary›" [**Keep editing**] [**Cancel addendum**] → `POST /soap-note/:id/addendum/cancel {soapNoteData:
  ‹whole current note›}` → success dialog **"Addendum cancelled — Local changes were discarded."** → back to the
  Closed view. Error → "Cancel addendum" + server message or "Failed to cancel addendum".
- **Leaving without saving:** the in-progress addendum stays active (`ADDENDUM_STARTED`) and can be continued later
  by the same user (list action "Continue addendum", or automatically when that user reopens the note). A
  cancel-on-leave path exists in code but compares the stored *user id* with the *note id*, so it never fires
  *(from code)*. Other users see "Addendum in progress by another user" and cannot start one.
- **Kit:** **confirmDialog** with an embedded change summary.

### 5c. Save addendum failed — `app-addendum-error-dialog`
Error icon (warn) + title (default **"Save addendum failed"**; the save flow passes **"Save addendum"**), message
(server message or "Failed to save addendum", pre-wrapped), optional toggle **"View error log"** / **"Hide error log"**
showing the raw error in a dark monospace box (max 200 px, scroll); [**Close**] (warn). 520 px. **Kit:** `dialog` →
**NEW: errorDetailsDialog** (message + collapsible technical details).

### 5d. Addendum history — `app-addendum-history-dialog`
- **Entry:** closed note › ⋮ › **Addendum history** (the item appears once the note has ≥1 entry, e.g. right after
  the first save or cancel); ADDENDUM notification (opens the note with the dialog already open).
- **Layout (*observed*):** 960 px (max 95 vw × 90 vh). Header history icon + **"Addendum history"** + ✕. Body: an
  accordion (several panels may be open) with one panel per addendum, **newest first**: number chip **#‹n›**,
  edit_note icon, outcome title **Saved** / **Cancelled** / **Started**, right side the period
  "‹MM/DD/YYYY, h:mm AM› – ‹MM/DD/YYYY, h:mm AM›" (start – end; only one date when open) and 👤 user name. Footer
  [**Close**].
- **Panel content (lazy, on first expand):** `GET /soap-note/:id/addendum/history/:addendumHistoryId/snapshots` →
  `{start, end}` snapshots compared field by field. Spinner **"Loading changes…"**; none → **"No field changes
  recorded"** (*observed* for cancelled entries); load error → the error text. Each change row: a path label in
  capitals, e.g. "PLAN » MEDICATIONS » ‹ITEM› » FREQUENCY" (array items "» #n"), then **+ value** (added, green),
  **− value** (removed, red, struck) or **old → new** (updated). *Observed*: saved entries list 20–40 rows of field
  paths across Plan, Subjective (social histories, medications) and orders.
- **States:** loading **"Loading history…"**; error text (default "Failed to load addendum history"); empty **"No
  addendum history for this note."**.
- **API:** `GET /soap-note/:id/addendum/history` → `[{addendumHistoryId, addendumNumber, currentState|action
  (ADDENDUM_SAVED|ADDENDUM_CANCELLED|ADDENDUM_STARTED, also AddendumSaved/…), startDateTime, endDateTime, createdAt,
  userName}]`; snapshots as above.
- **UX notes:** the diff is technical (internal field names like "TIMING PERIOD UNIT", "REASON FOR UNSAFETY"); no
  filter to saved-only; no reason/comment field for an addendum (clinicians usually must state why); no
  side-by-side rendering of the note before/after; long lists without grouping.
- **Kit:** `dialog` + `accordion` + **NEW: versionHistoryDiff** (see Reusable elements).

## 6. Visit summary e-mail and document views

### 6. Send after-visit summary (confirmation)
"Send Email" on the summary card or document bar (*from code*): requires a stored summary PDF (info toast "Please
generate the Visit Summary PDF first, then try sending the email again.") and a patient e-mail (error "No email
address found for this patient. Please add an email before sending the after visit summary."). Confirmation **"Send
After Visit Summary"** (order-only notes: **"Send Order Note Summary"**) — "Are you sure you want to send the after
visit summary PDF to ‹patient name› (‹email›)?" [Cancel] [Send Email] (email icon) →
`POST /reports/send-visit-summary-email/:id` `{}` (order-only: `/reports/send-order-note-visit-summary-email/:id`) →
toast "After visit summary queued for ‹email›" / "Order note visit summary queued for ‹email›"; error dialog with the
server message or "Failed to send email. Please ensure the patient has an email address and try again.". Order-only
notes **with linked results** open the richer "Send to patient" dialog instead (#6a). (Not opened in the browser:
the guard blocks every "Send" click.)

### 6a. Send to patient (order-note e-mail) — `app-send-order-note-email-dialog`, and the e-mail status badge
- **Entry (*from code*):** "Send Email" for an **order-only** note that has **linked results** (`resultLinks`), from
  the Visit Summary card, the document bar or the summary dialog. Not opened in the browser (the guard blocks
  "Send" clicks).
- **Layout:** 600 px, not closable by backdrop. Header **"Send to patient"** + ✕ (disabled while sending). Optional
  status row with the e-mail status badge (from `GET /reports/order-note-email-status?soapNoteIds=‹id›`). **To**:
  read-only e-mail input pre-filled with the patient's e-mail. **Message**: outlined textarea, 12 rows (patient-facing
  text). **Attachments**: checkboxes, all ticked by default — **Visit summary** (always), **Lab orders** (if the plan
  has lab orders), **Imaging orders** (if imaging orders), **Referral orders** (if referrals). Footer [Cancel] [**Send**].
- **Fields:**

| Label | Control | Required | Validation (toast) | Default |
|---|---|---|---|---|
| To | e-mail, read-only | yes | "Please enter a recipient email address." | patient e-mail |
| Message | textarea | yes | "Please enter a message for the patient." | empty |
| Attachments | checkbox list (`visit-summary`, `lab`, `imaging`, `referral`) | ≥1 | "Select at least one attachment" | all ticked |

- **On Send:** `POST /reports/send-order-note-visit-summary-email/:id {recipientEmail, patientMessage, attachments[]}`
  → toast "Order note visit summary queued for ‹email›"; error dialog with server message or "Failed to send email.
  Please ensure the patient has an email address and try again.".
- **E-mail status badge (`app-order-note-email-status-badge`):** pill, 12 px bold: **SENT → "Emailed to patient"**
  (#e3f2ec / #0b5c44), **PENDING → "Email sending"** (#eaf0fb / #274a8a), **FAILED → "Email failed"** (#fdeaea /
  #8a1f1f); nothing when no status. Also shown in "Order notes from this report" rows (#7b) and in PHR order rows.
- **UX notes:** the patient's e-mail cannot be corrected here; no preview of the e-mail; no template for the
  message; status only after reopening.
- **Kit:** `dialog` + `field`s + `choice`/`multiple` (attachments) + `status` (badge) → **NEW: sendDocumentDialog**.

### 6b. Document preview host — `app-soap-preview-document-host`
- **What:** the editor's right-hand preview pane can be swapped for a document (Visit Summary, order PDFs, stored
  PDFs) instead of the live note preview; this host renders it. Opened by the editor's document/summary buttons
  (`previewDocuments.open({kind: "visit-summary"|"storage-pdf", title, dateLabel, storageUrl, soapNote, readOnlyMode,
  sendEmail})`).
- **Layout:** slim bar — ✕ **Close document**, document title + date label, action buttons **Email to patient**
  (only when the document supports e-mail and the note is not read-only; spinner while sending), **Download**,
  **Print** (opens the PDF and calls print), **Open in new tab**, **Full screen** / **Exit full screen**; labels collapse
  to icons under 1,100 px. Body: embedded PDF (toolbar hidden, fit-to-width) or status: **"Loading…"**, **"Unable to
  load document"**, **"No document available"**.
- **Rules:** opening a **visit-summary** document on an editable note **regenerates** the summary first
  (`GET /reports/get-pwc-soap-report/:id`) and stores the new URL; read-only viewers just load the stored file.
- *Observed* (SA, read-only closed note, header "Visit Summary"): bar ✕ · "Vi…" (title truncated to two letters at
  1440 px) · "10/23/2026" · Download · Print · Open in new tab · Full screen; no "Email to patient" (read-only); the PDF
  loads from the stored file only (`GET /reports/get-file?url&_t`).
- **Kit:** **documentViewerCard** (pane variant).

## 7. Order-only notes in the workflow

**Relation to the Order notes screen.** Order-only notes (`soapNoteType = "ORDER_ONLY"`; other types are
`STANDARD` and `CLINICAL`) are created and listed on **More › Clinical › Order note** (`/dashboard/order-notes`,
documented in the `clinical-ops` section: worklist, Start Order Note dialog, Result link picker, Orders sub-page).
They use the same note entity, state machine and editor, but a shorter path and different workflow chrome:

| Aspect | Visit note | Order-only note |
|---|---|---|
| Start | from an appointment/service (pre-consult/consult) | Order notes › patient › **Start order note**, or **Create order note** from a lab/imaging/procedure result, or **re-issue** selected orders (PHR) — `POST /soap-note {patientId, doctorId, orderableValueIds? \| reissueOrders?}` |
| Steps | interview → AI S/O/A → plan → finalize | **Visit Note (Interview)** with `app-order-only-step1` (transcriber + live plan) → **Visit Note (Generation)** (Plan tab only) → **Finalize Order Note** → Completed; re-issue notes skip the transcript and open at the plan |
| Finalize gates | all (#4b) | same, except **no unlinked-orders gate** and no master-list export |
| PDFs | Visit Note PDF + Visit Summary PDF shown | both are generated at finalize, but the Completed view shows only the summary ("order note visit summary"); order PDFs via "Order PDFs" |
| Sign / Approve | Sign / Re-Sign, Approve & Close | **hidden** (the rules exclude order-only notes); order notes never enter the Approval inbox through these screens *(from code)* |
| Closed banner | "Visit Note is closed for editing" | "Order Note is closed for editing" |
| Who edits | the note's doctor | the doctor **or** anyone with `EDIT_ORDER_ONLY_NOTE` (SA, HP) |
| E-mail | after-visit summary | order-note summary; "Send to patient" dialog when results are linked; status badge |

### 7. Order-only step 1 — `app-order-only-step1`
- **Where:** editor body for an order-only note at **Visit Note (Interview)**.
- **Layout (*from code*):** top bar with the **Responding to** card (#7c); below, two resizable panels (default 70 % /
  30 %, drag divider): left **Transcriber** panel (title "Transcriber v2.0|v1.0", switch button "Switch to v1.0" /
  "Switch to v2.0", disabled with tooltip "Cannot switch transcriber while AWS is connected or teleconsult session is
  active"; the transcriber component in `order-only-transcription` usage) and right **live plan preview**
  (`soap-note-preview` at the interview state) with a status dot (idle / loading "Processing PLAN call..." / success
  "PLAN call completed successfully" / error "PLAN call failed").
- **Behaviour:** every transcript update posts the dialog to `POST /soap-note/:id/generate-plan-order-only
  {dialog, llmModel, isOrderOnlyInterview:true}`; one call at a time (latest pending text is replayed after the
  current call); dialog-only save `POST /soap-note/:id/save-dialog {consultDialog}`. Next is disabled while the plan
  call runs ("Plan generation in progress"). Next → Visit Note (Generation) with the Plan tab only.
- **Kit:** **NEW: splitPane** (resizable), transcriber (owned by `soap-editor`), `status` dot.

### 7a. Start Order Note dialog — `app-start-order-note-dialog`
Documented in `clinical-ops` § Start Order Note dialog. Workflow facts (*from code*): opened only when the current
user has **no doctor record** (`GET /doctors?filters={"user.userId":‹me›}&per_page=1` returns none), both from the
Order notes worklist and from "Create order note" on a result; 600 px, `disableClose`; title **"Start Order Note"**,
"Patient: ‹name›", required **"Select Provider \*"** autocomplete (`/doctors`, label user full name, placeholder
"Select a provider"); [Cancel] [**Start Order Note**] (disabled until valid; spinner). Returns `{providerId}` → the
note is created for that provider (the selected provider, not the clicking user, becomes the note's doctor). A doctor
user skips the dialog. *Observed* as SA (no doctor record): Order notes › pick a patient › **Start order note** →
`GET /doctors?filters={"user.userId":…}&per_page=1` → this dialog opened with **Start Order Note** disabled until a
provider is chosen; closed with Cancel (nothing created).

### 7b. Order notes from this report — `app-report-responding-order-notes-dialog`
- **Entry:** result / report drawers (PHR orders & results, patient report review) when a report has order notes
  responding to it.
- **Layout:** header **"Order notes from this report"** + ✕; list of cards (light-blue): **Date** (`noteDateInt`,
  "—"), **Provider**, **Linked orderables** (names joined with "; "), **Orders** (names), e-mail status badge; actions
  **View note** (completed/closed notes → generates/opens the order-note summary PDF in a new tab:
  `GET /reports/get-pwc-soap-report/:id`, error toast "Unable to generate Order Note PDF") and **Edit note** (not
  closed and `EDIT_ORDER_ONLY_NOTE` → opens the editor; completed notes reopen at Visit Note (Generation)). Footer
  [Close]. States: spinner; **"There are no order notes for this report."**; load error toast "Could not load order notes
  for this report".
- **API:** `GET /orderable-value/:orderableValueId/responding-order-notes` per linked result (one per source document),
  de-duplicated by note and sorted by note date desc; e-mail statuses as #6a. (The picker uses
  `GET /orderable-value/:id/report-orderables`.)
- **Kit:** `dialog` + list of `card`s + `status`.

### 7c. "Responding to" card — `app-order-note-responding-to-card`
- **Where:** above the order-only step-1 panels and above the live note preview of order-only notes; visible only for
  order-only notes with `resultLinks`.
- **Layout (*from code*):** light-blue rounded bar: label **RESPONDING TO**; per linked result: test name (bold), flag
  chip **CRITICAL** (red #fee4e2/#91231b) or **WARNING** (amber #fdf0d5/#7a4a06), "Collected ‹date›" (or "Collected
  date not recorded"); per source report: link **View report** ("(‹test names›)" when one report covers several) →
  report PDF in a 95 vw × 85 vh dialog; right side **Edit** (outlined) and **×** (remove).
- **Rules:** links can be changed only while the note is not Completed/Closed and not read-only. **Edit** → Result link
  picker in edit mode (re-issue source links stay) → `PATCH /soap-note/:id/result-links {orderableValueIds}` (error toast
  "Failed to update linked results"). **×** → confirmation **"Remove linked results?"** — "This order note will no longer
  be linked to these results." (re-issue notes: "… The re-issued orders stay.") [Cancel] [Remove] → same PATCH with
  an empty list.
- **Kit:** **NEW: linkedRecordsBar** (chips with severity flags + edit/remove), **flagChip** (shared with
  `clinical-ops`).

## 8. Manual / legacy visit-note pages (`/dashboard/visit-note-manual`)

These three routes are a developer-era harness kept in the bundle: **no menu entry, no permission guard** (any
signed-in staff user can open them by URL), no workflow (no finalize, sign, approval or state change), and no
audit/role checks in the UI.

### 8. "SoapNote Table" — `soap-note-table` (route `/dashboard/visit-note-manual`)
- **Roles:** every staff role (no guard). *Observed* as SA.
- **Purpose:** raw list of **all** notes of the clinic (5,434 records observed), newest first by default.
- **Layout:** table card titled **"SoapNote Table"** with a search icon (expanding search), a refresh control, a
  record count ("5434 records"), column filter affordance; footer "Showing 1–10 of 5,434 records", Per page 5 · 10 ·
  25 · 50.
- **Columns:** **Visit Note Date** (`noteDateInt` → MM/DD/YYYY), **Soap Pdf Url** (the raw storage key text, e.g.
  `uploads/‹soap-note-report folder›/‹timestamp›.pdf`), **Visit Summary** (the AI visit summary paragraph, full text). Sortable;
  not filterable.
- **Row click / menu:** **View Details** (visibility; emits an event nobody handles — does nothing) · **Edit** (edit) →
  `/dashboard/visit-note-manual/create-visit-note-manual/:soapNoteId`.
- **API:** `GET /soap-note?page&per_page[&searchString][&sort&order][&filters]` → full note rows (≈60 scalar fields:
  ids, `soapNoteState`, `soapNoteType`, `soapNoteNumber`, `flowVersion`, `soapVersion`, `consultSubType`,
  `complexityLevel`, PDF URLs, sign/approve/addendum fields, `activeAddendumSoapnote`, interview durations,
  `includeScreening`, `hpiMode`, `patientType`, `clinicId`, `doctorId`, `patientId`, plus `clinic{id,name,timezone}`,
  `patient{hospitalNo, user{dateOfBirthInt, fullName, email, phoneNumber, zip, gender…}}`). Empty: "No soapnote records
  found".
- **UX notes:** exposes storage keys and full AI text in a grid; no patient column; unguarded list of every note with
  PHI — a security gap.
- **Kit:** `dataTable`. .

### 8a. Manual visit note (blank) — route `create-visit-note-manual` (`app-soap-note-form-layout`)
- **Purpose (inferred):** originally a "write a note by hand" page; today it renders the editor's form layout **without
  a note**: only the **Subjective** form — **Chief Complaint** (text, marked required), **History of Present Illness
  (HPI)** (loading skeleton forever), **Review of Systems (ROS)** with **Expand All** / **Collapse All** / **Set all to
  normal**, **Additional Comments** (textarea, form control `subjectiveComments`) — a **View All** pill and an eye toggle (show/hide preview), and an empty
  preview pane on the right. Section icons render as broken ligature text ("nri", "his", "ch", "ex") because the icon
  font is missing on this route (*observed*).
- **Behaviour (*from code*):** nothing is loaded or created (no id); there is **no save button**; any field edit would
  go to sub-entity endpoints with no note id. Lookups loaded: screening types, social-history types, vaccination
  types.
- **Fields:** see above; validation only marks Chief Complaint as required (no message shown).
- **UX notes:** dead end — should not exist in the product (or should become a proper "new manual note" wizard that
  picks patient, provider, date and then enters the normal workflow).

### 8b. Manual visit note (edit) — route `create-visit-note-manual/:visitNoteId`
- **Entry:** SoapNote Table › Edit, or URL.
- **Behaviour (*observed* + *from code*):** `GET /soap-note/:id` → the full editor form for **any** note in **any**
  state, outside the workflow: tabs **Subjective · Objective · Assessment & Plan · Info · Investigate**, chip nav
  (Chief Complaint, HPI, Past Medical, Surgical, Medications, Allergies, Screenings, Vaccinations, Female Health, Family
  Hx, Social Hx, ROS, Comments), section cards with "No Known …" checkboxes, import (download) and add (+) buttons, and
  the live **Visit Note Preview** on the right (resizable split, preference stored as `formPercent` via
  `PATCH /user-ui-preference/me`). The form writes straight to the sub-entity endpoints (no finalize, no state change,
  no sign, no addendum) — closed or signed notes can be altered here without an addendum *(from code: no read-only
  resolution on this route)*. If the GET fails, the page **creates a new blank note** (`POST /soap-note {noteDateInt:
  today, appointmentId, clinicId}`) — a side effect of a bad URL.
- **UX notes / risk:** bypasses the whole closure/addendum control; must not be carried over.
- **Kit:** (editor, `soap-editor` section).

## 9. Visit Note State Transitions — page `/dashboard/stats` (`app-soap-note-state-transition`) and Settings tab

- **Route / entry:** `/dashboard/stats` (guard `VIEW_DEPARTMENTS`; no menu entry — URL only) and **Settings ›
  "Visit Note State Transitions"** (`SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS`; the tab renders the same table,
  *observed*). Read-only; nothing was changed.
- **Roles:** page: SA, RC, MA (VIEW_DEPARTMENTS); HP denied. Settings tab: all four roles (SA by bypass).
- **Purpose:** audit of how each note moved through the workflow: one row per note, one column per state with the
  **first** time the note reached that state ("Each state is recorded only once when first reached").
- **Layout:** gradient hero card **"Visit Note State Transitions"** / "Track and analyze state transitions for Visit
  notes. Each state is recorded only once when first reached." + timeline icon; card **"State Transition History"**
  (history icon) with a chip **"N RECORDS"**; table titled "Visit Note State Transitions" with a search toggle, record
  count, horizontal scroll; footer pager with Per page 5 · 10 · 25 · 50 · 100 (default 10).
- **Columns:** **Visit Note #** (`soapNoteNumber`), **Patient Name**, **Service #** ("-" when the note has no service,
  e.g. order notes), then one date-time column per state in workflow order with the state's display name: **Start ·
  Pre-Consult (Interview) · Pre-Consult (Editable) · Pre-Consult (Complete) · Visit Note (Interview) · Visit Note
  (Multi-LLM Assessment) · Visit Note (Editable) · Visit Note (Generation) · Visit Note (Plan Finalized) · Completed
  · Cancelled · Closed**; "-" when not reached (or not on this page). Sortable: Visit Note #, Patient Name.
- **Row menu:** **View Details** (visibility) → `/dashboard/visit-note/:soapNoteId`. The editor ignores the id in the
  path (it reads the note id only from the in-memory navigation service and clears it after reading), so this lands
  on the placeholder "To get started, please select a patient consultation from the menu." and redirects — a dead
  link *(from code)*.
- **API:** `GET /soap-note-state-transition?page&per_page[&searchString][&sort&order][&filters]` → `{records:[{soapNoteId,
  state, transitionTimestamp, soapNote{soapNoteNumber, patient{user{fullName}}, appointment{serviceInstance{serviceNumber}}}}],
  meta}`; the client **pivots the current page** of raw transitions by note (earliest timestamp per state). Service
  also exposes `GET /soap-note-state-transition/:id`, `GET /soap-note-state-transition/soap-note/:soapNoteId`,
  `POST`, `PATCH /:id`, `DELETE /:id` (create/update/delete permissions `SOAPNOTESTATETRANSITION_*` exist and RC/MA
  hold them) but **no UI uses the write endpoints**.
- **States observed in transition rows:** Start, Pre-Consult (Interview/Editable/Complete), Visit Note (Interview),
  Visit Note (Generation), Visit Note (Plan Finalized), Completed, Cancelled (4,493 transition records).
- **Rules / bug:** paging is on **transitions**, not notes — a page of 10 transitions collapses into ≤10 note rows and a
  note's states can be split across pages (columns show "-" for states that are on another page); the "records" chip
  counts transitions, not notes. The settings tab duplicates the page. Sign and approval moments are **not** in this
  table (they are fields on the note), although the dashboards compute "→ Signed" stages.
- **UX notes:** the per-page select shows "5" while 10 rows are loaded; dates are absolute only (no durations between
  steps — the dashboard computes those); no filter by provider/date/state.
- **Kit:** `pageHeader` (banner), `dataTable` (wide, sticky first columns) → **NEW: stateTimelineTable** (pivot of
  first-reached timestamps, with durations).

## 10. Reject reason dialog — `app-reject-reason-dialog` (not part of visit-note approval)
Listed in this group's selectors, but *from code* it belongs to the **Patient reports** approval wizard
(`app-patient-report-approval-panel`, see the patient-report section): when a reviewer unticks orders that a patient
uploaded results for, this dialog asks **"Reason for not approving"** — "These orders were unchecked and will be
rejected. Enter a reason the patient will see." + bullet list of the order names + textarea (3 rows, placeholder
"Reason the patient will see…", required: **"Reason is required."** after an empty submit) + [Cancel] [**Reject &
submit**] (warn). Returns the trimmed reason. **Visit notes have no reject / send-back action at all** — the redesign
should add one (see Reusable elements › approval inbox). **Kit:** `dialog` + `field` (textarea) → **NEW:
reasonDialog**.

## 11. Sign-time tracking, timers and escalations
- **No timers or escalations** for unsigned notes exist in the client: no reminder, no overdue badge, no auto-close,
  no SLA colour in any list (*from code* — searched the bundle; *observed* — lists show raw dates only).
- **Analytics only** (dashboard, documented in `dashboards-reports`): "Signing Bottleneck Analysis" (avg time per
  workflow stage, ending at "→ Signed", total visit → signed), "Sign Time by Provider" (avg signing time and notes with
  timing per provider; click → **Supervising Provider KPI** dialog: AVERAGE SIGNING TIME, "‹n› of ‹m› Visit Notes
  Signed", PENDING SIGNATURES "Consult interview ended — awaiting signature", DRAFTS IN PROGRESS "Consult interview not
  completed — work in progress"; `GET /soap-note/supervising-kpi/:userId`), and "Detailed appointment time"
  (`app-soap-note-time-breakdown`: per-visit stacked bars by *interview times* or *transition history*, month stepper,
  provider and patient filters; `GET /multi-dashboard/data?tab=soap-time…`). Interview durations
  (`preConsultInterviewDurationMs`, `consultInterviewDurationMs`) are recorded by the editor's interview timer.
- `GET /soap-note/by-signed-by/:userId` exists in the service (notes signed by a user) but no screen in this group
  calls it.

## Flows

### F1. Visit-note workflow state (`soapNote.soapNoteState`) — *from code* (`nextSection`, `previousSection`, `resolveDbState`, finalize/approve/addendum managers)

Display names (used in the State Transitions table and progress nav): Start · Pre-Consult (Interview) · Pre-Consult
(Editable) · Pre-Consult (Complete) · Visit Note (Interview) · Visit Note (Multi-LLM Assessment) · Visit Note
(Editable) · Visit Note (Generation) · Visit Note (Plan Finalized) · Completed · Closed · Cancelled. Order (used by
the forward-only rule): START < PRECONSULT_INTERVIEW < PRECONSULT_EDIT < PRECONSULT_COMPLETE < CONSULT_INTERVIEW <
CONSULT_MULTI_LLM_ASSESSMENT < CONSULT_EDIT_SOA < CONSULT_EDIT_SOAP < CONSULT_PLAN_FINALIZED < CONSULT_COMPLETE <
CLOSED < CANCELLED. Terminal for editing = Completed and Closed. All client transitions go through
`PATCH /soap-note/:id/visit-workflow-state {workflowState}` except approve (`POST …/approve`) and sign-&-close
(`POST …/sign`), which close the note server-side.

```mermaid
stateDiagram-v2
    state "Start" as START
    state "Pre-Consult (Interview)" as PRECONSULT_INTERVIEW
    state "Pre-Consult (Editable)" as PRECONSULT_EDIT
    state "Pre-Consult (Complete)" as PRECONSULT_COMPLETE
    state "Visit Note (Interview)" as CONSULT_INTERVIEW
    state "Visit Note (Multi-LLM Assessment)" as CONSULT_MULTI_LLM_ASSESSMENT
    state "Visit Note (Editable)" as CONSULT_EDIT_SOA
    state "Visit Note (Generation)" as CONSULT_EDIT_SOAP
    state "Visit Note (Plan Finalized)" as CONSULT_PLAN_FINALIZED
    state "Completed" as CONSULT_COMPLETE
    state "Closed" as SOAPNOTE_CLOSED
    state "Cancelled" as SOAPNOTE_CANCELLED
    [*] --> START: note created via POST /soap-note (appointment, order note, manual)
    START --> PRECONSULT_INTERVIEW: MA opens pre-consult
    PRECONSULT_INTERVIEW --> PRECONSULT_EDIT: Next (MA, AI pre-consult call done)
    PRECONSULT_EDIT --> PRECONSULT_COMPLETE: Finalize Pre-Consultation confirmed (MA, field-pair gate)
    START --> CONSULT_INTERVIEW: provider opens consult
    PRECONSULT_INTERVIEW --> CONSULT_INTERVIEW: provider opens consult
    PRECONSULT_EDIT --> CONSULT_INTERVIEW: provider opens consult
    PRECONSULT_COMPLETE --> CONSULT_INTERVIEW: provider opens consult
    CONSULT_INTERVIEW --> CONSULT_MULTI_LLM_ASSESSMENT: Next with Multi-LLM (HP, diagnosis verification gate)
    CONSULT_INTERVIEW --> CONSULT_EDIT_SOAP: Next with single LLM, or order-only Next (HP)
    CONSULT_MULTI_LLM_ASSESSMENT --> CONSULT_EDIT_SOAP: Next, generate S and O (HP)
    CONSULT_EDIT_SOA --> CONSULT_EDIT_SOAP: Next, generate plan (legacy step)
    CONSULT_EDIT_SOAP --> CONSULT_PLAN_FINALIZED: Finalize Plan (V3 flow, gates and confirm)
    CONSULT_PLAN_FINALIZED --> CONSULT_INTERVIEW: Back (forced rewind, plan un-finalized)
    CONSULT_EDIT_SOAP --> CONSULT_COMPLETE: Finalize SOAP or Order Note (gates 0 to 7, PDFs)
    CONSULT_PLAN_FINALIZED --> CONSULT_COMPLETE: Finalize SOAP Note (gates skipped if unchanged)
    CONSULT_COMPLETE --> SOAPNOTE_CLOSED: Approve and Close, Sign and Close, or legacy Close
    SOAPNOTE_CLOSED --> SOAPNOTE_CLOSED: addendum saved (content changed, still closed)
    CONSULT_EDIT_SOAP --> CONSULT_INTERVIEW: AI draft discarded (allowDraftCancelRewind)
    START --> SOAPNOTE_CANCELLED: service or appointment cancelled (server, inferred)
    CONSULT_INTERVIEW --> SOAPNOTE_CANCELLED: cancelled (server, inferred)
    CONSULT_COMPLETE --> SOAPNOTE_CANCELLED: cancelled (server, inferred)
    SOAPNOTE_CLOSED --> [*]
    SOAPNOTE_CANCELLED --> [*]
```

Who triggers: MA — pre-consult steps; HP (the note's doctor) — consult steps, finalize, sign; approver (NOTE_CLOSER /
supervising provider / SA) — close by approval; HP — addendums. Guards: forward-only unless forced; read-only users
cannot transition ("State changes are disabled in readonly mode."); only the note's doctor (or an
`EDIT_ORDER_ONLY_NOTE` holder for order notes, or the MA during pre-consult) gets an editable view; Completed and
Closed are read-only for everyone else. Signed notes were also observed in Visit Note (Generation / Editable /
Multi-LLM Assessment) and Cancelled — a signed note can be sent back to editing by later actions and keeps its old
signature until it is re-signed. Side effects of entering Completed: both PDFs generated, appointment/service status
updated *(inferred)*, Master List export offered; of entering Plan Finalized: "Plan Finalized" notification to the
care team *(inferred)*; of entering Closed: PDFs regenerated.

### F2. Signature and approval (derived from `signedByUserId`, `approvedByUserId`)

```mermaid
stateDiagram-v2
    [*] --> Unsigned: note reaches Completed
    Unsigned --> Signed: Sign Visit Note (note's doctor, SIGN_RECORD, no confirm)
    Unsigned --> Closed: Sign and Close (doctor holding strict APPROVE_OWN)
    Signed --> Signed: Re-Sign (doctor, after re-editing)
    Signed --> Closed: Approve and Close (inbox or editor, approver)
    Signed --> Reopened: sent back to an editing step (seen in data)
    Reopened --> Signed: re-finalize then Re-Sign
    Closed --> InAddendum: Start Addendum (doctor, or strict START_ADDENDUM_ALL_PROVIDERS)
    InAddendum --> Closed: Save addendum or Cancel addendum
    Closed --> [*]
```

Approver rule: `SOAPNOTE_ACTION_APPROVE_OWN` on own notes; `APPROVE_OWN` + `APPROVE_OTHER_PROVIDERS` on anyone's (SA
by bypass). Lists: **Completed Visit Notes** = Unsigned + Signed notes in state Completed; **Approval** = every signed
note (Pending = not approved, Approved = approved); **Addendums** = every addendum session.

### F3. Addendum session (`addendumCurrentState` on the history row; `activeAddendumUserId` on the note)

```mermaid
stateDiagram-v2
    [*] --> ADDENDUM_STARTED: Start Addendum confirmed, POST addendum/start, note locked to me
    ADDENDUM_STARTED --> ADDENDUM_STARTED: edits intercepted locally, draft synced to addendum/active-snapshot, leave and continue later
    ADDENDUM_STARTED --> ADDENDUM_SAVED: Save addendum confirmed, POST addendum/save with the diff, PDFs regenerated
    ADDENDUM_STARTED --> ADDENDUM_CANCELLED: Cancel addendum confirmed, POST addendum/cancel, note unchanged
    ADDENDUM_SAVED --> [*]
    ADDENDUM_CANCELLED --> [*]
```

Rules: one active addendum per note; other users are blocked ("Addendum in progress by another user"); no expiry; no
reason field; save runs medication-safety, field-pair and unlinked-order checks; history keeps start/end snapshots →
field diff in "Addendum history". Who: the note's doctor, or a holder of strict `SOAPNOTE_START_ADDENDUM_ALL_PROVIDERS`
(e.g. a supervising provider, *observed* in history); SA cannot start one on others' notes.

### F4. Approve from the inbox

```mermaid
flowchart TD
    A["Approver opens Visit Note Approval (tab Unapproved, 50 per page)"] --> B{"How?"}
    B -->|"row check icon or row menu Approve"| C["1 note"]
    B -->|"tick rows, Approve selected (N)"| D["N notes"]
    B -->|"View Visit Note"| E["Editor read-only with Approve & Close button"]
    E --> F["Confirm 'Approve & Close Visit Note'"]
    F -->|"Approve & Close"| G
    C --> H["Confirm 'Approve and Close Visit Note'"]
    D --> I["Confirm 'Approve Visit Notes' for N notes"]
    H -->|"Approve and Close"| G["POST /soap-note/:id/approve for each note, in parallel"]
    I -->|"Approve and Close"| G
    G -->|"all ok"| J["For each note: GET note, regenerate Visit Note PDF and missing Visit Summary PDF"]
    J --> K["Success dialog 'Successfully approved and closed N Visit note(s).' then reload"]
    G -->|"any error"| L["HTTP error dialog, no reload"]
    H -->|"Cancel"| A
    I -->|"Cancel"| A
```

### F5. Finalize a visit note (provider)

```mermaid
flowchart TD
    S["Visit Note (Generation): Finalize SOAP Note"] --> P0{"Field pairs ok?"}
    P0 -->|"no"| X0["Error 'Cannot proceed to next step'"]
    P0 -->|"yes"| P1{"Pending saves settled?"}
    P1 -->|"no"| X1["Error 'Changes are still saving'"]
    P1 -->|"yes"| P2{"To Be Decided problems left?"}
    P2 -->|"yes"| X2["Error 'To Be Decided Items Not Resolved'"]
    P2 -->|"no"| P3{"Medication safety ok? (skipped if plan just finalized and unchanged)"}
    P3 -->|"no"| X3["Dialog unsafe / warning / check pending, then Review or Check Medications"]
    P3 -->|"yes"| P4{"All ICD-10 codes billable and valid?"}
    P4 -->|"no"| X4["Dialog 'Non-Billable or Invalid ICD-10 Codes'"]
    P4 -->|"yes"| P5{"Field pairs ok?"}
    P5 -->|"no"| X5["Error 'Cannot finalize Visit note'"]
    P5 -->|"yes"| P6{"Visit note with unlinked orders?"}
    P6 -->|"yes"| D6["Dialog 'Unlinked Orders': Confirm, Link unlinked orders, Cancel"]
    D6 -->|"Link unlinked orders"| X6["Focus the Plan"]
    D6 -->|"Confirm"| F
    P6 -->|"no"| F["Progress 'Finalizing Visit Note...': generate summary PDF and note PDF"]
    F --> C["PATCH visit-workflow-state = SOAPNOTE_CONSULT_COMPLETE"]
    C --> M["Export to Master List flow"]
    M --> V["Completed view: PDFs and 'Sign Visit Note'"]
```

### F6. Order note responding to a result

```mermaid
flowchart TD
    R["Result drawer, notification or PHR result: Create order note"] --> Q{"Current user is a doctor?"}
    Q -->|"no"| SD["Start Order Note dialog: pick provider"]
    Q -->|"yes"| L
    SD --> L["GET report orderables for the result"]
    L --> N{"How many results in the report?"}
    N -->|"0"| Z["Link nothing"]
    N -->|"1"| O["Link it"]
    N -->|"many"| PK["Result link picker: pre-ticked CRITICAL results, Skip or Continue"]
    Z --> CR
    O --> CR
    PK --> CR["POST /soap-note with patientId, doctorId, orderableValueIds"]
    CR --> T["Toast 'Order Note created for patient'"]
    T --> ED["Editor: order-only step 1 with the Responding to card"]
    ED --> FIN["Finalize Order Note: Completed"]
    FIN --> EM["Send to patient dialog (results linked), e-mail status badge"]
```

## Entities

### SoapNote (visit note / order note) — workflow-relevant fields (*from* `GET /soap-note` rows, list projections, code)

| Field | Type | Req | Enum / format | Notes / relation |
|---|---|---|---|---|
| soapNoteId | uuid | ✓ | – | PK |
| soapNoteNumber | int | ✓ | e.g. 5,436 | human "Visit Note #" |
| soapNoteType | enum | ✓ | `STANDARD` · `ORDER_ONLY` · `CLINICAL` | order-only notes skip sign/approve |
| soapNoteState | enum | ✓ | 12 states (F1) | workflow state |
| flowVersion | string |  | e.g. `V3` | `V3` + not order-only → "Finalize Plan" step exists |
| soapVersion | string |  | likely `V1` · `V2` (a V1/V2 enum exists in code) | note format version |
| consultSubType | enum |  | `SICK_VISIT` · `WELL_VISIT` | visit type badge |
| patientType | enum |  | `NEW` · `ESTABLISHED` · `REFERRED` | billing |
| noteDateInt / noteDateTime | int (YYYYMMDD) / datetime |  | – | "Encounter Date" |
| appointmentId | uuid |  | – | → Appointment (null for order notes) |
| patientId / doctorId / clinicId | uuid | ✓ | – | → Patient, Doctor (the note's provider = who may sign), Clinic |
| signedByUserId / signDateTime | uuid / datetime |  | – | set by Sign, overwritten by Re-Sign; projections `signedByUserName`, `signedByUser{fullName}` |
| approvedByUserId / approvalDateTime | uuid / datetime |  | – | set by Approve (= closed); projections `approvedByUserName`, `approvedByUser{fullName}` |
| activeAddendumUserId | uuid |  | – | lock holder of the in-progress addendum |
| activeAddendumStartDatetime (`activeAddendumStartedAt`) | datetime |  | – | addendum start |
| activeAddendumSoapnote | JSON |  | – | server-side draft of the addendum (synced snapshots) |
| soapPdfUrl | storage key |  | `uploads/‹soap-note-report folder›/‹timestamp›.pdf` | Visit Note PDF |
| visitSummaryPdfUrl | storage key |  | `uploads/‹executive-summary folder›/‹timestamp›.pdf` | patient Visit Summary PDF |
| labOrdersPdfUrl / imagingOrdersPdfUrl / referralOrdersPdfUrl / allOrdersPdfUrl | storage key |  | – | order PDFs |
| soapNarration | text |  | – | narration-style note → narration report endpoint |
| visitSummary | text |  | – | AI visit summary paragraph |
| complexityLevel / cptCodeId / cptCodingMethod | enum / uuid / enum |  | `STRAIGHTFORWARD·LOW·MODERATE·HIGH` / – / `COMPLEXITY·TIME·PREVENTIVE` | billing; lists show `soapNoteCptCode.code` and `soapNoteIcd10Codes[{code,name,type}]` |
| isReissue | bool |  | – | order note re-issuing earlier orders |
| resultLinks | list |  | see SoapNoteResultLink | order notes "responding to" results |
| preConsultInterviewDurationMs / consultInterviewDurationMs | int |  | ms | interview timers → dashboards |
| inPerson, includeScreening, hpiMode, activeDraftSection, providersInstructions, consultDialog, preConsultDialog, carePlanCaptured* | various |  | `hpiMode`: `SINGLE_FIELD`… | editor fields (soap-editor section) |

### Service-instance worklist row (projection used by Approval / Completed / Addendums)
`{serviceInstanceId, serviceNumber, appointmentId, createdAt, service{name, serviceType (CONSULTATION…),
consultSubType, serviceCptCode{cptCode{code, description}}}, visit{clinic{name, timezone…}, patient{hospitalNo,
user{fullName, firstName, lastName, phoneNumber}}}, soapNoteCptCode{cptCodeId, code}, soapNoteIcd10Codes[{code, name,
type}], appointment{patient{…}, soapNote{soapNoteId, soapNoteState, signedByUserId, signDateTime, approvedByUserId,
approvalDateTime, noteDateInt, visitSummaryPdfUrl, activeAddendumUserId, activeAddendumStartDatetime,
signedByUserName, approvedByUserName, activeAddendumUserName}}}` + for addendums `{addendumStartDatetime,
addendumStartedByUserId, addendumStartedByName, addendumCurrentState, addendumHistoryId}`; `meta{total, count,
per_page, page, pages}`. Filters: `soapNoteApprovalStatus` (Pending|Approved), `soapNoteSignedStatus`
(Signed|Unsigned), `addendumState` (all|active|saved_cancelled); `searchString` (patient name, MRN, phone).

### AddendumHistory

| Field | Type | Enum | Notes |
|---|---|---|---|
| addendumHistoryId | uuid | – | PK |
| soapNoteId | uuid | – | → SoapNote |
| addendumNumber | int | – | shown "#685"; global sequence |
| currentState (or `action`) | enum | `ADDENDUM_STARTED` · `ADDENDUM_SAVED` · `ADDENDUM_CANCELLED` (also `AddendumStarted/Saved/Cancelled`) | outcome |
| userId / userName | uuid / text | – | who did it |
| startDateTime / endDateTime / createdAt | datetime | – | period |
| snapshots | `{start, end}` | – | full note JSON before/after (`GET …/history/:id/snapshots`) |

### SoapNoteStateTransition

| Field | Type | Notes |
|---|---|---|
| soapNoteId | uuid | → SoapNote (`soapNote{soapNoteNumber, patient{user{fullName}}, appointment{serviceInstance{serviceNumber}}}`) |
| state | enum (F1) | state reached |
| transitionTimestamp | datetime | first time reached ("recorded only once") |

### SoapNoteResultLink (order notes)
`soapNoteResultLinkId`, `orderableValueId` (→ result), `orderableName`, `flagLabel` (`CRITICAL` · `WARNING` · empty),
`collectionTime`, `isReissueSource` (bool), `orderableValue{documentId, documentPdfUrl}` (source report).
Write: `PATCH /soap-note/:id/result-links {orderableValueIds[]}`.

### Order-note e-mail
Status map `GET /reports/order-note-email-status?soapNoteIds=a,b` → `{‹soapNoteId›: "SENT"|"PENDING"|"FAILED"}`; send
request `{recipientEmail, patientMessage, attachments: ("visit-summary"|"lab"|"imaging"|"referral")[]}` → `{sentTo}`.

### Responding order note (row of #7b)
`soapNoteId, soapNoteState, noteDateInt, doctorName, linkedOrderableNames[], orderNames[], emailStatus, canEdit`.

### Supervising KPI (`GET /soap-note/supervising-kpi/:userId`)
`averageSigningTimeFormatted, totalSoapNotes, soapNotesWithData, pendingSoapNotes{unsignedCount},
inProgressSoapNotes{inProgressCount}`.

### Notifications (reference types used by this module)
`ADDENDUM` ("Addendums", post_add, #7E57C2; data `{soapNoteId}`, message) → note + addendum history;
`SOAP_NOTE_PLAN_FINALIZED` ("Plan Finalized", task_alt, #1565C0; data `{soapNoteId}`) → note.

### Permission and role inputs
Permissions as in the Overview table; JWT user `{userId, roles[], permissions[], serviceInstanceTransitions}`; roles
relevant here: `SUPER_ADMIN`, `HEALTHCARE_PROVIDER`, `SUPERVISING_PROVIDER`, `NOTE_CLOSER`, `NURSE_RN`, `RECEPTIONIST`,
`AUDITOR`.

## Reusable elements

Kit elements used by this module: `pageHeader` (banner variant with meta line), `tabs` (pill chips with counts),
`filters` (chip bar), `dataTable` (selection, sort, row actions, empty line, phone cards), `status` (Pending/Approved,
Signed/Unsigned, addendum states, e-mail status, Read-only), `emptyState`, `pagination`, `dialog`, `accordion`
(history), `field` (reason, message), `choice`/`multiple` (attachments, mode radio), `combobox` (provider picker),
`avatar` (signer/approver), `countdown` (waiting-time / SLA chip), `steps` (workflow progress). New generic elements:

### NEW: approvalInbox (list + preview pane + approve / reject-with-reason)
- **Purpose:** a review queue where an approver works through items that someone else produced: see the list, read
  the item without leaving the queue, approve or send back with a reason, singly or in bulk. Replaces the
  reference app's list-only page that forces opening each note in a separate screen and has no reject.
- **Key props:** `source` (entity + query, server paging), `tabs` (e.g. Pending · Approved · Returned, with live
  counts), `columns` (compact: subject, owner, created, waiting-for, key codes, status), `preview` (renderer for the
  selected item — e.g. a `documentViewerCard` or a read-only record view), `actions` (`approve`, `reject` with
  `reasonRequired`, `open`, custom), `bulk` (allowed actions on selection + max batch size), `canAct(item)` (row-level
  permission, e.g. own vs others), `sla` (thresholds → tone of the waiting chip), `filters` (owner/provider, date
  range, clinic, type), `keyboard` (j/k next/prev, a approve, r reject, o open), `confirm` (texts per action, optional
  "don't ask again for bulk").
- **Variants:** split (list left, preview right — desktop default), stacked (preview as a drawer/sheet on tablet and
  phone), compact table-only (for admins), single-item "focus mode" (approve → next automatically).
- **States:** loading (skeleton rows + preview placeholder), empty per tab ("Nothing waiting for approval"), no-match
  search (with counts that match the filter), error with retry, item locked/being edited by someone else (disabled
  actions + reason), stale item (changed since loaded → refresh prompt), bulk partial failure (per-item result list:
  "8 approved, 2 failed — retry"), read-only auditor.
- **a11y:** list is a `grid`/`listbox` with `aria-selected`; preview region `aria-live="polite"` announces the
  selected item; actions reachable by keyboard with visible shortcuts; confirmation dialogs trap focus and return it
  to the next item; counts announced on tab change; colour never the only status cue.
- **Reused by:** visit-note approval; patient reports review (`app-patient-report-approval-panel` with its reject
  reason); custom catalog additions review ("Catalog Additions"); inbound fax review; official-letter sign-off;
  timesheet/leave approvals; HAVEN booking requests (accept / decline with message); ShopCart return/refund requests.

### NEW: versionHistoryDiff (versioned-document history + diff dialog)
- **Purpose:** show every revision/amendment of a document — who, when, outcome — and what changed, field by field,
  readable by humans. Replaces "Addendum history" (accordion of #n entries with raw, upper-case field paths) and the
  "Local changes summary".
- **Key props:** `versions[]` ({id, number, author, startedAt, endedAt, outcome (`saved|cancelled|in_progress`),
  reason}), `loadDiff(versionId)` (lazy → `{before, after}` or a change list), `labelFor(path)` (maps internal paths
  to human labels, e.g. "Plan › Medications › ‹drug› › Frequency"), `groupBy` (section), `view` (`changes` list |
  `side-by-side` | `inline document`), `filter` (outcome, author, only-changed), `compareTo` (any two versions),
  `onRestore?` (where allowed).
- **Variants:** dialog (as today), side sheet next to the document, full page "History" tab; compact "changes since
  last signature" banner for reviewers.
- **States:** loading list, loading diff per version, no versions ("No addendum history for this note."), version with
  no changes ("No field changes recorded"), diff load error with retry, in-progress version (live, by another user).
- **Change row anatomy:** label path; kind chip (Added / Removed / Changed) with icon + colour + text; old → new values
  (strikethrough for removed, emphasis for added); long text shows a word-level diff.
- **a11y:** accordion headers are buttons with `aria-expanded`; change kinds are text, not only colour; diff tables
  have headers "Before"/"After"; keyboard navigation between versions.
- **Reused by:** addendum history and in-progress addendum summary; audit logs (Settings › Audit Logs); patient
  demographic change history; settings/permission change history; contract or letter revisions; HAVEN listing edit
  history; any "who changed what" panel.

### NEW: signatureStep (signature / attestation step)
- **Purpose:** turn "sign" into a deliberate, attributable act: show what is being signed, an attestation statement,
  re-authentication when required, and the resulting signature block — replacing the reference app's unconfirmed
  one-click "Sign Visit Note".
- **Key props:** `document` (summary of what is signed: patient, encounter, codes, page count, link to full preview),
  `attestation` (text, e.g. "I attest that I personally performed… and this note is accurate"), `reauth`
  (`none|pin|password|otp`), `mode` (`sign` | `re-sign` | `sign-and-close` | `co-sign`), `preflight` (results of the
  checks that must pass first — see preflightChecklist), `onSigned` → signature `{signerId, signerName, credentials,
  signedAt, reason?}`, `signatureBlock` (render variant for documents/PDFs).
- **Variants:** inline step at the end of a wizard; dialog; "sign & close" (signer may also approve); co-signature
  (supervisor countersign); re-sign after amendment (shows "changes since last signature").
- **States:** blocked (preflight failures listed), ready, signing (progress), signed (block with name/date, read-only
  document), failed (error + retry), signature invalidated (document changed after signing → "Re-sign required"
  banner).
- **a11y:** attestation checkbox must be explicitly checked; focus moves to the re-auth field; success announced;
  the sign button names the action and the document ("Sign visit note for ‹patient›").
- **Reused by:** visit notes and order notes; official letters / work notes (`OFFICIALLETTER_SIGN_RECORD`); consent
  forms; care plans; e-prescriptions; HR documents; contract acceptance in other apps.

### NEW: documentStateBanner
Lifecycle banner for a record: state (Draft / Completed / Signed / Closed / Amending), "Signed by ‹name› on ‹date›",
"Approved by …", lock owner ("Addendum in progress by ‹name› since ‹time›"), and the allowed next actions (Start
addendum, View history, Close). Tone follows the state (neutral/success for closed — not alarm red; warning for
locks). Reused by any record with a sign-off lifecycle (letters, invoices, orders, listings).

### NEW: workflowActionBar
The state- and role-aware cluster of primary actions in a record header (Finalize, Sign / Re-sign / Sign & close,
Approve & close, Start addendum…) with: one primary action at a time, disabled actions showing their reason
(tooltip + `aria-describedby`), overflow menu for secondary actions, confirmation hooks, busy states. Reused by
encounter, invoice, order and booking headers.

### NEW: sandboxModeBar + changeSetDialog
A sticky bar that announces an isolated editing mode ("Addendum mode"), shows a live summary of local changes
("3 changes · Medications, Labs"), the draft-sync status ("Draft saved 10:42"), and commit/discard actions with
confirmation summarising the changes; the dialog lists grouped changes with drill-down. Reused by amendments,
"edit published item" drafts, bulk-edit sessions, pricing changes awaiting publish.

### NEW: preflightChecklist
Runs and shows all blocking checks before a commit at once (pending saves, unresolved problems, medication safety,
billable codes, required pairs, unlinked orders), each with severity, count, "Fix" deep link and, where policy allows,
"Continue anyway" with a reason. Replaces sequential pop-ups. Reused by finalize/sign, checkout, publish flows.

### NEW: documentViewerCard
Card/pane for a generated document: title, "generated at", stale indicator ("Out of date — note changed after this
PDF"), actions (Generate / Regenerate, Full screen, Download, Print, Open in new tab, E-mail to patient), embedded
viewer, and states (generating with real progress, error with guidance per role, empty with CTA, read-only).
Reused by visit summary / visit note / order PDFs, letters, invoices, reports.

### NEW: confirmDialog, reasonDialog, progressDialog, errorDetailsDialog (dialog presets)
- **confirmDialog:** icon + tone (primary/warn), title, message, optional content items and footnote, 2–3 buttons
  (Cancel / secondary / confirm), returns the choice (used for approve, close, start/save/cancel addendum, finalize
  plan, unlinked orders).
- **reasonDialog:** context list + required reason textarea with counter and validation ("Reason is required.").
- **progressDialog:** blocking progress with steps and real completion; safe cancel semantics.
- **errorDetailsDialog:** human message + collapsible technical log ("View error log").

### NEW: sendDocumentDialog
Recipient (prefilled, editable with validation), message (templates), attachments checklist, preview, delivery
status badge (Emailed / Sending / Failed) and history. Reused by after-visit summary, order-note e-mail, letters,
invoices, receipts.

### NEW: stateTimelineTable
One row per record, one column per workflow state with first-reached time and the duration since the previous state,
bottleneck highlighting, filters (owner, date, state), and correct paging by record (not by event). Reused by
appointment/service state history, order lifecycle, ticket lifecycles.

### NEW: linkedRecordsBar (+ flagChip)
Compact bar listing the records the current one responds to (results with CRITICAL/WARNING flags, collected date,
"View report"), with Edit (picker) and Remove (confirm). Reused by order notes, follow-up tasks, messages linked to
results.

### NEW: rowActionMenu
Per-row action menu opened by a visible ⋯ button (and right-click), items computed per row with disabled reasons;
must not hijack row selection (in the reference app a row click both selects and opens the menu).

### NEW: recordHeader
Sticky record header for clinical records: identity (name, age · sex, MRN chip, info hover card), context badges
(visit type, screenings count, Read-only with the reason), a vitals/facts chip row with trend arrows and abnormal
tone, and a right-aligned action cluster (workflowActionBar + document menus); collapsible second row, pin. Reused
by the visit-note editor, encounter, order note, PHR and letter composer headers.

### NEW: actionMenu
Click/hover menu attached to a button with sections, item icons, disabled items with reasons, async loading/empty/error
states inside the panel ("Loading documents…", "No documents yet") and keyboard support. Used for ⋮ More actions
(addendums), Documents ▾, PHR ▾, Labs ▾.

### NEW: searchInput
Single search field with icon, clear button, debounce and an optional scope hint ("patient name, MR #, or phone");
one per list (the reference app duplicates it in the hero and the card).

### NEW: splitPane
Two resizable panes with a keyboard-accessible separator (`role="separator"`, `aria-valuemin/max/now`), min/max
widths, collapse of one side, and a persisted ratio per user (the reference app stores `formPercent` in the user UI
preferences). Used by the editor form/preview layout and order-only step 1 (transcriber / plan).

## Open questions

1. **Server-side effects of sign / approve / addendum** (look-only, never executed): whether approve sends any
   notification or e-mail, creates a claim (`CLAIM_READY` "Claim Alerts") or moves the service instance to CLOSED;
   whether sign notifies approvers; whether a `SOAPNOTE_CLOSED` row is written to the state-transition table (none
   seen on the first pages). All marked *(inferred)* above.
2. **Approve permission on the server:** the inbox lets any `SOAPNOTE_ACTION_APPROVE_OWN` holder approve any row;
   whether the API rejects other providers' notes without `SOAPNOTE_ACTION_APPROVE_OTHER_PROVIDERS` could not be
   tested. No NOTE_CLOSER or SUPERVISING_PROVIDER session was available — approver UI was observed only through SA's
   bypass.
3. **"Sign & Close" labels** were not observed (no test user strictly holds `SOAPNOTE_ACTION_APPROVE_OWN`); behaviour
   is from code and the permission description ("signing also closes them").
4. **Signature invalidation:** whether editing a signed (not yet approved) note clears `signedByUserId` server-side or
   only relies on the provider pressing Re-Sign; signed notes were seen in earlier editing states, suggesting the
   signature survives re-editing.
5. **How notes become Cancelled** (appointment/service cancellation on the server is assumed) and whether cancelled
   signed notes should stay in the approval queue (they do today).
6. **Addendum confirmations not opened in the browser:** "Save Addendum" (click blocked by the guard) and "Cancel
   Addendum" (not attempted, to avoid any chance of recording a cancellation); texts are from code. The
   start-addendum confirmation and the history/summary dialogs were opened and closed.
7. **E-mail dialogs not opened:** every "Send" click is blocked by the guard; "Send After Visit Summary" and "Send to
   patient" are documented from code. Delivery status values beyond SENT/PENDING/FAILED and retry rules are unknown.
8. **PDF regeneration on view:** opening a note whose stored PDFs are missing triggers report GETs that render and
   store new PDFs, even for read-only viewers (*from code*); these calls were blocked during exploration, so whether the
   server permits them for read-only roles is unknown.
9. **`CLINICAL` note type** (third value of `soapNoteType`) never appeared in the lists; its purpose is unknown.
10. **Addendum time limits / expiry:** none in the client; whether the server auto-cancels stale addendums is unknown
    (88 addendums were "In progress" in the test clinic).
11. **State-transition write endpoints** (`POST/PATCH/DELETE /soap-note-state-transition`, permissions held by RC and
    MA) have no UI; whether anything else uses them is unknown.
12. **Order-note approval:** order-only notes cannot be signed or approved in these screens; whether they are closed by
    another mechanism (e.g. automatically on completion, or on the Order notes screen) is not visible.
13. The settings tab and `/dashboard/stats` show the same table; which one is intended to survive is unclear.
14. Session note: all four saved sessions were valid; the backend intermittently returned HTTP 502 during exploration
    (lists then show the generic error dialog), which delayed but did not block any capture.
