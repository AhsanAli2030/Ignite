# Patient Health Record (PHR / patient chart)

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Source: reference app, route `/dashboard/new-phr/:id` (NewPhrModule, shell component `new-phr-patient`), explored look-only as
> Super Admin (SA), Receptionist (RC), Medical Assistant / nurse (MA) and Healthcare Provider (HP), plus the minified bundle.
> Facts marked *(from code)* were read from the bundle; *(observed)* were seen in the running app; *(inferred)* are deductions.
> No patient identity is reproduced; formats are described instead.

## Overview

The PHR is the longitudinal chart of one patient. It aggregates everything the clinic knows about the patient across
encounters: identity banner + alerts, a vitals dashboard with trends, remote-patient-monitoring (RPM) readings, an activity
log, all orders and results (labs, imaging, procedures, referrals, vaccinations, specimens), the curated **master lists**
(ICD-10 problem list, allergies, medications, past medical / surgical / social / family history, vaccinations, screenings),
care plans + goals, care directives (treatment/care-experience preferences), documents and clinical notes.

Two layers of clinical data exist and the redesign must keep them distinct:

| Layer | What it is | Where it comes from | Where shown |
|---|---|---|---|
| **Encounter data** | Diagnoses, medications, allergies, orders recorded *inside a visit note* (SOAP note) | Visit-note editor (other module) | Dashboard cards ("Active problems", "Medications"), "View all" history dialog (grouped per encounter), Orders tab |
| **Master lists** ("Master …") | The patient's curated, de-duplicated, longitudinal lists with start/end dates, verification, audit columns | (a) typed directly in the chart, (b) **exported from a visit note** ("export to master" dialogs), (c) AI medication-photo import, (d) intake form | Tabs *ICD-10 List*, *Meds and Allergies*, *History*, *Preventive Care*; banner chips; PDF export |

Users: providers (full write), nurses/MAs (write master lists, care plans, external results, specimens), receptionists
(read-only chart), super admin (bypasses all permission checks). Entry points: patient directory row action, encounter /
visit-note screens (PHR menu inside the visit note opens the chart in a dialog: inputs `isDialog`, `initialTab`,
`initialCarePlanId`, `carePlanVisitId`), notifications/patient-report review, deep links with `?tab=`.

Connected modules: Visit notes (export-to-master, import-from-master, care-plan goals ↔ SOAP), Orders/results &
specimens, Scheduling (activity log), RPM programme (register RPM, RPM vitals), Documents, Messaging (activity), Patient
registration/intake (Edit Intake Form dialog), Reports (PDF export).

## Screen inventory

| Screen / part | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Chart shell: banner + section pills | `/dashboard/new-phr/:id[?tab=<name>]`; patient directory row action "PHR"; visit-note PHR menu (dialog mode) | ✓ (bypass) | ✓ read-only lists | ✓ | ✓ | page |
| No-access state | same route without `PHR_ACCESS` | – | – | – | – | page state |
| Dashboard tab | default tab | ✓ | ✓ | ✓ | ✓ | tab |
| "View all" history dialog (`table-dialog` + `appointments-by`) | Dashboard card → *View all* | ✓ | ✓ | ✓ | ✓ | dialog |
| Export Patient Records (`app-phr-export-pdf-dialog`) | banner *Download PDF* | ✓ | ✓ | ✓ | ✓ | dialog |
| Edit Intake Form dialog | banner *Edit Intake Form* (view mode when read-only) | ✓ | ✓ | ✓ | ✓ | dialog (owned by registration module) |
| Register RPM dialog (`app-create-rpm-dialog`) | banner *Register RPM* (hidden once referred) | ✓ | ✓ | ✓ | ✓ | dialog |
| RPM Vitals tab (`phr-rpm-vitals-and-observations` = `phr-vitals` + `phr-observations-table`) | pill *RPM Vitals* | ✓ | ✓ | ✓ | ✓ | tab |
| Add Vitals drawer, vital trend dialog (`app-vital-trend-dialog`), charts grid | RPM Vitals tab | ✓ | ✓ | ✓ | ✓ | drawer/dialog |
| Activity tab (`phr-patient-interactions`) + Add Phone Call + communication details dialog | pill *Activity* | ✓ | ✓ | ✓ | ✓ | tab/dialog |
| Orders tab (`phr-orders-results` → `phr-orders-results-list`): table / timeline / document / specimens views | pill *Orders* | ✓ | ✓ | ✓ | ✓ | tab |
| ICD-10 List tab (`phr-master-problem-list`) + diagnosis lookup dialog + Link SDOH screenings dialog | pill *ICD-10 List* | ✓ | ✓ RO | ✓ | ✓ | tab/dialogs |
| Meds and Allergies tab (`phr-meds-and-allergies`: Allergies / Medications sub-tabs) + RxTerms add dialog + Medication upload wizard | pill *Meds and Allergies* | ✓ | ✓ RO | ✓ | ✓ | tab/dialogs |
| History tab (`phr-history`: Past Medical / Surgical / Social / Family) + occupation/industry lookup | pill *History* | ✓ | ✓ RO | ✓ | ✓ | tab |
| Preventive Care tab (`phr-preventive-care`: Immunization history orders + Vaccination list + Screening list) + screening viewer dialog | pill *Preventive Care* | ✓ | ✓ RO | ✓ | ✓ | tab/dialog |
| Care plan and directives tab (`phr-care-plan-and-directives` = `app-phr-care-plans` + `phr-care-directives`) | pill *Care plan and directives* | ✓ | ✓ (plans read) | ✓ (plans manage, directives read) | ✓ | tab/dialogs |
| Documents tab (`phr-document-table` + `phr-document-preview-panel` + `app-document-form`) | pill *Documents* | ✓ | ✓ | ✓ | ✓ | tab/drawer |
| Notes tab (`phr-notes-tab`: clinical notes list/detail + staff notes table + notes drawer) | pill *Notes* | ✓ | ✓ | ✓ | ✓ | tab/drawer |
| Legacy tabs reachable only in code: *Patient Profile* (`phr-patient-profile`), *Encounters* (`phr-encounter-table`, `app-encounter-form/view`), *Medication & Allergies* (`phr-medication-allergies`), *Vaccinations* (when master logic off) | not in the pill list | – | – | – | – | dead/legacy |
| Visit-note side: export-to-master dialogs (`app-exporting-master-dialog`, `app-export-master-*-section`), allergy/medication/screening pickers | inside visit-note editor | – | – | ✓ | ✓ | dialogs (documented here because they feed the master lists) |

*(The RPM AI dashboard components `app-rpm-phr`, `app-rpm-history-dialog`, `app-rpm-condition-tier`, `app-rpm-dot-timeline`,
`app-ews-cell`, `app-triage-score-cell`, `app-trend-graph-dialog`, `app-change-condition-dialog`, `app-condition-cell` live in
the RPM-AI chunk and are documented in § RPM inside the chart.)*

---

## Chart shell — banner, section navigation, permissions

- **Route / entry:** `/dashboard/new-phr/:id` (`:id` = patientId UUID). Optional `?tab=` deep link; legacy names are mapped
  *(from code)*: `Master ICD-10 List`→ICD-10 List; `Master Allergy List`→Meds and Allergies/Allergies; `Master Medications`→
  Meds and Allergies/Medications; `Master Vaccinations`, `Master Screenings`, `Screenings`, `Vaccinations`→Preventive Care;
  `Master Past Medical History`/`Medical & Surgical History`→History/Past Medical History; `Master Surgical History`→
  History/Surgical; `Master Social History`/`Social & Family History`→History/Social; `Master Family History`→History/Family;
  `Allergies, Meds & Vaccinations`→Meds and Allergies/Allergies; `Observations`/`Vitals and observations`→RPM Vitals;
  `Patient Interaction`→Activity; `Care Plans`/`Care Directives`→Care plan and directives; `Visit & Order Notes`→Notes;
  `Orders and results`/`Referral orders`/`Referrals`→Orders. When opened as a dialog from a visit note, the host passes
  `initialTab`, `initialCarePlanId`, `carePlanVisitId`; every tab/sub-tab change emits `tabChange` (sub-tab names are
  re-emitted as legacy names, e.g. "Master Allergy List") so the host can remember the position.
- **Roles / permissions** *(from code + JWT)*:
  - `PHR_ACCESS` required (route guard and component). Without it the page shows only *"You do not have access to this
    patient's health record."* SA has no `PHR_ACCESS` in its token but `hasPermission` returns true for `SUPER_ADMIN`.
  - `readOnlyMode = hasStrictPermission(AUDIT_READ_ONLY_ACCESS)` (an auditor role; none of the four test roles has it). When
    true: Download PDF disabled, Register RPM disabled, Edit Intake Form opens in *view* mode, all write controls hidden.
  - `masterListsReadOnly = readOnlyMode || !PHR_MASTER_LIST_WRITE` → **RC is read-only on all master lists** (ICD-10, meds,
    allergies, histories, vaccinations, screenings); MA and HP have `PHR_MASTER_LIST_WRITE`; SA bypasses.
  - Care plans visible when the build flag `enableCarePlans` is on (it is); manage needs `CARE_PLAN_MANAGE` (MA, HP);
    `CARE_PLAN_READ` (RC, MA, HP). Care directives section needs `CARE_DIRECTIVE_READ` (MA, HP); edit needs
    `CARE_DIRECTIVE_MANAGE` (HP only). The tab is removed only if care plans are off **and** the user lacks
    `CARE_DIRECTIVE_READ`.
  - Orders: *Add external result* needs `PATIENTS_ACTION_ADD_EXTERNAL_RESULTS` (MA, HP); *Re-issue as order note* needs
    `EDIT_ORDER_ONLY_NOTE` (SA, HP); specimens need `SPECIMEN_READ`/`SPECIMEN_MANAGE` (MA, HP).
