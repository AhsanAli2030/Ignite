# Encounters, services, payments, claims and patient report review

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Source: look-only exploration of the reference app (4 roles, guarded browser) plus its compiled front-end code.
> Facts marked *(from code)* were read from the bundle, *(observed)* were seen on screen, *(inferred)* are deductions.
> Role columns: **SA** = Super admin, **RC** = Receptionist, **MA** = Medical assistant (role `NURSE_RN`),
> **HP** = Healthcare provider. No personal data is reproduced; formats are described instead.

## Overview

This module group is the **front-desk-to-billing spine** of the clinic:

1. **Encounters** (`/dashboard/visits`, entity `visit`) — one record per patient per clinic day ("Encounter" in the UI,
   `visit` in the API). Reception finds a patient, presses **Start encounter** and a visit + an empty **invoice** are
   created. The encounter is the container for everything billable that happens that day.
2. **Services** (`/dashboard/service-instances`, entity `service-instance`) — every billable line attached to an
   encounter: a consultation (which owns an appointment and a SOAP/visit note), a lab, imaging, procedure,
   vaccination or "other" service. Each service instance has its own **state machine**
   (NEW → CONFIRMED → IN_PROGRESS → COMPLETE → CLOSED, plus DECLINED / CANCEL / ERROR) and an **invoice item**
   (unit price, quantity, copay/patient responsibility, deductible, insurance part). The Services page is the
   clinical work queue: MA and provider land here and resume pre-consult / consult from it.
3. **Payments** — inside the encounter dialog: manual **payment records** (cash, card, cheque… against one service
   line), **online payment intents** (a payment link by e-mail/SMS, or a push to a Square / Stripe card reader),
   pending-payment banners, printable invoice bill and per-payment receipts.
4. **Claims** — insurance claim generation per encounter (clearing-house integration "EZClaim"), a calculated
   **claim status** per encounter (No claim yet → Ready to bill → Claim generated), eligibility checks (TriZetto, in
   the insurance form) and a per-appointment claim path from the CPT panel.
5. **CPT / billing codes** — the CPT selector inside the visit note (sick: complexity- or time-based E/M; well:
   age-based preventive codes), the CPT panel, the "choose a billable ICD-10 code" dialog and the
   "complexity reason" dialog. Their *editing* lives in the visit-note editor (another group); this section
   documents their billing rules.
6. **Patient Report Review** (`/dashboard/patient-report-review`) — a queue of reports uploaded by patients from
   the portal ("drafts"); staff link each report to the clinic's orders (or create external results), extract
   values (AI-assisted) and approve/reject per order.

How it connects: Patients (search, registration wizard, intake form, insurance) feed the encounter; Scheduling feeds
booked appointments into it; the visit-note editor (pre-consult/consult, SOAP, orders, CPT) is opened from a
consultation service; Orders/results (orderable values, specimens, order notes) hang off lab/imaging/procedure
services; Reports/dashboards read encounters, services and payments (journey timing, payment summaries); Settings
own the service catalog, CPT pricing, payment methods and payment devices.

## Screen inventory

| Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Patient Encounters (work list) | `/dashboard/visits`, nav "Encounters"; RC landing page | ✓ | ✓ | ✓ | ✓ | page |
| Start encounter (action) | "Start encounter" on the work list after picking a patient | ✓ | ✓ | ✓ | ✓ | action → dialog |
| Encounter dialog (Edit / View Encounter) | row "Resume", row menu "Open Encounter"/"View Encounter", Services row menu "View Encounter", pending-payments row, Start encounter | ✓ | ✓ | ✓ (payments locked) | ✓ (payments locked) | full-screen dialog |
| ├ Patient card + pending-payments banner + last-seen banner | top of encounter dialog | ✓ | ✓ | ✓ | ✓ | panel |
| ├ Encounter toolbar (Generate Claim, View Insurance Data, Close Encounter) | encounter dialog | ✓ | ✓ | ✓ | ✓ | toolbar |
| ├ Services table (embedded) + due totals strip | encounter dialog | ✓ | ✓ | ✓ | ✓ | table |
| ├ Pending Online Payments table | encounter dialog | ✓ | ✓ | ✓ (read-only) | ✓ (read-only) | table |
| ├ Payment Records table + paid/balance strips | encounter dialog | ✓ | ✓ | ✓ (read-only) | ✓ (read-only) | table |
| └ Encounter Notes (autosave) | encounter dialog | ✓ | ✓ | ✓ | ✓ | field |
| Service dialog v2 — Add Appointment / Add Lab/Other / Add Booked Appointment / Add <order type> / Edit / View | encounter toolbar buttons; Services row menu Edit/View | ✓ | ✓ | ✓ | ✓ | dialog |
| ├ Appointment date mismatch confirm | Save in service dialog when appointment date ≠ encounter date | | | | | confirm |
| ├ Add ICD-10 Code search | service dialog | | | | | dialog |
| ├ Create external provider | "+" next to External Provider | | | | | drawer |
| └ Fetch CPT price / Recalculate deductible / Refresh copay confirms | refresh icons in service dialog | | | | | confirm |
| Add Booked Appointment picker | encounter "Add Booked Appointment" | ✓ | ✓ | ✓ | ✓ | dialog |
| Select Order Type (add/link order) + "Ready All … Orders" | encounter "Add Order"; service dialog "Link Order" | ✓ | ✓ | ✓ | ✓ | dialog |
| Add Payment Record | encounter "Add Payment" (PAYMENT_CREATE_PAYMENTRECORD) | ✓ | ✓ | – | – | side drawer |
| Add Online Payment (payment link / card reader) | encounter "Add Online Payment" | ✓ | ✓ | – | – | dialog |
| Send payment e-mail / SMS confirms, SMS-blocked fallback | online payment save / row menu | | | | | confirm |
| Online Payments popup (legacy container) | *(from code)* `app-online-payment-popup` | | | | | overlay |
| Invoice bill / payment receipt PDF viewer | "Print Invoice Bill"; payment row "View Receipt" | ✓ | ✓ | – | – | dialog |
| Pending Payments | "View" on the patient card's pending banner | ✓ | ✓ | ✓ | ✓ | dialog |
| Claim Generation (encounter) | encounter "Generate Claim" | ✓ | ✓ | ✓ | ✓ | dialog |
| Insurance Data (snapshot) view | encounter "View Insurance Data" | ✓ | ✓ | ✓ | ✓ | dialog |
| Update encounter insurance | patient card "Update Insurance" (past encounters) | ✓ | ✓ | ✓ | ✓ | dialog |
| Close Encounter confirm / Hide Encounter confirm | encounter toolbar / work-list row menu | ✓ | ✓ | ✓ | ✓ | confirm |
| Services (work queue) | `/dashboard/service-instances`, nav "Services"; MA & HP landing | ✓ | ✓ | ✓ | ✓ | page |
| Services row menu (state, payment mode, clinical shortcuts) | row "…", row click | ✓ | ✓ | ✓ | ✓ | context menu |
| State-change confirm + Cancel Service reason | row menu Mark as Decline/Error/Cancel | ✓ | ✓ | ✓ | ✓ | confirm + dialog |
| Export CSV confirm | Services "Export CSV" | ✓ | ✓ | ✓ | ✓ | confirm |
| Result details drawer | Services row menu "View/Edit result details" | ✓ | ✓ | ✓ | ✓ | drawer |
| Order PDFs | Services row menu "View Order PDFs" | ✓ | ✓ | ✓ | ✓ | dialog |
| Visit summary PDF | Services row menu "Open Visit Summary" (new tab) | ✓ | ✓ | ✓ | ✓ | new tab |
| Share patient telehealth link (copy / e-mail / SMS) | Services row submenu | ✓ | ✓ | – | ✓ | submenu |
| CPT panel + appointment Claim Generation | visit-note editor | | | | | panel / dialog |
| CPT code selector (sick / well), CPT header, complexity reason, billable code options | visit-note editor | | | | | panels / dialogs |
| Patient Report Review (list) | `/dashboard/patient-report-review`, nav "Patient reports" | ✓ | – | ✓ | ✓ | page |
| Report approval panel (2-step wizard) + reject reason | row "Open" | ✓ | – | ✓ | ✓ | panel / dialog |
| Report document delete | PHR orders & results row (super admin) | ✓ | – | – | – | dialog |
| Order notes from this report | result drawer / approval context | | | | | dialog |
| PHR "Encounters" tab (legacy call encounters) + Create Encounter + Encounter Details | PHR → Encounters | ✓ | ✓ | ✓ | ✓ | table / drawer / dialog |
| Patient journey timing cards + details | stat dashboard | ✓ | ✓ | ✓ | – | cards / dialog |
| Last-seen provider cell / banner | patient lists, patient card | ✓ | ✓ | ✓ | ✓ | cell |
| Triage score / EWS / escalation cells | RPM work list | | | | | cells |

(– = hidden or denied for that role; blank = not role-gated beyond the opener.)

## Patient Encounters (work list)

- **Route / entry:** `/dashboard/visits` (component `VisitTableComponent` = `visit-table`, guard `VIEW_ENCOUNTERS`).
  Reached from the top nav "Encounters" (all four roles); it is the receptionist's landing page. The same
  `visit-table` is reused with `filterParams`/`readOnlyMode` inputs elsewhere *(from code)*.
- **Roles:** all four see the page (all hold `VIEW_ENCOUNTERS`).
  - "+ New patient" is disabled in read-only (audit) mode or when the user lacks `SERVICEINSTANCE_CREATE_RECORD`
    ("encounterReadOnly"); "Start encounter" additionally needs a selected patient whose registration is complete.
    All four test roles hold `SERVICEINSTANCE_CREATE_RECORD` (SA by bypass) so the toolbar is identical.
  - Row menu: "Open Encounter" (edit icon) vs "View Encounter" (eye icon) when read-only/encounterReadOnly;
    "View PHR" only with `PHR_ACCESS` (SA bypass; RC, MA, HP hold it); "Hide/Unhide Encounter" only when not
    read-only **and** the encounter is empty (no services, no invoice items, no payment records).
  - The encounter dialog opens in **payments-only mode** for a user who lacks `SERVICEINSTANCE_CREATE_RECORD` but has
    `PAYMENT_CREATE_PAYMENTRECORD` (a billing clerk profile) — none of the 4 test roles *(from code)*.
- **Purpose:** "Find a patient, then start or resume their visit." — a day sheet of encounters for the selected
  clinic, with the entry point to create today's encounter.
- **Layout (observed):** dark navy hero band: H1 "Patient Encounters", subtitle "Find a patient, then start or resume
  their visit.", right-aligned meta "<Clinic name> · <Wkd, Mon D>" (browser-local date). Inside the hero a toolbar:
  wide patient search (search icon, placeholder "Search patient by name, MR #, or phone"), ghost button
  "+ New patient" (tooltip "Add New Patient"), primary button "▶ Start encounter" (disabled grey until valid). When a
  patient is picked, a **patient card** appears between hero and table (same `app-patient-card` as in the encounter
  dialog). Below: a white card with a filter bar (date-mode chips "Today" / "Custom range" / "All", period
  navigator "‹ Oct 29, 2026 ›", dashed "+ Status" and "+ Claim status" chips, right-aligned "Filter encounters"
  search box with a clear "×"), then the table, then a footer "Showing 1–10 of 2,333 encounters · Per page [5|10|25|50] ‹ ›".
  A floating "Messaging" widget overlaps the bottom-right of the table.
- **Data shown (columns, from code + observed):**

  | Column | Content / format | Source field | Sort | Filter |
  |---|---|---|---|---|
  | ENCOUNTER # | zero-padded number, e.g. `02984` (pad pipe), "N/A" if none | `visitNumber` | – | – |
  | PATIENT NAME | full name | `patient.user.fullName` | – | – |
  | MR # | medical record number, format `AAA-0000000` | `patient.hospitalNo` | – | – |
  | PHONE NUMBER | 10 digits, country code stripped | `patient.user.phoneNumber` | – | – |
  | ENCOUNTER DATE | `MM/DD/YYYY` from an integer date `YYYYMMDD` | `visitDateInt` | ✓ (only sortable column) | – |
  | CLINIC | clinic name | `clinic.name` | – | – |
  | STATUS | raw enum text `OPEN` / `CLOSED` (no pill) | `status` | – | via "+ Status" chip |
  | SERVICES NAME | comma-joined service names (duplicates repeated, e.g. "pain, pain"), "N/A" if none | `serviceInstances[].service.name` | – | – |
  | NOTES | encounter notes or "N/A" | `notes` | – | – |
  | CLAIM STATUS | `app-claim-status-cell`: green pill "READY TO BILL", blue pill "CLAIM GENERATED", else grey plain text "No claim yet" | `calculatedClaimStatus` (`Ready` / `Claim Generated` / `-`) | – | via "+ Claim status" chip |
  | ACTIONS | "Resume" button + "⋯" (More actions) | – | – | – |

  Header captions are upper-case; all headers carry a sort affordance but only Encounter Date is declared sortable.
  Each data row is followed by a hidden detail row (table supports expandable rows; unused here).
- **Fields / filters:**

  | Label | Control | Behaviour | Options | Default |
  |---|---|---|---|---|
  | Search patient by name, MR #, or phone | async autocomplete (`api-select-v2`, `GET /patients?…`), shows name + phone | picking a patient loads the patient (`GET /patients/:id`) and insurance status, switches the date mode to **All**, clears the text filter and lists only that patient's encounters (`GET /visit/patient/:patientId?…`, default sort `updatedAt desc`) | patients of the clinic | empty |
  | Today | chip (aria "Use today") | selects clinic-today; shows period navigator | – | **active** |
  | Custom range | chip (aria "Use custom date range") | turns into two date inputs (mm/dd/yyyy, read-only text + calendar toggle) "… to …"; first switch pre-fills last 30 days | – | – |
  | All | chip (aria "Show all dates") | removes the date filter; hides the navigator | – | – |
  | ‹ / › | icon buttons (aria "Previous period" / "Next period") | ±1 day (or shifts a range keeping its length) | – | – |
  | period label | button (aria "Select date, currently <date>") | opens a month calendar (date picker) | – | clinic today |
  | + Status | chip → menu | sets `filters.status=[X]`; chip turns solid and shows the **raw value** (`OPEN`) | Any status · Open · Closed | Any |
  | + Claim status | chip → menu | sets `filters.claimStatus=[X]`; chip shows friendly label | Any claim · No claim yet (`-`) · Ready to bill (`Ready`) · Claim generated (`Claim Generated`) | Any |
  | Filter encounters | text box, 300 ms debounce, "×" clear | sends `searchString` | – | empty |
  | Per page | native select | page size | 5, 10, 25, 50 | 10 (but the select shows "5" — display bug) |

  The visit status enum also contains `CANCELLED`, which the filter menu does not offer *(from code)*.