- **Purpose:** one place to read and curate a patient's whole record.
- **Layout (observed):** page background grey; one white rounded panel containing
  1. **Hero banner** (dark navy `--app-header`, white text): circular avatar with initials (first+last word of full name);
     **name** (h1, 22px bold) + optional suffix (muted); meta line "*{GENDER}* · *{age}* years" (gender printed in upper
     case as stored, e.g. FEMALE; age computed from DOB int); right-aligned pill buttons **Edit Intake Form** (icon
     edit_note), **Register RPM** (icon add; replaced by a disabled badge "✔ *{programme}* referred" — e.g. "RPM & CCM
     referred" — once `referredProgram` and the external RPM patient id exist), **Download PDF** (icon download).
  2. **Alert chips row:** red **Allergy chip** "● Allergy · *{newest active substance}* +N" (tooltip lists all, one per line
     "Allergy · X"); neutral **Problem chip** "Problem · *{newest active problem}* +N". Active = no end date. Newest = by
     createdAt/updatedAt then orderNo. Source = master allergy list and master problem list (`activeOnly` filter). No chip
     when empty (there is **no** "NKA" or "No known allergies" chip — gap).
  3. **Facts row** (icons): cake → DOB `MM/dd/yyyy`; call → phone (US format without country code); badge → MRN like
     `AAA-0000000`; location_on → primary pharmacy name (tooltip = name, phone, address, city/state/zip; **click copies the
     details to clipboard** → toast "Pharmacy details copied to clipboard" / error "Failed to copy pharmacy details"), or
     muted "No pharmacy information".
  4. **Section pills** (`nav` aria-label "Health record sections"), wrapping row of rounded pills; active pill filled navy.
     Order *(observed, master logic on)*: **Dashboard · RPM Vitals · Activity · Orders · ICD-10 List · Meds and Allergies ·
     History · Preventive Care · Care plan and directives · Documents · Notes**. (When the global "master logic" setting is
     off the four master tabs disappear and a *Vaccinations* tab appears after Orders.)
  5. **Content area** (scrolls internally: `max-height: calc(100vh − 280px)`, hidden scrollbar; scrolls to top on tab
     change). Not shown: insurance, primary provider, care team, code status, preferred language — **the banner has no
     insurance or provider facts** (the old dialog header showed INSURED/UNINSURED).
- **Data loaded on open (all GET)** *(observed)*: `/patients/:id`; `/appointments/patient/:id/vitals` (latest vitals) and
  `/vitals/previous`; `/medication/patient/:id?page=1&per_page=1000&sort=orderNo` (encounter meds);
  `/diagnosis/patient/:id?…` (encounter diagnoses); `/master-allergy-list/patient/:id?per_page=1000`;
  `/master-problem-list/patient/:id?per_page=1000&filters={"activeOnly":true}`; `/notes/:id/latest`;
  `/lab-order/:id/orders`, `/imaging-order/:id/orders`, `/procedure-order/:id/orders`, `/referral-order/:id/orders`;
  trend series `/patients/{blood-pressure|body-temperature|heart-rate|respiratory-rate|weight|height|bmi|spo2}/:id`;
  `/resultable/objective` (vital reference ranges). Notes tab additionally `/soap-note?…&filters={patientId,
  patientVisibleOnly:true}` (100 newest).
- **Actions:**
  | Control | Behaviour | Permission / guard |
  |---|---|---|
  | Edit Intake Form | Opens the patient intake/registration form as a dialog (80–90vw, 90vh), mode `edit` (or `view` if read-only). On save → toast `Patient "<name>" updated successfully` and banner reload *(from code)* | read-only → view |
  | Register RPM | Opens Register RPM dialog (validates eligibility first; button disabled while validating) → on success sets referred programme, external id, `localRpm` | disabled in read-only |
  | Download PDF | Opens *Export Patient Records* dialog | disabled in read-only |
  | Pharmacy fact | copy to clipboard | – |
  | Section pill | switch tab, update host, reload notes when entering Notes/Dashboard | – |
- **States:** no access text (above); loading = sections appear empty until data arrives (no skeleton in banner); errors only
  logged to console (silent) for banner loads. Server errors surface as a modal *"Error — <message> — Close"* (observed:
  "EXTERNAL API POST call timed out." when the RPM tab's device lookup fails; "Patient with ID … not found" from an
  insurance-payer lookup on the Documents tab).
- **UX notes:** 11 pills wrap to two lines on narrow screens; tab names mix nouns ("ICD-10 List" vs "Meds and Allergies");
  the dashboard "Active problems" count (encounter diagnoses, e.g. 32) disagrees with the ICD-10 List (master, e.g. 6) —
  confusing; no insurance/provider/code-status/language in the banner; allergy chip shows only one item; no "NKA/NKDA"
  state in the banner; inner scroll region + hidden scrollbar hides that content continues; floating messaging widget
  overlaps the left column of tables.
- **Kit mapping:** banner → **NEW: recordBanner**; chips → `badge`/`chip`; facts → `descriptionList` (inline);
  pills → `tabs` (pill variant) / **NEW: sectionNavigator**; buttons → `button`; error modal → `dialog` (alert).

---

## Dashboard tab (`phr-dashboard`)

- **Route / entry:** default tab; `?tab=Dashboard`.
- **Roles:** all with PHR access; identical content (read-only widgets).
- **Purpose:** at-a-glance vitals with trends, top active problems, medications, staff notes, and recent orders.
- **Layout (observed, top→bottom):**
  1. **Vitals header**: title "Vitals", sub "Last taken *MMM d, h:mm a*" (from latest vitals date); right: range segmented
     control **7D · 30D · 90D (default) · 6M · 1Y** (`role=group`, aria-label "Vital history range").
  2. **Vital strip** — 8 selectable tiles in this order: *Temperature (°F), Heart rate (bpm), Resp. rate (rpm), SpO₂ (%),
     Blood pressure (mmHg), Height (in), Weight (lb), BMI (kg/m²)*. Each tile: label, current value + unit (or "—"),
     delta vs previous vitals ("+3", "−0.5", "No change", BP as "+5/−2"), status word (*High*; BP *Elevated*; BMI *Above*),
     tone class (high = warning/critical, normal, neutral), and a **mini sparkline** (120×40) of the selected range.
     Selected tile (default *Heart rate*) is highlighted.
  3. **Chart row**: left = detail chart (640×260) titled "*{Vital}* · last *{range}*" with summary line
     "Average *x* *unit* · lowest *y* · highest *z* · *n* readings"; legend "Readings" (line) and "Rolling average" (band).
     Right = **Recent readings** list (newest first, up to 26; list expands when >8): "*MMM d, h:mm AM*", source line
     (*Clinic* / "*recorder* · clinic" / "Patient · home" / "*recorder* · home" / *RPM device*), value + unit, red *High*
     / blue *Low* tag; header link "View all *n*" → jumps to the RPM Vitals tab. Empty: "No readings in this period."
  4. Optional cards: **Oxygen Support** ("*x* L/min · *y*%", icon air), **Head Circumference** (in), **Pediatric
     measurements** card (Weight-for-height percentile %, BMI-for-age percentile %, Head OFC percentile %) — only when values
     exist.
  5. **Summary cards (3 columns)**: **Active problems** *count* (encounter diagnoses; first 3: name, "Since *date*" =
     visit date of the note, ICD code chip) — empty "No active problems."; **Medications** "*n* active" (first 3: name,
     dose · frequency · "since *date*") — empty "No medications."; **Notes** "*n* recent" (first 3 staff notes: text,
     provider · "MMM d") — empty "No notes." Each has **View all** → *history dialog* (types diagnoses / medications /
     notes).
  6. **Orders & results** card: filter tabs **All *n* · Labs *n* · Imaging *n* · Procedures *n* · Referrals *n***, search box
     "Search orders, imaging, labs, referrals...", **View all** (→ Orders tab); table columns **Order · Type · Ordered by ·
     Ordered · Result / status**, first 8 rows; row click → Orders tab; empty row "No orders in this view."
- **Data / rules** *(from code)*:
  - Current/previous vitals: `/appointments/patient/:id/vitals` and `/vitals/previous` (`data.temperature, heartRate,
    respiratoryRate, spO2, systolic, diastolic, height, weight, bodyMassIndex, oxygenFlowRateValue,
    oxygenConcentrationValue, headCircumferenceValue, weightForHeightPercentile, bmiForAgePercentile, headOfcPercentile`).
  - Trend series per vital: `GET /patients/{blood-pressure|body-temperature|heart-rate|respiratory-rate|weight|height|bmi|
    spo2}/:patientId` (optional `currentSoapNoteNumber`). Reading source classification: text containing "rpm"/"device" →
    RPM device; "home"/"patient" → home; else clinic. Flag: status text containing critical/warning/high/elevat → high;
    "low" → low.
  - **Status colouring** uses objective resultables (`GET /resultable/objective`, abbreviations TEMP, HR, RR, SpO2, SBP,
    DBP, BMI, HT, WT with `normalLow/normalHigh/warnLow/warnHigh`): outside warn → **critical**; outside normal →
    **warning**; else **normal**; vitals without ranges → none. BP status = worst of systolic and diastolic. Colours:
    critical red, warning amber (#ca8a04-ish), normal green #16a34a, default grey.
  - Delta: |Δ| < 0.05 → "No change"; one decimal.
  - Rolling average window: 7D→3 days, 30D→7, 90D→14, ≥6M→30 days; needs ≥3 points in window; gaps longer than
    3×window break the line into segments.
  - Orders merged from the four order endpoints; sorted by encounter date desc, then encounter, then orderNo; status text
    defaults to "Ordered"; tone: abnormal/reject/critical → high, normal/ready/result → normal.
- **Trend chart behaviour (`phr-vital-trend-chart`)** *(from code)*: sizes *mini* (no axes, no tooltip details), *grid*
  (320×130), *detail* (640×260, y-axis "nice" ticks, x labels weekday ≤7d / "MMM d" ≤90d / month otherwise). BP draws two
  series (systolic navy #005CBB, diastolic sky #38BDF8). Dots shown when <40 points; dot colour orange #ea580c for high,
  blue #2563eb for low. SpO₂ y-axis clamped ≤100 (85–100 when empty). Hover/arrow-key navigation (←/→) shows a tooltip:
  value (+ "· High/Low"), "MMM d, yyyy · h:mm AM · source", "▲/▼ Δ vs previous", "*n*-day avg *x*"; tooltip placement
  auto (above/below/left/right); `aria-live` announcement of the tooltip text; skeleton shimmer while loading; empty
  text "No readings in this period" + hint "Try a longer time period" (detail) / "No data" (grid).
- **Actions:** range buttons; tile select; View all links; order filter/search; row click → Orders.
- **States:** chart loading shimmer; empty texts above.
- **UX notes:** mini sparklines render as squashed vertical squiggles inside tiles (aspect ratio not preserved) and the
  tile values show "—" even when trend data exists (current vitals come from the last encounter only); "Active problems"
  and "Medications" count encounter entries (duplicates across visits, e.g. the same drug twice) instead of the master
  lists — misleading; "Ordered by" often "—" for external orders; only 8 orders shown with no paging.
- **Kit mapping:** vital tiles → **NEW: metricTile with sparkline** (`stat` + sparkline); detail chart → `chart` (line +
  band) → **NEW: trendChart with reference ranges**; readings list → `list`; cards → `card`; orders table → `dataTable`
  (compact) + `tabs` (count badges) + `search`.

### "View all" history dialog (`table-dialog` → `appointments-by` / `app-notes-card`)
- **Entry:** Dashboard → *View all* on Active problems / Medications / Notes (also used for labs/imaging/procedures/referrals
  in code). Size 95vw × 90vh (max 1400×900).
- **Layout:** header title = *Diagnoses / Medications / Allergies / View All Notes / Lab Orders / Imaging Orders / Procedure
  Orders / Referral Orders*, close ✕; patient card (icon, name, gender badge, "*n* years", DOB, phone, MRN, insurance status
  INSURED green / UNINSURED red); body scrolls.
- **Body (`appointments-by`, GET `/{medication|allergy|diagnosis|lab-order|imaging-order|procedure-order|vaccination-order|
  referral-order}/:patientId/appointments`)**: one tile **per encounter** (or per order note / external group): heading
  "*{groupName}:*" or "Encounter Date:" / "Order Note Date:" + date; encounter info (Duration *n* min, Status = visit-note
  state label or N/A, Doctor, Notes, **Visit Summary** or "Visit Summary not provided!"). Per type:
  - allergies → expansion panels per substance: Substance, Reaction, Allergy/Intolerance, Verification Status; empty "No
    allergies assigned to this patient."
  - diagnoses → "Differential Diagnoses" and "Problem Lists" panels (Priority, Supporting Evidence, Action, Status) — only
    entries whose `action` is set; empty "No differential diagnoses assigned…" / "No problem assigned to this patient."
  - medications (Dose, Frequency, Route, Instructions…), lab orders (Lab Test Code, Category, Details), imaging ("*type* for
    *body part* (*subgroup*)"), procedures, referrals (Referred To, Specialist), vaccinations; empty texts "No Lab Orders /
    Imaging Orders / Procedure Orders / referrals / vaccinations assigned to this patient."
  - order rows show status pill + "pending report approval" badge; eye icon "View result details", pencil "Edit result
    details" (hidden read-only) → opens the result drawer (`app-orderable-value-form`, drawer key
    `appointment-orderable-value-form`).
  - **View PDF** per encounter for lab/imaging/referral orders (tooltip "View PDF (generates if not yet created)"); if no
    PDF yet and not read-only it calls `GET /reports/get-all-{lab|imaging|referral}-orders-pdf/:soapNoteId` (generates —
    side effect) then opens the order-PDFs dialog (tabs lab/imaging/referral/all).
  - Loading overlay "Loading Medications / Allergies / Diagnoses / Lab Orders…" + "Fetching … appointments..." + "This may
    take a few seconds...".
  - Notes variant (`app-notes-card`): grid of note cards (text, `MM/dd/yyyy, h:mm a`, provider); empty "No notes found."
- **UX notes:** good per-encounter provenance but no filtering, no "first recorded / last seen" summary, heavy expansion
  panels; insurance badge only here.
- **Kit mapping:** `dialog` (fullscreen) + **NEW: listWithInlineHistory** (grouped-by-encounter timeline) + `accordion`.

---

## Export Patient Records dialog (`app-phr-export-pdf-dialog`) — print/export

- **Entry:** banner **Download PDF** (also from dashboard code path). Width 980px. Disabled when read-only.
- **Layout:** title "Export Patient Records" + ✕; subtitle "Select the documents and date range to generate a secure,
  downloadable report for export."; two boxes:
  1. **Document List** (master checkbox selects both): ☐ *Visit Notes*, ☐ *Lab Records*; **Date Range Selection**
     (`app-date-range-picker`, range only; disabled until a document type is ticked; ✕ "Clear date range" when set).
  2. **Master Lists** (master checkbox = select all) grid: *ICD-10 List, Allergy List, Medications, Surgical History,
     Family History, Past Medical History, Social History, Screenings, Vaccinations*.
  Footer: **Cancel** (stroked) · warning "* Please select a date range" (when documents ticked without a range) ·
  **Generate Report** (primary; label "Generating..." while busy).
- **Validation** *(from code)*: nothing selected → "Please select at least one section."; documents without valid range →
  "Please select a valid date range."; start > end → "Start date should be before or equal to end date."
- **Action:** `GET /reports/get-<…>-phr-dashboard-export-pdf?patientId&includeSoapNotes&includeLabOrders&
  selectedMasterSections=masterProblemList,masterAllergyList,…&includeSources&fromEncounterDateInt&toEncounterDateInt`
  → `{pdfUrl}` → opens the file in a new tab via `/reports/get-file` (authenticated). Error "Unable to generate export PDF."
  *(not executed — export is out of bounds)*.
- **Kit mapping:** `dialog`, `checkbox` groups with tri-state "select all", `dateRangePicker`, `button`.
- **UX notes:** no preview, no per-section date filter for master lists, no "include inactive entries" option, no audit
  reason prompt for a PHI export.

---

## Master lists — shared behaviour (`app-generic-record-form`)

All nine master lists render through one generic inline-editing "record form" driven by a column config. Behaviour common to
all *(from code + observed)*:

- **Container:** white card with title bar (*ICD-10 List, Allergy List, Medication List, Past Medical History, Surgical
  History, Social History, Family History, Vaccination List, Screening List*), header buttons on the right: "No known …"
  checkbox(es), optional custom buttons (e.g. *Upload*), header filter selects, **+** add button (tooltip = add text, e.g.
  "+ Add Allergy"); a "More actions" ⋮ menu when non-header custom actions exist.
- **Rows as cards** (grid layout, 12 columns): collapsed card shows title (+ code chip, green ✔ "linked to catalog"
  indicator, billable/non-billable code colouring), subtitle "field • field • Reaction: …", and an ellipsis field (notes);
  quick-select pills inline (e.g. Action Plan). Expanding (pencil **Edit**) turns the card into an inline form; **Done** (✔)
  collapses. Drag handle "Drag to reorder" (persisted via `PATCH /<list>/update-order` with ordered ids) where enabled.
- **Autosave:** no Save button. A **new row is created automatically** ~150 ms after focus leaves the row once all required
  fields are filled (POST); existing rows are updated on blur/select change (PATCH, debounced). If a new row's required
  field is left empty the row is discarded with toast *"Row removed because required field "<Label>" was not completed."*
  Required-null guard: "*<Label>* is a required field and cannot be null".
- **Row actions (icons, right side):**
  | Icon | Title | Shown when | Effect |
  |---|---|---|---|
  | ✎ pencil | Edit | write mode | expand inline form |
  | 🗑 red trash | "Remove this item" | row active (no end date) | confirm **"Mark as Inactive" — "Are you sure you want to mark *{name}* as inactive?"** [Mark as Inactive / Cancel] → `DELETE /<list>/:id` (server sets end date + inactiveBy/Date *(inferred: the row comes back greyed with an undo icon)*) → reload |
  | ↶ undo | "Re-enable this item" | row has end date | `PATCH /<list>/:id` with `endDate:null` → re-activates (clears inactiveBy/Date) |
  | ≡× playlist_remove (red) | "Remove from *{List title}*" | `enableRemoveFromList` | confirm **"Remove from *{list}*" — "Are you sure you want to remove this item from *{list}*?"** [Remove / Cancel] → `DELETE /<list>/:id/soft-delete` (row disappears; problem list warns "It has *n* care plan(s) associated with it.") |
  | custom | e.g. link, view form | per list | see list sections |
- **Inactive rows** (end date set) are sorted to the bottom and shaded grey (#f3f4f6) with the undo icon instead of the trash
  (code forces the grey for problem/allergy/medication lists; observed on Past Medical History too).
- **Audit columns** (read-only, all lists): *Added By, Added Date, Last Edited By, Last Edited Date, Inactive By, Inactive
  Date* ("—" when empty).
- **Read-only mode** (RC): add/edit/remove/drag disabled; header checkboxes disabled; cards still expandable for reading.
- **Errors** (toasts): "Failed to load *<plural>*. Please try again.", "Failed to create/update/delete *<item>*. Please try
  again.", "Failed to update order. Please try again.", "Failed to remove *<item>* from list. Please try again."
- **Writes go through a chart-snapshot refresh** (banner chips/hover cards re-fetch after allergy/medication/problem
  changes) *(from code)*.

### "No known …" flags (`/master-clinical-fields/patient/:id`)
One record per patient with booleans *(from code)*:

| Flag | Header checkbox label | Confirm when ticking with existing rows |
|---|---|---|
| `isNoKnownAllergy` | NKA (No Known Allergies) | "Checking "No Known Allergies" will soft-delete all existing allergies (by setting their endDate). Are you sure you want to continue?" [Yes/No] |
| `isNoKnownDrugAllergy` | NKDA (No Known Drug Allergies) (disabled while NKA ticked) | "Checking "No Known Drug Allergies" will soft-delete the *n* existing drug allerg(y/ies) (by setting their endDate). Other allergies are kept. …" |
| `isNoKnownCurrentMedication` | Patient says they aren't taking any medications | "…will soft-delete all existing medications (by setting their end date)…" |
| `isNoKnownPastMedicalHistory` | No Known Past Medical History | generic text below |
| `isNoKnownSurgicalHistory` | No Known Surgical History | 〃 |
| `isNoKnownFamilyHistory` | NKFH (No Known Family History) | 〃 |
| `isNoKnownSocialHistory` | No Known Social History | 〃 |
| `isNoKnownScreening` | No Screenings Performed | 〃 |
| `isNoKnownPreviousVaccination` | No Previous Vaccinations (tooltip "Mark no prior vaccinations") | 〃 |

Generic confirm: *"Checking "{subject}" will soft-delete all existing {noun} (by setting their endDate). Are you sure you
want to continue?"* (Yes / No). Write = `PATCH /master-clinical-fields/patient/:id` (falls back to POST on 404). While a flag
is on, **adding is blocked** with toast *"{Plural} cannot be added or saved while '{label}' is selected. Please deselect it
before proceeding."* Adding a real entry automatically clears NKA / no-current-medication. With NKDA on, drug-type
allergy types (Singular Chemical, Brand/Generic Medication, Drug Class, RxNorm, NDC) are disabled in the type select.
Error toast "Failed to update {title}. Please try again." / "Failed to update NKA/NKDA status. Please try again."

---

## ICD-10 List tab (`phr-master-problem-list`, API `/master-problem-list`)

- **Roles:** read for all; write MA/HP/SA (`PHR_MASTER_LIST_WRITE`); RC read-only.
- **Purpose:** the patient's coded problem list (ICD-10-CM) — chronic problems and working differentials carried over from
  visits.
- **Layout (observed):** source filter tabs **All *n* · Problem list *n* · Differential *n*** (underlined tab bar with count
  pills); card list titled "ICD-10 List". **No add button** (`hideAddButton`) — problems enter only from visit notes
  (export to master) or the add-lookup flow in code.
- **Card content:** green ✔ (linked to global diagnosis catalog) · **Problem name** · ICD-10 code; subtitle "*Source* •
  *notes*"; right: **Action Plan** quick-select pill (coloured), link icon, edit, trash/undo, remove-from-list.
- **Fields (inline form):**
  | Label | Control | Req | Options / rules |
  |---|---|---|---|
  | Problem Name | lookup dialog ("Click to search and select") | ✓ | opens *Select Diagnosis* dialog; selecting fills name + code + `globalDiagnosisCatalogId` + billable |
  | ICD-10 Code | lookup dialog ("Click to select") | – | same dialog, billable status shown as code colour |
  | Source | read-only | – | *Problem List* (PAST) / *Differential* |
  | Action Plan | select (placeholder "No Action") | – | Treat (#1D4ED8), Investigate (#B45309), Investigate & Treat (#6D28D9), Monitor (#0E7490, **only for Differential**) |
  | Verification Status | select | – | Unconfirmed, Confirmed, Ruled out (Refuted); *Provisional* and *Differential* only shown if already the value |
  | Start Date / End Date | date | – | end date ⇒ inactive |
  | Notes | text "Additional notes..." | – | |
  | audit columns | read-only | | |
- **Diagnosis lookup dialog** (shared `Fo` lookup): title "Select Diagnosis" (or "Add Problem"), search placeholder "Search
  by name or ICD-10 code", min 2 chars, columns **ICD-10 Code · Name · Billable**, empty "No matches found.", search =
  diagnosis catalogue (`/diagnosis/searchv2?query=&limit=10&offset=`).
- **Custom action — Link SDOH screenings** (icon link; tooltip "Link SDOH screenings" or "Change linked SDOH screenings
  (*n*)"; purple when linked; only for active saved problems when `enableScreeningToMasterProblemLinking`):
  opens **Link SDOH Screenings dialog** (`app-screening-link-dialog`, 980px): toggle **All (*n*) / Linked (*n*)**; table
  rows with checkbox · *Screening* · *Encounter Date* · *Provider* · *Results* ("Label: value" chips, result types humanised);
  paginator (10/25/50) when >10; empty "No SDOH-coded screenings recorded for this patient." / "No linked screenings yet.
  Switch to All to select some."; footer "*n* selected", **Clear all**, **Cancel**, **Update Links** ("Updating…").
  Reads `GET /screening/linkable-sdoh/:patientId` + `GET /master-problem-list/:id`; writes `PATCH /master-problem-list/:id
  {linkedSubjectiveScreeningIds}`. Error "Unable to load SDOH screenings or current links." / "Unable to update the linked
  SDOH screenings."
- **Remove from list** warns when care plans reference the problem: "Are you sure you want to delete this row? It has *n*
  care plan(s) associated with it."
- **Payload** *(from code)*: `{patientId, problemName, icd10Code, globalDiagnosisCatalogId, startDateInt, endDateInt,
  notes, action, diagnosisVerificationStatus, orderNo}`; records also carry `source` (PAST|DIFFERENTIAL),
  `linkedSubjectiveScreeningIds`, `carePlanCount`, audit fields.
- **UX notes:** cannot add a problem directly from the chart (only via visit note) although the lookup exists; "Problem list"
  vs "Differential" vs "ICD-10 List" naming is confusing; no onset/abatement distinction, no chronic/acute flag, no
  SNOMED; Action Plan is a visit concept leaking into the longitudinal list.
- **Kit mapping:** `tabs` (count badges) → **NEW: recordList (inline-edit card list)**; lookup → **NEW: codedTermPicker**
  (terminology = ICD-10-CM); action pill → `select` (ghost/accent) ; link dialog → `dialog` + `dataTable` (selectable) +
  `segmentedControl`.

## Meds and Allergies tab (`phr-meds-and-allergies`)

Sub-tabs (underlined, with counts from `meta.total`): **Allergies *n* · Medications *n***. Sub-tab change is reported to the
host ("Master Allergy List" / "Master Medications").

### Allergy List (`phr-master-allergy-list`, API `/master-allergy-list`)
- **Header:** ☐ **NKA (No Known Allergies)**, ☐ **NKDA (No Known Drug Allergies)**, **+** (Add Allergy).
- **Card:** substance + allergy code; subtitle "*Allergy type* • *Allergy/Intolerance* • Reaction: *text*".
- **Fields:**
  | Label | Control | Req | Options |
  |---|---|---|---|
  | Substance | text with **allergy autocomplete** (`app-allergy-autocomplete`: placeholder "Search allergy...", starts after 2 typed chars, searches the e-prescribing vendor's allergen database, rows = description + allergen-type number, ↑/↓/Enter/Esc keyboard support, free text allowed; picking a suggestion fills Allergy Type + Allergy Code) | ✓ | |
  | Allergy Type | select | – | Singular Chemical, Brand Medication, Generic Medication, Drug Class, RxNorm, NDC, Food, Environmental, Contact Material, Biological, Other |
  | Allergy Code | text | – | code from the allergen vocabulary (numeric codes observed) |
  | Reaction | text | – | free text |
  | Allergy / Intolerance | select | – | Allergy, Intolerance |
  | Verification Status | select | – | Unconfirmed, Confirmed, Refuted |
  | Start Date / End Date | date | – | |
  | audit columns | | | |
- **Rules:** NKA blocks adding ("Allergies cannot be added or saved while 'No Known Allergies (NKA)' is selected. Please
  deselect NKA before proceeding."); NKDA blocks drug-type allergies ("Drug allergies cannot be added or saved while 'NKDA
  (No Known Drug Allergies)' is selected…"); NKDA disabled while NKA on. Creating an allergy clears NKA.
- **Payload:** `{patientId, substance, reaction, allergyType, allergyIntoleranceType, allergyVerificationStatus,
  allergyCode, startDateInt, endDateInt, orderNo}`.
- **UX notes (observed):** duplicates allowed (same substance twice); no severity/criticality field; no reaction coding; no
  "onset"/"last reaction"; type and code are free text.

### Medication List (`phr-master-medication-list`, API `/master-medication-list`)
- **Header:** ☐ **Patient says they aren't taking any medications** (tooltip "Patient reports no current medications");
  **Upload** (icon upload_file, sky-blue, tooltip "Upload photos or PDFs of the patient's medications", hidden read-only);
  header filter **Source: All sources / Entered / Prescribed**; **+** Add Medication. Filtered-empty: "No medications from
  this source." + **Clear filter**.
- **Card:** name + code (RxCUI); subtitle source • route • frequency • adherence • dose qty/unit • instruction • duration;
  ellipsis notes; ✔ linked-catalog indicator; "retired" indicator when catalog entry retired.
- **Fields:**
  | Label | Control | Req | Options / rules |
  |---|---|---|---|
  | Name | lookup dialog (RxTerms) | ✓ | opens *Add Medication* dialog (single select when editing) |
  | Code | lookup dialog | – | RxCUI |
  | Frequency | select | – | Once Daily, Twice Daily, Three Times Daily, Four Times Daily, Every Other Day, Weekly, Twice Weekly, Monthly, As Needed, Stat, Custom |
  | Route | select | – | Oral, IV, IM, Subcutaneous, Inhalation, Topical, Rectal, Vaginal, Sublingual, Buccal, Transdermal, Nasal, Ophthalmic, Otic, Intradermal, Epidural, Intrathecal, Other |
  | Instruction | select | – | None, With/Before/After Meals, With/Before/After Breakfast, With/Before/After Lunch, With/Before/After Dinner |
  | Timing frequency / Timing period / Timing period unit | number / number / select (second, minute, hour, day, week, month, year) | when Custom (all three) or As Needed with any timing set | shown only for Custom/As Needed; error "Custom frequency requires timing frequency, timing period, and timing period unit." / "When any timing field is set for As Needed, timing frequency, timing period, and timing period unit are all required." Fixed frequencies map to timing (e.g. Twice Daily = 2 per 1 d) |
  | Duration | length (value + unit Days/Weeks/Months/Years/Continue) | – | "For *n* days" / "Continue" |
  | Dose quantity / Dose unit | number / select (~85 units: Tablet, Capsule, mg, mL, Puff, Drop, Patch, Spray, Unit-dose forms…) | – | |
  | Source | read-only | – | Entered (typed in chart) / Prescribed (from e-prescribing) |
  | Request status | select, disabled | – | Active, On hold, Cancelled, Completed, Entered in error, Stopped, Draft, Unknown |
  | Request intent | select, disabled | – | Proposal, Plan, Order, Original order, Reflex order, Filler order, Instance order, Option |
  | Start Date / End Date | date | – | |
  | Adherence | select | – | Taking medication as directed, Not taking medication as directed, Medication partially taken, Dose missed, Stopped taking medication, Medication never started |
  | Patient Reported? | select, disabled | – | yes/no |
  | Dispense quantity / unit, Expected supply days, Refills allowed | disabled numbers/select | – | warning "Supply (*n* days) exceeds duration (*m* weeks)" when supply > duration |
  | Notes | text | – | |
  | audit columns | | | |
- **Payload:** `{patientId, name, source:"ENTERED", medicationCode, globalMedicationCatalogId, frequency, timingFrequency,
  timingPeriod, timingPeriodUnit, route, doseQuantityValue/Unit…, instructions, lengthUnit, lengthValue,
  medicationCategory, ndc, startDateInt, endDateInt, notes, isDAW, medicationRequestStatus, medicationRequestIntent,
  adherence, orderNo}`.
- **Rules:** a picked RxCUI already on the list is disabled in the picker (de-duplication by code); "no current
  medications" flag blocks adding and is cleared when a medication is added.

#### Add Medication dialog (`app-add-medication-rxterms-dialog`, 720px)
- Title "Add Medication"; selected picks shown as removable chips ("*drug* *strength* *form*"); search input "Search by name,
  synonym or RXCUI" (autofocus, 250 ms debounce, ≥2 chars); ✕ clear.
- Results list: drug name, "· matched "*synonym*"", "*n* selected" badge, "*n* form(s)", expand chevron. Expanding loads
  **Form** pills then **Strength** pills (RxTerms forms/strengths); best match auto-expanded and starred ("Best match for
  your search"); strengths already on the list are disabled.
- States: "Type at least 2 characters to search.", spinner, "Search failed. Try again.", "No medications match".
- Footer status "Pick one or more strengths" / "*n* selected"; **Cancel**; **Save (*n*)** (disabled with 0 picks). Multi-select
  when adding, single-select when editing a row. Saving adds one row per pick (skipping codes already present).
- Terminology: RxNorm/RxTerms (`searchRxTerms`, `getRxTermsForms`, `getRxTermsStrengths`).

#### Medication Upload wizard (`app-medication-upload-dialog`, ~1180×820, cannot close by backdrop)
- Stepper **1 Upload · 2 Review · 3 Add**; ✕ close.
- **Upload step:** "Upload medications" + "Upload photos or PDFs of *the patient's* medications. AI scans them and you choose
  which medications to add to the list."; drop zone "Click to upload or drag and drop files here" / "Add more files";
  hint "JPG, PNG, WEBP or PDF · Max 10 MB each · Up to 10 files". File rows: badge PDF/IMG, name, size, note, progress %,
  "✔ Uploaded", "Paused — this file already exists", error text, **Retry**, remove ✕. Errors: "You can upload up to 10
  files at a time.", "SVG files aren't supported. Upload an image or a PDF.", "This file type isn't supported. Upload an
  image or a PDF.", "This file is over 10 MB. Upload a smaller copy.", "Upload failed. Check your connection and try
  again." Summary "*x* of *y* uploaded · *n* need attention". Footer **Cancel** / **Scan with AI** (enabled when ≥1
  uploaded and none busy).
- **Duplicate-file sub-dialog** ("This file already exists", existing file date): radio **Keep both** ("New file" saved as
  "name (2).ext") / **Replace the existing file** ("The file in Documents is replaced with the new one") / **Skip this
  file** ("The new file won't be uploaded or scanned"); ☐ "Do this for every other file that already exists"; Cancel
  upload / Continue.
- **Scan:** progress overlay "Scanning *n* files for medications..." (est. 60 s + 30 s per file). Failure → ERROR state "We
  couldn't scan these files. Try again, or upload clearer copies."; nothing found → NO_MEDS state.
- **Review step ("Scan results"):** resizable split (files preview 20–65%, keyboard ←/→): file navigator (File 1 / Image 2,
  tag "*n* medications found" / "Duplicate file" ("Same file as … — scanned once") / "Couldn't scan" ("The image isn't
  clear enough to read. Upload a sharper photo.") / "No medications found"), preview (image or PDF iframe, "Preview not
  available for this file"). Right: medication rows with select checkbox (select-all tri-state), catalog match select
  ("*NN*% · full name", "— already on list", **Select manually…** opens the RxTerms dialog), match badge ("*NN*% match"
  auto when score > autoSelectScore (95), "Selected manually", "Pick a match"; tooltip "Match *x*% × AI read *y*%"), meta
  line (route • frequency • instruction • dose • duration • sig), source file/page, **Already exists** rows locked,
  editable details (Directions, Route, Frequency, Every/Times/Period unit, Dose quantity/unit, Duration/unit, Instruction,
  **Reset to what was read**). Inline error " Pick a catalog match, choose "Select manually…", or untick this medication."
  Continue enabled only when every selected row is linked and valid.
- **Confirm step ("Add"):** summary "*n* files: *x* new, *y* replaced", list "In Documents"; **Back**; **Add *n*
  medication(s)**. On success toast "*n* medications added · *x* files saved to Documents · *y* replaced" and list reload;
  failure "Couldn't add the medications. Please try again."
- APIs *(from code, not executed)*: `POST /apis/v1/documents/upload` (multipart), `POST /medication-upload/check-duplicates`,
  `POST /medication-upload/scan`, `POST /medication-upload/import {patientId, files[{documentUploadId, documentName,
  replaceDocumentId?}], medications[{name, medicationCode, route, frequency, timing…, dose…, instructions, length…, sig,
  sourceDocumentUploadId}]}`.
- **Kit mapping:** `dialog` (wizard) + `stepper` + `fileDrop` + **NEW: documentViewer** (split preview) + `dataTable`
  (selectable rows) + **NEW: codedTermPicker** (RxNorm) + `progress`.

## History tab (`phr-history`)

Sub-tabs with counts: **Past Medical History · Surgical History · Social History · Family History** (aria tablist "History
lists"). Each is a generic master list with its "No known …" header checkbox and **+** add.

| List (API) | Title / add text | Fields (required ✓) | Empty text |
|---|---|---|---|
| Past Medical History (`/master-past-medical-history-list`) | "+ Add Past Medical History" | Condition ✓ (free text "Enter condition..."), Details, Start Date, End Date, audit | "No past medical history added yet" |
| Surgical History (`/master-surgical-history-list`) | "+ Add Surgery" | Procedure Name ✓ (free text), Procedure Date, Details, (End Date hidden), audit | "No surgical history added yet" |
| Social History (`/master-social-history-list`) | "+ Add Social History" | Type ✓ (select from `/social-history-type`), Details (✓ unless structured fields filled), Start/End Date; **Employment** types add Occupation (lookup `/odh-catalog/occupations`, "Search by occupation name or code"), Industry (lookup `/odh-catalog/industries`), Place; **Tobacco** types add Smoking status ✓ (Never smoker, Ex-smoker, Smoker, Unknown if ever smoked), Years smoked, Pack-years (hidden for never/unknown) | "No social histories added yet" |
| Family History (`/master-family-history-list`) | "+ Add Family History" | Relation ✓ (Mother, Father, Brother, Sister, Son, Daughter, Spouse, Maternal/Paternal Grandmother/Grandfather, Maternal Aunt/Uncle, Paternal Aunt/Uncle, First Cousins, Other), Details ✓ (condition as free text), End Date, audit | "No family history added yet" |

- Social-history inactive confirm includes the first 50 chars of details: "Are you sure you want to mark *Type*: *details…* as
  inactive?".
- **UX notes:** past medical and surgical history are uncoded free text (no ICD-10/SNOMED/CPT), family history condition is
  free text without onset age/deceased flag; occupation/industry use the CDC ODH vocabulary.
- **Kit mapping:** `tabs` + **NEW: recordList**; lookups → **NEW: codedTermPicker** (ODH); conditional fields → `field`
  with show-when rules.

## Preventive Care tab (`phr-preventive-care`)

Three stacked sections *(observed)*:

### 1. Immunization history (vaccination orders) — `phr-orders-results-list` with source "vaccination-order"
- Header "Immunization history *n* records"; buttons **Add external record** (+) and **Upload record** (primary, upload
  icon); view switch **Table · Timeline · Document**; no search/type/status/critical filters, no type column.
- Table columns: **Date · Order · Ordered by · Order source · Status** (e.g. "Not Ready Yet"); pager "Showing 1–10 of *n*
  records", per page 5/10/25…; source = `GET /vaccination-order/:id/appointments`. Behaviour otherwise as the Orders tab
  (below).

### 2. Vaccination List (`phr-master-vaccination-list`, API `/master-vaccination-list`) — the immunization record
- Header ☐ **No Previous Vaccinations**, **+**. Card: vaccine type, subtitle administered date (precision aware) • details.
- **Fields:**
  | Label | Control | Req | Options / rules |
  |---|---|---|---|
  | Vaccination Type | select (`/vaccination-type`, 48 types e.g. BCG, HepA, HepB, DTaP, Tdap, Td, IPV, HIB, Rotavirus, MMR, MMRV, Varicella, Shingrix, PCV13/15/20, PPSV23, MenACWY, MenB, HPV, Influenza, COVID-19, RSV, travel vaccines, combinations, OTHER) | ✓ | |
  | CVX | dependent select "*code*-*display*" (CVX codes of the chosen type; all CVX when no type) | – | disabled until a type is chosen |
  | Administered Date | **precision date** with precision picker: *Exact day-month-year · Exact month-year · Exact year · Approximately* | – | displayed "2026", "October 2026", "MM/DD/YYYY", "Approximately MM/DD/YYYY" |
  | Cert. Status | select | – | Completed, Entered in Error, Not Done (Entered-in-error rows are excluded from counts) |
  | Official facility record? | select Yes/No (`primarySource`) | – | shown only when `enablePrimarySourceForVaccinations` (on) — marks primary-source vs patient-reported/historical |
  | Status Reason | select | – | enabled only when status = Not Done: Patient Refused, Medical Contraindication, Allergy, Vaccine Unavailable, Already Immune, Patient Ill, Religious Objection, Out of Stock |
  | Details | text "Vaccination details..." | – | |
  | audit columns | | | |
- Payload `{patientId, vaccinationTypeId, administeredDateInt, administeredDatePrecision, details, endDateInt, status,
  vaccinationTypeCvxId, primarySource, statusReason, orderNo}`.
- **UX notes:** no lot number, manufacturer, site, route, dose number/series, expiry, VIS date, administering clinician —
  insufficient for registry reporting; vaccination *orders* (top) and the vaccination *record* (list) are two unrelated
  lists on the same tab.

### 3. Screening List (`phr-master-screening-list`, API `/master-screening-list`)
- Header ☐ **No Screenings Performed**, **+**. Card: screening type, administered date • details; custom action
  **View screening form** (icon assignment, blue; only for rows with a `questionnaireType`).
- **Fields:** Screening Type ✓ (select from `/screening-type`: AAA, Anxiety, Asymptomatic Bacteriuria (Pregnancy), BRCA
  Risk, Breast Cancer (Mammogram), Cervical (Pap), Chlamydia, Gonorrhea, Colorectal, Depression, Gestational Diabetes,
  Prediabetes/T2D, Hep B, Hep C, HIV, HIV–Pregnancy, Hypertension, Hypertensive Disorders–Pregnancy, IPV, LTBI, Lung
  Cancer (LDCT), Osteoporosis (DEXA), Tobacco Use, Syphilis, Unhealthy Alcohol Use, Unhealthy Drug Use, Eye Exam, Rh(D),
  Lipid Disorder, Obesity/BMI, Fall Risk, OTHER, Health-Related Social Needs, ADL Assessment, Difficulty Walking/Climbing
  Stairs, Physical Activity); Administered Date (precision date); Details; audit.
- **No result/score field** on manual rows; questionnaire screenings arrive from the visit note / intake form with answers.

#### Screening viewer dialog (`app-screening-viewer-dialog`, 620px) and screening form (`app-screening-form`)
- Title = screening type name; read-only questionnaire card: coloured badge letter, full name "· *code*", "Administered:
  *date*" (or "Screening Form"), status pill (band label / "Incomplete" / "Not scored", tooltip "*x* of *y* answered"); Close.
- Questionnaire definitions `GET /screening/questionnaires` *(observed values)*:
  | Code | Instrument | Scoring | Bands / rule |
  |---|---|---|---|
  | PHQ9 | PHQ-9 (9 items, 0–3 "Not at all … Nearly every day") | graduated (matrix) | 0–4 Minimal (green), 5–9 Mild (yellow), 10–14 Moderate (orange), 15–19 Moderately severe (red-orange), 20–27 Severe (red) |
  | GAD7 | GAD-7 (7 items) | graduated | 0–4 Minimal, 5–9 Mild, 10–14 Moderate, 15–21 Severe |
  | AUDITC | AUDIT-C (3 items, 0–4) | binary threshold by sex | positive ≥4 male, ≥3 female, ≥3 when sex not recorded ("Not recorded — using the more sensitive threshold (≥3)"); Positive risk (red) / Negative (green) |
  | SDOH_HRSN | HRSN (5 items: food insecurity …; Never/Rarely/Sometimes/Often true, Patient Declined to Answer, Unknown) | structured | per-item values (SDOH-coded results) |
  | ADL | Katz ADL (6 items, 0/1) | structured sum | 0–2 Severe functional impairment, 3–5 Partial independence, 6 Independent |
  | WALKING_DIFFICULTY | WG-WALK (1 item) | structured single | No / Some / A lot of difficulty / Cannot do at all |
  | EXERCISE_DAYS | PAVS (days × minutes) | structured product | 0 Inactive, 1–149 Below 150 minutes/week, ≥150 At least 150 minutes/week |
  Layouts: matrix table (question × answer columns with score), structured select/number per question, or 3-column
  Question/Answer/Score table; footer "Total Score: *n*" / "*Recorded value*: *n*" + band pill.
- **Problem link dialog** (`app-problem-link-dialog`, from a screening in the visit note): "Link Problems — *screening*",
  All/Linked filter, rows Problem · ICD-10 · Onset, empty "No problems on this patient's master problem list yet." / "No
  linked problems yet. Switch to All to select some.", Clear all / Cancel / update; `PATCH /screening/:id/linked-problems
  {problemListIds}`; read `GET /screening/:id/linked-problems`.
- **Kit mapping:** **NEW: questionnaireForm** (scored instrument renderer: matrix / structured / binary-threshold, bands,
  read-only mode); `dialog`.

## Care plan and directives tab (`phr-care-plan-and-directives`)

### Care plans (`app-phr-care-plans`)
- **Roles:** list/detail visible with `CARE_PLAN_READ` (RC, MA, HP); create/edit/status/goals need `CARE_PLAN_MANAGE` (MA,
  HP, SA) and not read-only. Archived plans are read-only for everyone ("Archived care plans are read-only.").
- **Layout (observed):** header "Care plans *n* records" + **New care plan** (disabled until eligible visits exist; helper
  "Checking eligible SOAP visits…", "Create or open a visit note for this patient before creating a care plan.", error
  "Eligible SOAP visits could not be loaded." + Retry). Two-pane card: **left list** with tabs **All · Active / Draft
  (default) · Archived** (count pills; aria "Care plan filters"); rows: title, status chip, "Addresses *problem* (*ICD*) ·
  *status*", "*visit date* · *clinician* · *n* goals"; "Load more care plans". Empty texts: "No care plans have been
  recorded." / "No draft or active care plans." / "No archived care plans."; loading "Loading care plans…". **Right
  detail**: "Select a care plan to view its details." or title, status, originating visit "*date* · *clinician*" (or
  "Undated visit" / "Clinician unavailable"), "Addresses *problem*", Created by *name* · *date*, Last edited by *name* ·
  *date*; actions **Activate** (draft) · **Complete plan** · **Revoke** (active) · **Edit plan**; **Goals** list with
  **Add goal**: each goal shows description, "Starts *date* · Due *date*", "Measure: *x* · Target *value unit*" /
  "Target: *text*", status select (aria "Goal status", icons schedule/pause_circle/check_circle/cancel), **Edit**; "Load
  more goals"; empty "No goals yet. A draft plan needs at least one goal before activation."
- **Plan form (modal "Create care plan" / edit)** *(observed + code)*:
  | Field | Control | Req | Rules |
  |---|---|---|---|
  | Originating visit | searchable select of editable visit notes ("*date* · *clinician*") | ✓ (create only) | from `GET /care-plans/patient/:id/eligible-origins`; msg "A visit note is required." |
  | Title | text | ✓ | max 255; "Title is required." |
  | Addresses Master Problem List condition | searchable select of active master problems | ✓ | "A problem is required." |
  Buttons Cancel / **Save care plan** ("Saving…").
- **Goal form (modal "Add goal" / "Edit goal")**:
  | Field | Control | Req | Rules |
  |---|---|---|---|
  | Description | textarea | ✓ | "Description is required." |
  | Start date / Due date | date | – | "Due date cannot be before the start date." |
  | *Optional target / measure* → Measure | menu of LOINC measures from `GET /care-plans/terminology`: Systolic BP 8480-6, Diastolic BP 8462-4, Body weight 29463-7, Body height 8302-2, BMI 39156-5, Glucose 2339-0, HbA1c 4548-4, "Walk 10 feet — functional goal" 89385-9 | – | "A measure is required when a target is entered." |
  | Target type | select (allowed per measure: Quantity / String / Codeable concept) | – | |
  | Target value + Unit | number + UCUM unit select (mmHg, kg, cm, kg/m², …; auto-selected when only one) | when Quantity | "A target value is required." |
  | Target details | text | when String | "Target details are required." |
  | Target outcome | select of LOINC answers (Independent, Setup or clean-up assistance, Supervision or touching assistance, Partial/moderate assistance, Substantial/maximal assistance, Dependent) | when Codeable concept | "Select an answer for this measure."; "Existing coded target retained. Select another measure to replace it." |
  Buttons Cancel / **Save goal** ("Saving…").
- **Status rules** *(from code)*: plan statuses **DRAFT → ACTIVE → COMPLETED | REVOKED**; Activate requires ≥1 goal
  ("Add at least one goal before activating this care plan."); Complete/Revoke confirm *"This action archives the care plan
  and makes it read-only. Continue?"* [Complete|Revoke / Cancel]. Goal statuses **ACTIVE, ON_HOLD, COMPLETED, CANCELLED**;
  Completed/Cancelled confirm *"This goal status is final and cannot be reopened. Continue?"* [Complete|Cancel / Keep
  goal]. Optimistic concurrency: every mutation sends `updatedAt`; HTTP 409 → toast "This care plan changed elsewhere. The
  latest version has been reloaded." Generic error "The change could not be saved. Please try again." When opened from a
  visit note, each change first links the plan to that visit (`POST /care-plans/:id/visits {planId}`). Deep link
  `?carePlanId=` selects the plan and switches to the matching tab; the selection is mirrored into the URL.
- **API:** `GET /care-plans/patient/:id?page&per_page&listFilter=all|active|archived[&status]`, `GET /care-plans/:id?page
  &per_page` (record + paged goals), `POST /care-plans {originPlanId, title, problemListId}`, `PATCH /care-plans/:id`,
  `PATCH /care-plans/:id/status {status, updatedAt}`, `POST /care-plans/:id/goals`, `PATCH /care-plan-goals/:id`,
  `PATCH /care-plan-goals/:id/status`, `PATCH /care-plan-goals/:id/soap-status` (from visit note), `GET
  /care-plans/soap/:soapNoteId/history`.
- **Kit mapping:** **NEW: masterDetail** (list + detail pane) + `tabs` + `status` chips + `dialog` forms + `select`
  (async searchable) + **NEW: codedTermPicker** (LOINC measures/answers, UCUM units).

### Care directives (`phr-care-directives`, API `/care-directives/patient/:id`)
- **Roles:** section rendered only with `CARE_DIRECTIVE_READ` (MA, HP; SA bypass; **RC does not see it**); **Edit** enabled
  only with `CARE_DIRECTIVE_MANAGE` (HP) — otherwise the button is disabled with tooltip "Only authorized providers can edit
  care preferences".
- **Layout:** heading "Care directives"; two cards: **Treatment intervention preference** and **Care experience
  preference**. View mode: PREFERENCE label + value (or "Not recorded" / "Custom preference"), "IN THE PATIENT'S OWN WORDS"
  quoted text, supporting-document bar (PDF icon, name, "· supporting document", opens in new tab), meta "Recorded by
  *user* · *date*".
- **Edit form (inline in the card):** **Preference** select ("Select a preference"); **Preference in the patient's own
  words** text ("Additional details in the patient's own words"); **Supporting document (optional)** file picker ("Choose
  document" / "Replace document"), current document with remove 🗑 ("Remove supporting document"), hints "The current
  document stays attached unless you remove it or select a replacement." / "Save preference to remove the supporting
  document."; Cancel / **Save preference** ("Saving…") → toast "Preference saved".
- **Options (SNOMED-style concepts)** — Treatment intervention: Do not attempt cardiopulmonary resuscitation order; Comfort
  measures; Do not resuscitate status with supporting documentation; Resuscitation status; For resuscitation; Not for
  resuscitation; Active advance directive (copy within chart); Finding of resuscitation status; Advance directive report;
  Spiritual comfort; Environmental management: comfort; Determination of resuscitation status; Active advance directive;
  Active Durable Power of Attorney for Healthcare; Active healthcare will; Active living will; Active advance directive with
  verification by family / by healthcare professional; CPR discontinued – medical control order; CPR discontinued due to
  DNR order; For CPR; Not for CPR; Agreement on advance care plan; Advance care planning; Comfort care only status.
  Care experience: Spiritual or religious belief; Interpreter present; Interpreter not present; Finding relating to
  religious movement or belief; Spiritual comfort; Family presence facilitation; Religiosity finding; Simulated family
  presence therapy; Has religious belief; At increased risk of conflict between religious belief and healthcare
  recommendation; Protection of religious belief; Religious belief and healthcare recommendation conflict.
- **API:** `PATCH /care-directives/patient/:id/treatment-intervention` and `/care-experience` `{preference, valueText,
  documentId}`; file upload = `POST documents/upload` (category CARE_DIRECTIVE) + `POST /document` → documentId.
- **UX notes:** code status (DNR/full code) is buried here instead of the banner; one value per category (no history).
- **Kit mapping:** `card` with view/edit modes, `select`, `textField`, `fileDrop` (single), **NEW: documentChip**.

## RPM Vitals tab (`phr-rpm-vitals-and-observations` = `phr-vitals` + `phr-observations-table`)

- **Roles:** all; *Add Vitals* disabled read-only.
- **RPM Vitals card (`phr-vitals`):** header "RPM Vitals" + count chip "*n* readings"; controls: period selector (**Day ·
  Week · ‹ *YYYY Month* › · Year**, default month), view switch **Charts / Table** (aria "RPM vitals views"), multi-select
  **Vitals** ("Vitals · *x* of *y* selected"; options = every resultable seen in the readings, e.g. SPO2, PULSE, PI, RR,
  ECG leads, DIA, SYS, HR, TEMP, FMOV, TOCO, FHR, HBA1C, BSR, TG, LDL, TC, HDL, HB, BSF, URIC ACID, MODE, ALERT, PLETH,
  RESP), optional escalation-group filter ("All groups" / "#001 • Start: … • Closed: …" — only when
  `showEscalationFilters`), **+ Add Vitals**.
- **Table** (`lib-cc-general-table`, page sizes 5/10/25/100, empty "No vitals found for the selected filters."):
  | Column | Content |
  |---|---|
  | Date / Time | reading/collection/effective/created time "MM/DD/YYYY, h:mm AM (Reading|Collection|Effective|Created)" |
  | Associated Orderable | "*orderable name* (count) · *source*" (e.g. "Pulse & Saturation (3) · *SOURCE*" where source is the integration code; "Manual Logging · MANUAL") |
  | Statuses | orderable-value status chip (NORMAL green, WARNING/ABNORMAL yellow, CRITICAL red, INVALID/UNKNOWN grey), secondary status chip, "Report: *status*" (e.g. Result Received), "Device: *id*" |
  | Vitals Logged | one tile per value: ABBR, "Range: *normalLow* - *normalHigh*" ("? - ?" when none), value (mono, large); tile colour = status (green normal, yellow warning, red critical, grey for HT/WT/unknown); comments in italics |
- **Charts view:** "Vitals Over Time — *n* vitals selected — hover to compare readings": multi-series line chart (one series
  per selected vital, legend "*label* (*unit*)", alternating dashed lines, markers coloured by each value's status, shared
  tooltip, x = datetime limited to the period); empty "No graph — Select some vitals to see a graph plotted for those
  vitals." / "No readings in the selected period."; "Loading chart…".
- **Live updates:** socket events `RPM_VITALS` (reload), `RPM_MANUAL` (escalation groups), reconnect → reload.
- **Add Vitals:** opens the result drawer (`app-orderable-value-form`, order type VITAL locked) — enter a manual vital
  reading set; owned by the orders/results module *(inferred)*.
- **RPM Observations (`phr-observations-table`):** toggle **Table / Graphs**; table "Observations Table" with search icon;
  columns PATIENTS · REG # · PRACTICES · VITALS · DATE & TIME · RESULTS; `GET /rpm/observations?page&per_page&patientId`;
  empty "No observations records found"; pager. Graphs = `phr-vital-charts-grid` "Vitals trends — One chart per vital for
  the selected period" with a Period selector.
- **API:** `GET /admission-devices-gsm/vitals/:patientId?page&per_page[&filters={vitalKeys,escalationGroupId}]` (server
  calls an external device API; observed failure modal "EXTERNAL API POST call timed out."), `GET
  /rpm-dashboard/:id/history-escalation-groups`.
- **UX notes:** two near-duplicate RPM sections (RPM Vitals vs RPM Observations) with different tables; ranges "? - ?" for
  unconfigured resultables; implausible values (e.g. DIA 8989) shown without validation; vitals are not unified with
  clinic vitals of the dashboard.
- **Kit mapping:** `dataTable` + **NEW: valueTile** (value + range + status colour) + `chart` (multi-series) +
  **NEW: periodNavigator** + `multiSelect`.

### Vital trend dialog (`app-vital-trend-dialog`) — used by visit-note vitals and RPM
- Card "*Vital* monitor" + badge **HISTORICAL**; stat blocks **Current** ("Current visit") and **Previous** ("Previous
  visit") with value + unit (BP as sys/dia); range chips (24h, 48h, 7d, 30d, 90d — default set 7d/30d/90d, auto-widens to
  30d/90d when data is older); "*Vital* trend — Last *range*"; line chart, markers coloured by status ranges from
  `/resultable/objective`; custom tooltip; states "Loading trend...", "Failed to load historical data."; footer
  "Historical vitals from patient record" + Close.
- Data: `GET /patients/{vital}/:patientId[?currentSoapNoteNumber]` (previous = latest record from an earlier note).

### Visit-note vitals block (`app-vitals`, feeds the chart's vitals)
Fields *(from code)*: Temperature (°F), Heart Rate (bpm), Resp. Rate (rpm), O2 Saturation (%), Systolic / Diastolic
(mmHg), Height (inches), Weight (lbs), BMI (auto), **Oxygen support** (On O2, Flow rate L/min, Concentration %),
**Pediatric measurements** (Head circumference in; Weight-for-height %, BMI-for-age %, Head OFC % — percentiles shown only
for patients < 18 y), **blood-pressure data-absent reason** (Not performed, Asked–declined, Asked–unknown, Temporarily
unknown, Unknown) shown when BP is missing, **repeated BP readings** ("BP *sys*/*dia* mmHg — *time*", average "Avg
*sys*/*dia*"); each value tinted by status (critical/warning/normal ranges below) with trend arrows (trending_up/down)
opening the vital trend dialog.

**Reference ranges in use** (`GET /resultable/objective`, observed): HR 60–100 (warn <40 / >150); RR 12–20 (8 / 30);
TEMP 97–99.5 °F (95 / 104); SpO2 95–100 (85 / 100); SBP 90–120 (80 / 140); DBP 60–80 (50 / 90); BMI 18.5–24.9 (15 / 40);
WT 61–88 (51 / 89, one config) ; HT unconfigured. Outside normal → warning (amber), outside warn → critical (red).

## RPM inside the chart — RPM PHR & RPM-AI widgets (chunk RPM-AI)

These components render the RPM programme view of a patient (RPM-AI dashboard → patient, and the compact RPM PHR).
- **`app-rpm-phr` ("RPM PHR")**: header "RPM PHR • *name* • MRN"; three panels:
  1. **Patient Profile** — Age ("*y* yrs *m* mos"), **Conditions** (first 4 master problems), **Living** (occupation / SDH
     concern), **History** ("Monitored since *date*"), **Status** ("Active escalation group open" / "No active escalation
     group"). Loading "Loading patient profile...".
  2. **Latest Vitals** — latest value per vital name (tooltip "Updated: *datetime*") + **View Graph** (opens the trend
     graph dialog, 95vw); empty "No vitals found for this patient."; loading "Loading latest vitals...".
  3. **Escalation Groups** list (#001… with active marker; first active auto-selected; empty "No escalation groups found
     for this patient.") and **Timeline of Events** with **Grouped / Ungrouped** toggle (aria "Timeline view mode"):
     events "Escalation Change" / "Patient Transferred" with from→to state chips (No escalation, L1 low, L2 medium, L3/L4
     high), "Escalation level remained *L2* from *t1* to *t2|Present*", "Assignment remained … ", closed by *name* or
     "System", expandable similar events; empty "Select an escalation group to view timeline events.".
  Live refresh on `RPM_MANUAL`, `RPM_SCORE`, `RPM_VITALS` socket events.
- **`app-rpm-condition-tier`**: escalation level pills **No escalation (icon) · L1 · L2 · L3 · L4** (role group "Clinical
  escalation level"); modes *display* (single badge, blink on change) / *select*.
- **`app-condition-cell`**: tier badge + trend badge (escalated/de-escalated vs peak level), info tooltip (reason / triage
  reasoning), "assigned by *name|type*", manual override countdown "Expires in *duration*" (re-evaluated every 15 s).
- **`app-ews-cell` / `app-triage-score-cell`**: score badge 0–100 coloured by server bands (≤20 stable dark green, ≤40 low
  green, ≤60 moderate yellow, ≤80 high light red, >80 critical red, none = grey "—"), relative time ("5m ago", tooltip
  absolute), info icon tooltip "Vitals / label: value … / Reasoning …", trigger badge (SYSTEM / AI_AGENT / NURSE / PROVIDER
  / EMERGENCY).
- **`app-rpm-dot-timeline`**: 24 h (configurable `triageHistoryWindowHours`) track with hour ticks (6-hour majors), "Now"
  line, dots per triage score coloured by band (tooltip "Score: *n* | *date time*"), labels "24h ago … Now", empty "No
  readings (last 24h)"; aria "Triage trend for last 24 hours".
- **`app-trend-graph-dialog`**: tabs **Vitals · EWS Scores · Triage Score**; metric select (Blood Pressure, Body
  Temperature, Heart Rate, Respiratory Rate, Weight, BMI); ranges 24h / 48h / 7D / 30D; "EWS SCORE MONITOR" / "TRIAGE
  SCORE MONITOR" with Current/Previous; empty "No EWS scores recorded in the selected period." / "No Triage scores …".
- **`app-rpm-history-dialog`**: paged history tables — *Triage Scores History* / *EWS Scores History* (Date, Vitals, Score,
  Triggered by, Reasoning), *Patient Escalation Level History* (Date, Type AUTO/MANUAL, Escalation Level, Assigned by,
  Reasoning, Expires in; superseded rows greyed), *RPM Assignment History*, *Escalation History* (row menu "View merge
  history", "View snapshot history"), *Escalation Groups* (menu "View group activity", "Close group" when active),
  *Escalation Group Activity (#nnn)*.
- **`app-change-condition-dialog` "Update Escalation Level"**: "Select escalation level, duration, and notes to continue.";
  patient name + MRN; tier selector; **Duration of adjustment** chips 15m/30m/45m/1h/2h/4h/8h/24h + "⋯" custom (Hours 0–60,
  Minutes 0/15/30/45; "Manual duration uses 15-minute steps."), "Total *duration*", error "Duration cannot be 0";
  **Clinical notes** textarea ✓ ("Reason for change, observations, or clinical insight…", "Comments are required");
  Cancel / **Update Escalation Level** → `PATCH /rpm-dashboard/:id/condition {condition, manualDurationHours,
  manualDurationMinutes, reason}`.
- **Server UI config** `GET /rpm-dashboard/ui-config`: score scale 0–100, bands above, progress timers (EWS 15 s, triage
  30 s), staff mapping (nurse = NURSE_RN; provider = PROVIDER_MD/DO/NP/PA), escalation status transitions BACKLOG ⇄
  APPROVED → ACCEPTANCE_IN_PROGRESS → EXECUTION_IN_PROGRESS → CLOSED (terminal).
- **Kit mapping:** **NEW: riskScoreBadge**, **NEW: tierSelector**, **NEW: dotTimeline (sparkline of events)**,
  **NEW: eventTimeline** (grouped/ungrouped), `dialog`, `dataTable`.

### Register RPM / CCM dialog (`app-create-rpm-dialog`)
- Entry: banner **Register RPM** (hidden once referred; disabled while validating or read-only).
- Title **Create RPM / CCM**; **Program selection** checkboxes **RPM**, **CCM** (+ **Local RPM** when offered); **ICD-10 codes
  (from latest visit note)** grouped *Differential Diagnoses*, *Problem List*, *Z-Codes* (checkbox "*name* (*ICD*)");
  "Loading diagnoses..."; validation "Select at least one ICD-10 code from differential diagnoses, problem list, or
  Z-codes."; buttons Cancel / **Create** → label changes to *Create RPM*, *Create CCM*, *Create RPM & CCM*.
- API *(from code)*: `GET /rpm/register-patient/diagnosis-options`, `POST /rpm/register-patient/validate`, `POST
  /rpm/register-patient` → `{success, externalRpmPatientId (vendor id), referredProgram: RPM|CCM|RPM_CCM, localRpm}`; banner then shows
  "*programme* referred".

## Activity tab (`phr-patient-interactions`)
- **Layout (observed):** **+ Add Phone Call** (top right); category chips **All · Clinical Documentation · Orders ·
  Administrative · Communication**; table "Patient Interactions *n* records": **Interaction Type** (e.g. CONSULTATION,
  APPOINTMENT (Booked/Rescheduled/Canceled), LAB, RESULTS, ORDER ONLY, communication types) · **Interaction Details**
  (one-line truncated ~90 chars, e.g. "Well Visit (IN_PROGRESS)", "Appointment booked for … at …") · **Created At**
  (MM/DD/YYYY, h:mm AM) · **User**; sortable type/created/user; page sizes 10/25/50/100; cursor pagination.
- **Row menu by type** *(from code)*: official-letter → "View Official Letter PDF"; order-only → "View Details"; service →
  "View Service"; communication-history → "View Communication" (dialog *Communication Details*: Subject, Description,
  State); result → "View result details" / "Edit result details" (result drawer); appointment-booked / waiting-list → "View
  Detail"; appointment-canceled → + "View Cancellation Details" ("Review cancellation reason below."); appointment-
  rescheduled → + "View Reschedule Details" (reschedule timeline dialog). Errors: "Appointment details are not
  available", "No PDF available for this interaction", "Result data not available", …
- **Add Phone Call dialog:** **Title** ✓ ("Enter call title/subject"; "Title is required."), **Description** ("Enter call
  details"), **State** ✓ radio **Success / Failure** ("Please select a call state."); Cancel / **Save** → `POST
  /communication-history/phone-call {patientId, subject, description, state}` → "Phone call record added successfully" /
  "Failed to add phone call record".
- **API:** `GET /patient-interaction/paginated/:id?per_page&sort=createdAt&order=desc[&category][&cursor&direction]`.
- **Kit mapping:** `filters` (chip group) + `dataTable` + row `menu` + `dialog` form; → **NEW: activityTimeline**
  alternative.

## Orders tab (`phr-orders-results` → `phr-orders-results-list`)
*(Orders/results internals are shared with the orders module; documented here as they appear in the chart.)*
- **Header (observed):** "Orders *n* records"; **Collect specimens** (needs `SPECIMEN_MANAGE`), **Re-issue as order note**
  (`EDIT_ORDER_ONLY_NOTE`, lab/imaging/procedure), **+ Add external result**, **Upload Result** (primary). *Observed: RC also
  sees Add external result / Upload Result — the list does not check `PATIENTS_ACTION_ADD_EXTERNAL_RESULTS`; only
  read-only mode hides them.*
- **Filters:** type tabs **All · Labs · Imaging · Procedures · Referrals** with counts; search "Search orders and res(ults)";
  **Status** select (Any + statuses); ☐ **Critical** ☐ **Warning** (critical-only / warning-only); view switch **Table ·
  Timeline · Document · Specimens** (Specimens only when allowed).
- **Table columns:** **Date · Type** (Lab/Imaging/Procedure/Referral badge) · **Order** (name, body-part pill, subgroup,
  "(Internally performed)" / "(Externally performed)") · **Ordered by** · **Order source** (Encounter / Order Note /
  External) · **Status** (pill: Awaiting, Not Ready Yet, Result received, Report uploaded, …; badges *Pending approval*,
  *Rejected* (recollection), *Critical*, *Warning*) · actions **View** / **Edit** (tooltips "View result details", "Edit
  result details"; disabled with reason when the order has no result form: "This order type does not have a result form
  yet."). Row menu: View historical readings, View Encounter, Delete report document. Pager 5/10/….
- **Timeline view:** per-date groups ("No orders for this date"); **Document view** (`app-orders-results-document-view`):
  columns Name · Type · Source · Date Uploaded with View / Delete, "View in Table", empty "No documented orders match these
  filters."; **Specimens view** (`app-phr-specimens-list`, below).
- **Upload Result wizard** ("Upload Result"): "What would you like to upload results for?" type cards (Lab, Imaging, …) →
  select orders ("Check off which orders this report covers. A test can be selected once, even if it appears in more than
  one visit.") → choose file ("Choose the report file. The AI extraction will fill the selected orders, then you can review
  before anything is saved.") → AI extraction ("Orders from PDF extracted by AI", link orderables "Confirm which system
  orderable each report section belongs to…", "Manually added" rows, "Add row") → **Review** → **Save Reviewed Results**
  (confirm "Have you reviewed all selected results and want to save them to the patient chart?") → "Results saved for
  selected orders."; errors "Please choose a report file.", "Select at least one order for this result.", "Select an
  orderable for each external fax result.", "Upload failed", "Save failed".
- **Re-issue as order note:** selection mode banner "*n* selected · Orders without a catalog orderable, and imaging results
  without an order, cannot be selected." + Cancel / **Create order note** (max 50: "You can reissue up to 50 orders at a
  time.").
- **Result drawer** (`app-orderable-value-form`): view/edit result values per resultable (reference ranges, status
  overrides, observation status PRELIMINARY/FINAL/AMENDED/CORRECTED/UNKNOWN, absent reasons), attached report PDF,
  historical readings (`phr-historical-readings`, `phr-text-result-dialog`: "Loading historical readings...", "No past
  readings for this test yet.", columns Resultable / Range), "Create order note" from a result (`EDIT_ORDER_ONLY_NOTE`).
- **Specimens list (`app-phr-specimens-list`):** status pills **All · Available · Unavailable · Rejected (Unsatisfactory)
  · Entered in error**; **Rearrange (*n*)** (tooltips "Tick the specimens to rearrange." / "Pick specimens of one
  patient."); columns **Specimen #** ("#00012"), **Type**, **Status** (+ condition codes), **Collected** (collected /
  received times), **Linked orders** (click opens the order), **Actions** (Mark received, Reject, Recollect, Edit — only
  `SPECIMEN_MANAGE`); "Loading specimens...". APIs `/specimens…`.
- **API:** `GET /{lab|imaging|procedure|referral|vaccination}-order/:id/appointments` (rows normalised client-side),
  `/orderable-value…`, `/reports/get-all-*-orders-pdf/:soapNoteId`.
- **Kit mapping:** `dataTable` + `tabs` + `filters` + `segmentedControl` (views) + **NEW: documentViewer** + wizard
  `dialog` + `status`.

## Documents tab (`phr-document-table` + `phr-document-preview-panel` + `app-document-form`)
- **Layout (observed):** header "Documents *n* records", search "Search documents", **Upload document**; category tabs
  (**All *n*** + one tab per category present; aria "Document categories"); table **Document · Category · Date on document
  · Uploaded · File · Actions** (View 👁, Edit ✎, Download ⬇); empty "No documents in this view."; footer hint "PDF, Word,
  JPG or PNG · up to 10 MB"; loading "Loading documents…". Selecting a row opens the **preview panel** (aria "Document
  preview": Loading preview…, "Unable to preview this document", **Download instead**, Open in new tab, Close; empty
  "Select a document to preview").
- **Document form (drawer "Upload document"/"Update document")** *(from code)*:
  | Field | Control | Req | Rules / options |
  |---|---|---|---|
  | Document file | file picker (drag/click) | ✓ on create | accepted formats PDF/Word/JPG/PNG; max 10 MB → "File size (*x*) exceeds maximum allowed size (10 MB)"; "Invalid file type. Please upload: …"; edit shows "Current file · Kept unless replaced" |
  | Document name | text ("Enter document name") | ✓ | "Document name is required"; prefilled from file name |
  | Document category | select | ✓ | Visit Note, Billing Report, Lab Report, Patient Visit Summary, Intake Form, Invoice, Prescription, External Document, Medical Record, Referral Letter, Insurance Card, Medication Upload, Other, Nurse note, Consultation note, Discharge summary, History and physical note, Procedure note, Imaging report, Pathology report |
  | Date on document | date | ✓ for clinical categories | "Enter a valid document date." |
  | Report discipline | select | – | Imaging report → Cardiology/Radiology; Procedure note → Cardiology/Pathology/Radiology; Pathology report → Pathology (auto, "Set automatically for pathology reports."); hint "Select only for a diagnostic report." |
  | Interpreter (optional) | async select of doctors (`/doctors`) | – | clinical categories only |
  Save → upload (`POST /documents/upload`) then `POST /document` / `PATCH /document/:id` → "Document uploaded successfully"
  / "Document updated successfully"; errors "Failed to upload document", "Please select a file to upload", "Clinical
  documents require a patient, clinical document category and document file."
- **API:** `GET /document/patient/:id?page=1&per_page=1000&sort=createdAt&order=desc`, `GET /documents/:id` (file).
- **Report preview (`app-document-preview`)**: "Report Preview", Download, **View full report**, states "Loading
  preview...", "PDF preview blocked by browser security", "Report preview not available", "Unable to preview report".
  **`app-view-document`**: modal viewer with date, Close, "Unable to preview this document".
- **Kit mapping:** `dataTable` + `tabs` + `search` + **NEW: documentViewer** (split preview) + `drawer` form + `fileDrop`.

## Notes tab (`phr-notes-tab` = `soap-note-phr` + `phr-notes`)
- **Clinical notes (`soap-note-phr`)** *(observed)*: "Clinical notes *n* records"; master-detail. Left list with filters
  **All · Visit notes · Order notes** (counts; aria "Clinical note filters"); rows: icon (visit/order), "*date* · Visit note"
  or "Order note", "*provider* · *duration* min · *state*", status chip (✔ Complete green; ◷ "In Progress (Visit Note (Plan
  Finalized))" green outline), chevron. Right detail: "Visit note · *date*", buttons **View Encounter**, **View** (opens the
  note), **Edit note** (when allowed), download PDF; meta (type, provider, duration, state); **Visit summary** (✨ AI
  summary text) or "Not available"; "Select a clinical note to view its summary." Errors "Unable to generate Visit note
  PDF.", "Unable to generate Visit Summary PDF.", "Invalid Visit note." Source: 100 newest patient-visible SOAP notes.
- **Notes (`phr-notes`)**: card "Notes" + **Add Note**; "Notes Table" (search) columns **Notes · Provider Name · Created At
  · Updated At**; empty "No notes records found"; pager. **Notes drawer**: **Note*** textarea ("Add note here...", "Note is
  required"), Cancel / Save → `POST /notes {patientId, notes}` (edit `PATCH /notes/:id`). The newest notes also feed the
  dashboard Notes card (`GET /notes/:id/latest`).
- **Kit mapping:** **NEW: masterDetail**, `list`, `status`, `drawer`, `textArea`, `dataTable`.

## Legacy / unreachable chart parts (in code, not in the pill list)
- *Patient Profile* (`phr-patient-profile`), *Encounters* (`phr-encounter-table` with `app-encounter-form`,
  `app-encounter-view`, `POST /encounter`), *Medication & Allergies* (`phr-medication-allergies`: tabs Medications /
  Allergies using the per-encounter `appointments-by` view), *Vaccinations* tab (only when master logic is disabled),
  `phr-orders`/`patient-orders`/`orderable-value-table` (older orders table using `PATIENTS_ACTION_ADD_EXTERNAL_RESULTS`).
  They indicate earlier designs; the redesign should not resurrect them separately.

## Visit-note ↔ master-list synchronisation (feeds the chart)

### PHR menu in the visit note (`app-soap-note-phr-menu`)
Button "PHR ▾" (icon medical_information, aria "Open PHR"/"PHR menu") inside the visit note; items open the chart in a
dialog (`new-phr-dialog`) on a chosen section (legacy names such as "Master Allergy List").

### Export Master Data dialog (`app-exporting-master-dialog` + `app-export-master-*-section`)
- **Entry:** visit-note editor → export to master (end of documentation) *(inferred from code)*.
- **Layout:** title "Export Master Data"; global select-all; **AI suggested exclusions** collapsible banner ("*n* items
  excluded", grouped Differential Diagnoses / Problems / Medications / Allergies / Past Medical History / Family History /
  Surgical History / Social History / Vaccinations / Screenings; each item shows label + AI reason + "Click to include" →
  toast "Item added and will be exported to master lists."); expandable sections **Master ICD-10 List, Master Past Medical
  History, Master Surgical History, Master Medication, Master Allergies, Master Vaccinations, Master Screenings, Master
  Family History, Master Social History** each with tri-state checkbox, "(*x* of *y*)" and per-section export ⬆ ("Export
  selected items from this section"); loading "Loading master lists..."; empty "No items available (to export)"; footer
  Cancel / **Export**.
- **Rules** *(from code)*: items are pre-selected ("All items are selected by default."); each section compares visit-note
  items with existing master rows by **normalised primary name** (substance / problem / medication / condition …):
  * not in master → **create** (bulk);
  * in master and **active** but fields differ (e.g. allergy reaction, type, code, intolerance type, verification) →
    **update** the master row;
  * in master but **inactive** → **re-activate** (end date cleared) and update;
  * identical active duplicate → disabled (nothing to export).
  NKA/NKDA/"no current medications"/"no previous vaccinations" flags export as flags: "Export NKA to Master Allergy List"
  confirm "Yes, Clear and Set NKA" → all master allergies end-dated ("NKA status updated. All master allergies have been
  soft-deleted (endDate set)."); exporting allergies while master NKA is on clears NKA ("…NKA was cleared to allow allergy
  export."). Confirm "Are you sure you want to export *n* selected item(s) to the Master Lists?" [Export / Cancel].
  Bulk endpoints `POST /<master-list>/bulk`, `GET /master-export-bulk…` (current master snapshot + clinical flags).
- **Import from master** (reverse direction, visit note side): "Import *Allergies / Medications / NKA / NKDA / No Current
  Medications*…" with confirms "Importing NKA (No Known Allergies) will delete all existing allergies. Do you want to
  continue?", "This Visit note has NKDA (No Known Drug Allergies) enabled. Importing drug allergies will disable NKDA. Do you
  want to continue?", success "Imported *n* … successfully" / "Data imported successfully".

### Allergy selection dialog (`app-allergy-selection-dialog`) & replacement confirm (`app-allergy-replacement-confirm-dialog`)
- "Select Allergies & Codes": table Allergy Name · Allergy Type · Allergy Code with match quality chips (**Perfect / Good /
  Partial**; "Exact Code", "Exact Type", "Substance Match"), per row **Keep Original** vs **Replace By** a coded allergen
  ("Replaced by"), empty "No allergy codes found for this allergy"; Cancel / Confirm ("Updating...").
- "Confirm Allergy Replacements": "The following allergies will be replaced:" list "Original: *x* → New: *y*"; "Do you want
  to proceed with these replacements?" Cancel / Confirm.
- `app-allergy-autocomplete`: type-ahead over the allergen vocabulary (`POST /soap-note/:id/search-allergies` read-only
  search) filling substance + type + code.

### Medication review dialog (`app-medication-review-dialog`)
"Review medications with safety warnings or errors. Add comments for each medication you want to mark as safe." Per
medication: safety status (SAFE / CONSIDERATION / WARNING / ERROR), select checkbox, **Add Comments (Required if marking as
safe)** ("Please provide justification…"; error "Reasoning is required to mark this medication as safe."); Select All;
**Mark Selected as Safe**, **Mark All as Safe**, Cancel. (Medication safety check against allergies/conditions; from the
visit-note plan.)

### Screening selection dialog (`app-screening-selection-dialog`)
"Screenings to administer today" checklist (Administered) — "Checked screenings are administered for this visit. Unchecking
one removes it." Cancel / Continue.

---

## Flows

### F1 — Opening the chart and moving between sections
```mermaid
flowchart LR
  A[Patient directory row action / visit-note PHR menu / deep link ?tab=] --> B{PHR_ACCESS?}
  B -- no --> X["'You do not have access to this patient's health record.'"]
  B -- yes --> C[Load banner + dashboard data in parallel]
  C --> D[Resolve ?tab= legacy name → tab + sub-tab]
  D --> E{master logic on?}
  E -- no & master tab requested --> F[Dashboard]
  E -- yes --> G[Requested tab]
  G -->|pill click| H[Switch tab, scroll top, emit tabChange to host]
  H -->|Notes| I[Load 100 newest SOAP notes]
  H -->|Dashboard| J[Reload staff notes]
```

### F2 — Master-list entry lifecycle (all nine lists)
```mermaid
stateDiagram-v2
  [*] --> Draft: "+" (write role, list not blocked by a No-known flag)
  Draft --> Discarded: focus leaves with required field empty (toast "Row removed…")
  Draft --> Active: all required fields filled + focus leaves row (auto POST)
  Active --> Active: edit field + blur (auto PATCH) / drag reorder (PATCH update-order)
  Active --> Inactive: trash → confirm "Mark as Inactive" (DELETE → end date + inactiveBy/Date)
  Active --> Inactive: End Date entered
  Active --> Inactive: No-known flag ticked (all rows end-dated)
  Inactive --> Active: undo "Re-enable this item" (PATCH endDate=null)
  Active --> Removed: "Remove from {list}" confirm (DELETE …/soft-delete)
  Inactive --> Removed: "Remove from {list}" confirm
  Active --> Active: visit-note export with changed fields (update)
  Inactive --> Active: visit-note export of same name (re-activate)
  Removed --> [*]
```
Guards: write = `PHR_MASTER_LIST_WRITE` (MA, HP; SA bypass); RC read-only. Problem list has no "+" (entries come from visit
notes). Inactive rows sort last and are greyed.

### F3 — "No known …" flag
```mermaid
stateDiagram-v2
  [*] --> Off
  Off --> Confirm : tick while list has rows
  Confirm --> On : Yes (PATCH master-clinical-fields, rows end-dated)
  Confirm --> Off : No (checkbox reverted)
  Off --> On : tick on empty list
  On --> Off : untick
  On --> Off : a real entry is created (NKA / no-current-medications auto-cleared) or visit-note export clears it
  note right of On: adding blocked with toast "(Items) cannot be added or saved while '(label)' is selected…"
```
NKDA: only drug-type allergies are end-dated; NKDA disabled while NKA is on; with NKDA on, drug allergy types are disabled.

### F4 — Visit note → master lists (export) and back (import)
```mermaid
flowchart TD
  V["Visit note sections: diagnoses, differentials, allergies, meds, histories, vaccinations, screenings"] --> E["Export Master Data dialog"]
  E --> L["Load master snapshot + clinical flags"]
  L --> C{"for each item: same normalised name in master?"}
  C -->|"no"| N["create (bulk POST)"]
  C -->|"yes, active, fields differ"| U["update master row"]
  C -->|"yes, inactive"| R["re-activate + update"]
  C -->|"yes, identical"| S["disabled: nothing to export"]
  E --> AI["AI suggested exclusions banner"] -->|"Click to include"| E
  E -->|"Export → confirm 'export n selected item(s)'"| D["Master lists updated; chart chips refresh"]
  M["Master lists"] -->|"Import … confirms (NKA/NKDA clear rules)"| V
```

### F5 — Care plan and goal status
```mermaid
stateDiagram-v2
  [*] --> DRAFT : New care plan (needs an editable visit note + active master problem)
  DRAFT --> ACTIVE : Activate (≥1 goal)
  ACTIVE --> COMPLETED : Complete plan (confirm, archives, read-only)
  ACTIVE --> REVOKED : Revoke (confirm, archives, read-only)
  DRAFT --> DRAFT : Edit plan / add goals
  COMPLETED --> [*]
  REVOKED --> [*]
```
```mermaid
stateDiagram-v2
  [*] --> ACTIVE: Add goal
  ACTIVE --> ON_HOLD
  ON_HOLD --> ACTIVE
  ACTIVE --> COMPLETED: confirm "final and cannot be reopened"
  ACTIVE --> CANCELLED: confirm
  ON_HOLD --> COMPLETED
  ON_HOLD --> CANCELLED
  COMPLETED --> [*]
  CANCELLED --> [*]
```
Who: `CARE_PLAN_MANAGE` (MA, HP). Concurrency: `updatedAt` check, 409 → reload. From a visit note, each change links the plan
to that visit; goal status can also be set from the SOAP note (`soap-status`).

### F6 — Medication photo/PDF import wizard
```mermaid
stateDiagram-v2
  [*] --> UPLOAD
  UPLOAD --> UPLOAD: add files (≤10, ≤10 MB, pdf/jpg/png/webp); duplicate → Keep both / Replace / Skip
  UPLOAD --> SCANNING: Scan with AI (≥1 uploaded, none busy)
  SCANNING --> RESULTS: medications found
  SCANNING --> NO_MEDS: none found
  SCANNING --> ERROR: scan failed
  NO_MEDS --> UPLOAD: Back
  ERROR --> UPLOAD: Back
  RESULTS --> CONFIRM: Continue (every selected row linked to an RxNorm match and valid)
  CONFIRM --> RESULTS: Back
  CONFIRM --> [*]: Add n medications (import; files saved to Documents)
```

### F7 — Vaccination record status
`COMPLETED` (default for history) · `NOT_DONE` (+ Status Reason required to be meaningful) · `ENTERED_IN_ERROR` (excluded
from active counts). Primary source flag Yes/No orthogonal. Inactive/end-date and remove-from-list as F2.

### F8 — RPM escalation level (per patient)
```mermaid
stateDiagram-v2
  [*] --> NO_ESCALATION
  NO_ESCALATION --> L1: auto (triage score) or manual
  L1 --> L2
  L2 --> L3
  L3 --> L4
  L4 --> L3: de-escalate
  L3 --> L2
  L2 --> L1
  L1 --> NO_ESCALATION
  state "Manual override" as MO
  NO_ESCALATION --> MO: Update Escalation Level (level + duration 15-min steps ≤60h + required notes)
  MO --> NO_ESCALATION: duration expires (auto level resumes)
```
Escalation groups open/close (Close group from history menu); escalation items move BACKLOG ⇄ APPROVED →
ACCEPTANCE_IN_PROGRESS → EXECUTION_IN_PROGRESS → CLOSED (resolutions: transferred, rejected, timeout, accepted, resolved,
merged).

### F9 — Specimen
`AVAILABLE` → (Reject) `UNSATISFACTORY` → (Recollect: new collection for the orders needing recollection) ;
`AVAILABLE` → `UNAVAILABLE` (consumed); any → `ENTERED_IN_ERROR`; "Mark received" stamps received time; "Rearrange" moves
orders between specimens of one patient. Manage = `SPECIMEN_MANAGE` (MA, HP).

### F10 — Document upload
```mermaid
flowchart LR
  U[Upload document] --> F[Pick file ≤10 MB PDF/Word/JPG/PNG] --> N[Name prefilled] --> K{clinical category?}
  K -- yes --> DT[Date on document required; discipline; interpreter] --> S
  K -- no --> S[Save: upload file → create/patch document record]
  S --> T[Toast 'Document uploaded successfully'; table reloads under its category tab]
```

---

## Entities

| Entity | Field | Type | Req | Enum / notes | Relation |
|---|---|---|---|---|---|
| **Patient (chart view)** | patientId | uuid | ✓ | | |
| | user.fullName, suffix, gender, dateOfBirthInt, phoneNumber, email | text/int | | gender MALE/FEMALE/OTHER/UNKNOWN | User |
| | hospitalNo (MRN) | text | | format `AAA-0000000` | |
| | clinic | ref | | | Clinic |
| | pharmacyInfo[] | {pharmacyName, pharmacyPhoneNumber, pharmacyAddress, city, state, zip} | | first = primary | |
| | insuranceStatus | enum | | INSURED / UNINSURED | |
| | referredProgram, externalRpmPatientId (vendor id), localRpm | enum/text/bool | | RPM / CCM / RPM_CCM | RPM programme |
| **MasterProblem** (`/master-problem-list`) | problemListId | uuid | ✓ | | Patient |
| | problemName | text | ✓ | | GlobalDiagnosisCatalog (`globalDiagnosisCatalogId`, isBillable) |
| | icd10Code | text | | ICD-10-CM | |
| | source | enum | | PAST ("Problem List") / DIFFERENTIAL | |
| | action | enum | | TREAT, INVESTIGATE, INVESTIGATE_AND_TREAT, MONITOR (differential), (CONTINUE_SAME, GENERATE elsewhere) | |
| | diagnosisVerificationStatus | enum | | UNCONFIRMED, PROVISIONAL, DIFFERENTIAL, CONFIRMED, REFUTED | |
| | startDateInt, endDateInt | int yyyymmdd | | end ⇒ inactive | |
| | notes, supportingEvidence | text | | | |
| | linkedSubjectiveScreeningIds | uuid[] | | SDOH screenings | Screening |
| | carePlanCount | int | | | CarePlan |
| | orderNo, addedBy/Date, lastEditedBy/Date, inactiveBy/Date | | | audit | |
| **MasterAllergy** (`/master-allergy-list`) | allergyListId, substance ✓, allergyType, allergyCode, reaction, allergyIntoleranceType, allergyVerificationStatus, start/endDateInt, orderNo, audit | | | type: SINGULAR_CHEMICAL, BRAND_MEDICATION, GENERIC_MEDICATION, DRUG_CLASS, RXNORM, NDC, FOOD, ENVIRONMENTAL, CONTACT_MATERIAL, BIOLOGICAL, OTHER; intolerance: ALLERGY/INTOLERANCE; verification: UNCONFIRMED/CONFIRMED/REFUTED | Patient |
| **MasterMedication** (`/master-medication-list`) | medicationListId, name ✓, medicationCode (RxCUI), globalMedicationCatalogId (+isRetired), source (ENTERED/PRESCRIBED), frequency, timingFrequency/Period/PeriodUnit, route, instructions, doseQuantityValue/Unit, lengthValue/Unit, medicationCategory, ndc, isDAW, medicationRequestStatus, medicationRequestIntent, adherence, reportedBoolean, dispenseQuantityValue/Unit, expectedSupplyDays, dispenseRefills, sig, start/endDateInt, notes, orderNo, audit | | | enums listed in § Medication List | Patient, Document (sourceDocumentUploadId) |
| **MasterPastMedicalHistory** | pastMedicalHistoryListId, condition ✓, details, start/endDateInt, audit | | | free text | Patient |
| **MasterSurgicalHistory** | surgicalHistoryListId, procedureName ✓, procedureDateInt, details, endDateInt, audit | | | | Patient |
| **MasterSocialHistory** | socialHistoryListId, typeId ✓, details (✓ unless structured), start/endDateInt, occupation (+globalOccupationCatalogId), industry (+globalIndustryCatalogId), workplace, smokingStatus, yearsSmoked, packYearsQuantity, audit | | | smoking: NEVER_SMOKED, FORMER_SMOKER, CURRENT_SMOKER, UNKNOWN | SocialHistoryType (24 types) |
| **MasterFamilyHistory** | familyHistoryListId, relation ✓, details ✓, endDateInt, audit | | | 15 relations | Patient |
| **MasterVaccination** | vaccinationListId, vaccinationTypeId ✓, vaccinationTypeCvxId, administeredDateInt + administeredDatePrecision, status, primarySource, statusReason, details, endDateInt, audit | | | precision YEAR / MONTH_YEAR / DAY_MONTH_YEAR / APPROXIMATE; status COMPLETED / ENTERED_IN_ERROR / NOT_DONE; reasons 8 | VaccinationType (48) → CVX codes |
| **MasterScreening** | screeningListId, screeningTypeId ✓, administeredDateInt + precision, details, questionnaireType, questionnaireVersion, answers[], endDateInt, audit | | | questionnaire PHQ9/GAD7/AUDITC/SDOH_HRSN/ADL/WALKING_DIFFICULTY/EXERCISE_DAYS | ScreeningType (36) |
| **MasterClinicalFields** | patientId; isNoKnownAllergy, isNoKnownDrugAllergy, isNoKnownCurrentMedication, isNoKnownPastMedicalHistory, isNoKnownSurgicalHistory, isNoKnownFamilyHistory, isNoKnownSocialHistory, isNoKnownScreening, isNoKnownPreviousVaccination | bool | | | Patient 1:1 |
| **CarePlan** | carePlanId, patientId, title ✓ (≤255), problemListId ✓, originPlanId (visit note) ✓, status, goalCount, noteDateInt, clinicianName, createdBy/updatedBy names, createdAt/updatedAt | | | DRAFT/ACTIVE/COMPLETED/REVOKED | MasterProblem, SOAP note(s) (visits) |
| **CarePlanGoal** | carePlanGoalId, description ✓, startDateInt, dueDateInt, status, targetMeasureCode (LOINC) + display, targetDetailType, targetDetailValue + unit code (UCUM), targetDetailString, targetDetailCode/Display (LOINC answer), updatedAt | | | ACTIVE/ON_HOLD/COMPLETED/CANCELLED; QUANTITY/STRING/CODEABLE_CONCEPT | CarePlan |
| **CareDirective** | kind (treatmentIntervention / careExperience), preference (coded), valueText, document {documentId, documentName, pdfUrl}, recordedBy, recordedAt | | | option lists in § Care directives | Patient, Document |
| **Document** | documentId, documentName ✓, documentCategory ✓, pdfUrl, documentType (mime), clinicalDocumentDateInt, diagnosticReportCategory (CARDIOLOGY/PATHOLOGY/RADIOLOGY), clinicalDocumentInterpreterDoctorId, createdAt | | | 21 categories | Patient, Doctor |
| **PatientNote** (staff note) | id, patientId, notes ✓, providerName, createdAt, updatedAt | | | | Patient, User |
| **PatientInteraction** | type, details, metadata, createdAt, user, category | | | categories clinical / orders-results / administrative / communication | Patient + source records |
| **CommunicationHistory (phone call)** | subject ✓, description, state ✓ | | | WAITING → SUCCESS / FAILURE | Patient |
| **VitalsSnapshot** (latest/previous) | date, data{temperature, heartRate, respiratoryRate, spO2, systolic, diastolic, height, weight, bodyMassIndex, oxygenFlowRateValue, oxygenConcentrationValue, headCircumferenceValue, weightForHeightPercentile, bmiForAgePercentile, headOfcPercentile, bloodPressureDataAbsentReason, bloodPressureReadings[]} | | | | Encounter |
| **ObjectiveResultable** (reference range) | abbr, name, normalLow, normalHigh, warnLow, warnHigh | | | TEMP, HR, RR, SpO2, SBP, DBP, BMI, HT, WT | |
| **RpmVitalRow** | readingTime/collectionTime/effectiveReportTime/createdAt, orderable{name}, source, orderableValueStatus, secondaryStatus, status, externalData.sourceDeviceIdentifier, comments, resultableValues[{resultable{resultableId, abbr, name, resultUnit, normalLow, normalHigh}, numericValue, stringValue, status}] | | | status NORMAL / WARNING(_LOW/_HIGH) / ABNORMAL / CRITICAL(_LOW/_HIGH) / INVALID / UNKNOWN | Patient, device |
| **EscalationGroup** | escalationGroupId, escalationGroupNo, isActive, createdAt, closeTimeStamp, closedByDisplay | | | | Patient |
| **ConditionHistory** | timestamp, type (AUTO/MANUAL), condition (NO_ESCALATION, L1–L4), assignedByType/Name, reasoning, expiresInMinutes | | | | Patient |
| **Score** (EWS / triage) | createdAt, patientScore 0–100, vitalsSummary, triggeredByType, reasoning | | | bands from ui-config | Patient |
| **Specimen** | specimenId, accessionIdentifierValue, typeCode/Display, status, conditionCodes, collectedAt, receivedDateTime, orders[{orderableValueId, needsRecollection}] | | | AVAILABLE / UNAVAILABLE / UNSATISFACTORY / ENTERED_IN_ERROR | Patient, order results |

---

## Reusable elements

Shorthand used in the sections above → kit element: badge/chip → `status`; facts row → `facts`; select → `field` (enum) or
`combobox` (searchable/async); checkbox groups → `choice` + `multiple`; date range → `calendar` (range); stepper → `steps`;
progress → `meter`; side drawer → `dialog` (side sheet); segmented view switch → `tabs` (segmented); empty texts →
`emptyState`; relative "Expires in" → `countdown`; initials avatar → `avatar`; search box → `field` / `searchBar`.

| Element | Kit / NEW | Purpose & key props | Variants & states | A11y | Reuse |
|---|---|---|---|---|---|
| **recordBanner** | NEW | Sticky identity header for any record: avatar/initials, title + suffix, meta line (sex · age), **alert chips** (allergies, problems, code status, isolation, NKA) with "+N" overflow and full list on hover/focus, facts row (DOB, phone, MRN, pharmacy w/ copy, insurance, PCP), action buttons (primary/secondary), programme badges. Props: `title`, `subtitle`, `avatar`, `alerts[{tone,label,items,emptyLabel}]`, `facts[]`, `actions[]`, `badges[]`, `collapsedOnScroll` | full / compact (collapses on scroll); loading skeleton; read-only (actions hidden); alert tones critical/warn/neutral; empty-state chip ("No known allergies") | landmark `banner` per record, chips are buttons with `aria-describedby` list, copy action announces result | patient chart, encounter header, RPM PHR, billing patient header, staff profile |
| **sectionNavigator** | NEW (on `tabs`) | Navigation for long records: grouped sections (Overview · Clinical lists · Orders & results · Care plans · Documents · Notes) with count badges, overflow "More", deep-link sync (`?tab=&sub=`), legacy-name aliases, remembers last section per user, optional left rail on desktop / scrollable pills on phone | pills, rail, select (phone); badge counts; dirty-state guard | `role=tablist`, arrow keys, `aria-controls`, focus moves to section heading | chart, encounter, admin record pages |
| **codedTermPicker** | NEW (on `combobox` + `dialog`) | Search any terminology (ICD-10-CM, SNOMED CT, RxNorm/RxTerms with form→strength drill-down, CVX, LOINC measures/answers, UCUM units, ODH occupation/industry, allergen vocabulary): min chars, debounce, result columns (code, display, extra e.g. Billable), synonym match note, best-match star, multi-pick chips, "already on list" disabled rows, retired-code indicator, free-text fallback | inline combobox / dialog; single / multi; linked-catalog ✔ indicator on the saved value | listbox semantics, `aria-activedescendant`, announces result count | problems, allergies, meds, vaccines (CVX), goals (LOINC), social history (ODH), order catalogs, billing codes |
| **recordList** (list-with-inline-history) | NEW (on `card` + `dataTable`) | Curated longitudinal list: card rows (title + code + subtitle facts), inline edit with autosave (draft row, required-field guard, discard toast), source/status filters with counts, header "No known …" toggle with confirm, **Inactivate / Re-enable / Remove** actions with confirms, drag reorder, audit facts (added/edited/inactive by/at), inactive rows greyed + sorted last, **history drawer per item** (each encounter where it was recorded — replaces the "View all" dialog), duplicate detection on add | table / cards; read-only; blocked (flag on); filtered-empty with Clear filter; loading | rows are list items with labelled action buttons; edit form fields labelled; confirm dialogs focus-trapped | all 9 master lists, care-plan goals, insurance list, staff credentials |
| **trendChart (with reference ranges)** | NEW (extends `chart`) | Line chart for clinical values: normal and warning bands shaded from reference ranges, dots coloured by status, rolling average band, dual series (BP sys/dia), range presets (24h…1Y), summary (avg/min/max/n), keyboard point navigation, tooltip with Δ vs previous and source (clinic/home/device), sparkline mini size, empty/loading states, accessible data table toggle | mini / card / detail / dialog; multi-series grid | `role=img` + live region; table alternative | dashboard vitals, RPM, lab result history, goal progress, scores (EWS/triage) |
| **metricTile** | NEW (on `card` + `meter`) | Current value + unit + delta vs previous + status word/tone + sparkline; selectable | selected / normal / warning / critical / no data | button semantics when selectable | vitals strip, KPI rows |
| **valueTile** | NEW | Compact reading chip: ABBR, value, "Range a–b", tone | normal/warn/critical/unknown | text alternative includes status | RPM rows, lab results, device readings |
| **documentViewer** | NEW (on `dialog`) | Split view: list or metadata on one side, preview (PDF/image) on the other; resizable gutter, file navigator (1 of n), download / open in new tab, "preview not available" fallback, page jump | side panel / full-screen dialog / inline | iframe titles, keyboard resize, Esc closes | Documents tab, result reports, medication upload review, fax inbox, care-directive attachments |
| **fileDrop** | NEW | Drag-drop + click upload with accept list, size cap, max files, per-file progress/retry/remove, duplicate resolution (keep both / replace / skip, apply to all) | single / multi; error states | input labelled, status announced | documents, medication import, result upload, directive attachment |
| **eventTimeline** | NEW | Chronological events grouped by day or by kind, grouped/ungrouped toggle, expandable similar events, "remained X from A to B / Present", actor (user/system/AI) | grouped / flat; live updates | list with time elements | Activity tab, RPM timeline, audit history, care-plan history |
| **dotTimeline** | NEW | 24h (configurable) track with hour ticks, "Now" marker, coloured dots per score/reading with tooltips | live blink on new point; empty | `aria-label` summary | RPM triage trend, medication administration, device check-ins |
| **riskScoreBadge** / **tierSelector** | NEW (on `status` / `choice`) | Score 0–100 badge coloured by server bands with relative time + reasoning tooltip; escalation tier pills (No escalation, L1–L4) in display or select mode with override duration + countdown (`countdown`) | display / select / disabled; blink on change | group label, pressed state | RPM dashboards, triage queues |
| **questionnaireForm** | NEW | Renders scored instruments from a definition: matrix, structured select/number, binary threshold by sex; live total + band pill; progress "x of y answered"; read-only viewer | edit / read-only / collapsible card | radios per question with labels | screenings (PHQ-9, GAD-7, AUDIT-C, HRSN, ADL, WG, PAVS), intake forms |
| **masterDetail** | NEW | Left filtered list (tabs with counts, load more) + right detail pane with actions; URL-synced selection; empty "Select … to view" | stacked on phone | list selection with `aria-current` | care plans, clinical notes, inbox, specimens |
| **periodNavigator** | NEW (on `tabs` + `calendar`) | Day / Week / Month / Year with ‹ › stepping and current label | compact | buttons labelled with the period | RPM vitals, schedules, reports |
| **activity filters / chips** | `filters` | category chips with counts | | | Activity, Orders |
| tables | `dataTable` | sortable, paged, row menus, status columns, phone cards | | | everywhere |
| dialogs / drawers | `dialog` | confirm, form, wizard (`steps`), side sheet | | | everywhere |
| empty / loading | `emptyState` | every list's empty text above | | | everywhere |

---

## Open questions

1. **API instability during exploration:** the API returned 502 twice (≈18:20 and ≈19:40 local); the receptionist tour ran
   while the backend was down, so RC's read-only rendering of master lists (disabled "+", checkboxes) is taken from code, not
   observed. RC **did** visibly get *Add external result* / *Upload Result* on Orders and Preventive Care (no permission check
   in that component) — whether the server rejects RC uploads is unknown.
2. **Server-side meaning of `DELETE /master-*/:id` vs `/soft-delete`** — from the UI, DELETE marks the row inactive (end
   date, inactiveBy/Date) and soft-delete hides it; not verified against the API.
3. **Care plans with data** were not seen (test patients had 0 plans; creating one is out of bounds) — detail pane described
   from code.
4. **RPM PHR (`app-rpm-phr`)** and the RPM-AI dialogs belong to the RPM-AI dashboard route (`/dashboard/rpm-ai`); they were
   documented from code only. The chart's own RPM tab depends on an external device API that timed out.
5. **Edit Intake Form**, the result drawer (`app-orderable-value-form`), Collect specimens / specimen dialogs, the
   Upload-Result AI wizard and the order-PDF dialog belong to the registration / orders modules; only their entry points and
   labels are documented here.
6. Not exercised (would commit data): every save/autosave, flags, export to master, import from master, medication scan,
   phone call, notes, documents, directives, escalation updates, PDF generation (`GET` endpoints that generate PDFs were
   also avoided).
7. Which roles may open the chart from the patient directory row action (directory belongs to another group) and whether
   the clinic context limits cross-clinic charts (`PATIENTS_READ_ALL_CLINICS` exists for MA/HP).
8. Text found on the site/code contained no instructions addressed to the explorer.