- **Actions:**
  - **Resume** (row primary button) → opens the **Encounter dialog** in edit mode (or view mode for
    read-only/encounterReadOnly users) *(observed)*. Flow tag "View Visit / Open Encounter".
  - **Row click** anywhere → opens the same context menu at the pointer (table default `rowClickOpensContextMenu`).
  - **⋯ → Open Encounter / View Encounter** → same as Resume.
  - **⋯ → View PHR** → opens `/dashboard/new-phr/<patientId>` in a **new browser tab**; error toast "Invalid PHR data"
    if the row has no patient.
  - **⋯ → Hide Encounter** (only for empty encounters) → confirm (warning style) title "Hide Encounter", text "Are
    you sure you want to hide this encounter? This action cannot be undone.", buttons Hide / Cancel →
    `PATCH /visit/:id/toggle-hide` → toast "Encounter hidden successfully". **Unhide Encounter** has no confirm.
    Guard toast if not empty: "Cannot hide encounter that has services or payments. Only empty encounters can be
    hidden." (the dialog text says "cannot be undone" although Unhide exists — inconsistent copy).
  - **+ New patient** → opens the patient registration wizard full-screen (95vw × 95vh; steps "1 Patient
    Information · 2 Insurance Information · 3 Pharmacy Information · 4 Consent & Signature · 5 How did you hear
    about us?", buttons "Save as Draft" / "Next" — owned by the Patients group). On close, if a patient was
    created it is auto-selected in the search box.
  - **Start encounter** → see next section.
- **States:** loading spinner in the table; empty: magnifier-off icon + "No encounter records found", footer
  "Showing 0 of 0 encounters"; HTTP errors → error dialog (`showHttpError`). Start button shows a spinning refresh
  icon while creating. Tooltip on Start: "Please select a patient first" → "Validating patient information..." →
  "Please ensure patient information is complete before starting visit" → "Start the patient visit" →
  "Visit has already been started" / "Starting visit...". Today mode on the test clinic shows no rows because the
  clinic's time zone is UTC+14 (the navigator shows *tomorrow* relative to the hero date — see UX notes).
- **API:**
  - `GET /visit?page&per_page[&searchString][&sort&order]&filters={"visitDate":[YYYYMMDD,YYYYMMDD],"status":["OPEN"],"claimStatus":["Ready"]}` →
    `{records:[{visitId, visitNumber, visitDateInt, status, notes, isHidden, patientId, clinicId, ezClaimId,
    insuranceSnapshot(JSON string), patient{patientId, hospitalNo, user{fullName, phoneNumber}}, clinic{name},
    serviceInstances[{serviceInstanceId, appointmentId, serviceInstanceState, modeOfPayment, serviceNumber,
    service{name, serviceType, serviceCptCode{cptCode}}, appointment{soapNote{approvedByUserId, cptCode}}}],
    invoice{invoiceId, _count{items, paymentRecords}}, calculatedClaimStatus}], meta{total, count, per_page, page, pages}}`.
    Re-queried when the global clinic switcher changes.
  - `GET /visit/patient/:patientId?…` (patient-scoped list), `GET /patients/:id`, `GET /patients/:id/insurance-status-all[?visitId]`.
  - Writes *(from code)*: `POST /visit {patientId}` (start), `PATCH /visit/:id/toggle-hide`.
  - Also on page load: `GET /ezclaim/loadPayers` (clearing-house payer list warm-up, `{success}`).
- **Rules:**
  - Start encounter is allowed only when a patient is selected **and** the patient form is "valid" (registration
    complete per `patientValidityService`); a second click while creating shows "Visit is already starting...".
  - "Empty encounter" = no service instances and invoice has 0 items and 0 payment records → only these can be hidden.
  - Date filter is sent as an inclusive pair of integer dates in the **clinic** time zone.
- **UX notes:**
  - Two different "today"s on one screen (hero shows browser date, navigator shows clinic date) → confusing when the
    clinic is in another time zone; the default "Today" view looked empty.
  - Status column is a bare enum (`OPEN`) while claim status is a coloured pill; the Status chip echoes the raw enum.
  - Row click opens a context menu instead of opening the record — surprising; "Resume" duplicates "Open Encounter".
  - Patient search (top) and "Filter encounters" (table) are two different searches with different semantics.
  - Per-page select displays a value different from the real page size.
  - Services column repeats names ("pain, pain") with no state; no totals/balance/provider columns; no indication of
    unpaid balance or pending payments at list level.
  - Hidden encounters are filtered server-side but there is no "show hidden" toggle.
- **Kit mapping:** hero → `pageHeader` (banner variant, meta on the right); patient search → `combobox` (entity
  search with secondary line); "+ New patient"/"Start encounter" → `pageHeader.actions`; date mode chips + navigator
  → **NEW: datePeriodPicker** (today / day stepper / range / all); "+ Status", "+ Claim status" → `filters` (chip bar
  variant); table → `dataTable` with `status` cells; claim cell → `status` (pill); empty → `emptyState`; footer →
  `pagination`; row menu → **NEW: rowActionMenu**; patient card → `facts` + `avatar` + `status` chips.

### Start encounter (action, no dialog of its own)

- **Entry:** "▶ Start encounter" on the work list (button tag `data-flow-name="Create Visit"`).
- **What happens *(from code; never executed)*:** `POST /visit {patientId}` → response `{visitId, invoice{invoiceId}, …}`;
  success toast "Visit Created for Patient <name>"; the new encounter is immediately opened in the **Encounter
  dialog** (edit mode). Failure toast "Error Creating Visit for Patient <name>". No date/clinic/provider is asked:
  the server stamps clinic (from the clinic switcher) and today's clinic date. An invoice is created with the visit.
- **Guards:** patient selected; registration complete (else toast "Please ensure patient information is complete
  before starting visit"); not already starting. The dialog's legacy "Add New Encounter" title exists for a
  create-mode form that is not reachable from this screen.
- **Rules / gaps:** nothing prevents a second encounter for the same patient on the same day (the list shows
  same-day duplicates for one patient in test data) *(observed)*.

## Encounter dialog (Edit / View Encounter)

- **Route / entry:** no route — a full-screen Material dialog (`visit-form` wrapping `app-visit-form-interface`,
  95vw × 95vh, `disableClose: true` so Escape/backdrop do nothing). Opened from: work-list row "Resume", row menu
  "Open Encounter"/"View Encounter", "Start encounter" (just-created visit), Services row menu "View Encounter",
  the pending-payments dialog (click an encounter), PHR orders/results "view encounter" *(from code)*.
  Data passed: `{isEditMode, isViewMode, paymentsOnlyMode, editItem: visit, patient}`; the dialog refetches
  `GET /visit/:id` when reloaded.
- **Roles / modes:**
  - **Edit** (SA, RC, MA, HP — all hold `SERVICEINSTANCE_CREATE_RECORD`): all toolbar buttons available.
  - **View** (`isViewMode`: audit read-only users or users without `SERVICEINSTANCE_CREATE_RECORD`): form disabled,
    "Add …" buttons disabled with tooltip "View Mode", notes disabled, Generate Claim/Print disabled with "View Mode".
  - **Payments-only** (no `SERVICEINSTANCE_CREATE_RECORD` + has `PAYMENT_CREATE_PAYMENTRECORD`): view mode, but
    payment buttons, invoice print and claim stay enabled ("billingViewLocked" = view && !paymentsOnly).
  - **Payments locked** when `billingViewLocked` **or** the user lacks `PAYMENT_CREATE_PAYMENTRECORD` → "Add Payment",
    "Add Online Payment" disabled with tooltip "You do not have permission to manage payments" (MA and HP), payment
    tables read-only (no row actions).
  - `canEditEncounter` = not view, not read-only, has `SERVICEINSTANCE_CREATE_RECORD` → gates notes and Close Encounter.
- **Purpose:** the encounter "chart" for billing: who the patient is and which insurance applies, every service
  delivered today, what is due by payer bucket, what was paid, online payment requests, claim generation and closing.
- **Layout (observed, top → bottom):**
  1. **Header bar** (white, blue underline): square icon (edit_note when editing, medical_services otherwise), title
     "**Edit Encounter (NNNN) - <Patient name> (MR#: AAA-0000000)**" in sky-blue; badge "Encounter Date: MM/DD/YYYY";
     right side round icon buttons: **link** (aria "Copy patient meeting link", only when a service has an
     appointment), **refresh** ("Refresh payment tables"), **close** ("Close dialog"). In view mode the code renders
     both "Edit Encounter (…)" and "View Encounter (…)" because edit and view flags are both true (likely bug).
  2. **Patient card** (`app-patient-card`, see below).
  3. **Encounter toolbar** (grey band): primary **Generate Claim** (payments icon), outlined **View Insurance Data**
     (eye), red **Close Encounter** (lock) — shows "Encounter Closed" + lock when closed; spinner while closing.
  4. **Services** band (solid sky-blue header "Services") with white buttons **Add Booked Appointment**
     (calendar), **Add Order** (assignment), **Add Appointment**, **Add Lab/Other** (medical_information).
  5. **Services table** (embedded `service-instance-table`, title "Services", search toggle, "N records",
     column filters on ADDED AT / SIGNED ON / SERVICE STATE, horizontal scroll) + **due totals strip**.
  6. **Pending Online Payments** band + "Add Online Payment" + online payment table.
  7. **Payment Records** band + "Print Invoice Bill" (outlined) + "Add Payment" + payment record table + **Total
     Paid** strip (blue) + **Balance Due** strip (red).
  8. **Encounter Notes** label + textarea (placeholder "Additional notes about this Encounter").
  When the encounter is closed a banner "🔒 Encounter is closed" shows above the content and the content gets a
  disabled style.
- **Data shown:**
  - Services table columns (encounter mode hides Patient, MR #, Phone, Clinic): SERVICE # (5-digit padded), SERVICE
    NAME (consult names get the sub-type appended, e.g. "<name> (Sick Visit)" / "(Well Visit)"), ADDED AT
    (`MM/DD/YYYY, h:mm AM`), PROVIDER (external provider or appointment doctor), APPOINTMENT TYPE (In person /
    Telehealth / N/A), SIGNED ON (visit-note sign date/time or N/A), SERVICE STATE (status pill, below),
    SERVICE TYPE (enum text), CPT CODE (consult: CPT chosen in the visit note, else the service's catalog CPT),
    ICD-10 CODE (≤4 codes, comma-joined; consult: from the visit note), UNIT PRICE (`$0.00`), QUANTITY, TOTAL PRICE
    (unit × qty), PATIENT RESPONSIBILITY (raw number), NOTES, ACTIONS (⋯). Default sort `createdAt asc`.
  - **Due totals strip** (only when the table has rows; label/value pairs): **Self Pay Due**, **CoPay Due**,
    **Deductible Due**, **Patient Due** (= self pay + copay + deductible; spans under the first three), **Insurance
    Due**, **TOTAL DUE** (red, upper-case). Values in USD with 2 decimals.
  - **Online payment table** columns: PAYMENT # (padded `paymentIntentNo`), SERVICE #, SERVICE NAME (looked up via
    invoice item), AMOUNT, PAYMENT TYPE ("Patient Self Pay", "Patient Copay", "Insurance Payment"), STATUS (raw
    `paymentIntentStatus`, e.g. PENDING / COMPLETED / CANCELLED), PAYMENT LINK (first 30 chars + "..."), CREATED AT.
    Empty: "No payment intents found for this invoice". No actions column — row click opens the menu.
  - **Payment record table** columns: PAYMENT #, SERVICE #, SERVICE NAME, AMOUNT (`$0.00`), PAYMENT TYPE (title-cased
    enum, filterable), PAYMENT METHOD (method name, filterable), REFERENCE NO, RECEIPT NO, TRANSACTION DATE
    (`MM/DD/YYYY`), CREATED AT (date-time), NOTES, ACTIONS. Default sort `createdAt asc`, page size 10. Empty: "No
    payment records found".
  - **Total Paid** strip: Total Paid (Self Pay) / (CoPay) / (Deductible) / (Insurance) / (Overall). **Balance Due**
    strip: Balance Due (Self Pay) / (CoPay) / (Deductible) / (Insurance) / Total Balance Due — computed client-side
    from the *current page* of payment records (see Rules).
- **Fields:**

  | Label | Control | Required | Validation | Notes |
  |---|---|---|---|---|
  | Encounter Notes | textarea (outline) | no | – | **autosaves**: 3 s after typing stops and on blur → `PATCH /visit/:id {patientId, notes}`; small "saving" indicator; error toast "Failed to save notes"; disabled unless `canEditEncounter` |
  | Select Patient * | patient autocomplete + "person_add" button (tooltip "Add New Patient" / "You do not have permission to register patients") | yes | – | only in the never-reached create mode (`!isVisitStarted`) |

- **Actions:**

  | Control | Behaviour | Enabled when / tooltip | API |
  |---|---|---|---|
  | Copy patient meeting link (header) | finds the first service with an appointment → `GET` its visit note id → copies the telehealth patient link; icon cycles link → hourglass → ✓ / ⚠ for 3 s; toasts "Patient meeting link copied to clipboard!", "No meeting link available. This may be an in-person visit.", "No appointment found for this visit", "No Visit note found for this appointment", "Failed to copy meeting link" | any service has an appointment | visit-note service *(from code)* |
  | Refresh payment tables | re-reads visit, patient, services, totals, payment records, both tables; spinner 0.5 s | always | `GET /visit/:id`, `GET /service-instance/visit/:id`, `GET /payment-record/invoice/:invoiceId`, … |
  | Close (×) | closes; work list refreshes | always | – |
  | Generate Claim | opens **Claim Generation** dialog; if not allowed shows toast with the reason | `GET /visit/:id/claim-status` → `{canGenerate, message}`; tooltip = message ("Ready to generate claim" / "Cannot generate claim" / "Visit not saved" / "Error checking claim status"); "View Mode" when billing-locked | – |
  | View Insurance Data | opens the insurance snapshot viewer | encounter started; tooltip "View the insurance information captured at the time of this encounter" | `GET /visit/:id` |
  | Close Encounter | confirm "Close Encounter" — "Are you sure you want to close this encounter? You will not be able to add any more services or payments. This action cannot be undone." [Cancel] [Close Encounter (warn)] → `PATCH /visit/:id {patientId, status: CLOSED}` → toast "Visit closed successfully", claim status re-checked | needs `canGenerate` **and** not closed **and** `canEditEncounter`; tooltips "Encounter is already closed" / "View Mode" / "You do not have permission to edit this encounter" / claim message | *(from code)* |
  | Add Booked Appointment | picker of the patient's upcoming booked appointments → then service dialog (BOOKED_APPOINTMENT context) | patient selected, not view mode | `GET /appointments/appointments-for-patient?patientId&upcoming=true&page=1&per_page=50` |
  | Add Order | "Select Order Type" dialog → chosen order → service dialog (ORDER context, type = order type) | not view mode | `GET /order/:patientId/grouped-by-appointments?orderableType&dateFilter&canOfferService&isFinalized` |
  | Add Appointment | service dialog v2, context NEW_SERVICE, type CONSULTATION | not view mode | – |
  | Add Lab/Other | service dialog v2, NEW_SERVICE, type OTHER (lists LAB/IMAGING/PROCEDURE/VACCINATION/OTHER services) | not view mode | – |
  | Services row ⋯ | Services row menu (embedded variant: no "View Encounter"; clinical items hidden when opened with `hideClinicalNav`) | – | see Services |
  | Add Online Payment | opens **Add Online Payment** dialog | services exist and payments not locked; tooltips "View Mode" / "You do not have permission to manage payments" | – |
  | Print Invoice Bill | `GET /reports/get-invoice-bill?invoiceId` → `{pdfUrl}` → PDF viewer dialog (`/apis/v1/reports/get-file?url=…`, 50vw × 95vh); stores `invoiceBillUrl` | services exist, invoice exists, not billing-locked; tooltips "No services exist" / "Invoice must be created before printing invoice bill" / "Print Invoice Bill" | server generates the PDF (side effect of a GET) |
  | Add Payment | opens **Add Payment Record** drawer | services exist and payments not locked; tooltips "No services exist" / lock reasons | – |
  | Payment record ⋯ → View Receipt | `GET /reports/get-invoice-bill?paymentRecordId` → PDF viewer | not view mode | – |
  | (code only) Remove payment | confirm "Remove Payment" — "Are you sure you want to remove this payment of $X.XX?" [Cancel][Remove] → `DELETE /payment-record/:id` → "Payment record removed successfully" | the menu never offers it (dead path) | – |
  | Online payment row menu | Copy Link · Send by Email · Send by SMS · Pay by Square Terminal · Pay by Stripe Terminal · Cancel Payment (see Online payments) | always listed (even when locked) | – |

- **States:** dialog-level loading shade + 50 px spinner while the visit loads; services "Loading service
  instances…" state and empty state (icon + "No services yet"-style message, *from code*); toasts for every error
  ("Error loading patient data", "Error loading service instances", "Error loading insurance status", "Failed to
  fetch payment records"). Closed encounter: banner "Encounter is closed", Close button reads "Encounter Closed".
- **API (reads):** `GET /visit/:id` (visit incl. `insuranceSnapshot` JSON, `invoice{invoiceId, invoiceBillUrl}`,
  `ezClaimId`, `status`), `GET /patients/:id`, `GET /patients/:id/insurance-status-all?visitId` →
  `{primary:{exists}, secondary:{exists}, tertiary:{exists}}`, `GET /patients/:id/pending-payments` → `{count}`,
  `GET /service-instance/visit/:visitId` (full instances), `GET /service-instance?filters={"visitId":…}&page&per_page&sort=createdAt&order=asc`,
  `GET /payment-intent?filters={"invoiceId":…}`, `GET /payment-record?filters={"invoiceId":…}&sort=createdAt&order=asc`,
  `GET /payment-record/invoice/:invoiceId`, `GET /visit/:id/claim-status`.
- **Rules (from code):**
  - Services in state **CANCEL, DECLINED, ERROR** are excluded from all due totals.
  - Per included service: gross = unit price × units (units default 1). **SELF_PAY** → Self Pay Due += patient
    responsibility (or gross if 0). **INSURANCE** → CoPay Due += copay (= invoice item patient responsibility),
    Deductible Due += deductible, Insurance Due += gross − copay − deductible. TOTAL DUE = Σ gross.
  - Total Paid buckets map payment types: PATIENT_SELF_PAY → Self Pay, PATIENT_COPAY → CoPay, DEDUCTIBLE →
    Deductible, INSURANCE_PAYMENT → Insurance; Overall = all. Balance = due − paid per bucket. Because totals are
    summed from the **current table page** (page size 10), balances are wrong when an encounter has >10 payments.
  - Claim generation and closing are both gated by the server's `canGenerate` flag; closing is irreversible in the UI.
  - A closed encounter can't get services or payments (per copy); the list still shows "Resume".
- **UX notes:** extremely long single-scroll dialog with four stacked sections and three different tables; payer-
  bucket arithmetic is shown as two dense five-column strips that are hard to read; destructive "Close Encounter"
  sits next to "Generate Claim"; tooltips explain disabled states but nothing explains *why* a claim cannot be
  generated beyond one message; online payments and manual payments are separate lists with different columns; the
  dialog title duplicates patient identity already shown on the patient card; no audit trail/timeline of the
  encounter (check-in, rooming, consult, checkout) is shown here.
- **Kit mapping:** dialog → `dialog` (fullscreen); header → `pageHeader` (compact) + icon buttons; patient card →
  **NEW: patientBanner**; toolbar → button group; services table → `dataTable` + `status`; totals strips →
  **NEW: ledgerSummary** (due / paid / balance by payer bucket); tables → `dataTable` + `emptyState` + `pagination`;
  notes → `field` (long text) with **NEW: autosaveIndicator**; confirms → `dialog` (confirm preset).
- **Observed per role (encounter opened from Services → View Encounter):** RC — every button enabled except Generate
  Claim / Close Encounter (tooltip "Service <name> is not completed yet." from claim-status); MA and HP — same, plus
  **Add Payment** and **Add Online Payment** disabled with tooltip "You do not have permission to manage payments";
  Print Invoice Bill stays enabled for all; notes editable for all four.
  `….

### Patient card (`app-patient-card`) and banners

- **Where:** top of the encounter dialog; also under the work-list toolbar when a patient is picked.
- **Content:** avatar disc with initials; full name + registration-status icon (`app-registration-status`, green
  check-circle when complete); contact row: phone (10 digits), e-mail, "DOB: MM/DD/YYYY", "Hospital #: AAA-0000000";
  insurance chips **Primary ✓ / Secondary ✓ / Tertiary ✓** (verified icon) or "No Primary/Secondary/Tertiary" (grey,
  cancel icon) from `insurance-status-all`; while loading "Loading insurance status..." with a spinning icon;
  **last-seen banner** "📅 Last seen: Dr. <name> · MM/DD/YYYY" (+ "Inactive" tag if the provider is inactive).
- **Buttons (right):** **Update Insurance** (health_and_safety) only when the encounter date is in the past;
  **Email Patient Intake Form** (outlined, e-mail icon) when registration is incomplete — disabled with tooltip
  "Patient email address is missing" when no e-mail; confirm "Email Patient Intake Form" — "Send the patient intake
  form link to "<name>"?" [Cancel][Send] → re-sends the registration e-mail → toast "Patient intake form email sent";
  **Patient Form** (assignment) when the encounter is today/future (or not started) → opens the patient registration
  wizard in edit mode; on save the whole encounter refreshes. In view mode the card shows only name + registration
  status (no buttons).
- **Pending payments banner** (amber, below the card) when `GET /patients/:id/pending-payments` returns count > 0:
  "⚠ Patient has N pending payment(s)" + white **View** button → Pending Payments dialog.
- **Kit mapping:** **NEW: patientBanner** (identity, contact facts, coverage chips, last-seen, alert strip, actions).

### Insurance Data (snapshot viewer) and Update encounter insurance

- **View Insurance Data** (`app-insurance-view-dialog`, 1400px): header "👁 View Insurance Data — <patient>";
  info line "This is the insurance information that was captured at the time of the encounter."; empty state "No
  Insurance Data Available — No insurance information was captured at the time of this encounter."; loading
  "Loading insurance data...". Body = the shared insurance form, read-only, one card per **Primary / Secondary /
  Tertiary Insurance**: warning "Please add the patient's date of birth to check eligibility in previous step" (when
  DOB missing), "View details" (eligibility result, disabled), Insurance Company* (payer autocomplete), Coverage Type
  Code (e.g. "CI — Commercial Insurance Co.", "MB — Medicare Part B"), **Subscriber Relationship with Patient*** (e.g.
  "Self - patient is the insured"), Insurance Member ID*, Insurance Plan, Insurance Group No., Plan class value (plan
  id), Status (Active…), Active Date, Expiry Date (MM/DD/YYYY + calendar), **Coverage Details**: Copay Amount($),
  Co-Insurance %, Yearly Deductible($), Deductible Remaining($), Deductible Met($) (deductible fields only on
  primary), Coverage & Benefits (textarea). Footer "✓ Close". Data = `visit.insuranceSnapshot` (JSON array).
- **Update Insurance Information** (`app-update-insurance-snapshot-dialog`, 90vw × 90vh): text "Update the insurance
  information for this encounter. Changes will only affect this encounter's data."; same insurance form editable;
  [Cancel] [Save Changes / Saving...]; validation toast "Please fill in all required insurance fields"; save →
  `PATCH /patients/visit/insurance-snapshot {visitId, insuranceInfo}` → "Insurance snapshot updated successfully" →
  encounter refresh. Permission in the role JWTs: `PATIENTS_UPDATE_VISITINSURANCESNAPSHOT` (all roles).
- **Kit mapping:** `dialog` + **NEW: coverageCard** (read-only insurance policy card, reused by Patients/PHR).

### Claim Generation (from an encounter)

- **Entry:** encounter toolbar "Generate Claim" (enabled when `claim-status.canGenerate`).
- **Layout (observed):** dialog 90vw (max 1200px), header "Claim Generation" + round close; scrolling body:
  card **Patient Information** (Full Name, Hospital Number, Date of Birth `MM/DD/YYYY`, Gender (enum), Phone Number,
  Email, Address, City, State, ZIP Code — all read-only text); card **Insurance Information** → Primary Insurance
  (Insurance Company, Member ID, Group Number), Secondary Insurance (same; tertiary not shown); card **Insurance
  Service Instances** — a 4-column grid: Service (name + provider), CPT Code (blue pill), Price (`$0.00`), ICD-10
  Codes (green pills, max 4, then "Limited to 4 codes"; orange "N/A" when none). Empty: "No insurance service
  instances available for this visit". Footer [Cancel] [Generate Claim] (spinner while posting).
- **Data rules:** only services with `modeOfPayment = INSURANCE` are listed; consult CPT/ICD come from the visit
  note, others from the service catalog (CPT) and the service's ICD-10 links; price = invoice item unit price, else
  catalog price; patient/insurance come from the encounter's insurance snapshot.
- **Action *(from code)*:** `POST /ezclaim/claims/visit/:visitId` → toast "Claim Generated successfully" → dialog
  closes → encounter refetched (now carries `ezClaimId`) → list claim status becomes "CLAIM GENERATED".
- **UX notes:** a read-only "review before submit" screen with no validation summary (missing DOB, missing ICD-10,
  payer IDs) — the server decides; tertiary insurance is invisible; nothing shows the claim afterwards (status,
  claim number, payer response).
- **Kit mapping:** `dialog` + `facts` (3 groups) + `dataTable` (compact) + **NEW: reviewAndSubmit** footer.

## Service dialog v2 (Add Appointment / Add Lab/Other / Add Booked Appointment / Add <order type> / Edit / View)

- **Route / entry:** dialog `app-service-dialog-v2` (95% wide, max 1000px, max-height 90vh, closes on Escape/backdrop).
  Opened by `ServiceDialogFacade`:

  | Opener | Mode | Context | Title |
  |---|---|---|---|
  | Encounter "Add Appointment" | CREATE | NEW_SERVICE, type CONSULTATION | "Add Appointment" |
  | Encounter "Add Lab/Other" | CREATE | NEW_SERVICE, type OTHER | "Add Lab/Other" |
  | Booked-appointment picker → pick | CREATE | BOOKED_APPOINTMENT | "Add Booked Appointment" |
  | Order picker → pick order | CREATE | ORDER (type = LAB/IMAGING/PROCEDURE/VACCINATION) | "Add Lab" / "Add Imaging" / "Add Procedure" / "Add Vaccination" |
  | Services row ⋯ "Edit" (or "Resume" on non-consult rows) | EDIT | EXISTING_SERVICE | "Edit Appointment" / "Edit Lab/Other" |
  | Services row ⋯ "View" | VIEW | EXISTING_SERVICE | "View Appointment" / "View Lab/Other" |

  Header icon: add_circle (create), edit (edit), visibility (view).
- **Roles:** anyone who can open the encounter in edit mode can add/edit (`SERVICEINSTANCE_CREATE_RECORD`; row "Edit"
  needs `SERVICEINSTANCE_ACTION_EDIT`, "View" needs `SERVICEINSTANCE_ACTION_VIEW` — all four roles hold both, SA by bypass).
- **Purpose:** create or change one billable line (service instance) and its invoice item; for consultations it also
  books the provider's time slot (creates the appointment + visit note).
- **Layout (observed):** fixed header (title + ✕), scrolling body, fixed footer [Cancel] [Save | Update]
  (no save button in view mode). Optional top cards: **Order Details** (science icon; "Test: <order name>",
  "Details: …") in ORDER context or an existing service linked to an order; **Appointment Details** (event icon;
  "Date: MM/DD/YYYY, h:mm a", "Doctor: <name>", "Service: <name>") in BOOKED_APPOINTMENT context; **Order Management**
  (link icon) in EDIT of an orderable service (LAB/IMAGING/PROCEDURE/VACCINATION, when `allowOrderLinking`):
  "Currently linked to: <order>" + red unlink icon (tooltip "Remove order link") **or** "ℹ This service is not linked
  to any order" + [Link Order].
- **Fields** (labels as rendered; `*` shown when required):

  | Label | Control | Required | Validation / message | Options / source | Default | Shown when / disabled |
  |---|---|---|---|---|---|---|
  | Payment Mode * | segmented 2-button toggle **Insurance** (account_balance) / **Self Pay** (attach_money) | yes | – | `INSURANCE`, `SELF_PAY` | Insurance (booked: the appointment's mode) | disabled in view |
  | Service * | async searchable select (`api-select-v2`), option = "<name> <duration> minutes" | yes | – | CONSULTATION: `GET /service?serviceType=CONSULTATION&per_page=1000`; Lab/Other: `GET /service?filters={"serviceType":["LAB","IMAGING","PROCEDURE","VACCINATION","OTHER"]}`; ORDER: services whose `orderableId` = the order's orderable; edit Lab/Other: `["LAB","OTHER"]` | empty (ORDER: first matching service) | disabled in EDIT/VIEW and booked context |
  | Price | number (read-only); label suffix "(CPT)" when the price came from the CPT insurance price table; refresh icon (tooltip "Fetch CPT Price") only in Insurance mode | no | – | catalog price, or CPT insurance price for the patient's payer | auto | always disabled |
  | Provider * | async select of doctors (`GET /doctors`), + segmented **In person** (meeting_room) / **Telehealth** (voice_chat) | yes for consultations (and order-linked services) | – | doctors of the clinic | booked/order: the appointment's or ordering doctor | hidden for non-consult new services; disabled in view, in ORDER context, and in EDIT unless state is NEW/CONFIRMED (`ms`/`us` helpers) |
  | Clinic | read-only text box | – | – | `existingService.appointment.soapNote.clinic.name` | – | edit/view of a consult with a visit note |
  | External Provider | async select (`GET /external-provider`, label fullName) + green "+" (tooltip "Create a new external provider") | no | – | external referral labs/providers | – | non-consult services; disabled for consults/orders/view |
  | Appointment Type * | segmented, only **Scheduled** (schedule icon) is rendered (a "Waiting List" type exists in code but no button) | yes | – | SCHEDULED, WAITING_LIST | Scheduled | CREATE consultation without a booked appointment; disabled until a provider is chosen |
  | Select Time Slot * | `slot-selector` (date picker + slot chips from the provider's schedule; holidays respected; "Loading available slots...") | yes when shown | holiday confirm before accepting a slot on a clinic holiday *(from code)* | computed: provider schedules + existing appointments + clinic holidays + service duration | today | CREATE scheduled consult; EDIT only when the provider was changed |
  | Quantity | number | required for non-consults | "units is required", "units must be greater than or equal to 1" | – | 1 | the units field is configured **hidden** in every context (quantity is never editable in this dialog) |
  | Copay * (Insurance) / Patient Responsibility * (Self Pay) | number (mouse-wheel blurred); refresh icon (tooltip "Refresh Copay", Insurance only) | label shows `*` but no validator | "copayAmount is required" if ever required | Insurance: defaults (new consult) to the copay of the patient's current primary insurance (`GET /insurance-info/patient/:patientId?scope=currentPrimary` → `copayAmount`); Self Pay: auto = price × qty | 0 / intake copay | **disabled in Self Pay** (auto-filled), disabled in view |
  | Deductible | text, always read-only, spinner while loading; refresh icon (tooltip "Recalculate Deductible") | – | – | `GET /service-instance/deductible?patientId&totalAmount&copayAmount&forceInsurance[&serviceInstanceId]` → `{deductible}` | 0.00 | Insurance mode only |
  | Insurance Responsibility | text, read-only | – | – | computed | 0.00 | always |
  | Total | text, read-only ("Total Amount") | – | – | computed | 0.00 | always |
  | ICD-10 Codes | chip list + [Add ICD-10 Code] (opens search dialog) — chips removable, tooltip = diagnosis name; consult chips from the visit note are not removable; empty "No ICD-10 codes available" | no | – | `serviceIcd10Codes[{globalDiagnosisCatalogId, icd10Code, name, isBillable}]` | order context: the order's ICD-10 codes | hidden for new consultations; disabled for consults/orders/view |
  | Notes | textarea, 4 lines ("Additional notes") | no | – | – | – | disabled in view |

- **Actions:**
  - **Save / Update** — enabled when the form is valid, a service is chosen, a provider is chosen (if required), and
    — for a new scheduled consult or an edit that changes the provider — a slot is selected (`canSave`).
    Before posting, if the selected slot date (or the booked appointment's date) differs from the encounter date the
    **"Add to a different encounter date?"** confirm opens: "This appointment is on a different date than the
    encounter you're adding it to." two date cards "Appointment date" / "Encounter date" (format `D Mon YYYY`), a
    summary (stethoscope icon, service name, "h:mm AM · <provider>"), note "Adding it will link the appointment to the
    <date> encounter.", [Cancel] [Confirm and add].
    Payload *(from code)* `POST /service-instance` or `PATCH /service-instance/:id` with `{serviceId, notes,
    serviceIcd10Codes, modeOfPayment, visitId, units, copayAmount, deductible, priceFromCptTable, price, doctorId
    (null for lab/other unless ordered), externalProviderId, patientId, appointmentNotes, inPerson, appointmentId?,
    scheduledDate? (slot start), labOrderId|imagingOrderId|procedureOrderId|vaccinationId?}`. Success toast "Service
    saved successfully" (+ ". Appointment has been scheduled." when an appointment was created); errors: 404 "Visit
    not found. Please ensure the visit exists in the current clinic context." / "Service not found. Please select a
    valid service." / "Resource not found. Please check your selection and try again.", 400 server message or
    "Invalid data. Please check your input and try again.", 500 "Server error. Please try again later.", else
    "Failed to save service. Please try again." Invalid form → toast "Please fix the validation errors".
  - **Fetch CPT Price** (refresh by Price) → confirm "Fetch CPT Price — This will update the price field from CPT
    insurance pricing table. Continue?" [Cancel][Continue] → `GET /cpt-code-insurance-price/patient/:patientId/cpt-code/:cptCodeId`
    → `{price}`; outside Insurance mode toast "CPT price can only be fetched when payment mode is Insurance."
  - **Refresh Copay** → confirm "Refresh Copay — This will refresh copay from the latest patient intake insurance
    information. Continue?" → re-reads the primary insurance copay; non-insurance toast "Copay can only be refreshed
    when payment mode is Insurance."
  - **Recalculate Deductible** → confirm "Recalculate Deductible — This will recalculate the deductible based on
    current price, copay, and patient insurance deductible due. Continue?" → `GET /service-instance/deductible …
    forceInsurance=true`; non-insurance toast "Deductible can only be recalculated when payment mode is Insurance."
  - **Add ICD-10 Code** → search dialog (980px): title "Add ICD-10 Code", placeholder "Search by diagnosis name or
    ICD-10 code", min 2 characters, results table ICD-10 Code · Name · Billable, empty "No ICD-10 codes found."; pick
    → chip added (duplicates ignored).
  - **"+" External provider** → side drawer "Create External Provider": First Name *, Last Name *, Email *, Phone
    Number *, Address, State, City, Zip Code, Specialty, NPI Number, DEA Number → on save the new provider is selected.
  - **Link Order** → "Select Order Type" dialog in linking mode (only orders whose orderable matches the service's
    orderable are selectable; others "Incompatible") → `PATCH /service-instance/:id/link-order {orderableType, orderId}`
    → "Order linked successfully". **Unlink** → confirm "Unlink Order — Are you sure you want to unlink this order?"
    [Cancel][Unlink] → same PATCH with `orderId: null` → "Order unlinked successfully".
  - **Cancel / ✕** → closes without saving (no dirty-check).
- **Rules (from code):**
  - Payment-mode change → Insurance: copay editable, set to the intake default copay, deductible fetched, CPT price
    loaded for new services. → Self Pay: copay disabled and forced to price × qty, deductible 0, catalog price
    restored, CPT-price flag cleared.
  - New service in Insurance mode: price = CPT insurance price for the patient's payer and the service's CPT (for a
    consult with a booked appointment: the CPT chosen in its visit note first) — falls back to catalog price.
  - Calculation: total = (CPT insurance price if new & insurance & available, else price) × units; Insurance →
    remainder = total − copay; deductible = clamp(0 … base deductible from server, remainder); insurance
    responsibility = remainder − deductible. Self Pay → copay = total, deductible = insurance = 0.
  - Provider change in EDIT of a scheduled consult forces choosing a new slot (reschedule). Order-context services
    take provider/in-person from the ordering visit note and cannot change them.
  - `LAB`/`OTHER`/orderable services without an order are created with `doctorId = null` and optional external
    provider; with an order they inherit the ordering doctor.
- **States:** service select spinner while loading; "Loading available slots..."; deductible spinner and
  "Loading..." placeholder; Save shows a spinner; view mode all disabled.
- **UX notes:** the "Copay *" asterisk is not enforced; Quantity can never be changed; price is never editable (even
  for self-pay); three separate "refresh" icons each need a confirmation; "Add Lab/Other" lists consultation-looking
  services (catalog hygiene); two segmented toggles (payment mode and in-person/telehealth) look identical.
- **Kit mapping:** `dialog`; payment mode / in-person → `choice` (segmented); service/provider/external provider →
  `combobox`; time slot → `calendar` + **NEW: slotPicker**; money fields → **NEW: moneyInput** with computed
  breakdown → `priceSummary` (receipt variant: total, copay, deductible, insurance); ICD-10 chips → **NEW: codeChips**
  (+ search dialog = `combobox` in a dialog); order/appointment cards → `facts`; confirms → `dialog` confirm preset.
  `…, `…, `….

### Add Booked Appointment picker (`app-add-booked-appointment-dialog`)

- 600px dialog "Select Booked Appointment" → section "Upcoming Appointments": cards per upcoming appointment of the
  patient (date/time, doctor or "Unknown Doctor", "Service: <name>" or "No service specified", badge **Scheduled** or
  **Waiting List**); appointments already attached to this encounter are shown greyed with "Encounter is added" and
  cannot be picked. Empty: "📅 No upcoming appointments found"; error "⚠️ Failed to load appointments and service
  instances" + [Try Again]; missing patient "Patient ID is required to load appointments". Footer [Cancel].
  Pick → Service dialog in BOOKED_APPOINTMENT context (service, provider and price locked; payment mode, copay, notes
  editable). *(observed: empty state; rest from code)*
- **Kit mapping:** `dialog` + selectable `card` list + `status` + `emptyState`.

### Select Order Type (add order as service / link order)

- 1600px dialog (800px when linking) header "Select Order Type"; tabs **Lab · Imaging · Procedure · Vaccination**
  (observed upper-case); "Additional Filters:" checkbox **Supported at our lab** (tooltip "Show only tests that can be
  performed at this facility.", default on); body grouped **per ordering visit** (heading = visit date `MM/DD/YYYY`
  or "-", "Dr. <provider>") with a group button **Ready All <Type> Orders** (link icon, tooltip "Make all pending <type>
  orders ready to be added or linked as services") that opens the order finalize dialog; each order is a row button
  with a status badge: "Ready (Supported by Our Lab)" (green), "Ready (But not supported by Our Lab)" (orange), "Ready
  (Already Added)" (grey, disabled), "Not Ready Yet" (grey, disabled), linking mode "Ready to Add" / "Incompatible".
  Tooltips: "This <type> order is ready to be added to the encounter." / "…isn't ready to be added to the encounter
  yet." / "…is already added for this encounter — no need to add again." (+ linking variants). Empty group "No <type>
  orders for this appointment"; empty tab "No <type> orders found for this patient."; spinner while loading. Footer [Cancel].
- Picking a ready order checks `GET /service?page=1&per_page=1&filters={"orderableId":…}`; if none: "No services are
  available for the selected <type> test "<name>". Please contact your administrator to add services for this <type>
  test." Otherwise opens the Service dialog in ORDER context with the matching services.
- Timing labels used for orders: Immediate, Within 1 Hour, Within 2-3 Hours, Same Day, Next Day, Within 3 Days,
  Within 1 Week, Within 2 Weeks, Within 1 Month, PRN (As Needed), Scheduled, Deferred, Not Applicable.
- **Kit mapping:** `dialog` + `tabs` + `filters` (switch) + grouped selectable list (**NEW: groupedPickList**) + `status`.

## Payments

### Add Payment Record (drawer `app-payment-record-form`)

- **Entry:** encounter "Add Payment" (needs `PAYMENT_CREATE_PAYMENTRECORD`: SA, RC; disabled for MA/HP). A right-side
  drawer over the encounter dialog (`booking-drawer` overlay; clicking the dim overlay closes it).
- **Layout (observed):** header "Add Payment Record" + ✕; divider; form; divider; footer [Cancel (warn, outlined)]
  [Add (primary) / spinner]. Edit variant title "Edit Payment Record", button "Update" (code only — no edit entry point).
- **Fields:**

  | Label | Control | Required | Validation / message | Options | Default | Shown when |
  |---|---|---|---|---|---|---|
  | Service * | select; option "NNNN – <service name> – MM/DD/YYYY, h:mm AM"; ✕ to clear | yes | "Service is required" (mat-error); on save toast "Service is required to create a payment record." | the encounter's services (value = invoice item id) | none | when the encounter has services |
  | Amount * | number input | yes | "Amount is required." | – | 0 | always |
  | Payment Type * | single-select enum | yes | – | PATIENT COPAY · PATIENT SELF PAY · INSURANCE PAYMENT · DEDUCTIBLE (a REFUND type exists in the enum, not offered) | none | always |
  | Payment Method * | `app-direct-payment-method-select` (searchable select) | yes | – | the clinic's payment methods **excluding** names containing "square" or "stripe" (observed: Cash, Cheque, Venmo) | none | always |
  | Reference No | text ("Reference Number") | no | – | – | – | hidden when the chosen method has `requiresReference = false` (value cleared) |
  | Transaction Date * | date input `MM/DD/YYYY` + calendar | yes | – | – | clinic today | always |
  | Notes | text, 3 lines | no | – | – | – | always |

- **Actions:** Add → invalid: toast "Please fill all required fields."; no invoice: "Invoice ID is required to create
  a payment record."; else `POST /payment-record {amount, paymentType, paymentDate: now, paymentMethodId,
  referenceNo, transactionDateInt (YYYYMMDD), notes, invoiceId, invoiceItemId}` → "Payment created successfully" →
  drawer closes, payment table + pending payments reload. (Update: `PATCH /payment-record/:id`, "Payment updated
  successfully".) Cancel/✕/overlay → closes, form reset.
- **Rules:** a payment always belongs to one service line (invoice item); amount has no upper bound or balance
  check; transaction date can be any date; payment method list is cached for the session (`GET /payment-method?page=1`).
- **Kit mapping:** `dialog` (sheet variant) + `field` (select, money, enum, date, long text) → **NEW: moneyInput**,
  **NEW: paymentMethodPicker**.

### Add Online Payment (dialog `app-online-payment-intent-form`)

- **Entry:** encounter "Add Online Payment" (same permission/locks as Add Payment). Dialog 50vw (max 600px).
- **Fields (observed + code):**

  | Label | Control | Required | Validation | Options | Default |
  |---|---|---|---|---|---|
  | Service * | select (same format as above), ✕ clear | yes | "Service is required"; toast "Service is required to create an online payment." | encounter services | none |
  | Amount * | number | yes | required, **min 0.01** | – | empty |
  | Payment Type * | single-select enum | yes | – | Patient Self Pay · Patient Copay · Insurance Payment · Deductible | **Patient Copay** |
  | Payment Method * | `app-terminal-method-select` | yes (validator) | – | only methods whose name contains "square" or "stripe" (observed: Stripe, Square) | none |
  | Notes | text, 3 lines ("Additional notes") | no | – | – | – |
  | Notification Options | two large checkbox tiles: **Email Notification** "Send payment link via email" (email icon) · **Text Notification** "Send payment link via Text" (sms icon); intro "Choose how to notify the patient about this payment request:" | no | – | – | both off |

- **Actions / flow *(from code)*:** Add → validation toasts as above → if **Text** is ticked but the patient cannot
  receive SMS (preferred contact method / SMS consent / SMS subscription), an "SMS blocked — send by e-mail instead?"
  prompt offers e-mail fallback (yes → switches to e-mail; no → drops SMS) → if any channel is ticked a confirm opens:
  "Send Payment Email — Do you want to send payment email to the patient?" / "Send Payment SMS — …SMS…" /
  "Send Payment Notifications — Do you want to send payment email and SMS to the patient?" [No][Yes, Send] (No still
  creates the intent, without notifications) → `POST /payment-intent {amount, paymentType, invoiceId,
  paymentMethodId, notes, isEmail, isSms, invoiceItemId}` → toast "Payment link created successfully! Link: <url>" or
  "Payment intent created successfully" → pending-payment banner and table reload.
- **Kit mapping:** `dialog` + `field` + **NEW: moneyInput** + **NEW: paymentMethodPicker** (terminal variant) +
  `choice` (multiple, card style) for notification channels.

### Pending online payment row actions (`app-online-payment-table`)

Row click (or right-click) opens: **Copy Link** (content_copy) · **Send by Email** · **Send by SMS** · **Pay by
Square Terminal** (point_of_sale) · **Pay by Stripe Terminal** · **Cancel Payment** (cancel). All are listed even in
view/locked mode *(from code)*.

| Action | Behaviour *(from code)* |
|---|---|
| Copy Link | copies `paymentUrl` → "Payment link copied to clipboard!" (fallback copy; "Failed to copy payment link"); no link → "No payment link available" |
| Send by Email | confirm "Send Payment Email — Do you want to send payment email to the patient?" [No][Yes, Send] → resend endpoint (e-mail service) → server message or "Payment email sent successfully" |
| Send by SMS | confirm "Send Payment SMS — Do you want to send payment SMS to the patient?" → SMS with the patient's contact preferences → "Payment notification sent successfully" |
| Pay by Square Terminal | blocked if COMPLETED ("Payment has already been completed") or CANCELLED ("Payment has been cancelled"); `POST /payment-intent/:id/create-terminal-checkout` → "Terminal checkout sent successfully! Amount: $X.XX. Check the Square Terminal device." |
| Pay by Stripe Terminal | same guards; `POST /payment-intent/:id/create-stripe-terminal` → "Stripe Terminal checkout sent successfully! Amount: $X.XX. Check the Stripe reader." |
| Cancel Payment | guards "Completed payment cannot be cancelled" / "Payment intent is already cancelled"; **native browser `confirm()`** "Are you sure you want to cancel this payment intent? This action cannot be undone." → `POST /payment-intent/:id/cancel` → "Payment intent cancelled successfully" / "Failed to cancel payment intent. Please try again." |

Payment-intent statuses seen in code: PENDING (implied), **COMPLETED**, **CANCELLED** (shown as raw text).

### Online Payments popup (legacy, `app-online-payment-popup` + `app-online-payment-form`)

Overlay "Online Payments" with [+ Add Online Payment] (disabled in view mode), the online payment table and
[Close]; "Add" opens a drawer "Add Online Payment" with the same fields as above (Service optional here, Payment
Method auto-set to the "Square" method and disabled; error "Square payment method is not configured. Please contact
administrator." disables the form). Submit posts the same `POST /payment-intent`; success "Payment link created
successfully! Link: …". The encounter dialog keeps a hidden flag for it — no visible entry point *(from code)*.

### Invoice bill and payment receipt (PDF viewer)

"Print Invoice Bill" and payment "View Receipt" call `GET /reports/get-invoice-bill?invoiceId=…` /
`?paymentRecordId=…` → `{pdfUrl}`, then open a PDF viewer dialog (`chi-pdf-viewer-dialog`, 50vw × 95vh) on
`/apis/v1/reports/get-file?url=<pdfUrl>`. The bill is (re)generated server-side on every click. Not opened during
exploration (generation is a write). **Kit mapping:** **NEW: documentViewer**.

### Pending Payments dialog (`app-pending-payments-dialog`)

- **Entry:** patient card amber banner "Patient has N pending payment(s)" → **View**.
- **Layout *(from code)*:** 720px dialog; header ⚠ (amber) "Pending Payments" + subtitle "Review all pending payments.
  Click a row to open the encounter." + ✕; table header ENCOUNTER # · ENCOUNTER DATE · AMOUNT PENDING (right); rows
  are buttons (aria "Open encounter"): "#NNNN" (or N/A), payment type (title case) under it, date, amount (amber,
  USD); scroll after ~8 rows; footer "Total pending: $X.XX across N payment(s)" + [Close]. Loading spinner; error
  "Failed to load pending payments."; empty "No pending payments."
- **API:** `GET /patients/:id/pending-payments/summary` → `{encounters:[{paymentIntentId, visitId, visitNumber,
  visitDateInt, paymentType, amountPending}], totalPending, encounterCount}`; banner count `GET /patients/:id/pending-payments` → `{count}`.
- **Action:** clicking a row closes and reloads the encounter dialog with that visit.
- **Kit mapping:** `dialog` + `dataTable` (compact, clickable rows) + `priceSummary` (total line).

### Payment methods and payment devices (how they are used here)

- **Payment methods** (`GET /payment-method?page=1`, cached): `{paymentMethodId, methodName, requiresReference}`.
  Direct (manual) payments use every method except names containing "square"/"stripe"; online/terminal payments use
  only those two. Selecting a method that does not require a reference hides "Reference No".
- **Payment devices** (Settings → "Payment devices", `/dashboard/payment-devices`, permission `VIEW_PAYMENT_DEVICES`;
  managed by the admin group): records `{deviceName*, deviceId*, clinicId*, paymentMethodId*}` listed as Device
  Name · Device ID · Payment Method · Clinic with an "Edit" row action. The front end never picks a device: "Pay by
  Square/Stripe Terminal" sends only the payment intent id and the server routes the checkout to the clinic's device
  for that method *(inferred)*.

## Services (work queue)

- **Route / entry:** `/dashboard/service-instances` (component `ServiceInstanceTableComponent` = `service-instance-table`
  in page mode, guard `VIEW_SERVICES`). Nav "Services"; landing page of MA and HP. The same component is embedded in
  the encounter dialog (encounter mode, see above).
- **Roles:** all four (all hold `VIEW_SERVICES`). The page is identical; the **row menu differs per role** (matrix
  below). If a user lacks `APPOINTMENT_MANAGE_ALL_PROVIDERS` the "Service type" select defaults to **Consultation**
  (none of the 4 test roles; SA bypasses) *(from code)*.
- **Purpose:** "Track every service from preconsult to signed note." — the clinic-wide queue of service lines across
  encounters, used to move a service through its states, resume pre-consult/consult, see results and export.
- **Layout (observed):** navy hero (H1 "Services", subtitle, "<Clinic> · <date>"); toolbar row: search
  (`app-worklist-search`, placeholder "Filter by patient name, service name, MR #, or phone"), labelled native select
  **SERVICE TYPE** (All types · Consultation · Lab · Imaging · Procedure · Vaccination · Other), ghost button
  **⤒ Export CSV** (upload icon; label "Exporting..." while running); white card with filter bar: Today / Custom range
  / All chips + "‹ date ›" navigator, dashed **"+ Service state"** chip, right-aligned second search box "Filter by
  patient or service name" (both boxes drive the same `searchString`), table, footer "Showing 1–10 of 3,656 services
  · Per page 5/10/25/50 · ‹ ›".
- **Data shown (columns, from code + observed):**

  | Column | Format / rule | Source | Sortable |
  |---|---|---|---|
  | SERVICE # | 5-digit zero-padded, "N/A" | `serviceNumber` | – |
  | PATIENT | full name | `visit.patient.user.fullName` | – |
  | MR # | `AAA-0000000` | `visit.patient.hospitalNo` | – |
  | PHONE NO | 10 digits | `visit.patient.user.phoneNumber` | – |
  | CLINIC | name | `visit.clinic.name` | – |
  | SERVICE NAME | name; consultations append the visit-note sub-type "(Sick Visit)" / "(Well Visit)" | `service.name`, `soapNoteConsultSubType` | ✓ |
  | ADDED AT | `MM/DD/YYYY, h:mm AM` | `createdAt` | ✓ |
  | PROVIDER | external provider, else appointment doctor, else N/A | `externalProvider.fullName` / `appointment.doctor.user.fullName` | – |
  | APPOINTMENT TYPE | "In person" / "Telehealth" / N/A | `inPerson` | ✓ |
  | SIGNED ON | visit-note sign date-time or N/A | `appointment.soapNote.signDateTime` | ✓ |
  | SERVICE STATE | `app-service-instance-status` pill (+ sub-line) | `serviceInstanceState` (+ `appointment.soapNote.soapNoteState`, `orderableValue.status`, `orderableValue.hasPendingReportLink`) | – |
  | SERVICE TYPE | enum text (CONSULTATION, LAB, IMAGING, PROCEDURE, VACCINATION, OTHER) | `service.serviceType` | – |
  | CPT CODE | consult: visit-note CPT, else catalog CPT | `soapNoteCptCode.code` / `service.serviceCptCode.cptCode.code` | ✓ |
  | ICD-10 CODE | up to 4, comma-joined | `soapNoteIcd10Codes` / `serviceIcd10Codes[].globalDiagnosisCatalog.icd10Code` | – |
  | UNIT PRICE | `$0.00` | `invoiceItem.unitPrice` | ✓ |
  | QUANTITY | integer | `invoiceItem.units` | ✓ |
  | TOTAL PRICE | `$` unit × qty | computed | – |
  | PATIENT RESPONSIBILITY | raw number (e.g. `15.5`, no currency) | `invoiceItem.patientResponsibility` | ✓ |
  | NOTES | text | `notes` | ✓ |
  | ACTIONS | **Resume** + ⋯ | – | – |

  Service-state pill (`app-service-instance-status`): upper-case label with a leading dot — NEW (grey), CONFIRMED
  (blue), IN PROGRESS (amber), COMPLETE (green), DECLINED and ERROR (red), CANCEL and CLOSED (light grey). Second
  line (grey, 12px) only while IN_PROGRESS: for consultations the visit-note stage — "Preconsult · Interview",
  "Preconsult · Edit", "Preconsult · Complete", "Consult · Interview", "Consult · Edit", "Consult · Edit SOAP",
  "Consult · Plan finalized", "Consult · Complete"; for lab/imaging/procedure/vaccination the result status in
  brackets — "(Awaiting)", "(Sample collected)", "(Report uploaded)", "(Result received)" — plus " · Pending approval"
  when a patient-submitted report awaits review.
- **Filters:**

  | Label | Control | Values | Request |
  |---|---|---|---|
  | search (2 boxes) | text, 300 ms debounce, clear "×" | patient name, service name, MR #, phone | `searchString` |
  | SERVICE TYPE | native select | All types · Consultation · Lab · Imaging · Procedure · Vaccination · Other | `filters["service.serviceType.enum"]=[X]` |
  | Today / Custom range / All / ‹ › / date | `datePeriodPicker` | as on Encounters; range quick picks 1W · 1M · 3M · 6M · 1Y inside the range picker with [Cancel][Apply Range] | `filters.createdAt=[start ISO, end ISO]` of the **clinic** day(s) |
  | + Service state | chip → menu | Any state · New · Confirmed · Declined · In Progress · Complete · Cancel · Closed · Error | `filters.serviceInstanceState=[X]` (chip shows the title-cased state) |

  Observed counts (clinic, all dates): 3,656 services; Lab 409; In Progress 1,731. Default: Today; page size 10.
- **Row actions:** **Resume** (primary, every row): consultation → "Pre-Consult" while the visit-note stage contains
  PRECONSULT, otherwise "Consult"; other types → opens the **Edit** service dialog. Resume runs the action directly
  (it bypasses the menu's permission filter; the action's own checks still apply). **⋯ / row click** → context menu
  built from the service type, state, the user's permissions and the user's `serviceInstanceTransitions`:

  | Item (icon) | Shown when *(from code, confirmed by observation)* | Does |
  |---|---|---|
  | Share Patient Telehealth Link ▸ Copy Link · Send Email · Send SMS (share) | consultation with an appointment, `inPerson=false`, state NEW/CONFIRMED/IN_PROGRESS, `SERVICEINSTANCE_ACTION_SHARE_PATIENT_MEETING_LINK` | copy → "Patient meeting link copied to clipboard"; e-mail/SMS → sends via notification service honouring SMS consent ("No appointment found for this service", "No Visit note found for this appointment") |
  | Pre-Consult (description) | consultation, state CONFIRMED/IN_PROGRESS, not read-only, **strict** `SERVICEINSTANCE_ACTION_PRE_CONSULT` (MA, HP; SA only with a disabled bypass flag) | opens `/dashboard/visit-note` (pre-consult); error "Cannot return to pre-consult once the consult is underway or completed." |
  | Consult (medical_services) | same, strict `SERVICEINSTANCE_ACTION_CONSULT` (HP) | only the note's own doctor ("This is the SOAP note of <doctor>. You cannot open its consult."); if pre-consult never started: confirm "Start consult without pre-consult? — Pre-consult has not been started for this encounter. Do you want to start the consult anyway?" [Cancel][Start consult anyway]; blocked while pre-consult in progress: "Cannot open consult while preconsult is in progress. Please complete or finalize the preconsult first." → `/dashboard/visit-note?section=SOAPNOTE_CONSULT_INTERVIEW` |
  | Orders (receipt_long) | not OTHER type, has appointment, plan released (visit note PLAN_FINALIZED/COMPLETE/CLOSED), `…_UPDATE_LAB_READING` | navigates to `/dashboard/schedule/orders/:appointmentId` |
  | View result details / Edit result details (visibility / edit) | has an orderable value (result), state CONFIRMED/IN_PROGRESS/COMPLETE, `…_UPDATE_LAB_READING` | opens the result drawer (`app-orderable-value-form`) read-only / editable (`GET /orderable-value/:id`); "No orderable value linked to this service instance." |
  | Collect specimens (science) | lab with result, or consultation with released plan; state CONFIRMED/IN_PROGRESS/COMPLETE/CLOSED; `SPECIMEN_MANAGE` (MA, HP, SA) | specimen collection dialog (Specimens group) |
  | View Visit Note (description) | consultation and (COMPLETE/CLOSED, or CANCEL for super admin, or plan finalized); `…_VIEW_SOAP_NOTE` | opens the visit note (read-only unless you are its doctor) |
  | Open Visit Summary (description) | consultation, output ready (COMPLETE/CLOSED or plan finalized) and a summary PDF exists, `…_OPEN_VISIT_SUMMARY` | opens the PDF in a new tab via `/reports/get-file` |
  | View Order PDFs (picture_as_pdf) | consultation, output ready, has visit note with lab/imaging/referral orders or order PDFs, `…_VIEW_ORDER_PDFS` | **Order PDFs** dialog |
  | Edit (edit) | `…_ACTION_EDIT` | service dialog EDIT |
  | View (visibility) | `…_ACTION_VIEW` | service dialog VIEW |
  | Mark as New (refresh) · Mark as Confirmed (check_circle) · Mark as In Progress (play_arrow) · Mark as Complete (done) · Mark as Error (error) · Mark as Cancel (cancel) · Mark as Decline (block) | target state allowed for the **current** state by the user's `serviceInstanceTransitions`; consultations never show "Mark as Complete" (completion = signing the note); a finalized plan hides Error/Cancel; **"Mark as Closed" is never rendered** (no label defined) although CLOSED is an allowed target | state change (below) |
  | Convert to Insurance (health_and_safety) | SELF_PAY row in state NEW, `…_CONVERT_TO_INSURANCE` | `PATCH /service-instance/:id {modeOfPayment: INSURANCE}` → "Payment mode changed to INSURANCE" (no confirm) |
  | Convert to Cash (attach_money) | INSURANCE row in state NEW or DECLINED, `…_CONVERT_TO_CASH` | `PATCH … {modeOfPayment: SELF_PAY, serviceInstanceState: NEW}` → "Payment mode changed to SELF_PAY and state changed to NEW" (no confirm) |
  | View Encounter (visibility) | page mode only, `…_ACTION_VIEW` | opens the parent **Encounter dialog** (`GET /visit/:id`, lazy chunk); "No parent encounter found for this service." |
  | View PHR (person) | `PHR_ACCESS` | patient chart in a new tab |

  **Observed menus** (examples): SA, COMPLETE consultation → Orders · Collect specimens · View Visit Note · Open Visit
  Summary · View Order PDFs · Edit · View · View Encounter · View PHR. RC, NEW imaging (insurance) → Edit · View ·
  Mark as Confirmed · Mark as Error · Mark as Cancel · Mark as Decline · Convert to Cash · View Encounter · View PHR.
  RC, CONFIRMED lab → View/Edit result details · Edit · View · Mark as New · Mark as In Progress · Mark as Error · Mark
  as Cancel · View Encounter · View PHR. MA, CONFIRMED consultation → Pre-Consult · Edit · View · Mark as In Progress ·
  View Encounter · View PHR. Any role, CANCEL service → Edit · View · View Encounter · View PHR (+ View Visit Note for SA).
- **State changes:** NEW/CONFIRMED/IN_PROGRESS/COMPLETE targets apply at once (`PATCH /service-instance/:id
  {serviceInstanceState}` → toast "Service state changed to <STATE>"). DECLINED/ERROR/CANCEL/CLOSED first confirm
  (warn): "Decline Service — Are you sure you want to decline this service?", "Mark Service as Error — Are you sure
  you want to mark this service as Error?", "Cancel Service — Are you sure you want to cancel this service?", "Close
  Service — Are you sure you want to close this service? This action cannot be undone." + appended warnings "This
  service is currently in progress. Please confirm before continuing." (leaving IN_PROGRESS for a negative state),
  "Related order result data will be deleted." (cancel with order/result), "Linked appointment/visit note will be
  marked as canceled" (has appointment/visit note); buttons [Cancel] [Confirm]. CANCEL then asks for a reason
  (760px dialog "Cancel Service", field **Cancellation Note \*** placeholder "Enter reason for cancellation...",
  [Close] [Cancel Service]; blank → aborted) and sends `{serviceInstanceState: CANCEL, reason}`.
- **Export CSV:** disabled at 0 records; tooltip "Exports all records matching the current filters, including records
  across all pages."; confirm (520px, upload icon) "Confirm Export CSV — You are about to export service records with
  the current filters. Timeframe: <Today | Date (YYYY-MM-DD) | Range (A to B) | All> · Patient: <name | Any Patient> ·
  Service Type: <type | Any Service Type> · Total records to export: N · This export includes records across all
  pages." [Cancel] [Export CSV] → `GET /service-instance/export-csv?searchString&sort&order&filters` (blob) → file
  `Services_<YYYY-MM-DD>.csv`, `Services_<A>_to_<B>.csv` or `Services_All_<today>.csv` → toast "Services exported
  successfully." *(from code; the guard blocks the click, so not executed)*.
- **States:** loading; empty "No service records found" ("Showing 0 of 0 services"); errors via HTTP error dialog;
  re-loads when the global clinic changes.
- **API:** `GET /service-instance?page&per_page[&searchString][&sort&order]&filters={…}` → records with
  `serviceNumber, serviceInstanceId, serviceInstanceState, modeOfPayment, notes, inPerson, createdAt, deliveredAt,
  externalProviderId, appointmentId, lab/imaging/procedureOrderId, vaccinationId, orderableValueId,
  ezClaimServiceLineId, service{name, price, serviceType, consultSubType, duration, orderableId, serviceCptCode{cptCode{code, description}}},
  invoiceItem{unitPrice, units, priceFromCptTable, patientResponsibility, insuranceResponsibility, deductible, discountAmount},
  orderableValue{status, orderableValueStatus, hasPendingReportLink, resultableValues[…], orderable{…}},
  appointment{date, duration, doctor{user{fullName}}, soapNote{soapNoteState, signDateTime, inPerson, visitSummaryPdfUrl, …PdfUrl, plan{…}}},
  soapNoteCptCode, soapNoteIcd10Codes, soapNoteConsultSubType, visit{visitNumber, visitDateInt, status, insuranceSnapshot,
  ezClaimId, claimReadyNotificationSent, patient{…}, clinic{…}, invoice{items[], paymentRecords[]}}}`. Note: the list
  response embeds the full patient user record including a `password` key and the whole clinic record — a data
  over-exposure to avoid. Writes: `PATCH /service-instance/:id`, `DELETE /service-instance/:id` (encounter remove, no UI entry seen).
- **UX notes:** 20 columns with horizontal scroll and patient identity repeated per row; the state pill hides the
  next step (users must open the menu to find transitions); two search boxes; transitions that skip confirmation
  (Mark as In Progress / Convert to Cash) sit beside destructive ones; "Resume" means different things per type;
  quantity/responsibility formats inconsistent; no bulk actions; no saved views (e.g. "my consults today").
- **Kit mapping:** `pageHeader` (banner) + `filters` (type select, state chip) + **NEW: datePeriodPicker** +
  `dataTable` (`status` column with **NEW: stagedStatus** = state pill + sub-stage) + **NEW: rowActionMenu** (grouped,
  permission/transition-driven) + `dialog` (confirm, reason) + **NEW: exportButton** (confirm summary + file download).

### Service-instance permission and transition matrix (from each role's session)

| | SA | RC | MA | HP |
|---|---|---|---|---|
| `SERVICEINSTANCE_ACTION_VIEW` / `_EDIT` | ✓ (bypass) | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ |
| `_CONVERT_TO_CASH` / `_CONVERT_TO_INSURANCE` | ✓ | ✓ / ✓ | – / – | ✓ / ✓ |
| `_PRE_CONSULT` / `_CONSULT` (strict) | – / – | – / – | ✓ / – | ✓ / ✓ |
| `_OPEN_VISIT_SUMMARY`, `_VIEW_ORDER_PDFS`, `_VIEW_SOAP_NOTE`, `_UPDATE_LAB_READING` | ✓ | ✓ | ✓ | ✓ |
| `_VIEW_SOAP_NOTE_IN_PROGRESS` | ✓ (bypass) | – | – | – |
| `_SHARE_PATIENT_MEETING_LINK` | ✓ | ✓ | – | ✓ |
| `SPECIMEN_MANAGE` (Collect specimens) | ✓ | – | ✓ | ✓ |
| `PAYMENT_CREATE_PAYMENTRECORD` (Add Payment / Online Payment) | ✓ | ✓ | – | – |
| `APPOINTMENT_GENERATE_APPOINTMENTCLAIM` | ✓ | ✓ | ✓ | ✓ |
| Transitions NEW → | CONFIRMED, DECLINED, CANCEL, ERROR | CONFIRMED, DECLINED, CANCEL, ERROR | CONFIRMED | CONFIRMED, DECLINED, CANCEL |
| CONFIRMED → | NEW, IN_PROGRESS, CLOSED, CANCEL, ERROR | NEW, IN_PROGRESS, CANCEL, ERROR | IN_PROGRESS, CLOSED | IN_PROGRESS, CANCEL |
| IN_PROGRESS → | COMPLETE, CLOSED, CANCEL, ERROR | COMPLETE, CLOSED, CANCEL, ERROR | COMPLETE, CANCEL | COMPLETE, CANCEL |
| COMPLETE → | CLOSED | CLOSED | – | – |
| DECLINED → | NEW | NEW | – | – |
| CANCEL / ERROR / CLOSED → | – | – | – | – |

(Transitions are per-role server configuration delivered in the login token as `serviceInstanceTransitions`; the
"Visit-note / appointment state transitions" settings tabs edit sibling tables. SA gets no bypass for transitions.)

### Result details drawer (from Services "View / Edit result details")

`app-orderable-value-form` side drawer opened with the service's orderable value (`GET /orderable-value/:id`),
read-only for "View", editable for "Edit". It shows the result's resultable values, collection/reading times,
comments, the attached report document, specimens (Collect / Edit specimen when `SPECIMEN_MANAGE`), "responding
order notes" (view PDF / edit) and — when the user has `EDIT_ORDER_ONLY_NOTE` and the result type is linkable —
"Create order note" from the result. Owned by the Orders & results group; listed here because it is a Services row
action. Error toasts: "No orderable value linked to this service instance.", "Failed to load orderable value for editing."

### Order PDFs dialog (`app-order-pdfs-dialog`)

- **Entry:** Services row "View Order PDFs" (consultation whose visit note has orders). Dialog 95vw (max 1200px) ×
  85vh. Also reused from the visit note / PHR with options (`readOnlyMode`, `allowEmail`, `apiBase`).
- **Layout *(from code)*:** header (PDF icon) "Order PDFs" + ✕; tabs **All Orders** (library_books, when
  `showAllOrdersTab`) · **Lab Order PDF** (science) · **Imaging Order PDF** (radiology) · **Referral Order PDF**
  (transfer_within_a_station). Each tab: title ("All Orders PDF", "Lab Orders PDF", …), actions **Regenerate**
  (refresh; "Regenerating..." with spinning sync icon), **Email** (email; "Sending..."), **Download** (download,
  saves `orders.pdf`); body = embedded PDF iframe (blob URL with toolbar) or placeholder "No PDF generated yet. Click
  Regenerate to generate the <X> PDF." / "No <lab|imaging|referral> orders available for this Visit note."
- **Behaviour:** opening a tab without a stored PDF **auto-generates** it (`GET /reports/get-all-orders-pdf/:soapNoteId`,
  `…/get-all-lab-orders-pdf/…`, `…/get-all-imaging-orders-pdf/…`, `…/get-all-referral-orders-pdf/…` → `{pdfUrl}`,
  toast "PDF generated"; a "No … orders found" error marks the tab as having no orders). Previews are fetched through
  `GET /reports/get-file?url=…` as blobs. Email: needs a patient e-mail ("No email address found for this patient.
  Please add an email before sending orders."), confirm "Send Orders Email — Are you sure you want to send an email to
  <name> (<email>) for these <lab orders|…>?" [Cancel][Send Email] → `POST /reports/send-all[-lab|-imaging|-referral]-orders-email/:soapNoteId`
  → "Email queued for <recipient>". Not opened during exploration because opening can generate PDFs (a write).
- **Kit mapping:** `dialog` + `tabs` + **NEW: documentViewer** (iframe preview, regenerate, download, e-mail).

### Visit summary PDF (`app-visit-summary-pdf`)

- **Entry:** Services row "Open Visit Summary" opens the stored PDF in a new tab (`/reports/get-file`). The
  `app-visit-summary-pdf` panel itself lives in the visit-note editor: header (description icon) "Visit Summary PDF";
  buttons **Generate PDF / Regenerate** ("Generating..."), **Full Mode** (fullscreen), **Download** (link), **Send
  Email** ("Sending..."), close ✕; iframe preview; states "No Visit Summary Available — Generate a visit summary PDF to
  preview the consultation." (read-only: "Ask the provider who owns this note to regenerate it."), "Unable to Load
  Visit Summary — Use Regenerate to create it again." Generation: `GET /reports/get-pwc-soap-report/:soapNoteId` →
  `{pdfUrl}` stored as `soapNote.visitSummaryPdfUrl`.
- **Kit mapping:** **NEW: documentViewer** (panel variant).

## Claims (encounter claim status, clearing house, eligibility)

- **Claim status on the work list** (`app-claim-status-cell`): derived server-side as `visit.calculatedClaimStatus`:
  `"Ready"` → green pill **READY TO BILL**; `"Claim Generated"` → blue pill **CLAIM GENERATED**; anything else (`"-"`)
  → grey text **No claim yet**. Filterable via "+ Claim status" (No claim yet / Ready to bill / Claim generated).
  Observed: many OPEN and some CLOSED encounters are "Ready to bill".
- **Can-generate check:** `GET /visit/:id/claim-status` → `{canGenerate: boolean, message}`; messages seen: "Service
  <service name> is not completed yet." (a service on the encounter is not COMPLETE). Used to enable **Generate
  Claim** and **Close Encounter** and as their tooltip.
- **Encounter claim:** `POST /ezclaim/claims/visit/:visitId` (Claim Generation dialog above). The visit then stores
  `ezClaimId`, `ezClaimTransactionId`, `ezClaimCreatedAt`; service lines store `ezClaimServiceLineId`; visits also
  carry `claimReadyNotificationSent` (a "claim ready" notification is sent once) *(from API shape)*.
- **Appointment claim (CPT panel path):** `POST /appointments/:appointmentId/generate-claim` (CPT panel "Generate claim
  for this appointment"; success "Claim generated successfully", failure "Failed to generate claim") and
  `POST /appointment/:id/generate-claim` from the appointment service, both behind `APPOINTMENT_GENERATE_APPOINTMENTCLAIM`
  (all roles). The appointment-level **Claim Generation** dialog (`appointment-claim-generation-dialog`, 70vw × 90vh)
  shows Patient Information, Insurance Information (Primary/Secondary: Insurance Company, Member ID, Group Number),
  **Appointment Information** (Service Date `DD/MM/YY`, Provider, Notes) and **CPT Codes** (the codes selected in the
  visit note: code, description, units, reasons; empty "No CPT codes available for this appointment"); footer
  [Cancel] [Generate Claim]; success opens a "Success — Claim Generated successfully" message dialog.
- **Clearing-house reference data *(from code)*:** `GET /ezclaim/loadPayers` (warm-up on every page), `GET /ezclaim/payers`
  (payer list for the insurance company autocomplete: `PayName`, `UUID`, `PayClaimFilingIndicator` → coverage type),
  `GET /ezclaim/insurance-companies` + `POST /ezclaim/insurance-companies/sync` + `PATCH /ezclaim/insurance-companies/:id`
  (Insurances admin page: "Synced from EZClaims. Admins can assign clinics and set TriZetto Payer ID.", statuses
  Active / Inactive / "Missing from EZClaim"), `GET /ezclaim/getEzClaimPhysician` (map staff and clinic facility to
  clearing-house physician ids; warnings "Selected EzClaim provider name does not match staff name", "Selected provider
  has no EzClaim Physician Id set"), `GET /ezclaim/health` (system health page).
- **Eligibility (TriZetto) *(from code)*:** `POST /trizetto/check-eligibility` (from the insurance form; auto or manual;
  "Checking eligibility with Trizetto..."; banner "Coverage active"; result dialog "View details"), `GET /trizetto/eligibility-history?patientId&insuranceInfoId&insuranceType&page&per_page`,
  `GET /trizetto/eligibility-history/latest?patientId&insuranceInfoId`. Blocking message in the encounter snapshot
  viewer: "Please add the patient's date of birth to check eligibility in previous step".
- **Rules:** only INSURANCE-mode services are claimed; ICD-10 codes are capped at 4 per line; claim is per encounter
  (one EZClaim claim id per visit); closing an encounter needs the same `canGenerate`.
- **UX notes:** no claim lifecycle beyond "generated" (no submitted/accepted/rejected/paid/denied states, no
  remittance, no resubmission) even though an appointment payment-status enum exists in code (START,
  CASH_PARTIALLY_RECEIVED, CASH_PAYMENT_CLEARED, INSURANCE_VERIFIED, BILLED, PAYMENT_CLEARED, BILLING_ERROR,
  CLAIM_DECLINED) — the CPT panel turns read-only only when that status is PAYMENT_CLEARED.
- **Kit mapping:** `status` (claim pill), `dialog` (review & submit), **NEW: claimTimeline** (proposed for the redesign).

## CPT coding and billable codes (visit-note side, billing rules)

### CPT panel (`app-cpt-panel`)

- **Entry:** launcher button inside the visit-note editor ("CPT Codes" / "Hide CPT Codes"); opens a modal panel
  (body scroll locked) titled "CPT Codes" with a loading overlay, a **Selected Codes** card (chips with units,
  "ICD-10 Codes:" list, buttons "Save Codes" and "Save and Generate Claim" (tooltip "Generate claim for this
  appointment")), and tabs **Evaluation/Management** | lab/procedure codes.
- **E/M tab:** "Suggestion Panel" — Patient Type (New Patient / Established Patient; disabled display), "Complexity
  based Suggestion" (Straightforward / Low / Moderate / High Complexity; select), warning "Selected complexity differs
  from suggested" with the reasoning text (or "Add reasoning details" → complexity reason dialog), "Visit-Time based
  Suggestion (minutes)"; "Selection Panel" with **Time-based Codes** and **Complexity-based Codes** as selectable code
  cards (`app-code-card`: code, description, linked ICD-10 codes). Lab tab: lab/procedure code cards; empty "No lab or
  procedure codes found. Generate codes first."
- **Data:** `GET` visit-note CPT codes (`cptCodes.selectedCodesDetails[{code, description, reason, complexity, basedOn, units, icd10Codes, selected}]`,
  `linkedIcd10Codes`, `paymentStatus`); save → visit-note CPT endpoint; AMA reference link (2023 AMA MDM E/M chart PDF)
  opens in a new tab.
- **Fee table in code (USD):** new 99202 69.87 · 99203 109.01 · 99204 163.35 · 99205 215.75; established 99211 45 ·
  99212 55 · 99213 85 · 99214 125 · 99215 165; consultation 99242 75 · 99243 115 · 99244 175 · 99245 225.
- **Rules:** read-only once `paymentStatus = PAYMENT_CLEARED`; "Save and Generate Claim" saves codes then opens the
  appointment Claim Generation dialog.

### CPT code selector — sick visit (`app-cpt-code-selector-sick`) and header (`app-cpt-header`)

- **Header:** left panel "New Patient / Established / Referred" tag, large current CPT code (or "—") with caption
  "Current CPT Code", for well visits "Patient Age N years" + "CPT Age Range"; right panel "Linked Diagnoses" + count
  badge + ICD-10 code list. Time-based mode highlights the panel.
- **Coding methods:** **Complexity-Based** (default) and **Time-Based** ("Time with Patient (minutes)", "Enter
  minutes", "Time Thresholds", error "Time Outside Valid Range"), plus **AI Recommendation** ("AI-powered clinical
  analysis", "No AI recommendation yet. Click the button to compute a recommendation based on the current Visit note.",
  "Use AI Recommendation", "Clinical Reasoning", errors "Insufficient Visit note data. Please ensure the Visit note has
  assessment, objective, or subjective data before generating AI recommendations.", "Failed to generate AI
  recommendation. Please try again.") and a **Multi LLM Complexity Analysis** dialog ("Running Multi LLM Analysis...",
  "Combined Analysis", "Individual Results"). Also "CPT Upcoding Suggestions", "Referral Complexity Bonus".
- **Code tables:** complexity → New 99202/99203/99204/99205, Established 99212/99213/99214/99215, Referred
  99242/99243/99244/99245 for Straightforward/Low/Moderate/High (1-2, 3-4, 5-6 … MDM elements); time → New 99202
  15-29 · 99203 30-44 · 99204 45-59 · 99205 60-74 min; Established 99211 <10 · 99212 10-19 · 99213 20-29 · 99214
  30-39 · 99215 40-54 min; Referred 99242 20-29 · 99243 30-39 … min.
- Disabled message "CPT code generation is disabled. Plan generation or manual editing is not allowed."

### CPT code selector — well visit (`app-cpt-code-selector-well`)

"Well Visit CPT Code Rules — Age-based selection criteria for preventive medicine services", tabs New / Established;
codes 99381–99387 (new: <1, 1–4, 5–11, 12–17, 18–39, 40–64, 65+ years) and 99391–99397 (established, same bands); the
patient's age picks the code; header shows age and the code's age range.

### Complexity reason dialog (`app-complexity-reason-dialog`)

Title "Complexity-Based Code Selection"; "You didn't select the suggested complexity-based code: **<code>**"; "Please
provide your reasoning:"; textarea (4 rows, placeholder "Enter your clinical reasoning"); [Cancel] [Save] — Save
disabled until non-blank; returns the reason (stored as the code's reasoning). **Kit:** `dialog` + `field` (long text).

### Billable code options dialog (`app-billable-options-dialog`)

640px dialog opened when a diagnosis' ICD-10 code is not billable (header code). Header (error icon) "Choose a billable
code" + "<code> <name> cannot be billed as coded" + ✕; body loads `GET /diagnosis-verification/billable-alternatives/:icd10Code`
→ `{options:[{icd10Code, name}], total}`; states "Looking up the codes under <code>…", "Could not load the billable codes.
Close and try again.", "<code> has no billable codes beneath it — a different diagnosis is needed."; each option is a row
button (code · name · chevron); "Showing N of M. K more exist in this family."; footer [Keep the current code]. Choosing
patches the diagnosis (`PATCH /diagnosis/:diagnosisId {name, icd10Code, generationMethodUpdateSource: "VERIFICATION"}`).
**Kit:** `dialog` + selectable list (`combobox` results style).

## Patient Report Review (list)

- **Route / entry:** `/dashboard/patient-report-review` (`PatientReportReviewComponent` = `app-patient-report-review`,
  route guard `PHR_ACCESS` + access guard requiring `PATIENT_REPORT_REVIEW_OWN_ORDERS` or `_ALL_ORDERS`; failure toast
  "You do not have permission to access patient reports." and redirect to `/dashboard/patient`). Nav "Patient reports".
  Also opened as a 96vw × 92vh **dialog** straight onto one draft from the visit-note editor when a result has a
  pending patient submission (`data.draftId`).
- **Roles:** SA (bypass) ✓; **RC ✗** (lacks both → toast + redirect, observed); **MA ✓** (`…_ALL_ORDERS`: "review every
  report of the clinic"); **HP ✓** (`…_OWN_ORDERS`: "review reports on the user's own orders (plus external and
  unlinked ones)" — server-side scoping).
- **Purpose:** queue of lab/imaging/procedure reports that patients uploaded from the portal ("drafts"), to be matched
  to clinic orders or recorded as outside results, with values extracted and each order approved or rejected.
- **Layout (observed):** worklist shell: H1 "Patient Report Review", subtitle "Drafts with work remaining" (Pending tab)
  / "All clinic report drafts" (All tab), "<Clinic> · <date>"; toolbar: search "Search by patient name" + ghost
  button "⟳ Refresh" (aria "Refresh list"); filter chips **Pending · N** and **All** (count shown on the active chip);
  table; footer "Showing 1–10 of 60 drafts · Per page …".
- **Columns:** PATIENT (name or "Unknown patient"), SUBMITTED (date-time `MM/DD/YYYY, h:mm AM`), DRAFT STATUS (badge:
  **Pending** amber/warning, **In progress** blue/info, **Completed** green/success), LINKS ("None" or "N pending · N
  approved · N rejected"), ACTIONS (⋯ → **Open**). Row click also opens the menu. No sorting, no column filters; server
  sort `createdAt desc`.
- **States:** empty Pending "No reports awaiting review"; empty All "No patient report drafts found"; error strip
  (red, error_outline) "<message>" or "Failed to load patient report drafts" + [Retry]; loading spinner.
- **API:** `GET /patient-report-submission?page&per_page&tab=pending|all[&searchString]` → `{records:[{patientReportSubmissionId,
  status: PENDING|IN_PROGRESS|COMPLETED, createdAt, patientName, links:[{status: PENDING|APPROVED|REJECTED, …}]}], meta}`.
- **Observation:** with 60 drafts in the clinic the Pending tab and the All tab both reported 60 and the Pending tab
  listed a "Completed" draft (Pending appears to mean "has work remaining", not draft status) — confusing.
- **Kit mapping:** `pageHeader` + `searchBar`(simple)/`combobox` + `tabs` (pills with counts) + `dataTable` + `status`
  + `emptyState` + `pagination` + **NEW: rowActionMenu**.

### Report approval panel (`app-patient-report-approval-panel`) — 2-step wizard

- **Entry:** list row "Open" (replaces the list in place; back arrow returns) or the visit-note dialog path.
- **Header:** ← back, H1 "Review patient report", sub-line "<patient> · Step 1 of 2 · Patient-seeded" (or
  "· Unmatched"), right button **✨ Re-run AI** (disabled while busy). While loading "Loading draft…", "Loading draft
  detail…"; error strip + [Retry].
- **Left column — Report Preview:** card with download icon; embedded document preview (PDF/image via
  `GET /patient-report-submission/:id/staff-file` blob); states "Loading report…", "Preview unavailable <reason>",
  "No file — This draft has no staff-file preview."
- **Right column, step 1:**
  - Segmented toggle (aria "Report source"): **For a clinic order** | **From outside the clinic** (switching from
    clinic with selections asks "Clear clinic-order selections? — Switching to "From outside the clinic" clears order
    selections. The report file is kept." [Stay][Clear & switch]).
  - **REPORT TYPE** "Lab results" / "Imaging" / "Procedure" + **Change type** (inline options + Cancel) or "🔒 Locked"
    with note "An order on this report is already approved, so its type is fixed. To use a different type, reject the
    approved order first."; changing type with incompatible selections asks "Change report type? — This report has N
    <type> order(s) selected. Changing the type to <type> will remove them from this report." [Keep current][Change type].
  - **Clinic orders** card (link icon): instructions "Select order(s) for this report — all selections must be with the
    same provider and the same type. Patient suggestions are prechecked; AI suggestions are hints only (not
    auto-checked)."; orders grouped per encounter ("<SERVICE> · DR. <NAME> · MM/DD/YYYY"); each order = checkbox +
    "<order name> · Dr. <name> · date" + tags "Suggested by Patient" / "Suggested by AI" / "Already linked to this
    report" / disabled reason "Different provider" · "Provider unknown" · "Different type" (tooltips "Only orders with
    the same provider can be approved together" / "A report can include orders of only one type"). Empty: "No clinic
    orders in the eligible window for this patient. Switch to "From outside the clinic" to create new results."
    (`GET /patient-report-submission/staff/patients/:patientId/link-targets?submissionId=…`).
  - **Outside the clinic** variant: card "Confirm orderables" — "Select the orderable for each suggested result before
    continuing — same as the fax upload flow."; AI strip "Found orderables in report" (+ AI badge, "N selected · N
    remaining", status chips Selected / Pick orderable / Not selected / Already linked); rows = checkbox + label + an
    orderable picker (`GET /orderable?filters={"orderableType":[…]}`) + "+" create orderable (drawer); "Add another
    orderable"; empty "No AI suggestions yet. Add an orderable from the catalog below, or re-run AI."
  - Sticky footer: "**N** approve · **N** reject" (+ " · N need an orderable", " · you'll enter a reason for unchecked
    orders on submit") and **Continue to resultables** (approvals selected) or **Submit decisions** (reject-only).
- **Step 2 (resultables):** one card per approved/created orderable ("Create new" tag for outside results) embedding the
  result form (`app-orderable-value-form-interface`: resultable values with certification, collection/reading time,
  comments; AI pre-fill "Extracting results from report..." progress dialog); footer note "Approve links the report and
  saves resultable values." (+ " · rejecting N unchecked test(s) — reason prompted on submit"), [Back] [Submit decisions].
- **Reject reason dialog** (`app-reject-reason-dialog`): "Reason for not approving" — "These orders were unchecked and will
  be rejected. Enter a reason the patient will see." + list of order names + textarea (3 rows, "Reason the patient will
  see…", error "Reason is required.") [Cancel] [Reject & submit].
- **Writes *(from code; none executed — the guard aborted the automatic AI run POST)*:** `POST …/:id/ai/run` (auto on
  open, `{force:true}` on Re-run; progress "Extracting suggestions from report..."), `GET …/:id/ai/suggestions`,
  `POST …/:id/links/sync {addOrderableValueIds, removeLinkIds}`, `POST …/:id/links {orderableValueId}`,
  `PATCH …/links/:linkId {orderableValueId}` (rematch), `DELETE …/links/:linkId`, `POST …/links/:linkId/approve
  {orderableValue: patch}`, `POST …/:id/approve-create-new {orderableId, orderableValue}`, `PATCH …/links/:linkId/reject
  {rejectionReason}`, then `orderable-value` bulk update of extracted values. Result toast "Approved N, rejected N of
  M" (or error + first message); warning "Select at least one test to approve or reject".
- **Rules:** one report = one order type and one provider; patient-seeded links start checked; previously approved
  links are locked; unchecking a pending patient link turns it into a rejection that needs a patient-visible reason.
- **Kit mapping:** **NEW: splitReviewPane** (document preview left, decision form right, sticky decision footer) +
  `steps` (2-step) + `choice` (segmented) + **NEW: groupedPickList** (checkbox rows with tags and disable reasons) +
  **NEW: documentViewer** + `dialog` (reason) + **NEW: aiAssistStrip** (run/re-run, progress, suggestion tags).

### Report document delete dialog (`app-report-document-delete-dialog`)

- **Entry:** PHR → Orders & results row action "Delete report document" — super admin only, not read-only, row has a
  report document of a deletable type *(from code)*. Never opened.
- **Content:** 620px dialog; header (delete badge) "Delete report document" + document name + ✕; impact sections from
  `GET /orderable-value/report-document/:documentId/delete-impact`: **Will be permanently removed** (each result
  "<name> · <type>" — "Result and its N values · reported <date-time>"; the document — "The document and its uploaded
  file" or "The document (its file is kept — it is the patient's own portal submission)"; other order documents on
  the same file; patient-submitted report links; notifications — "About <result> · hidden from N inboxes · unsent
  e-mail/SMS cancelled"), **Will go back to awaiting results** ("<name> · <type> order" — "<old status> → <new status>.
  Its values, report and report dates are cleared; the order and its specimen stay."), **Will stay, but change**
  (visit/order/clinical/nurse notes citing the result; Early warning score / Triage score links). **Who will be
  notified:** per audience (staff who received notifications, the patient) a question "N staff members received these
  notifications and will be told they were removed, by <channels>. Choose the reason they'll see:" / "The patient was
  notified about this document. Choose the message they'll receive by <channels>:" with radio presets + "Don't notify
  staff" / "Don't notify the patient", or "No staff received a notification about this document." / "The patient
  wasn't notified about this document, so they won't get a message." Warning "This cannot be undone. Emails and SMS
  already sent cannot be recalled." [Cancel] [Delete] — Delete disabled until each notified audience has a choice.
  Confirm → `DELETE /orderable-value/report-document/:documentId?staffMessage&patientMessage` → "Report document deleted".
- **Kit mapping:** **NEW: impactPreviewDialog** (grouped consequences + audience choices + typed confirm).

### Order notes from this report (`app-report-responding-order-notes-dialog`)

Dialog "Order notes from this report" listing visit/order notes that respond to the report's results (deduplicated by
document; `GET /orderable-value/:id/responding-order-notes` per result): each row Date · Provider · Linked orderables ·
Orders (names joined with "; ", "—" when none) · e-mail status badge; actions **View note** (completed notes → PDF) and
**Edit note** (if the user may edit in that state). States: spinner, "There are no order notes for this report.",
toast "Could not load order notes for this report". Footer [Close]. **Kit:** `dialog` + list of `facts` rows.

## PHR "Encounters" tab — legacy call encounters (`phr-encounter-table`, `app-encounter-form`, `app-encounter-view`)

A second, older **Encounter** entity (`/encounter`, distinct from `visit`) appears in the patient chart *(from code)*:
- **Table** "Encounters" with button **Add Encounters** (disabled in read-only charts): columns Encounter Date
  (`MM/DD/YYYY` from `visitDateInt`), Encounter Type (APPOINTMENT / CALL), Clinic, Service State (e.g. UNDELIVERED),
  Service Cost, Encounter Notes; search, refresh, column filters; empty "No encounter records found";
  `GET /encounter/patient/:patientId?page&per_page&…`. Row menu: **View Details** · **View Visit Note** (→
  `/dashboard/visit-note-manual/create-visit-note-manual/:appointmentId`) · **View Visit Note (PDF)** (if `soapPdfUrl`) ·
  **View Visit Summary (PDF)** (if `visitSummaryPdfUrl`).
- **Create Encounter** drawer (`app-encounter-form`): title "Create Encounter" / "Edit Encounter", heading "Service
  Provider", **Select Department \*** (`GET /deparment` [sic]) → **Select Service \*** (`GET /services/by-department/:id`,
  disabled until a department is chosen) → shows "Service Cost: $ N"; [Cancel] [Create/Update]; save →
  `POST /encounter {encounterDate: now, encounterType: "CALL", patientId, servicesId, serviceCost, serviceState: "UNDELIVERED"}`
  → "Encounter created successfully".
- **Encounter Details** dialog (`app-encounter-view`, 600px): title "Encounter Details"; header "Encounter" + type
  badge (APPOINTMENT primary / CALL secondary) + date badge; **Encounter Information** (Encounter Date, Encounter Type,
  Service Provided); **Provider Information** (Provider Name, Provider Email, Provider Phone, Specialization);
  **Patient Information** (Patient Name, Patient Email, Patient Phone, Date of Birth); **Encounter Notes**; [Close].
- **Redesign note:** two unrelated "encounter" concepts (visit vs. call encounter) share the name — merge into one
  encounter model with a type (in-person visit, telehealth, phone call).

## Patient journey timing (stat dashboard cards + details dialog)

- **Where:** stat dashboard (Dashboards group) → `app-patient-timing-cards` + `app-journey-timing-details-dialog`;
  documented here because it measures the encounter journey (check-in → pre-consult → consult → checkout).
- **Cards (4):** **Patient Wait Time** (actual column "Actual Wait Time", breakdown "Wait Breakdown" with footer rows
  "Pre-consult wait" and "Consult wait"), **Time with MA / Pre-Consult** (staff column MA), **Time with Provider**
  (staff column Provider), **Total Visit Duration**. Each card: title + info icon, average duration (formatted, tooltip
  with exact value), "Threshold: <min>-<max> min" (tune icon), status pill In Range / Out of Range, counts (green "In
  Range", red "Out of Range"), a two-segment distribution bar (min 4% width when >0), footer breakdown, **View details**.
  Status = Out of Range when the average is below `tooShortMinutes` or above `tooLongMinutes`.
- **Details dialog** (1180px, max 88vh): title = card title + ✕; tabs **In Range (N)** / **Out of Range (N)** (opens on
  Out of Range when any); summary "NN% in range|out of range"; table Patient · <Actual …> · [MA | Provider] · [<…>
  Breakdown: "Label: duration | …"] · Status pill; empty "No patients in this range."
- **Data:** `patientTimingCardsData.{patientWait|timeWithMa|timeWithProvider|totalVisitDuration} = {averageMs, threshold
  {expectedMinMinutes, expectedMaxMinutes, tooShortMinutes, tooLongMinutes}, sampleCount, inRangeCount, tooShortCount,
  tooLongCount, outOfRangeCount, outOfRangePercent, preConsultWaitAverageMs, consultWaitAverageMs, rows[{patientName,
  durationMs, status, maName, providerName, breakdown[{label, durationMs}]}]}` (from `/multi-dashboard/data`).
- **Gap:** the encounter itself shows no journey timeline; the timestamps exist only in this aggregate.
- **Kit mapping:** `meter` (segmented) + `status` + `dialog` + `tabs` + `dataTable`; proposed **NEW: journeyTracker**
  on the encounter.

## Small shared cells

- **Last-seen provider** — cell (`app-last-seen-provider-cell`, patient lists): provider display name (+ "Inactive" tag)
  and date `MM/DD/YYYY`, "–" when none; banner (`app-last-seen-provider-banner`, patient card): "📅 Last seen: <name>
  [Inactive] · <date>". Source `patient.lastSeenProvider{doctorId, displayName, isActive, lastSeenDateInt}`.
- **Triage score cell** (`app-triage-score-cell`) and **EWS cell** (`app-ews-cell`) — RPM work list (rpm-ai, Clinical
  ops group): coloured score badge (risk class from score; "—" when null; blink on update), relative time ("N min ago",
  tooltip exact), info "i" tooltip "Vitals … / Reasoning …", trigger badge (who/what triggered the score). Not used on
  encounter or service tables.
- **Transfer / escalation cell** (`app-transfer-cell`): "<from actor> (<employee>) → <to actor> (<employee>)" with an
  up/down trend arrow by escalation level (System 0 < AI agent 1 < Nurse 2 < Provider 3 < Emergency 4), "assigned by"
  line, relative time. RPM only.
- **Kit mapping:** `avatar`/text cell; `status` (score badge, tone by threshold); `countdown`-style relative time.

## Legacy invoice CRUD (code only, no route)

`invoice-table` / `app-invoice-form` (Invoice Number \*, Visit \*, Due Date, Discount Amount \* (default 0), Discount
Description, Notes; statuses OPEN / CLOSED / CANCELLED; "Invoice created/updated successfully") and `invoice-item-table`
/ `app-invoice-item-form` (Invoice \*, Service Instance \*, Description \*, Unit Price \*, Units \*, Patient Responsibility \*,
Insurance Responsibility \*, Discount Amount \*, Discount Description, Notes; table columns Service Instance #, Patient
Name, MRT No, Service / appointment name, Service From/To, Appt from). Invoices and items are created implicitly by
the encounter and service flows; these screens are not reachable from navigation.

## Flows

### F1 — Front desk to billing (end to end)

```mermaid
flowchart TD
  A[Receptionist opens Encounters] --> B{Patient found?}
  B -- no --> C[+ New patient: registration wizard] --> D
  B -- yes --> D[Pick patient: card shows coverage, last seen, pending payments]
  D --> E{Registration complete?}
  E -- no --> E1[Start disabled: 'Please ensure patient information is complete'] --> E2[Patient Form / Email intake form] --> E
  E -- yes --> F[Start encounter: POST /visit creates visit + invoice]
  F --> G[Encounter dialog opens]
  G --> H[Add services: Add Appointment / Add Booked Appointment / Add Order / Add Lab-Other]
  H --> I[Service dialog: payment mode, service, provider + slot, copay/deductible, ICD-10]
  I --> J[(service instance NEW + invoice item, consult also books appointment + visit note)]
  J --> K[MA: Services queue -> Resume / Pre-Consult]
  K --> L[Provider: Consult -> visit note -> CPT -> sign]
  L --> M[(consult service COMPLETE, lab/imaging results recorded)]
  G --> P[Payments: Add Payment record or Add Online Payment link / card reader]
  M --> N{claim-status canGenerate?}
  N -- no --> N1[Generate Claim disabled: 'Service X is not completed yet.']
  N -- yes --> O[Generate Claim review -> POST /ezclaim/claims/visit/:id]
  O --> Q[Claim status: CLAIM GENERATED]
  N -- yes --> R[Close Encounter confirm -> visit CLOSED]
```

### F2 — Encounter (visit) status

```mermaid
stateDiagram-v2
  [*] --> OPEN: Start encounter (any role with SERVICEINSTANCE_CREATE_RECORD)
  OPEN --> CLOSED: Close Encounter (canEditEncounter AND claim-status.canGenerate, confirm, irreversible)
  OPEN --> OPEN: hide / unhide (only when no services, invoice items or payments)
  OPEN --> CANCELLED: (enum only, no UI)
  CLOSED --> [*]
  note right of OPEN
    isHidden flag toggled by PATCH /visit/:id/toggle-hide
    notes autosaved by PATCH /visit/:id
  end note
```

### F3 — Claim status of an encounter (derived)

```mermaid
stateDiagram-v2
  [*] --> NoClaimYet : encounter created ("-")
  NoClaimYet --> ReadyToBill : server rule — billable insurance services completed ("Ready")
  ReadyToBill --> NoClaimYet : a service reopened / added and not complete (inferred)
  ReadyToBill --> ClaimGenerated : Generate Claim (POST /ezclaim/claims/visit/∶id) sets ezClaimId
  ClaimGenerated --> [*]
  note right of ClaimGenerated: no submitted / accepted / denied / paid states exist in the UI
```

### F4 — Service instance state machine (union of all roles; guard = role's `serviceInstanceTransitions`)

```mermaid
stateDiagram-v2
  [*] --> NEW: service saved in the Service dialog
  NEW --> CONFIRMED: Mark as Confirmed [SA RC MA HP]
  NEW --> DECLINED: Mark as Decline + confirm [SA RC HP]
  NEW --> CANCEL: Mark as Cancel + confirm + Cancellation Note [SA RC HP]
  NEW --> ERROR: Mark as Error + confirm [SA RC]
  CONFIRMED --> NEW: Mark as New [SA RC]
  CONFIRMED --> IN_PROGRESS: Mark as In Progress [SA RC MA HP] / opening pre-consult or consult (server)
  CONFIRMED --> CLOSED: allowed [SA MA] but no menu item ("Mark as Closed" never rendered)
  CONFIRMED --> CANCEL: [SA RC HP]
  CONFIRMED --> ERROR: [SA RC]
  IN_PROGRESS --> COMPLETE: Mark as Complete [SA RC MA HP] — not offered for consultations (signing the note completes them)
  IN_PROGRESS --> CLOSED: allowed [SA RC] (no menu item)
  IN_PROGRESS --> CANCEL: [SA RC MA HP] — hidden once the plan is finalized
  IN_PROGRESS --> ERROR: [SA RC] — hidden once the plan is finalized
  COMPLETE --> CLOSED: allowed [SA RC] (no menu item)
  DECLINED --> NEW: Mark as New [SA RC] / Convert to Cash (also sets SELF_PAY)
  CANCEL --> [*]
  ERROR --> [*]
  CLOSED --> [*]
```

Side effects and guards *(from code)*: CANCEL deletes related order result data and cancels the linked appointment /
visit note (warned in the confirm); every negative transition from IN_PROGRESS gets an extra warning; CANCEL requires a
reason; consultation stages inside IN_PROGRESS come from the visit note (Preconsult · Interview → Edit → Complete →
Consult · Interview → Edit → Edit SOAP → Plan finalized → Complete); lab/imaging stages come from the result
(Awaiting → Sample collected → Report uploaded → Result received, ± Pending approval). Payment mode is a separate
attribute: Convert to Insurance (NEW, SELF_PAY rows) and Convert to Cash (NEW or DECLINED, INSURANCE rows; resets to NEW).

### F5 — Payments

```mermaid
stateDiagram-v2
  state "Payment record (manual)" as PR {
    [*] --> Recorded : Add Payment (cash / cheque / Venmo …) POST /payment-record
    Recorded --> Removed : (code only) DELETE /payment-record/∶id
  }
  state "Payment intent (online)" as PI {
    [*] --> PENDING : Add Online Payment POST /payment-intent (+ optional e-mail / SMS link)
    PENDING --> PENDING : Copy link / Send by Email / Send by SMS
    PENDING --> PENDING : Pay by Square / Stripe terminal (checkout pushed to the clinic's reader)
    PENDING --> COMPLETED : patient pays via link or card reader (server / webhook, inferred)
    PENDING --> CANCELLED : Cancel Payment (native confirm) POST /payment-intent/∶id/cancel
    COMPLETED --> [*]
    CANCELLED --> [*]
  }
```

Balances per encounter = due buckets (from service lines) − paid buckets (from payment records by payment type);
pending online payments count separately ("Patient has N pending payment(s)").

### F6 — Patient report review

```mermaid
flowchart LR
  P[Patient uploads report in portal] --> D[(Draft PENDING, links PENDING, patient-seeded)]
  D --> O[Staff opens draft: preview + AI suggestions auto-run]
  O --> S{Source}
  S -- For a clinic order --> C[Check orders: same provider, same type] --> R2[Step 2: enter / AI-extract result values]
  S -- From outside the clinic --> X[Pick orderable per AI row or add manually] --> R2
  C -- unchecked patient links --> RJ[Reason for not approving -> links REJECTED]
  R2 --> A[Submit decisions: approve links / create new results, bulk-save values]
  A --> DS{All links decided?}
  DS -- yes --> DC[(Draft COMPLETED)]
  DS -- no --> DI[(Draft IN_PROGRESS)]
```

Link states: PENDING → APPROVED (locks report type) | REJECTED (reason visible to the patient); REJECTED links can be
re-approved (they stay "approvable").

## Entities

**Visit (encounter)** — `/visit`

| Field | Type | Req | Enum / format | Relation |
|---|---|---|---|---|
| visitId | uuid | ✓ | | |
| visitNumber | int | ✓ | shown zero-padded (5) | per clinic sequence (inferred) |
| visitDate / visitDateInt | datetime / int | ✓ | `YYYYMMDD` clinic date | |
| status | enum | ✓ | OPEN, CLOSED, CANCELLED | |
| notes | text | | autosaved | |
| isHidden | bool | | only empty encounters | |
| insuranceSnapshot | JSON string | | array of policy cards (primary/secondary/tertiary) frozen at creation; editable via "Update Insurance" | |
| ezClaimId, ezClaimTransactionId, ezClaimCreatedAt | string / datetime | | set when a claim is generated | clearing house |
| claimReadyNotificationSent | bool | | | |
| calculatedClaimStatus | derived | | `-`, Ready, Claim Generated | |
| patientId, clinicId | uuid | ✓ | | Patient, Clinic |
| invoice | object | ✓ | `{invoiceId, invoiceNumber, dueDate, notes, discountAmount, discountDescription, invoiceBillUrl, items[], paymentRecords[]}` | 1:1 Invoice |
| serviceInstances | list | | | 1:n Service instance |

**Service instance** — `/service-instance`

| Field | Type | Req | Enum / format | Relation |
|---|---|---|---|---|
| serviceInstanceId, serviceNumber | uuid, int | ✓ | number padded to 5 | |
| serviceInstanceState | enum | ✓ | NEW, CONFIRMED, DECLINED, IN_PROGRESS, COMPLETE, CANCEL, CLOSED, ERROR | |
| modeOfPayment | enum | ✓ | INSURANCE, SELF_PAY | |
| serviceId | uuid | ✓ | | Service (catalog: name, price, serviceType CONSULTATION/LAB/IMAGING/PROCEDURE/VACCINATION/OTHER, consultSubType SICK_VISIT/WELL_VISIT, duration, orderableId, serviceCptCode) |
| visitId | uuid | ✓ | | Visit |
| appointmentId | uuid | consult | | Appointment (date, duration, doctor, soapNote{soapNoteState, signDateTime, inPerson, cptCode, plan, PDF urls}) |
| doctorId / externalProviderId / employeeId | uuid | | | Doctor / External provider |
| inPerson | bool | | In person / Telehealth | |
| labOrderId / imagingOrderId / procedureOrderId / vaccinationId | uuid | | one per order type | Order |
| orderableValueId | uuid | | | Result (orderable value: status, values, document, hasPendingReportLink) |
| notes, reason (cancel) | text | cancel reason required | | |
| serviceIcd10Codes | list | | `{globalDiagnosisCatalogId, icd10Code, name, isBillable}`; ≤4 used on claims | Diagnosis catalog |
| soapNoteCptCode / soapNoteIcd10Codes / soapNoteConsultSubType | derived | | from the visit note | |
| ezClaimServiceLineId | string | | | claim line |
| createdAt / deliveredAt / updatedAt | datetime | | | |
| invoiceItem | object | ✓ | see below | 1:1 Invoice item |

**Invoice item** — `{invoiceItemId, description, unitPrice, units, priceFromCptTable, patientResponsibility (copay or
self-pay amount), insuranceResponsibility, deductible, discountAmount, discountDescription, notes, serviceInstanceId, invoiceId}`.

**Payment record** — `/payment-record`: `{paymentRecordId, paymentNumber, amount*, paymentType* (PATIENT_COPAY,
PATIENT_SELF_PAY, INSURANCE_PAYMENT, DEDUCTIBLE, REFUND), paymentMethodId*, referenceNo, receiptNo, paymentDate,
transactionDateInt* (YYYYMMDD), notes, invoiceId*, invoiceItemId* (service line), createdAt}`.

**Payment intent** — `/payment-intent`: `{paymentIntentId, paymentIntentNo, amount* (≥0.01), paymentType*,
paymentIntentStatus (PENDING, COMPLETED, CANCELLED), paymentUrl, paymentMethodId*, notes, isEmail, isSms, invoiceId*,
invoiceItemId, invoice{items[], visit{patient{preferredContactMethod, smsConsent, smsSubscription}}}, createdAt}`.

**Payment method** — `{paymentMethodId, methodName, requiresReference}`. **Payment device** — `{deviceName*, deviceId*,
clinicId*, paymentMethodId*}`.

**Claim status** — `GET /visit/:id/claim-status` → `{canGenerate, message}`.

**Patient report submission** — `{patientReportSubmissionId, status (PENDING, IN_PROGRESS, COMPLETED), createdAt,
patientId, patientName, entryMode (CLINICAL_ORDERS, EXTERNAL), documentUploadId, links[{patientReportSubmissionLinkId,
orderableValueId, orderableName, orderableType (LAB, IMAGING, PROCEDURE), status (PENDING, APPROVED, REJECTED),
rejectionReason}]}`; link target `{id, name, serviceName, doctorId, doctorName, appointmentId, appointmentDateInt, type,
hasApprovedReportLink}`; AI suggestions `{existingMatches[{orderableValueId}], …}`.

**Encounter (legacy call encounter)** — `/encounter`: `{encounterId, encounterDate, visitDateInt, encounterType
(APPOINTMENT, CALL), patientId, providerId, servicesId, serviceProvided, serviceCost, serviceState (e.g. UNDELIVERED),
encounterNotes, clinic, provider{user, specialization}, appointment{soapNote{soapPdfUrl, visitSummaryPdfUrl}}}`.

**Insurance snapshot card** — `{insuranceType (PRIMARY, SECONDARY, TERTIARY), insuranceCompany, ezClaimInsuranceId,
trizettoPayerId, coverageType, relationshipToPatient, insuranceMemberID, insurancePlan, insuranceGroupNo, planClass,
coverageStatus, activeDate, expiryDate, copayAmount, coInsurancePercent, yearlyDeductible, deductibleDue, deductibleMet,
coverageAndBenefits, eligibilityLastCheckedTime, cardFrontUrl, cardBackUrl}`.

**Patient (as used here)** — `{patientId, hospitalNo, preferredContactMethod (TEXT, EMAIL, PHONE), smsConsent,
smsSubscription, lastSeenProvider{doctorId, displayName, isActive, lastSeenDateInt}, user{fullName, phoneNumber, email,
dateOfBirthInt, gender}}`; insurance status `{primary|secondary|tertiary: {exists}}`; pending payments `{count}`.

## Reusable elements

Kit elements used across this group: `pageHeader` (banner), `dataTable`, `status`, `filters`, `pagination`,
`emptyState`, `dialog` (modal, sheet, fullscreen, confirm), `tabs`, `field`, `combobox`, `choice` (segmented / cards),
`calendar`, `facts`, `priceSummary`, `steps`, `meter`, `avatar`. New generic elements needed:

1. **workQueueTable** (= `dataTable` + `filters` + **datePeriodPicker** + **stagedStatus** + **rowActionMenu**) —
   *Purpose:* any staff work list whose rows move through a workflow (encounters, services, report drafts, orders,
   specimens, fax inbox, RPM). *Key props:* `columns` (with formats: id-padded, money, date-time, enum→label),
   `statusColumn {field, labels, tones, subStage(row)}`, `primaryAction(row) → {label, action}` (e.g. "Resume" that
   resolves per type/state), `menu(row, user) → groups[]`, `filters` (chip menus with "Any …" reset, select, search with
   debounce), `datePeriod`, `pageSize` options, `export {confirmSummary, endpoint, fileName}`, `onRowClick` (open record —
   not a menu), `bulkActions`, `savedViews`. *Variants:* page (hero + toolbar) / embedded (no chrome, inside a dialog) /
   compact; cards on phones. *States:* skeleton loading, empty with next step, error + retry, filtered-empty with
   "clear filters", no-permission. *a11y:* sortable headers expose `aria-sort`; row menu button labelled "Actions for
   <row id>"; status conveyed by text + icon not colour only; keyboard: Enter opens row, Shift+F10 / ⋯ opens menu.
2. **rowActionMenu** — *Purpose:* one predictable row menu for workflow records. *Key props:* `groups[]` — *Open*
   (view, edit, open parent record, open chart in new tab), *Clinical* (pre-consult, consult, results, specimens,
   notes, PDFs), *Workflow* (the allowed next states, each with a confirm preset: `none` / `confirm(text)` /
   `confirm + reason(field)` and an optional warning list), *Billing* (convert payment mode), *Share* (submenu);
   `item {label, icon, action, when(row, user), disabledReason?, destructive?, confirm?}`. *Variants:* button-anchored
   menu, right-click menu, bottom sheet on phones. *States:* disabled items with reason tooltip; empty → hide the ⋯
   button. *a11y:* `role=menu`, arrow-key navigation, submenu with →/←, actions fire on **click/Enter only** (the
   reference fires on mousedown), focus returns to the trigger. *Reuse:* every list with row actions (appointments,
   orders, specimens, staff, documents).
3. **datePeriodPicker** — *Purpose:* pick the period a work list shows. *Key props:* `mode` (today | day | range | all),
   `value`, `quickRanges` (1W, 1M, 3M, 6M, 1Y), `timeZone` (clinic zone, shown as a hint), `min/max`. *Variants:* chip
   row + day stepper (‹ date ›), range fields with calendar popover, compact single button. *States:* disabled; range
   draft vs applied (Apply / Cancel). *a11y:* stepper buttons labelled "Previous day"/"Next day"; the date button says
   "Select date, currently …"; calendar grid keyboard navigable. *Reuse:* schedules, reports, dashboards, inbox.
4. **stagedStatus** — *Purpose:* show a workflow state and where inside it the record is. *Key props:* `state`,
   `labels`, `tones`, `icon`, `subStage` text, optional `step/total`. *Variants:* pill, dot + text, pill with second
   line. *States:* unknown state → neutral. *a11y:* text label always present; tone not the only signal. *Reuse:*
   services, orders, appointments, report drafts, claims.
5. **moneyInput** — *Purpose:* enter or display an amount of money safely. *Key props:* `currency` (USD), `min`
   (e.g. 0.01), `max` (e.g. remaining balance), `allowNegative` (refunds only), `readOnly`/`computed` with an "auto"
   badge and optional `onRecompute` (with an explanation instead of a blocking confirm), `hint` (e.g. "Balance $X"),
   `step`. *Variants:* plain field, inline cell editor, large amount-due display, compact read-only. *States:* empty,
   invalid (below min / above balance — exact message), loading (spinner in the suffix while a server value such as a
   deductible loads), disabled. *a11y:* label includes the currency, value read back formatted, mouse-wheel never
   changes the value, errors announced via `aria-describedby`. *Reuse:* payments, service pricing, CPT insurance
   pricing, invoices, refunds, inventory costs.
6. **paymentMethodPicker** — *Purpose:* choose how money is collected. *Key props:* `methods[]
   {id, name, kind: manual | link | terminal, requiresReference}`, `devices[]` for terminals (name, status), patient
   contact consents (e-mail, SMS) for links, `value`. *Variants:* radio cards grouped by kind (Manual: cash, cheque,
   wallet · Send link: e-mail/SMS · Card reader: device list), compact select. *States:* none configured (admin hint),
   SMS not allowed (offer e-mail fallback inline instead of a later prompt), device offline/busy, reference field shown
   only when required. *a11y:* radio group with legend, consent warnings tied to options. *Reuse:* Add Payment, Add
   Online Payment, deposits, refunds, patient portal checkout.
7. **ledgerSummary** — due / paid / balance per payer bucket (self pay, copay, deductible, insurance) and totals, with
   pending online amounts; variants: compact strip, two-column card, per-line breakdown; computed server-side across
   all payments. Reuse: encounter, patient account, billing reports.
8. **journeyTracker** (status timeline) — *Purpose:* show where an encounter (or order, claim) is in its journey.
   *Key props:* `steps[] {key, label, at?, actor?, durationMs?, threshold?}`, `current`, `orientation`. Encounter steps:
   scheduled → checked in → pre-consult (MA) → consult (provider) → note signed → checked out → billed → claimed.
   *Variants:* horizontal stepper in a header, vertical timeline in a side panel, compact dots in a table cell.
   *States:* done / current / upcoming / skipped / blocked (with reason, e.g. "Service X not completed"); duration
   badge in or out of the expected range (thresholds as on the dashboard). *a11y:* ordered list, `aria-current="step"`,
   durations in text. *Reuse:* encounter dialog, appointment detail, order tracking, claim lifecycle, report review.
9. **documentViewer** (PDF / document preview dialog) — *Purpose:* preview generated or uploaded documents without
   leaving the workflow. *Key props:* `documents[] {key, label, url | generate()}`, `actions` (download, print, full
   screen, regenerate, e-mail with recipient confirm), `readOnly`. *Variants:* modal dialog with tabs (All / Lab /
   Imaging / Referral), side panel, left pane of a split review screen. *States:* loading, not generated yet
   ("Generate"), generating (progress), error ("Unable to load — Regenerate"), no content ("No lab orders for this
   note"). *a11y:* titled iframe/image with alt, focus trap, Esc closes, toolbar buttons labelled. *Reuse:* invoice bill,
   payment receipts, visit summary, order PDFs, inbound faxes, patient-uploaded reports, lab reports.
10. **patientBanner** — avatar + name + registration status, contact facts (phone, e-mail, DOB, MRN), coverage chips
    (primary/secondary/tertiary ✓/✗), last-seen provider, alert strip (pending payments, incomplete registration) and
    actions (update insurance, patient form, send intake form). Reuse: encounter, chart, scheduling, messaging.
11. **coverageCard** — one insurance policy (payer, plan, member/group, relationship, dates, copay, coinsurance,
    deductible met/remaining, eligibility status + "view details"); read-only and editable variants. Reuse: patient
    registration, encounter snapshot, claims, eligibility.
12. **reviewAndSubmit** — read-only summary groups (patient, coverage, lines) + automatic checklist of blocking issues
    (missing DOB, missing ICD-10, non-billable code, payer id) + primary submit with progress and result. Reuse: claim
    generation, order submission, e-prescribing.
13. **splitReviewPane** — document on the left, decision workflow on the right (segmented source, grouped pick list,
    step 2 forms), sticky footer with live counts ("1 approve · 0 reject") and the next action. Reuse: report review,
    fax triage, result upload.
14. **groupedPickList** — selectable rows grouped by a header (encounter / date / provider) with tags ("Suggested by
    patient/AI", "Already linked") and per-row disabled reasons; single or multi select. Reuse: order picker, link
    targets, booked appointments.
15. **impactPreviewDialog** — destructive action preview: "will be removed / will revert / will change" groups,
    audience notification choices (preset messages or "don't notify"), irreversible warning, Delete enabled only when
    every required choice is made. Reuse: document delete, merge patients, cancel orders.
16. **codeChips** — removable code chips (ICD-10 / CPT) with name tooltip, billable flag, limit hint ("max 4 on
    claims") and an "Add code" search dialog (min 2 chars, columns code · name · billable). Reuse: services, visit
    note, claims, orders.
17. **exportButton** — export with a confirm summarising filters and record count, async progress, file naming, success
    toast; disabled at zero rows with tooltip. Reuse: every list.
18. **autosaveIndicator** — "Saving… / Saved / Couldn't save — retry" next to autosaving fields (encounter notes).
19. **aiAssistStrip** — run / re-run AI with a progress dialog, suggestion badges, failure message and "hints only"
    disclaimer. Reuse: report review, CPT suggestions, fax extraction.
20. **claimTimeline** *(proposed)* — claim lifecycle per encounter (ready → generated → submitted → accepted/rejected →
    paid/denied) with payer responses; the reference app only has "generated".
21. **slotPicker** — date + available time-slot chips for a provider and duration, holiday warnings (shared with
    Scheduling).

## Open questions

- **Writes not executed** (look-only): server behaviour after Start encounter, Save service, state changes, payments,
  online payment intents, claim generation and Close Encounter is documented from code; side effects such as "CANCEL
  deletes result data" and "linked appointment/visit note marked cancelled" come from confirm texts.
- **What makes an encounter "Ready to bill"** and what `claim-status` checks beyond "all services completed" is
  server-side; only one message was seen ("Service <name> is not completed yet.").
- **Opening pre-consult/consult** — whether it moves the service CONFIRMED → IN_PROGRESS automatically could not be
  verified (not opened: the visit-note editor autosaves; owned by the visit-note group).
- **Payment intent completion** (link paid, terminal approved, webhook) and statuses other than COMPLETED / CANCELLED
  are not visible in the UI code.
- **Explored encounters had no payment records or payment intents**, so those tables' populated rows and row menus were
  not observed (columns and actions are from code).
- **Not opened because opening generates files:** Order PDFs dialog, Print Invoice Bill / View Receipt, Visit Summary.
  **Export CSV** confirm was not shown: the guard swallows the button click (its icon text "upload" matches the deny list).
- **"Mark as Closed"** is an allowed transition for SA/RC/MA but the menu never renders it (missing label) — bug or
  intentional? Same for the "Waiting List" appointment type (enum present, no button) and payment "Remove" / "Edit"
  (code paths without entry points).
- **Balances** are computed client-side from the current payment-table page (10 rows) — wrong for >10 payments?
- **Visit status CANCELLED** exists in the enum but nothing sets or filters it.
- **Time zone:** the clinic is UTC+14 while the browser is UTC+5; "Today" lists were empty and two different dates
  were shown on the same header. Which zone is authoritative for reports and claims?
- **Pending vs All** on Patient Report Review showed the same total (60) and Pending listed a Completed draft.
- **Data exposure:** `GET /service-instance` returns the full patient user record (including a `password` key) and the
  full clinic record for every row — flagged for the new product's API design.
- **Triage/EWS/transfer cells** belong to the RPM work list, not to encounters; journey timing exists only as dashboard
  aggregates — the encounter has no per-visit timeline.
- The legacy PHR "Encounters" (call encounters) and the visit-based "Encounters" are two unrelated models with the
  same name.
